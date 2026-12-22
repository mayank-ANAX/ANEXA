import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  hashPassword,
  isSafeHttpUrl,
  recordAuditLog,
  requireAuth,
  verifyPassword,
  type AuthRequest,
} from '../auth.ts';
import { db } from '../db.ts';
import { isGeminiConfigured, runEventOrganizerAssistant } from '../ai.ts';
import {
  EVENT_PERMISSION_CATEGORIES,
  EVENT_PERMISSION_PRESETS,
  csvCell,
  listAssignedHackathons,
  resolveOrganizerEventAccess,
  type ResolvedEventAccess,
} from '../eventPermissions.ts';
import type { Hackathon } from '../types.ts';

export const eventOrganizerRouter = Router();

eventOrganizerRouter.use('/organizer', requireAuth);
eventOrganizerRouter.use('/organizer', (req: AuthRequest, res: Response, next) => {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!['organizer', 'org_admin', 'org_owner', 'super_admin'].includes(req.auth.role)) {
    res.status(403).json({ error: 'Event Organizer workspace access required.' });
    return;
  }
  next();
});

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

function logEventAction(
  req: AuthRequest,
  hackathonId: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): void {
  recordAuditLog({
    organizationId: req.auth!.orgId,
    actorId: req.auth!.sub,
    actorName: req.currentUser?.name || req.auth!.email,
    action,
    entityType,
    entityId,
    details: `[${hackathonId}] ${details}`,
  });
}

function requireAssignedEvent(
  req: AuthRequest,
  res: Response,
  requiredPerms?: string[]
): { hackathon: Hackathon; access: ResolvedEventAccess } | null {
  const orgId = req.auth!.orgId;
  const hackathonId = req.params.hackathonId;
  const hackathon = db.data.hackathons.find(
    (h) => h.id === hackathonId && h.organizationId === orgId
  );
  if (!hackathon) {
    res.status(404).json({ error: 'Hackathon not found in your organization.' });
    return null;
  }
  const access = resolveOrganizerEventAccess(req.auth!.sub, orgId, hackathon);
  if (!access.assigned) {
    logEventAction(
      req,
      hackathonId,
      'security.unassigned_event_blocked',
      'hackathon',
      hackathonId,
      `Blocked unassigned access attempt by ${req.auth!.email} to ${req.method} ${req.path}.`
    );
    res.status(403).json({ error: 'You are not assigned to this hackathon workspace.' });
    return null;
  }
  if (requiredPerms && requiredPerms.length > 0) {
    const ok = requiredPerms.some((p) => access.permissions.has(p));
    if (!ok) {
      logEventAction(
        req,
        hackathonId,
        'security.event_permission_blocked',
        'hackathon',
        hackathonId,
        `Blocked missing event permission (${requiredPerms.join(' or ')}) on ${req.method} ${req.path}.`
      );
      res.status(403).json({
        error: `Missing required event permission (${requiredPerms.join(' or ')}) for "${hackathon.title}".`,
      });
      return null;
    }
  }
  return { hackathon, access };
}

function detectConflicts(items: { id: string; title: string; startTime: string; endTime: string; location: string; status: string }[]): { aId: string; aTitle: string; bId: string; bTitle: string; reason: string }[] {
  const active = items.filter((i) => i.status !== 'cancelled');
  const conflicts: { aId: string; aTitle: string; bId: string; bTitle: string; reason: string }[] = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const aS = new Date(a.startTime).getTime();
      const aE = new Date(a.endTime).getTime();
      const bS = new Date(b.startTime).getTime();
      const bE = new Date(b.endTime).getTime();
      if (!Number.isNaN(aS) && !Number.isNaN(aE) && !Number.isNaN(bS) && !Number.isNaN(bE)) {
        if (aS < bE && bS < aE) {
          const sameLoc = a.location && b.location && a.location.toLowerCase() === b.location.toLowerCase();
          conflicts.push({
            aId: a.id,
            aTitle: a.title,
            bId: b.id,
            bTitle: b.title,
            reason: sameLoc ? `Same location overlap (${a.location})` : 'Overlapping schedule time window',
          });
        }
      }
    }
  }
  return conflicts;
}

// ---------------------------------------------------------------------------
// 0. META & UNIFIED MULTI-EVENT WORKSPACE
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/meta/permission-schema', (_req: AuthRequest, res) => {
  res.json({
    categories: EVENT_PERMISSION_CATEGORIES,
    presets: EVENT_PERMISSION_PRESETS,
  });
});

eventOrganizerRouter.get('/organizer/overview', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const userId = req.auth!.sub;
  const assigned = listAssignedHackathons(userId, orgId);
  const assignedIds = new Set(assigned.map((h) => h.id));

  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const hackathonFilter = typeof req.query.hackathonId === 'string' ? req.query.hackathonId : 'all';
  const filteredHackathons = assigned.filter((h) => {
    if (statusFilter !== 'all' && h.status !== statusFilter) return false;
    if (hackathonFilter !== 'all' && h.id !== hackathonFilter) return false;
    return true;
  });

  const eventCards = filteredHackathons.map((h) => {
    const access = resolveOrganizerEventAccess(userId, orgId, h);
    const regs = db.data.registrations.filter((r) => r.organizationId === orgId && r.hackathonId === h.id);
    const teams = db.data.teams.filter((t) => t.organizationId === orgId && t.hackathonId === h.id);
    const subs = db.data.submissions.filter((s) => s.organizationId === orgId && s.hackathonId === h.id);
    const evals = db.data.evaluations.filter((e) => e.organizationId === orgId && e.hackathonId === h.id && e.status === 'submitted');
    const jAssign = db.data.judgeAssignments.filter((a) => a.organizationId === orgId && a.hackathonId === h.id);
    const tasks = db.data.eventTasks.filter((t) => t.organizationId === orgId && t.hackathonId === h.id);
    const openIssues = db.data.eventIssues.filter((i) => i.organizationId === orgId && i.hackathonId === h.id && i.status !== 'resolved' && i.status !== 'closed');
    const rounds = db.data.rounds.filter((r) => r.organizationId === orgId && r.hackathonId === h.id);
    const nextRound = rounds.find((r) => r.status === 'active') || rounds.find((r) => r.status === 'upcoming');
    const presetName = EVENT_PERMISSION_PRESETS.find((p) => p.id === access.preset)?.name || 'Custom Permissions';

    return {
      id: h.id,
      title: h.title,
      tagline: h.tagline,
      logoUrl: h.logoUrl || h.bannerUrl,
      bannerUrl: h.bannerUrl,
      themeColor: h.themeColor,
      mode: h.mode,
      status: h.status,
      startDate: h.startDate,
      endDate: h.endDate,
      registrationDeadline: h.registrationDeadline,
      preset: access.preset,
      presetName,
      responsibilities: access.responsibilities,
      permissionCount: access.permissions.size,
      allowedModules: access.allowedModules,
      stats: {
        registrations: regs.length,
        approvedRegistrations: regs.filter((r) => r.status === 'approved').length,
        pendingRegistrations: regs.filter((r) => r.status === 'pending').length,
        teams: teams.length,
        submissions: subs.length,
        evaluationsCompleted: evals.length,
        evaluationsTotal: jAssign.length,
        pendingTasks: tasks.filter((t) => t.status !== 'completed').length,
        openIssues: openIssues.length,
      },
      nextDeadline: nextRound ? { label: nextRound.name, date: nextRound.endTime } : { label: 'Event End', date: h.endDate },
    };
  });

  const allTasks = db.data.eventTasks
    .filter((t) => t.organizationId === orgId && assignedIds.has(t.hackathonId))
    .filter((t) => (hackathonFilter === 'all' ? true : t.hackathonId === hackathonFilter))
    .map((t) => ({
      ...t,
      hackathonTitle: assigned.find((h) => h.id === t.hackathonId)?.title || t.hackathonId,
    }));

  const allDeadlines = [
    ...db.data.rounds
      .filter((r) => r.organizationId === orgId && assignedIds.has(r.hackathonId) && r.status !== 'completed')
      .map((r) => ({
        id: `dl_rnd_${r.id}`,
        hackathonId: r.hackathonId,
        hackathonTitle: assigned.find((h) => h.id === r.hackathonId)?.title || r.hackathonId,
        title: `${r.name} (${r.type})`,
        dueDate: r.endTime,
        kind: 'round',
      })),
    ...allTasks
      .filter((t) => t.dueDate && t.status !== 'completed')
      .map((t) => ({
        id: `dl_tsk_${t.id}`,
        hackathonId: t.hackathonId,
        hackathonTitle: t.hackathonTitle,
        title: t.title,
        dueDate: t.dueDate!,
        kind: 'task',
      })),
  ]
    .filter((d) => (hackathonFilter === 'all' ? true : d.hackathonId === hackathonFilter))
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

  const allSchedule = db.data.eventScheduleItems.filter((s) => s.organizationId === orgId && assignedIds.has(s.hackathonId));
  const conflicts = detectConflicts(allSchedule);

  const alerts = db.data.eventIssues
    .filter((i) => i.organizationId === orgId && assignedIds.has(i.hackathonId) && i.status !== 'resolved' && i.status !== 'closed')
    .filter((i) => (hackathonFilter === 'all' ? true : i.hackathonId === hackathonFilter))
    .slice(0, 6)
    .map((i) => ({
      id: i.id,
      hackathonId: i.hackathonId,
      hackathonTitle: assigned.find((h) => h.id === i.hackathonId)?.title || i.hackathonId,
      title: i.title,
      priority: i.priority,
      status: i.status,
      createdAt: i.createdAt,
    }));

  const pendingApprovals = db.data.eventApprovals
    .filter((a) => a.organizationId === orgId && assignedIds.has(a.hackathonId) && ['submitted', 'under_review', 'changes_requested'].includes(a.status))
    .map((a) => ({
      ...a,
      hackathonTitle: assigned.find((h) => h.id === a.hackathonId)?.title || a.hackathonId,
    }));

  const allRegs = db.data.registrations.filter((r) => r.organizationId === orgId && assignedIds.has(r.hackathonId));
  const allSubs = db.data.submissions.filter((s) => s.organizationId === orgId && assignedIds.has(s.hackathonId));
  const allAssign = db.data.judgeAssignments.filter((a) => a.organizationId === orgId && assignedIds.has(a.hackathonId));
  const allEvals = db.data.evaluations.filter((e) => e.organizationId === orgId && assignedIds.has(e.hackathonId) && e.status === 'submitted');

  res.json({
    summary: {
      totalAssigned: assigned.length,
      activeHackathons: assigned.filter((h) => h.status === 'live' || h.status === 'judging').length,
      upcomingHackathons: assigned.filter((h) => h.status === 'published' || h.status === 'draft').length,
      completedHackathons: assigned.filter((h) => h.status === 'completed').length,
      totalRegistrations: allRegs.length,
      totalSubmissions: allSubs.length,
      evaluationsCompleted: allEvals.length,
      evaluationsAssigned: allAssign.length,
      pendingTasks: allTasks.filter((t) => t.status !== 'completed').length,
      openAlerts: alerts.length,
      pendingApprovals: pendingApprovals.length,
      scheduleConflicts: conflicts.length,
    },
    events: eventCards,
    tasks: allTasks.slice(0, 12),
    deadlines: allDeadlines.slice(0, 10),
    alerts,
    pendingApprovals,
    conflicts,
    allAssignedHackathons: assigned.map((h) => ({ id: h.id, title: h.title, status: h.status, mode: h.mode })),
  });
});

eventOrganizerRouter.get('/organizer/notifications', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const userId = req.auth!.sub;
  const notifications = db.data.notifications
    .filter((n) => n.organizationId === orgId && n.userId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const assignedIds = new Set(listAssignedHackathons(userId, orgId).map((h) => h.id));
  const activity = db.data.auditLogs
    .filter((l) => l.organizationId === orgId && (l.actorId === userId || Array.from(assignedIds).some((id) => l.details.includes(id))))
    .slice(0, 25);
  res.json({ notifications, activity });
});

eventOrganizerRouter.post('/organizer/notifications/:id/read', (req: AuthRequest, res) => {
  const n = db.data.notifications.find((item) => item.id === req.params.id && item.userId === req.auth!.sub && item.organizationId === req.auth!.orgId);
  if (!n) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  n.read = true;
  db.scheduleSave();
  res.json({ notification: n });
});

eventOrganizerRouter.post('/organizer/notifications/read-all', (req: AuthRequest, res) => {
  for (const n of db.data.notifications) {
    if (n.userId === req.auth!.sub && n.organizationId === req.auth!.orgId) n.read = true;
  }
  db.scheduleSave();
  res.json({ ok: true });
});

eventOrganizerRouter.get('/organizer/profile', (req: AuthRequest, res) => {
  const user = db.data.users.find((u) => u.id === req.auth!.sub);
  const org = db.data.organizations.find((o) => o.id === req.auth!.orgId);
  const assigned = listAssignedHackathons(req.auth!.sub, req.auth!.orgId).map((h) => {
    const access = resolveOrganizerEventAccess(req.auth!.sub, req.auth!.orgId, h);
    return {
      hackathonId: h.id,
      hackathonTitle: h.title,
      status: h.status,
      preset: access.preset,
      presetName: EVENT_PERMISSION_PRESETS.find((p) => p.id === access.preset)?.name || 'Custom',
      responsibilities: access.responsibilities,
      permissionCount: access.permissions.size,
      requireResultApproval: access.requireResultApproval,
    };
  });
  res.json({
    profile: user
      ? {
          id: user.id,
          name: user.name,
          email: user.email,
          headline: user.headline,
          avatarInitials: user.avatarInitials,
          mfaEnabled: Boolean(user.mfaEnabled),
        }
      : null,
    organization: org ? { id: org.id, name: org.name, type: org.type } : null,
    assignedEvents: assigned,
  });
});

eventOrganizerRouter.patch('/organizer/profile', (req: AuthRequest, res) => {
  const user = db.data.users.find((u) => u.id === req.auth!.sub);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    headline: z.string().max(180).optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(8).max(128).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    return;
  }
  if (parsed.data.newPassword) {
    if (user.isDemo) {
      res.status(403).json({ error: 'Demo workspace accounts use managed credentials and cannot change passwords.' });
      return;
    }
    if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.passwordHash, user.salt)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    const { salt, hash } = hashPassword(parsed.data.newPassword);
    user.salt = salt;
    user.passwordHash = hash;
    user.passwordChangedAt = new Date().toISOString();
  }
  if (parsed.data.name) user.name = parsed.data.name;
  if (parsed.data.headline !== undefined) user.headline = parsed.data.headline;
  recordAuditLog({
    organizationId: req.auth!.orgId,
    actorId: user.id,
    actorName: user.name,
    action: 'organizer.profile_updated',
    entityType: 'user',
    entityId: user.id,
    details: 'Updated Event Organizer profile settings.',
  });
  db.scheduleSave();
  res.json({ ok: true, profile: { id: user.id, name: user.name, email: user.email, headline: user.headline } });
});

// ---------------------------------------------------------------------------
// 1. EVENT PERMISSIONS & EVENT COMMAND CENTER
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/permissions', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const { hackathon, access } = ctx;
  const org = db.data.organizations.find((o) => o.id === req.auth!.orgId);
  res.json({
    organization: org ? { id: org.id, name: org.name, type: org.type } : null,
    hackathon: {
      id: hackathon.id,
      title: hackathon.title,
      status: hackathon.status,
      mode: hackathon.mode,
      startDate: hackathon.startDate,
      endDate: hackathon.endDate,
    },
    assigned: access.assigned,
    isOrgOwner: access.isOrgOwner,
    preset: access.preset,
    presetName: EVENT_PERMISSION_PRESETS.find((p) => p.id === access.preset)?.name || 'Custom Permissions',
    responsibilities: access.responsibilities,
    permissions: Array.from(access.permissions),
    allowedModules: access.allowedModules,
    requireResultApproval: access.requireResultApproval,
    categories: EVENT_PERMISSION_CATEGORIES,
    updatedAt: new Date().toISOString(),
  });
});

eventOrganizerRouter.get('/organizer/events/:hackathonId/dashboard', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const { hackathon: h, access } = ctx;
  const orgId = req.auth!.orgId;

  const regs = db.data.registrations.filter((r) => r.organizationId === orgId && r.hackathonId === h.id);
  const teams = db.data.teams.filter((t) => t.organizationId === orgId && t.hackathonId === h.id);
  const rounds = db.data.rounds.filter((r) => r.organizationId === orgId && r.hackathonId === h.id).sort((a, b) => a.order - b.order);
  const subs = db.data.submissions.filter((s) => s.organizationId === orgId && s.hackathonId === h.id);
  const jAssign = db.data.judgeAssignments.filter((a) => a.organizationId === orgId && a.hackathonId === h.id);
  const evals = db.data.evaluations.filter((e) => e.organizationId === orgId && e.hackathonId === h.id && e.status === 'submitted');
  const mentors = db.data.mentors.filter((m) => m.organizationId === orgId);
  const mentorSessions = db.data.mentorSessions.filter((s) => s.organizationId === orgId && s.hackathonId === h.id);
  const schedule = db.data.eventScheduleItems.filter((s) => s.organizationId === orgId && s.hackathonId === h.id).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const tasks = db.data.eventTasks.filter((t) => t.organizationId === orgId && t.hackathonId === h.id);
  const issues = db.data.eventIssues.filter((i) => i.organizationId === orgId && i.hackathonId === h.id && i.status !== 'resolved' && i.status !== 'closed');
  const announcements = db.data.orgAnnouncements.filter((a) => a.organizationId === orgId && a.hackathonId === h.id).slice(0, 5);
  const recentActivity = db.data.auditLogs
    .filter((l) => l.organizationId === orgId && (l.entityId === h.id || l.details.includes(h.id)))
    .slice(0, 10);

  const uniqueJudges = new Set(jAssign.map((a) => a.judgeId)).size;
  res.json({
    hackathon: {
      id: h.id,
      title: h.title,
      tagline: h.tagline,
      mode: h.mode,
      status: h.status,
      startDate: h.startDate,
      endDate: h.endDate,
      registrationDeadline: h.registrationDeadline,
      minTeamSize: h.minTeamSize,
      maxTeamSize: h.maxTeamSize,
      prizePool: h.prizePool,
      tracks: h.tracks,
      resultPublication: h.resultPublication || { status: 'draft' },
    },
    allowedModules: access.allowedModules,
    stats: {
      totalRegistrations: regs.length,
      approvedRegistrations: regs.filter((r) => r.status === 'approved').length,
      pendingRegistrations: regs.filter((r) => r.status === 'pending').length,
      waitlistedRegistrations: regs.filter((r) => r.status === 'waitlisted').length,
      totalTeams: teams.length,
      incompleteTeams: teams.filter((t) => t.memberIds.length < h.minTeamSize).length,
      activeRounds: rounds.filter((r) => r.status === 'active').length,
      upcomingRounds: rounds.filter((r) => r.status === 'upcoming').length,
      totalSubmissions: subs.length,
      pendingSubmissions: Math.max(0, teams.length - subs.length),
      judgesAllocated: uniqueJudges,
      evaluationsCompleted: evals.length,
      evaluationsTotal: jAssign.length,
      mentorsAvailable: mentors.length,
      upcomingSessions: mentorSessions.filter((s) => s.status === 'accepted' || s.status === 'pending').length,
      pendingTasks: tasks.filter((t) => t.status !== 'completed').length,
      openIssues: issues.length,
    },
    rounds,
    upcomingSchedule: schedule.slice(0, 5),
    pendingTasks: tasks.filter((t) => t.status !== 'completed').slice(0, 5),
    openIssues: issues.slice(0, 5),
    announcements,
    recentActivity,
  });
});

// ---------------------------------------------------------------------------
// 2. HACKATHON SETUP & CONFIGURATION (Level 1/2 edits; Level 3 protected!)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/setup', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['setup.view', 'setup.edit', 'setup.manage']);
  if (!ctx) return;
  res.json({
    hackathon: ctx.hackathon,
    canEdit: ctx.access.permissions.has('setup.edit') || ctx.access.permissions.has('setup.manage'),
    protectedNotice: 'Approved prize pools, sponsorship terms, organization branding, and major post-publication date changes require Organization Owner approval via the Event Approval Center.',
  });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/setup', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['setup.edit', 'setup.manage']);
  if (!ctx) return;
  const h = ctx.hackathon;
  const schema = z.object({
    title: z.string().min(3).max(140).optional(),
    tagline: z.string().max(240).optional(),
    description: z.string().max(3000).optional(),
    mode: z.enum(['online', 'hybrid', 'in_person']).optional(),
    eligibility: z.string().max(800).optional(),
    rules: z.string().max(2500).optional(),
    tracks: z.array(z.string().min(1).max(80)).optional(),
    minTeamSize: z.number().int().min(1).max(10).optional(),
    maxTeamSize: z.number().int().min(1).max(12).optional(),
    maxParticipants: z.number().int().min(10).max(50000).optional(),
    registrationDeadline: z.string().optional(),
    problemStatements: z.array(z.object({ id: z.string(), title: z.string(), track: z.string(), description: z.string() })).optional(),
    // Protected fields trigger explicit Level 3 error instead of silently editing
    prizePool: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup fields.' });
    return;
  }
  const d = parsed.data;
  if (d.prizePool !== undefined && d.prizePool !== h.prizePool) {
    res.status(403).json({ error: 'Changing the approved prize pool requires submitting a Prize Change request in the Event Approval Center.' });
    return;
  }
  const isPublished = h.status === 'published' || h.status === 'live' || h.status === 'judging';
  if (isPublished && ((d.startDate && d.startDate !== h.startDate) || (d.endDate && d.endDate !== h.endDate))) {
    res.status(403).json({ error: 'Changing major event dates after publication requires approval via the Event Approval Center.' });
    return;
  }

  if (d.title) h.title = d.title;
  if (d.tagline !== undefined) h.tagline = d.tagline;
  if (d.description !== undefined) h.description = d.description;
  if (d.mode) h.mode = d.mode;
  if (d.eligibility !== undefined) h.eligibility = d.eligibility;
  if (d.rules !== undefined) h.rules = d.rules;
  if (d.tracks) h.tracks = d.tracks;
  if (d.minTeamSize !== undefined) h.minTeamSize = d.minTeamSize;
  if (d.maxTeamSize !== undefined) h.maxTeamSize = d.maxTeamSize;
  if (d.maxParticipants !== undefined) h.maxParticipants = d.maxParticipants;
  if (d.registrationDeadline) h.registrationDeadline = d.registrationDeadline;
  if (d.problemStatements) h.problemStatements = d.problemStatements;
  if (!isPublished && d.startDate) h.startDate = d.startDate;
  if (!isPublished && d.endDate) h.endDate = d.endDate;
  h.updatedAt = new Date().toISOString();

  logEventAction(req, h.id, 'event.setup_updated', 'hackathon', h.id, `Updated permitted configuration for "${h.title}".`);
  db.scheduleSave();
  res.json({ hackathon: h });
});

// ---------------------------------------------------------------------------
// 3. REGISTRATION MANAGEMENT (Event-scoped, bulk + CSV export)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/registrations', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['registrations.view', 'registrations.edit', 'registrations.approve', 'registrations.manage']);
  if (!ctx) return;
  const h = ctx.hackathon;
  const regs = db.data.registrations
    .filter((r) => r.organizationId === req.auth!.orgId && r.hackathonId === h.id)
    .map((r) => {
      const user = db.data.users.find((u) => u.id === r.userId);
      return { ...r, skills: r.skills || user?.skills || [] };
    });
  res.json({
    registrations: regs,
    summary: {
      total: regs.length,
      approved: regs.filter((r) => r.status === 'approved').length,
      pending: regs.filter((r) => r.status === 'pending').length,
      waitlisted: regs.filter((r) => r.status === 'waitlisted').length,
      rejected: regs.filter((r) => r.status === 'rejected').length,
    },
    tracks: h.tracks,
    capabilities: {
      canEdit: ctx.access.permissions.has('registrations.edit') || ctx.access.permissions.has('registrations.manage'),
      canApprove: ctx.access.permissions.has('registrations.approve') || ctx.access.permissions.has('registrations.manage'),
      canExport: ctx.access.permissions.has('registrations.export') || ctx.access.permissions.has('registrations.manage'),
    },
  });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/registrations/:regId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['registrations.approve', 'registrations.edit', 'registrations.manage']);
  if (!ctx) return;
  const r = db.data.registrations.find(
    (item) => item.id === req.params.regId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id
  );
  if (!r) {
    res.status(404).json({ error: 'Registration not found in this hackathon.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['pending', 'approved', 'rejected', 'waitlisted']),
    decisionNote: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status update.' });
    return;
  }
  const prev = r.status;
  r.status = parsed.data.status;
  r.decisionNote = parsed.data.decisionNote;
  r.decidedBy = req.currentUser?.name || req.auth!.email;
  r.decidedAt = new Date().toISOString();

  db.data.notifications.unshift({
    id: makeId('ntf'),
    organizationId: req.auth!.orgId,
    userId: r.userId,
    title: `Registration ${r.status}: ${ctx.hackathon.title}`,
    body: parsed.data.decisionNote || `Your registration status is now ${r.status}.`,
    category: 'system',
    read: false,
    createdAt: new Date().toISOString(),
  });
  logEventAction(req, ctx.hackathon.id, 'registration.decision', 'registration', r.id, `${r.userName}: ${prev} -> ${r.status}.`);
  db.scheduleSave();
  res.json({ registration: r });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/registrations/bulk', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['registrations.approve', 'registrations.manage']);
  if (!ctx) return;
  const schema = z.object({
    ids: z.array(z.string()).min(1).max(100),
    status: z.enum(['approved', 'rejected', 'waitlisted']),
    decisionNote: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk request.' });
    return;
  }
  let updated = 0;
  for (const id of parsed.data.ids) {
    const r = db.data.registrations.find(
      (item) => item.id === id && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id
    );
    if (r) {
      r.status = parsed.data.status;
      r.decisionNote = parsed.data.decisionNote;
      r.decidedBy = req.currentUser?.name || req.auth!.email;
      r.decidedAt = new Date().toISOString();
      updated++;
    }
  }
  logEventAction(req, ctx.hackathon.id, 'registration.bulk_decision', 'hackathon', ctx.hackathon.id, `Bulk updated ${updated} registration(s) to ${parsed.data.status}.`);
  db.scheduleSave();
  res.json({ updated });
});

eventOrganizerRouter.get('/organizer/events/:hackathonId/registrations/export', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['registrations.export']);
  if (!ctx) return;
  const regs = db.data.registrations.filter((r) => r.organizationId === req.auth!.orgId && r.hackathonId === ctx.hackathon.id);
  const lines = [
    ['Name', 'Email', 'Institution', 'Track', 'Status', 'RegisteredAt'].map(csvCell).join(','),
    ...regs.map((r) => [r.userName, r.userEmail, r.institution, r.trackPreference, r.status, r.registeredAt].map(csvCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="registrations-${ctx.hackathon.id}.csv"`);
  res.send(lines.join('\n'));
});

// ---------------------------------------------------------------------------
// 4. TEAM MANAGEMENT
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/teams', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['teams.view', 'teams.edit', 'teams.manage']);
  if (!ctx) return;
  const h = ctx.hackathon;
  const teams = db.data.teams
    .filter((t) => t.organizationId === req.auth!.orgId && t.hackathonId === h.id)
    .map((t) => {
      const leader = db.data.users.find((u) => u.id === t.leaderId);
      const members = t.memberIds.map((id) => {
        const u = db.data.users.find((usr) => usr.id === id);
        return { id, name: u?.name || id, email: u?.email || '' };
      });
      return {
        ...t,
        leaderName: leader?.name || t.leaderId,
        leaderEmail: leader?.email || '',
        members,
        incomplete: t.memberIds.length < h.minTeamSize,
      };
    });
  res.json({
    teams,
    minTeamSize: h.minTeamSize,
    maxTeamSize: h.maxTeamSize,
    capabilities: {
      canEdit: ctx.access.permissions.has('teams.edit') || ctx.access.permissions.has('teams.manage'),
    },
  });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/teams/:teamId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['teams.edit', 'teams.manage']);
  if (!ctx) return;
  const t = db.data.teams.find(
    (item) => item.id === req.params.teamId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id
  );
  if (!t) {
    res.status(404).json({ error: 'Team not found in this hackathon.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['forming', 'active', 'qualified', 'finalist', 'eliminated']).optional(),
    track: z.string().max(80).optional(),
    announcement: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid team update.' });
    return;
  }
  Object.assign(t, parsed.data);
  logEventAction(req, ctx.hackathon.id, 'team.updated', 'team', t.id, `Updated team "${t.name}" (${t.status}).`);
  db.scheduleSave();
  res.json({ team: t });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/teams/:teamId/message', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['teams.edit', 'teams.manage', 'communications.create']);
  if (!ctx) return;
  const t = db.data.teams.find(
    (item) => item.id === req.params.teamId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id
  );
  if (!t) {
    res.status(404).json({ error: 'Team not found in this hackathon.' });
    return;
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Message text is required.' });
    return;
  }
  db.data.notifications.unshift({
    id: makeId('ntf'),
    organizationId: req.auth!.orgId,
    userId: t.leaderId,
    title: `Message from Organizer — ${t.name}`,
    body: message,
    category: 'team',
    read: false,
    createdAt: new Date().toISOString(),
  });
  logEventAction(req, ctx.hackathon.id, 'team.leader_messaged', 'team', t.id, `Sent organizer update to team leader of "${t.name}".`);
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 5. ROUND MANAGEMENT
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/rounds', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['rounds.view', 'rounds.create', 'rounds.edit', 'rounds.manage']);
  if (!ctx) return;
  const rounds = db.data.rounds
    .filter((r) => r.organizationId === req.auth!.orgId && r.hackathonId === ctx.hackathon.id)
    .sort((a, b) => a.order - b.order);
  res.json({
    rounds,
    capabilities: {
      canCreate: ctx.access.permissions.has('rounds.create') || ctx.access.permissions.has('rounds.manage'),
      canEdit: ctx.access.permissions.has('rounds.edit') || ctx.access.permissions.has('rounds.manage'),
      canDelete: ctx.access.permissions.has('rounds.delete') || ctx.access.permissions.has('rounds.manage'),
    },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/rounds', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['rounds.create', 'rounds.manage']);
  if (!ctx) return;
  const schema = z.object({
    name: z.string().min(2).max(120),
    type: z.enum(['ideation', 'coding', 'prototype', 'pitch', 'final']),
    description: z.string().max(800).default(''),
    startTime: z.string().min(1),
    endTime: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid round data.' });
    return;
  }
  const existing = db.data.rounds.filter((r) => r.hackathonId === ctx.hackathon.id);
  const round = {
    id: makeId('rnd'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    order: existing.length + 1,
    status: 'upcoming' as const,
    ...parsed.data,
  };
  db.data.rounds.push(round);
  logEventAction(req, ctx.hackathon.id, 'round.created', 'round', round.id, `Created round "${round.name}".`);
  db.scheduleSave();
  res.status(201).json({ round });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/rounds/:roundId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['rounds.edit', 'rounds.manage']);
  if (!ctx) return;
  const r = db.data.rounds.find(
    (item) => item.id === req.params.roundId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id
  );
  if (!r) {
    res.status(404).json({ error: 'Round not found in this hackathon.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    description: z.string().max(800).optional(),
    startTime: z.string().optional(),
    endTime: z.string().optional(),
    status: z.enum(['upcoming', 'active', 'completed']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid round update.' });
    return;
  }
  Object.assign(r, parsed.data);
  logEventAction(req, ctx.hackathon.id, 'round.updated', 'round', r.id, `Updated round "${r.name}" (${r.status}).`);
  db.scheduleSave();
  res.json({ round: r });
});

eventOrganizerRouter.delete('/organizer/events/:hackathonId/rounds/:roundId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['rounds.delete', 'rounds.manage']);
  if (!ctx) return;
  const idx = db.data.rounds.findIndex(
    (item) => item.id === req.params.roundId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Round not found.' });
    return;
  }
  const [removed] = db.data.rounds.splice(idx, 1);
  logEventAction(req, ctx.hackathon.id, 'round.deleted', 'round', removed.id, `Deleted round "${removed.name}".`);
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 6. SUBMISSION MANAGEMENT
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/submissions', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['submissions.view', 'submissions.edit', 'submissions.manage']);
  if (!ctx) return;
  const subs = db.data.submissions.filter((s) => s.organizationId === req.auth!.orgId && s.hackathonId === ctx.hackathon.id);
  const rounds = db.data.rounds.filter((r) => r.organizationId === req.auth!.orgId && r.hackathonId === ctx.hackathon.id);
  res.json({
    submissions: subs,
    rounds,
    submissionConfig: ctx.hackathon.submissionConfig || {
      requiredFields: ['title', 'summary', 'githubUrl', 'demoUrl'],
      allowResubmission: true,
      allowLateSubmissions: false,
      maxFileSizeMb: 25,
    },
    capabilities: {
      canEdit: ctx.access.permissions.has('submissions.edit') || ctx.access.permissions.has('submissions.manage'),
      canExport: ctx.access.permissions.has('submissions.export') || ctx.access.permissions.has('submissions.manage'),
    },
  });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/submissions/config', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['submissions.manage', 'submissions.edit']);
  if (!ctx) return;
  const schema = z.object({
    requiredFields: z.array(z.string()).min(1).optional(),
    allowResubmission: z.boolean().optional(),
    allowLateSubmissions: z.boolean().optional(),
    maxFileSizeMb: z.number().int().min(1).max(200).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid submission configuration.' });
    return;
  }
  ctx.hackathon.submissionConfig = {
    requiredFields: parsed.data.requiredFields || ctx.hackathon.submissionConfig?.requiredFields || ['title', 'summary', 'githubUrl'],
    allowResubmission: parsed.data.allowResubmission ?? ctx.hackathon.submissionConfig?.allowResubmission ?? true,
    allowLateSubmissions: parsed.data.allowLateSubmissions ?? ctx.hackathon.submissionConfig?.allowLateSubmissions ?? false,
    maxFileSizeMb: parsed.data.maxFileSizeMb ?? ctx.hackathon.submissionConfig?.maxFileSizeMb ?? 25,
  };
  logEventAction(req, ctx.hackathon.id, 'submission.config_updated', 'hackathon', ctx.hackathon.id, 'Updated submission requirements and rules.');
  db.scheduleSave();
  res.json({ submissionConfig: ctx.hackathon.submissionConfig });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/submissions/:subId/review', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['submissions.edit', 'submissions.manage']);
  if (!ctx) return;
  const sub = db.data.submissions.find(
    (s) => s.id === req.params.subId && s.organizationId === req.auth!.orgId && s.hackathonId === ctx.hackathon.id
  );
  if (!sub) {
    res.status(404).json({ error: 'Submission not found in this hackathon.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['clear', 'needs_review', 'reviewed']),
    reviewerNote: z.string().max(600),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid review note.' });
    return;
  }
  sub.integrityFlags = {
    ...sub.integrityFlags,
    status: parsed.data.status,
    reviewerNote: parsed.data.reviewerNote,
    checkedAt: new Date().toISOString(),
  };
  logEventAction(req, ctx.hackathon.id, 'submission.reviewed', 'submission', sub.id, `Recorded integrity review (${parsed.data.status}) for "${sub.title}".`);
  db.scheduleSave();
  res.json({ submission: sub });
});

eventOrganizerRouter.get('/organizer/events/:hackathonId/submissions/export', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['submissions.export']);
  if (!ctx) return;
  const subs = db.data.submissions.filter((s) => s.organizationId === req.auth!.orgId && s.hackathonId === ctx.hackathon.id);
  const lines = [
    ['Title', 'Team', 'RoundId', 'Status', 'Version', 'GitHub', 'Demo', 'SimilarityPct', 'SubmittedAt'].map(csvCell).join(','),
    ...subs.map((s) => [s.title, s.teamName, s.roundId, s.status, s.version, s.githubUrl, s.demoUrl, s.integrityFlags.similarityScore, s.submittedAt].map(csvCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="submissions-${ctx.hackathon.id}.csv"`);
  res.send(lines.join('\n'));
});

// ---------------------------------------------------------------------------
// 7. JUDGE MANAGEMENT & SMART ALLOCATION
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/judges', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['judges.view', 'judges.edit', 'judges.manage']);
  if (!ctx) return;
  const orgId = req.auth!.orgId;
  const hId = ctx.hackathon.id;
  const assignments = db.data.judgeAssignments.filter((a) => a.organizationId === orgId && a.hackathonId === hId);
  const evals = db.data.evaluations.filter((e) => e.organizationId === orgId && e.hackathonId === hId && e.status === 'submitted');
  const teams = db.data.teams.filter((t) => t.organizationId === orgId && t.hackathonId === hId);
  const judges = db.data.judges
    .filter((j) => j.organizationId === orgId)
    .map((j) => ({
      ...j,
      assignedCount: assignments.filter((a) => a.judgeId === j.id).length,
      completedEvaluations: evals.filter((e) => e.judgeId === j.id).length,
    }));
  res.json({
    judges,
    assignments,
    teams: teams.map((t) => ({ id: t.id, name: t.name, track: t.track })),
    capabilities: {
      canManage: ctx.access.permissions.has('judges.manage') || ctx.access.permissions.has('judges.edit'),
    },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/judges/auto-allocate', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['judges.manage', 'judges.create']);
  if (!ctx) return;
  const orgId = req.auth!.orgId;
  const hId = ctx.hackathon.id;
  const judgesPerTeam = Math.max(1, Math.min(4, Number(req.body?.judgesPerTeam) || 2));
  const teams = db.data.teams.filter((t) => t.organizationId === orgId && t.hackathonId === hId);
  const judges = db.data.judges.filter((j) => j.organizationId === orgId && j.availability !== 'offline');
  const existing = db.data.judgeAssignments.filter((a) => a.organizationId === orgId && a.hackathonId === hId);
  const loadMap = new Map<string, number>();
  for (const j of judges) loadMap.set(j.id, existing.filter((a) => a.judgeId === j.id).length);

  const created = [];
  const skipped = [];
  for (const t of teams) {
    const currentForTeam = existing.filter((a) => a.teamId === t.id).map((a) => a.judgeId);
    let needed = judgesPerTeam - currentForTeam.length;
    if (needed <= 0) continue;
    const candidates = judges
      .filter((j) => !currentForTeam.includes(j.id) && !j.conflictTeamIds.includes(t.id) && (loadMap.get(j.id) || 0) < j.maxAssignments)
      .sort((a, b) => {
        const aMatch = a.expertise.some((ex) => t.track.toLowerCase().includes(ex.toLowerCase()) || ex.toLowerCase().includes(t.track.toLowerCase())) ? 1 : 0;
        const bMatch = b.expertise.some((ex) => t.track.toLowerCase().includes(ex.toLowerCase()) || ex.toLowerCase().includes(t.track.toLowerCase())) ? 1 : 0;
        if (bMatch !== aMatch) return bMatch - aMatch;
        return (loadMap.get(a.id) || 0) - (loadMap.get(b.id) || 0);
      });
    for (const j of candidates) {
      if (needed <= 0) break;
      const entry = {
        id: makeId('ja'),
        organizationId: orgId,
        hackathonId: hId,
        judgeId: j.id,
        teamId: t.id,
        submissionId: db.data.submissions.find((s) => s.teamId === t.id && s.hackathonId === hId)?.id,
        assignedBy: 'auto' as const,
        overrideReason: 'Smart match (expertise + workload + conflict-free)',
        assignedAt: new Date().toISOString(),
      };
      db.data.judgeAssignments.push(entry);
      existing.push(entry);
      loadMap.set(j.id, (loadMap.get(j.id) || 0) + 1);
      created.push(entry);
      needed--;
    }
    if (needed > 0) skipped.push({ teamId: t.id, teamName: t.name, reason: 'Insufficient conflict-free capacity' });
  }
  logEventAction(req, hId, 'judges.auto_allocated', 'hackathon', hId, `Smart Judge Allocation created ${created.length} pair(s); ${skipped.length} team(s) partial.`);
  db.scheduleSave();
  res.json({ created, skipped });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/judges/assignments', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['judges.manage', 'judges.edit']);
  if (!ctx) return;
  const schema = z.object({ judgeId: z.string(), teamId: z.string(), reason: z.string().max(300).default('Manual organizer allocation') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid judge assignment.' });
    return;
  }
  const j = db.data.judges.find((item) => item.id === parsed.data.judgeId && item.organizationId === req.auth!.orgId);
  const t = db.data.teams.find((item) => item.id === parsed.data.teamId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id);
  if (!j || !t) {
    res.status(404).json({ error: 'Judge or team not found in this hackathon.' });
    return;
  }
  if (j.conflictTeamIds.includes(t.id)) {
    res.status(409).json({ error: `${j.name} has a declared conflict of interest with ${t.name}.` });
    return;
  }
  const entry = {
    id: makeId('ja'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    judgeId: j.id,
    teamId: t.id,
    submissionId: db.data.submissions.find((s) => s.teamId === t.id && s.hackathonId === ctx.hackathon.id)?.id,
    assignedBy: 'manual_override' as const,
    overrideReason: parsed.data.reason,
    assignedAt: new Date().toISOString(),
  };
  db.data.judgeAssignments.push(entry);
  logEventAction(req, ctx.hackathon.id, 'judges.manual_assign', 'judge_assignment', entry.id, `Assigned ${j.name} to ${t.name}.`);
  db.scheduleSave();
  res.status(201).json({ assignment: entry });
});

eventOrganizerRouter.delete('/organizer/events/:hackathonId/judges/assignments/:assignmentId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['judges.manage', 'judges.edit']);
  if (!ctx) return;
  const idx = db.data.judgeAssignments.findIndex(
    (a) => a.id === req.params.assignmentId && a.organizationId === req.auth!.orgId && a.hackathonId === ctx.hackathon.id
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }
  db.data.judgeAssignments.splice(idx, 1);
  logEventAction(req, ctx.hackathon.id, 'judges.unassigned', 'judge_assignment', req.params.assignmentId, 'Removed judge assignment.');
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 8. EVALUATION & RESULTS (Approval-gated publication!)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/evaluations', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['evaluations.view', 'evaluations.edit', 'evaluations.manage']);
  if (!ctx) return;
  const orgId = req.auth!.orgId;
  const hId = ctx.hackathon.id;
  const evals = db.data.evaluations.filter((e) => e.organizationId === orgId && e.hackathonId === hId);
  const assignCount = db.data.judgeAssignments.filter((a) => a.organizationId === orgId && a.hackathonId === hId).length;
  const teams = db.data.teams.filter((t) => t.organizationId === orgId && t.hackathonId === hId);

  const leaderboard = teams
    .map((t) => {
      const teamEvals = evals.filter((e) => e.teamId === t.id && e.status === 'submitted');
      const scores = teamEvals.map((e) => e.weightedTotal);
      const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
      const spread = scores.length >= 2 ? Math.round((Math.max(...scores) - Math.min(...scores)) * 10) / 10 : 0;
      return {
        teamId: t.id,
        teamName: t.name,
        track: t.track,
        evaluationCount: teamEvals.length,
        avgScore: avg,
        discrepancySpread: spread,
        flaggedDiscrepancy: spread >= 18,
      };
    })
    .sort((a, b) => b.avgScore - a.avgScore);

  res.json({
    criteria: ctx.hackathon.judgingCriteria,
    evaluations: evals,
    leaderboard,
    progress: { assigned: assignCount, submitted: evals.filter((e) => e.status === 'submitted').length },
    resultPublication: ctx.hackathon.resultPublication || { status: 'draft' },
    requireResultApproval: ctx.access.requireResultApproval,
    canDirectPublish: ctx.access.permissions.has('evaluations.approve') && !ctx.access.requireResultApproval,
    canEditCriteria: ctx.access.permissions.has('evaluations.edit') || ctx.access.permissions.has('evaluations.manage'),
  });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/evaluations/criteria', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['evaluations.edit', 'evaluations.manage']);
  if (!ctx) return;
  const existingEvals = db.data.evaluations.filter((e) => e.hackathonId === ctx.hackathon.id && e.status === 'submitted');
  if (existingEvals.length > 0 && !ctx.access.isOrgOwner) {
    res.status(409).json({ error: 'Scoring has already begun. Submit a rule-change approval request to alter evaluation criteria.' });
    return;
  }
  const schema = z.object({
    criteria: z.array(z.object({ id: z.string(), name: z.string().min(2), weight: z.number().min(1).max(100), maxScore: z.number().min(1).max(100), description: z.string() })).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid rubric criteria.' });
    return;
  }
  ctx.hackathon.judgingCriteria = parsed.data.criteria;
  logEventAction(req, ctx.hackathon.id, 'evaluations.criteria_updated', 'hackathon', ctx.hackathon.id, 'Updated evaluation rubric weights.');
  db.scheduleSave();
  res.json({ criteria: ctx.hackathon.judgingCriteria });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/evaluations/results/publish', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['evaluations.manage', 'evaluations.approve']);
  if (!ctx) return;
  const h = ctx.hackathon;
  const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 400) : '';
  const canDirect = ctx.access.permissions.has('evaluations.approve') && !ctx.access.requireResultApproval;

  if (!canDirect) {
    // Route cleanly into Event Approval Center (Level 3!)
    const apr = {
      id: makeId('eapr'),
      organizationId: req.auth!.orgId,
      hackathonId: h.id,
      type: 'result_publication' as const,
      title: `Publish Final Results — ${h.title}`,
      description: note || 'Final leaderboard reviewed and prepared by Event Organizer for publication.',
      reason: 'Final result publication requires Organization Owner / authorized Admin approval.',
      documentRefs: [],
      requestedByUserId: req.auth!.sub,
      requestedByName: req.currentUser?.name || req.auth!.email,
      status: 'submitted' as const,
      history: [{ id: makeId('eah'), actor: req.currentUser?.name || req.auth!.email, action: 'submitted', note: 'Submitted final results for approval.', createdAt: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.data.eventApprovals.unshift(apr);
    h.resultPublication = {
      status: 'pending_approval',
      preparedBy: req.currentUser?.name || req.auth!.email,
      preparedAt: new Date().toISOString(),
      note,
    };
    logEventAction(req, h.id, 'results.approval_requested', 'event_approval', apr.id, 'Routed final result publication to Owner Approval Center.');
    db.scheduleSave();
    res.status(202).json({ mode: 'approval_requested', resultPublication: h.resultPublication, approval: apr });
    return;
  }

  h.resultPublication = {
    status: 'published',
    preparedBy: req.currentUser?.name || req.auth!.email,
    preparedAt: new Date().toISOString(),
    approvedBy: req.currentUser?.name || req.auth!.email,
    approvedAt: new Date().toISOString(),
    publishedAt: new Date().toISOString(),
    note,
  };
  logEventAction(req, h.id, 'results.published', 'hackathon', h.id, `Published final results for "${h.title}".`);
  db.scheduleSave();
  res.json({ mode: 'published', resultPublication: h.resultPublication });
});

// ---------------------------------------------------------------------------
// 9. MENTOR MANAGEMENT
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/mentors', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['mentors.view', 'mentors.edit', 'mentors.manage']);
  if (!ctx) return;
  const orgId = req.auth!.orgId;
  const hkId = ctx.hackathon.id;
  const mentors = db.data.mentors
    .filter((m) => m.organizationId === orgId && m.status !== 'inactive')
    .map((m) => ({
      ...m,
      assignedToThisEvent: Boolean(m.assignedHackathonIds?.includes(hkId)),
      assignedTeamIdsForEvent: m.assignedTeamIds || [],
    }));
  const sessions = db.data.mentorSessions.filter((s) => s.organizationId === orgId && s.hackathonId === hkId);
  const teams = db.data.teams.filter((t) => t.organizationId === orgId && t.hackathonId === hkId).map((t) => ({ id: t.id, name: t.name }));
  const assignableUsers = db.data.memberships
    .filter((mem) => mem.organizationId === orgId && mem.status === 'active')
    .map((mem) => {
      const u = db.data.users.find((x) => x.id === mem.userId);
      return u ? { id: u.id, name: u.name, email: u.email, headline: u.headline } : null;
    })
    .filter(Boolean);
  res.json({
    mentors,
    sessions,
    teams,
    assignableUsers,
    capabilities: { canManage: ctx.access.permissions.has('mentors.edit') || ctx.access.permissions.has('mentors.manage') || ctx.access.permissions.has('mentors.create') },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/mentors/assign', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['mentors.create', 'mentors.edit', 'mentors.manage']);
  if (!ctx) return;
  const schema = z.object({
    email: z.string().email().optional(),
    userId: z.string().min(1).optional(),
    title: z.string().max(120).optional(),
    expertise: z.array(z.string().max(40)).max(10).optional(),
    assignedTeamIds: z.array(z.string()).max(50).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.email && !parsed.data.userId)) {
    res.status(400).json({ error: 'Provide an existing user ID or email address to assign as mentor.' });
    return;
  }
  const orgId = req.auth!.orgId;
  const hkId = ctx.hackathon.id;
  const user = parsed.data.userId
    ? db.data.users.find((u) => u.id === parsed.data.userId)
    : db.data.users.find((u) => u.email.toLowerCase() === parsed.data.email!.toLowerCase());
  if (!user) {
    res.status(404).json({ error: 'User account not found.' });
    return;
  }
  const validTeamIds = (parsed.data.assignedTeamIds || []).filter((tid) =>
    db.data.teams.some((t) => t.id === tid && t.hackathonId === hkId && t.organizationId === orgId)
  );
  let profile = db.data.mentors.find((m) => m.userId === user.id && m.organizationId === orgId);
  if (!profile) {
    profile = {
      id: makeId('mnt'),
      organizationId: orgId,
      userId: user.id,
      name: user.name,
      email: user.email,
      title: parsed.data.title?.trim() || user.headline || 'Event Mentor',
      organizationName: db.data.organizations.find((o) => o.id === orgId)?.name || 'ANEXA',
      expertise: parsed.data.expertise?.length ? parsed.data.expertise : user.skills.slice(0, 4),
      availabilitySlots: ['Tomorrow 15:00 IST', 'Tomorrow 17:00 IST'],
      bio: `Assigned mentor for ${ctx.hackathon.title}.`,
      assignedHackathonIds: [hkId],
      assignedTeamIds: validTeamIds,
      assignedBy: req.currentUser?.name || req.auth!.email,
      assignedAt: new Date().toISOString(),
      status: 'active',
    };
    db.data.mentors.push(profile);
  } else {
    profile.status = 'active';
    const set = new Set(profile.assignedHackathonIds || []);
    set.add(hkId);
    profile.assignedHackathonIds = Array.from(set);
    if (parsed.data.assignedTeamIds !== undefined) {
      const otherTeams = (profile.assignedTeamIds || []).filter(
        (tid) => !db.data.teams.some((t) => t.id === tid && t.hackathonId === hkId)
      );
      profile.assignedTeamIds = Array.from(new Set([...otherTeams, ...validTeamIds]));
    }
    if (parsed.data.title?.trim()) profile.title = parsed.data.title.trim();
    profile.assignedBy = req.currentUser?.name || req.auth!.email;
    profile.assignedAt = new Date().toISOString();
  }
  db.data.notifications.unshift({
    id: makeId('ntf'),
    organizationId: orgId,
    userId: user.id,
    title: `Mentor Access Granted: ${ctx.hackathon.title}`,
    body: `${req.currentUser?.name || 'An Event Organizer'} authorized you as a Mentor for ${ctx.hackathon.title}. Open your Mentorship Hub in the Participant Portal.`,
    category: 'mentor',
    read: false,
    createdAt: new Date().toISOString(),
  });
  logEventAction(req, hkId, 'mentor.assigned', 'mentor', profile.id, `Assigned ${user.name} as mentor for "${ctx.hackathon.title}".`);
  db.scheduleSave();
  res.status(201).json({ mentor: profile });
});

eventOrganizerRouter.delete('/organizer/events/:hackathonId/mentors/:mentorId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['mentors.manage', 'mentors.edit']);
  if (!ctx) return;
  const profile = db.data.mentors.find(
    (m) => m.id === req.params.mentorId && m.organizationId === req.auth!.orgId
  );
  if (!profile) {
    res.status(404).json({ error: 'Mentor profile not found.' });
    return;
  }
  const hkId = ctx.hackathon.id;
  profile.assignedHackathonIds = (profile.assignedHackathonIds || []).filter((id) => id !== hkId);
  profile.assignedTeamIds = (profile.assignedTeamIds || []).filter(
    (tid) => !db.data.teams.some((t) => t.id === tid && t.hackathonId === hkId)
  );
  logEventAction(req, hkId, 'mentor.unassigned', 'mentor', profile.id, `Removed ${profile.name} as mentor from "${ctx.hackathon.title}".`);
  db.scheduleSave();
  res.json({ ok: true });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/mentors/sessions', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['mentors.create', 'mentors.manage']);
  if (!ctx) return;
  const schema = z.object({ mentorId: z.string(), teamId: z.string(), topic: z.string().min(2).max(120), preferredSlot: z.string().min(2).max(80) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid mentor session.' });
    return;
  }
  const mentor = db.data.mentors.find((m) => m.id === parsed.data.mentorId && m.organizationId === req.auth!.orgId);
  const team = db.data.teams.find((t) => t.id === parsed.data.teamId && t.organizationId === req.auth!.orgId && t.hackathonId === ctx.hackathon.id);
  if (!mentor || !team) {
    res.status(404).json({ error: 'Mentor or team not found.' });
    return;
  }
  const session = {
    id: makeId('ms'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    mentorId: mentor.id,
    mentorName: mentor.name,
    teamId: team.id,
    teamName: team.name,
    requestedBy: req.currentUser?.name || req.auth!.email,
    topic: parsed.data.topic,
    question: `Scheduled by organizer for ${team.name}.`,
    preferredSlot: parsed.data.preferredSlot,
    status: 'accepted' as const,
    meetingUrl: `https://meet.jit.si/ANEXA-${ctx.hackathon.id}-${team.id}`,
    createdAt: new Date().toISOString(),
  };
  db.data.mentorSessions.unshift(session);
  logEventAction(req, ctx.hackathon.id, 'mentor.session_scheduled', 'mentor_session', session.id, `Scheduled ${mentor.name} with ${team.name}.`);
  db.scheduleSave();
  res.status(201).json({ session });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/mentors/sessions/:sessionId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['mentors.edit', 'mentors.manage']);
  if (!ctx) return;
  const s = db.data.mentorSessions.find((item) => item.id === req.params.sessionId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id);
  if (!s) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  const status = req.body?.status;
  if (!['pending', 'accepted', 'completed', 'declined'].includes(status)) {
    res.status(400).json({ error: 'Invalid session status.' });
    return;
  }
  s.status = status;
  if (typeof req.body?.feedback === 'string') s.feedback = req.body.feedback.slice(0, 400);
  db.scheduleSave();
  res.json({ session: s });
});

// ---------------------------------------------------------------------------
// 10. SCHEDULE & TIMELINE (with automatic conflict warnings)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/schedule', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['schedule.view', 'schedule.create', 'schedule.edit', 'schedule.manage']);
  if (!ctx) return;
  const items = db.data.eventScheduleItems
    .filter((i) => i.organizationId === req.auth!.orgId && i.hackathonId === ctx.hackathon.id)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  res.json({
    items,
    conflicts: detectConflicts(items),
    capabilities: {
      canCreate: ctx.access.permissions.has('schedule.create') || ctx.access.permissions.has('schedule.manage'),
      canDelete: ctx.access.permissions.has('schedule.delete') || ctx.access.permissions.has('schedule.manage'),
    },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/schedule', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['schedule.create', 'schedule.manage']);
  if (!ctx) return;
  const schema = z.object({
    title: z.string().min(2).max(140),
    type: z.enum(['session', 'workshop', 'mentor', 'judge', 'speaker', 'deadline']),
    description: z.string().max(600).default(''),
    startTime: z.string().min(1),
    endTime: z.string().min(1),
    location: z.string().max(140).default('Online'),
    meetingUrl: z.string().optional(),
    hostName: z.string().max(100).default('Organizer Team'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule item.' });
    return;
  }
  if (parsed.data.meetingUrl && !isSafeHttpUrl(parsed.data.meetingUrl)) {
    res.status(400).json({ error: 'Meeting URL must be a valid https:// link.' });
    return;
  }
  const item = {
    id: makeId('sch'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    ...parsed.data,
    status: 'scheduled' as const,
    createdBy: req.currentUser?.name || req.auth!.email,
    createdAt: new Date().toISOString(),
  };
  db.data.eventScheduleItems.push(item);
  logEventAction(req, ctx.hackathon.id, 'schedule.created', 'schedule_item', item.id, `Added schedule item "${item.title}".`);
  db.scheduleSave();
  res.status(201).json({ item });
});

eventOrganizerRouter.delete('/organizer/events/:hackathonId/schedule/:itemId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['schedule.delete', 'schedule.manage']);
  if (!ctx) return;
  const idx = db.data.eventScheduleItems.findIndex(
    (i) => i.id === req.params.itemId && i.organizationId === req.auth!.orgId && i.hackathonId === ctx.hackathon.id
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Schedule item not found.' });
    return;
  }
  db.data.eventScheduleItems.splice(idx, 1);
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 11. COMMUNICATION CENTER (strictly event-scoped)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/communications', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['communications.view', 'communications.create', 'communications.manage']);
  if (!ctx) return;
  const orgId = req.auth!.orgId;
  const announcements = db.data.orgAnnouncements
    .filter((a) => a.organizationId === orgId && a.hackathonId === ctx.hackathon.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const templates = db.data.orgAnnouncementTemplates.filter((t) => t.organizationId === orgId);
  res.json({
    announcements,
    templates,
    capabilities: { canSend: ctx.access.permissions.has('communications.create') || ctx.access.permissions.has('communications.manage') },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/communications', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['communications.create', 'communications.manage']);
  if (!ctx) return;
  const schema = z.object({
    title: z.string().min(2).max(160),
    body: z.string().min(4).max(2000),
    audience: z.enum(['all_participants', 'team_leaders', 'judges', 'mentors', 'staff']).default('all_participants'),
    scheduledFor: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' });
    return;
  }
  const orgId = req.auth!.orgId;
  const hId = ctx.hackathon.id;
  let recipientIds: string[] = [];
  if (parsed.data.audience === 'all_participants') {
    recipientIds = db.data.registrations.filter((r) => r.hackathonId === hId && r.organizationId === orgId).map((r) => r.userId);
  } else if (parsed.data.audience === 'team_leaders') {
    recipientIds = db.data.teams.filter((t) => t.hackathonId === hId && t.organizationId === orgId).map((t) => t.leaderId);
  } else if (parsed.data.audience === 'judges') {
    recipientIds = db.data.judges.filter((j) => j.organizationId === orgId).map((j) => j.userId);
  } else if (parsed.data.audience === 'mentors') {
    recipientIds = db.data.mentors.filter((m) => m.organizationId === orgId).map((m) => m.userId);
  } else {
    recipientIds = db.data.memberships.filter((m) => m.organizationId === orgId && ['organizer', 'org_admin'].includes(m.role)).map((m) => m.userId);
  }
  const uniqueIds = Array.from(new Set(recipientIds));
  const status = parsed.data.scheduledFor ? 'scheduled' : 'sent';
  const entry = {
    id: makeId('oann'),
    organizationId: orgId,
    hackathonId: hId,
    title: parsed.data.title,
    body: parsed.data.body,
    audience: 'hackathon' as const,
    channel: 'in_app' as const,
    status: status as 'scheduled' | 'sent',
    scheduledFor: parsed.data.scheduledFor,
    sentAt: status === 'sent' ? new Date().toISOString() : undefined,
    recipientCount: uniqueIds.length,
    createdBy: req.currentUser?.name || req.auth!.email,
    createdAt: new Date().toISOString(),
  };
  db.data.orgAnnouncements.unshift(entry);
  if (status === 'sent') {
    for (const uid of uniqueIds) {
      db.data.notifications.unshift({
        id: makeId('ntf'),
        organizationId: orgId,
        userId: uid,
        title: `[${ctx.hackathon.title}] ${parsed.data.title}`,
        body: parsed.data.body,
        category: 'round',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }
  }
  logEventAction(req, hId, 'comms.sent', 'org_announcement', entry.id, `${status} announcement "${entry.title}" to ${uniqueIds.length} ${parsed.data.audience}.`);
  db.scheduleSave();
  res.status(201).json({ announcement: entry });
});

// ---------------------------------------------------------------------------
// 12. VIRTUAL HACKATHON ROOMS
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/rooms', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['rooms.view', 'rooms.create', 'rooms.edit', 'rooms.manage']);
  if (!ctx) return;
  const rooms = db.data.meetings.filter((m) => m.organizationId === req.auth!.orgId && m.hackathonId === ctx.hackathon.id);
  res.json({
    rooms,
    capabilities: { canManage: ctx.access.permissions.has('rooms.create') || ctx.access.permissions.has('rooms.manage') },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/rooms', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['rooms.create', 'rooms.manage']);
  if (!ctx) return;
  const schema = z.object({
    title: z.string().min(2).max(120),
    provider: z.enum(['jitsi', 'google_meet']).default('jitsi'),
    url: z.string().optional(),
    roomType: z.enum(['event', 'team', 'mentor', 'judge', 'organizer', 'judging_room']).default('event'),
    accessScope: z.enum(['all_event', 'team_only', 'judges', 'mentors', 'organizers']).default('all_event'),
    roomLabel: z.string().max(120).optional(),
    chatEnabled: z.boolean().optional(),
    attendanceRule: z.string().max(400).optional(),
    scheduledAt: z.string().min(1),
    durationMinutes: z.number().int().min(10).max(720).default(60),
    notes: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid room configuration.' });
    return;
  }
  const url =
    parsed.data.url && isSafeHttpUrl(parsed.data.url)
      ? parsed.data.url
      : `https://meet.jit.si/ANEXA-${ctx.hackathon.id}-${parsed.data.roomType}-${Date.now().toString(36)}`;
  const room = {
    id: makeId('mtg'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    title: parsed.data.title,
    provider: parsed.data.provider,
    url,
    hostName: req.currentUser?.name || req.auth!.email,
    scheduledAt: parsed.data.scheduledAt,
    durationMinutes: parsed.data.durationMinutes,
    status: 'scheduled' as const,
    roomType: parsed.data.roomType,
    accessScope: parsed.data.accessScope,
    roomLabel: parsed.data.roomLabel,
    chatEnabled: parsed.data.chatEnabled !== false,
    attendanceRule: parsed.data.attendanceRule,
    notes: parsed.data.notes,
  };
  db.data.meetings.unshift(room);
  logEventAction(req, ctx.hackathon.id, 'room.created', 'meeting', room.id, `Created ${room.roomType} room "${room.title}".`);
  db.scheduleSave();
  res.status(201).json({ room });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/rooms/:roomId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['rooms.edit', 'rooms.manage']);
  if (!ctx) return;
  const r = db.data.meetings.find((m) => m.id === req.params.roomId && m.organizationId === req.auth!.orgId && m.hackathonId === ctx.hackathon.id);
  if (!r) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  const status = req.body?.status;
  if (['scheduled', 'live', 'completed', 'cancelled'].includes(status)) r.status = status;
  db.scheduleSave();
  res.json({ room: r });
});

// ---------------------------------------------------------------------------
// 13. LIVE CODING ASSESSMENTS (Sandbox-safe; zero untrusted code exec!)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/assessments', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['assessments.view', 'assessments.create', 'assessments.edit']);
  if (!ctx) return;
  const challenges = db.data.challenges.filter((c) => c.organizationId === req.auth!.orgId && c.hackathonId === ctx.hackathon.id);
  const cIds = new Set(challenges.map((c) => c.id));
  const attempts = db.data.codeAttempts.filter((a) => a.organizationId === req.auth!.orgId && cIds.has(a.challengeId));
  res.json({
    challenges,
    attempts,
    sandboxNotice: 'Code attempts are queued for isolated external sandbox execution only — untrusted participant code never runs on the main ANEXA backend.',
    capabilities: { canCreate: ctx.access.permissions.has('assessments.create'), canDelete: ctx.access.permissions.has('assessments.delete') },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/assessments', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['assessments.create']);
  if (!ctx) return;
  const schema = z.object({
    title: z.string().min(2).max(120),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    languageOptions: z.array(z.string()).min(1).default(['TypeScript', 'Python']),
    timeLimitMinutes: z.number().int().min(5).max(240).default(45),
    prompt: z.string().min(10).max(2000),
    starterCode: z.string().max(4000).default('// Write your solution here\n'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coding assessment.' });
    return;
  }
  const ch = {
    id: makeId('chl'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    ...parsed.data,
    testCases: [],
    createdAt: new Date().toISOString(),
  };
  db.data.challenges.unshift(ch);
  logEventAction(req, ctx.hackathon.id, 'assessment.created', 'coding_challenge', ch.id, `Created coding assessment "${ch.title}".`);
  db.scheduleSave();
  res.status(201).json({ challenge: ch });
});

eventOrganizerRouter.delete('/organizer/events/:hackathonId/assessments/:challengeId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['assessments.delete']);
  if (!ctx) return;
  const idx = db.data.challenges.findIndex((c) => c.id === req.params.challengeId && c.organizationId === req.auth!.orgId && c.hackathonId === ctx.hackathon.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Challenge not found.' });
    return;
  }
  db.data.challenges.splice(idx, 1);
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 14. AI EVENT ASSISTANT (strictly scoped to active hackathon)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/ai/status', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const configured = isGeminiConfigured();
  res.json({
    configured,
    hackathonTitle: ctx.hackathon.title,
    notice: configured
      ? `AI Event Assistant is connected and strictly isolated to "${ctx.hackathon.title}".`
      : 'GEMINI_API_KEY is not configured. Configure it in server secrets to enable live AI Event Assistance.',
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/ai/assistant', async (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  if (!isGeminiConfigured()) {
    res.status(503).json({ error: 'AI service is unavailable until GEMINI_API_KEY is configured.' });
    return;
  }
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  if (!question) {
    res.status(400).json({ error: 'Question is required.' });
    return;
  }
  const h = ctx.hackathon;
  const org = db.data.organizations.find((o) => o.id === req.auth!.orgId);
  const snapshot: Record<string, unknown> = {
    hackathon: {
      id: h.id,
      title: h.title,
      status: h.status,
      mode: h.mode,
      startDate: h.startDate,
      endDate: h.endDate,
      registrationDeadline: h.registrationDeadline,
      minTeamSize: h.minTeamSize,
      maxTeamSize: h.maxTeamSize,
      tracks: h.tracks,
    },
    registrations: db.data.registrations
      .filter((r) => r.hackathonId === h.id && r.organizationId === req.auth!.orgId)
      .reduce<Record<string, number>>((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {}),
    teams: db.data.teams
      .filter((t) => t.hackathonId === h.id && t.organizationId === req.auth!.orgId)
      .map((t) => ({ name: t.name, track: t.track, members: t.memberIds.length, incomplete: t.memberIds.length < h.minTeamSize, status: t.status })),
    rounds: db.data.rounds.filter((r) => r.hackathonId === h.id && r.organizationId === req.auth!.orgId).map((r) => ({ name: r.name, type: r.type, status: r.status, endTime: r.endTime })),
    submissions: db.data.submissions.filter((s) => s.hackathonId === h.id && s.organizationId === req.auth!.orgId).map((s) => ({ title: s.title, teamName: s.teamName, status: s.status, similarity: s.integrityFlags.similarityScore })),
    pendingTasks: db.data.eventTasks.filter((t) => t.hackathonId === h.id && t.status !== 'completed').map((t) => ({ title: t.title, priority: t.priority, status: t.status, dueDate: t.dueDate })),
    openIssues: db.data.eventIssues.filter((i) => i.hackathonId === h.id && i.status !== 'resolved' && i.status !== 'closed').map((i) => ({ title: i.title, priority: i.priority, status: i.status })),
    scheduleConflicts: detectConflicts(db.data.eventScheduleItems.filter((s) => s.hackathonId === h.id)),
  };
  try {
    const answer = await runEventOrganizerAssistant({
      question,
      organizerName: req.currentUser?.name || req.auth!.email,
      orgName: org?.name || 'ANEXA Organization',
      hackathonTitle: h.title,
      hackathonId: h.id,
      permissionsList: Array.from(ctx.access.permissions),
      eventSnapshot: JSON.stringify(snapshot),
      history,
    });
    res.json({ answer });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'AI request failed.' });
  }
});

// ---------------------------------------------------------------------------
// 15. EVENT RESOURCES & OPERATIONS
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/resources', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['resources.view', 'resources.create', 'resources.manage']);
  if (!ctx) return;
  const resources = db.data.orgResources.filter(
    (r) => r.organizationId === req.auth!.orgId && (r.assignedHackathonId === ctx.hackathon.id || r.availability === 'available')
  );
  const requests = db.data.eventApprovals.filter(
    (a) => a.organizationId === req.auth!.orgId && a.hackathonId === ctx.hackathon.id && a.type === 'budget_request'
  );
  res.json({ resources, requests });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/resources/request', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['resources.create', 'resources.manage']);
  if (!ctx) return;
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  if (!title) {
    res.status(400).json({ error: 'Request title is required.' });
    return;
  }
  const apr = {
    id: makeId('eapr'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    type: 'budget_request' as const,
    title: `Resource Request: ${title}`,
    description: description || title,
    reason: 'Additional organizational resource requested for event execution.',
    documentRefs: [],
    requestedByUserId: req.auth!.sub,
    requestedByName: req.currentUser?.name || req.auth!.email,
    status: 'submitted' as const,
    history: [{ id: makeId('eah'), actor: req.currentUser?.name || req.auth!.email, action: 'submitted', note: 'Requested via Event Resources.', createdAt: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.data.eventApprovals.unshift(apr);
  logEventAction(req, ctx.hackathon.id, 'resource.requested', 'event_approval', apr.id, `Requested resource "${title}".`);
  db.scheduleSave();
  res.status(201).json({ approval: apr });
});

// ---------------------------------------------------------------------------
// 16. CERTIFICATES & REWARDS
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/certificates', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['certificates.view', 'certificates.create', 'certificates.manage']);
  if (!ctx) return;
  const certificates = db.data.certificates.filter((c) => c.organizationId === req.auth!.orgId && c.hackathonId === ctx.hackathon.id);
  const participants = db.data.registrations
    .filter((r) => r.organizationId === req.auth!.orgId && r.hackathonId === ctx.hackathon.id && r.status === 'approved')
    .map((r) => ({ userId: r.userId, name: r.userName, email: r.userEmail }));
  res.json({
    certificates,
    participants,
    prizePool: ctx.hackathon.prizePool,
    capabilities: { canCreate: ctx.access.permissions.has('certificates.create') || ctx.access.permissions.has('certificates.manage') },
  });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/certificates', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['certificates.create', 'certificates.manage']);
  if (!ctx) return;
  const schema = z.object({
    userId: z.string().min(1),
    recipientName: z.string().min(2).max(120),
    teamName: z.string().max(120).default('Individual'),
    awardTitle: z.string().min(2).max(160),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid certificate.' });
    return;
  }
  const org = db.data.organizations.find((o) => o.id === req.auth!.orgId);
  const cert = {
    id: makeId('cert'),
    certificateCode: `HS-${(org?.slug || 'ORG').slice(0, 3).toUpperCase()}-2026-${Math.floor(1000 + Math.random() * 9000)}`,
    organizationId: req.auth!.orgId,
    organizationName: org?.name || 'ANEXA',
    hackathonId: ctx.hackathon.id,
    hackathonTitle: ctx.hackathon.title,
    ...parsed.data,
    issuedAt: new Date().toISOString(),
    publicVisible: true,
  };
  db.data.certificates.unshift(cert);
  logEventAction(req, ctx.hackathon.id, 'certificate.issued', 'certificate', cert.id, `Issued certificate "${cert.awardTitle}" to ${cert.recipientName}.`);
  db.scheduleSave();
  res.status(201).json({ certificate: cert });
});

// ---------------------------------------------------------------------------
// 17. EVENT ANALYTICS & REPORTS (Real data + CSV export)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/analytics', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['analytics.view', 'analytics.export']);
  if (!ctx) return;
  const orgId = req.auth!.orgId;
  const hId = ctx.hackathon.id;
  const regs = db.data.registrations.filter((r) => r.organizationId === orgId && r.hackathonId === hId);
  const teams = db.data.teams.filter((t) => t.organizationId === orgId && t.hackathonId === hId);
  const subs = db.data.submissions.filter((s) => s.organizationId === orgId && s.hackathonId === hId);
  const evals = db.data.evaluations.filter((e) => e.organizationId === orgId && e.hackathonId === hId && e.status === 'submitted');
  const assign = db.data.judgeAssignments.filter((a) => a.organizationId === orgId && a.hackathonId === hId);
  const sessions = db.data.mentorSessions.filter((s) => s.organizationId === orgId && s.hackathonId === hId);

  const trackBreakdown = ctx.hackathon.tracks.map((track) => ({
    track,
    registrations: regs.filter((r) => r.trackPreference === track).length,
    teams: teams.filter((t) => t.track === track).length,
  }));

  const statusBreakdown = ['approved', 'pending', 'waitlisted', 'rejected'].map((st) => ({
    status: st,
    count: regs.filter((r) => r.status === st).length,
  }));

  res.json({
    metrics: {
      registrations: regs.length,
      approved: regs.filter((r) => r.status === 'approved').length,
      teams: teams.length,
      submissions: subs.length,
      evaluationsCompleted: evals.length,
      evaluationsAssigned: assign.length,
      mentorSessions: sessions.length,
      completionRate: assign.length ? Math.round((evals.length / assign.length) * 100) : 0,
    },
    trackBreakdown,
    statusBreakdown,
    canExport: ctx.access.permissions.has('analytics.export'),
  });
});

eventOrganizerRouter.get('/organizer/events/:hackathonId/analytics/export', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['analytics.export']);
  if (!ctx) return;
  const hId = ctx.hackathon.id;
  const teams = db.data.teams.filter((t) => t.organizationId === req.auth!.orgId && t.hackathonId === hId);
  const lines = [
    ['Team', 'Track', 'Members', 'Status', 'Submissions', 'AvgScore'].map(csvCell).join(','),
    ...teams.map((t) => {
      const subCount = db.data.submissions.filter((s) => s.teamId === t.id && s.hackathonId === hId).length;
      const ev = db.data.evaluations.filter((e) => e.teamId === t.id && e.hackathonId === hId && e.status === 'submitted');
      const avg = ev.length ? (ev.reduce((a, b) => a + b.weightedTotal, 0) / ev.length).toFixed(1) : '0';
      return [t.name, t.track, t.memberIds.length, t.status, subCount, avg].map(csvCell).join(',');
    }),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="analytics-${hId}.csv"`);
  res.send(lines.join('\n'));
});

// ---------------------------------------------------------------------------
// 18. ISSUES & SUPPORT
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/issues', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const issues = db.data.eventIssues
    .filter((i) => i.organizationId === req.auth!.orgId && i.hackathonId === ctx.hackathon.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ issues });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/issues', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const schema = z.object({
    title: z.string().min(3).max(160),
    description: z.string().max(1500).default(''),
    category: z.enum(['registration', 'team', 'submission', 'technical', 'complaint', 'eligibility', 'other']).default('other'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    reportedBy: z.string().max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid issue.' });
    return;
  }
  const issue = {
    id: makeId('eiss'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    title: parsed.data.title,
    description: parsed.data.description,
    category: parsed.data.category,
    priority: parsed.data.priority,
    status: 'open' as const,
    reportedBy: parsed.data.reportedBy || req.currentUser?.name || req.auth!.email,
    assignedTo: req.currentUser?.name || req.auth!.email,
    internalNotes: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.data.eventIssues.unshift(issue);
  logEventAction(req, ctx.hackathon.id, 'issue.created', 'event_issue', issue.id, `Logged issue "${issue.title}".`);
  db.scheduleSave();
  res.status(201).json({ issue });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/issues/:issueId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const issue = db.data.eventIssues.find(
    (i) => i.id === req.params.issueId && i.organizationId === req.auth!.orgId && i.hackathonId === ctx.hackathon.id
  );
  if (!issue) {
    res.status(404).json({ error: 'Issue not found.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['open', 'in_progress', 'escalated', 'resolved', 'closed']).optional(),
    note: z.string().max(600).optional(),
    resolutionNote: z.string().max(600).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid issue update.' });
    return;
  }
  if (parsed.data.status) issue.status = parsed.data.status;
  if (parsed.data.note) {
    issue.internalNotes.push({
      id: makeId('ein'),
      author: req.currentUser?.name || req.auth!.email,
      text: parsed.data.note,
      createdAt: new Date().toISOString(),
    });
  }
  if (parsed.data.resolutionNote !== undefined) issue.resolutionNote = parsed.data.resolutionNote;
  issue.updatedAt = new Date().toISOString();
  logEventAction(req, ctx.hackathon.id, `issue.${issue.status}`, 'event_issue', issue.id, `Updated issue "${issue.title}" to ${issue.status}.`);
  db.scheduleSave();
  res.json({ issue });
});

// ---------------------------------------------------------------------------
// 19. EVENT APPROVAL CENTER (Level 3 — blocks Organizer self-approval!)
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/approvals', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const approvals = db.data.eventApprovals
    .filter((a) => a.organizationId === req.auth!.orgId && a.hackathonId === ctx.hackathon.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ approvals, isOrgOwner: ctx.access.isOrgOwner });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/approvals', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const schema = z.object({
    type: z.enum(['date_change', 'prize_change', 'rule_change', 'eligibility_exception', 'budget_request', 'sponsorship_change', 'event_cancellation', 'result_publication', 'commitment_change', 'other']),
    title: z.string().min(3).max(160),
    description: z.string().min(5).max(2000),
    reason: z.string().max(800).default(''),
    documentRefs: z.array(z.string()).default([]),
    asDraft: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid approval request.' });
    return;
  }
  const status = parsed.data.asDraft ? 'draft' : 'submitted';
  const apr = {
    id: makeId('eapr'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    type: parsed.data.type,
    title: parsed.data.title,
    description: parsed.data.description,
    reason: parsed.data.reason,
    documentRefs: parsed.data.documentRefs,
    requestedByUserId: req.auth!.sub,
    requestedByName: req.currentUser?.name || req.auth!.email,
    status: status as 'draft' | 'submitted',
    history: [
      {
        id: makeId('eah'),
        actor: req.currentUser?.name || req.auth!.email,
        action: status,
        note: status === 'draft' ? 'Saved as draft.' : 'Submitted for Organization Owner/Admin review.',
        createdAt: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.data.eventApprovals.unshift(apr);
  logEventAction(req, ctx.hackathon.id, `approval.${status}`, 'event_approval', apr.id, `${status} request "${apr.title}" (${apr.type}).`);
  db.scheduleSave();
  res.status(201).json({ approval: apr });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/approvals/:approvalId/decide', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  if (!ctx.access.isOrgOwner) {
    logEventAction(req, ctx.hackathon.id, 'security.self_approval_blocked', 'event_approval', req.params.approvalId, 'Blocked Event Organizer from self-approving an event approval request.');
    res.status(403).json({ error: 'Event Organizers cannot approve their own requests. Owner or authorized Admin approval is required.' });
    return;
  }
  const apr = db.data.eventApprovals.find((a) => a.id === req.params.approvalId && a.hackathonId === ctx.hackathon.id && a.organizationId === req.auth!.orgId);
  if (!apr) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  const decision = req.body?.decision;
  if (!['approved', 'rejected', 'changes_requested', 'under_review', 'implemented'].includes(decision)) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  apr.status = decision;
  apr.approverComment = typeof req.body?.comment === 'string' ? req.body.comment.slice(0, 600) : undefined;
  apr.decidedBy = req.currentUser?.name || req.auth!.email;
  apr.decidedAt = new Date().toISOString();
  apr.updatedAt = new Date().toISOString();
  apr.history.push({ id: makeId('eah'), actor: apr.decidedBy, action: decision, note: apr.approverComment || decision, createdAt: apr.decidedAt });
  if (apr.type === 'result_publication' && decision === 'approved') {
    ctx.hackathon.resultPublication = {
      ...ctx.hackathon.resultPublication,
      status: 'published',
      approvedBy: apr.decidedBy,
      approvedAt: apr.decidedAt,
      publishedAt: apr.decidedAt,
    };
  }
  db.scheduleSave();
  res.json({ approval: apr });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/approvals/:approvalId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const apr = db.data.eventApprovals.find((a) => a.id === req.params.approvalId && a.hackathonId === ctx.hackathon.id && a.organizationId === req.auth!.orgId);
  if (!apr) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  const action = req.body?.action;
  if (action === 'submit') apr.status = 'submitted';
  else if (action === 'cancel') apr.status = 'cancelled';
  else {
    res.status(400).json({ error: 'Only submit or cancel actions are permitted here.' });
    return;
  }
  apr.updatedAt = new Date().toISOString();
  apr.history.push({ id: makeId('eah'), actor: req.currentUser?.name || req.auth!.email, action, note: typeof req.body?.note === 'string' ? req.body.note.slice(0, 300) : action, createdAt: apr.updatedAt });
  db.scheduleSave();
  res.json({ approval: apr });
});

// ---------------------------------------------------------------------------
// 20. EVENT STAFF & TASKS MANAGEMENT
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/staff', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['staff.view', 'staff.create', 'staff.manage']);
  if (!ctx) return;
  const staff = db.data.eventStaff.filter((s) => s.organizationId === req.auth!.orgId && s.hackathonId === ctx.hackathon.id);
  const tasks = db.data.eventTasks.filter((t) => t.organizationId === req.auth!.orgId && t.hackathonId === ctx.hackathon.id);
  res.json({ staff, tasks, capabilities: { canManage: ctx.access.permissions.has('staff.create') || ctx.access.permissions.has('staff.manage') } });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/staff', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['staff.create', 'staff.manage']);
  if (!ctx) return;
  const schema = z.object({
    name: z.string().min(2).max(120),
    email: z.string().email(),
    roleLabel: z.string().min(2).max(100),
    assignedArea: z.string().max(120).default('General Ops'),
    shift: z.string().max(80).default('09:00 – 18:00 IST'),
    notes: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff member.' });
    return;
  }
  const member = {
    id: makeId('estaff'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    ...parsed.data,
    status: 'active' as const,
    createdAt: new Date().toISOString(),
  };
  db.data.eventStaff.push(member);
  logEventAction(req, ctx.hackathon.id, 'staff.added', 'event_staff', member.id, `Added event volunteer/staff "${member.name}" (${member.roleLabel}).`);
  db.scheduleSave();
  res.status(201).json({ member });
});

eventOrganizerRouter.delete('/organizer/events/:hackathonId/staff/:staffId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['staff.delete', 'staff.manage']);
  if (!ctx) return;
  const idx = db.data.eventStaff.findIndex((s) => s.id === req.params.staffId && s.organizationId === req.auth!.orgId && s.hackathonId === ctx.hackathon.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }
  db.data.eventStaff.splice(idx, 1);
  db.scheduleSave();
  res.json({ ok: true });
});

eventOrganizerRouter.post('/organizer/events/:hackathonId/tasks', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const schema = z.object({
    title: z.string().min(2).max(160),
    description: z.string().max(800).default(''),
    category: z.enum(['registrations', 'teams', 'rounds', 'submissions', 'judging', 'mentoring', 'logistics', 'comms', 'general']).default('general'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    dueDate: z.string().optional(),
    assigneeName: z.string().max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task.' });
    return;
  }
  const task = {
    id: makeId('etask'),
    organizationId: req.auth!.orgId,
    hackathonId: ctx.hackathon.id,
    title: parsed.data.title,
    description: parsed.data.description,
    category: parsed.data.category,
    priority: parsed.data.priority,
    status: 'pending' as const,
    assigneeUserId: req.auth!.sub,
    assigneeName: parsed.data.assigneeName || req.currentUser?.name || req.auth!.email,
    dueDate: parsed.data.dueDate,
    createdBy: req.currentUser?.name || req.auth!.email,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.data.eventTasks.unshift(task);
  db.scheduleSave();
  res.status(201).json({ task });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/tasks/:taskId', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res);
  if (!ctx) return;
  const t = db.data.eventTasks.find((item) => item.id === req.params.taskId && item.organizationId === req.auth!.orgId && item.hackathonId === ctx.hackathon.id);
  if (!t) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const status = req.body?.status;
  if (['pending', 'in_progress', 'completed', 'blocked'].includes(status)) t.status = status;
  t.updatedAt = new Date().toISOString();
  db.scheduleSave();
  res.json({ task: t });
});

// ---------------------------------------------------------------------------
// 21. EVENT SETTINGS & AUDIT LOGS
// ---------------------------------------------------------------------------
eventOrganizerRouter.get('/organizer/events/:hackathonId/settings', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['settings.view', 'settings.edit', 'settings.manage']);
  if (!ctx) return;
  const h = ctx.hackathon;
  const auditLogs = db.data.auditLogs
    .filter((l) => l.organizationId === req.auth!.orgId && (l.entityId === h.id || l.details.includes(h.id)))
    .slice(0, 40);
  res.json({
    settings: h.eventSettings || {
      waitlistEnabled: true,
      allowTeamJoins: true,
      visibility: 'public',
      notifyOnRegistration: true,
      notifyOnSubmission: true,
    },
    preset: ctx.access.preset,
    presetName: EVENT_PERMISSION_PRESETS.find((p) => p.id === ctx.access.preset)?.name || 'Custom Permissions',
    permissions: Array.from(ctx.access.permissions),
    requireResultApproval: ctx.access.requireResultApproval,
    canEdit: ctx.access.permissions.has('settings.edit') || ctx.access.permissions.has('settings.manage'),
    auditLogs,
  });
});

eventOrganizerRouter.patch('/organizer/events/:hackathonId/settings', (req: AuthRequest, res) => {
  const ctx = requireAssignedEvent(req, res, ['settings.edit', 'settings.manage']);
  if (!ctx) return;
  const schema = z.object({
    waitlistEnabled: z.boolean().optional(),
    allowTeamJoins: z.boolean().optional(),
    visibility: z.enum(['public', 'unlisted', 'private']).optional(),
    notifyOnRegistration: z.boolean().optional(),
    notifyOnSubmission: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  ctx.hackathon.eventSettings = {
    waitlistEnabled: parsed.data.waitlistEnabled ?? ctx.hackathon.eventSettings?.waitlistEnabled ?? true,
    allowTeamJoins: parsed.data.allowTeamJoins ?? ctx.hackathon.eventSettings?.allowTeamJoins ?? true,
    visibility: parsed.data.visibility ?? ctx.hackathon.eventSettings?.visibility ?? 'public',
    notifyOnRegistration: parsed.data.notifyOnRegistration ?? ctx.hackathon.eventSettings?.notifyOnRegistration ?? true,
    notifyOnSubmission: parsed.data.notifyOnSubmission ?? ctx.hackathon.eventSettings?.notifyOnSubmission ?? true,
  };
  logEventAction(req, ctx.hackathon.id, 'event.settings_updated', 'hackathon', ctx.hackathon.id, 'Updated event operational preferences.');
  db.scheduleSave();
  res.json({ settings: ctx.hackathon.eventSettings });
});
