import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  isGeminiConfigured,
  runEventQualityCheck,
  runFraudDetectionAnalysis,
  runPlatformInsights,
  runSupportAssistant,
} from '../ai.ts';
import {
  isSafeHttpUrl,
  recordAuditLog,
  requireAuth,
  requireSuperAdmin,
  toSafeUser,
  type AuthRequest,
} from '../auth.ts';
import { db } from '../db.ts';
import { getFirebaseIntegrationStatus } from '../firebaseStatus.ts';
import { emitPlatformEvent } from '../realtime.ts';
import type { Role } from '../types.ts';

export const superAdminRouter = Router();
superAdminRouter.use('/superadmin', requireAuth, requireSuperAdmin);

function parseRangeStart(range?: string): number {
  const now = Date.now();
  if (range === '7d') return now - 7 * 86400000;
  if (range === '30d') return now - 30 * 86400000;
  if (range === '90d') return now - 90 * 86400000;
  return 0;
}

function logAdminAction(
  req: AuthRequest,
  organizationId: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): void {
  recordAuditLog({
    organizationId,
    actorId: req.auth!.sub,
    actorName: req.currentUser?.name || 'Super Admin',
    action,
    entityType,
    entityId,
    details,
  });
}

function sendAiError(res: Response, err: unknown): void {
  const msg = err instanceof Error ? err.message : 'AI request failed.';
  if (msg.includes('GEMINI_API_KEY_MISSING') || !isGeminiConfigured()) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server. Add it in Secrets to run live AI analysis.',
    });
    return;
  }
  res.status(502).json({ error: `AI service error: ${msg}` });
}

function safeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

// 1. DASHBOARD
superAdminRouter.get('/superadmin/dashboard', (req: AuthRequest, res) => {
  const range = typeof req.query.range === 'string' ? req.query.range : 'all';
  const since = parseRangeStart(range);
  const inRange = (iso: string) => since === 0 || new Date(iso).getTime() >= since;

  const users = db.data.users;
  const orgs = db.data.organizations;
  const hackathons = db.data.hackathons;
  const subs = db.data.orgSubscriptions;
  const tickets = db.data.supportTickets;
  const trustCases = db.data.trustCases;
  const failedLogins = db.data.loginEvents.filter((l) => l.status === 'failed' && inRange(l.createdAt));

  const mrrInr = subs
    .filter((s) => s.status === 'active' || s.status === 'trialing')
    .reduce((acc, s) => acc + (s.billingCycle === 'annual' ? s.amountInr / 12 : s.amountInr), 0);

  const months = ['Month -3', 'Month -2', 'Month -1', 'Current'];
  const now = Date.now();
  const growthSeries = months.map((label, idx) => {
    const cutoff = now - (3 - idx) * 30 * 86400000;
    return {
      label,
      users: users.filter((u) => new Date(u.createdAt).getTime() <= cutoff).length,
      organizations: orgs.filter((o) => new Date(o.createdAt).getTime() <= cutoff).length,
      hackathons: hackathons.filter((h) => new Date(h.createdAt).getTime() <= cutoff).length,
    };
  });

  const planDistribution = db.data.subscriptionPlans.map((p) => ({
    name: p.name,
    count: subs.filter((s) => s.planId === p.id && s.status !== 'cancelled').length,
  }));

  const roleCounts = db.data.memberships.reduce<Record<string, number>>((acc, m) => {
    if (m.status === 'active') acc[m.role] = (acc[m.role] || 0) + 1;
    return acc;
  }, {});

  res.json({
    range,
    kpis: {
      totalUsers: users.length,
      newUsersInRange: users.filter((u) => inRange(u.createdAt)).length,
      totalOrganizations: orgs.length,
      verifiedOrganizations: orgs.filter((o) => o.verificationStatus === 'verified').length,
      pendingVerifications: orgs.filter((o) => o.verificationStatus === 'pending').length,
      totalHackathons: hackathons.length,
      activeHackathons: hackathons.filter((h) => h.status === 'live' || h.status === 'judging').length,
      upcomingHackathons: hackathons.filter((h) => h.status === 'published').length,
      totalParticipants: db.data.registrations.length,
      activeSubscriptions: subs.filter((s) => s.status === 'active' || s.status === 'trialing').length,
      mrrEstimateInr: Math.round(mrrInr),
      openSupportTickets: tickets.filter((t) => ['open', 'in_progress', 'waiting'].includes(t.status)).length,
      openSecurityAlerts: failedLogins.length + trustCases.filter((c) => c.status === 'open').length,
    },
    growthSeries,
    planDistribution,
    roleCounts: Object.entries(roleCounts).map(([role, count]) => ({ role, count })),
    recentActivities: db.data.auditLogs.slice(0, 12),
    pendingOrganizations: orgs.filter((o) => o.verificationStatus === 'pending'),
    openTickets: tickets.filter((t) => ['open', 'in_progress'].includes(t.status)).slice(0, 6),
    securityAlerts: [
      ...failedLogins.slice(0, 5).map((e) => ({
        id: e.id,
        severity: 'medium' as const,
        title: `Failed login attempt for ${e.email}`,
        detail: `${e.ipAddress}${e.reason ? ` · ${e.reason}` : ''}`,
        createdAt: e.createdAt,
      })),
      ...trustCases
        .filter((c) => c.status === 'open' || c.status === 'investigating')
        .slice(0, 5)
        .map((c) => ({
          id: c.id,
          severity: c.severity,
          title: `${c.caseNumber}: ${c.entityLabel}`,
          detail: c.summary,
          createdAt: c.createdAt,
        })),
    ],
    systemHealth: {
      apiStatus: 'operational',
      databaseStore: 'json-atomic-persisted',
      realtimeSocket: 'active',
      geminiConfigured: isGeminiConfigured(),
      paymentProviderConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      emailProviderConfigured: Boolean(process.env.SMTP_HOST),
      codeSandboxConfigured: Boolean(process.env.CODE_EXECUTOR_URL),
      maintenanceMode: db.data.platformSettings.maintenanceMode,
      uptimeSeconds: Math.round(process.uptime()),
      recentApiErrors: db.data.apiLogs.filter((l) => l.statusCode >= 400).length,
    },
  });
});

// GLOBAL SEARCH
superAdminRouter.get('/superadmin/search', (req: AuthRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || 'all');
  if (!q) {
    res.json({ query: '', results: [] });
    return;
  }
  const results: {
    id: string;
    category: 'users' | 'organizations' | 'hackathons' | 'tickets' | 'subscriptions' | 'audit';
    title: string;
    subtitle: string;
    targetPage: string;
    entityId: string;
  }[] = [];

  if (category === 'all' || category === 'users') {
    for (const u of db.data.users) {
      if (`${u.name} ${u.email} ${u.headline}`.toLowerCase().includes(q)) {
        results.push({ id: `u_${u.id}`, category: 'users', title: u.name, subtitle: u.email, targetPage: 'users', entityId: u.id });
      }
    }
  }
  if (category === 'all' || category === 'organizations') {
    for (const o of db.data.organizations) {
      if (`${o.name} ${o.domain} ${o.type}`.toLowerCase().includes(q)) {
        results.push({
          id: `o_${o.id}`,
          category: 'organizations',
          title: o.name,
          subtitle: `${o.type} · ${o.domain} · ${o.verificationStatus || 'verified'}`,
          targetPage: 'organizations',
          entityId: o.id,
        });
      }
    }
  }
  if (category === 'all' || category === 'hackathons') {
    for (const h of db.data.hackathons) {
      if (`${h.title} ${h.tagline} ${h.tracks.join(' ')}`.toLowerCase().includes(q)) {
        results.push({ id: `h_${h.id}`, category: 'hackathons', title: h.title, subtitle: `${h.status} · ${h.mode}`, targetPage: 'hackathons', entityId: h.id });
      }
    }
  }
  if (category === 'all' || category === 'tickets') {
    for (const t of db.data.supportTickets) {
      if (`${t.ticketNumber} ${t.subject} ${t.requesterEmail}`.toLowerCase().includes(q)) {
        results.push({ id: `t_${t.id}`, category: 'tickets', title: `${t.ticketNumber} — ${t.subject}`, subtitle: `${t.priority} · ${t.status}`, targetPage: 'support', entityId: t.id });
      }
    }
  }
  if (category === 'all' || category === 'subscriptions') {
    for (const s of db.data.orgSubscriptions) {
      const org = db.data.organizations.find((o) => o.id === s.organizationId);
      const plan = db.data.subscriptionPlans.find((p) => p.id === s.planId);
      if (`${org?.name || ''} ${plan?.name || ''} ${s.status}`.toLowerCase().includes(q)) {
        results.push({ id: `s_${s.id}`, category: 'subscriptions', title: `${org?.name || s.organizationId} — ${plan?.name || s.planId}`, subtitle: `${s.status} · ${s.billingCycle}`, targetPage: 'billing', entityId: s.id });
      }
    }
  }
  if (category === 'all' || category === 'audit') {
    for (const a of db.data.auditLogs.slice(0, 200)) {
      if (`${a.action} ${a.actorName} ${a.details}`.toLowerCase().includes(q)) {
        results.push({ id: `a_${a.id}`, category: 'audit', title: a.details, subtitle: `${a.actorName} · ${a.action}`, targetPage: 'security', entityId: a.id });
      }
    }
  }
  res.json({ query: q, results: results.slice(0, 30) });
});

// 2. ORGANIZATION MANAGEMENT
superAdminRouter.get('/superadmin/organizations', (_req, res) => {
  const rows = db.data.organizations.map((org) => {
    const members = db.data.memberships.filter((m) => m.organizationId === org.id && m.status === 'active');
    const hackathons = db.data.hackathons.filter((h) => h.organizationId === org.id);
    const sub = db.data.orgSubscriptions.find((s) => s.organizationId === org.id);
    const plan = sub ? db.data.subscriptionPlans.find((p) => p.id === sub.planId) : undefined;
    const owners = members
      .filter((m) => m.role === 'org_owner')
      .map((m) => {
        const u = db.data.users.find((x) => x.id === m.userId);
        return u ? { id: u.id, name: u.name, email: u.email } : null;
      })
      .filter(Boolean);
    return {
      ...org,
      memberCount: members.length,
      hackathonCount: hackathons.length,
      submissionCount: db.data.submissions.filter((s) => s.organizationId === org.id).length,
      owners,
      subscription: sub ? { ...sub, planName: plan?.name || sub.planId } : null,
    };
  });
  res.json({ organizations: rows });
});

superAdminRouter.get('/superadmin/organizations/:orgId', (req, res) => {
  const org = db.data.organizations.find((o) => o.id === req.params.orgId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const members = db.data.memberships
    .filter((m) => m.organizationId === org.id)
    .map((m) => {
      const u = db.data.users.find((x) => x.id === m.userId);
      return u ? { membershipId: m.id, userId: u.id, name: u.name, email: u.email, role: m.role, status: m.status } : null;
    })
    .filter(Boolean);
  const sub = db.data.orgSubscriptions.find((s) => s.organizationId === org.id);
  const plan = sub ? db.data.subscriptionPlans.find((p) => p.id === sub.planId) : undefined;
  res.json({
    organization: org,
    members,
    hackathons: db.data.hackathons.filter((h) => h.organizationId === org.id),
    subscription: sub ? { ...sub, planName: plan?.name || sub.planId } : null,
    activity: db.data.auditLogs.filter((a) => a.organizationId === org.id).slice(0, 25),
    riskAlerts: db.data.trustCases.filter((c) => c.organizationId === org.id && c.status !== 'dismissed'),
  });
});

superAdminRouter.patch('/superadmin/organizations/:orgId', (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    domain: z.string().min(2).max(120).optional(),
    website: z.string().max(240).optional(),
    description: z.string().max(600).optional(),
    type: z.enum(['university', 'college', 'company', 'independent']).optional(),
    riskLevel: z.enum(['low', 'medium', 'high']).optional(),
    healthScore: z.number().min(0).max(100).optional(),
    verificationStatus: z.enum(['pending', 'verified', 'rejected']).optional(),
    verificationNote: z.string().max(300).optional(),
    suspended: z.boolean().optional(),
    suspensionReason: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization payload.' });
    return;
  }
  const org = db.data.organizations.find((o) => o.id === req.params.orgId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  if (parsed.data.website && !isSafeHttpUrl(parsed.data.website)) {
    res.status(400).json({ error: 'Website URL must use http:// or https://.' });
    return;
  }
  const d = parsed.data;
  if (d.name !== undefined) org.name = d.name;
  if (d.domain !== undefined) org.domain = d.domain;
  if (d.website !== undefined) org.website = d.website;
  if (d.description !== undefined) org.description = d.description;
  if (d.type !== undefined) org.type = d.type;
  if (d.riskLevel !== undefined) org.riskLevel = d.riskLevel;
  if (d.healthScore !== undefined) org.healthScore = d.healthScore;
  if (d.verificationStatus && d.verificationStatus !== org.verificationStatus) {
    org.verificationStatus = d.verificationStatus;
    org.verificationHistory = org.verificationHistory || [];
    org.verificationHistory.unshift({
      id: `vh_${crypto.randomUUID().slice(0, 6)}`,
      status: d.verificationStatus,
      reviewer: req.currentUser?.name || 'Super Admin',
      note: d.verificationNote || `Status updated to ${d.verificationStatus}`,
      createdAt: new Date().toISOString(),
    });
    logAdminAction(req, org.id, `organization.${d.verificationStatus}`, 'organization', org.id, `Marked ${org.name} verification status as ${d.verificationStatus}.`);
  }
  if (typeof d.suspended === 'boolean' && d.suspended !== Boolean(org.suspended)) {
    org.suspended = d.suspended;
    org.suspensionReason = d.suspended ? d.suspensionReason || 'Suspended by Super Admin' : undefined;
    logAdminAction(req, org.id, d.suspended ? 'organization.suspended' : 'organization.reactivated', 'organization', org.id, `${d.suspended ? 'Suspended' : 'Reactivated'} organization ${org.name}.`);
  } else if (!d.verificationStatus) {
    logAdminAction(req, org.id, 'organization.updated', 'organization', org.id, `Updated details for ${org.name}.`);
  }
  db.scheduleSave();
  res.json({ organization: org });
});

superAdminRouter.post('/superadmin/organizations/:orgId/notes', (req: AuthRequest, res) => {
  const parsed = z.object({ text: z.string().min(2).max(500) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Note text is required.' });
    return;
  }
  const org = db.data.organizations.find((o) => o.id === req.params.orgId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  org.adminNotes = org.adminNotes || [];
  const note = { id: `note_${crypto.randomUUID().slice(0, 6)}`, author: req.currentUser?.name || 'Super Admin', text: parsed.data.text, createdAt: new Date().toISOString() };
  org.adminNotes.unshift(note);
  logAdminAction(req, org.id, 'organization.note_added', 'organization', org.id, `Added internal admin note on ${org.name}.`);
  db.scheduleSave();
  res.status(201).json({ note });
});

superAdminRouter.patch('/superadmin/organizations/:orgId/documents/:docId', (req: AuthRequest, res) => {
  const parsed = z.object({ status: z.enum(['pending', 'verified', 'rejected']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document status.' });
    return;
  }
  const org = db.data.organizations.find((o) => o.id === req.params.orgId);
  const doc = org?.documents?.find((x) => x.id === req.params.docId);
  if (!org || !doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  doc.status = parsed.data.status;
  logAdminAction(req, org.id, 'organization.document_reviewed', 'document', doc.id, `Marked ${doc.name} as ${doc.status}.`);
  db.scheduleSave();
  res.json({ document: doc });
});

superAdminRouter.post('/superadmin/organizations/:orgId/owners', (req: AuthRequest, res) => {
  const parsed = z.object({ userId: z.string().min(1), action: z.enum(['assign', 'remove']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid owner update payload.' });
    return;
  }
  const org = db.data.organizations.find((o) => o.id === req.params.orgId);
  const user = db.data.users.find((u) => u.id === parsed.data.userId);
  if (!org || !user) {
    res.status(404).json({ error: 'Organization or user not found.' });
    return;
  }
  if (parsed.data.action === 'assign') {
    const existing = db.data.memberships.find((m) => m.userId === user.id && m.organizationId === org.id);
    if (existing) {
      existing.role = 'org_owner';
      existing.status = 'active';
    } else {
      db.data.memberships.push({ id: `mem_${crypto.randomUUID().slice(0, 8)}`, userId: user.id, organizationId: org.id, role: 'org_owner', status: 'active', createdAt: new Date().toISOString() });
    }
    logAdminAction(req, org.id, 'organization.owner_assigned', 'organization', org.id, `Assigned ${user.name} as owner of ${org.name}.`);
  } else {
    const target = db.data.memberships.find((m) => m.userId === user.id && m.organizationId === org.id && m.role === 'org_owner');
    if (target) {
      target.role = 'org_admin';
      logAdminAction(req, org.id, 'organization.owner_removed', 'organization', org.id, `Removed ${user.name} from owner role on ${org.name}.`);
    }
  }
  db.scheduleSave();
  res.json({ ok: true });
});

// 3. USER MANAGEMENT
superAdminRouter.get('/superadmin/users', (_req, res) => {
  const users = db.data.users.map((u) => ({
    ...toSafeUser(u),
    memberships: db.data.memberships
      .filter((m) => m.userId === u.id)
      .map((m) => ({ ...m, organizationName: db.data.organizations.find((o) => o.id === m.organizationId)?.name || m.organizationId })),
    reportsCount: db.data.supportTickets.filter((t) => t.category === 'user_report' && t.relatedEntityId === u.id).length,
  }));
  res.json({ users });
});

superAdminRouter.get('/superadmin/users/:userId', (req, res) => {
  const u = db.data.users.find((x) => x.id === req.params.userId);
  if (!u) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({
    user: toSafeUser(u),
    memberships: db.data.memberships
      .filter((m) => m.userId === u.id)
      .map((m) => ({ ...m, organizationName: db.data.organizations.find((o) => o.id === m.organizationId)?.name || m.organizationId })),
    loginHistory: db.data.loginEvents.filter((l) => l.userId === u.id || l.email === u.email).slice(0, 15),
    activity: db.data.auditLogs.filter((a) => a.actorId === u.id || a.entityId === u.id).slice(0, 20),
    reports: db.data.supportTickets.filter((t) => t.relatedEntityId === u.id || t.userId === u.id),
  });
});

superAdminRouter.patch('/superadmin/users/:userId', (req: AuthRequest, res) => {
  const schema = z.object({
    verified: z.boolean().optional(),
    suspended: z.boolean().optional(),
    suspensionReason: z.string().max(300).optional(),
    mfaEnabled: z.boolean().optional(),
    platformPermissions: z.array(z.string()).optional(),
    organizationId: z.string().optional(),
    role: z.enum(['org_owner', 'org_admin', 'organizer', 'participant', 'team_leader', 'judge', 'mentor', 'sponsor']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user update payload.' });
    return;
  }
  const u = db.data.users.find((x) => x.id === req.params.userId);
  if (!u) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (parsed.data.suspended === true && u.id === req.auth!.sub) {
    res.status(400).json({ error: 'Administrators cannot suspend their own active account.' });
    return;
  }
  const d = parsed.data;
  if (typeof d.verified === 'boolean') u.verified = d.verified;
  if (typeof d.mfaEnabled === 'boolean') u.mfaEnabled = d.mfaEnabled;
  if (d.platformPermissions) u.platformPermissions = d.platformPermissions;
  if (typeof d.suspended === 'boolean') {
    u.suspended = d.suspended;
    u.suspensionReason = d.suspended ? d.suspensionReason || 'Suspended by Super Admin' : undefined;
    if (d.suspended) {
      db.data.securitySessions.filter((s) => s.userId === u.id && s.status === 'active').forEach((s) => {
        s.status = 'revoked';
        s.revokedAt = new Date().toISOString();
      });
    }
  }
  if (d.role && d.organizationId) {
    if (u.id === req.auth!.sub) {
      res.status(400).json({ error: 'Self-modification of organization role is blocked.' });
      return;
    }
    const mem = db.data.memberships.find((m) => m.userId === u.id && m.organizationId === d.organizationId);
    if (mem) mem.role = d.role as Role;
    else db.data.memberships.push({ id: `mem_${crypto.randomUUID().slice(0, 8)}`, userId: u.id, organizationId: d.organizationId, role: d.role as Role, status: 'active', createdAt: new Date().toISOString() });
  }
  logAdminAction(req, req.auth!.orgId, d.suspended ? 'user.suspended' : 'user.updated', 'user', u.id, `Updated user account ${u.email}.`);
  db.scheduleSave();
  res.json({ user: toSafeUser(u) });
});

superAdminRouter.post('/superadmin/users/bulk', (req: AuthRequest, res) => {
  const parsed = z.object({ userIds: z.array(z.string()).min(1).max(100), action: z.enum(['verify', 'suspend', 'reactivate']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk operation.' });
    return;
  }
  let affected = 0;
  for (const id of parsed.data.userIds) {
    if (parsed.data.action === 'suspend' && id === req.auth!.sub) continue;
    const u = db.data.users.find((x) => x.id === id);
    if (!u) continue;
    if (parsed.data.action === 'verify') u.verified = true;
    if (parsed.data.action === 'suspend') {
      u.suspended = true;
      u.suspensionReason = 'Bulk suspension by Super Admin';
      db.data.securitySessions.filter((s) => s.userId === u.id && s.status === 'active').forEach((s) => {
        s.status = 'revoked';
        s.revokedAt = new Date().toISOString();
      });
    }
    if (parsed.data.action === 'reactivate') {
      u.suspended = false;
      u.suspensionReason = undefined;
    }
    affected += 1;
  }
  logAdminAction(req, req.auth!.orgId, `users.bulk_${parsed.data.action}`, 'user', 'bulk', `Applied ${parsed.data.action} to ${affected} account(s).`);
  db.scheduleSave();
  res.json({ affected });
});

// 4. HACKATHON MANAGEMENT
superAdminRouter.get('/superadmin/hackathons', (_req, res) => {
  const hackathons = db.data.hackathons.map((h) => ({
    ...h,
    organizationName: db.data.organizations.find((o) => o.id === h.organizationId)?.name || h.organizationId,
    registrationCount: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
    teamCount: db.data.teams.filter((t) => t.hackathonId === h.id).length,
    submissionCount: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
    judgeCount: db.data.judges.filter((j) => j.organizationId === h.organizationId).length,
    roundsCount: db.data.rounds.filter((r) => r.hackathonId === h.id).length,
    complaintsCount: db.data.supportTickets.filter((t) => t.category === 'event_complaint' && (t.relatedEntityId === h.id || t.organizationId === h.organizationId)).length,
  }));
  res.json({ hackathons });
});

superAdminRouter.get('/superadmin/hackathons/:id', (req, res) => {
  const h = db.data.hackathons.find((x) => x.id === req.params.id);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  res.json({
    hackathon: h,
    organization: db.data.organizations.find((o) => o.id === h.organizationId),
    rounds: db.data.rounds.filter((r) => r.hackathonId === h.id).map((r) => ({ id: r.id, title: r.name, status: r.status, startsAt: r.startTime })),
    teams: db.data.teams.filter((t) => t.hackathonId === h.id),
    submissions: db.data.submissions.filter((s) => s.hackathonId === h.id),
    judges: db.data.judges.filter((j) => j.organizationId === h.organizationId),
    complaints: db.data.supportTickets.filter((t) => t.category === 'event_complaint' && (t.relatedEntityId === h.id || t.organizationId === h.organizationId)),
  });
});

superAdminRouter.patch('/superadmin/hackathons/:id', (req: AuthRequest, res) => {
  const parsed = z.object({ status: z.enum(['draft', 'published', 'live', 'judging', 'completed']).optional(), featured: z.boolean().optional(), qualityNote: z.string().max(600).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid hackathon update payload.' });
    return;
  }
  const h = db.data.hackathons.find((x) => x.id === req.params.id);
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  if (parsed.data.status) h.status = parsed.data.status;
  if (typeof parsed.data.featured === 'boolean') h.featured = parsed.data.featured;
  if (parsed.data.qualityNote !== undefined) h.qualityNote = parsed.data.qualityNote;
  h.updatedAt = new Date().toISOString();
  logAdminAction(req, h.organizationId, 'hackathon.superadmin_updated', 'hackathon', h.id, `Updated "${h.title}" (status: ${h.status}, featured: ${Boolean(h.featured)}).`);
  db.scheduleSave();
  res.json({ hackathon: h });
});

// 5. SUBSCRIPTION & BILLING
superAdminRouter.get('/superadmin/billing', (_req, res) => {
  const subscriptions = db.data.orgSubscriptions.map((s) => ({
    ...s,
    organizationName: db.data.organizations.find((o) => o.id === s.organizationId)?.name || s.organizationId,
    planName: db.data.subscriptionPlans.find((p) => p.id === s.planId)?.name || s.planId,
  }));
  const invoices = db.data.invoices.map((i) => ({
    ...i,
    organizationName: db.data.organizations.find((o) => o.id === i.organizationId)?.name || i.organizationId,
  }));
  const mrr = subscriptions
    .filter((s) => s.status === 'active' || s.status === 'trialing')
    .reduce((sum, s) => sum + (s.billingCycle === 'annual' ? s.amountInr / 12 : s.amountInr), 0);
  const razorpayConfigured = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  res.json({
    currency: 'INR',
    gstRatePct: db.data.platformSettings.gstRatePct ?? 18,
    paymentProviderConfigured: razorpayConfigured,
    paymentNotice: razorpayConfigured
      ? 'Razorpay payment gateway credentials detected (UPI, cards, netbanking enabled).'
      : 'No payment gateway credentials configured (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing). All figures are in INR (₹) reflecting plan configuration and demo ledger only — no real payments are processed or simulated. 18% GST applies to taxable Indian invoices.',
    plans: db.data.subscriptionPlans,
    subscriptions,
    coupons: db.data.coupons,
    invoices,
    analytics: {
      mrrEstimateInr: Math.round(mrr),
      arrEstimateInr: Math.round(mrr * 12),
      activeCount: subscriptions.filter((s) => s.status === 'active').length,
      trialCount: subscriptions.filter((s) => s.status === 'trialing').length,
      pastDueCount: subscriptions.filter((s) => s.status === 'past_due').length,
      planBreakdown: db.data.subscriptionPlans.map((p) => ({ name: p.name, subscribers: subscriptions.filter((s) => s.planId === p.id && s.status !== 'cancelled').length })),
    },
  });
});

superAdminRouter.post('/superadmin/billing/plans', (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(60),
    tier: z.enum(['free', 'pro', 'enterprise', 'custom']),
    monthlyPriceInr: z.number().min(0),
    annualPriceInr: z.number().min(0),
    maxHackathons: z.number().int().min(1),
    maxParticipantsPerEvent: z.number().int().min(10),
    maxJudges: z.number().int().min(1),
    customBranding: z.boolean(),
    aiFeatures: z.boolean(),
    apiAccess: z.boolean(),
    ssoEnabled: z.boolean(),
    description: z.string().max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan details.' });
    return;
  }
  const plan = { id: `plan_${crypto.randomUUID().slice(0, 6)}`, ...parsed.data, active: true, createdAt: new Date().toISOString() };
  db.data.subscriptionPlans.push(plan);
  logAdminAction(req, req.auth!.orgId, 'billing.plan_created', 'plan', plan.id, `Created plan ${plan.name} (₹${plan.monthlyPriceInr.toLocaleString('en-IN')}/mo).`);
  db.scheduleSave();
  res.status(201).json({ plan });
});

superAdminRouter.patch('/superadmin/billing/plans/:id', (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(60).optional(),
    monthlyPriceInr: z.number().min(0).optional(),
    annualPriceInr: z.number().min(0).optional(),
    maxHackathons: z.number().int().min(1).optional(),
    maxParticipantsPerEvent: z.number().int().min(10).optional(),
    maxJudges: z.number().int().min(1).optional(),
    customBranding: z.boolean().optional(),
    aiFeatures: z.boolean().optional(),
    apiAccess: z.boolean().optional(),
    ssoEnabled: z.boolean().optional(),
    active: z.boolean().optional(),
    description: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan update.' });
    return;
  }
  const plan = db.data.subscriptionPlans.find((p) => p.id === req.params.id);
  if (!plan) {
    res.status(404).json({ error: 'Plan not found.' });
    return;
  }
  Object.assign(plan, parsed.data);
  logAdminAction(req, req.auth!.orgId, 'billing.plan_updated', 'plan', plan.id, `Updated plan ${plan.name}.`);
  db.scheduleSave();
  res.json({ plan });
});

superAdminRouter.patch('/superadmin/billing/subscriptions/:subId', (req: AuthRequest, res) => {
  const schema = z.object({
    planId: z.string().optional(),
    status: z.enum(['active', 'trialing', 'past_due', 'cancelled']).optional(),
    billingCycle: z.enum(['monthly', 'annual']).optional(),
    trialEndsAt: z.string().optional(),
    couponCode: z.string().optional(),
    maxHackathons: z.number().int().min(1).optional(),
    maxParticipants: z.number().int().min(10).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subscription update.' });
    return;
  }
  const sub = db.data.orgSubscriptions.find((s) => s.id === req.params.subId);
  if (!sub) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }
  if (parsed.data.planId) sub.planId = parsed.data.planId;
  if (parsed.data.status) sub.status = parsed.data.status;
  if (parsed.data.billingCycle) sub.billingCycle = parsed.data.billingCycle;
  if (parsed.data.trialEndsAt !== undefined) sub.trialEndsAt = parsed.data.trialEndsAt;
  if (parsed.data.couponCode !== undefined) sub.couponCode = parsed.data.couponCode;
  if (parsed.data.maxHackathons || parsed.data.maxParticipants) {
    sub.customLimits = { maxHackathons: parsed.data.maxHackathons ?? sub.customLimits?.maxHackathons, maxParticipants: parsed.data.maxParticipants ?? sub.customLimits?.maxParticipants };
  }
  const plan = db.data.subscriptionPlans.find((p) => p.id === sub.planId);
  if (plan) sub.amountInr = sub.billingCycle === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr;
  sub.updatedAt = new Date().toISOString();
  logAdminAction(req, sub.organizationId, 'billing.subscription_updated', 'subscription', sub.id, `Updated subscription to ${plan?.name || sub.planId} (${sub.status}).`);
  db.scheduleSave();
  res.json({ subscription: sub });
});

superAdminRouter.post('/superadmin/billing/coupons', (req: AuthRequest, res) => {
  const schema = z.object({ code: z.string().min(3).max(24), discountPct: z.number().min(1).max(100), durationMonths: z.number().int().min(1).max(60), maxRedemptions: z.number().int().min(1).max(10000), expiresAt: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coupon payload.' });
    return;
  }
  const coupon = { id: `cpn_${crypto.randomUUID().slice(0, 6)}`, code: parsed.data.code.toUpperCase(), discountPct: parsed.data.discountPct, durationMonths: parsed.data.durationMonths, maxRedemptions: parsed.data.maxRedemptions, redeemedCount: 0, expiresAt: parsed.data.expiresAt, active: true, createdAt: new Date().toISOString() };
  db.data.coupons.unshift(coupon);
  logAdminAction(req, req.auth!.orgId, 'billing.coupon_created', 'coupon', coupon.id, `Created coupon ${coupon.code}.`);
  db.scheduleSave();
  res.status(201).json({ coupon });
});

superAdminRouter.patch('/superadmin/billing/coupons/:id', (req: AuthRequest, res) => {
  const coupon = db.data.coupons.find((c) => c.id === req.params.id);
  if (!coupon) {
    res.status(404).json({ error: 'Coupon not found.' });
    return;
  }
  coupon.active = !coupon.active;
  logAdminAction(req, req.auth!.orgId, 'billing.coupon_toggled', 'coupon', coupon.id, `${coupon.active ? 'Activated' : 'Disabled'} coupon ${coupon.code}.`);
  db.scheduleSave();
  res.json({ coupon });
});

// 6. AI INTELLIGENCE CENTER
superAdminRouter.get('/superadmin/ai/status', (_req, res) => {
  res.json({
    configured: isGeminiConfigured(),
    notice: isGeminiConfigured()
      ? 'Live server-side Gemini analysis is enabled. All outputs remain advisory for human review.'
      : 'GEMINI_API_KEY is not configured in the server environment. Add the key to run live AI Intelligence Center analyses (no fake responses are generated).',
  });
});

superAdminRouter.post('/superadmin/ai/insights', async (req: AuthRequest, res) => {
  try {
    const summary = JSON.stringify({
      users: db.data.users.length,
      organizations: db.data.organizations.length,
      verifiedOrganizations: db.data.organizations.filter((o) => o.verificationStatus === 'verified').length,
      hackathons: db.data.hackathons.map((h) => ({ title: h.title, status: h.status, mode: h.mode })),
      registrations: db.data.registrations.length,
      teams: db.data.teams.length,
      submissions: db.data.submissions.length,
      evaluations: db.data.evaluations.length,
      openTickets: db.data.supportTickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length,
      openTrustCases: db.data.trustCases.filter((c) => c.status === 'open').length,
    });
    const insights = await runPlatformInsights(summary);
    logAdminAction(req, req.auth!.orgId, 'ai.platform_insights', 'ai', 'insights', 'Ran advisory AI Platform Insights analysis.');
    res.json({ insights, advisoryOnly: true });
  } catch (err) {
    sendAiError(res, err);
  }
});

superAdminRouter.post('/superadmin/ai/fraud-scan', async (req: AuthRequest, res) => {
  try {
    const signals = JSON.stringify({
      flaggedSubmissions: db.data.submissions.filter((s) => s.integrityFlags.similarityScore >= 20).map((s) => ({ id: s.id, teamName: s.teamName, similarityScore: s.integrityFlags.similarityScore, matchedTeamName: s.integrityFlags.matchedTeamName })),
      failedLogins: db.data.loginEvents.filter((l) => l.status === 'failed').slice(0, 15),
      evaluations: db.data.evaluations.map((e) => ({ id: e.id, judgeName: e.judgeName, teamName: e.teamName, weightedTotal: e.weightedTotal })),
    });
    const result = await runFraudDetectionAnalysis(signals);
    logAdminAction(req, req.auth!.orgId, 'ai.fraud_scan', 'ai', 'fraud', 'Ran advisory AI Fraud Detection scan.');
    res.json({ ...result, advisoryOnly: true });
  } catch (err) {
    sendAiError(res, err);
  }
});

superAdminRouter.post('/superadmin/ai/support-assist', async (req: AuthRequest, res) => {
  const parsed = z.object({ question: z.string().min(3).max(800), ticketId: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a question for the support assistant.' });
    return;
  }
  try {
    const ticket = parsed.data.ticketId ? db.data.supportTickets.find((t) => t.id === parsed.data.ticketId) : undefined;
    const docs = 'ANEXA India Policies: Strict multi-tenant isolation. Human review required for all integrity or fraud flags. API keys are hashed and shown once. Currency is INR (₹) with 18% GST invoicing where applicable. Payments are processed only via configured Razorpay credentials. Data export and deletion workflows align with India DPDP Act 2023.';
    const result = await runSupportAssistant({
      question: parsed.data.question,
      ticketContext: ticket ? `${ticket.ticketNumber}: ${ticket.subject}\n${ticket.description}\nPriority: ${ticket.priority}` : '',
      docsContext: docs,
    });
    res.json({ ...result, advisoryOnly: true });
  } catch (err) {
    sendAiError(res, err);
  }
});

superAdminRouter.post('/superadmin/ai/event-quality', async (req: AuthRequest, res) => {
  const parsed = z.object({ hackathonId: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a hackathon to review.' });
    return;
  }
  const hackathon = db.data.hackathons.find((h) => h.id === parsed.data.hackathonId);
  if (!hackathon) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  try {
    const result = await runEventQualityCheck(hackathon);
    logAdminAction(req, hackathon.organizationId, 'ai.event_quality', 'hackathon', hackathon.id, `Ran AI quality check on "${hackathon.title}".`);
    res.json({ ...result, advisoryOnly: true });
  } catch (err) {
    sendAiError(res, err);
  }
});

// 7. ANALYTICS & REPORTS
superAdminRouter.get('/superadmin/analytics', (_req, res) => {
  const orgActivity = db.data.organizations.map((o) => ({
    name: o.name,
    registrations: db.data.registrations.filter((r) => r.organizationId === o.id).length,
    teams: db.data.teams.filter((t) => t.organizationId === o.id).length,
    submissions: db.data.submissions.filter((s) => s.organizationId === o.id).length,
    evaluations: db.data.evaluations.filter((e) => e.organizationId === o.id).length,
  }));
  const hackathonStatus = ['draft', 'published', 'live', 'judging', 'completed'].map((status) => ({
    status,
    count: db.data.hackathons.filter((h) => h.status === status).length,
  }));
  const totalRegs = db.data.registrations.length || 1;
  const approvedRegs = db.data.registrations.filter((r) => r.status === 'approved').length;
  const recurringOrgs = db.data.organizations.filter((o) => db.data.hackathons.filter((h) => h.organizationId === o.id).length >= 1).length;
  res.json({
    summary: {
      approvalRatePct: Math.round((approvedRegs / totalRegs) * 100),
      completedHackathons: db.data.hackathons.filter((h) => h.status === 'completed').length,
      activeOrgRetentionPct: db.data.organizations.length ? Math.round((recurringOrgs / db.data.organizations.length) * 100) : 0,
      avgTeamSize: db.data.teams.length ? Number((db.data.teams.reduce((a, t) => a + t.memberIds.length, 0) / db.data.teams.length).toFixed(1)) : 0,
      totalSubmissions: db.data.submissions.length,
      totalCertificates: db.data.certificates.length,
    },
    orgActivity,
    hackathonStatus,
    revenueByMonth: db.data.invoices.reduce<{ label: string; paid: number; open: number }[]>((acc, inv) => {
      const label = new Date(inv.issuedAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      let row = acc.find((r) => r.label === label);
      if (!row) {
        row = { label, paid: 0, open: 0 };
        acc.push(row);
      }
      if (inv.status === 'paid') row.paid += inv.amountInr;
      if (inv.status === 'open') row.open += inv.amountInr;
      return acc;
    }, []),
    scheduledReports: db.data.scheduledReports,
  });
});

superAdminRouter.get('/superadmin/reports/export', (req: AuthRequest, res) => {
  const type = String(req.query.type || 'organizations');
  let csv = '';
  if (type === 'users') {
    csv = ['ID,Name,Email,Verified,Suspended,MFA,Created'].concat(db.data.users.map((u) => [u.id, u.name, u.email, Boolean(u.verified), Boolean(u.suspended), Boolean(u.mfaEnabled), u.createdAt].map(safeCsvCell).join(','))).join('\n');
  } else if (type === 'hackathons') {
    csv = ['ID,Title,Org,Status,Mode,PrizePool,StartDate,EndDate'].concat(db.data.hackathons.map((h) => [h.id, h.title, h.organizationId, h.status, h.mode, h.prizePool, h.startDate, h.endDate].map(safeCsvCell).join(','))).join('\n');
  } else if (type === 'invoices') {
    csv = ['Invoice,Org,Plan,AmountINR,GSTRatePct,GSTAmountINR,TotalINR,Status,Issued,Due'].concat(db.data.invoices.map((i) => {
      const gstRate = i.gstRatePct ?? db.data.platformSettings.gstRatePct ?? 18;
      const gstAmt = i.gstAmountInr ?? Math.round((i.amountInr * gstRate) / 100);
      return [i.invoiceNumber, i.organizationId, i.planName, i.amountInr, gstRate, gstAmt, i.amountInr + gstAmt, i.status, i.issuedAt, i.dueAt].map(safeCsvCell).join(',');
    })).join('\n');
  } else {
    csv = ['ID,Name,Type,Domain,Verification,Risk,Health,Plan'].concat(db.data.organizations.map((o) => [o.id, o.name, o.type, o.domain, o.verificationStatus, o.riskLevel, o.healthScore, o.plan].map(safeCsvCell).join(','))).join('\n');
  }
  logAdminAction(req, req.auth!.orgId, 'report.exported', 'report', type, `Exported ${type} CSV report.`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="anexa-${type}.csv"`);
  res.send(csv);
});

superAdminRouter.post('/superadmin/reports/schedules', (req: AuthRequest, res) => {
  const schema = z.object({ name: z.string().min(2).max(100), reportType: z.enum(['platform_growth', 'organizations', 'hackathons', 'subscriptions', 'security_audit']), frequency: z.enum(['daily', 'weekly', 'monthly']), recipients: z.string().min(3).max(200), format: z.enum(['csv', 'pdf_summary']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid schedule.' });
    return;
  }
  const schedule = { id: `sr_${crypto.randomUUID().slice(0, 6)}`, ...parsed.data, active: true, createdAt: new Date().toISOString() };
  db.data.scheduledReports.unshift(schedule);
  logAdminAction(req, req.auth!.orgId, 'report.schedule_created', 'scheduledReport', schedule.id, `Scheduled "${schedule.name}".`);
  db.scheduleSave();
  res.status(201).json({ schedule });
});

superAdminRouter.delete('/superadmin/reports/schedules/:id', (req: AuthRequest, res) => {
  const before = db.data.scheduledReports.length;
  db.data.scheduledReports = db.data.scheduledReports.filter((s) => s.id !== req.params.id);
  if (db.data.scheduledReports.length === before) {
    res.status(404).json({ error: 'Schedule not found.' });
    return;
  }
  logAdminAction(req, req.auth!.orgId, 'report.schedule_deleted', 'scheduledReport', req.params.id, 'Removed scheduled report.');
  db.scheduleSave();
  res.json({ ok: true });
});

// 8. COMMUNICATION CENTER
superAdminRouter.get('/superadmin/communications', (_req, res) => {
  res.json({ announcements: db.data.announcements, emailConfigured: Boolean(process.env.SMTP_HOST), organizations: db.data.organizations.map((o) => ({ id: o.id, name: o.name })) });
});

superAdminRouter.post('/superadmin/communications', (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(3).max(160),
    body: z.string().min(5).max(2000),
    type: z.enum(['global', 'targeted', 'emergency']),
    audience: z.enum(['all', 'org_owners', 'participants', 'judges', 'mentors', 'sponsors', 'specific_org']),
    targetOrgId: z.string().optional(),
    channels: z.array(z.enum(['in_app', 'email'])).min(1),
    mode: z.enum(['send_now', 'schedule', 'draft']),
    scheduledFor: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' });
    return;
  }
  const d = parsed.data;
  const targets = db.data.users.filter((u) => {
    if (d.audience === 'all') return true;
    const mems = db.data.memberships.filter((m) => m.userId === u.id && m.status === 'active');
    if (d.audience === 'specific_org') return mems.some((m) => m.organizationId === d.targetOrgId);
    if (d.audience === 'org_owners') return mems.some((m) => m.role === 'org_owner' || m.role === 'org_admin');
    if (d.audience === 'participants') return mems.some((m) => m.role === 'participant' || m.role === 'team_leader');
    if (d.audience === 'judges') return mems.some((m) => m.role === 'judge');
    if (d.audience === 'mentors') return mems.some((m) => m.role === 'mentor');
    if (d.audience === 'sponsors') return mems.some((m) => m.role === 'sponsor');
    return false;
  });
  const status: 'sent' | 'scheduled' | 'draft' = d.mode === 'send_now' ? 'sent' : d.mode === 'schedule' ? 'scheduled' : 'draft';
  if (status === 'sent' && d.channels.includes('in_app')) {
    for (const u of targets) {
      db.data.notifications.unshift({
        id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: d.targetOrgId || req.auth!.orgId,
        userId: u.id,
        title: d.type === 'emergency' ? `[Emergency] ${d.title}` : d.title,
        body: d.body,
        category: 'system',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }
  }
  const emailNote = d.channels.includes('email')
    ? process.env.SMTP_HOST ? 'Email workflow queued.' : 'Email channel skipped — configure SMTP_HOST to send real outbound emails.'
    : 'In-app channel only.';
  const ann = {
    id: `ann_${crypto.randomUUID().slice(0, 6)}`,
    title: d.title,
    body: d.body,
    type: d.type,
    audience: d.audience,
    targetOrgId: d.targetOrgId,
    channels: d.channels,
    status,
    scheduledFor: d.scheduledFor,
    sentAt: status === 'sent' ? new Date().toISOString() : undefined,
    recipientCount: targets.length,
    emailNote,
    createdBy: req.currentUser?.name || 'Super Admin',
    createdAt: new Date().toISOString(),
  };
  db.data.announcements.unshift(ann);
  logAdminAction(req, req.auth!.orgId, `announcement.${status}`, 'announcement', ann.id, `${status === 'sent' ? 'Broadcast' : 'Saved'} "${ann.title}" to ${targets.length} recipient(s).`);
  emitPlatformEvent('announcement:created', { title: ann.title, type: ann.type, status });
  db.scheduleSave();
  res.status(201).json({ announcement: ann });
});

// 9. SECURITY CENTER
superAdminRouter.get('/superadmin/security', (_req, res) => {
  res.json({
    loginEvents: db.data.loginEvents.slice(0, 50),
    sessions: db.data.securitySessions,
    auditLogs: db.data.auditLogs.slice(0, 100),
    dataRequests: db.data.dataRequests,
    policies: {
      enforce2FAForAdmins: db.data.platformSettings.enforce2FAForAdmins,
      sessionTimeoutHours: db.data.platformSettings.sessionTimeoutHours,
      maxFailedLoginAlerts: db.data.platformSettings.maxFailedLoginAlerts,
      allowPublicRegistration: db.data.platformSettings.allowPublicRegistration,
    },
    backupStatus: {
      storageEngine: 'Atomic JSON Snapshot (data/hacksphere-db.json)',
      lastSavedAt: new Date().toISOString(),
      recoveryMode: 'Write-ahead temp rename enabled',
      externalBackupConfigured: getFirebaseIntegrationStatus().storageConfigured,
    },
  });
});

superAdminRouter.post('/superadmin/security/sessions/:sessionId/revoke', (req: AuthRequest, res) => {
  const session = db.data.securitySessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  session.status = 'revoked';
  session.revokedAt = new Date().toISOString();
  logAdminAction(req, session.organizationId, 'security.session_revoked', 'session', session.id, `Forced logout for ${session.userEmail}.`);
  db.scheduleSave();
  res.json({ session });
});

superAdminRouter.patch('/superadmin/security/policies', (req: AuthRequest, res) => {
  const parsed = z.object({ enforce2FAForAdmins: z.boolean().optional(), sessionTimeoutHours: z.number().int().min(1).max(720).optional(), maxFailedLoginAlerts: z.number().int().min(1).max(50).optional(), allowPublicRegistration: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid policy values.' });
    return;
  }
  Object.assign(db.data.platformSettings, parsed.data, { updatedAt: new Date().toISOString() });
  logAdminAction(req, req.auth!.orgId, 'security.policies_updated', 'settings', 'security', 'Updated platform security and access policies.');
  db.scheduleSave();
  res.json({ policies: db.data.platformSettings });
});

superAdminRouter.post('/superadmin/security/data-requests', (req: AuthRequest, res) => {
  const parsed = z.object({ type: z.enum(['export', 'deletion']), userEmail: z.string().email(), note: z.string().max(400) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and request type required.' });
    return;
  }
  const user = db.data.users.find((u) => u.email.toLowerCase() === parsed.data.userEmail.toLowerCase());
  const reqItem = { id: `dr_${crypto.randomUUID().slice(0, 6)}`, type: parsed.data.type, userId: user?.id, userEmail: parsed.data.userEmail, status: 'pending' as const, note: parsed.data.note, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  db.data.dataRequests.unshift(reqItem);
  logAdminAction(req, req.auth!.orgId, `security.data_${parsed.data.type}_requested`, 'dataRequest', reqItem.id, `Logged ${parsed.data.type} request for ${parsed.data.userEmail}.`);
  db.scheduleSave();
  res.status(201).json({ request: reqItem });
});

superAdminRouter.patch('/superadmin/security/data-requests/:id', (req: AuthRequest, res) => {
  const parsed = z.object({ status: z.enum(['pending', 'processing', 'completed', 'rejected']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const item = db.data.dataRequests.find((r) => r.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Data request not found.' });
    return;
  }
  item.status = parsed.data.status;
  item.updatedAt = new Date().toISOString();
  logAdminAction(req, req.auth!.orgId, 'security.data_request_updated', 'dataRequest', item.id, `Updated ${item.type} request to ${item.status}.`);
  db.scheduleSave();
  res.json({ request: item });
});

// 10. DEVELOPER CENTER
superAdminRouter.get('/superadmin/developer', (_req, res) => {
  const apiKeys = db.data.apiKeys.map(({ keyHash: _kh, ...safe }) => safe);
  const fbStatus = getFirebaseIntegrationStatus();
  const integrations = [
    { id: 'gemini', name: 'Gemini AI API', category: 'AI Intelligence', configured: isGeminiConfigured(), envKey: 'GEMINI_API_KEY', description: 'Powers Platform Insights, Fraud Advisory, Support Assistant, and Event Quality Checker.' },
    { id: 'firebase', name: 'Firebase Firestore & Storage', category: 'Database & Storage', configured: fbStatus.configured, envKey: 'firebase-applet-config.json', description: fbStatus.storageConfigured ? `Connected bucket: ${fbStatus.storageBucket} (stores submission decks, PDFs, banners, and backups).` : 'Stores app cloud artifacts and owner-scoped metadata.' },
    { id: 'razorpay', name: 'Razorpay Payments', category: 'Payments (INR)', configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET), envKey: 'RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET', description: 'Accepts UPI, RuPay, cards, and netbanking in INR with GST invoice workflows.' },
    { id: 'smtp', name: 'SMTP / Email Relay', category: 'Communications', configured: Boolean(process.env.SMTP_HOST), envKey: 'SMTP_HOST', description: 'Delivers announcement emails, verification notices, and ticket updates.' },
    { id: 'sandbox', name: 'Code Execution Sandbox', category: 'Assessments', configured: Boolean(process.env.CODE_EXECUTOR_URL), envKey: 'CODE_EXECUTOR_URL', description: 'Runs untrusted participant code outside the application server.' },
    { id: 'jitsi', name: 'Jitsi Meet Rooms', category: 'Conferencing', configured: true, envKey: 'Built-in URL generator', description: 'Provisions virtual demo and mentoring rooms out of the box.' },
  ];
  const logs = db.data.apiLogs.slice(0, 60);
  const errorLogs = logs.filter((l) => l.statusCode >= 400);
  res.json({
    apiKeys,
    webhooks: db.data.webhooks,
    integrations,
    logs,
    errorLogs,
    usageSummary: { totalRecorded: logs.length, errorCount: errorLogs.length, avgDurationMs: logs.length ? Math.round(logs.reduce((a, l) => a + l.durationMs, 0) / logs.length) : 0 },
  });
});

superAdminRouter.post('/superadmin/developer/api-keys', (req: AuthRequest, res) => {
  const parsed = z.object({ name: z.string().min(2).max(80), scopes: z.array(z.string()).min(1), organizationId: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid key configuration.' });
    return;
  }
  const rawSecret = `hs_live_${crypto.randomBytes(24).toString('hex')}`;
  const keyHash = crypto.createHash('sha256').update(rawSecret).digest('hex');
  const record = { id: `key_${crypto.randomUUID().slice(0, 6)}`, name: parsed.data.name, prefix: `${rawSecret.slice(0, 12)}...`, keyHash, scopes: parsed.data.scopes, organizationId: parsed.data.organizationId, createdBy: req.currentUser?.name || 'Super Admin', status: 'active' as const, requestCount: 0, createdAt: new Date().toISOString() };
  db.data.apiKeys.unshift(record);
  logAdminAction(req, req.auth!.orgId, 'developer.api_key_created', 'apiKey', record.id, `Generated API key "${record.name}".`);
  db.scheduleSave();
  const { keyHash: _kh, ...safe } = record;
  res.status(201).json({ apiKey: safe, oneTimeSecret: rawSecret });
});

superAdminRouter.post('/superadmin/developer/api-keys/:id/revoke', (req: AuthRequest, res) => {
  const key = db.data.apiKeys.find((k) => k.id === req.params.id);
  if (!key) {
    res.status(404).json({ error: 'API key not found.' });
    return;
  }
  key.status = 'revoked';
  key.revokedAt = new Date().toISOString();
  logAdminAction(req, req.auth!.orgId, 'developer.api_key_revoked', 'apiKey', key.id, `Revoked API key "${key.name}".`);
  db.scheduleSave();
  const { keyHash: _kh, ...safe } = key;
  res.json({ apiKey: safe });
});

superAdminRouter.post('/superadmin/developer/webhooks', (req: AuthRequest, res) => {
  const parsed = z.object({ name: z.string().min(2).max(80), url: z.string().url(), events: z.array(z.string()).min(1) }).safeParse(req.body);
  if (!parsed.success || !isSafeHttpUrl(parsed.data.url)) {
    res.status(400).json({ error: 'Valid https:// or http:// webhook URL and event types required.' });
    return;
  }
  const webhook = { id: `wh_${crypto.randomUUID().slice(0, 6)}`, name: parsed.data.name, url: parsed.data.url, events: parsed.data.events, active: true, signingHint: `whsec_••••${crypto.randomBytes(2).toString('hex')}`, lastDeliveryStatus: 'never' as const, createdAt: new Date().toISOString() };
  db.data.webhooks.unshift(webhook);
  logAdminAction(req, req.auth!.orgId, 'developer.webhook_created', 'webhook', webhook.id, `Registered webhook "${webhook.name}".`);
  db.scheduleSave();
  res.status(201).json({ webhook });
});

superAdminRouter.patch('/superadmin/developer/webhooks/:id', (req: AuthRequest, res) => {
  const wh = db.data.webhooks.find((w) => w.id === req.params.id);
  if (!wh) {
    res.status(404).json({ error: 'Webhook not found.' });
    return;
  }
  wh.active = !wh.active;
  logAdminAction(req, req.auth!.orgId, 'developer.webhook_toggled', 'webhook', wh.id, `${wh.active ? 'Enabled' : 'Paused'} webhook "${wh.name}".`);
  db.scheduleSave();
  res.json({ webhook: wh });
});

superAdminRouter.delete('/superadmin/developer/webhooks/:id', (req: AuthRequest, res) => {
  const before = db.data.webhooks.length;
  db.data.webhooks = db.data.webhooks.filter((w) => w.id !== req.params.id);
  if (db.data.webhooks.length === before) {
    res.status(404).json({ error: 'Webhook not found.' });
    return;
  }
  logAdminAction(req, req.auth!.orgId, 'developer.webhook_deleted', 'webhook', req.params.id, 'Deleted webhook endpoint.');
  db.scheduleSave();
  res.json({ ok: true });
});

// 11. SUPPORT CENTER
superAdminRouter.get('/superadmin/support', (_req, res) => {
  const tickets = db.data.supportTickets.map((t) => ({
    ...t,
    organizationName: t.organizationId ? db.data.organizations.find((o) => o.id === t.organizationId)?.name || t.organizationId : 'Platform',
  }));
  res.json({ tickets });
});

superAdminRouter.post('/superadmin/support', (req: AuthRequest, res) => {
  const schema = z.object({ requesterName: z.string().min(2).max(100), requesterEmail: z.string().email(), category: z.enum(['support', 'user_report', 'org_dispute', 'event_complaint', 'feedback']), priority: z.enum(['low', 'medium', 'high', 'urgent']), subject: z.string().min(3).max(160), description: z.string().min(5).max(2000), organizationId: z.string().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid ticket details.' });
    return;
  }
  const ticket = { id: `tkt_${crypto.randomUUID().slice(0, 6)}`, ticketNumber: `HS-SUP-${410 + db.data.supportTickets.length}`, ...parsed.data, status: 'open' as const, assignedTo: req.currentUser?.name || 'Claire Bennett', internalNotes: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  db.data.supportTickets.unshift(ticket);
  logAdminAction(req, ticket.organizationId || req.auth!.orgId, 'support.ticket_created', 'ticket', ticket.id, `Opened ${ticket.ticketNumber}: ${ticket.subject}`);
  db.scheduleSave();
  res.status(201).json({ ticket });
});

superAdminRouter.patch('/superadmin/support/:id', (req: AuthRequest, res) => {
  const schema = z.object({ status: z.enum(['open', 'in_progress', 'waiting', 'resolved', 'closed']).optional(), priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(), assignedTo: z.string().max(100).optional(), resolutionNote: z.string().max(500).optional(), internalNote: z.string().max(500).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ticket update.' });
    return;
  }
  const ticket = db.data.supportTickets.find((t) => t.id === req.params.id);
  if (!ticket) {
    res.status(404).json({ error: 'Ticket not found.' });
    return;
  }
  if (parsed.data.status) ticket.status = parsed.data.status;
  if (parsed.data.priority) ticket.priority = parsed.data.priority;
  if (parsed.data.assignedTo !== undefined) ticket.assignedTo = parsed.data.assignedTo;
  if (parsed.data.resolutionNote !== undefined) ticket.resolutionNote = parsed.data.resolutionNote;
  if (parsed.data.internalNote) {
    ticket.internalNotes.push({ id: `note_${crypto.randomUUID().slice(0, 6)}`, author: req.currentUser?.name || 'Super Admin', text: parsed.data.internalNote, createdAt: new Date().toISOString() });
  }
  ticket.updatedAt = new Date().toISOString();
  logAdminAction(req, ticket.organizationId || req.auth!.orgId, 'support.ticket_updated', 'ticket', ticket.id, `Updated ${ticket.ticketNumber} (${ticket.status}).`);
  db.scheduleSave();
  res.json({ ticket });
});

// 12. GLOBAL HACKATHON COMMAND CENTER
superAdminRouter.get('/superadmin/command-center', (_req, res) => {
  const ongoing = db.data.hackathons.filter((h) => ['live', 'judging', 'published'].includes(h.status)).map((h) => ({
    ...h,
    organizationName: db.data.organizations.find((o) => o.id === h.organizationId)?.name || h.organizationId,
    teamCount: db.data.teams.filter((t) => t.hackathonId === h.id).length,
    submissionCount: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
  }));
  const activeRounds = db.data.rounds.filter((r) => r.status === 'active').map((r) => ({
    id: r.id,
    title: r.name,
    status: r.status,
    startsAt: r.startTime,
    hackathonTitle: db.data.hackathons.find((h) => h.id === r.hackathonId)?.title || r.hackathonId,
    organizationName: db.data.organizations.find((o) => o.id === r.organizationId)?.name || r.organizationId,
  }));
  const meetings = db.data.meetings;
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
        conflicts.push({ id: `cf_${a.id}_${b.id}`, hostName: a.hostName, detail: `"${a.title}" overlaps with "${b.title}"` });
      }
    }
  }
  const assignedTotal = db.data.judgeAssignments.length;
  const evalSubmitted = db.data.evaluations.filter((e) => e.status === 'submitted').length;
  res.json({
    metrics: {
      ongoingHackathons: ongoing.length,
      activeRounds: activeRounds.length,
      pendingSubmissions: db.data.submissions.filter((s) => s.status !== 'evaluated').length,
      judgesAvailable: db.data.judges.filter((j) => j.availability === 'available').length,
      totalJudges: db.data.judges.length,
      liveMeetings: meetings.filter((m) => m.status === 'live').length,
      evaluationProgressPct: assignedTotal ? Math.min(100, Math.round((evalSubmitted / assignedTotal) * 100)) : 0,
      openIssues: db.data.technicalIssues.filter((i) => i.status !== 'resolved').length,
      scheduleConflicts: conflicts.length,
    },
    ongoingHackathons: ongoing,
    activeRounds,
    meetings,
    judges: db.data.judges.map((j) => ({ id: j.id, name: j.name, expertise: j.expertise.join(', '), availability: j.availability })),
    issues: db.data.technicalIssues.map((i) => ({ ...i, description: i.description || '' })),
    conflicts,
    alerts: [
      ...db.data.trustCases.filter((c) => c.status === 'open').map((c) => ({ id: c.id, severity: c.severity, text: `${c.caseNumber}: ${c.summary}` })),
      ...db.data.technicalIssues.filter((i) => i.status !== 'resolved').map((i) => ({ id: i.id, severity: i.severity, text: i.title })),
    ],
  });
});

superAdminRouter.patch('/superadmin/command-center/issues/:issueId', (req: AuthRequest, res) => {
  const parsed = z.object({ status: z.enum(['open', 'investigating', 'resolved']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid issue status.' });
    return;
  }
  const issue = db.data.technicalIssues.find((i) => i.id === req.params.issueId);
  if (!issue) {
    res.status(404).json({ error: 'Issue not found.' });
    return;
  }
  issue.status = parsed.data.status;
  logAdminAction(req, issue.organizationId, 'command_center.issue_updated', 'issue', issue.id, `Set issue "${issue.title}" to ${issue.status}.`);
  emitPlatformEvent('issue:updated', { id: issue.id, title: issue.title, status: issue.status });
  db.scheduleSave();
  res.json({ issue });
});

// 13. TRUST & INTEGRITY CENTER
superAdminRouter.get('/superadmin/trust', (_req, res) => {
  const similarityAlerts = db.data.submissions.filter((s) => s.integrityFlags.similarityScore >= 20).map((s) => ({
    submissionId: s.id,
    teamName: s.teamName,
    title: s.title,
    similarityScore: s.integrityFlags.similarityScore,
    matchedTeamName: s.integrityFlags.matchedTeamName,
    status: s.integrityFlags.status,
    checkedAt: s.integrityFlags.checkedAt,
  }));
  const verificationHistory = db.data.organizations.flatMap((o) => (o.verificationHistory || []).map((v) => ({ ...v, organizationId: o.id, organizationName: o.name })));
  const admins = db.data.users.filter((u) => db.data.memberships.some((m) => m.userId === u.id && ['super_admin', 'org_owner', 'org_admin'].includes(m.role)));
  res.json({
    cases: db.data.trustCases,
    similarityAlerts,
    verificationHistory: verificationHistory.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    trustIndicators: {
      verifiedOrgPct: db.data.organizations.length ? Math.round((db.data.organizations.filter((o) => o.verificationStatus === 'verified').length / db.data.organizations.length) * 100) : 0,
      mfaAdminPct: admins.length ? Math.round((admins.filter((a) => a.mfaEnabled).length / admins.length) * 100) : 0,
      humanReviewRequired: true,
    },
  });
});

superAdminRouter.post('/superadmin/trust/cases', (req: AuthRequest, res) => {
  const schema = z.object({ type: z.enum(['registration_anomaly', 'submission_similarity', 'evaluation_anomaly', 'org_verification', 'dispute', 'ai_flagged']), severity: z.enum(['low', 'medium', 'high']), entityType: z.string().min(2).max(40), entityId: z.string().min(1).max(80), entityLabel: z.string().min(2).max(120), summary: z.string().min(5).max(500), evidence: z.string().max(1000).optional(), source: z.enum(['system', 'ai_advisory', 'user_report', 'admin']).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid case details.' });
    return;
  }
  const now = new Date().toISOString();
  const item = {
    id: `tc_${crypto.randomUUID().slice(0, 6)}`,
    caseNumber: `HS-TRU-${210 + db.data.trustCases.length}`,
    ...parsed.data,
    evidence: parsed.data.evidence || 'Submitted for manual review.',
    source: parsed.data.source || 'admin',
    status: 'open' as const,
    assignedTo: req.currentUser?.name || 'Claire Bennett',
    history: [{ id: `tch_${crypto.randomUUID().slice(0, 6)}`, actor: req.currentUser?.name || 'Super Admin', action: 'case.opened', note: 'Opened for human review — no automated punishment applied.', createdAt: now }],
    createdAt: now,
    updatedAt: now,
  };
  db.data.trustCases.unshift(item);
  logAdminAction(req, req.auth!.orgId, 'trust.case_opened', 'trustCase', item.id, `Opened trust case ${item.caseNumber}.`);
  db.scheduleSave();
  res.status(201).json({ trustCase: item });
});

superAdminRouter.patch('/superadmin/trust/cases/:id', (req: AuthRequest, res) => {
  const parsed = z.object({ status: z.enum(['open', 'investigating', 'resolved', 'dismissed']), note: z.string().min(2).max(500) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'A review note and valid status are required.' });
    return;
  }
  const item = db.data.trustCases.find((c) => c.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Trust case not found.' });
    return;
  }
  item.status = parsed.data.status;
  item.resolutionNote = parsed.data.note;
  item.updatedAt = new Date().toISOString();
  item.history.unshift({ id: `tch_${crypto.randomUUID().slice(0, 6)}`, actor: req.currentUser?.name || 'Super Admin', action: `case.${parsed.data.status}`, note: parsed.data.note, createdAt: item.updatedAt });
  logAdminAction(req, item.organizationId || req.auth!.orgId, `trust.case_${item.status}`, 'trustCase', item.id, `Reviewed ${item.caseNumber}.`);
  db.scheduleSave();
  res.json({ trustCase: item });
});

// 14. PLATFORM SETTINGS
superAdminRouter.get('/superadmin/settings', (_req, res) => {
  res.json({
    settings: db.data.platformSettings,
    featuredHackathons: db.data.hackathons.map((h) => ({ id: h.id, title: h.title, status: h.status, featured: Boolean(h.featured) })),
    integrations: {
      gemini: isGeminiConfigured(),
      firebase: getFirebaseIntegrationStatus().configured,
      firebaseStorage: getFirebaseIntegrationStatus().storageConfigured,
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      smtp: Boolean(process.env.SMTP_HOST),
      codeSandbox: Boolean(process.env.CODE_EXECUTOR_URL),
    },
  });
});

superAdminRouter.patch('/superadmin/settings', (req: AuthRequest, res) => {
  const schema = z.object({
    platformName: z.string().min(2).max(60).optional(),
    tagline: z.string().max(160).optional(),
    logoUrl: z.string().max(300).optional(),
    supportEmail: z.string().email().optional(),
    homepageBannerTitle: z.string().max(120).optional(),
    homepageBannerText: z.string().max(300).optional(),
    homepageBannerEnabled: z.boolean().optional(),
    maintenanceMode: z.boolean().optional(),
    maintenanceMessage: z.string().max(300).optional(),
    enforce2FAForAdmins: z.boolean().optional(),
    sessionTimeoutHours: z.number().int().min(1).max(720).optional(),
    maxFailedLoginAlerts: z.number().int().min(1).max(50).optional(),
    allowPublicRegistration: z.boolean().optional(),
    allowNewOrganizations: z.boolean().optional(),
    emailSenderName: z.string().max(80).optional(),
    emailFromAddress: z.string().email().optional(),
    digestNotificationsEnabled: z.boolean().optional(),
    country: z.string().min(2).max(60).optional(),
    currency: z.literal('INR').optional(),
    timezone: z.string().min(2).max(60).optional(),
    gstRatePct: z.number().min(0).max(28).optional(),
    featureFlags: z.object({ aiIntelligenceCenter: z.boolean(), codingChallenges: z.boolean(), publicCertificates: z.boolean(), sponsorPortal: z.boolean(), webhookDelivery: z.boolean(), teamMatching: z.boolean() }).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings payload.' });
    return;
  }
  if (parsed.data.logoUrl && !isSafeHttpUrl(parsed.data.logoUrl)) {
    res.status(400).json({ error: 'Logo URL must start with http:// or https://.' });
    return;
  }
  db.data.platformSettings = { ...db.data.platformSettings, ...parsed.data, updatedAt: new Date().toISOString() };
  logAdminAction(req, req.auth!.orgId, 'settings.updated', 'settings', 'platform', `Updated platform settings${parsed.data.maintenanceMode !== undefined ? ` (maintenanceMode: ${parsed.data.maintenanceMode})` : ''}.`);
  db.scheduleSave();
  res.json({ settings: db.data.platformSettings });
});
