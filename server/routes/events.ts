import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { isSafeHttpUrl, recordAuditLog, requireAuth, requireRoles, toSafeUser, type AuthRequest } from '../auth.ts';
import { db } from '../db.ts';
import { emitOrgEvent, emitTeamEvent } from '../realtime.ts';
import { computeSubmissionSimilarity } from '../utils.ts';

export const eventsRouter = Router();

// --- HACKATHONS ---
eventsRouter.get('/hackathons', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const list = db.data.hackathons
    .filter((h) => h.organizationId === orgId)
    .map((h) => ({
      ...h,
      registrationCount: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
      teamCount: db.data.teams.filter((t) => t.hackathonId === h.id).length,
      submissionCount: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
    }));
  res.json({ hackathons: list });
});

eventsRouter.post(
  '/hackathons',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().min(3).max(120),
      tagline: z.string().min(5).max(220),
      description: z.string().min(10).max(3000),
      mode: z.enum(['online', 'hybrid', 'in_person']).default('hybrid'),
      status: z.enum(['draft', 'published', 'live']).default('draft'),
      bannerUrl: z.string().optional().default('/src/assets/images/hackathon_ai_banner_1797838080485.jpg'),
      themeColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#3949AB'),
      tracks: z.array(z.string().min(1)).min(1),
      startDate: z.string().min(4),
      endDate: z.string().min(4),
      registrationDeadline: z.string().min(4),
      eligibility: z.string().min(3),
      rules: z.string().min(3),
      prizePool: z.string().min(1),
      maxParticipants: z.number().int().min(4).max(10000).default(200),
      minTeamSize: z.number().int().min(1).max(10).default(1),
      maxTeamSize: z.number().int().min(1).max(10).default(4),
      meetingProvider: z.enum(['jitsi', 'google_meet']).default('jitsi'),
      defaultMeetingUrl: z.string().optional().default(''),
      problemStatements: z
        .array(
          z.object({
            id: z.string().optional(),
            title: z.string().min(2),
            track: z.string().min(1),
            description: z.string().min(2),
          })
        )
        .default([]),
      judgingCriteria: z
        .array(
          z.object({
            id: z.string().optional(),
            name: z.string().min(1),
            weight: z.number().min(1).max(100),
            maxScore: z.number().min(1).max(100).default(10),
            description: z.string().default(''),
          })
        )
        .default([]),
      rounds: z
        .array(
          z.object({
            name: z.string().min(2),
            type: z.enum(['ideation', 'coding', 'prototype', 'pitch', 'final']).default('prototype'),
            description: z.string().default(''),
            startTime: z.string(),
            endTime: z.string(),
          })
        )
        .optional()
        .default([]),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid hackathon payload.' });
      return;
    }

    const d = parsed.data;
    if (d.minTeamSize > d.maxTeamSize) {
      res.status(400).json({ error: 'Minimum team size cannot exceed maximum team size.' });
      return;
    }
    const id = `hk_${crypto.randomUUID().slice(0, 8)}`;
    const slug = `${d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${id.slice(-4)}`;
    const now = new Date().toISOString();

    const defaultUrl =
      d.defaultMeetingUrl && isSafeHttpUrl(d.defaultMeetingUrl)
        ? d.defaultMeetingUrl
        : `https://meet.jit.si/ANEXA-${slug}`;

    const hackathon = {
      id,
      organizationId: req.auth!.orgId,
      title: d.title,
      slug,
      tagline: d.tagline,
      description: d.description,
      mode: d.mode,
      status: d.status,
      bannerUrl: d.bannerUrl.startsWith('/') || isSafeHttpUrl(d.bannerUrl)
        ? d.bannerUrl
        : '/src/assets/images/hackathon_ai_banner_1797838080485.jpg',
      themeColor: d.themeColor,
      tracks: d.tracks,
      startDate: d.startDate,
      endDate: d.endDate,
      registrationDeadline: d.registrationDeadline,
      eligibility: d.eligibility,
      rules: d.rules,
      prizePool: d.prizePool,
      maxParticipants: d.maxParticipants,
      minTeamSize: d.minTeamSize,
      maxTeamSize: d.maxTeamSize,
      meetingProvider: d.meetingProvider,
      defaultMeetingUrl: defaultUrl,
      problemStatements: d.problemStatements.map((p, idx) => ({
        id: p.id || `ps_${crypto.randomUUID().slice(0, 6)}_${idx}`,
        ...p,
      })),
      judgingCriteria:
        d.judgingCriteria.length > 0
          ? d.judgingCriteria.map((c, idx) => ({
              id: c.id || `crit_${crypto.randomUUID().slice(0, 6)}_${idx}`,
              ...c,
            }))
          : [
              { id: 'crit_innov', name: 'Innovation', weight: 20, maxScore: 10, description: 'Originality of approach.' },
              { id: 'crit_tech', name: 'Technical Implementation', weight: 25, maxScore: 10, description: 'Working demo and engineering quality.' },
              { id: 'crit_feas', name: 'Feasibility', weight: 20, maxScore: 10, description: 'Practicality and deployment readiness.' },
              { id: 'crit_impact', name: 'Impact', weight: 20, maxScore: 10, description: 'Clarity of user value.' },
              { id: 'crit_pres', name: 'Presentation', weight: 15, maxScore: 10, description: 'Demo communication.' },
            ],
      createdBy: req.auth!.sub,
      isDemoData: false,
      createdAt: now,
      updatedAt: now,
    };

    db.data.hackathons.unshift(hackathon);

    d.rounds.forEach((r, idx) => {
      db.data.rounds.push({
        id: `rnd_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: req.auth!.orgId,
        hackathonId: id,
        name: r.name,
        order: idx + 1,
        type: r.type,
        description: r.description,
        startTime: r.startTime,
        endTime: r.endTime,
        status: idx === 0 && d.status === 'live' ? 'active' : 'upcoming',
      });
    });

    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: d.status === 'draft' ? 'hackathon.draft_created' : 'hackathon.published',
      entityType: 'hackathon',
      entityId: id,
      details: `Created hackathon "${d.title}" (${d.status}).`,
    });
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'hackathon:created', hackathon);
    res.status(201).json({ hackathon });
  }
);

eventsRouter.patch(
  '/hackathons/:id/status',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const parsed = z
      .object({ status: z.enum(['draft', 'published', 'live', 'judging', 'completed']) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const h = db.data.hackathons.find(
      (item) => item.id === req.params.id && item.organizationId === req.auth!.orgId
    );
    if (!h) {
      res.status(404).json({ error: 'Hackathon not found in your organization.' });
      return;
    }
    h.status = parsed.data.status;
    h.updatedAt = new Date().toISOString();
    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: 'hackathon.status_changed',
      entityType: 'hackathon',
      entityId: h.id,
      details: `Updated "${h.title}" status to ${parsed.data.status}.`,
    });
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'hackathon:updated', h);
    res.json({ hackathon: h });
  }
);

// --- REGISTRATIONS ---
eventsRouter.get('/registrations', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const isStaff = ['super_admin', 'org_owner', 'org_admin', 'organizer', 'judge', 'mentor'].includes(req.auth!.role);
  const hackathonId = typeof req.query.hackathonId === 'string' ? req.query.hackathonId : '';
  const list = db.data.registrations.filter((r) => {
    if (r.organizationId !== orgId) return false;
    if (hackathonId && r.hackathonId !== hackathonId) return false;
    if (!isStaff && r.userId !== req.auth!.sub) return false;
    return true;
  });
  res.json({ registrations: list });
});

eventsRouter.post('/registrations', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    hackathonId: z.string().min(1),
    institution: z.string().min(2).max(120),
    trackPreference: z.string().min(1).max(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete registration details.' });
    return;
  }
  const hackathon = db.data.hackathons.find((h) => h.id === parsed.data.hackathonId && h.status !== 'draft');
  if (!hackathon) {
    res.status(404).json({ error: 'Hackathon not available for registration.' });
    return;
  }
  const existing = db.data.registrations.find(
    (r) => r.hackathonId === hackathon.id && r.userId === req.auth!.sub
  );
  if (existing) {
    res.status(409).json({ error: 'You are already registered for this hackathon.' });
    return;
  }
  const reg = {
    id: `reg_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hackathon.organizationId,
    hackathonId: hackathon.id,
    userId: req.auth!.sub,
    userName: req.currentUser!.name,
    userEmail: req.currentUser!.email,
    institution: parsed.data.institution.trim(),
    trackPreference: parsed.data.trackPreference.trim(),
    status: 'approved' as const,
    registeredAt: new Date().toISOString(),
  };
  db.data.registrations.unshift(reg);

  // Ensure membership in that org for cross-org event registration
  const hasMembership = db.data.memberships.some(
    (m) => m.userId === req.auth!.sub && m.organizationId === hackathon.organizationId
  );
  if (!hasMembership) {
    db.data.memberships.push({
      id: `mem_${crypto.randomUUID().slice(0, 8)}`,
      userId: req.auth!.sub,
      organizationId: hackathon.organizationId,
      role: 'participant',
      status: 'active',
      createdAt: new Date().toISOString(),
    });
  }

  db.scheduleSave();
  emitOrgEvent(hackathon.organizationId, 'registration:created', reg);
  res.status(201).json({ registration: reg });
});

eventsRouter.patch(
  '/registrations/:id',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ status: z.enum(['pending', 'approved', 'rejected']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const reg = db.data.registrations.find(
      (r) => r.id === req.params.id && r.organizationId === req.auth!.orgId
    );
    if (!reg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }
    reg.status = parsed.data.status;
    db.scheduleSave();
    res.json({ registration: reg });
  }
);

eventsRouter.get(
  '/participants',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const regs = db.data.registrations.filter((r) => r.organizationId === orgId);
    const seen = new Set<string>();
    const participants = regs
      .filter((r) => {
        if (seen.has(r.userId)) return false;
        seen.add(r.userId);
        return true;
      })
      .map((r) => {
        const user = db.data.users.find((u) => u.id === r.userId);
        const team = db.data.teams.find((t) => t.organizationId === orgId && t.memberIds.includes(r.userId));
        return {
          ...(user ? toSafeUser(user) : { id: r.userId, name: r.userName, email: r.userEmail, skills: [], avatarInitials: r.userName.slice(0, 2).toUpperCase() }),
          institution: r.institution,
          trackPreference: r.trackPreference,
          registrationStatus: r.status,
          teamName: team?.name || 'Unassigned',
        };
      });
    res.json({ participants });
  }
);

// --- TEAMS & INVITATIONS ---
eventsRouter.get('/teams', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const hackathonId = typeof req.query.hackathonId === 'string' ? req.query.hackathonId : '';
  const list = db.data.teams
    .filter((t) => t.organizationId === orgId && (!hackathonId || t.hackathonId === hackathonId))
    .map((t) => ({
      ...t,
      members: t.memberIds
        .map((id) => db.data.users.find((u) => u.id === id))
        .filter(Boolean)
        .map((u) => toSafeUser(u!)),
    }));
  res.json({ teams: list });
});

eventsRouter.post('/teams', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    hackathonId: z.string().min(1),
    name: z.string().min(2).max(80),
    track: z.string().min(1).max(80),
    problemStatementId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid team details.' });
    return;
  }
  const hackathon = db.data.hackathons.find(
    (h) => h.id === parsed.data.hackathonId && h.organizationId === req.auth!.orgId
  );
  if (!hackathon) {
    res.status(404).json({ error: 'Hackathon not found in your organization.' });
    return;
  }
  const id = `tm_${crypto.randomUUID().slice(0, 8)}`;
  const team = {
    id,
    organizationId: req.auth!.orgId,
    hackathonId: hackathon.id,
    name: parsed.data.name.trim(),
    leaderId: req.auth!.sub,
    memberIds: [req.auth!.sub],
    track: parsed.data.track,
    problemStatementId: parsed.data.problemStatementId,
    status: 'forming' as const,
    presentationStatus: 'waiting' as const,
    queueOrder: db.data.teams.filter((t) => t.hackathonId === hackathon.id).length + 1,
    announcement: `Welcome to ${parsed.data.name.trim()}. Share your repository and resources inside this room.`,
    sharedResources: [],
    createdAt: new Date().toISOString(),
  };
  db.data.teams.unshift(team);
  const reg = db.data.registrations.find(
    (r) => r.hackathonId === hackathon.id && r.userId === req.auth!.sub
  );
  if (reg) reg.teamId = id;
  db.scheduleSave();
  emitOrgEvent(req.auth!.orgId, 'team:created', team);
  res.status(201).json({ team });
});

eventsRouter.post('/teams/:teamId/resources', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({ title: z.string().min(2).max(100), url: z.string().url() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !isSafeHttpUrl(parsed.data.url)) {
    res.status(400).json({ error: 'Please provide a valid title and http/https URL.' });
    return;
  }
  const team = db.data.teams.find(
    (t) => t.id === req.params.teamId && t.organizationId === req.auth!.orgId
  );
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  const isStaff = ['super_admin', 'org_owner', 'org_admin', 'organizer', 'mentor'].includes(req.auth!.role);
  if (!isStaff && !team.memberIds.includes(req.auth!.sub)) {
    res.status(403).json({ error: 'Only team members or organizers can add resources to this room.' });
    return;
  }
  const resource = {
    id: `res_${crypto.randomUUID().slice(0, 6)}`,
    title: parsed.data.title.trim(),
    url: parsed.data.url.trim(),
    addedBy: req.currentUser!.name,
  };
  team.sharedResources.push(resource);
  db.scheduleSave();
  emitTeamEvent(team.id, 'team:resource_added', resource);
  res.status(201).json({ resource });
});

eventsRouter.get('/team-invitations', requireAuth, (req: AuthRequest, res) => {
  const list = db.data.teamInvitations.filter(
    (i) =>
      i.organizationId === req.auth!.orgId &&
      (i.inviteeId === req.auth!.sub ||
        i.inviteeEmail.toLowerCase() === req.auth!.email.toLowerCase() ||
        i.inviterId === req.auth!.sub)
  );
  res.json({ invitations: list });
});

eventsRouter.post('/team-invitations', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    teamId: z.string().min(1),
    inviteeEmail: z.string().email(),
    message: z.string().max(300).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid teammate email.' });
    return;
  }
  const team = db.data.teams.find(
    (t) => t.id === parsed.data.teamId && t.organizationId === req.auth!.orgId
  );
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  const targetUser = db.data.users.find(
    (u) => u.email.toLowerCase() === parsed.data.inviteeEmail.toLowerCase()
  );
  const invite = {
    id: `inv_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: req.auth!.orgId,
    hackathonId: team.hackathonId,
    teamId: team.id,
    teamName: team.name,
    inviterId: req.auth!.sub,
    inviteeId: targetUser?.id || '',
    inviteeEmail: parsed.data.inviteeEmail.toLowerCase(),
    message: parsed.data.message,
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
  };
  db.data.teamInvitations.unshift(invite);
  if (targetUser) {
    db.data.notifications.unshift({
      id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: req.auth!.orgId,
      userId: targetUser.id,
      title: `Team Invitation: ${team.name}`,
      body: `${req.currentUser!.name} invited you to join ${team.name}.`,
      category: 'team',
      read: false,
      createdAt: new Date().toISOString(),
    });
  }
  db.scheduleSave();
  res.status(201).json({ invitation: invite });
});

eventsRouter.post('/team-invitations/:id/respond', requireAuth, (req: AuthRequest, res) => {
  const parsed = z.object({ decision: z.enum(['accepted', 'declined']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  const invite = db.data.teamInvitations.find(
    (i) =>
      i.id === req.params.id &&
      i.organizationId === req.auth!.orgId &&
      (i.inviteeId === req.auth!.sub || i.inviteeEmail.toLowerCase() === req.auth!.email.toLowerCase())
  );
  if (!invite) {
    res.status(404).json({ error: 'Invitation not found.' });
    return;
  }
  invite.status = parsed.data.decision;
  if (parsed.data.decision === 'accepted') {
    const team = db.data.teams.find((t) => t.id === invite.teamId);
    if (team && !team.memberIds.includes(req.auth!.sub)) {
      team.memberIds.push(req.auth!.sub);
      team.status = 'active';
    }
  }
  db.scheduleSave();
  res.json({ invitation: invite });
});

// --- ROUNDS ---
eventsRouter.get('/rounds', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const hackathonId = typeof req.query.hackathonId === 'string' ? req.query.hackathonId : '';
  const list = db.data.rounds
    .filter((r) => r.organizationId === orgId && (!hackathonId || r.hackathonId === hackathonId))
    .sort((a, b) => a.order - b.order);
  res.json({ rounds: list });
});

eventsRouter.post(
  '/rounds',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      name: z.string().min(2).max(100),
      type: z.enum(['ideation', 'coding', 'prototype', 'pitch', 'final']),
      description: z.string().max(500).default(''),
      startTime: z.string().min(4),
      endTime: z.string().min(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid round payload.' });
      return;
    }
    const existingCount = db.data.rounds.filter((r) => r.hackathonId === parsed.data.hackathonId).length;
    const round = {
      id: `rnd_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: req.auth!.orgId,
      ...parsed.data,
      order: existingCount + 1,
      status: 'upcoming' as const,
    };
    db.data.rounds.push(round);
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'round:updated', round);
    res.status(201).json({ round });
  }
);

eventsRouter.patch(
  '/rounds/:id/status',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ status: z.enum(['upcoming', 'active', 'completed']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid round status.' });
      return;
    }
    const round = db.data.rounds.find(
      (r) => r.id === req.params.id && r.organizationId === req.auth!.orgId
    );
    if (!round) {
      res.status(404).json({ error: 'Round not found.' });
      return;
    }
    round.status = parsed.data.status;
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'round:updated', round);
    res.json({ round });
  }
);

// --- MEETINGS ---
eventsRouter.get('/meetings', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const list = db.data.meetings
    .filter((m) => m.organizationId === orgId)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  res.json({ meetings: list });
});

eventsRouter.post(
  '/meetings',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer', 'mentor']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      roundId: z.string().optional(),
      teamId: z.string().optional(),
      title: z.string().min(2).max(140),
      provider: z.enum(['jitsi', 'google_meet']).default('jitsi'),
      url: z.string().optional().default(''),
      scheduledAt: z.string().min(4),
      durationMinutes: z.number().int().min(5).max(300).default(30),
      notes: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid meeting details.' });
      return;
    }
    const d = parsed.data;
    const roomSlug = d.title.replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 32);
    const url =
      d.url && isSafeHttpUrl(d.url)
        ? d.url
        : d.provider === 'jitsi'
        ? `https://meet.jit.si/ANEXA-${roomSlug}-${crypto.randomUUID().slice(0, 4)}`
        : 'https://meet.google.com/new';

    const meeting = {
      id: `mtg_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: req.auth!.orgId,
      hackathonId: d.hackathonId,
      roundId: d.roundId,
      teamId: d.teamId,
      title: d.title,
      provider: d.provider,
      url,
      hostName: req.currentUser!.name,
      scheduledAt: d.scheduledAt,
      durationMinutes: d.durationMinutes,
      status: 'scheduled' as const,
      notes: d.notes,
    };
    db.data.meetings.unshift(meeting);
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'meeting:updated', meeting);
    res.status(201).json({ meeting });
  }
);

eventsRouter.patch(
  '/meetings/:id/status',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer', 'judge', 'mentor']),
  (req: AuthRequest, res) => {
    const parsed = z
      .object({ status: z.enum(['scheduled', 'live', 'completed', 'cancelled']) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const meeting = db.data.meetings.find(
      (m) => m.id === req.params.id && m.organizationId === req.auth!.orgId
    );
    if (!meeting) {
      res.status(404).json({ error: 'Meeting not found.' });
      return;
    }
    meeting.status = parsed.data.status;
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'meeting:updated', meeting);
    res.json({ meeting });
  }
);

// --- SUBMISSIONS & INTEGRITY ---
eventsRouter.get('/submissions', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const isStaff = ['super_admin', 'org_owner', 'org_admin', 'organizer', 'judge', 'mentor'].includes(req.auth!.role);
  const myTeamIds = new Set(
    db.data.teams.filter((t) => t.organizationId === orgId && t.memberIds.includes(req.auth!.sub)).map((t) => t.id)
  );
  const list = db.data.submissions
    .filter((s) => s.organizationId === orgId && (isStaff || myTeamIds.has(s.teamId)))
    .map((s) => ({
      ...s,
      versions: db.data.submissionVersions.filter((v) => v.submissionId === s.id).sort((a, b) => b.version - a.version),
      aiAnalysis: db.data.aiAnalyses.find((a) => a.submissionId === s.id) || null,
    }));
  res.json({ submissions: list });
});

eventsRouter.post('/submissions', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    hackathonId: z.string().min(1),
    roundId: z.string().min(1),
    teamId: z.string().min(1),
    title: z.string().min(3).max(140),
    summary: z.string().min(10).max(600),
    problemStatement: z.string().min(5).max(1200),
    solution: z.string().min(5).max(2000),
    techStack: z.array(z.string()).min(1),
    githubUrl: z.string().url().optional().or(z.literal('')),
    demoUrl: z.string().url().optional().or(z.literal('')),
    documentName: z.string().max(120).optional().default('project-brief.pdf'),
    documentText: z.string().max(5000).optional().default(''),
    note: z.string().max(300).optional().default('Initial submission'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid submission fields.' });
    return;
  }
  const d = parsed.data;
  if (d.githubUrl && !isSafeHttpUrl(d.githubUrl)) {
    res.status(400).json({ error: 'GitHub URL must use http or https.' });
    return;
  }
  const team = db.data.teams.find((t) => t.id === d.teamId && t.organizationId === req.auth!.orgId);
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }

  let sub = db.data.submissions.find((s) => s.teamId === d.teamId && s.roundId === d.roundId);
  const now = new Date().toISOString();

  if (sub) {
    sub.title = d.title;
    sub.summary = d.summary;
    sub.problemStatement = d.problemStatement;
    sub.solution = d.solution;
    sub.techStack = d.techStack;
    sub.githubUrl = d.githubUrl || '';
    sub.demoUrl = d.demoUrl || '';
    sub.documentName = d.documentName;
    sub.documentText = d.documentText;
    sub.version += 1;
    sub.status = 'submitted';
    sub.submittedAt = now;
  } else {
    sub = {
      id: `sub_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: req.auth!.orgId,
      hackathonId: d.hackathonId,
      roundId: d.roundId,
      teamId: team.id,
      teamName: team.name,
      title: d.title,
      summary: d.summary,
      problemStatement: d.problemStatement,
      solution: d.solution,
      techStack: d.techStack,
      githubUrl: d.githubUrl || '',
      demoUrl: d.demoUrl || '',
      documentName: d.documentName,
      documentText: d.documentText,
      version: 1,
      status: 'submitted',
      submittedAt: now,
      integrityFlags: { similarityScore: 0, status: 'clear', checkedAt: now },
    };
    db.data.submissions.unshift(sub);
  }

  // Run transparent lexical similarity check across same-hackathon submissions
  const peers = db.data.submissions.filter(
    (s) => s.hackathonId === d.hackathonId && s.organizationId === req.auth!.orgId
  );
  const sim = computeSubmissionSimilarity(sub, peers);
  sub.integrityFlags = {
    ...sim,
    status: sim.similarityScore >= 28 ? 'needs_review' : 'clear',
    checkedAt: now,
  };

  db.data.submissionVersions.unshift({
    id: `sv_${crypto.randomUUID().slice(0, 8)}`,
    submissionId: sub.id,
    organizationId: req.auth!.orgId,
    version: sub.version,
    title: sub.title,
    githubUrl: sub.githubUrl,
    note: d.note,
    createdBy: req.currentUser!.name,
    createdAt: now,
  });

  db.scheduleSave();
  emitOrgEvent(req.auth!.orgId, 'submission:created', sub);
  res.status(201).json({ submission: sub });
});

eventsRouter.patch(
  '/integrity/:submissionId/review',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      status: z.enum(['clear', 'needs_review', 'reviewed']),
      reviewerNote: z.string().min(2).max(600),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please include a short reviewer comment.' });
      return;
    }
    const sub = db.data.submissions.find(
      (s) => s.id === req.params.submissionId && s.organizationId === req.auth!.orgId
    );
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    sub.integrityFlags = {
      ...sub.integrityFlags,
      status: parsed.data.status,
      reviewerNote: parsed.data.reviewerNote,
      checkedAt: new Date().toISOString(),
    };
    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: 'integrity.reviewed',
      entityType: 'submission',
      entityId: sub.id,
      details: `Recorded human integrity review (${parsed.data.status}) for ${sub.teamName}.`,
    });
    db.scheduleSave();
    res.json({ submission: sub });
  }
);
