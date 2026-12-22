import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  hashPassword,
  rateLimit,
  recordAuditLog,
  requireAuth,
  requireRoles,
  signToken,
  toSafeUser,
  verifyPassword,
  type AuthRequest,
} from '../auth.ts';
import { isGeminiConfigured } from '../ai.ts';
import { getFirebaseIntegrationStatus } from '../firebaseStatus.ts';
import { db } from '../db.ts';
import type { Role } from '../types.ts';

export const coreRouter = Router();

const authLimiter = rateLimit(60_000, 30);

function getUserMemberships(userId: string) {
  return db.data.memberships
    .filter((m) => m.userId === userId && m.status === 'active')
    .map((m) => {
      const org = db.data.organizations.find((o) => o.id === m.organizationId);
      return org ? { ...m, organization: org } : null;
    })
    .filter(Boolean);
}

// Public demo account metadata (never exposes secrets/hashes)
const ROLE_ORDER: Role[] = [
  'super_admin',
  'org_owner',
  'org_admin',
  'organizer',
  'participant',
  'team_leader',
  'judge',
  'mentor',
  'sponsor',
];

coreRouter.get('/auth/demo-accounts', (_req, res) => {
  const accounts = db.data.users
    .filter((u) => u.isDemo)
    .map((u) => {
      const memberships = getUserMemberships(u.id);
      const primary = memberships[0];
      const hasMentor = db.data.mentors.some(
        (m) => m.userId === u.id && m.status !== 'inactive'
      );
      const hasTeamLeader = db.data.teams.some((t) => t.leaderId === u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        headline: u.headline,
        avatarInitials: u.avatarInitials,
        role: (primary?.role || 'participant') as Role,
        organizationId: primary?.organizationId || 'org_horizon',
        organizationName: primary?.organization?.name || 'Horizon Institute of Technology',
        hasMentor,
        hasTeamLeader,
      };
    })
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  res.json({ accounts });
});

coreRouter.post('/auth/demo-login', authLimiter, (req, res) => {
  const parsed = z.object({ userId: z.string().min(1), organizationId: z.string().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid demo login request.' });
    return;
  }
  const user = db.data.users.find((u) => u.id === parsed.data.userId && u.isDemo);
  if (!user) {
    res.status(404).json({ error: 'Demo account not found.' });
    return;
  }
  if (user.suspended) {
    res.status(403).json({ error: 'This account has been suspended by a platform administrator.' });
    return;
  }
  const memberships = getUserMemberships(user.id);
  const chosen =
    (parsed.data.organizationId
      ? memberships.find((m) => m?.organizationId === parsed.data.organizationId)
      : memberships[0]) || memberships[0];
  if (!chosen) {
    res.status(403).json({ error: 'No active organization membership found.' });
    return;
  }
  const now = new Date().toISOString();
  const sid = `sess_${crypto.randomUUID().slice(0, 8)}`;
  db.data.securitySessions.unshift({
    id: sid,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    organizationId: chosen.organizationId,
    role: chosen.role,
    ipAddress: req.ip || '127.0.0.1',
    userAgent: String(req.headers['user-agent'] || 'Browser').slice(0, 120),
    status: 'active',
    createdAt: now,
    lastSeenAt: now,
  });
  if (db.data.securitySessions.length > 100) db.data.securitySessions = db.data.securitySessions.slice(0, 100);
  db.data.loginEvents.unshift({
    id: `log_${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    email: user.email,
    status: 'success',
    ipAddress: req.ip || '127.0.0.1',
    userAgent: String(req.headers['user-agent'] || 'Browser').slice(0, 120),
    createdAt: now,
  });
  user.lastLoginAt = now;
  db.scheduleSave();

  const token = signToken({
    sub: user.id,
    email: user.email,
    orgId: chosen.organizationId,
    role: chosen.role,
    sid,
  });
  res.json({
    token,
    user: toSafeUser(user),
    activeOrganization: chosen.organization,
    activeRole: chosen.role,
    memberships,
  });
});

coreRouter.post('/auth/login', authLimiter, (req, res) => {
  const parsed = z
    .object({ email: z.string().email(), password: z.string().min(1) })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email and password.' });
    return;
  }
  const now = new Date().toISOString();
  const user = db.data.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash, user.salt)) {
    db.data.loginEvents.unshift({
      id: `log_${crypto.randomUUID().slice(0, 8)}`,
      userId: user?.id,
      email: parsed.data.email.toLowerCase(),
      status: 'failed',
      ipAddress: req.ip || '127.0.0.1',
      userAgent: String(req.headers['user-agent'] || 'Browser').slice(0, 120),
      reason: 'Invalid credentials',
      createdAt: now,
    });
    db.scheduleSave();
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (user.suspended) {
    res.status(403).json({ error: 'This account has been suspended by a platform administrator.' });
    return;
  }
  const memberships = getUserMemberships(user.id);
  const primary = memberships[0];
  if (!primary) {
    res.status(403).json({ error: 'Account has no active organization memberships.' });
    return;
  }
  const sid = `sess_${crypto.randomUUID().slice(0, 8)}`;
  db.data.securitySessions.unshift({
    id: sid,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    organizationId: primary.organizationId,
    role: primary.role,
    ipAddress: req.ip || '127.0.0.1',
    userAgent: String(req.headers['user-agent'] || 'Browser').slice(0, 120),
    status: 'active',
    createdAt: now,
    lastSeenAt: now,
  });
  db.data.loginEvents.unshift({
    id: `log_${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    email: user.email,
    status: 'success',
    ipAddress: req.ip || '127.0.0.1',
    userAgent: String(req.headers['user-agent'] || 'Browser').slice(0, 120),
    createdAt: now,
  });
  user.lastLoginAt = now;
  db.scheduleSave();

  const token = signToken({
    sub: user.id,
    email: user.email,
    orgId: primary.organizationId,
    role: primary.role,
    sid,
  });
  res.json({
    token,
    user: toSafeUser(user),
    activeOrganization: primary.organization,
    activeRole: primary.role,
    memberships,
  });
});

coreRouter.post('/auth/register', authLimiter, (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
    email: z.string().email(),
    password: z.string().min(8).max(128),
    accountType: z
      .enum(['participant', 'organizer', 'org_owner', 'org_admin', 'judge', 'sponsor'])
      .default('participant'),
    organizationName: z.string().min(2).max(100).optional(),
    organizationType: z.enum(['university', 'college', 'company', 'independent']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    return;
  }

  // Prevent self-registration privilege escalation into privileged roles inside existing organizations
  if (['org_admin', 'organizer', 'judge'].includes(parsed.data.accountType)) {
    res.status(403).json({
      error:
        'Organization Admin, Event Organizer, and Judge accounts are invite-only. Please ask your Organization Owner or Admin for an invitation.',
    });
    return;
  }
  if (parsed.data.accountType === 'org_owner' && !parsed.data.organizationName?.trim()) {
    res.status(400).json({
      error: 'An organization name is required to register as an Organization Owner.',
    });
    return;
  }

  const exists = db.data.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const { hash, salt } = hashPassword(parsed.data.password);
  const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
  const initials = parsed.data.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const roleHeadline: Record<string, string> = {
    org_owner: 'Organization Owner',
    org_admin: 'Organization Administrator',
    organizer: 'Event Organizer',
    participant: 'Builder & Participant',
    team_leader: 'Team Leader',
    judge: 'Hackathon Judge',
    mentor: 'Technical Mentor',
    sponsor: 'Event Sponsor & Partner',
  };

  const newUser = {
    id: userId,
    name: parsed.data.name.trim(),
    email: parsed.data.email.toLowerCase().trim(),
    passwordHash: hash,
    salt,
    avatarInitials: initials || 'HS',
    headline: roleHeadline[parsed.data.accountType] || 'ANEXA Member',
    skills: [],
    preferredTech: [],
    interests: [],
    desiredRoles: [],
    experience: 'New to ANEXA',
    availability: 'Flexible',
    openToTeamMatch: ['participant', 'team_leader'].includes(parsed.data.accountType),
    consentProfileShare: false,
    isDemo: false,
    createdAt: new Date().toISOString(),
  };
  db.data.users.push(newUser);

  let orgId = 'org_horizon';
  let role: Role = parsed.data.accountType;

  if (parsed.data.accountType === 'org_owner' && parsed.data.organizationName) {
    orgId = `org_${crypto.randomUUID().slice(0, 8)}`;
    const slug = parsed.data.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    db.data.organizations.push({
      id: orgId,
      name: parsed.data.organizationName.trim(),
      slug: `${slug || 'org'}-${orgId.slice(-4)}`,
      type: parsed.data.organizationType || 'independent',
      domain: parsed.data.email.split('@')[1] || 'example.org',
      primaryColor: '#2563EB',
      description: 'Independent ANEXA organization workspace.',
      website: '',
      plan: 'starter',
      createdAt: new Date().toISOString(),
    });
    role = 'org_owner';
  }

  db.data.memberships.push({
    id: `mem_${crypto.randomUUID().slice(0, 8)}`,
    userId,
    organizationId: orgId,
    role,
    status: 'active',
    createdAt: new Date().toISOString(),
  });

  db.data.passports.push({
    id: `psp_${crypto.randomUUID().slice(0, 8)}`,
    userId,
    verifiedEvents: 0,
    bio: '',
    badges: ['Verified Member'],
    publicSlug: `${parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${userId.slice(-4)}`,
    showEmailPublicly: false,
  });

  const now = new Date().toISOString();
  const sid = `sess_${crypto.randomUUID().slice(0, 8)}`;
  db.data.securitySessions.unshift({
    id: sid,
    userId,
    userName: newUser.name,
    userEmail: newUser.email,
    organizationId: orgId,
    role,
    ipAddress: req.ip || '127.0.0.1',
    userAgent: String(req.headers['user-agent'] || 'Browser').slice(0, 120),
    status: 'active',
    createdAt: now,
    lastSeenAt: now,
  });
  if (db.data.securitySessions.length > 100) db.data.securitySessions = db.data.securitySessions.slice(0, 100);
  db.data.loginEvents.unshift({
    id: `log_${crypto.randomUUID().slice(0, 8)}`,
    userId,
    email: newUser.email,
    status: 'success',
    ipAddress: req.ip || '127.0.0.1',
    userAgent: String(req.headers['user-agent'] || 'Browser').slice(0, 120),
    reason: 'Account registered',
    createdAt: now,
  });
  (newUser as { lastLoginAt?: string }).lastLoginAt = now;
  db.scheduleSave();

  const memberships = getUserMemberships(userId);
  const active = memberships.find((m) => m?.organizationId === orgId)!;
  const token = signToken({ sub: userId, email: newUser.email, orgId, role, sid });

  res.status(201).json({
    token,
    user: toSafeUser(newUser),
    activeOrganization: active.organization,
    activeRole: role,
    memberships,
  });
});

coreRouter.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const memberships = getUserMemberships(user.id);
  const active = memberships.find((m) => m?.organizationId === req.auth!.orgId);
  res.json({
    user: toSafeUser(user),
    activeOrganization: active?.organization || db.data.organizations.find((o) => o.id === req.auth!.orgId),
    activeRole: req.auth!.role,
    memberships,
  });
});

coreRouter.post('/auth/switch-org', requireAuth, (req: AuthRequest, res) => {
  const parsed = z.object({ organizationId: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'organizationId is required.' });
    return;
  }
  const membership = db.data.memberships.find(
    (m) => m.userId === req.auth!.sub && m.organizationId === parsed.data.organizationId && m.status === 'active'
  );
  if (!membership && req.auth!.role !== 'super_admin') {
    res.status(403).json({ error: 'You do not belong to this organization workspace.' });
    return;
  }
  const org = db.data.organizations.find((o) => o.id === parsed.data.organizationId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const nextRole: Role = membership ? membership.role : 'super_admin';
  const token = signToken({
    sub: req.auth!.sub,
    email: req.auth!.email,
    orgId: org.id,
    role: nextRole,
    sid: req.auth!.sid,
  });
  res.json({ token, activeOrganization: org, activeRole: nextRole });
});

coreRouter.patch('/auth/profile', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80).optional(),
    headline: z.string().max(160).optional(),
    skills: z.array(z.string().max(40)).max(20).optional(),
    preferredTech: z.array(z.string().max(40)).max(20).optional(),
    interests: z.array(z.string().max(40)).max(15).optional(),
    desiredRoles: z.array(z.string().max(40)).max(10).optional(),
    experience: z.string().max(80).optional(),
    availability: z.string().max(120).optional(),
    openToTeamMatch: z.boolean().optional(),
    consentProfileShare: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    return;
  }
  const user = req.currentUser!;
  Object.assign(user, parsed.data);
  db.scheduleSave();
  res.json({ user: toSafeUser(user) });
});

// Public catalog & contact routes
function computePublicRegistrationStatus(h: (typeof db.data.hackathons)[number]):
  | 'registration_open'
  | 'coming_soon'
  | 'registration_closed'
  | 'ongoing'
  | 'completed' {
  if (h.status === 'completed') return 'completed';
  if (h.status === 'live' || h.status === 'judging') return 'ongoing';
  if (h.paused) return 'registration_closed';
  const now = Date.now();
  const deadlineMs = h.registrationDeadline ? new Date(h.registrationDeadline).getTime() : NaN;
  if (Number.isFinite(deadlineMs) && now > deadlineMs) return 'registration_closed';
  if (h.status === 'published' && h.reviewStatus === 'pending_review') return 'coming_soon';
  return 'registration_open';
}

function isPubliclyDiscoverableHackathon(h: (typeof db.data.hackathons)[number]): boolean {
  if (h.status === 'draft') return false;
  if (h.archived) return false;
  const eventVis = h.eventSettings?.visibility;
  if (eventVis === 'private' || eventVis === 'unlisted') return false;
  const org = db.data.organizations.find((o) => o.id === h.organizationId);
  if (org && org.visibility === 'private') return false;
  return true;
}

function safePublicUrl(url?: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function toPublicHackathonSummary(h: (typeof db.data.hackathons)[number]) {
  const org = db.data.organizations.find((o) => o.id === h.organizationId);
  const regCount = db.data.registrations.filter((r) => r.hackathonId === h.id).length;
  const teamCount = db.data.teams.filter((t) => t.hackathonId === h.id).length;
  const registrationStatus = computePublicRegistrationStatus(h);
  const socialLinks = org?.socialLinks
    ? {
        linkedin: safePublicUrl(org.socialLinks.linkedin) || undefined,
        twitter: safePublicUrl(org.socialLinks.twitter) || undefined,
        github: safePublicUrl(org.socialLinks.github) || undefined,
      }
    : undefined;

  return {
    id: h.id,
    organizationId: h.organizationId,
    organizationName: org?.name || 'Organization',
    organizationType: org?.type || 'independent',
    organizationWebsite: safePublicUrl(org?.website),
    organizationContactEmail: org?.contactEmail || '',
    organizationSocialLinks: socialLinks,
    title: h.title,
    slug: h.slug,
    tagline: h.tagline,
    description: h.description,
    mode: h.mode,
    status: h.status,
    registrationStatus,
    bannerUrl: h.bannerUrl,
    logoUrl: h.logoUrl || '',
    themeColor: h.themeColor,
    domain: h.domain || h.tracks[0] || 'Technology',
    category: h.category || 'Hackathon',
    eventTheme: h.eventTheme || '',
    location: h.location || (h.mode === 'online' ? 'Online' : ''),
    tracks: h.tracks,
    startDate: h.startDate,
    endDate: h.endDate,
    registrationDeadline: h.registrationDeadline,
    eligibility: h.eligibility,
    rules: h.rules,
    prizePool: h.prizePool,
    maxParticipants: h.maxParticipants,
    minTeamSize: h.minTeamSize,
    maxTeamSize: h.maxTeamSize,
    meetingProvider: h.meetingProvider,
    featured: Boolean(h.featured),
    registrationCount: regCount,
    teamCount,
    problemStatements: h.problemStatements,
    judgingCriteria: h.judgingCriteria,
  };
}

function matchesPrizeFilter(prizePool: string, filter: string): boolean {
  if (!filter || filter === 'all') return true;
  const lower = prizePool.toLowerCase();
  if (filter === 'cash') return /₹|\$|cash|prize/.test(lower);
  if (filter === 'grants') return /grant|credit|cloud/.test(lower);
  if (filter === 'career') return /interview|intern|job|fellowship/.test(lower);
  return true;
}

function extractNumericPrize(prizePool: string): number {
  const digits = prizePool.replace(/[,₹$\s]/g, '').match(/\d+/);
  return digits ? Number(digits[0]) : 0;
}

coreRouter.get('/public/hackathons', (req, res) => {
  const search = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';
  const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const domain = typeof req.query.domain === 'string' ? req.query.domain.toLowerCase().trim() : '';
  const tech = typeof req.query.tech === 'string' ? req.query.tech.toLowerCase().trim() : '';
  const location = typeof req.query.location === 'string' ? req.query.location.toLowerCase().trim() : '';
  const prize = typeof req.query.prize === 'string' ? req.query.prize.toLowerCase().trim() : '';
  const deadline = typeof req.query.deadline === 'string' ? req.query.deadline.toLowerCase().trim() : '';
  const featuredOnly = req.query.featured === 'true';
  const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'relevant';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(24, Math.max(1, Number.parseInt(String(req.query.limit || '9'), 10) || 9));

  const allPublic = db.data.hackathons
    .filter(isPubliclyDiscoverableHackathon)
    .map(toPublicHackathonSummary);

  const domains = Array.from(new Set(allPublic.map((h) => h.domain).filter(Boolean))).sort();
  const tracks = Array.from(new Set(allPublic.flatMap((h) => h.tracks).filter(Boolean))).sort();
  const locations = Array.from(new Set(allPublic.map((h) => h.location).filter(Boolean))).sort();

  const now = Date.now();
  const filtered = allPublic
    .filter((h) => {
      if (featuredOnly && !h.featured) return false;
      if (mode && mode !== 'all' && h.mode !== mode) return false;
      if (status && status !== 'all') {
        const matchesPublicStatus = h.registrationStatus === status;
        const matchesRawStatus = h.status === status;
        if (!matchesPublicStatus && !matchesRawStatus) return false;
      }
      if (domain && domain !== 'all') {
        if (!`${h.domain} ${h.category}`.toLowerCase().includes(domain)) return false;
      }
      if (tech && tech !== 'all') {
        if (!h.tracks.some((t) => t.toLowerCase().includes(tech))) return false;
      }
      if (location && location !== 'all') {
        if (!h.location.toLowerCase().includes(location)) return false;
      }
      if (!matchesPrizeFilter(h.prizePool, prize)) return false;
      if (deadline && deadline !== 'all') {
        const dMs = new Date(h.registrationDeadline).getTime();
        if (!Number.isFinite(dMs)) return false;
        if (deadline === '7d' && !(dMs >= now && dMs - now <= 7 * 86_400_000)) return false;
        if (deadline === '30d' && !(dMs >= now && dMs - now <= 30 * 86_400_000)) return false;
        if (deadline === 'open' && dMs < now) return false;
      }
      if (search) {
        const hay = `${h.title} ${h.organizationName} ${h.tagline} ${h.description} ${h.domain} ${h.category} ${h.location} ${h.tracks.join(' ')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === 'deadline') {
      const aOpen = a.registrationStatus === 'registration_open' ? 0 : 1;
      const bOpen = b.registrationStatus === 'registration_open' ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;
      return new Date(a.registrationDeadline).getTime() - new Date(b.registrationDeadline).getTime();
    }
    if (sort === 'upcoming') {
      return new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
    }
    if (sort === 'recent') {
      return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
    }
    // relevant: featured -> registration_open -> ongoing -> others -> prize descending
    const rank = (s: string) =>
      s === 'registration_open' ? 0 : s === 'ongoing' ? 1 : s === 'coming_soon' ? 2 : s === 'registration_closed' ? 3 : 4;
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    const rDiff = rank(a.registrationStatus) - rank(b.registrationStatus);
    if (rDiff !== 0) return rDiff;
    return extractNumericPrize(b.prizePool) - extractNumericPrize(a.prizePool);
  });

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;
  const items = sorted.slice(offset, offset + limit);

  const publicOrgs = db.data.organizations
    .filter((o) => o.visibility !== 'private' && o.publicProfileEnabled !== false)
    .map((o) => ({
      name: o.name,
      website: safePublicUrl(o.website),
      contactEmail: o.contactEmail || '',
      socialLinks: o.socialLinks
        ? {
            linkedin: safePublicUrl(o.socialLinks.linkedin) || undefined,
            twitter: safePublicUrl(orgSafe(o.socialLinks.twitter)) || undefined,
            github: safePublicUrl(o.socialLinks.github) || undefined,
          }
        : undefined,
    }));

  res.json({
    hackathons: items,
    total,
    page: safePage,
    limit,
    totalPages,
    facets: { domains, tracks, locations },
    organizations: publicOrgs,
  });
});

function orgSafe(v?: string): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

coreRouter.get('/public/hackathons/:id', (req, res) => {
  const h = db.data.hackathons.find(
    (item) => item.id === req.params.id && isPubliclyDiscoverableHackathon(item)
  );
  if (!h) {
    res.status(404).json({ error: 'Hackathon not found or not available for public viewing.' });
    return;
  }
  const rounds = db.data.rounds
    .filter((r) => r.hackathonId === h.id)
    .sort((a, b) => a.order - b.order)
    .map((r) => ({
      id: r.id,
      hackathonId: r.hackathonId,
      name: r.name,
      order: r.order,
      type: r.type,
      description: r.description,
      startTime: r.startTime,
      endTime: r.endTime,
      status: r.status,
    }));
  res.json({ hackathon: toPublicHackathonSummary(h), rounds });
});

coreRouter.get('/public/verify/:code', rateLimit(60_000, 30), (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!code || code.length > 64) {
    res.status(404).json({ error: 'Certificate not found. Please check the certificate ID and try again.' });
    return;
  }
  const cert = db.data.certificates.find(
    (c) => c.certificateCode.toUpperCase() === code.toUpperCase() && c.publicVisible
  );
  if (!cert) {
    res.status(404).json({ error: 'Certificate not found. Please check the certificate ID and try again.' });
    return;
  }

  if (cert.status === 'revoked') {
    res.json({
      verified: false,
      revoked: true,
      status: 'revoked',
      message: 'This certificate has been revoked by the issuing organization and is no longer valid.',
      certificate: {
        certificateCode: cert.certificateCode,
        organizationName: cert.organizationName,
        hackathonTitle: cert.hackathonTitle,
        issuedAt: cert.issuedAt,
        revokedAt: cert.revokedAt,
        status: 'revoked',
      },
    });
    return;
  }

  // Never expose private email or internal user IDs on public verification route
  const inferredType =
    cert.certificateType ||
    (cert.awardTitle.toLowerCase().includes('finalist')
      ? 'Finalist Achievement'
      : cert.awardTitle.toLowerCase().includes('winner')
      ? 'Winner Award'
      : cert.awardTitle.toLowerCase().includes('mentor')
      ? 'Mentorship Recognition'
      : 'Participation Certificate');

  res.json({
    verified: true,
    revoked: false,
    status: 'verified',
    certificate: {
      certificateCode: cert.certificateCode,
      status: 'verified',
      certificateType: inferredType,
      organizationName: cert.organizationName,
      hackathonTitle: cert.hackathonTitle,
      recipientName: cert.recipientName,
      teamName: cert.teamName,
      awardTitle: cert.awardTitle,
      issuedAt: cert.issuedAt,
    },
  });
});

coreRouter.post('/public/contact', rateLimit(60_000, 10), (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
    email: z.string().email(),
    organization: z.string().max(120).optional().default(''),
    topic: z.string().min(2).max(80),
    message: z.string().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required fields.' });
    return;
  }
  const inquiry = {
    id: `inq_${crypto.randomUUID().slice(0, 8)}`,
    ...parsed.data,
    createdAt: new Date().toISOString(),
  };
  db.data.contactInquiries.unshift(inquiry);
  db.scheduleSave();
  res.status(201).json({ id: inquiry.id, status: 'received' });
});

// Organizations & settings
coreRouter.get('/organizations/current', requireAuth, (req: AuthRequest, res) => {
  const org = db.data.organizations.find((o) => o.id === req.auth!.orgId);
  if (!org) {
    res.status(404).json({ error: 'Organization not found.' });
    return;
  }
  const fbStatus = getFirebaseIntegrationStatus();
  const integrations = [
    { id: 'gemini', name: 'Gemini AI Services', configured: isGeminiConfigured(), mode: isGeminiConfigured() ? 'Connected (Server-side)' : 'API Key Not Configured' },
    { id: 'firebase', name: 'Firebase Firestore & Storage', configured: fbStatus.configured, mode: fbStatus.configured ? `Connected (${fbStatus.storageBucket || 'Firestore'})` : 'Not Configured' },
    { id: 'calendar', name: 'Google Calendar API', configured: Boolean(process.env.GOOGLE_CALENDAR_API_KEY), mode: process.env.GOOGLE_CALENDAR_API_KEY ? 'Configured' : 'Manual Link Scheduling' },
    { id: 'sandbox', name: 'Isolated Code Executor', configured: Boolean(process.env.CODE_EXECUTOR_URL), mode: process.env.CODE_EXECUTOR_URL ? 'Connected' : 'Setup Required (CODE_EXECUTOR_URL)' },
    { id: 'smtp', name: 'Transactional Email (SMTP)', configured: Boolean(process.env.SMTP_HOST), mode: process.env.SMTP_HOST ? 'Configured' : 'In-App Notifications Only' },
  ];
  res.json({ organization: org, integrations });
});

coreRouter.patch(
  '/organizations/current',
  requireAuth,
  requireRoles(['org_owner', 'org_admin']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      description: z.string().max(600).optional(),
      website: z.string().max(200).optional(),
      primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid organization settings.' });
      return;
    }
    const org = db.data.organizations.find((o) => o.id === req.auth!.orgId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }
    Object.assign(org, parsed.data);
    recordAuditLog({
      organizationId: org.id,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: 'organization.updated',
      entityType: 'organization',
      entityId: org.id,
      details: `Updated organization branding and metadata for ${org.name}.`,
    });
    db.scheduleSave();
    res.json({ organization: org });
  }
);

coreRouter.get(
  '/memberships',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const members = db.data.memberships
      .filter((m) => m.organizationId === req.auth!.orgId)
      .map((m) => {
        const user = db.data.users.find((u) => u.id === m.userId);
        return user ? { ...m, user: toSafeUser(user) } : null;
      })
      .filter(Boolean);
    res.json({ memberships: members });
  }
);

// Notifications
coreRouter.get('/notifications', requireAuth, (req: AuthRequest, res) => {
  const list = db.data.notifications
    .filter((n) => n.organizationId === req.auth!.orgId && n.userId === req.auth!.sub)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ notifications: list });
});

coreRouter.patch('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
  const item = db.data.notifications.find(
    (n) => n.id === req.params.id && n.organizationId === req.auth!.orgId && n.userId === req.auth!.sub
  );
  if (!item) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  item.read = true;
  db.scheduleSave();
  res.json({ notification: item });
});

coreRouter.post('/notifications/mark-all-read', requireAuth, (req: AuthRequest, res) => {
  db.data.notifications.forEach((n) => {
    if (n.organizationId === req.auth!.orgId && n.userId === req.auth!.sub) {
      n.read = true;
    }
  });
  db.scheduleSave();
  res.json({ ok: true });
});

// Analytics & audit logs (tenant scoped)
coreRouter.get('/analytics/overview', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const hackathons = db.data.hackathons.filter((h) => h.organizationId === orgId);
  const registrations = db.data.registrations.filter((r) => r.organizationId === orgId);
  const teams = db.data.teams.filter((t) => t.organizationId === orgId);
  const submissions = db.data.submissions.filter((s) => s.organizationId === orgId);
  const evaluations = db.data.evaluations.filter((e) => e.organizationId === orgId);
  const assignments = db.data.judgeAssignments.filter((a) => a.organizationId === orgId);
  const rounds = db.data.rounds.filter((r) => r.organizationId === orgId);
  const audits = db.data.auditLogs.filter((a) => a.organizationId === orgId).slice(0, 12);

  const trackMap = new Map<string, number>();
  teams.forEach((t) => trackMap.set(t.track, (trackMap.get(t.track) || 0) + 1));

  const regByStatus = {
    approved: registrations.filter((r) => r.status === 'approved').length,
    pending: registrations.filter((r) => r.status === 'pending').length,
    rejected: registrations.filter((r) => r.status === 'rejected').length,
  };

  const scoreDistribution = teams.map((t) => {
    const teamEvals = evaluations.filter((e) => e.teamId === t.id && e.status === 'submitted');
    const avg =
      teamEvals.length > 0
        ? Number((teamEvals.reduce((sum, e) => sum + e.weightedTotal, 0) / teamEvals.length).toFixed(1))
        : 0;
    return { teamName: t.name, track: t.track, avgScore: avg, evaluations: teamEvals.length };
  });

  // Real trend derived from registration timestamps
  const dateCounts = new Map<string, number>();
  registrations.forEach((r) => {
    const day = r.registeredAt.slice(0, 10);
    dateCounts.set(day, (dateCounts.get(day) || 0) + 1);
  });
  const sortedDates = Array.from(dateCounts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  let cumulative = 0;
  const registrationTrend = sortedDates.map(([date, count]) => {
    cumulative += count;
    return { date: date.slice(5), registrations: count, cumulative };
  });

  res.json({
    metrics: {
      activeHackathons: hackathons.filter((h) => h.status === 'live' || h.status === 'published' || h.status === 'judging').length,
      totalHackathons: hackathons.length,
      totalRegistrations: registrations.length,
      qualifiedTeams: teams.filter((t) => t.status === 'qualified' || t.status === 'finalist').length,
      totalTeams: teams.length,
      totalSubmissions: submissions.length,
      pendingEvaluations: Math.max(0, assignments.length - evaluations.filter((e) => e.status === 'submitted').length),
      completedEvaluations: evaluations.filter((e) => e.status === 'submitted').length,
      integrityFlagsOpen: submissions.filter((s) => s.integrityFlags.status === 'needs_review').length,
    },
    registrationTrend,
    regByStatus,
    trackBreakdown: Array.from(trackMap.entries()).map(([track, teamsCount]) => ({ track, teams: teamsCount })),
    submissionProgress: [
      { stage: 'Teams Formed', count: teams.length },
      { stage: 'Submitted', count: submissions.length },
      { stage: 'Under Review', count: submissions.filter((s) => s.status === 'under_review' || s.status === 'evaluated').length },
      { stage: 'Evaluated', count: new Set(evaluations.filter((e) => e.status === 'submitted').map((e) => e.teamId)).size },
    ],
    scoreDistribution,
    upcomingRounds: rounds
      .filter((r) => r.status !== 'completed')
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .slice(0, 5),
    recentActivity: audits,
  });
});

coreRouter.get(
  '/audit-logs',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const logs = db.data.auditLogs
      .filter((a) => a.organizationId === req.auth!.orgId)
      .slice(0, 100);
    res.json({ logs });
  }
);

// Super Admin platform-wide overview
coreRouter.get(
  '/admin/overview',
  requireAuth,
  requireRoles(['super_admin']),
  (_req: AuthRequest, res) => {
    const organizations = db.data.organizations.map((o) => ({
      ...o,
      memberCount: db.data.memberships.filter((m) => m.organizationId === o.id && m.status === 'active').length,
      hackathonCount: db.data.hackathons.filter((h) => h.organizationId === o.id).length,
      submissionCount: db.data.submissions.filter((s) => s.organizationId === o.id).length,
    }));
    const roleCounts = ROLE_ORDER.map((r) => ({
      role: r,
      count: db.data.memberships.filter((m) => m.role === r && m.status === 'active').length,
    }));
    res.json({
      totals: {
        organizations: db.data.organizations.length,
        users: db.data.users.length,
        hackathons: db.data.hackathons.length,
        teams: db.data.teams.length,
        submissions: db.data.submissions.length,
        evaluations: db.data.evaluations.length,
      },
      organizations,
      roleCounts,
      auditLogs: db.data.auditLogs.slice(0, 25),
    });
  }
);

// Sponsor portal overview (strictly opt-in talent profiles + event showcase)
coreRouter.get(
  '/sponsor/overview',
  requireAuth,
  requireRoles(['sponsor', 'super_admin', 'org_owner', 'org_admin']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const hackathons = db.data.hackathons
      .filter((h) => h.organizationId === orgId && h.status !== 'draft')
      .map((h) => ({
        ...h,
        registrationCount: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
        teamCount: db.data.teams.filter((t) => t.hackathonId === h.id).length,
        submissionCount: db.data.submissions.filter((s) => s.hackathonId === h.id).length,
      }));
    const teams = db.data.teams.filter((t) => t.organizationId === orgId);
    const submissions = db.data.submissions.filter((s) => s.organizationId === orgId);
    const evaluations = db.data.evaluations.filter((e) => e.organizationId === orgId && e.status === 'submitted');
    const meetings = db.data.meetings.filter((m) => m.organizationId === orgId);

    const finalistShowcase = teams
      .map((t) => {
        const sub = submissions.find((s) => s.teamId === t.id);
        const evals = evaluations.filter((e) => e.teamId === t.id);
        const avg =
          evals.length > 0
            ? Number((evals.reduce((sum, e) => sum + e.weightedTotal, 0) / evals.length).toFixed(1))
            : null;
        return {
          teamId: t.id,
          teamName: t.name,
          track: t.track,
          status: t.status,
          projectTitle: sub?.title || 'Prototype in progress',
          summary: sub?.summary || '',
          techStack: sub?.techStack || [],
          githubUrl: sub?.githubUrl || '',
          demoUrl: sub?.demoUrl || '',
          avgScore: avg,
        };
      })
      .sort((a, b) => (b.avgScore || 0) - (a.avgScore || 0));

    const orgMemberIds = new Set(
      db.data.memberships
        .filter((m) => m.organizationId === orgId && m.status === 'active')
        .map((m) => m.userId)
    );
    // Respect participant privacy: only share profiles with explicit consentProfileShare === true
    const consentingTalent = db.data.users
      .filter((u) => orgMemberIds.has(u.id) && u.consentProfileShare && (u.openToTeamMatch || u.skills.length > 0))
      .map((u) => ({
        id: u.id,
        name: u.name,
        headline: u.headline,
        avatarInitials: u.avatarInitials,
        skills: u.skills,
        desiredRoles: u.desiredRoles,
        experience: u.experience,
        availability: u.availability,
      }));

    res.json({
      metrics: {
        sponsoredEvents: hackathons.length,
        totalParticipants: db.data.registrations.filter((r) => r.organizationId === orgId).length,
        finalistTeams: teams.filter((t) => t.status === 'finalist' || t.status === 'qualified').length,
        consentingProfiles: consentingTalent.length,
      },
      hackathons,
      finalistShowcase,
      meetings,
      talentDirectory: consentingTalent,
    });
  }
);

// --- GLOBAL USER PREFERENCES (synced across devices) ---
const preferencesSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  accentColor: z.enum(['cobalt', 'teal', 'indigo', 'amber']).optional(),
  fontSize: z.enum(['small', 'default', 'large']).optional(),
  language: z.enum(['en', 'hi', 'mr']).optional(),
  reducedMotion: z.boolean().optional(),
  notificationPrefs: z
    .object({
      announcements: z.boolean().optional(),
      deadlines: z.boolean().optional(),
      team: z.boolean().optional(),
      submissions: z.boolean().optional(),
      approvals: z.boolean().optional(),
      certificates: z.boolean().optional(),
      sponsorship: z.boolean().optional(),
      finance: z.boolean().optional(),
      rounds: z.boolean().optional(),
      mentor: z.boolean().optional(),
      tasks: z.boolean().optional(),
      support: z.boolean().optional(),
      email: z.boolean().optional(),
      inApp: z.boolean().optional(),
    })
    .optional(),
});

coreRouter.get('/account/preferences', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  res.json({
    preferences: {
      theme: user.preferences?.theme || 'system',
      accentColor: user.preferences?.accentColor || 'cobalt',
      fontSize: user.preferences?.fontSize || 'default',
      language: user.preferences?.language || 'en',
      reducedMotion: Boolean(user.preferences?.reducedMotion),
    },
    notificationPrefs: {
      announcements: user.notificationPrefs?.announcements ?? true,
      deadlines: user.notificationPrefs?.deadlines ?? true,
      team: user.notificationPrefs?.team ?? true,
      submissions: user.notificationPrefs?.submissions ?? true,
      approvals: user.notificationPrefs?.approvals ?? true,
      certificates: user.notificationPrefs?.certificates ?? true,
      sponsorship: user.notificationPrefs?.sponsorship ?? true,
      finance: user.notificationPrefs?.finance ?? true,
      rounds: user.notificationPrefs?.rounds ?? true,
      mentor: user.notificationPrefs?.mentor ?? true,
      tasks: user.notificationPrefs?.tasks ?? true,
      support: user.notificationPrefs?.support ?? true,
      email: user.notificationPrefs?.email ?? true,
      inApp: user.notificationPrefs?.inApp ?? true,
    },
  });
});

coreRouter.patch('/account/preferences', requireAuth, (req: AuthRequest, res) => {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid preferences payload.' });
    return;
  }
  const user = req.currentUser!;
  const { notificationPrefs, ...visualPrefs } = parsed.data;
  if (Object.keys(visualPrefs).length > 0) {
    user.preferences = {
      ...(user.preferences || {}),
      ...visualPrefs,
    };
  }
  if (notificationPrefs) {
    user.notificationPrefs = {
      ...(user.notificationPrefs || {}),
      ...notificationPrefs,
    };
  }
  db.scheduleSave();
  res.json({
    preferences: {
      theme: user.preferences?.theme || 'system',
      accentColor: user.preferences?.accentColor || 'cobalt',
      fontSize: user.preferences?.fontSize || 'default',
      language: user.preferences?.language || 'en',
      reducedMotion: Boolean(user.preferences?.reducedMotion),
    },
    notificationPrefs: user.notificationPrefs || {},
    user: toSafeUser(user),
  });
});

// --- GLOBAL ACCOUNT SECURITY (sessions, login activity, password, 2FA, recovery) ---
coreRouter.get('/account/security', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const currentSid = req.auth!.sid;

  const sessions = db.data.securitySessions
    .filter((s) => s.userId === user.id)
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .slice(0, 20)
    .map((s) => ({
      id: s.id,
      role: s.role,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      status: s.status,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      isCurrent: Boolean(currentSid && s.id === currentSid),
    }));

  const loginHistory = db.data.loginEvents
    .filter((e) => e.userId === user.id || e.email.toLowerCase() === user.email.toLowerCase())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20)
    .map((e) => ({
      id: e.id,
      status: e.status,
      ipAddress: e.ipAddress,
      userAgent: e.userAgent,
      reason: e.reason,
      createdAt: e.createdAt,
    }));

  res.json({
    email: user.email,
    emailVerified: Boolean(user.verified),
    isDemo: Boolean(user.isDemo),
    mfaEnabled: Boolean(user.mfaEnabled),
    lastLoginAt: user.lastLoginAt || null,
    passwordChangedAt: user.passwordChangedAt || null,
    recoveryRequestedAt: user.recoveryRequestedAt || null,
    emailDeliveryConfigured: Boolean(process.env.SMTP_HOST),
    sessions,
    loginHistory,
  });
});

coreRouter.post('/account/security/password', requireAuth, authLimiter, (req: AuthRequest, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
    revokeOtherSessions: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password request.' });
    return;
  }
  const user = req.currentUser!;
  if (user.isDemo) {
    res.status(403).json({
      error: 'Demo workspace accounts use managed credentials. Register a personal account to change passwords.',
    });
    return;
  }
  if (!verifyPassword(parsed.data.currentPassword, user.passwordHash, user.salt)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: 'Choose a new password different from your current password.' });
    return;
  }
  const { hash, salt } = hashPassword(parsed.data.newPassword);
  user.passwordHash = hash;
  user.salt = salt;
  user.passwordChangedAt = new Date().toISOString();

  let revokedCount = 0;
  if (parsed.data.revokeOtherSessions) {
    for (const s of db.data.securitySessions) {
      if (s.userId === user.id && s.status === 'active' && s.id !== req.auth!.sid) {
        s.status = 'revoked';
        revokedCount += 1;
      }
    }
  }
  recordAuditLog({
    organizationId: req.auth!.orgId,
    actorId: user.id,
    actorName: user.name,
    action: 'account.password_changed',
    entityType: 'user',
    entityId: user.id,
    details: `Changed account password and revoked ${revokedCount} other active session(s).`,
  });
  db.scheduleSave();
  res.json({ ok: true, passwordChangedAt: user.passwordChangedAt, revokedOtherSessions: revokedCount });
});

coreRouter.post('/account/security/mfa', requireAuth, (req: AuthRequest, res) => {
  const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid 2FA preference.' });
    return;
  }
  const user = req.currentUser!;
  user.mfaEnabled = parsed.data.enabled;
  recordAuditLog({
    organizationId: req.auth!.orgId,
    actorId: user.id,
    actorName: user.name,
    action: parsed.data.enabled ? 'account.mfa_enabled' : 'account.mfa_disabled',
    entityType: 'user',
    entityId: user.id,
    details: `${parsed.data.enabled ? 'Enabled' : 'Disabled'} two-factor protection preference.`,
  });
  db.scheduleSave();
  res.json({
    ok: true,
    mfaEnabled: Boolean(user.mfaEnabled),
    note: 'Preference saved on your account. Authenticator app OTP verification requires server TOTP enrollment before live enforcement.',
  });
});

coreRouter.delete('/account/security/sessions/:sessionId', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const session = db.data.securitySessions.find(
    (s) => s.id === req.params.sessionId && s.userId === user.id
  );
  if (!session) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  session.status = 'revoked';
  recordAuditLog({
    organizationId: req.auth!.orgId,
    actorId: user.id,
    actorName: user.name,
    action: 'account.session_revoked',
    entityType: 'securitySession',
    entityId: session.id,
    details: `Revoked active session (${session.ipAddress}).`,
  });
  db.scheduleSave();
  res.json({ ok: true, sessionId: session.id, isCurrent: session.id === req.auth!.sid });
});

coreRouter.post('/account/security/sessions/revoke-all', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const includeCurrent = Boolean(req.body?.includeCurrent);
  let revokedCount = 0;
  for (const s of db.data.securitySessions) {
    if (s.userId === user.id && s.status === 'active') {
      if (!includeCurrent && s.id === req.auth!.sid) continue;
      s.status = 'revoked';
      revokedCount += 1;
    }
  }
  recordAuditLog({
    organizationId: req.auth!.orgId,
    actorId: user.id,
    actorName: user.name,
    action: 'account.sessions_revoked_all',
    entityType: 'user',
    entityId: user.id,
    details: `Revoked ${revokedCount} session(s) (includeCurrent=${includeCurrent}).`,
  });
  db.scheduleSave();
  res.json({ ok: true, revokedCount, includeCurrent });
});

// Public non-enumerating account recovery request
coreRouter.post('/account/recovery/request', authLimiter, (req, res) => {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const user = db.data.users.find((u) => u.email.toLowerCase() === email);
  if (user && !user.isDemo) {
    user.recoveryRequestedAt = new Date().toISOString();
    db.scheduleSave();
  }
  const smtpReady = Boolean(process.env.SMTP_HOST);
  res.json({
    ok: true,
    emailDeliveryConfigured: smtpReady,
    message: smtpReady
      ? 'If an account matches that email address, recovery instructions have been queued for delivery.'
      : 'If an account matches that email address, your recovery request has been logged. Automated email delivery is not configured on this server (SMTP_HOST unset), so please contact your organization administrator for a reset.',
  });
});

// --- AUTHORIZED GLOBAL SEARCH (strictly RBAC & tenant isolated) ---
coreRouter.get('/search', requireAuth, rateLimit(60_000, 60), (req: AuthRequest, res) => {
  const raw = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const q = raw.toLowerCase();
  if (!q) {
    res.json({
      query: '',
      groups: { hackathons: [], teams: [], submissions: [], certificates: [], organizations: [] },
    });
    return;
  }

  const { sub: userId, orgId, role } = req.auth!;
  const isStaff = ['super_admin', 'org_owner', 'org_admin', 'organizer'].includes(role);
  const isSuper = role === 'super_admin';

  const hackathons = db.data.hackathons
    .filter((h) => {
      if (isSuper) return true;
      if (role === 'sponsor') return h.status !== 'draft' && !h.archived && h.sponsorshipDiscoveryEnabled !== false;
      if (isStaff) return h.organizationId === orgId;
      return (h.organizationId === orgId && h.status !== 'draft' && !h.archived) || (h.status !== 'draft' && !h.archived && h.eventSettings?.visibility !== 'private');
    })
    .filter((h) => `${h.title} ${h.tagline} ${h.tracks.join(' ')} ${h.domain || ''}`.toLowerCase().includes(q))
    .slice(0, 6)
    .map((h) => ({
      id: h.id,
      type: 'hackathon' as const,
      title: h.title,
      subtitle: `${db.data.organizations.find((o) => o.id === h.organizationId)?.name || 'Organization'} · ${h.mode.replace('_', ' ')}`,
      status: h.status,
      hackathonId: h.id,
      targetTab: role === 'sponsor' ? 'explore' : role === 'judge' ? 'hackathons' : 'hackathons',
    }));

  const teamTab =
    role === 'judge'
      ? 'projects'
      : role === 'organizer'
      ? 'teams'
      : isStaff
      ? 'members'
      : 'workspace';
  const subTab =
    role === 'judge'
      ? 'projects'
      : role === 'organizer'
      ? 'submissions'
      : isStaff
      ? 'hackathons'
      : 'workspace';
  const certTab = role === 'organizer' ? 'certificates' : isStaff ? 'analytics' : 'achievements';
  const orgTab = isSuper ? 'organizations' : 'profile';

  const teams = role === 'sponsor'
    ? []
    : db.data.teams
        .filter((t) => {
          if (isSuper) return true;
          if (isStaff) return t.organizationId === orgId;
          if (role === 'judge') {
            return db.data.judgeAssignments.some((ja) => ja.judgeId === userId && ja.teamId === t.id);
          }
          return t.organizationId === orgId && (t.memberIds.includes(userId) || t.leaderId === userId);
        })
        .filter((t) => `${t.name} ${t.track}`.toLowerCase().includes(q))
        .slice(0, 6)
        .map((t) => ({
          id: t.id,
          type: 'team' as const,
          title: t.name,
          subtitle: `${t.track} · ${t.memberIds.length} member${t.memberIds.length === 1 ? '' : 's'}`,
          status: t.status,
          hackathonId: t.hackathonId,
          targetTab: teamTab,
        }));

  const myTeamIds = new Set(
    db.data.teams.filter((t) => t.memberIds.includes(userId) || t.leaderId === userId).map((t) => t.id)
  );
  const judgeTeamIds = new Set(
    db.data.judgeAssignments.filter((ja) => ja.judgeId === userId).map((ja) => ja.teamId)
  );

  const submissions = role === 'sponsor'
    ? []
    : db.data.submissions
        .filter((s) => {
          if (isSuper) return true;
          if (isStaff) return s.organizationId === orgId;
          if (role === 'judge') return judgeTeamIds.has(s.teamId);
          return myTeamIds.has(s.teamId);
        })
        .filter((s) => `${s.title} ${s.summary}`.toLowerCase().includes(q))
        .slice(0, 6)
        .map((s) => ({
          id: s.id,
          type: 'submission' as const,
          title: s.title,
          subtitle: s.summary.slice(0, 72),
          status: s.status,
          hackathonId: s.hackathonId,
          targetTab: subTab,
        }));

  const certificates = db.data.certificates
    .filter((c) => {
      if (isSuper) return true;
      if (isStaff) return c.organizationId === orgId;
      return c.userId === userId;
    })
    .filter((c) => `${c.certificateCode} ${c.awardTitle} ${c.recipientName} ${c.hackathonTitle}`.toLowerCase().includes(q))
    .slice(0, 5)
    .map((c) => ({
      id: c.id,
      type: 'certificate' as const,
      title: c.awardTitle,
      subtitle: `${c.recipientName} · ${c.certificateCode}`,
      status: c.status || 'verified',
      code: c.certificateCode,
      targetTab: certTab,
    }));

  const organizations = db.data.organizations
    .filter((o) => isSuper || o.id === orgId)
    .filter((o) => `${o.name} ${o.domain} ${o.type}`.toLowerCase().includes(q))
    .slice(0, 4)
    .map((o) => ({
      id: o.id,
      type: 'organization' as const,
      title: o.name,
      subtitle: `${o.type} · ${o.domain}`,
      status: o.plan,
      targetTab: orgTab,
    }));

  const results = { hackathons, teams, submissions, certificates, organizations };
  res.json({
    query: raw,
    results,
    groups: results,
  });
});

