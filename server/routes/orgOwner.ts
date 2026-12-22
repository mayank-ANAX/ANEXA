import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  isSafeHttpUrl,
  recordAuditLog,
  requireAuth,
  type AuthRequest,
} from '../auth.ts';
import { db } from '../db.ts';
import { emitOrgEvent } from '../realtime.ts';
import { isGeminiConfigured, runOrgOwnerAssistant } from '../ai.ts';
import {
  ALL_ORG_PERMISSION_KEYS,
  DEFAULT_ROLE_TEMPLATES,
  ORG_PERMISSION_CATEGORIES,
  requireOrgPermission,
  requireOwnerOnly,
  resolveEffectiveOrgPermissions,
} from '../orgPermissions.ts';
import {
  EVENT_PERMISSION_CATEGORIES,
  EVENT_PERMISSION_PRESETS,
  normalizeLegacyEventPermissions,
} from '../eventPermissions.ts';
import type { Hackathon, OrgApprovalRequest } from '../types.ts';

export const orgOwnerRouter = Router();

orgOwnerRouter.use('/owner', requireAuth);

function safeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function getOrg(req: AuthRequest) {
  return db.data.organizations.find((o) => o.id === req.auth!.orgId) || null;
}

function logOwnerAction(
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

function getOrgBudget(orgId: string) {
  let b = db.data.orgBudgets.find((item) => item.organizationId === orgId);
  if (!b) {
    b = {
      id: `bdg_${crypto.randomUUID().slice(0, 6)}`,
      organizationId: orgId,
      fiscalYear: 'FY 2026–27',
      totalBudgetInr: 0,
      allocations: [],
      updatedAt: new Date().toISOString(),
    };
    db.data.orgBudgets.push(b);
  }
  return b;
}

function sendAiError(res: Response, err: unknown) {
  const msg = err instanceof Error ? err.message : 'AI request failed.';
  if (msg === 'GEMINI_API_KEY_MISSING') {
    res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Add the key to enable live AI Organization Assistant responses (no fabricated outputs are returned).',
    });
    return;
  }
  res.status(500).json({ error: msg });
}

function parseDaysCutoff(range: string): number {
  const now = Date.now();
  if (range === '7d') return now - 7 * 86400000;
  if (range === '30d') return now - 30 * 86400000;
  if (range === '90d') return now - 90 * 86400000;
  return 0;
}

// ---------------------------------------------------------------------------
// 1. ORGANIZATION OWNER DASHBOARD
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/dashboard', requireOrgPermission(['analytics.view', 'org.profile.view', 'hackathon.view']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const range = String(req.query.range || '30d');
  const since = parseDaysCutoff(range);
  const inRange = (iso: string) => since === 0 || new Date(iso).getTime() >= since;

  const org = getOrg(req);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }

  const hackathons = db.data.hackathons.filter((h) => h.organizationId === orgId && !h.archived);
  const regs = db.data.registrations.filter((r) => r.organizationId === orgId);
  const members = db.data.memberships.filter((m) => m.organizationId === orgId && m.status !== 'invited');
  const staffRoles = new Set(['org_owner', 'org_admin', 'organizer']);
  const staffCount = members.filter((m) => staffRoles.has(m.role)).length;
  const sponsors = db.data.sponsorRecords.filter((s) => s.organizationId === orgId);
  const confirmedSponsorRevenue = sponsors
    .filter((s) => s.status === 'confirmed')
    .reduce((sum, s) => sum + s.proposedAmountInr, 0);
  const pipelineSponsorRevenue = sponsors
    .filter((s) => ['contacted', 'negotiating', 'pending_approval'].includes(s.status))
    .reduce((sum, s) => sum + s.proposedAmountInr, 0);

  const expenses = db.data.orgExpenses.filter((e) => e.organizationId === orgId);
  const totalExpensesInr = expenses
    .filter((e) => e.status === 'approved' || e.status === 'paid')
    .reduce((sum, e) => sum + e.amountInr, 0);
  const pendingExpensesInr = expenses
    .filter((e) => e.status === 'pending')
    .reduce((sum, e) => sum + e.amountInr, 0);

  const budget = getOrgBudget(orgId);
  const sub = db.data.orgSubscriptions.find((s) => s.organizationId === orgId) || null;
  const plan = sub ? db.data.subscriptionPlans.find((p) => p.id === sub.planId) : null;
  const approvals = db.data.orgApprovals.filter((a) => a.organizationId === orgId);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

  const regTrendMap = new Map<string, number>();
  for (const r of regs) {
    if (!inRange(r.registeredAt)) continue;
    const key = new Date(r.registeredAt).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Kolkata',
    });
    regTrendMap.set(key, (regTrendMap.get(key) || 0) + 1);
  }
  const registrationTrend = Array.from(regTrendMap.entries()).map(([label, count]) => ({
    label,
    registrations: count,
  }));

  const hackathonPerf = hackathons.map((h) => ({
    id: h.id,
    title: h.title,
    status: h.status,
    mode: h.mode,
    startDate: h.startDate,
    registrations: regs.filter((r) => r.hackathonId === h.id).length,
    teams: db.data.teams.filter((t) => t.hackathonId === h.id).length,
    submissions: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
    evaluations: db.data.evaluations.filter((e) => e.hackathonId === h.id).length,
    maxParticipants: h.maxParticipants,
  }));

  const recentActivity = db.data.auditLogs
    .filter((a) => a.organizationId === orgId)
    .slice(0, 12);

  const staffActivity = recentActivity
    .filter((a) => {
      const m = members.find((mm) => mm.userId === a.actorId);
      return m && staffRoles.has(m.role);
    })
    .slice(0, 6);

  const notifications = db.data.notifications
    .filter((n) => n.organizationId === orgId && n.userId === req.auth!.sub)
    .slice(0, 8);

  const upcomingEvents = hackathons
    .filter((h) => h.status === 'published' || h.status === 'live' || h.status === 'draft')
    .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
    .slice(0, 5);

  res.json({
    range,
    organization: {
      id: org.id,
      name: org.name,
      verificationStatus: org.verificationStatus || 'verified',
      plan: org.plan,
    },
    kpis: {
      totalHackathons: hackathons.length,
      activeHackathons: hackathons.filter((h) => h.status === 'live' || h.status === 'judging').length,
      upcomingHackathons: hackathons.filter((h) => h.status === 'published').length,
      completedHackathons: hackathons.filter((h) => h.status === 'completed').length,
      totalParticipants: regs.length,
      totalMembers: members.length,
      staffCount,
      sponsorshipRevenueInr: confirmedSponsorRevenue,
      sponsorshipPipelineInr: pipelineSponsorRevenue,
      totalExpensesInr,
      pendingExpensesInr,
      totalBudgetInr: budget.totalBudgetInr,
      pendingApprovals: pendingApprovals.length,
      currentPlanName: plan?.name || org.plan,
      subscriptionStatus: sub?.status || 'active',
      subscriptionRenewal: sub?.currentPeriodEnd || null,
    },
    registrationTrend,
    hackathonPerf,
    sponsorshipSummary: {
      confirmedCount: sponsors.filter((s) => s.status === 'confirmed').length,
      negotiatingCount: sponsors.filter((s) => s.status === 'negotiating' || s.status === 'contacted').length,
      pendingApprovalCount: sponsors.filter((s) => s.status === 'pending_approval').length,
      packagesActive: db.data.sponsorPackages.filter((p) => p.organizationId === orgId && p.active).length,
    },
    financialSummary: [
      { name: 'Budget', amount: budget.totalBudgetInr },
      { name: 'Sponsorship', amount: confirmedSponsorRevenue },
      { name: 'Expenses', amount: totalExpensesInr },
      { name: 'Pending', amount: pendingExpensesInr },
    ],
    upcomingEvents,
    pendingDecisions: pendingApprovals.slice(0, 6),
    recentActivity,
    staffActivity,
    notifications,
  });
});

// ---------------------------------------------------------------------------
// 2. ORGANIZATION PROFILE & BRANDING
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/profile', requireOrgPermission(['org.profile.view', 'org.profile.edit']), (req: AuthRequest, res) => {
  const org = getOrg(req);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  res.json({ organization: org });
});

orgOwnerRouter.patch('/owner/profile', requireOrgPermission('org.profile.edit'), (req: AuthRequest, res) => {
  const org = getOrg(req);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    description: z.string().max(1500).optional(),
    website: z.string().max(300).optional(),
    primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    logoUrl: z.string().max(300).optional(),
    bannerUrl: z.string().max(300).optional(),
    contactEmail: z.string().email().optional().or(z.literal('')),
    contactPhone: z.string().max(30).optional(),
    socialLinks: z
      .object({
        linkedin: z.string().max(300).optional(),
        twitter: z.string().max(300).optional(),
        github: z.string().max(300).optional(),
        instagram: z.string().max(300).optional(),
        youtube: z.string().max(300).optional(),
      })
      .optional(),
    address: z
      .object({
        line1: z.string().max(200).optional(),
        city: z.string().max(80).optional(),
        state: z.string().max(80).optional(),
        pincode: z.string().max(16).optional(),
        country: z.string().max(60).optional(),
      })
      .optional(),
    visibility: z.enum(['public', 'unlisted', 'private']).optional(),
    publicProfileEnabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    return;
  }
  const d = parsed.data;
  for (const urlField of [d.website, d.logoUrl, d.bannerUrl]) {
    if (urlField && !urlField.startsWith('/') && !isSafeHttpUrl(urlField)) {
      res.status(400).json({ error: 'URLs must start with https://, http://, or /' });
      return;
    }
  }
  if (d.name !== undefined) org.name = d.name;
  if (d.description !== undefined) org.description = d.description;
  if (d.website !== undefined) org.website = d.website;
  if (d.primaryColor !== undefined) org.primaryColor = d.primaryColor;
  if (d.logoUrl !== undefined) org.logoUrl = d.logoUrl;
  if (d.bannerUrl !== undefined) org.bannerUrl = d.bannerUrl;
  if (d.contactEmail !== undefined) org.contactEmail = d.contactEmail;
  if (d.contactPhone !== undefined) org.contactPhone = d.contactPhone;
  if (d.socialLinks !== undefined) org.socialLinks = { ...(org.socialLinks || {}), ...d.socialLinks };
  if (d.address !== undefined) org.address = { ...(org.address || {}), ...d.address };
  if (d.visibility !== undefined) org.visibility = d.visibility;
  if (d.publicProfileEnabled !== undefined) org.publicProfileEnabled = d.publicProfileEnabled;

  logOwnerAction(req, 'org.profile_updated', 'organization', org.id, `Updated organization profile & branding for "${org.name}".`);
  db.scheduleSave();
  res.json({ organization: org });
});

orgOwnerRouter.post('/owner/profile/documents', requireOrgPermission('org.profile.edit'), (req: AuthRequest, res) => {
  const org = getOrg(req);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(160),
    type: z.string().min(2).max(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Document name and type are required.' });
    return;
  }
  const doc = {
    id: `doc_${crypto.randomUUID().slice(0, 6)}`,
    name: parsed.data.name,
    type: parsed.data.type,
    status: 'pending' as const,
    uploadedAt: new Date().toISOString(),
  };
  if (!Array.isArray(org.documents)) org.documents = [];
  org.documents.unshift(doc);
  // Mirror in Org Documents repository
  db.data.orgDocuments.unshift({
    id: `odoc_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: org.id,
    title: parsed.data.name,
    category: 'verification',
    fileName: parsed.data.name,
    mimeNote: 'verification-record',
    urlOrRef: `vault://${org.id}/verification/${encodeURIComponent(parsed.data.name)}`,
    visibility: 'owner_only',
    sizeLabel: 'Pending upload',
    uploadedBy: req.currentUser?.name || 'Owner',
    version: 1,
    createdAt: doc.uploadedAt,
    updatedAt: doc.uploadedAt,
  });
  logOwnerAction(req, 'org.verification_doc_uploaded', 'organization', org.id, `Submitted verification document "${doc.name}".`);
  db.scheduleSave();
  res.status(201).json({ document: doc, documents: org.documents });
});

// ---------------------------------------------------------------------------
// 3. ADMIN & STAFF MANAGEMENT
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/staff', requireOrgPermission(['members.view', 'members.manage']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const staffRoles = new Set(['org_owner', 'org_admin', 'organizer', 'judge', 'mentor']);
  const memberships = db.data.memberships
    .filter((m) => m.organizationId === orgId && staffRoles.has(m.role))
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
        status: m.status,
        customRoleId: m.customRoleId || null,
        customRoleIds: Array.from(roleIds),
        customRoleName: customRoleNames.length ? customRoleNames.join(', ') : null,
        customRoleNames,
        scopedHackathonIds: m.scopedHackathonIds || [],
        permissions: m.permissions || [],
        responsibilities: m.responsibilities || '',
        suspendedReason: m.suspendedReason || '',
        lastLoginAt: u?.lastLoginAt || null,
        activityCount,
        createdAt: m.createdAt,
      };
    });
  const invites = db.data.orgStaffInvites.filter((i) => i.organizationId === orgId);
  const roles = db.data.orgCustomRoles.filter((r) => r.organizationId === orgId);
  const hackathons = db.data.hackathons
    .filter((h) => h.organizationId === orgId)
    .map((h) => ({ id: h.id, title: h.title }));
  const staffActivity = db.data.auditLogs
    .filter((a) => a.organizationId === orgId)
    .slice(0, 20);
  res.json({ staff: memberships, invites, roles, hackathons, staffActivity });
});

orgOwnerRouter.post('/owner/staff/invite', requireOrgPermission('members.invite'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const schema = z.object({
    name: z.string().min(2).max(100),
    email: z.string().email(),
    role: z.enum(['org_admin', 'organizer', 'judge', 'mentor', 'sponsor', 'participant']),
    customRoleId: z.string().optional(),
    responsibilities: z.string().max(400).optional().default(''),
    permissions: z.array(z.string()).optional().default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invitation details.' });
    return;
  }
  const d = parsed.data;
  // Security: Admins cannot invite/grant permissions beyond owner-defined custom roles
  const isOwner = req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin';
  if (!isOwner && d.role === 'org_admin') {
    res.status(403).json({ error: 'Only the Organization Owner can appoint Organization Admins.' });
    return;
  }
  const validPerms = isOwner ? d.permissions.filter((p) => ALL_ORG_PERMISSION_KEYS.includes(p)) : [];
  const invite = {
    id: `inv_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: orgId,
    name: d.name,
    email: d.email.toLowerCase(),
    role: d.role,
    customRoleId: d.customRoleId || undefined,
    responsibilities: d.responsibilities,
    permissions: validPerms,
    status: 'pending' as const,
    invitedBy: req.currentUser?.name || req.auth!.email,
    createdAt: new Date().toISOString(),
  };
  db.data.orgStaffInvites.unshift(invite);
  logOwnerAction(req, 'staff.invited', 'staffInvite', invite.id, `Invited ${invite.name} (${invite.email}) as ${invite.role}.`);
  db.scheduleSave();
  res.status(201).json({ invite });
});

orgOwnerRouter.patch('/owner/staff/:membershipId', requireOwnerOnly, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const mem = db.data.memberships.find((m) => m.id === req.params.membershipId && m.organizationId === orgId);
  if (!mem) {
    res.status(404).json({ error: 'Staff membership not found.' });
    return;
  }
  if (mem.role === 'org_owner' && mem.userId !== req.auth!.sub) {
    res.status(403).json({ error: 'Cannot alter another Organization Owner.' });
    return;
  }
  const schema = z.object({
    role: z.enum(['org_admin', 'organizer', 'judge', 'mentor', 'participant']).optional(),
    status: z.enum(['active', 'suspended']).optional(),
    customRoleId: z.string().nullable().optional(),
    customRoleIds: z.array(z.string()).optional(),
    scopedHackathonIds: z.array(z.string()).optional(),
    permissions: z.array(z.string()).optional(),
    responsibilities: z.string().max(400).optional(),
    suspendedReason: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff update.' });
    return;
  }
  const d = parsed.data;
  if (mem.userId === req.auth!.sub && d.status === 'suspended') {
    res.status(400).json({ error: 'You cannot suspend your own Owner access.' });
    return;
  }
  if (d.role && mem.role !== 'org_owner') mem.role = d.role;
  if (d.status) mem.status = d.status;
  if (d.customRoleIds !== undefined) {
    const validIds = d.customRoleIds.filter((id) =>
      db.data.orgCustomRoles.some((r) => r.id === id && r.organizationId === orgId)
    );
    mem.customRoleIds = Array.from(new Set(validIds));
    mem.customRoleId = mem.customRoleIds[0] || undefined;
  } else if (d.customRoleId !== undefined) {
    mem.customRoleId = d.customRoleId || undefined;
    mem.customRoleIds = d.customRoleId ? [d.customRoleId] : [];
  }
  if (d.scopedHackathonIds !== undefined) {
    mem.scopedHackathonIds = d.scopedHackathonIds.filter((hid) =>
      db.data.hackathons.some((h) => h.id === hid && h.organizationId === orgId)
    );
  }
  if (d.permissions !== undefined) mem.permissions = d.permissions.filter((p) => ALL_ORG_PERMISSION_KEYS.includes(p));
  if (d.responsibilities !== undefined) mem.responsibilities = d.responsibilities;
  if (d.suspendedReason !== undefined) mem.suspendedReason = d.suspendedReason;
  mem.updatedAt = new Date().toISOString();
  logOwnerAction(
    req,
    'staff.permissions_updated',
    'membership',
    mem.id,
    `Updated access for ${mem.userId} (roles: ${(mem.customRoleIds || []).length}, scope: ${(mem.scopedHackathonIds || []).length || 'org-wide'}).`
  );
  db.scheduleSave();
  res.json({ membership: mem });
});

orgOwnerRouter.delete('/owner/staff/:membershipId', requireOwnerOnly, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const mem = db.data.memberships.find((m) => m.id === req.params.membershipId && m.organizationId === orgId);
  if (!mem) {
    res.status(404).json({ error: 'Staff membership not found.' });
    return;
  }
  if (mem.role === 'org_owner') {
    res.status(403).json({ error: 'Organization Owner cannot be removed through staff management.' });
    return;
  }
  db.data.memberships = db.data.memberships.filter((m) => m.id !== mem.id);
  logOwnerAction(req, 'staff.removed', 'membership', mem.id, `Removed ${mem.role} membership (${mem.userId}) from organization.`);
  db.scheduleSave();
  res.json({ ok: true });
});

orgOwnerRouter.delete('/owner/invites/:inviteId', requireOrgPermission('members.invite'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const inv = db.data.orgStaffInvites.find((i) => i.id === req.params.inviteId && i.organizationId === orgId);
  if (!inv) {
    res.status(404).json({ error: 'Invitation not found.' });
    return;
  }
  inv.status = 'revoked';
  logOwnerAction(req, 'staff.invite_revoked', 'staffInvite', inv.id, `Revoked invitation for ${inv.email}.`);
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 4. CUSTOM ROLES & PERMISSIONS BUILDER (OWNER ONLY FOR MUTATIONS)
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/roles', requireOwnerOnly, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const roles = db.data.orgCustomRoles
    .filter((r) => r.organizationId === orgId)
    .map((r) => ({
      ...r,
      assignedUsers: db.data.memberships
        .filter((m) => m.organizationId === orgId && m.customRoleId === r.id)
        .map((m) => {
          const u = db.data.users.find((usr) => usr.id === m.userId);
          return { membershipId: m.id, userId: m.userId, name: u?.name || m.userId, email: u?.email || '', role: m.role };
        }),
    }));
  const assignableStaff = db.data.memberships
    .filter((m) => m.organizationId === orgId && ['org_admin', 'organizer'].includes(m.role) && m.status === 'active')
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.userId);
      return { membershipId: m.id, userId: m.userId, name: u?.name || m.userId, email: u?.email || '', role: m.role, customRoleId: m.customRoleId || null };
    });
  res.json({
    roles,
    categories: ORG_PERMISSION_CATEGORIES,
    templates: DEFAULT_ROLE_TEMPLATES,
    assignableStaff,
  });
});

orgOwnerRouter.post('/owner/roles', requireOwnerOnly, (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
    description: z.string().max(400),
    permissions: z.array(z.string()).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Role name and at least one permission are required.' });
    return;
  }
  const cleanPerms = Array.from(new Set(parsed.data.permissions.filter((p) => ALL_ORG_PERMISSION_KEYS.includes(p))));
  if (!cleanPerms.length) {
    res.status(400).json({ error: 'Select at least one valid permission.' });
    return;
  }
  const now = new Date().toISOString();
  const role = {
    id: `role_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: req.auth!.orgId,
    name: parsed.data.name,
    description: parsed.data.description,
    permissions: cleanPerms,
    isTemplate: false,
    createdBy: req.currentUser?.name || 'Owner',
    createdAt: now,
    updatedAt: now,
  };
  db.data.orgCustomRoles.unshift(role);
  logOwnerAction(req, 'role.created', 'orgCustomRole', role.id, `Created custom role "${role.name}" with ${role.permissions.length} permission(s).`);
  db.scheduleSave();
  res.status(201).json({ role });
});

orgOwnerRouter.patch('/owner/roles/:roleId', requireOwnerOnly, (req: AuthRequest, res) => {
  const role = db.data.orgCustomRoles.find((r) => r.id === req.params.roleId && r.organizationId === req.auth!.orgId);
  if (!role) {
    res.status(404).json({ error: 'Custom role not found.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(80).optional(),
    description: z.string().max(400).optional(),
    permissions: z.array(z.string()).min(1).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid role update.' });
    return;
  }
  if (parsed.data.name !== undefined) role.name = parsed.data.name;
  if (parsed.data.description !== undefined) role.description = parsed.data.description;
  if (parsed.data.permissions !== undefined) {
    role.permissions = Array.from(new Set(parsed.data.permissions.filter((p) => ALL_ORG_PERMISSION_KEYS.includes(p))));
  }
  role.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'role.updated', 'orgCustomRole', role.id, `Updated custom role "${role.name}" (${role.permissions.length} permission(s)).`);
  db.scheduleSave();
  res.json({ role });
});

orgOwnerRouter.delete('/owner/roles/:roleId', requireOwnerOnly, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const role = db.data.orgCustomRoles.find((r) => r.id === req.params.roleId && r.organizationId === orgId);
  if (!role) {
    res.status(404).json({ error: 'Custom role not found.' });
    return;
  }
  for (const m of db.data.memberships) {
    if (m.organizationId === orgId && m.customRoleId === role.id) {
      m.customRoleId = undefined;
    }
  }
  db.data.orgCustomRoles = db.data.orgCustomRoles.filter((r) => r.id !== role.id);
  logOwnerAction(req, 'role.revoked', 'orgCustomRole', role.id, `Revoked custom role "${role.name}" and cleared assigned references.`);
  db.scheduleSave();
  res.json({ ok: true });
});

orgOwnerRouter.post('/owner/roles/:roleId/assign', requireOwnerOnly, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const role = db.data.orgCustomRoles.find((r) => r.id === req.params.roleId && r.organizationId === orgId);
  if (!role) {
    res.status(404).json({ error: 'Custom role not found.' });
    return;
  }
  const parsed = z.object({ membershipId: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Membership ID is required.' });
    return;
  }
  const mem = db.data.memberships.find((m) => m.id === parsed.data.membershipId && m.organizationId === orgId);
  if (!mem || mem.role === 'org_owner') {
    res.status(400).json({ error: 'Select a valid non-Owner administrator or organizer.' });
    return;
  }
  mem.customRoleId = role.id;
  mem.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'role.assigned', 'membership', mem.id, `Assigned role "${role.name}" to membership ${mem.id}.`);
  db.scheduleSave();
  res.json({ membership: mem });
});

// ---------------------------------------------------------------------------
// 5. MEMBER MANAGEMENT
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/members', requireOrgPermission(['members.view', 'members.manage']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const members = db.data.memberships
    .filter((m) => m.organizationId === orgId)
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.userId);
      const regsCount = db.data.registrations.filter((r) => r.organizationId === orgId && r.userId === m.userId).length;
      const customRole = m.customRoleId
        ? db.data.orgCustomRoles.find((r) => r.id === m.customRoleId && r.organizationId === orgId)?.name
        : undefined;
      return {
        membershipId: m.id,
        userId: m.userId,
        name: u?.name || 'Unknown',
        email: u?.email || '',
        avatarInitials: u?.avatarInitials || 'U',
        role: m.role,
        customRoleName: customRole || null,
        status: m.status,
        registrationsCount: regsCount,
        skills: u?.skills || [],
        createdAt: m.createdAt,
      };
    });
  res.json({ members });
});

orgOwnerRouter.patch('/owner/members/:membershipId', requireOrgPermission('members.manage'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const mem = db.data.memberships.find((m) => m.id === req.params.membershipId && m.organizationId === orgId);
  if (!mem) {
    res.status(404).json({ error: 'Member not found.' });
    return;
  }
  if (mem.role === 'org_owner') {
    res.status(403).json({ error: 'Cannot alter Organization Owner membership.' });
    return;
  }
  const parsed = z.object({ status: z.enum(['active', 'suspended']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  mem.status = parsed.data.status;
  mem.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'member.status_updated', 'membership', mem.id, `Set member status to ${mem.status}.`);
  db.scheduleSave();
  res.json({ membership: mem });
});

// ---------------------------------------------------------------------------
// 6. HACKATHON MANAGEMENT (OWNER OVERSIGHT + ORGANIZER ASSIGNMENT)
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/hackathons', requireOrgPermission(['hackathon.view', 'hackathon.monitor']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const hackathons = db.data.hackathons
    .filter((h) => h.organizationId === orgId)
    .map((h) => ({
      ...h,
      registrationCount: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
      teamCount: db.data.teams.filter((t) => t.hackathonId === h.id).length,
      submissionCount: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
      evaluationCount: db.data.evaluations.filter((e) => e.hackathonId === h.id).length,
      roundsCount: db.data.rounds.filter((r) => r.hackathonId === h.id).length,
      openIssuesCount: db.data.technicalIssues.filter((i) => i.hackathonId === h.id && i.status !== 'resolved').length,
      complaintsCount: db.data.supportTickets.filter((t) => t.organizationId === orgId && t.relatedEntityId === h.id).length,
    }));

  const availableOrganizers = db.data.memberships
    .filter((m) => m.organizationId === orgId && m.status === 'active' && ['organizer', 'org_admin'].includes(m.role))
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.userId);
      return { userId: m.userId, name: u?.name || m.userId, email: u?.email || '', role: m.role };
    });

  res.json({ hackathons, availableOrganizers });
});

orgOwnerRouter.patch('/owner/hackathons/:id', requireOrgPermission('hackathon.edit'), (req: AuthRequest, res) => {
  const h = db.data.hackathons.find((item) => item.id === req.params.id && item.organizationId === req.auth!.orgId);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  const schema = z.object({
    title: z.string().min(3).max(120).optional(),
    tagline: z.string().min(5).max(220).optional(),
    description: z.string().min(10).max(3000).optional(),
    mode: z.enum(['online', 'hybrid', 'in_person']).optional(),
    prizePool: z.string().min(1).optional(),
    eligibility: z.string().optional(),
    rules: z.string().optional(),
    maxParticipants: z.number().int().min(4).max(50000).optional(),
    minTeamSize: z.number().int().min(1).max(10).optional(),
    maxTeamSize: z.number().int().min(1).max(10).optional(),
    publishMode: z.enum(['direct', 'organizer_review']).optional(),
    allocatedBudgetInr: z.number().min(0).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid hackathon update.' });
    return;
  }
  Object.assign(h, parsed.data);
  h.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'hackathon.updated', 'hackathon', h.id, `Updated configuration for "${h.title}".`);
  db.scheduleSave();
  res.json({ hackathon: h });
});

orgOwnerRouter.post('/owner/hackathons/:id/organizers', requireOrgPermission('hackathon.assign_organizer'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const h = db.data.hackathons.find((item) => item.id === req.params.id && item.organizationId === orgId);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  const schema = z.object({
    userId: z.string().min(1),
    preset: z.enum(['full_event_manager', 'registration_team_manager', 'judge_eval_manager', 'comms_schedule_manager', 'custom']).optional(),
    responsibilities: z.string().max(400).default('Manage day-to-day rounds, virtual rooms, and submissions.'),
    permissions: z.array(z.string()).default([]),
    requireResultApproval: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organizer assignment.' });
    return;
  }
  const mem = db.data.memberships.find((m) => m.organizationId === orgId && m.userId === parsed.data.userId && m.status === 'active');
  const u = db.data.users.find((usr) => usr.id === parsed.data.userId);
  if (!mem || !u) {
    res.status(404).json({ error: 'User is not an active member of this organization.' });
    return;
  }
  const presetDef = parsed.data.preset
    ? EVENT_PERMISSION_PRESETS.find((p) => p.id === parsed.data.preset)
    : undefined;
  const resolvedPerms =
    presetDef && presetDef.id !== 'custom' && parsed.data.permissions.length === 0
      ? [...presetDef.permissions]
      : parsed.data.permissions.length > 0
      ? normalizeLegacyEventPermissions(parsed.data.permissions)
      : [...(EVENT_PERMISSION_PRESETS.find((p) => p.id === 'full_event_manager')?.permissions || [])];

  if (!Array.isArray(h.organizerAssignments)) h.organizerAssignments = [];
  const existing = h.organizerAssignments.find((a) => a.userId === u.id);
  const entry = {
    userId: u.id,
    userName: u.name,
    userEmail: u.email,
    preset: parsed.data.preset || 'custom',
    responsibilities: parsed.data.responsibilities,
    permissions: resolvedPerms,
    requireResultApproval: parsed.data.requireResultApproval !== undefined ? parsed.data.requireResultApproval : true,
    assignedAt: new Date().toISOString(),
  };
  if (existing) {
    Object.assign(existing, entry);
  } else {
    h.organizerAssignments.push(entry);
  }
  h.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'hackathon.organizer_assigned', 'hackathon', h.id, `Assigned ${u.name} (${entry.preset}) to "${h.title}" with ${resolvedPerms.length} event permission(s).`);
  db.scheduleSave();
  res.json({ hackathon: h, assignment: entry });
});

orgOwnerRouter.get('/owner/hackathons/organizer-permission-schema', requireOrgPermission('hackathon.assign_organizer'), (_req: AuthRequest, res) => {
  res.json({
    categories: EVENT_PERMISSION_CATEGORIES,
    presets: EVENT_PERMISSION_PRESETS,
  });
});

orgOwnerRouter.delete('/owner/hackathons/:id/organizers/:userId', requireOrgPermission('hackathon.assign_organizer'), (req: AuthRequest, res) => {
  const h = db.data.hackathons.find((item) => item.id === req.params.id && item.organizationId === req.auth!.orgId);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  h.organizerAssignments = (h.organizerAssignments || []).filter((a) => a.userId !== req.params.userId);
  h.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'hackathon.organizer_removed', 'hackathon', h.id, `Removed organizer ${req.params.userId} from "${h.title}".`);
  db.scheduleSave();
  res.json({ hackathon: h });
});

orgOwnerRouter.post('/owner/hackathons/:id/action', requireOwnerOnly, (req: AuthRequest, res) => {
  const h = db.data.hackathons.find((item) => item.id === req.params.id && item.organizationId === req.auth!.orgId);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  const schema = z.object({
    action: z.enum(['publish', 'request_review', 'approve_review', 'pause', 'resume', 'complete', 'archive', 'unarchive', 'cancel']),
    reason: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid event action.' });
    return;
  }
  const { action, reason } = parsed.data;
  if (action === 'publish') {
    h.status = 'published';
    h.reviewStatus = 'approved';
    h.paused = false;
  } else if (action === 'request_review') {
    h.status = 'draft';
    h.publishMode = 'organizer_review';
    h.reviewStatus = 'pending_review';
  } else if (action === 'approve_review') {
    h.reviewStatus = 'approved';
    h.status = 'published';
  } else if (action === 'pause') {
    h.paused = true;
    h.pauseReason = reason || 'Temporarily paused by Organization Owner.';
  } else if (action === 'resume') {
    h.paused = false;
    h.pauseReason = undefined;
  } else if (action === 'complete') {
    h.status = 'completed';
    h.paused = false;
  } else if (action === 'archive') {
    h.archived = true;
  } else if (action === 'unarchive') {
    h.archived = false;
  } else if (action === 'cancel') {
    h.status = 'draft';
    h.paused = true;
    h.cancelReason = reason || 'Cancelled by Organization Owner.';
  }
  h.updatedAt = new Date().toISOString();
  logOwnerAction(req, `hackathon.${action}`, 'hackathon', h.id, `${action.replace('_', ' ')} on "${h.title}"${reason ? ` — ${reason}` : ''}.`);
  emitOrgEvent(req.auth!.orgId, 'hackathon:updated', { id: h.id, status: h.status });
  db.scheduleSave();
  res.json({ hackathon: h });
});

// ---------------------------------------------------------------------------
// 7. MULTI-EVENT COMMAND CENTER
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/command-center', requireOrgPermission(['hackathon.monitor', 'hackathon.view']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const hackathons = db.data.hackathons.filter((h) => h.organizationId === orgId && !h.archived);
  const meetings = db.data.meetings.filter((m) => m.organizationId === orgId);
  const rounds = db.data.rounds.filter((r) => r.organizationId === orgId);
  const issues = db.data.technicalIssues.filter((i) => i.organizationId === orgId && i.status !== 'resolved');
  const pendingApprovals = db.data.orgApprovals.filter((a) => a.organizationId === orgId && a.status === 'pending');

  const conflicts: { id: string; hostName: string; detail: string }[] = [];
  for (let i = 0; i < meetings.length; i++) {
    for (let j = i + 1; j < meetings.length; j++) {
      const a = meetings[i];
      const b = meetings[j];
      if (a.hostName !== b.hostName || a.status === 'cancelled' || b.status === 'cancelled') continue;
      const aStart = new Date(a.scheduledAt).getTime();
      const aEnd = aStart + a.durationMinutes * 60000;
      const bStart = new Date(b.scheduledAt).getTime();
      const bEnd = bStart + b.durationMinutes * 60000;
      if (aStart < bEnd && bStart < aEnd) {
        conflicts.push({ id: `cf_${a.id}_${b.id}`, hostName: a.hostName, detail: `"${a.title}" overlaps "${b.title}"` });
      }
    }
  }

  const events = hackathons.map((h) => {
    const hRegs = db.data.registrations.filter((r) => r.hackathonId === h.id);
    const hTeams = db.data.teams.filter((t) => t.hackathonId === h.id);
    const hSubs = db.data.submissions.filter((s) => s.hackathonId === h.id);
    const hAssign = db.data.judgeAssignments.filter((a) => a.hackathonId === h.id);
    const hEval = db.data.evaluations.filter((e) => e.hackathonId === h.id && e.status === 'submitted');
    const hRounds = rounds.filter((r) => r.hackathonId === h.id).sort((a, b) => a.order - b.order);
    return {
      id: h.id,
      title: h.title,
      status: h.status,
      mode: h.mode,
      paused: Boolean(h.paused),
      registrations: hRegs.length,
      maxParticipants: h.maxParticipants,
      regProgressPct: h.maxParticipants ? Math.min(100, Math.round((hRegs.length / h.maxParticipants) * 100)) : 0,
      teams: hTeams.length,
      submissions: hSubs.length,
      evaluatedPct: hAssign.length ? Math.min(100, Math.round((hEval.length / hAssign.length) * 100)) : 0,
      rounds: hRounds.map((r) => ({ id: r.id, name: r.name, status: r.status, type: r.type })),
      organizers: h.organizerAssignments || [],
      alertsCount: issues.filter((i) => i.hackathonId === h.id).length,
    };
  });

  res.json({
    events,
    conflicts,
    issues,
    pendingApprovals,
    comparisons: events.map((e) => ({
      name: e.title.slice(0, 22),
      registrations: e.registrations,
      teams: e.teams,
      submissions: e.submissions,
    })),
  });
});

// ---------------------------------------------------------------------------
// 8. SPONSOR MANAGEMENT (OWNER PACKAGES, ADMIN OPERATIONS)
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/sponsorship', requireOrgPermission(['sponsorship.view', 'sponsorship.enquiries']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const packages = db.data.sponsorPackages.filter((p) => p.organizationId === orgId);
  const records = db.data.sponsorRecords.filter((r) => r.organizationId === orgId);
  const confirmedRevenue = records.filter((r) => r.status === 'confirmed').reduce((s, r) => s + r.proposedAmountInr, 0);
  const targetRevenue = packages.filter((p) => p.active).reduce((s, p) => s + p.targetContributionInr * p.totalSlots, 0);
  res.json({
    packages,
    records,
    hackathons: db.data.hackathons.filter((h) => h.organizationId === orgId).map((h) => ({ id: h.id, title: h.title })),
    summary: {
      confirmedRevenueInr: confirmedRevenue,
      targetRevenueInr: targetRevenue,
      activePackages: packages.filter((p) => p.active).length,
      pendingApprovals: records.filter((r) => r.status === 'pending_approval').length,
      confirmedSponsors: records.filter((r) => r.status === 'confirmed').length,
    },
    isOwner: req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin',
  });
});

orgOwnerRouter.post('/owner/sponsorship/packages', requireOwnerOnly, (req: AuthRequest, res) => {
  const schema = z.object({
    tier: z.enum(['title', 'platinum', 'gold', 'silver', 'bronze', 'custom']),
    name: z.string().min(2).max(80),
    priceInr: z.number().min(0),
    targetContributionInr: z.number().min(0),
    totalSlots: z.number().int().min(1).max(100),
    benefits: z.array(z.string()).default([]),
    brandingVisibility: z.string().max(300).default(''),
    logoPlacement: z.string().max(300).default(''),
    promotionalOps: z.string().max(300).default(''),
    eventPrivileges: z.string().max(300).default(''),
    exclusivity: z.string().max(200).default('Non-exclusive'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid package details.' });
    return;
  }
  const now = new Date().toISOString();
  const pkg = {
    id: `pkg_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: req.auth!.orgId,
    ...parsed.data,
    filledSlots: 0,
    active: true,
    approvedBy: req.currentUser?.name || 'Owner',
    createdAt: now,
    updatedAt: now,
  };
  db.data.sponsorPackages.unshift(pkg);
  logOwnerAction(req, 'sponsorship.package_created', 'sponsorPackage', pkg.id, `Created package "${pkg.name}" (₹${pkg.priceInr.toLocaleString('en-IN')}).`);
  db.scheduleSave();
  res.status(201).json({ package: pkg });
});

orgOwnerRouter.patch('/owner/sponsorship/packages/:id', requireOwnerOnly, (req: AuthRequest, res) => {
  const pkg = db.data.sponsorPackages.find((p) => p.id === req.params.id && p.organizationId === req.auth!.orgId);
  if (!pkg) {
    res.status(404).json({ error: 'Sponsorship package not found.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(80).optional(),
    priceInr: z.number().min(0).optional(),
    targetContributionInr: z.number().min(0).optional(),
    totalSlots: z.number().int().min(1).max(100).optional(),
    benefits: z.array(z.string()).optional(),
    brandingVisibility: z.string().max(300).optional(),
    logoPlacement: z.string().max(300).optional(),
    promotionalOps: z.string().max(300).optional(),
    eventPrivileges: z.string().max(300).optional(),
    exclusivity: z.string().max(200).optional(),
    active: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid package update.' });
    return;
  }
  Object.assign(pkg, parsed.data);
  pkg.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'sponsorship.package_updated', 'sponsorPackage', pkg.id, `Updated package "${pkg.name}" (₹${pkg.priceInr.toLocaleString('en-IN')}, active: ${pkg.active}).`);
  db.scheduleSave();
  res.json({ package: pkg });
});

orgOwnerRouter.delete('/owner/sponsorship/packages/:id', requireOwnerOnly, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const before = db.data.sponsorPackages.length;
  db.data.sponsorPackages = db.data.sponsorPackages.filter((p) => !(p.id === req.params.id && p.organizationId === orgId));
  if (db.data.sponsorPackages.length === before) {
    res.status(404).json({ error: 'Sponsorship package not found.' });
    return;
  }
  logOwnerAction(req, 'sponsorship.package_deleted', 'sponsorPackage', req.params.id, 'Removed sponsorship package.');
  db.scheduleSave();
  res.json({ ok: true });
});

orgOwnerRouter.post('/owner/sponsorship/records', requireOrgPermission(['sponsorship.enquiries', 'sponsorship.proposals']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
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
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sponsor record.' });
    return;
  }
  const d = parsed.data;
  const pkg = d.packageId ? db.data.sponsorPackages.find((p) => p.id === d.packageId && p.organizationId === orgId) : undefined;
  const isOwner = req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin';
  const needsApproval = !isOwner && ((d.discountRequestedPct || 0) > 0 || Boolean(d.specialTerms?.trim()) || (pkg && d.proposedAmountInr < pkg.priceInr));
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
    status: (needsApproval ? 'pending_approval' : 'negotiating') as 'pending_approval' | 'negotiating',
    proposedAmountInr: d.proposedAmountInr,
    discountRequestedPct: d.discountRequestedPct,
    specialTerms: d.specialTerms,
    followUpDate: d.followUpDate,
    deliverables: [
      { id: `del_${crypto.randomUUID().slice(0, 5)}`, title: 'Collect high-resolution logo assets', done: false },
      { id: `del_${crypto.randomUUID().slice(0, 5)}`, title: 'Confirm website & banner placement', done: false },
    ],
    ownerApproved: isOwner && !needsApproval,
    notes: d.notes,
    history: [{ id: `sh_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', note: needsApproval ? 'Submitted special terms for Owner approval.' : 'Created sponsor pipeline record.', createdAt: now }],
    createdBy: req.currentUser?.name || 'Admin',
    createdAt: now,
    updatedAt: now,
  };
  db.data.sponsorRecords.unshift(record);
  if (needsApproval) {
    db.data.orgApprovals.unshift({
      id: `apr_${crypto.randomUUID().slice(0, 6)}`,
      organizationId: orgId,
      title: `Sponsorship Request: ${d.companyName} (${record.packageName})`,
      category: (d.discountRequestedPct || 0) > 0 ? 'sponsorship_discount' : 'sponsorship_terms',
      requestedBy: req.currentUser?.name || 'Admin',
      requestedByRole: req.auth!.role,
      description: d.specialTerms || `Proposed ₹${d.proposedAmountInr.toLocaleString('en-IN')}${d.discountRequestedPct ? ` (${d.discountRequestedPct}% discount)` : ''}.`,
      amountInr: d.proposedAmountInr,
      relatedEntityType: 'sponsorRecord',
      relatedEntityId: record.id,
      documentRefs: [],
      status: 'pending',
      history: [{ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: 'submitted', note: 'Created automatically for special sponsorship terms.', createdAt: now }],
      createdAt: now,
    });
  }
  logOwnerAction(req, 'sponsorship.record_created', 'sponsorRecord', record.id, `Added sponsor "${record.companyName}" (${record.status}).`);
  db.scheduleSave();
  res.status(201).json({ record });
});

orgOwnerRouter.patch('/owner/sponsorship/records/:id', requireOrgPermission(['sponsorship.deliverables', 'sponsorship.enquiries', 'sponsorship.proposals']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const rec = db.data.sponsorRecords.find((r) => r.id === req.params.id && r.organizationId === orgId);
  if (!rec) {
    res.status(404).json({ error: 'Sponsor record not found.' });
    return;
  }
  const isOwner = req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin';
  const schema = z.object({
    status: z.enum(['prospect', 'contacted', 'negotiating', 'pending_approval', 'confirmed', 'declined']).optional(),
    notes: z.string().max(600).optional(),
    followUpDate: z.string().optional(),
    deliverables: z.array(z.object({ id: z.string(), title: z.string(), done: z.boolean() })).optional(),
    ownerApproved: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sponsor update.' });
    return;
  }
  if (parsed.data.status === 'confirmed' && !isOwner && !rec.ownerApproved) {
    res.status(403).json({ error: 'Owner approval is required before confirming special sponsorship partnerships.' });
    return;
  }
  if (parsed.data.status) rec.status = parsed.data.status;
  if (parsed.data.notes !== undefined) rec.notes = parsed.data.notes;
  if (parsed.data.followUpDate !== undefined) rec.followUpDate = parsed.data.followUpDate;
  if (parsed.data.deliverables !== undefined) rec.deliverables = parsed.data.deliverables;
  if (isOwner && parsed.data.ownerApproved !== undefined) rec.ownerApproved = parsed.data.ownerApproved;
  rec.updatedAt = new Date().toISOString();
  rec.history.unshift({ id: `sh_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'User', note: `Updated record (status: ${rec.status}).`, createdAt: rec.updatedAt });
  if (rec.status === 'confirmed' && rec.packageId) {
    const pkg = db.data.sponsorPackages.find((p) => p.id === rec.packageId && p.organizationId === orgId);
    if (pkg) {
      pkg.filledSlots = db.data.sponsorRecords.filter((r) => r.packageId === pkg.id && r.status === 'confirmed').length;
    }
  }
  logOwnerAction(req, 'sponsorship.record_updated', 'sponsorRecord', rec.id, `Updated "${rec.companyName}" to ${rec.status}.`);
  db.scheduleSave();
  res.json({ record: rec });
});

// ---------------------------------------------------------------------------
// 9. BUDGET & EXPENSE MANAGEMENT
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/finance', requireOrgPermission(['finance.budget.view', 'finance.expense.manage', 'finance.invoice.view']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const budget = getOrgBudget(orgId);
  const expenses = db.data.orgExpenses.filter((e) => e.organizationId === orgId);
  const hackathons = db.data.hackathons.filter((h) => h.organizationId === orgId);
  const confirmedSponsorInr = db.data.sponsorRecords
    .filter((s) => s.organizationId === orgId && s.status === 'confirmed')
    .reduce((sum, s) => sum + s.proposedAmountInr, 0);
  const spentInr = expenses.filter((e) => e.status === 'approved' || e.status === 'paid').reduce((sum, e) => sum + e.amountInr, 0);
  const pendingInr = expenses.filter((e) => e.status === 'pending').reduce((sum, e) => sum + e.amountInr, 0);
  const allocatedInr = budget.allocations.reduce((sum, a) => sum + a.amountInr, 0);
  const byCategory = ['venue', 'prizes', 'catering', 'marketing', 'software', 'travel', 'swag', 'other'].map((category) => ({
    category,
    amount: expenses.filter((e) => e.category === category && e.status !== 'rejected').reduce((s, e) => s + e.amountInr, 0),
  }));
  res.json({
    budget,
    expenses,
    hackathons: hackathons.map((h) => ({ id: h.id, title: h.title })),
    summary: {
      totalBudgetInr: budget.totalBudgetInr,
      allocatedInr,
      unallocatedInr: budget.totalBudgetInr - allocatedInr,
      confirmedSponsorInr,
      spentInr,
      pendingInr,
      remainingInr: budget.totalBudgetInr - spentInr,
    },
    byCategory,
    isOwner: req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin',
  });
});

orgOwnerRouter.patch('/owner/finance/budget', requireOwnerOnly, (req: AuthRequest, res) => {
  const schema = z.object({
    fiscalYear: z.string().min(4).max(20).optional(),
    totalBudgetInr: z.number().min(0).optional(),
    allocations: z.array(z.object({ hackathonId: z.string().min(1), amountInr: z.number().min(0), note: z.string().max(200).optional() })).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid budget configuration.' });
    return;
  }
  const budget = getOrgBudget(req.auth!.orgId);
  if (parsed.data.fiscalYear) budget.fiscalYear = parsed.data.fiscalYear;
  if (parsed.data.totalBudgetInr !== undefined) budget.totalBudgetInr = parsed.data.totalBudgetInr;
  if (parsed.data.allocations) {
    budget.allocations = parsed.data.allocations;
    for (const a of parsed.data.allocations) {
      const h = db.data.hackathons.find((item) => item.id === a.hackathonId && item.organizationId === req.auth!.orgId);
      if (h) h.allocatedBudgetInr = a.amountInr;
    }
  }
  budget.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'finance.budget_updated', 'orgBudget', budget.id, `Updated org budget to ₹${budget.totalBudgetInr.toLocaleString('en-IN')}.`);
  db.scheduleSave();
  res.json({ budget });
});

orgOwnerRouter.post('/owner/finance/expenses', requireOrgPermission('finance.expense.manage'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const schema = z.object({
    title: z.string().min(2).max(160),
    category: z.enum(['venue', 'prizes', 'catering', 'marketing', 'software', 'travel', 'swag', 'other']),
    vendor: z.string().min(2).max(120),
    amountInr: z.number().min(1),
    gstPct: z.number().min(0).max(28).default(18),
    hackathonId: z.string().optional(),
    receiptNote: z.string().max(300).optional(),
    incurredAt: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense payload.' });
    return;
  }
  const isOwner = req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin';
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
    status: (isOwner ? 'approved' : 'pending') as 'approved' | 'pending',
    receiptNote: parsed.data.receiptNote,
    requestedBy: req.currentUser?.name || 'Staff',
    reviewedBy: isOwner ? req.currentUser?.name || 'Owner' : undefined,
    incurredAt: parsed.data.incurredAt || now,
    createdAt: now,
  };
  db.data.orgExpenses.unshift(expense);
  if (!isOwner) {
    db.data.orgApprovals.unshift({
      id: `apr_${crypto.randomUUID().slice(0, 6)}`,
      organizationId: orgId,
      title: `Expense Approval: ${expense.title} (₹${expense.amountInr.toLocaleString('en-IN')})`,
      category: 'financial',
      requestedBy: req.currentUser?.name || 'Admin',
      requestedByRole: req.auth!.role,
      description: `Vendor: ${expense.vendor} · Category: ${expense.category} · GST: ${expense.gstPct}%`,
      amountInr: expense.amountInr,
      relatedEntityType: 'orgExpense',
      relatedEntityId: expense.id,
      documentRefs: [],
      status: 'pending',
      history: [{ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: 'submitted', note: 'Submitted for Owner financial sign-off.', createdAt: now }],
      createdAt: now,
    });
  }
  logOwnerAction(req, 'finance.expense_recorded', 'orgExpense', expense.id, `Recorded expense "${expense.title}" (₹${expense.amountInr.toLocaleString('en-IN')}, ${expense.status}).`);
  db.scheduleSave();
  res.status(201).json({ expense });
});

orgOwnerRouter.patch('/owner/finance/expenses/:id', requireOwnerOnly, (req: AuthRequest, res) => {
  const exp = db.data.orgExpenses.find((e) => e.id === req.params.id && e.organizationId === req.auth!.orgId);
  if (!exp) {
    res.status(404).json({ error: 'Expense not found.' });
    return;
  }
  const parsed = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'paid']), reviewNote: z.string().max(300).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid expense status.' });
    return;
  }
  exp.status = parsed.data.status;
  exp.reviewedBy = req.currentUser?.name || 'Owner';
  if (parsed.data.reviewNote !== undefined) exp.reviewNote = parsed.data.reviewNote;
  logOwnerAction(req, `finance.expense_${exp.status}`, 'orgExpense', exp.id, `Marked expense "${exp.title}" as ${exp.status}.`);
  db.scheduleSave();
  res.json({ expense: exp });
});

// ---------------------------------------------------------------------------
// 10. RESOURCE MANAGEMENT
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/resources', requireOrgPermission(['resources.view', 'resources.manage']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  res.json({
    resources: db.data.orgResources.filter((r) => r.organizationId === orgId),
    mentors: db.data.mentors.filter((m) => m.organizationId === orgId),
    judges: db.data.judges.filter((j) => j.organizationId === orgId),
    hackathons: db.data.hackathons.filter((h) => h.organizationId === orgId).map((h) => ({ id: h.id, title: h.title })),
  });
});

orgOwnerRouter.post('/owner/resources', requireOrgPermission('resources.manage'), (req: AuthRequest, res) => {
  const schema = z.object({
    type: z.enum(['venue', 'equipment', 'volunteer', 'staff']),
    name: z.string().min(2).max(120),
    details: z.string().max(400).default(''),
    quantity: z.number().int().min(1).default(1),
    location: z.string().max(200).optional(),
    contact: z.string().max(120).optional(),
    availability: z.enum(['available', 'allocated', 'maintenance']).default('available'),
    assignedHackathonId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid resource.' });
    return;
  }
  const resource = {
    id: `res_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: req.auth!.orgId,
    ...parsed.data,
    availability: parsed.data.assignedHackathonId ? 'allocated' : parsed.data.availability,
    createdAt: new Date().toISOString(),
  };
  db.data.orgResources.unshift(resource);
  logOwnerAction(req, 'resource.created', 'orgResource', resource.id, `Added ${resource.type} resource "${resource.name}".`);
  db.scheduleSave();
  res.status(201).json({ resource });
});

orgOwnerRouter.patch('/owner/resources/:id', requireOrgPermission(['resources.manage', 'resources.allocate']), (req: AuthRequest, res) => {
  const r = db.data.orgResources.find((item) => item.id === req.params.id && item.organizationId === req.auth!.orgId);
  if (!r) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }
  const parsed = z.object({ availability: z.enum(['available', 'allocated', 'maintenance']).optional(), assignedHackathonId: z.string().nullable().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid resource update.' });
    return;
  }
  if (parsed.data.availability) r.availability = parsed.data.availability;
  if (parsed.data.assignedHackathonId !== undefined) {
    r.assignedHackathonId = parsed.data.assignedHackathonId || undefined;
    r.availability = r.assignedHackathonId ? 'allocated' : 'available';
  }
  logOwnerAction(req, 'resource.updated', 'orgResource', r.id, `Updated resource "${r.name}" (${r.availability}).`);
  db.scheduleSave();
  res.json({ resource: r });
});

orgOwnerRouter.delete('/owner/resources/:id', requireOrgPermission('resources.manage'), (req: AuthRequest, res) => {
  const before = db.data.orgResources.length;
  db.data.orgResources = db.data.orgResources.filter((r) => !(r.id === req.params.id && r.organizationId === req.auth!.orgId));
  if (db.data.orgResources.length === before) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }
  logOwnerAction(req, 'resource.deleted', 'orgResource', req.params.id, 'Removed organization resource.');
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 11. ANALYTICS & REPORTS
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/analytics', requireOrgPermission(['analytics.view', 'analytics.generate']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const hackathonId = String(req.query.hackathonId || 'all');
  const range = String(req.query.range || 'all');
  const since = parseDaysCutoff(range);
  const inRange = (iso: string) => since === 0 || new Date(iso).getTime() >= since;

  const allHks = db.data.hackathons.filter((h) => h.organizationId === orgId);
  const hks = hackathonId === 'all' ? allHks : allHks.filter((h) => h.id === hackathonId);
  const hkIds = new Set(hks.map((h) => h.id));

  const regs = db.data.registrations.filter((r) => r.organizationId === orgId && hkIds.has(r.hackathonId) && inRange(r.registeredAt));
  const teams = db.data.teams.filter((t) => t.organizationId === orgId && hkIds.has(t.hackathonId));
  const subs = db.data.submissions.filter((s) => s.organizationId === orgId && hkIds.has(s.hackathonId));
  const evals = db.data.evaluations.filter((e) => e.organizationId === orgId && hkIds.has(e.hackathonId));
  const sponsors = db.data.sponsorRecords.filter((s) => s.organizationId === orgId && (hackathonId === 'all' || s.hackathonId === hackathonId));
  const expenses = db.data.orgExpenses.filter((e) => e.organizationId === orgId && (hackathonId === 'all' || e.hackathonId === hackathonId));

  const completed = allHks.filter((h) => h.status === 'completed').length;
  const sponsorRevenue = sponsors.filter((s) => s.status === 'confirmed').reduce((a, s) => a + s.proposedAmountInr, 0);
  const expenseTotal = expenses.filter((e) => e.status === 'approved' || e.status === 'paid').reduce((a, e) => a + e.amountInr, 0);

  const eventComparison = hks.map((h) => ({
    name: h.title.slice(0, 24),
    registrations: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
    teams: db.data.teams.filter((t) => t.hackathonId === h.id).length,
    submissions: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
    evaluations: db.data.evaluations.filter((e) => e.hackathonId === h.id).length,
  }));

  const staffLogs = db.data.auditLogs.filter((a) => a.organizationId === orgId && inRange(a.createdAt));
  const staffCounts = new Map<string, number>();
  for (const l of staffLogs) staffCounts.set(l.actorName, (staffCounts.get(l.actorName) || 0) + 1);
  const staffActivityChart = Array.from(staffCounts.entries()).map(([name, actions]) => ({ name, actions })).slice(0, 8);

  res.json({
    hackathons: allHks.map((h) => ({ id: h.id, title: h.title })),
    summary: {
      totalHackathons: hks.length,
      completionRatePct: allHks.length ? Math.round((completed / allHks.length) * 100) : 0,
      totalRegistrations: regs.length,
      totalTeams: teams.length,
      totalSubmissions: subs.length,
      totalEvaluations: evals.length,
      sponsorRevenueInr: sponsorRevenue,
      expensesInr: expenseTotal,
      netBalanceInr: sponsorRevenue - expenseTotal,
    },
    eventComparison,
    financialComparison: [
      { label: 'Sponsorship Revenue', amount: sponsorRevenue },
      { label: 'Approved/Paid Expenses', amount: expenseTotal },
    ],
    staffActivityChart,
  });
});

orgOwnerRouter.get('/owner/analytics/export', requireOrgPermission('analytics.export'), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const type = String(req.query.type || 'hackathons');
  let csv = '';
  if (type === 'finance') {
    csv = ['Title,Category,Vendor,AmountINR,GSTPct,Status,RequestedBy,Date']
      .concat(db.data.orgExpenses.filter((e) => e.organizationId === orgId).map((e) => [e.title, e.category, e.vendor, e.amountInr, e.gstPct, e.status, e.requestedBy, e.incurredAt].map(safeCsvCell).join(',')))
      .join('\n');
  } else if (type === 'sponsors') {
    csv = ['Company,Package,Status,AmountINR,DiscountPct,OwnerApproved,Updated']
      .concat(db.data.sponsorRecords.filter((s) => s.organizationId === orgId).map((s) => [s.companyName, s.packageName, s.status, s.proposedAmountInr, s.discountRequestedPct || 0, s.ownerApproved, s.updatedAt].map(safeCsvCell).join(',')))
      .join('\n');
  } else {
    csv = ['ID,Title,Status,Mode,PrizePool,Registrations,Teams,Submissions']
      .concat(db.data.hackathons.filter((h) => h.organizationId === orgId).map((h) => [
        h.id, h.title, h.status, h.mode, h.prizePool,
        db.data.registrations.filter((r) => r.hackathonId === h.id).length,
        db.data.teams.filter((t) => t.hackathonId === h.id).length,
        db.data.submissions.filter((s) => s.hackathonId === h.id).length,
      ].map(safeCsvCell).join(',')))
      .join('\n');
  }
  logOwnerAction(req, 'analytics.exported', 'report', type, `Exported ${type} CSV report.`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="anexa-org-${type}.csv"`);
  res.send(csv);
});

// ---------------------------------------------------------------------------
// 12. AI ORGANIZATION ASSISTANT
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/ai/status', (_req, res) => {
  res.json({
    configured: isGeminiConfigured(),
    notice: isGeminiConfigured()
      ? 'Live Gemini AI Organization Assistant is active using only your organization’s authorized data.'
      : 'GEMINI_API_KEY is missing. Add it to enable live AI summaries (no fake replies are generated).',
  });
});

orgOwnerRouter.post('/owner/ai/assistant', requireOwnerOnly, async (req: AuthRequest, res) => {
  const parsed = z.object({
    question: z.string().min(2).max(1000),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).optional().default([]),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid question for the assistant.' });
    return;
  }
  const org = getOrg(req);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  try {
    const orgId = org.id;
    const hks = db.data.hackathons.filter((h) => h.organizationId === orgId);
    const budget = getOrgBudget(orgId);
    const snapshot = JSON.stringify({
      organization: { name: org.name, type: org.type, verificationStatus: org.verificationStatus, city: org.address?.city || 'India' },
      hackathons: hks.map((h) => ({
        title: h.title,
        status: h.status,
        mode: h.mode,
        prizePool: h.prizePool,
        registrations: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
        teams: db.data.teams.filter((t) => t.hackathonId === h.id).length,
        submissions: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
      })),
      sponsorships: db.data.sponsorRecords.filter((s) => s.organizationId === orgId).map((s) => ({ company: s.companyName, package: s.packageName, status: s.status, amountInr: s.proposedAmountInr, ownerApproved: s.ownerApproved })),
      finance: {
        totalBudgetInr: budget.totalBudgetInr,
        approvedExpensesInr: db.data.orgExpenses.filter((e) => e.organizationId === orgId && (e.status === 'approved' || e.status === 'paid')).reduce((a, e) => a + e.amountInr, 0),
        pendingExpensesInr: db.data.orgExpenses.filter((e) => e.organizationId === orgId && e.status === 'pending').reduce((a, e) => a + e.amountInr, 0),
      },
      pendingApprovals: db.data.orgApprovals.filter((a) => a.organizationId === orgId && a.status === 'pending').map((a) => ({ title: a.title, category: a.category, requestedBy: a.requestedBy, amountInr: a.amountInr })),
      staffCount: db.data.memberships.filter((m) => m.organizationId === orgId && ['org_owner', 'org_admin', 'organizer'].includes(m.role)).length,
    });
    const answer = await runOrgOwnerAssistant({
      question: parsed.data.question,
      orgName: org.name,
      orgSnapshot: snapshot,
      history: parsed.data.history,
    });
    res.json({ answer, advisoryOnly: true });
  } catch (err) {
    sendAiError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 13. COMMUNICATION CENTER
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/communications', requireOrgPermission(['comms.view', 'comms.announce']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  res.json({
    announcements: db.data.orgAnnouncements.filter((a) => a.organizationId === orgId),
    hackathons: db.data.hackathons.filter((h) => h.organizationId === orgId).map((h) => ({ id: h.id, title: h.title })),
    emailConfigured: Boolean(process.env.SMTP_HOST),
  });
});

orgOwnerRouter.post('/owner/communications', requireOrgPermission(['comms.announce', 'comms.notify_staff']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const schema = z.object({
    title: z.string().min(3).max(160),
    body: z.string().min(5).max(3000),
    audience: z.enum(['all_org', 'staff_admins', 'organizers', 'participants', 'hackathon']),
    hackathonId: z.string().optional(),
    channel: z.enum(['in_app', 'email_note']).default('in_app'),
    mode: z.enum(['send_now', 'schedule', 'draft']).default('send_now'),
    scheduledFor: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' });
    return;
  }
  const d = parsed.data;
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
    createdBy: req.currentUser?.name || 'Owner',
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
  logOwnerAction(req, `comms.${status}`, 'orgAnnouncement', item.id, `${status === 'sent' ? 'Sent' : 'Saved'} "${item.title}" to ${targets.length} recipient(s).`);
  emitOrgEvent(orgId, 'announcement:created', item);
  db.scheduleSave();
  res.status(201).json({ announcement: item });
});

// ---------------------------------------------------------------------------
// 14. DOCUMENT MANAGEMENT
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/documents', requireOrgPermission(['documents.view', 'documents.upload']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const isOwner = req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin';
  const docs = db.data.orgDocuments.filter((d) => {
    if (d.organizationId !== orgId) return false;
    if (isOwner) return true;
    if (d.visibility === 'owner_only') return false;
    if (d.visibility === 'admins' && req.auth!.role !== 'org_admin') return false;
    return true;
  });
  res.json({
    documents: docs,
    hackathons: db.data.hackathons.filter((h) => h.organizationId === orgId).map((h) => ({ id: h.id, title: h.title })),
  });
});

orgOwnerRouter.post('/owner/documents', requireOrgPermission('documents.upload'), (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(2).max(160),
    category: z.enum(['verification', 'sponsorship', 'financial', 'hackathon', 'policy', 'other']),
    fileName: z.string().min(2).max(160),
    urlOrRef: z.string().min(2).max(300),
    visibility: z.enum(['owner_only', 'admins', 'organizers', 'public']).default('admins'),
    sizeLabel: z.string().max(40).default('Metadata record'),
    hackathonId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document details.' });
    return;
  }
  const now = new Date().toISOString();
  const doc = {
    id: `odoc_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: req.auth!.orgId,
    ...parsed.data,
    mimeNote: parsed.data.fileName.split('.').pop()?.toLowerCase() || 'file',
    uploadedBy: req.currentUser?.name || 'Staff',
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  db.data.orgDocuments.unshift(doc);
  logOwnerAction(req, 'document.uploaded', 'orgDocument', doc.id, `Added document "${doc.title}" (${doc.visibility}).`);
  db.scheduleSave();
  res.status(201).json({ document: doc });
});

orgOwnerRouter.patch('/owner/documents/:id', requireOrgPermission('documents.manage'), (req: AuthRequest, res) => {
  const doc = db.data.orgDocuments.find((d) => d.id === req.params.id && d.organizationId === req.auth!.orgId);
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  const parsed = z.object({
    title: z.string().min(2).max(160).optional(),
    visibility: z.enum(['owner_only', 'admins', 'organizers', 'public']).optional(),
    category: z.enum(['verification', 'sponsorship', 'financial', 'hackathon', 'policy', 'other']).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document update.' });
    return;
  }
  Object.assign(doc, parsed.data);
  doc.version += 1;
  doc.updatedAt = new Date().toISOString();
  logOwnerAction(req, 'document.updated', 'orgDocument', doc.id, `Updated document "${doc.title}" (v${doc.version}).`);
  db.scheduleSave();
  res.json({ document: doc });
});

orgOwnerRouter.delete('/owner/documents/:id', requireOwnerOnly, (req: AuthRequest, res) => {
  const before = db.data.orgDocuments.length;
  db.data.orgDocuments = db.data.orgDocuments.filter((d) => !(d.id === req.params.id && d.organizationId === req.auth!.orgId));
  if (db.data.orgDocuments.length === before) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  logOwnerAction(req, 'document.deleted', 'orgDocument', req.params.id, 'Removed organization document record.');
  db.scheduleSave();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 15. ORGANIZATION APPROVAL CENTER
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/approvals', requireOrgPermission(['org.approvals.submit', 'org.profile.view']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const approvals = db.data.orgApprovals.filter((a) => a.organizationId === orgId);
  res.json({
    approvals,
    documents: db.data.orgDocuments.filter((d) => d.organizationId === orgId).map((d) => ({ id: d.id, title: d.title, fileName: d.fileName })),
    isOwner: req.auth!.role === 'org_owner' || req.auth!.role === 'super_admin',
  });
});

orgOwnerRouter.post('/owner/approvals', requireOrgPermission('org.approvals.submit'), (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(3).max(160),
    category: z.enum(['sponsorship_proposal', 'sponsorship_discount', 'sponsorship_terms', 'financial', 'permission_request', 'event_change', 'partnership', 'other']),
    description: z.string().min(5).max(1500),
    amountInr: z.number().min(0).optional(),
    documentRefs: z.array(z.string()).optional().default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid approval request.' });
    return;
  }
  const now = new Date().toISOString();
  const item: OrgApprovalRequest = {
    id: `apr_${crypto.randomUUID().slice(0, 6)}`,
    organizationId: req.auth!.orgId,
    ...parsed.data,
    requestedBy: req.currentUser?.name || 'Admin',
    requestedByRole: req.auth!.role,
    status: 'pending',
    history: [{ id: `ah_${crypto.randomUUID().slice(0, 5)}`, actor: req.currentUser?.name || 'Admin', action: 'submitted', note: 'Submitted to Owner Approval Center.', createdAt: now }],
    createdAt: now,
  };
  db.data.orgApprovals.unshift(item);
  logOwnerAction(req, 'approval.submitted', 'orgApproval', item.id, `Submitted approval request "${item.title}".`);
  db.scheduleSave();
  res.status(201).json({ approval: item });
});

orgOwnerRouter.post('/owner/approvals/:id/decide', requireOwnerOnly, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const item = db.data.orgApprovals.find((a) => a.id === req.params.id && a.organizationId === orgId);
  if (!item) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  const parsed = z.object({
    decision: z.enum(['approved', 'rejected']),
    comment: z.string().max(600).default(''),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  const now = new Date().toISOString();
  item.status = parsed.data.decision;
  item.decisionComment = parsed.data.comment;
  item.decidedBy = req.currentUser?.name || 'Owner';
  item.decidedAt = now;
  item.history.unshift({
    id: `ah_${crypto.randomUUID().slice(0, 5)}`,
    actor: item.decidedBy,
    action: item.status,
    note: parsed.data.comment || `Marked ${item.status} by Owner.`,
    createdAt: now,
  });

  // Propagate decision to linked entities cleanly
  if (item.relatedEntityType === 'sponsorRecord' && item.relatedEntityId) {
    const rec = db.data.sponsorRecords.find((r) => r.id === item.relatedEntityId && r.organizationId === orgId);
    if (rec) {
      rec.ownerApproved = item.status === 'approved';
      rec.status = item.status === 'approved' ? 'confirmed' : 'declined';
      rec.updatedAt = now;
      rec.history.unshift({ id: `sh_${crypto.randomUUID().slice(0, 5)}`, actor: item.decidedBy, note: `Owner ${item.status} via Approval Center. ${parsed.data.comment}`, createdAt: now });
      if (rec.status === 'confirmed' && rec.packageId) {
        const pkg = db.data.sponsorPackages.find((p) => p.id === rec.packageId && p.organizationId === orgId);
        if (pkg) pkg.filledSlots = db.data.sponsorRecords.filter((r) => r.packageId === pkg.id && r.status === 'confirmed').length;
      }
    }
  } else if (item.relatedEntityType === 'orgExpense' && item.relatedEntityId) {
    const exp = db.data.orgExpenses.find((e) => e.id === item.relatedEntityId && e.organizationId === orgId);
    if (exp) {
      exp.status = item.status === 'approved' ? 'approved' : 'rejected';
      exp.reviewedBy = item.decidedBy;
      exp.reviewNote = parsed.data.comment;
    }
  }

  logOwnerAction(req, `approval.${item.status}`, 'orgApproval', item.id, `Owner ${item.status} "${item.title}".`);
  db.scheduleSave();
  res.json({ approval: item });
});

// ---------------------------------------------------------------------------
// 16. SUBSCRIPTION & BILLING
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/billing', requireOrgPermission(['finance.invoice.view']), (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const org = getOrg(req);
  const sub = db.data.orgSubscriptions.find((s) => s.organizationId === orgId) || null;
  const plan = sub ? db.data.subscriptionPlans.find((p) => p.id === sub.planId) || null : null;
  const allPlans = db.data.subscriptionPlans.filter((p) => p.active);
  const invoices = db.data.invoices.filter((i) => i.organizationId === orgId);
  const usage = {
    hackathonsUsed: db.data.hackathons.filter((h) => h.organizationId === orgId && !h.archived).length,
    maxHackathons: sub?.customLimits?.maxHackathons ?? plan?.maxHackathons ?? 1,
    judgesUsed: db.data.judges.filter((j) => j.organizationId === orgId).length,
    maxJudges: plan?.maxJudges ?? 5,
    participantsMaxPerEvent: sub?.customLimits?.maxParticipants ?? plan?.maxParticipantsPerEvent ?? 100,
  };
  const razorpayConfigured = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  res.json({
    organization: org ? { id: org.id, name: org.name, plan: org.plan } : null,
    subscription: sub,
    currentPlan: plan,
    availablePlans: allPlans,
    invoices,
    usage,
    gstRatePct: db.data.platformSettings.gstRatePct ?? 18,
    paymentProviderConfigured: razorpayConfigured,
    paymentNotice: razorpayConfigured
      ? 'Razorpay gateway is configured for INR subscription settlements (UPI, cards, netbanking).'
      : 'Payment gateway not configured (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing). Displayed amounts reflect INR (₹) plan configuration and demo invoice ledger only — no live charges are processed.',
  });
});

orgOwnerRouter.post('/owner/billing/request-change', requireOwnerOnly, (req: AuthRequest, res) => {
  const parsed = z.object({ planId: z.string().min(1), billingCycle: z.enum(['monthly', 'annual']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a valid plan and billing cycle.' });
    return;
  }
  const plan = db.data.subscriptionPlans.find((p) => p.id === parsed.data.planId);
  if (!plan) {
    res.status(404).json({ error: 'Plan not found.' });
    return;
  }
  // Record as an honest support ticket for platform team (never fake payment charge!)
  const ticket = {
    id: `tkt_${crypto.randomUUID().slice(0, 6)}`,
    ticketNumber: `HS-SUP-${420 + db.data.supportTickets.length}`,
    organizationId: req.auth!.orgId,
    userId: req.auth!.sub,
    requesterName: req.currentUser?.name || 'Owner',
    requesterEmail: req.currentUser?.email || req.auth!.email,
    category: 'support' as const,
    priority: 'medium' as const,
    status: 'open' as const,
    subject: `Plan change request: ${plan.name} (${parsed.data.billingCycle})`,
    description: `Organization requested change to ${plan.name} (₹${parsed.data.billingCycle === 'annual' ? plan.annualPriceInr.toLocaleString('en-IN') + '/yr' : plan.monthlyPriceInr.toLocaleString('en-IN') + '/mo'} + GST).`,
    assignedTo: 'Platform Billing',
    internalNotes: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.data.supportTickets.unshift(ticket);
  logOwnerAction(req, 'billing.plan_change_requested', 'ticket', ticket.id, `Requested change to ${plan.name} (${parsed.data.billingCycle}).`);
  db.scheduleSave();
  res.status(201).json({ ticket, message: 'Plan change request submitted to ANEXA Billing (no charge processed).' });
});

// ---------------------------------------------------------------------------
// 17. ORGANIZATION SETTINGS & SECURITY
// ---------------------------------------------------------------------------
orgOwnerRouter.get('/owner/settings', requireOrgPermission(['org.settings.view', 'org.settings.edit']), (req: AuthRequest, res) => {
  const org = getOrg(req);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const sessions = db.data.securitySessions.filter((s) => s.organizationId === org.id);
  const auditLogs = db.data.auditLogs.filter((a) => a.organizationId === org.id).slice(0, 60);
  const staffAccess = db.data.memberships
    .filter((m) => m.organizationId === org.id && ['org_owner', 'org_admin', 'organizer'].includes(m.role))
    .map((m) => {
      const u = db.data.users.find((usr) => usr.id === m.userId);
      const customRole = m.customRoleId ? db.data.orgCustomRoles.find((r) => r.id === m.customRoleId)?.name : null;
      return {
        membershipId: m.id,
        name: u?.name || m.userId,
        email: u?.email || '',
        role: m.role,
        customRoleName: customRole,
        status: m.status,
        mfaEnabled: Boolean(u?.mfaEnabled),
        lastLoginAt: u?.lastLoginAt || null,
      };
    });
  res.json({
    organization: {
      id: org.id,
      name: org.name,
      visibility: org.visibility || 'public',
      publicProfileEnabled: org.publicProfileEnabled ?? true,
      settings: org.settings || {},
    },
    sessions,
    staffAccess,
    auditLogs,
    effectivePermissions: Array.from(resolveEffectiveOrgPermissions(req.auth!.sub, org.id).permissions),
  });
});

orgOwnerRouter.patch('/owner/settings', requireOwnerOnly, (req: AuthRequest, res) => {
  const org = getOrg(req);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const schema = z.object({
    visibility: z.enum(['public', 'unlisted', 'private']).optional(),
    publicProfileEnabled: z.boolean().optional(),
    settings: z
      .object({
        requireOrganizerReview: z.boolean().optional(),
        requireFinancialApproval: z.boolean().optional(),
        notifyOnApprovals: z.boolean().optional(),
        notifyOnSponsorship: z.boolean().optional(),
        digestEnabled: z.boolean().optional(),
        mfaRecommended: z.boolean().optional(),
        allowSelfSignup: z.boolean().optional(),
        dataRetentionDays: z.number().int().min(30).max(3650).optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid organization settings.' });
    return;
  }
  if (parsed.data.visibility) org.visibility = parsed.data.visibility;
  if (parsed.data.publicProfileEnabled !== undefined) org.publicProfileEnabled = parsed.data.publicProfileEnabled;
  if (parsed.data.settings) org.settings = { ...(org.settings || {}), ...parsed.data.settings };
  logOwnerAction(req, 'org.settings_updated', 'organization', org.id, 'Updated organization security and governance preferences.');
  db.scheduleSave();
  res.json({ organization: org });
});

orgOwnerRouter.post('/owner/settings/sessions/:sid/revoke', requireOwnerOnly, (req: AuthRequest, res) => {
  const s = db.data.securitySessions.find((item) => item.id === req.params.sid && item.organizationId === req.auth!.orgId);
  if (!s) {
    res.status(404).json({ error: 'Session not found in your organization.' });
    return;
  }
  s.status = 'revoked';
  logOwnerAction(req, 'security.session_revoked', 'session', s.id, `Revoked active session for ${s.userEmail}.`);
  db.scheduleSave();
  res.json({ session: s });
});
