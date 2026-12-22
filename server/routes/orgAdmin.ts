import { Router, type Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { db } from '../db.ts';
import {
  hashPassword,
  verifyPassword,
  recordAuditLog,
  requireAuth,
  type AuthRequest,
} from '../auth.ts';
import {
  ORG_PERMISSION_CATEGORIES,
  canAccessHackathon,
  requireOrgPermission,
  resolveEffectiveOrgPermissions,
  type ResolvedOrgAccess,
} from '../orgPermissions.ts';
import { emitOrgEvent } from '../realtime.ts';
import { isGeminiConfigured, runOrgAdminAssistant } from '../ai.ts';
import type { AdminTask, OrgApprovalRequest } from '../types.ts';

export const orgAdminRouter = Router();
orgAdminRouter.use('/admin', requireAuth);

// Restrict /api/v1/admin/* to active org_admin, org_owner, or super_admin within their organization
orgAdminRouter.use('/admin', (req: AuthRequest, res: Response, next) => {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!['org_admin', 'org_owner', 'super_admin'].includes(req.auth.role)) {
    res.status(403).json({ error: 'Organization Admin workspace access required.' });
    return;
  }
  next();
});

function getAccess(req: AuthRequest): ResolvedOrgAccess {
  return resolveEffectiveOrgPermissions(req.auth!.sub, req.auth!.orgId);
}

function logAdminAction(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string,
  details: string
) {
  recordAuditLog({
    organizationId: req.auth!.orgId,
    actorId: req.auth!.sub,
    actorName: req.currentUser?.name || req.auth!.email,
    action,
    entityType,
    entityId,
    details,
  });
}

function safeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function computeAllowedModules(access: ResolvedOrgAccess): string[] {
  const p = access.permissions;
  const hasAny = (...keys: string[]) => access.isOwner || keys.some((k) => p.has(k));
  const modules: string[] = ['dashboard'];

  if (hasAny('members.view', 'members.invite', 'members.approve_request', 'members.manage')) {
    modules.push('members');
  }
  if (hasAny('hackathon.view', 'hackathon.create', 'hackathon.edit', 'hackathon.publish', 'hackathon.assign_organizer', 'hackathon.monitor')) {
    modules.push('hackathons');
  }
  if (hasAny('sponsorship.view', 'sponsorship.enquiries', 'sponsorship.proposals', 'sponsorship.deliverables')) {
    modules.push('sponsors');
  }
  if (hasAny('finance.budget.view', 'finance.expense.manage', 'finance.invoice.view', 'finance.report.prepare')) {
    modules.push('finance');
  }
  if (hasAny('comms.view', 'comms.announce', 'comms.notify_staff')) {
    modules.push('communications');
  }
  modules.push('tasks');
  modules.push('approvals');
  if (hasAny('resources.view', 'resources.manage', 'resources.allocate')) {
    modules.push('resources');
  }
  if (hasAny('documents.view', 'documents.upload', 'documents.manage')) {
    modules.push('documents');
  }
  if (hasAny('analytics.view', 'analytics.generate', 'analytics.export')) {
    modules.push('analytics');
  }
  modules.push('ai');
  modules.push('notifications');
  modules.push('profile');
  return modules;
}

function sendAccessDenied(req: AuthRequest, res: Response, reason: string) {
  logAdminAction(req, 'security.admin_access_blocked', 'endpoint', req.path, reason);
  res.status(403).json({ error: reason });
}

function hasAnyPerm(access: ResolvedOrgAccess, keys: string[]): boolean {
  return access.isOwner || keys.some((k) => access.permissions.has(k));
}

function visibleHackathons(orgId: string, access: ResolvedOrgAccess) {
  return db.data.hackathons.filter(
    (h) => h.organizationId === orgId && canAccessHackathon(access, h.id)
  );
}

// ---------------------------------------------------------------------------
// 0. LIVE AUTHORIZATION PROFILE (drives dynamic sidebar & immediate updates)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/me/permissions', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const org = db.data.organizations.find((o) => o.id === orgId);
  const scopedHackathons = access.scopedHackathonIds
    ? db.data.hackathons
        .filter((h) => h.organizationId === orgId && access.scopedHackathonIds!.includes(h.id))
        .map((h) => ({ id: h.id, title: h.title }))
    : null;
  res.json({
    organization: org ? { id: org.id, name: org.name, type: org.type, verificationStatus: org.verificationStatus } : null,
    role: access.role,
    isOwner: access.isOwner,
    assignedRoles: access.assignedRoles,
    permissions: Array.from(access.permissions),
    allowedModules: computeAllowedModules(access),
    scopedHackathonIds: access.scopedHackathonIds,
    scopedHackathons,
    categories: ORG_PERMISSION_CATEGORIES,
    updatedAt: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// 1. PERMISSION-DRIVEN ADMIN DASHBOARD
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/dashboard', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const userId = req.auth!.sub;
  const access = getAccess(req);

  const canMembers = hasAnyPerm(access, ['members.view', 'members.invite', 'members.approve_request', 'members.manage']);
  const canHackathons = hasAnyPerm(access, ['hackathon.view', 'hackathon.monitor', 'hackathon.edit', 'hackathon.create']);
  const canSponsors = hasAnyPerm(access, ['sponsorship.view', 'sponsorship.enquiries', 'sponsorship.proposals', 'sponsorship.deliverables']);
  const canFinance = hasAnyPerm(access, ['finance.budget.view', 'finance.expense.manage', 'finance.invoice.view']);

  const myTasks = db.data.orgTasks.filter(
    (t) => t.organizationId === orgId && (access.isOwner || t.assigneeUserId === userId || t.createdByUserId === userId)
  );
  const pendingTasks = myTasks.filter((t) => t.status !== 'completed');
  const completedTasks = myTasks.filter((t) => t.status === 'completed');
  const nowMs = Date.now();
  const overdueTasks = pendingTasks.filter((t) => t.dueDate && new Date(t.dueDate).getTime() < nowMs);
  const upcomingDeadlines = pendingTasks
    .filter((t) => t.dueDate)
    .sort((a, b) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime())
    .slice(0, 5)
    .map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate!, priority: t.priority, status: t.status }));

  const myApprovals = db.data.orgApprovals.filter(
    (a) =>
      a.organizationId === orgId &&
      (access.isOwner || a.requestedByUserId === userId || a.requestedBy === req.currentUser?.name || canAccessHackathon(access, a.hackathonId))
  );
  const pendingApprovalsCount = myApprovals.filter((a) =>
    ['pending', 'submitted', 'under_review', 'changes_requested'].includes(a.status)
  ).length;

  const widgets: Record<string, unknown> = {
    tasks: {
      total: myTasks.length,
      pending: pendingTasks.length,
      completed: completedTasks.length,
      overdue: overdueTasks.length,
      completionPct: myTasks.length ? Math.round((completedTasks.length / myTasks.length) * 100) : 0,
      items: pendingTasks.slice(0, 5).map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate,
        category: t.category,
      })),
    },
    approvals: {
      pending: pendingApprovalsCount,
      items: myApprovals.slice(0, 5).map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        status: a.status,
        amountInr: a.amountInr,
        createdAt: a.createdAt,
      })),
    },
  };

  if (canMembers) {
    const members = db.data.memberships.filter((m) => m.organizationId === orgId);
    const pendingRequests = db.data.orgMembershipRequests.filter((r) => r.organizationId === orgId && r.status === 'pending').length;
    const pendingInvites = db.data.orgStaffInvites.filter((i) => i.organizationId === orgId && i.status === 'pending').length;
    widgets.members = {
      total: members.length,
      active: members.filter((m) => m.status === 'active').length,
      pendingRequests,
      pendingInvites,
    };
  }

  if (canHackathons) {
    const hks = visibleHackathons(orgId, access).filter((h) => !h.archived);
    widgets.hackathons = {
      total: hks.length,
      live: hks.filter((h) => h.status === 'live').length,
      upcoming: hks.filter((h) => h.status === 'published' || h.status === 'draft').length,
      items: hks.slice(0, 4).map((h) => ({
        id: h.id,
        title: h.title,
        status: h.status,
        mode: h.mode,
        registrations: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
        maxParticipants: h.maxParticipants,
        organizers: (h.organizerAssignments || []).map((o) => o.userName),
      })),
    };
  }

  if (canSponsors) {
    const records = db.data.sponsorRecords.filter(
      (r) => r.organizationId === orgId && (!r.hackathonId || canAccessHackathon(access, r.hackathonId))
    );
    const followUps = records.filter((r) => r.followUpDate && r.status !== 'confirmed' && r.status !== 'declined');
    widgets.sponsorship = {
      totalRecords: records.length,
      pendingApproval: records.filter((r) => r.status === 'pending_approval').length,
      confirmed: records.filter((r) => r.status === 'confirmed').length,
      pipelineInr: records
        .filter((r) => ['prospect', 'contacted', 'negotiating', 'pending_approval'].includes(r.status))
        .reduce((s, r) => s + r.proposedAmountInr, 0),
      followUps: followUps.slice(0, 4).map((r) => ({
        id: r.id,
        companyName: r.companyName,
        packageName: r.packageName,
        status: r.status,
        followUpDate: r.followUpDate,
      })),
    };
  }

  if (canFinance) {
    const budget = db.data.orgBudgets.find((b) => b.organizationId === orgId);
    const expenses = db.data.orgExpenses.filter(
      (e) => e.organizationId === orgId && (!e.hackathonId || canAccessHackathon(access, e.hackathonId))
    );
    widgets.finance = {
      totalBudgetInr: access.scopedHackathonIds
        ? (budget?.allocations || [])
            .filter((a) => access.scopedHackathonIds!.includes(a.hackathonId))
            .reduce((s, a) => s + a.amountInr, 0)
        : budget?.totalBudgetInr || 0,
      pendingExpensesCount: expenses.filter((e) => e.status === 'pending').length,
      pendingExpensesInr: expenses.filter((e) => e.status === 'pending').reduce((s, e) => s + e.amountInr, 0),
      approvedSpentInr: expenses
        .filter((e) => e.status === 'approved' || e.status === 'paid')
        .reduce((s, e) => s + e.amountInr, 0),
    };
  }

  const notifications = db.data.notifications
    .filter((n) => n.organizationId === orgId && n.userId === userId)
    .slice(0, 6);

  const recentActivity = db.data.auditLogs
    .filter((a) => a.organizationId === orgId && (access.isOwner || a.actorId === userId || a.action.startsWith('role.') || a.action.startsWith('approval.')))
    .slice(0, 8);

  res.json({
    assignedRoles: access.assignedRoles.map((r) => r.name),
    allowedModules: computeAllowedModules(access),
    scopedHackathonIds: access.scopedHackathonIds,
    widgets,
    upcomingDeadlines,
    notifications,
    recentActivity,
  });
});

// ---------------------------------------------------------------------------
// 2. MEMBER MANAGEMENT (permission-gated + no self-escalation)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/members', requireOrgPermission(['members.view', 'members.invite', 'members.approve_request', 'members.manage']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const members = db.data.memberships
    .filter((m) => m.organizationId === orgId)
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.userId);
      const roleIds = new Set<string>(m.customRoleIds || []);
      if (m.customRoleId) roleIds.add(m.customRoleId);
      const customRoleNames = Array.from(roleIds)
        .map((id) => db.data.orgCustomRoles.find((r) => r.id === id && r.organizationId === orgId)?.name)
        .filter(Boolean) as string[];
      const activityCount = db.data.auditLogs.filter((a) => a.organizationId === orgId && a.actorId === m.userId).length;
      return {
        membershipId: m.id,
        userId: m.userId,
        name: u?.name || 'Unknown',
        email: u?.email || '',
        avatarInitials: u?.avatarInitials || 'U',
        headline: u?.headline || '',
        role: m.role,
        customRoleNames,
        status: m.status,
        skills: u?.skills || [],
        responsibilities: m.responsibilities || '',
        activityCount,
        createdAt: m.createdAt,
        isSelf: m.userId === req.auth!.sub,
      };
    });

  const invites = db.data.orgStaffInvites.filter((i) => i.organizationId === orgId);
  const requests = db.data.orgMembershipRequests.filter((r) => r.organizationId === orgId);
  res.json({
    members,
    invites,
    requests,
    capabilities: {
      canInvite: access.isOwner || access.permissions.has('members.invite'),
      canApproveRequests: access.isOwner || access.permissions.has('members.approve_request'),
      canManage: access.isOwner || access.permissions.has('members.manage'),
    },
  });
});

orgAdminRouter.post('/admin/members/invite', requireOrgPermission('members.invite'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const schema = z.object({
    name: z.string().min(2).max(100),
    email: z.string().email(),
    role: z.enum(['organizer', 'judge', 'mentor', 'sponsor', 'participant']),
    responsibilities: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invitation details.' });
    return;
  }
  const invite = {
    id: `inv_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    role: parsed.data.role,
    responsibilities: parsed.data.responsibilities,
    permissions: access.isOwner ? [] : [],
    status: 'pending' as const,
    invitedBy: req.currentUser?.name || req.auth!.email,
    createdAt: new Date().toISOString(),
  };
  db.data.orgStaffInvites.unshift(invite);
  logAdminAction(req, 'admin.member_invited', 'staffInvite', invite.id, `Invited ${invite.name} (${invite.email}) as ${invite.role}.`);
  db.scheduleSave();
  res.status(201).json({ invite });
});

orgAdminRouter.post('/admin/members/invites/:inviteId/resend', requireOrgPermission('members.invite'), (req: AuthRequest, res) => {
  const inv = db.data.orgStaffInvites.find((i) => i.id === req.params.inviteId && i.organizationId === req.auth!.orgId);
  if (!inv) {
    res.status(404).json({ error: 'Invitation not found.' });
    return;
  }
  inv.status = 'pending';
  inv.createdAt = new Date().toISOString();
  logAdminAction(req, 'admin.invite_resent', 'staffInvite', inv.id, `Re-sent invitation for ${inv.email}.`);
  db.scheduleSave();
  res.json({ invite: inv });
});

orgAdminRouter.delete('/admin/members/invites/:inviteId', requireOrgPermission('members.invite'), (req: AuthRequest, res) => {
  const inv = db.data.orgStaffInvites.find((i) => i.id === req.params.inviteId && i.organizationId === req.auth!.orgId);
  if (!inv) {
    res.status(404).json({ error: 'Invitation not found.' });
    return;
  }
  inv.status = 'revoked';
  logAdminAction(req, 'admin.invite_revoked', 'staffInvite', inv.id, `Revoked invitation for ${inv.email}.`);
  db.scheduleSave();
  res.json({ ok: true });
});

orgAdminRouter.post('/admin/members/requests/:id/decide', requireOrgPermission('members.approve_request'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const request = db.data.orgMembershipRequests.find((r) => r.id === req.params.id && r.organizationId === orgId);
  if (!request) {
    res.status(404).json({ error: 'Membership request not found.' });
    return;
  }
  const parsed = z.object({
    decision: z.enum(['approved', 'rejected']),
    reviewNote: z.string().max(400).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  request.status = parsed.data.decision;
  request.reviewedBy = req.currentUser?.name || req.auth!.email;
  request.reviewNote = parsed.data.reviewNote;
  request.updatedAt = new Date().toISOString();

  if (request.status === 'approved') {
    db.data.orgStaffInvites.unshift({
      id: `inv_${crypto.randomUUID().slice(0, 6)}`,
      organizationId: orgId,
      name: request.name,
      email: request.email,
      role: request.requestedRole === 'team_leader' ? 'participant' : request.requestedRole,
      responsibilities: `Approved membership request: ${request.reason}`,
      permissions: [],
      status: 'pending',
      invitedBy: request.reviewedBy,
      createdAt: new Date().toISOString(),
    });
  }
  logAdminAction(req, `admin.membership_request_${request.status}`, 'membershipRequest', request.id, `${request.status} request from ${request.name} (${request.requestedRole}).`);
  db.scheduleSave();
  res.json({ request });
});

orgAdminRouter.patch('/admin/members/:membershipId', requireOrgPermission('members.manage'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const mem = db.data.memberships.find((m) => m.id === req.params.membershipId && m.organizationId === orgId);
  if (!mem) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  if (mem.userId === req.auth!.sub) {
    sendAccessDenied(req, res, 'Admins cannot modify their own role, status, or permissions.');
    return;
  }
  if (mem.role === 'org_owner' || mem.role === 'super_admin' || mem.role === 'org_admin') {
    sendAccessDenied(req, res, 'Only the Organization Owner can modify Owners or Organization Admins.');
    return;
  }
  const parsed = z.object({
    status: z.enum(['active', 'suspended']).optional(),
    role: z.enum(['organizer', 'judge', 'mentor', 'participant', 'team_leader', 'sponsor']).optional(),
    responsibilities: z.string().max(400).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid member update.' });
    return;
  }
  if (parsed.data.status) mem.status = parsed.data.status;
  if (parsed.data.role) mem.role = parsed.data.role;
  if (parsed.data.responsibilities !== undefined) mem.responsibilities = parsed.data.responsibilities;
  mem.updatedAt = new Date().toISOString();
  logAdminAction(req, 'admin.member_updated', 'membership', mem.id, `Updated member ${mem.id} (role: ${mem.role}, status: ${mem.status}).`);
  db.scheduleSave();
  res.json({ membership: mem });
});

// ---------------------------------------------------------------------------
// 3. HACKATHON ADMINISTRATION (respects hackathon scope)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/hackathons', requireOrgPermission(['hackathon.view', 'hackathon.create', 'hackathon.edit', 'hackathon.publish', 'hackathon.assign_organizer', 'hackathon.monitor']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const hackathons = visibleHackathons(orgId, access).map((h) => ({
    ...h,
    registrationCount: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
    teamCount: db.data.teams.filter((t) => t.hackathonId === h.id).length,
    submissionCount: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
    evaluationCount: db.data.evaluations.filter((e) => e.hackathonId === h.id).length,
    rounds: db.data.rounds
      .filter((r) => r.hackathonId === h.id)
      .sort((a, b) => a.order - b.order)
      .map((r) => ({ id: r.id, name: r.name, status: r.status, type: r.type })),
  }));
  const availableOrganizers = db.data.memberships
    .filter((m) => m.organizationId === orgId && m.status === 'active' && m.role === 'organizer')
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.userId);
      return { userId: m.userId, name: u?.name || m.userId, email: u?.email || '', role: m.role };
    });
  res.json({
    hackathons,
    availableOrganizers,
    scopedHackathonIds: access.scopedHackathonIds,
    capabilities: {
      canCreate: access.isOwner || access.permissions.has('hackathon.create'),
      canEdit: access.isOwner || access.permissions.has('hackathon.edit'),
      canPublish: access.isOwner || access.permissions.has('hackathon.publish'),
      canAssignOrganizer: access.isOwner || access.permissions.has('hackathon.assign_organizer'),
      canMonitor: access.isOwner || access.permissions.has('hackathon.monitor'),
    },
  });
});

orgAdminRouter.patch('/admin/hackathons/:id', requireOrgPermission('hackathon.edit'), (req: AuthRequest, res) => {
  const access = getAccess(req);
  const h = db.data.hackathons.find((x) => x.id === req.params.id && x.organizationId === req.auth!.orgId);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  if (!canAccessHackathon(access, h.id)) {
    sendAccessDenied(req, res, 'You do not have scope access to this hackathon.');
    return;
  }
  const parsed = z.object({
    title: z.string().min(3).max(120).optional(),
    tagline: z.string().min(5).max(220).optional(),
    description: z.string().min(10).max(3000).optional(),
    mode: z.enum(['online', 'hybrid', 'in_person']).optional(),
    prizePool: z.string().min(1).optional(),
    eligibility: z.string().optional(),
    rules: z.string().optional(),
    maxParticipants: z.number().int().min(4).max(50000).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.' });
    return;
  }
  Object.assign(h, parsed.data);
  h.updatedAt = new Date().toISOString();
  logAdminAction(req, 'admin.hackathon_updated', 'hackathon', h.id, `Updated details for "${h.title}".`);
  db.scheduleSave();
  res.json({ hackathon: h });
});

orgAdminRouter.post('/admin/hackathons/:id/organizers', requireOrgPermission('hackathon.assign_organizer'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const h = db.data.hackathons.find((x) => x.id === req.params.id && x.organizationId === orgId);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  if (!canAccessHackathon(access, h.id)) {
    sendAccessDenied(req, res, 'You do not have scope access to assign organizers for this hackathon.');
    return;
  }
  const parsed = z.object({
    userId: z.string().min(1),
    responsibilities: z.string().max(400).default('Manage day-to-day rounds, virtual rooms, and submissions.'),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid organizer assignment.' });
    return;
  }
  const mem = db.data.memberships.find((m) => m.organizationId === orgId && m.userId === parsed.data.userId && m.status === 'active');
  const u = db.data.users.find((usr) => usr.id === parsed.data.userId);
  if (!mem || !u || mem.role !== 'organizer') {
    res.status(400).json({ error: 'Select an active Event Organizer in this organization.' });
    return;
  }
  if (!Array.isArray(h.organizerAssignments)) h.organizerAssignments = [];
  const existing = h.organizerAssignments.find((a) => a.userId === u.id);
  const entry = {
    userId: u.id,
    userName: u.name,
    userEmail: u.email,
    responsibilities: parsed.data.responsibilities,
    permissions: ['manage_rounds', 'manage_meetings', 'manage_submissions', 'manage_announcements'],
    assignedAt: new Date().toISOString(),
  };
  if (existing) Object.assign(existing, entry);
  else h.organizerAssignments.push(entry);
  logAdminAction(req, 'admin.organizer_assigned', 'hackathon', h.id, `Assigned Event Organizer ${u.name} to "${h.title}".`);
  db.scheduleSave();
  res.json({ hackathon: h });
});

orgAdminRouter.post('/admin/hackathons/:id/request-change', requireOrgPermission(['hackathon.edit', 'org.approvals.submit']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const h = db.data.hackathons.find((x) => x.id === req.params.id && x.organizationId === orgId);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  if (!canAccessHackathon(access, h.id)) {
    sendAccessDenied(req, res, 'You do not have scope access to this hackathon.');
    return;
  }
  const parsed = z.object({
    title: z.string().min(3).max(160),
    description: z.string().min(5).max(1500),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a summary and description of the change.' });
    return;
  }
  const now = new Date().toISOString();
  const approval: OrgApprovalRequest = {
    id: `apr_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    hackathonId: h.id,
    title: `Hackathon Change: ${parsed.data.title}`,
    category: 'event_change',
    requestedBy: req.currentUser?.name || req.auth!.email,
    requestedByUserId: req.auth!.sub,
    requestedByRole: req.auth!.role,
    description: parsed.data.description,
    relatedEntityType: 'hackathon',
    relatedEntityId: h.id,
    documentRefs: [],
    status: 'submitted',
    history: [{ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: 'submitted', note: 'Submitted major hackathon change for Owner approval.', createdAt: now }],
    createdAt: now,
    updatedAt: now,
  };
  db.data.orgApprovals.unshift(approval);
  logAdminAction(req, 'admin.hackathon_change_requested', 'orgApproval', approval.id, `Submitted event change request for "${h.title}".`);
  db.scheduleSave();
  res.status(201).json({ approval });
});

// ---------------------------------------------------------------------------
// 4. SPONSORSHIP OPERATIONS (approved packages read-only; exceptions -> Owner)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/sponsorship', requireOrgPermission(['sponsorship.view', 'sponsorship.enquiries', 'sponsorship.proposals', 'sponsorship.deliverables']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const packages = db.data.sponsorPackages.filter((p) => p.organizationId === orgId && p.active);
  const records = db.data.sponsorRecords.filter(
    (r) => r.organizationId === orgId && (!r.hackathonId || canAccessHackathon(access, r.hackathonId))
  );
  const confirmedInr = records.filter((r) => r.status === 'confirmed').reduce((s, r) => s + r.proposedAmountInr, 0);
  const pipelineInr = records
    .filter((r) => ['prospect', 'contacted', 'negotiating', 'pending_approval'].includes(r.status))
    .reduce((s, r) => s + r.proposedAmountInr, 0);
  res.json({
    packages,
    records,
    hackathons: visibleHackathons(orgId, access).map((h) => ({ id: h.id, title: h.title })),
    summary: {
      confirmedInr,
      pipelineInr,
      totalSponsors: records.length,
      pendingApprovals: records.filter((r) => r.status === 'pending_approval').length,
      followUpsDue: records.filter((r) => r.followUpDate && r.status !== 'confirmed' && r.status !== 'declined').length,
    },
    capabilities: {
      canEnquiries: access.isOwner || access.permissions.has('sponsorship.enquiries'),
      canProposals: access.isOwner || access.permissions.has('sponsorship.proposals'),
      canDeliverables: access.isOwner || access.permissions.has('sponsorship.deliverables'),
      isOwner: access.isOwner,
    },
  });
});

orgAdminRouter.post('/admin/sponsorship/records', requireOrgPermission(['sponsorship.enquiries', 'sponsorship.proposals']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const schema = z.object({
    companyName: z.string().min(2).max(120),
    contactName: z.string().min(2).max(100),
    contactEmail: z.string().email(),
    packageId: z.string().optional(),
    hackathonId: z.string().optional(),
    proposedAmountInr: z.number().min(0),
    discountRequestedPct: z.number().min(0).max(100).optional(),
    specialTerms: z.string().max(600).optional(),
    followUpDate: z.string().optional(),
    notes: z.string().max(600).optional().default(''),
    sendProposal: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sponsor record.' });
    return;
  }
  const d = parsed.data;
  if (d.hackathonId && !canAccessHackathon(access, d.hackathonId)) {
    sendAccessDenied(req, res, 'You do not have access to attach sponsors to that hackathon.');
    return;
  }
  const pkg = d.packageId ? db.data.sponsorPackages.find((p) => p.id === d.packageId && p.organizationId === orgId && p.active) : undefined;
  const requiresOwnerApproval =
    !access.isOwner &&
    ((d.discountRequestedPct || 0) > 0 ||
      Boolean(d.specialTerms?.trim()) ||
      Boolean(pkg && d.proposedAmountInr < pkg.priceInr) ||
      !pkg);

  const now = new Date().toISOString();
  const record = {
    id: `spn_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    hackathonId: d.hackathonId || undefined,
    packageId: pkg?.id,
    packageName: pkg?.name || 'Custom Proposal',
    companyName: d.companyName,
    contactName: d.contactName,
    contactEmail: d.contactEmail,
    status: (requiresOwnerApproval ? 'pending_approval' : d.sendProposal ? 'negotiating' : 'contacted') as
      | 'pending_approval'
      | 'negotiating'
      | 'contacted',
    proposedAmountInr: d.proposedAmountInr,
    discountRequestedPct: d.discountRequestedPct,
    specialTerms: d.specialTerms,
    followUpDate: d.followUpDate,
    proposalSentAt: d.sendProposal && !requiresOwnerApproval ? now : undefined,
    deliverables: [
      { id: `del_${crypto.randomUUID().slice(0, 5)}`, title: 'Collect high-resolution logo assets', done: false },
      { id: `del_${crypto.randomUUID().slice(0, 5)}`, title: 'Confirm website & event banner placement', done: false },
    ],
    ownerApproved: access.isOwner && !requiresOwnerApproval,
    notes: d.notes,
    communicationLog: d.sendProposal
      ? [{ id: `cl_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', channel: 'proposal', summary: `Prepared ${pkg?.name || 'custom'} proposal (₹${d.proposedAmountInr.toLocaleString('en-IN')}).`, createdAt: now }]
      : [],
    history: [
      {
        id: `sh_${crypto.randomUUID().slice(0, 5)}`,
        actor: req.currentUser?.name || 'Admin',
        note: requiresOwnerApproval
          ? 'Submitted exception/discount terms to Organization Owner Approval Center.'
          : 'Created sponsor record using Owner-approved package.',
        createdAt: now,
      },
    ],
    createdBy: req.currentUser?.name || 'Admin',
    createdAt: now,
    updatedAt: now,
  };
  db.data.sponsorRecords.unshift(record);

  if (requiresOwnerApproval) {
    db.data.orgApprovals.unshift({
      id: `apr_${crypto.randomUUID().slice(0, 6)}`,
      organizationId: orgId,
      hackathonId: d.hackathonId,
      title: `Sponsorship Request: ${d.companyName} (${record.packageName})`,
      category: (d.discountRequestedPct || 0) > 0 ? 'sponsorship_discount' : pkg ? 'sponsorship_terms' : 'sponsorship_proposal',
      requestedBy: req.currentUser?.name || 'Admin',
      requestedByUserId: req.auth!.sub,
      requestedByRole: req.auth!.role,
      description:
        d.specialTerms ||
        `Proposed ₹${d.proposedAmountInr.toLocaleString('en-IN')}${d.discountRequestedPct ? ` (${d.discountRequestedPct}% discount)` : ''} outside standard approved package terms.`,
      amountInr: d.proposedAmountInr,
      relatedEntityType: 'sponsorRecord',
      relatedEntityId: record.id,
      documentRefs: [],
      status: 'submitted',
      history: [{ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: 'submitted', note: 'Auto-routed for Owner sign-off.', createdAt: now }],
      createdAt: now,
      updatedAt: now,
    });
  }

  logAdminAction(req, 'admin.sponsor_created', 'sponsorRecord', record.id, `Added sponsor "${record.companyName}" (${record.status}).`);
  db.scheduleSave();
  res.status(201).json({ record, approvalSubmitted: requiresOwnerApproval });
});

orgAdminRouter.post('/admin/sponsorship/records/:id/log', requireOrgPermission(['sponsorship.enquiries', 'sponsorship.proposals']), (req: AuthRequest, res) => {
  const rec = db.data.sponsorRecords.find((r) => r.id === req.params.id && r.organizationId === req.auth!.orgId);
  if (!rec) {
    res.status(404).json({ error: 'Sponsor record not found.' });
    return;
  }
  const parsed = z.object({
    channel: z.enum(['email', 'call', 'meeting', 'proposal', 'whatsapp_note']),
    summary: z.string().min(3).max(500),
    followUpDate: z.string().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a communication summary.' });
    return;
  }
  const now = new Date().toISOString();
  if (!Array.isArray(rec.communicationLog)) rec.communicationLog = [];
  rec.communicationLog.unshift({
    id: `cl_${crypto.randomUUID().slice(0, 5)}`,
    actor: req.currentUser?.name || 'Admin',
    channel: parsed.data.channel,
    summary: parsed.data.summary,
    createdAt: now,
  });
  if (parsed.data.followUpDate) rec.followUpDate = parsed.data.followUpDate;
  rec.updatedAt = now;
  db.scheduleSave();
  res.json({ record: rec });
});

orgAdminRouter.patch('/admin/sponsorship/records/:id', requireOrgPermission(['sponsorship.enquiries', 'sponsorship.proposals', 'sponsorship.deliverables']), (req: AuthRequest, res) => {
  const access = getAccess(req);
  const rec = db.data.sponsorRecords.find((r) => r.id === req.params.id && r.organizationId === req.auth!.orgId);
  if (!rec) {
    res.status(404).json({ error: 'Sponsor record not found.' });
    return;
  }
  if (rec.hackathonId && !canAccessHackathon(access, rec.hackathonId)) {
    sendAccessDenied(req, res, 'Sponsor record is outside your hackathon scope.');
    return;
  }
  const parsed = z.object({
    status: z.enum(['prospect', 'contacted', 'negotiating', 'declined']).optional(),
    followUpDate: z.string().optional(),
    notes: z.string().max(600).optional(),
    deliverables: z.array(z.object({ id: z.string(), title: z.string(), done: z.boolean() })).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sponsor update. Note: Confirming special partnerships requires Owner approval.' });
    return;
  }
  if (parsed.data.status) rec.status = parsed.data.status;
  if (parsed.data.followUpDate !== undefined) rec.followUpDate = parsed.data.followUpDate;
  if (parsed.data.notes !== undefined) rec.notes = parsed.data.notes;
  if (parsed.data.deliverables !== undefined) rec.deliverables = parsed.data.deliverables;
  rec.updatedAt = new Date().toISOString();
  rec.history.unshift({ id: `sh_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', note: `Updated record (status: ${rec.status}).`, createdAt: rec.updatedAt });
  logAdminAction(req, 'admin.sponsor_updated', 'sponsorRecord', rec.id, `Updated sponsor "${rec.companyName}".`);
  db.scheduleSave();
  res.json({ record: rec });
});

// ---------------------------------------------------------------------------
// 5. FINANCE & EXPENSES (no self-approval; Owner controls org budget)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/finance', requireOrgPermission(['finance.budget.view', 'finance.expense.manage', 'finance.invoice.view', 'finance.report.prepare']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const budget = db.data.orgBudgets.find((b) => b.organizationId === orgId);
  const hackathons = visibleHackathons(orgId, access);
  const expenses = db.data.orgExpenses.filter(
    (e) => e.organizationId === orgId && (!e.hackathonId || canAccessHackathon(access, e.hackathonId))
  );
  const invoices = access.isOwner || access.permissions.has('finance.invoice.view')
    ? db.data.invoices.filter((i) => i.organizationId === orgId)
    : [];
  const sponsorIncomeInr = access.permissions.has('sponsorship.view') || access.isOwner
    ? db.data.sponsorRecords
        .filter((s) => s.organizationId === orgId && s.status === 'confirmed' && (!s.hackathonId || canAccessHackathon(access, s.hackathonId)))
        .reduce((sum, s) => sum + s.proposedAmountInr, 0)
    : null;

  const visibleAllocations = (budget?.allocations || []).filter((a) => canAccessHackathon(access, a.hackathonId));
  const totalBudgetInr = access.scopedHackathonIds
    ? visibleAllocations.reduce((s, a) => s + a.amountInr, 0)
    : budget?.totalBudgetInr || 0;
  const spentInr = expenses.filter((e) => e.status === 'approved' || e.status === 'paid').reduce((s, e) => s + e.amountInr, 0);
  const pendingInr = expenses.filter((e) => e.status === 'pending').reduce((s, e) => s + e.amountInr, 0);
  const byCategory = ['venue', 'prizes', 'catering', 'marketing', 'software', 'travel', 'swag', 'other'].map((category) => ({
    category,
    amount: expenses.filter((e) => e.category === category && e.status !== 'rejected').reduce((s, e) => s + e.amountInr, 0),
  }));

  res.json({
    fiscalYear: budget?.fiscalYear || 'FY 2026-27',
    allocations: visibleAllocations,
    expenses,
    invoices,
    hackathons: hackathons.map((h) => ({ id: h.id, title: h.title })),
    summary: { totalBudgetInr, spentInr, pendingInr, remainingInr: totalBudgetInr - spentInr, sponsorIncomeInr },
    byCategory,
    capabilities: {
      canManageExpenses: access.isOwner || access.permissions.has('finance.expense.manage'),
      canViewInvoices: access.isOwner || access.permissions.has('finance.invoice.view'),
      canPrepareReports: access.isOwner || access.permissions.has('finance.report.prepare'),
    },
  });
});

orgAdminRouter.post('/admin/finance/expenses', requireOrgPermission('finance.expense.manage'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const parsed = z.object({
    title: z.string().min(2).max(160),
    category: z.enum(['venue', 'prizes', 'catering', 'marketing', 'software', 'travel', 'swag', 'other']),
    vendor: z.string().min(2).max(120),
    amountInr: z.number().min(1),
    gstPct: z.number().min(0).max(28).default(18),
    hackathonId: z.string().optional(),
    receiptNote: z.string().max(300).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense details.' });
    return;
  }
  if (parsed.data.hackathonId && !canAccessHackathon(access, parsed.data.hackathonId)) {
    sendAccessDenied(req, res, 'Cannot record expense for a hackathon outside your scope.');
    return;
  }
  const now = new Date().toISOString();
  const expense = {
    id: `exp_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    hackathonId: parsed.data.hackathonId || undefined,
    title: parsed.data.title,
    category: parsed.data.category,
    vendor: parsed.data.vendor,
    amountInr: parsed.data.amountInr,
    gstPct: parsed.data.gstPct,
    status: 'pending' as const, // Admins never self-approve expenses
    receiptNote: parsed.data.receiptNote,
    requestedBy: req.currentUser?.name || req.auth!.email,
    incurredAt: now,
    createdAt: now,
  };
  db.data.orgExpenses.unshift(expense);
  db.data.orgApprovals.unshift({
    id: `apr_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    hackathonId: expense.hackathonId,
    title: `Expense Approval: ${expense.title} (₹${expense.amountInr.toLocaleString('en-IN')})`,
    category: 'financial',
    requestedBy: expense.requestedBy,
    requestedByUserId: req.auth!.sub,
    requestedByRole: req.auth!.role,
    description: `Vendor: ${expense.vendor} · Category: ${expense.category} · GST: ${expense.gstPct}%${expense.receiptNote ? ` · Ref: ${expense.receiptNote}` : ''}`,
    amountInr: expense.amountInr,
    relatedEntityType: 'orgExpense',
    relatedEntityId: expense.id,
    documentRefs: [],
    status: 'submitted',
    history: [{ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: expense.requestedBy, action: 'submitted', note: 'Submitted to Organization Owner for financial sign-off.', createdAt: now }],
    createdAt: now,
    updatedAt: now,
  });
  logAdminAction(req, 'admin.expense_submitted', 'orgExpense', expense.id, `Submitted expense "${expense.title}" (₹${expense.amountInr.toLocaleString('en-IN')}) for Owner approval.`);
  db.scheduleSave();
  res.status(201).json({ expense });
});

// ---------------------------------------------------------------------------
// 6. COMMUNICATION CENTER (with templates & scoped audiences)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/communications', requireOrgPermission(['comms.view', 'comms.announce', 'comms.notify_staff']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const announcements = db.data.orgAnnouncements.filter(
    (a) => a.organizationId === orgId && (!a.hackathonId || canAccessHackathon(access, a.hackathonId))
  );
  const templates = db.data.orgAnnouncementTemplates.filter((t) => t.organizationId === orgId);
  res.json({
    announcements,
    templates,
    hackathons: visibleHackathons(orgId, access).map((h) => ({ id: h.id, title: h.title })),
    emailConfigured: Boolean(process.env.SMTP_HOST),
    capabilities: {
      canAnnounce: access.isOwner || access.permissions.has('comms.announce'),
      canNotifyStaff: access.isOwner || access.permissions.has('comms.notify_staff'),
    },
  });
});

orgAdminRouter.post('/admin/communications', requireOrgPermission(['comms.announce', 'comms.notify_staff']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const parsed = z.object({
    title: z.string().min(3).max(160),
    body: z.string().min(5).max(3000),
    audience: z.enum(['all_org', 'staff_admins', 'organizers', 'participants', 'hackathon']),
    hackathonId: z.string().optional(),
    channel: z.enum(['in_app', 'email_note']).default('in_app'),
    mode: z.enum(['send_now', 'schedule', 'draft']).default('send_now'),
    scheduledFor: z.string().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' });
    return;
  }
  const d = parsed.data;
  if (!access.isOwner && !access.permissions.has('comms.announce') && !['staff_admins', 'organizers'].includes(d.audience)) {
    sendAccessDenied(req, res, 'Your permission only covers staff and organizer notifications.');
    return;
  }
  if (d.hackathonId && !canAccessHackathon(access, d.hackathonId)) {
    sendAccessDenied(req, res, 'Cannot send announcement to a hackathon outside your scope.');
    return;
  }
  const targets = db.data.memberships.filter((m) => {
    if (m.organizationId !== orgId || m.status !== 'active') return false;
    if (d.audience === 'all_org') return true;
    if (d.audience === 'staff_admins') return ['org_owner', 'org_admin', 'organizer'].includes(m.role);
    if (d.audience === 'organizers') return m.role === 'organizer';
    if (d.audience === 'participants') return ['participant', 'team_leader'].includes(m.role);
    if (d.audience === 'hackathon' && d.hackathonId) {
      return db.data.registrations.some((r) => r.hackathonId === d.hackathonId && r.userId === m.userId);
    }
    return false;
  });
  const status: 'draft' | 'scheduled' | 'sent' = d.mode === 'send_now' ? 'sent' : d.mode === 'schedule' ? 'scheduled' : 'draft';
  const now = new Date().toISOString();
  const item = {
    id: `oann_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    title: d.title,
    body: d.body,
    audience: d.audience,
    hackathonId: d.hackathonId,
    channel: d.channel,
    status,
    scheduledFor: d.scheduledFor,
    sentAt: status === 'sent' ? now : undefined,
    recipientCount: targets.length,
    createdBy: req.currentUser?.name || req.auth!.email,
    createdAt: now,
  };
  db.data.orgAnnouncements.unshift(item);
  if (status === 'sent') {
    for (const m of targets) {
      db.data.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: orgId,
        userId: m.userId,
        title: item.title,
        body: item.body,
        category: 'system',
        read: false,
        createdAt: now,
      });
    }
  }
  logAdminAction(req, `admin.comms_${status}`, 'orgAnnouncement', item.id, `${status === 'sent' ? 'Sent' : 'Saved'} "${item.title}" to ${targets.length} recipient(s).`);
  emitOrgEvent(orgId, 'announcement:created', item);
  db.scheduleSave();
  res.status(201).json({ announcement: item });
});

orgAdminRouter.post('/admin/communications/templates', requireOrgPermission('comms.announce'), (req: AuthRequest, res) => {
  const parsed = z.object({
    name: z.string().min(2).max(80),
    title: z.string().min(3).max(160),
    body: z.string().min(5).max(3000),
    audience: z.enum(['all_org', 'staff_admins', 'organizers', 'participants', 'hackathon']),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid template details.' });
    return;
  }
  const tpl = {
    id: `atpl_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: req.auth!.orgId,
    ...parsed.data,
    createdBy: req.currentUser?.name || req.auth!.email,
    createdAt: new Date().toISOString(),
  };
  db.data.orgAnnouncementTemplates.unshift(tpl);
  db.scheduleSave();
  res.status(201).json({ template: tpl });
});

// ---------------------------------------------------------------------------
// 7. TASKS & WORKFLOW MANAGEMENT
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/tasks', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const userId = req.auth!.sub;
  const access = getAccess(req);
  const tasks = db.data.orgTasks.filter(
    (t) =>
      t.organizationId === orgId &&
      (access.isOwner || access.permissions.has('tasks.assign') || t.assigneeUserId === userId || t.createdByUserId === userId)
  );
  const assignableStaff = db.data.memberships
    .filter((m) => m.organizationId === orgId && m.status === 'active' && ['org_owner', 'org_admin', 'organizer'].includes(m.role))
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.userId);
      return { userId: m.userId, name: u?.name || m.userId, role: m.role };
    });
  res.json({
    tasks,
    assignableStaff,
    hackathons: visibleHackathons(orgId, access).map((h) => ({ id: h.id, title: h.title })),
    capabilities: {
      canCreate: access.isOwner || access.permissions.has('tasks.create') || access.permissions.has('tasks.assign'),
      canAssign: access.isOwner || access.permissions.has('tasks.assign'),
    },
  });
});

orgAdminRouter.post('/admin/tasks', requireOrgPermission(['tasks.create', 'tasks.assign']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const parsed = z.object({
    title: z.string().min(3).max(160),
    description: z.string().max(1500).default(''),
    category: z.enum(['general', 'finance', 'sponsorship', 'events', 'members', 'comms', 'resources', 'documents']).default('general'),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    assigneeUserId: z.string().optional(),
    hackathonId: z.string().optional(),
    dueDate: z.string().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task details.' });
    return;
  }
  const d = parsed.data;
  const targetAssigneeId = access.isOwner || access.permissions.has('tasks.assign')
    ? d.assigneeUserId || req.auth!.sub
    : req.auth!.sub;
  const assignee = db.data.users.find((u) => u.id === targetAssigneeId);
  const now = new Date().toISOString();
  const task: AdminTask = {
    id: `tsk_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    hackathonId: d.hackathonId || undefined,
    title: d.title,
    description: d.description,
    category: d.category,
    priority: d.priority,
    status: 'pending',
    assigneeUserId: targetAssigneeId,
    assigneeName: assignee?.name || req.currentUser?.name || 'Admin',
    createdByUserId: req.auth!.sub,
    createdByName: req.currentUser?.name || req.auth!.email,
    dueDate: d.dueDate || undefined,
    attachmentRefs: [],
    comments: [],
    history: [{ id: `th_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: 'created', note: `Assigned to ${assignee?.name || 'self'}.`, createdAt: now }],
    createdAt: now,
    updatedAt: now,
  };
  db.data.orgTasks.unshift(task);
  if (targetAssigneeId !== req.auth!.sub) {
    db.data.notifications.unshift({
      id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: orgId,
      userId: targetAssigneeId,
      title: `New task assigned: ${task.title}`,
      body: `Priority: ${task.priority}. Assigned by ${task.createdByName}.`,
      category: 'system',
      read: false,
      createdAt: now,
    });
  }
  logAdminAction(req, 'admin.task_created', 'orgTask', task.id, `Created task "${task.title}" (${task.priority}).`);
  db.scheduleSave();
  res.status(201).json({ task });
});

orgAdminRouter.patch('/admin/tasks/:id', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const userId = req.auth!.sub;
  const access = getAccess(req);
  const task = db.data.orgTasks.find((t) => t.id === req.params.id && t.organizationId === orgId);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  if (!access.isOwner && task.assigneeUserId !== userId && task.createdByUserId !== userId && !access.permissions.has('tasks.assign')) {
    sendAccessDenied(req, res, 'You can only update tasks assigned to you.');
    return;
  }
  const parsed = z.object({
    status: z.enum(['pending', 'in_progress', 'under_review', 'completed', 'overdue', 'blocked']).optional(),
    comment: z.string().max(600).optional(),
    escalate: z.boolean().optional(),
    escalationNote: z.string().max(400).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid task update.' });
    return;
  }
  const now = new Date().toISOString();
  const actor = req.currentUser?.name || req.auth!.email;
  if (parsed.data.status) {
    task.status = parsed.data.status;
    task.history.unshift({ id: `th_${crypto.randomUUID().slice(0, 5)}`, actor, action: 'status', note: `Moved to ${task.status.replace(/_/g, ' ')}.`, createdAt: now });
  }
  if (parsed.data.comment?.trim()) {
    task.comments.push({ id: `tc_${crypto.randomUUID().slice(0, 5)}`, author: actor, text: parsed.data.comment.trim(), createdAt: now });
  }
  if (parsed.data.escalate) {
    task.escalated = true;
    task.status = 'blocked';
    task.escalationNote = parsed.data.escalationNote || 'Escalated to Organization Owner for unblock.';
    task.history.unshift({ id: `th_${crypto.randomUUID().slice(0, 5)}`, actor, action: 'escalated', note: task.escalationNote, createdAt: now });
  }
  task.updatedAt = now;
  logAdminAction(req, 'admin.task_updated', 'orgTask', task.id, `Updated task "${task.title}" (${task.status}).`);
  db.scheduleSave();
  res.json({ task });
});

// ---------------------------------------------------------------------------
// 8. APPROVAL REQUESTS (Admins submit & resubmit; NEVER self-approve)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/approvals', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const userId = req.auth!.sub;
  const access = getAccess(req);
  const approvals = db.data.orgApprovals.filter(
    (a) =>
      a.organizationId === orgId &&
      (access.isOwner || a.requestedByUserId === userId || a.requestedBy === req.currentUser?.name || canAccessHackathon(access, a.hackathonId))
  );
  const documents = hasAnyPerm(access, ['documents.view', 'documents.upload'])
    ? db.data.orgDocuments.filter((d) => d.organizationId === orgId && d.visibility !== 'owner_only').map((d) => ({ id: d.id, title: d.title, fileName: d.fileName }))
    : [];
  res.json({
    approvals,
    documents,
    hackathons: visibleHackathons(orgId, access).map((h) => ({ id: h.id, title: h.title })),
    isOwner: access.isOwner,
  });
});

orgAdminRouter.post('/admin/approvals', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const parsed = z.object({
    title: z.string().min(3).max(160),
    category: z.enum([
      'sponsorship_proposal',
      'sponsorship_discount',
      'sponsorship_terms',
      'financial',
      'budget_request',
      'resource_request',
      'permission_request',
      'event_change',
      'partnership',
      'other',
    ]),
    description: z.string().min(5).max(1500),
    hackathonId: z.string().optional(),
    amountInr: z.number().min(0).optional(),
    documentRefs: z.array(z.string()).optional().default([]),
    asDraft: z.boolean().optional().default(false),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid approval request.' });
    return;
  }
  const now = new Date().toISOString();
  const status = parsed.data.asDraft ? 'draft' : 'submitted';
  const item: OrgApprovalRequest = {
    id: `apr_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    hackathonId: parsed.data.hackathonId || undefined,
    title: parsed.data.title,
    category: parsed.data.category,
    requestedBy: req.currentUser?.name || req.auth!.email,
    requestedByUserId: req.auth!.sub,
    requestedByRole: req.auth!.role,
    description: parsed.data.description,
    amountInr: parsed.data.amountInr,
    documentRefs: parsed.data.documentRefs,
    status,
    history: [{ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: status, note: status === 'draft' ? 'Saved as draft.' : 'Submitted for Owner approval.', createdAt: now }],
    createdAt: now,
    updatedAt: now,
  };
  db.data.orgApprovals.unshift(item);
  logAdminAction(req, 'admin.approval_submitted', 'orgApproval', item.id, `Created approval request "${item.title}" (${status}).`);
  db.scheduleSave();
  res.status(201).json({ approval: item });
});

orgAdminRouter.post('/admin/approvals/:id/resubmit', (req: AuthRequest, res) => {
  const item = db.data.orgApprovals.find((a) => a.id === req.params.id && a.organizationId === req.auth!.orgId);
  if (!item) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  if (!['draft', 'changes_requested', 'rejected'].includes(item.status)) {
    res.status(400).json({ error: 'Only draft, rejected, or changes-requested items can be resubmitted.' });
    return;
  }
  const parsed = z.object({ adminResponse: z.string().min(3).max(800) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Add a response before resubmitting.' });
    return;
  }
  const now = new Date().toISOString();
  item.status = 'submitted';
  item.adminResponse = parsed.data.adminResponse;
  item.updatedAt = now;
  item.history.unshift({ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: 'resubmitted', note: parsed.data.adminResponse, createdAt: now });
  logAdminAction(req, 'admin.approval_resubmitted', 'orgApproval', item.id, `Resubmitted approval request "${item.title}".`);
  db.scheduleSave();
  res.json({ approval: item });
});

// Explicit security guard: Admin cannot self-approve
orgAdminRouter.post('/admin/approvals/:id/decide', (req: AuthRequest, res) => {
  sendAccessDenied(req, res, 'Organization Admins cannot approve requests requiring Organization Owner authorization.');
});

// ---------------------------------------------------------------------------
// 9. RESOURCE MANAGEMENT
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/resources', requireOrgPermission(['resources.view', 'resources.manage', 'resources.allocate']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const resources = db.data.orgResources.filter(
    (r) => r.organizationId === orgId && (!r.assignedHackathonId || canAccessHackathon(access, r.assignedHackathonId))
  );
  res.json({
    resources,
    mentors: db.data.mentors.filter((m) => m.organizationId === orgId),
    judges: db.data.judges.filter((j) => j.organizationId === orgId),
    staff: db.data.memberships
      .filter((m) => m.organizationId === orgId && ['org_admin', 'organizer'].includes(m.role) && m.status === 'active')
      .map((m) => {
        const u = db.data.users.find((usr) => usr.id === m.userId);
        return { id: m.userId, name: u?.name || m.userId, role: m.role, responsibilities: m.responsibilities || '' };
      }),
    hackathons: visibleHackathons(orgId, access).map((h) => ({ id: h.id, title: h.title })),
    capabilities: {
      canManage: access.isOwner || access.permissions.has('resources.manage'),
      canAllocate: access.isOwner || access.permissions.has('resources.allocate'),
    },
  });
});

orgAdminRouter.patch('/admin/resources/:id', requireOrgPermission(['resources.manage', 'resources.allocate']), (req: AuthRequest, res) => {
  const access = getAccess(req);
  const r = db.data.orgResources.find((item) => item.id === req.params.id && item.organizationId === req.auth!.orgId);
  if (!r) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }
  const parsed = z.object({
    availability: z.enum(['available', 'allocated', 'maintenance']).optional(),
    assignedHackathonId: z.string().nullable().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid resource update.' });
    return;
  }
  if (parsed.data.assignedHackathonId && !canAccessHackathon(access, parsed.data.assignedHackathonId)) {
    sendAccessDenied(req, res, 'Cannot allocate resource to a hackathon outside your scope.');
    return;
  }
  if (parsed.data.availability) r.availability = parsed.data.availability;
  if (parsed.data.assignedHackathonId !== undefined) {
    r.assignedHackathonId = parsed.data.assignedHackathonId || undefined;
    r.availability = r.assignedHackathonId ? 'allocated' : 'available';
  }
  logAdminAction(req, 'admin.resource_allocated', 'orgResource', r.id, `Updated resource "${r.name}" (${r.availability}).`);
  db.scheduleSave();
  res.json({ resource: r });
});

// ---------------------------------------------------------------------------
// 10. DOCUMENTS & FILES (enforces visibility restrictions)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/documents', requireOrgPermission(['documents.view', 'documents.upload', 'documents.manage']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const documents = db.data.orgDocuments.filter((d) => {
    if (d.organizationId !== orgId) return false;
    if (!access.isOwner && d.visibility === 'owner_only') return false;
    if (d.hackathonId && !canAccessHackathon(access, d.hackathonId)) return false;
    // Category-level access protection for sensitive docs
    if (!access.isOwner) {
      if (d.category === 'financial' && !hasAnyPerm(access, ['finance.budget.view', 'finance.expense.manage', 'finance.invoice.view'])) return false;
      if (d.category === 'sponsorship' && !hasAnyPerm(access, ['sponsorship.view', 'sponsorship.enquiries', 'sponsorship.proposals'])) return false;
    }
    return true;
  });
  res.json({
    documents,
    hackathons: visibleHackathons(orgId, access).map((h) => ({ id: h.id, title: h.title })),
    capabilities: {
      canUpload: access.isOwner || access.permissions.has('documents.upload'),
      canManage: access.isOwner || access.permissions.has('documents.manage'),
    },
  });
});

orgAdminRouter.post('/admin/documents', requireOrgPermission('documents.upload'), (req: AuthRequest, res) => {
  const access = getAccess(req);
  const parsed = z.object({
    title: z.string().min(2).max(160),
    category: z.enum(['verification', 'sponsorship', 'financial', 'hackathon', 'policy', 'other']),
    fileName: z.string().min(2).max(160),
    urlOrRef: z.string().min(2).max(300),
    description: z.string().max(400).optional(),
    visibility: z.enum(['admins', 'organizers', 'public']).default('admins'),
    hackathonId: z.string().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document metadata.' });
    return;
  }
  if (parsed.data.hackathonId && !canAccessHackathon(access, parsed.data.hackathonId)) {
    sendAccessDenied(req, res, 'Cannot attach document to a hackathon outside your scope.');
    return;
  }
  const now = new Date().toISOString();
  const doc = {
    id: `odoc_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: req.auth!.orgId,
    ...parsed.data,
    mimeNote: parsed.data.fileName.split('.').pop()?.toLowerCase() || 'file',
    sizeLabel: 'Metadata record',
    uploadedBy: req.currentUser?.name || req.auth!.email,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  db.data.orgDocuments.unshift(doc);
  logAdminAction(req, 'admin.document_uploaded', 'orgDocument', doc.id, `Uploaded document "${doc.title}" (${doc.category}).`);
  db.scheduleSave();
  res.status(201).json({ document: doc });
});

// ---------------------------------------------------------------------------
// 11. ANALYTICS & REPORTS (strictly permission-filtered)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/analytics', requireOrgPermission(['analytics.view', 'analytics.generate', 'analytics.export']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const canFinance = hasAnyPerm(access, ['finance.budget.view', 'finance.report.prepare']);
  const canSponsors = hasAnyPerm(access, ['sponsorship.view']);
  const canHackathons = hasAnyPerm(access, ['hackathon.view', 'analytics.view']);
  const canMembers = hasAnyPerm(access, ['members.view']);

  const hackathonId = String(req.query.hackathonId || 'all');
  const allHks = visibleHackathons(orgId, access);
  const hks = hackathonId === 'all' ? allHks : allHks.filter((h) => h.id === hackathonId);
  const hkIds = new Set(hks.map((h) => h.id));

  const payload: Record<string, unknown> = {
    hackathons: allHks.map((h) => ({ id: h.id, title: h.title })),
    canExport: access.isOwner || access.permissions.has('analytics.export'),
    authorizedSections: { canFinance, canSponsors, canHackathons, canMembers },
    tasksSummary: (() => {
      const mine = db.data.orgTasks.filter((t) => t.organizationId === orgId && (access.isOwner || t.assigneeUserId === req.auth!.sub));
      return {
        total: mine.length,
        completed: mine.filter((t) => t.status === 'completed').length,
        inProgress: mine.filter((t) => t.status === 'in_progress').length,
        blocked: mine.filter((t) => t.status === 'blocked').length,
      };
    })(),
  };

  if (canHackathons) {
    payload.eventComparison = hks.map((h) => ({
      name: h.title.slice(0, 22),
      registrations: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
      teams: db.data.teams.filter((t) => t.hackathonId === h.id).length,
      submissions: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
    }));
    payload.totalRegistrations = db.data.registrations.filter((r) => r.organizationId === orgId && hkIds.has(r.hackathonId)).length;
    payload.totalTeams = db.data.teams.filter((t) => t.organizationId === orgId && hkIds.has(t.hackathonId)).length;
  }
  if (canSponsors) {
    const sponsors = db.data.sponsorRecords.filter((s) => s.organizationId === orgId && (!s.hackathonId || hkIds.has(s.hackathonId)));
    payload.sponsorshipStats = {
      confirmedInr: sponsors.filter((s) => s.status === 'confirmed').reduce((a, s) => a + s.proposedAmountInr, 0),
      pipelineInr: sponsors.filter((s) => ['prospect', 'contacted', 'negotiating', 'pending_approval'].includes(s.status)).reduce((a, s) => a + s.proposedAmountInr, 0),
      totalRecords: sponsors.length,
    };
  }
  if (canFinance) {
    const expenses = db.data.orgExpenses.filter((e) => e.organizationId === orgId && (!e.hackathonId || hkIds.has(e.hackathonId)));
    payload.financeStats = {
      approvedSpentInr: expenses.filter((e) => e.status === 'approved' || e.status === 'paid').reduce((a, e) => a + e.amountInr, 0),
      pendingInr: expenses.filter((e) => e.status === 'pending').reduce((a, e) => a + e.amountInr, 0),
    };
  }
  if (canMembers) {
    const members = db.data.memberships.filter((m) => m.organizationId === orgId);
    payload.memberStats = {
      total: members.length,
      active: members.filter((m) => m.status === 'active').length,
      pendingRequests: db.data.orgMembershipRequests.filter((r) => r.organizationId === orgId && r.status === 'pending').length,
    };
  }

  res.json(payload);
});

orgAdminRouter.get('/admin/analytics/export', requireOrgPermission('analytics.export'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const access = getAccess(req);
  const type = String(req.query.type || 'tasks');
  if (type === 'finance' && !hasAnyPerm(access, ['finance.budget.view', 'finance.report.prepare'])) {
    sendAccessDenied(req, res, 'Missing permission to export financial reports.');
    return;
  }
  if (type === 'sponsors' && !hasAnyPerm(access, ['sponsorship.view'])) {
    sendAccessDenied(req, res, 'Missing permission to export sponsorship reports.');
    return;
  }
  let csv = '';
  if (type === 'finance') {
    csv = ['Title,Category,Vendor,AmountINR,GSTPct,Status,Date']
      .concat(db.data.orgExpenses.filter((e) => e.organizationId === orgId && (!e.hackathonId || canAccessHackathon(access, e.hackathonId))).map((e) => [e.title, e.category, e.vendor, e.amountInr, e.gstPct, e.status, e.incurredAt].map(safeCsvCell).join(',')))
      .join('\n');
  } else if (type === 'sponsors') {
    csv = ['Company,Package,Status,AmountINR,DiscountPct,OwnerApproved']
      .concat(db.data.sponsorRecords.filter((s) => s.organizationId === orgId && (!s.hackathonId || canAccessHackathon(access, s.hackathonId))).map((s) => [s.companyName, s.packageName, s.status, s.proposedAmountInr, s.discountRequestedPct || 0, s.ownerApproved].map(safeCsvCell).join(',')))
      .join('\n');
  } else if (type === 'hackathons') {
    csv = ['ID,Title,Status,Mode,Registrations,Teams,Submissions']
      .concat(visibleHackathons(orgId, access).map((h) => [
        h.id, h.title, h.status, h.mode,
        db.data.registrations.filter((r) => r.hackathonId === h.id).length,
        db.data.teams.filter((t) => t.hackathonId === h.id).length,
        db.data.submissions.filter((s) => s.hackathonId === h.id).length,
      ].map(safeCsvCell).join(',')))
      .join('\n');
  } else {
    csv = ['Title,Category,Priority,Status,DueDate']
      .concat(db.data.orgTasks.filter((t) => t.organizationId === orgId && (access.isOwner || t.assigneeUserId === req.auth!.sub)).map((t) => [t.title, t.category, t.priority, t.status, t.dueDate || ''].map(safeCsvCell).join(',')))
      .join('\n');
  }
  logAdminAction(req, 'admin.report_exported', 'report', type, `Exported authorized ${type} CSV report.`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="anexa-admin-${type}.csv"`);
  res.send(csv);
});

// ---------------------------------------------------------------------------
// 12. AI ADMIN ASSISTANT (strictly scoped to authorized permissions)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/ai/status', (_req, res) => {
  res.json({
    configured: isGeminiConfigured(),
    notice: isGeminiConfigured()
      ? 'Live Gemini AI Admin Assistant is active and strictly bounded to your assigned permissions.'
      : 'GEMINI_API_KEY is missing. Add it to enable live AI assistance (no simulated answers are returned).',
  });
});

orgAdminRouter.post('/admin/ai/assistant', async (req: AuthRequest, res) => {
  const parsed = z.object({
    question: z.string().min(2).max(1000),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).optional().default([]),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid question.' });
    return;
  }
  const orgId = req.auth!.orgId;
  const org = db.data.organizations.find((o) => o.id === orgId);
  const access = getAccess(req);

  const authorizedData: Record<string, unknown> = {
    assignedRoles: access.assignedRoles.map((r) => r.name),
    myTasks: db.data.orgTasks
      .filter((t) => t.organizationId === orgId && (access.isOwner || t.assigneeUserId === req.auth!.sub))
      .map((t) => ({ title: t.title, status: t.status, priority: t.priority, dueDate: t.dueDate, category: t.category })),
    myApprovals: db.data.orgApprovals
      .filter((a) => a.organizationId === orgId && (access.isOwner || a.requestedByUserId === req.auth!.sub || a.requestedBy === req.currentUser?.name))
      .map((a) => ({ title: a.title, status: a.status, category: a.category, amountInr: a.amountInr })),
  };
  if (hasAnyPerm(access, ['hackathon.view', 'hackathon.monitor'])) {
    authorizedData.hackathons = visibleHackathons(orgId, access).map((h) => ({
      title: h.title,
      status: h.status,
      mode: h.mode,
      registrations: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
      teams: db.data.teams.filter((t) => t.hackathonId === h.id).length,
    }));
  }
  if (hasAnyPerm(access, ['sponsorship.view', 'sponsorship.enquiries'])) {
    authorizedData.approvedPackages = db.data.sponsorPackages
      .filter((p) => p.organizationId === orgId && p.active)
      .map((p) => ({ name: p.name, priceInr: p.priceInr, slotsAvailable: p.totalSlots - p.filledSlots }));
    authorizedData.sponsorRecords = db.data.sponsorRecords
      .filter((s) => s.organizationId === orgId && (!s.hackathonId || canAccessHackathon(access, s.hackathonId)))
      .map((s) => ({ company: s.companyName, package: s.packageName, status: s.status, amountInr: s.proposedAmountInr, followUpDate: s.followUpDate }));
  }
  if (hasAnyPerm(access, ['finance.budget.view', 'finance.expense.manage'])) {
    authorizedData.expenses = db.data.orgExpenses
      .filter((e) => e.organizationId === orgId && (!e.hackathonId || canAccessHackathon(access, e.hackathonId)))
      .map((e) => ({ title: e.title, category: e.category, amountInr: e.amountInr, status: e.status }));
  }
  if (hasAnyPerm(access, ['members.view', 'members.approve_request'])) {
    authorizedData.pendingMemberRequests = db.data.orgMembershipRequests
      .filter((r) => r.organizationId === orgId && r.status === 'pending')
      .map((r) => ({ name: r.name, requestedRole: r.requestedRole, reason: r.reason }));
  }

  try {
    const answer = await runOrgAdminAssistant({
      question: parsed.data.question,
      orgName: org?.name || 'Organization',
      adminName: req.currentUser?.name || req.auth!.email,
      assignedRoles: access.assignedRoles.map((r) => r.name),
      permissionsList: Array.from(access.permissions),
      authorizedSnapshot: JSON.stringify(authorizedData),
      history: parsed.data.history,
    });
    res.json({ answer, advisoryOnly: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI service unavailable.';
    res.status(503).json({ error: msg });
  }
});

// ---------------------------------------------------------------------------
// 13. NOTIFICATIONS & ACTIVITY CENTER
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/notifications', (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const userId = req.auth!.sub;
  const notifications = db.data.notifications.filter((n) => n.organizationId === orgId && n.userId === userId);
  const activity = db.data.auditLogs
    .filter((a) => a.organizationId === orgId && (a.actorId === userId || a.action.startsWith('approval.') || a.action.startsWith('role.') || a.action.startsWith('staff.')))
    .slice(0, 25);
  const user = db.data.users.find((u) => u.id === userId);
  res.json({
    notifications,
    activity,
    prefs: user?.notificationPrefs || { tasks: true, approvals: true, sponsorship: true, finance: true, announcements: true, deadlines: true },
  });
});

orgAdminRouter.post('/admin/notifications/:id/read', (req: AuthRequest, res) => {
  const n = db.data.notifications.find((item) => item.id === req.params.id && item.userId === req.auth!.sub);
  if (n) {
    n.read = true;
    db.scheduleSave();
  }
  res.json({ ok: true });
});

orgAdminRouter.post('/admin/notifications/read-all', (req: AuthRequest, res) => {
  for (const n of db.data.notifications) {
    if (n.organizationId === req.auth!.orgId && n.userId === req.auth!.sub) n.read = true;
  }
  db.scheduleSave();
  res.json({ ok: true });
});

orgAdminRouter.patch('/admin/notifications/prefs', (req: AuthRequest, res) => {
  const user = db.data.users.find((u) => u.id === req.auth!.sub);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const parsed = z.object({
    tasks: z.boolean().optional(),
    approvals: z.boolean().optional(),
    sponsorship: z.boolean().optional(),
    finance: z.boolean().optional(),
    announcements: z.boolean().optional(),
    deadlines: z.boolean().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid preferences.' });
    return;
  }
  user.notificationPrefs = { ...(user.notificationPrefs || {}), ...parsed.data };
  db.scheduleSave();
  res.json({ prefs: user.notificationPrefs });
});

// ---------------------------------------------------------------------------
// 14. ADMIN PROFILE & SETTINGS (read-only permissions; self-service profile)
// ---------------------------------------------------------------------------
orgAdminRouter.get('/admin/profile', (req: AuthRequest, res) => {
  const user = db.data.users.find((u) => u.id === req.auth!.sub);
  const access = getAccess(req);
  const sessions = db.data.securitySessions.filter((s) => s.userId === req.auth!.sub && s.organizationId === req.auth!.orgId);
  const scopedHackathons = access.scopedHackathonIds
    ? db.data.hackathons
        .filter((h) => h.organizationId === req.auth!.orgId && access.scopedHackathonIds!.includes(h.id))
        .map((h) => ({ id: h.id, title: h.title }))
    : null;
  res.json({
    profile: user
      ? {
          id: user.id,
          name: user.name,
          email: user.email,
          headline: user.headline,
          avatarInitials: user.avatarInitials,
          mfaEnabled: Boolean(user.mfaEnabled),
          notificationPrefs: user.notificationPrefs || {},
        }
      : null,
    assignedRoles: access.assignedRoles,
    permissions: Array.from(access.permissions),
    scopedHackathons,
    sessions,
    categories: ORG_PERMISSION_CATEGORIES,
  });
});

orgAdminRouter.patch('/admin/profile', (req: AuthRequest, res) => {
  const user = db.data.users.find((u) => u.id === req.auth!.sub);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const parsed = z.object({
    name: z.string().min(2).max(100).optional(),
    headline: z.string().max(180).optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(8).max(100).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    return;
  }
  if (parsed.data.name) {
    user.name = parsed.data.name;
    user.avatarInitials = parsed.data.name
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('');
  }
  if (parsed.data.headline !== undefined) user.headline = parsed.data.headline;
  if (parsed.data.newPassword) {
    if (user.isDemo) {
      res.status(403).json({ error: 'Demo workspace accounts use managed credentials and cannot change passwords.' });
      return;
    }
    if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.passwordHash, user.salt)) {
      res.status(400).json({ error: 'Current password is required and must match.' });
      return;
    }
    const { salt, hash } = hashPassword(parsed.data.newPassword);
    user.salt = salt;
    user.passwordHash = hash;
    user.passwordChangedAt = new Date().toISOString();
  }
  logAdminAction(req, 'admin.profile_updated', 'user', user.id, 'Updated own admin profile settings.');
  db.scheduleSave();
  res.json({ ok: true, profile: { name: user.name, headline: user.headline, avatarInitials: user.avatarInitials } });
});
