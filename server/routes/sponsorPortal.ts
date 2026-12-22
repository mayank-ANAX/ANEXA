import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  isSafeHttpUrl,
  rateLimit,
  recordAuditLog,
  requireAuth,
  requireRoles,
  type AuthRequest,
} from '../auth.ts';
import { isGeminiConfigured, runSponsorAssistant } from '../ai.ts';
import { db } from '../db.ts';
import type {
  SponsorCompany,
  SponsorModuleId,
  SponsorNotification,
  SponsorRepresentative,
  SponsorRepRole,
} from '../types.ts';

export const sponsorPortalRouter = Router();

const aiLimiter = rateLimit(60_000, 12);

const ALL_MODULES: SponsorModuleId[] = [
  'dashboard',
  'explore',
  'packages',
  'proposals',
  'partnerships',
  'brand',
  'deliverables',
  'analytics',
  'payments',
  'comms',
  'documents',
  'ai',
  'team',
  'notifications',
  'profile',
];

export const DEFAULT_REP_PERMISSIONS: Record<SponsorRepRole, SponsorModuleId[]> = {
  company_owner: [...ALL_MODULES],
  sponsorship_manager: [
    'dashboard',
    'explore',
    'packages',
    'proposals',
    'partnerships',
    'deliverables',
    'comms',
    'documents',
    'ai',
    'notifications',
    'profile',
  ],
  marketing_manager: [
    'dashboard',
    'brand',
    'deliverables',
    'analytics',
    'comms',
    'documents',
    'notifications',
    'profile',
  ],
  finance_rep: [
    'dashboard',
    'payments',
    'documents',
    'partnerships',
    'comms',
    'notifications',
    'profile',
  ],
};

function sanitizeRef(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('vault://')) return trimmed;
  return isSafeHttpUrl(trimmed) ? trimmed : '';
}

function addSponsorNotification(params: Omit<SponsorNotification, 'id' | 'read' | 'createdAt'>) {
  const notif: SponsorNotification = {
    id: `snot_${crypto.randomUUID().slice(0, 8)}`,
    ...params,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.data.sponsorNotifications.unshift(notif);
  if (db.data.sponsorNotifications.length > 200) {
    db.data.sponsorNotifications = db.data.sponsorNotifications.slice(0, 200);
  }
}

function resolveSponsorContext(
  req: AuthRequest,
  res: Response,
  requiredModule?: SponsorModuleId
): { company: SponsorCompany; rep: SponsorRepresentative } | null {
  const userId = req.auth!.sub;
  const email = req.auth!.email.toLowerCase();

  // Strictly match existing representative by userId or email
  let rep = db.data.sponsorRepresentatives.find(
    (r) => r.userId === userId || r.email.toLowerCase() === email
  );

  // If rep exists and was revoked, immediately deny access
  if (rep && rep.status === 'revoked') {
    res.status(403).json({
      error: 'Your access to this sponsor company portal has been revoked by the Company Owner.',
    });
    return null;
  }

  // If invited rep logs in for the first time, activate and bind userId
  if (rep && rep.status === 'invited') {
    rep.status = 'active';
    rep.userId = userId;
    rep.lastActiveAt = new Date().toISOString();
    rep.updatedAt = new Date().toISOString();
    db.scheduleSave();
  }

  // Bind missing userId on active seeded owner matched by email
  if (rep && !rep.userId && rep.email.toLowerCase() === email) {
    rep.userId = userId;
    rep.lastActiveAt = new Date().toISOString();
    db.scheduleSave();
  }

  // If no rep exists yet for a newly registered sponsor account, check existing company contactEmail
  if (!rep) {
    let company = db.data.sponsorCompanies.find((c) => c.contactEmail.toLowerCase() === email);
    if (!company) {
      const now = new Date().toISOString();
      company = {
        id: `sco_${crypto.randomUUID().slice(0, 8)}`,
        name: req.currentUser?.institution || `${req.currentUser?.name || 'Sponsor'} Company`,
        logoUrl: '',
        description: '',
        industry: 'Technology',
        website: '',
        socialLinks: {},
        address: '',
        city: '',
        state: '',
        country: 'India',
        contactName: req.currentUser?.name || req.auth!.email,
        contactEmail: req.auth!.email,
        contactPhone: '',
        preferredDomains: [],
        sponsorshipInterests: [],
        budgetMinInr: 100000,
        budgetMaxInr: 500000,
        brandColors: ['#2563EB'],
        brandGuidelines: '',
        verified: false,
        verificationNote: 'Pending corporate verification.',
        verificationRequestedChange: [],
        businessDocuments: [],
        createdAt: now,
        updatedAt: now,
      };
      db.data.sponsorCompanies.push(company);
    }
    rep = {
      id: `srep_${crypto.randomUUID().slice(0, 8)}`,
      companyId: company.id,
      userId,
      name: req.currentUser?.name || req.auth!.email,
      email: req.auth!.email,
      title: 'Primary Sponsor Contact',
      role: 'company_owner',
      status: 'active',
      permissions: [...DEFAULT_REP_PERMISSIONS.company_owner],
      invitedBy: 'System',
      lastActiveAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.data.sponsorRepresentatives.push(rep);
    db.scheduleSave();
  }

  const company = db.data.sponsorCompanies.find((c) => c.id === rep!.companyId);
  if (!company) {
    res.status(404).json({ error: 'Sponsor company profile not found.' });
    return null;
  }

  if (requiredModule && !rep.permissions.includes(requiredModule)) {
    res.status(403).json({
      error: `Your company role (${rep.role.replace(/_/g, ' ')}) does not have permission to access ${requiredModule}.`,
    });
    return null;
  }

  return { company, rep };
}

function getOrgName(orgId: string): string {
  return db.data.organizations.find((o) => o.id === orgId)?.name || 'Organization';
}

function getHackathonTitle(hackathonId?: string): string {
  if (!hackathonId) return 'General Partnership';
  return db.data.hackathons.find((h) => h.id === hackathonId)?.title || 'Hackathon';
}

// --- 0. CURRENT SPONSOR ACCESS / PERMISSIONS (drives dynamic sidebar) ---
sponsorPortalRouter.get(
  '/sponsor/me/access',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res);
    if (!ctx) return;
    res.json({
      company: {
        id: ctx.company.id,
        name: ctx.company.name,
        industry: ctx.company.industry,
        verified: ctx.company.verified,
      },
      representative: {
        id: ctx.rep.id,
        name: ctx.rep.name,
        email: ctx.rep.email,
        title: ctx.rep.title,
        role: ctx.rep.role,
        status: ctx.rep.status,
        permissions: ctx.rep.permissions,
      },
    });
  }
);

// --- 1. SPONSOR DASHBOARD COMMAND CENTER ---
sponsorPortalRouter.get(
  '/sponsor/dashboard',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'dashboard');
    if (!ctx) return;
    const { company, rep } = ctx;
    const canSeeFinance = rep.permissions.includes('payments');
    const canSeeProposals = rep.permissions.includes('proposals');
    const canSeeBrand = rep.permissions.includes('brand');
    const canSeeDeliverables = rep.permissions.includes('deliverables');

    const myPartnerships = db.data.sponsorRecords.filter(
      (r) => r.companyId === company.id || r.contactEmail.toLowerCase() === company.contactEmail.toLowerCase()
    );
    const activePartnerships = myPartnerships.filter((r) => r.status === 'confirmed');
    const myProposals = db.data.sponsorProposals.filter((p) => p.companyId === company.id);
    const myDeliverables = db.data.sponsorDeliverables.filter((d) => d.companyId === company.id);
    const myAssets = db.data.sponsorBrandAssets.filter((a) => a.companyId === company.id);
    const myInvoices = db.data.sponsorInvoices.filter((i) => i.companyId === company.id);
    const myMessages = db.data.sponsorMessages
      .filter((m) => m.companyId === company.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const myNotifs = db.data.sponsorNotifications
      .filter((n) => n.companyId === company.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const sponsoredHackathonIds = new Set(
      activePartnerships.map((p) => p.hackathonId).filter((id): id is string => Boolean(id))
    );
    const sponsoredHackathons = db.data.hackathons.filter((h) => sponsoredHackathonIds.has(h.id));
    const upcomingEvents = sponsoredHackathons
      .filter((h) => h.status !== 'completed')
      .map((h) => ({
        id: h.id,
        title: h.title,
        organizationName: getOrgName(h.organizationId),
        mode: h.mode,
        status: h.status,
        startDate: h.startDate,
        endDate: h.endDate,
        bannerUrl: h.bannerUrl,
        registrationCount: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
        teamCount: db.data.teams.filter((t) => t.hackathonId === h.id).length,
      }));

    const totalInvestmentInr = canSeeFinance
      ? activePartnerships.reduce((sum, p) => sum + p.proposedAmountInr, 0)
      : null;
    const pendingPaymentsInr = canSeeFinance
      ? myInvoices.reduce((sum, i) => sum + Math.max(0, i.totalAmountInr - i.amountPaidInr), 0)
      : null;

    const pendingActions: Array<{ id: string; category: string; title: string; dueAt?: string; tab: SponsorModuleId }> = [];
    if (canSeeProposals) {
      for (const p of myProposals.filter((x) => x.status === 'negotiation' || x.status === 'changes_requested')) {
        pendingActions.push({
          id: `pa_prop_${p.id}`,
          category: 'Proposal',
          title: p.nextAction || `Respond to ${p.title}`,
          dueAt: p.updatedAt,
          tab: 'proposals',
        });
      }
    }
    if (canSeeFinance) {
      for (const inv of myInvoices.filter((i) => i.totalAmountInr > i.amountPaidInr)) {
        pendingActions.push({
          id: `pa_inv_${inv.id}`,
          category: 'Payment',
          title: `${inv.invoiceNumber}: ₹${(inv.totalAmountInr - inv.amountPaidInr).toLocaleString('en-IN')} remaining due`,
          dueAt: inv.dueDate,
          tab: 'payments',
        });
      }
    }
    if (canSeeBrand) {
      for (const a of myAssets.filter((x) => x.status === 'changes_requested' || x.status === 'draft')) {
        pendingActions.push({
          id: `pa_ast_${a.id}`,
          category: 'Brand Asset',
          title: `${a.status === 'changes_requested' ? 'Revise & resubmit' : 'Submit'}: ${a.title}`,
          dueAt: a.updatedAt,
          tab: 'brand',
        });
      }
    }
    if (canSeeDeliverables) {
      for (const d of myDeliverables.filter((x) => x.status === 'awaiting_confirmation' || x.status === 'overdue')) {
        pendingActions.push({
          id: `pa_del_${d.id}`,
          category: 'Deliverable',
          title: `${d.status === 'overdue' ? 'Overdue' : 'Confirm completion'}: ${d.title}`,
          dueAt: d.dueDate,
          tab: 'deliverables',
        });
      }
    }

    const deadlines = [
      ...myDeliverables
        .filter((d) => d.status !== 'completed' && d.status !== 'cancelled')
        .map((d) => ({ id: d.id, label: d.title, type: 'Deliverable', date: d.dueDate, tab: 'deliverables' as SponsorModuleId })),
      ...(canSeeFinance
        ? myInvoices
            .filter((i) => i.totalAmountInr > i.amountPaidInr)
            .map((i) => ({ id: i.id, label: `Invoice ${i.invoiceNumber}`, type: 'Payment', date: i.dueDate, tab: 'payments' as SponsorModuleId }))
        : []),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 6);

    const verifiedRegistrations = sponsoredHackathons.reduce(
      (sum, h) => sum + db.data.registrations.filter((r) => r.hackathonId === h.id).length,
      0
    );
    const verifiedTeams = sponsoredHackathons.reduce(
      (sum, h) => sum + db.data.teams.filter((t) => t.hackathonId === h.id).length,
      0
    );
    const completedDeliverables = myDeliverables.filter((d) => d.status === 'completed').length;

    res.json({
      company: { id: company.id, name: company.name, industry: company.industry, verified: company.verified },
      representative: { name: rep.name, role: rep.role, permissions: rep.permissions },
      metrics: {
        activeSponsorships: activePartnerships.length,
        sponsoredHackathons: sponsoredHackathonIds.size,
        pendingProposals: myProposals.filter((p) => ['submitted', 'under_review'].includes(p.status)).length,
        approvedProposals: myProposals.filter((p) => p.status === 'approved').length,
        negotiationProposals: myProposals.filter((p) => p.status === 'negotiation').length,
        totalInvestmentInr,
        pendingPaymentsInr,
        upcomingEvents: upcomingEvents.length,
        pendingBrandMaterials: myAssets.filter((a) => ['draft', 'submitted', 'under_review', 'changes_requested'].includes(a.status)).length,
        publishedBrandAssets: myAssets.filter((a) => a.status === 'published').length,
        benefitsAwaitingDelivery: myDeliverables.filter((d) => ['pending', 'in_progress', 'submitted_for_review', 'awaiting_confirmation', 'overdue'].includes(d.status)).length,
        completedDeliverables,
        unreadNotifications: myNotifs.filter((n) => !n.read).length,
      },
      activePartnerships: activePartnerships.map((p) => ({
        id: p.id,
        organizationName: getOrgName(p.organizationId),
        hackathonTitle: getHackathonTitle(p.hackathonId),
        hackathonId: p.hackathonId,
        packageName: p.packageName,
        amountInr: canSeeFinance ? p.proposedAmountInr : null,
        status: p.status,
        agreementStatus: p.agreementStatus || 'pending',
        startDate: p.startDate || p.createdAt,
        endDate: p.endDate || p.followUpDate || null,
      })),
      pendingActions: pendingActions.slice(0, 8),
      upcomingEvents,
      performance: {
        verifiedRegistrations,
        verifiedTeams,
        deliverableCompletionPct:
          myDeliverables.length > 0 ? Math.round((completedDeliverables / myDeliverables.length) * 100) : 0,
        publishedPlacements: myAssets.filter((a) => a.status === 'published').length,
        externalReachAvailable: false,
      },
      recentCommunications: myMessages.slice(0, 5),
      deadlines,
      alerts: myNotifs.filter((n) => !n.read).slice(0, 5),
      aiConfigured: isGeminiConfigured(),
    });
  }
);

// --- 2. EXPLORE HACKATHONS (only discovery-enabled, no private participant/org info) ---
sponsorPortalRouter.get(
  '/sponsor/explore',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'explore');
    if (!ctx) return;

    const search = String(req.query.q || '').trim().toLowerCase();
    const mode = String(req.query.mode || '').trim();
    const domain = String(req.query.domain || '').trim().toLowerCase();
    const industry = String(req.query.industry || '').trim().toLowerCase();
    const maxBudget = Number(req.query.maxBudget || 0);

    const list = db.data.hackathons
      .filter((h) => h.status !== 'draft' && h.sponsorshipDiscoveryEnabled !== false)
      .map((h) => {
        const org = db.data.organizations.find((o) => o.id === h.organizationId);
        const packages = db.data.sponsorPackages
          .filter((p) => p.organizationId === h.organizationId && p.active)
          .sort((a, b) => b.priceInr - a.priceInr);
        const lowestPackagePrice = packages.length > 0 ? Math.min(...packages.map((p) => p.priceInr)) : null;
        return {
          id: h.id,
          organizationId: h.organizationId,
          organizationName: org?.name || 'Organization',
          organizationWebsite: org?.website || '',
          organizationContactEmail: org?.contactEmail || '',
          title: h.title,
          tagline: h.tagline,
          description: h.description,
          bannerUrl: h.bannerUrl,
          logoUrl: h.logoUrl || '',
          eventTheme: h.eventTheme || h.tagline,
          domain: h.domain || h.tracks[0] || 'Technology',
          category: h.category || 'Hackathon',
          tracks: h.tracks,
          mode: h.mode,
          status: h.status,
          location: h.location || (h.mode === 'online' ? 'Online' : 'India'),
          startDate: h.startDate,
          endDate: h.endDate,
          sponsorshipDeadline: h.sponsorshipDeadline || h.registrationDeadline,
          expectedAudience: h.maxParticipants,
          expectedReach: h.expectedReach || null,
          targetIndustries: h.targetIndustries || [],
          prizePool: h.prizePool,
          packagesCount: packages.length,
          lowestPackagePriceInr: lowestPackagePrice,
          packages: packages.map((p) => ({
            id: p.id,
            tier: p.tier,
            name: p.name,
            priceInr: p.priceInr,
            availableSlots: Math.max(0, p.totalSlots - p.filledSlots),
            totalSlots: p.totalSlots,
            benefits: p.benefits,
          })),
        };
      })
      .filter((h) => {
        if (search) {
          const hay = `${h.title} ${h.organizationName} ${h.description} ${h.domain} ${h.tracks.join(' ')}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        if (mode && h.mode !== mode) return false;
        if (domain && !`${h.domain} ${h.tracks.join(' ')}`.toLowerCase().includes(domain)) return false;
        if (industry && !h.targetIndustries.some((i) => i.toLowerCase().includes(industry))) return false;
        if (maxBudget > 0 && h.lowestPackagePriceInr !== null && h.lowestPackagePriceInr > maxBudget) return false;
        return true;
      });

    res.json({ hackathons: list });
  }
);

// --- 3. OFFICIAL SPONSORSHIP PACKAGES (READ-ONLY for sponsors) ---
sponsorPortalRouter.get(
  '/sponsor/packages',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'packages');
    if (!ctx) return;

    const orgIdFilter = String(req.query.organizationId || '').trim();
    const discoverableOrgIds = new Set(
      db.data.hackathons
        .filter((h) => h.status !== 'draft' && h.sponsorshipDiscoveryEnabled !== false)
        .map((h) => h.organizationId)
    );

    const packages = db.data.sponsorPackages
      .filter((p) => p.active && discoverableOrgIds.has(p.organizationId))
      .filter((p) => !orgIdFilter || p.organizationId === orgIdFilter)
      .map((p) => ({
        id: p.id,
        organizationId: p.organizationId,
        organizationName: getOrgName(p.organizationId),
        tier: p.tier,
        name: p.name,
        priceInr: p.priceInr,
        totalSlots: p.totalSlots,
        filledSlots: p.filledSlots,
        availableSlots: Math.max(0, p.totalSlots - p.filledSlots),
        benefits: p.benefits,
        brandingVisibility: p.brandingVisibility,
        logoPlacement: p.logoPlacement,
        promotionalOps: p.promotionalOps,
        eventPrivileges: p.eventPrivileges,
        exclusivity: p.exclusivity,
        deliverables: p.benefits,
        readOnly: true,
        hackathons: db.data.hackathons
          .filter((h) => h.organizationId === p.organizationId && h.status !== 'draft' && h.sponsorshipDiscoveryEnabled !== false)
          .map((h) => ({ id: h.id, title: h.title })),
      }))
      .sort((a, b) => b.priceInr - a.priceInr);

    res.json({ packages });
  }
);

// --- 4. PROPOSALS & NEGOTIATION WORKFLOW ---
sponsorPortalRouter.get(
  '/sponsor/proposals',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'proposals');
    if (!ctx) return;

    const proposals = db.data.sponsorProposals
      .filter((p) => p.companyId === ctx.company.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => ({
        ...p,
        organizationName: getOrgName(p.organizationId),
        hackathonTitle: getHackathonTitle(p.hackathonId),
      }));

    res.json({ proposals });
  }
);

sponsorPortalRouter.post(
  '/sponsor/proposals',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'proposals');
    if (!ctx) return;

    const schema = z.object({
      hackathonId: z.string().min(1),
      packageId: z.string().optional(),
      isCustom: z.boolean().default(false),
      title: z.string().min(4).max(160),
      proposedAmountInr: z.number().finite().positive().max(100_000_000),
      objectives: z.string().min(10).max(2000),
      requestedBenefits: z.array(z.string().min(2).max(200)).max(20).default([]),
      specialRequirements: z.string().max(1500).default(''),
      preferredTerms: z.string().max(1000).default(''),
      supportingDocName: z.string().max(140).optional(),
      supportingDocUrl: z.string().max(500).optional(),
      submitNow: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid proposal payload.' });
      return;
    }

    const hk = db.data.hackathons.find(
      (h) => h.id === parsed.data.hackathonId && h.status !== 'draft' && h.sponsorshipDiscoveryEnabled !== false
    );
    if (!hk) {
      res.status(404).json({ error: 'Selected hackathon is not open for sponsorship proposals.' });
      return;
    }

    let pkgName = 'Custom Sponsorship Package';
    if (parsed.data.packageId) {
      const pkg = db.data.sponsorPackages.find(
        (p) => p.id === parsed.data.packageId && p.organizationId === hk.organizationId && p.active
      );
      if (!pkg) {
        res.status(400).json({ error: 'Selected sponsorship package does not belong to this organization.' });
        return;
      }
      pkgName = pkg.name;
    }

    const now = new Date().toISOString();
    const status = parsed.data.submitNow ? 'submitted' : 'draft';
    const docs =
      parsed.data.supportingDocName && parsed.data.supportingDocUrl
        ? [
            {
              id: `pdoc_${crypto.randomUUID().slice(0, 8)}`,
              name: parsed.data.supportingDocName,
              urlOrRef: sanitizeRef(parsed.data.supportingDocUrl) || 'vault://pending',
              uploadedAt: now,
            },
          ]
        : [];

    const proposal = {
      id: `sprop_${crypto.randomUUID().slice(0, 8)}`,
      companyId: ctx.company.id,
      organizationId: hk.organizationId,
      hackathonId: hk.id,
      packageId: parsed.data.packageId,
      packageName: pkgName,
      isCustom: parsed.data.isCustom || !parsed.data.packageId,
      title: parsed.data.title.trim(),
      companyName: ctx.company.name,
      contactName: ctx.rep.name,
      contactEmail: ctx.rep.email,
      proposedAmountInr: Math.round(parsed.data.proposedAmountInr),
      objectives: parsed.data.objectives.trim(),
      requestedBenefits: parsed.data.requestedBenefits,
      specialRequirements: parsed.data.specialRequirements.trim(),
      preferredTerms: parsed.data.preferredTerms.trim(),
      supportingDocs: docs,
      status: status as 'draft' | 'submitted',
      orgResponse: status === 'submitted' ? 'Awaiting initial review by organization.' : undefined,
      nextAction: status === 'submitted' ? 'Track organization review response.' : 'Complete and submit proposal.',
      submittedAt: status === 'submitted' ? now : undefined,
      createdBy: ctx.rep.name,
      createdAt: now,
      updatedAt: now,
      history: [
        {
          id: `sph_${crypto.randomUUID().slice(0, 8)}`,
          actor: ctx.rep.name,
          actorSide: 'sponsor' as const,
          action: status,
          note: status === 'submitted' ? `Submitted ${pkgName} proposal.` : 'Saved proposal draft.',
          amountInr: Math.round(parsed.data.proposedAmountInr),
          createdAt: now,
        },
      ],
    };
    db.data.sponsorProposals.unshift(proposal);

    recordAuditLog({
      organizationId: hk.organizationId,
      actorId: req.auth!.sub,
      actorName: ctx.rep.name,
      action: `sponsor_proposal.${status}`,
      entityType: 'sponsorProposal',
      entityId: proposal.id,
      details: `${ctx.company.name} ${status} proposal "${proposal.title}" (${proposal.packageName}).`,
    });
    if (status === 'submitted') {
      addSponsorNotification({
        companyId: ctx.company.id,
        category: 'proposal',
        title: 'Proposal submitted',
        body: `"${proposal.title}" was submitted to ${getOrgName(hk.organizationId)}.`,
        relatedId: proposal.id,
        relatedTab: 'proposals',
      });
    }
    db.scheduleSave();
    res.status(201).json({
      proposal: { ...proposal, organizationName: getOrgName(hk.organizationId), hackathonTitle: hk.title },
    });
  }
);

sponsorPortalRouter.post(
  '/sponsor/proposals/:id/respond',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'proposals');
    if (!ctx) return;

    const schema = z.object({
      action: z.enum(['submit', 'withdraw', 'accept_counteroffer', 'decline_counteroffer', 'revise', 'message']),
      note: z.string().min(2).max(1500),
      revisedAmountInr: z.number().finite().positive().max(100_000_000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid proposal action.' });
      return;
    }

    const proposal = db.data.sponsorProposals.find(
      (p) => p.id === req.params.id && p.companyId === ctx.company.id
    );
    if (!proposal) {
      res.status(404).json({ error: 'Proposal not found.' });
      return;
    }
    if (['approved', 'rejected'].includes(proposal.status)) {
      res.status(409).json({ error: 'Finalized proposals cannot be modified by sponsors.' });
      return;
    }

    const now = new Date().toISOString();
    switch (parsed.data.action) {
      case 'submit':
        proposal.status = 'submitted';
        proposal.submittedAt = now;
        proposal.nextAction = 'Awaiting organization review.';
        break;
      case 'withdraw':
        proposal.status = 'withdrawn';
        proposal.nextAction = 'Proposal withdrawn.';
        break;
      case 'accept_counteroffer':
        if (proposal.counterOfferAmountInr === undefined) {
          res.status(400).json({ error: 'There is no active counteroffer to accept.' });
          return;
        }
        proposal.proposedAmountInr = proposal.counterOfferAmountInr;
        proposal.counterOfferStatus = 'accepted';
        proposal.status = 'under_review';
        proposal.orgResponse = 'Sponsor accepted counteroffer; awaiting organization final approval & agreement issuance.';
        proposal.nextAction = 'Awaiting Organization Owner approval.';
        break;
      case 'decline_counteroffer':
        proposal.counterOfferStatus = 'declined';
        proposal.status = 'negotiation';
        proposal.nextAction = 'Waiting for updated terms from organization.';
        break;
      case 'revise':
        if (parsed.data.revisedAmountInr) {
          proposal.proposedAmountInr = Math.round(parsed.data.revisedAmountInr);
        }
        proposal.status = 'submitted';
        proposal.nextAction = 'Revised proposal submitted for review.';
        break;
      case 'message':
        db.data.sponsorMessages.unshift({
          id: `smsg_${crypto.randomUUID().slice(0, 8)}`,
          companyId: ctx.company.id,
          organizationId: proposal.organizationId,
          hackathonId: proposal.hackathonId,
          proposalId: proposal.id,
          threadType: 'negotiation',
          senderSide: 'sponsor',
          senderName: `${ctx.rep.name} (${ctx.company.name})`,
          subject: `Re: ${proposal.title}`,
          content: parsed.data.note.trim(),
          attachments: [],
          createdAt: now,
        });
        break;
    }

    proposal.updatedAt = now;
    proposal.history.push({
      id: `sph_${crypto.randomUUID().slice(0, 8)}`,
      actor: ctx.rep.name,
      actorSide: 'sponsor',
      action: parsed.data.action,
      note: parsed.data.note.trim(),
      amountInr: parsed.data.revisedAmountInr || proposal.proposedAmountInr,
      createdAt: now,
    });

    recordAuditLog({
      organizationId: proposal.organizationId,
      actorId: req.auth!.sub,
      actorName: ctx.rep.name,
      action: `sponsor_proposal.${parsed.data.action}`,
      entityType: 'sponsorProposal',
      entityId: proposal.id,
      details: `${ctx.company.name} performed ${parsed.data.action} on "${proposal.title}".`,
    });
    db.scheduleSave();
    res.json({ proposal });
  }
);

// --- 5. MY PARTNERSHIPS (multi-org, multi-event isolated workspaces) ---
sponsorPortalRouter.get(
  '/sponsor/partnerships',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'partnerships');
    if (!ctx) return;

    const canSeeFinance = ctx.rep.permissions.includes('payments');
    const orgFilter = String(req.query.organizationId || '').trim();
    const statusFilter = String(req.query.status || '').trim();

    const list = db.data.sponsorRecords
      .filter((r) => r.companyId === ctx.company.id || r.contactEmail.toLowerCase() === ctx.company.contactEmail.toLowerCase())
      .filter((r) => !orgFilter || r.organizationId === orgFilter)
      .filter((r) => !statusFilter || r.status === statusFilter)
      .map((r) => {
        const hk = db.data.hackathons.find((h) => h.id === r.hackathonId);
        const org = db.data.organizations.find((o) => o.id === r.organizationId);
        const deliverables = db.data.sponsorDeliverables.filter((d) => d.partnershipId === r.id && d.companyId === ctx.company.id);
        const invoices = db.data.sponsorInvoices.filter((i) => i.partnershipId === r.id && i.companyId === ctx.company.id);
        const totalPaid = invoices.reduce((s, i) => s + i.amountPaidInr, 0);
        const totalDue = invoices.reduce((s, i) => s + i.totalAmountInr, 0);
        return {
          id: r.id,
          organizationId: r.organizationId,
          organizationName: org?.name || 'Organization',
          organizationWebsite: org?.website || '',
          hackathonId: r.hackathonId || null,
          hackathonTitle: hk?.title || 'Hackathon',
          hackathonStatus: hk?.status || 'published',
          hackathonMode: hk?.mode || 'hybrid',
          packageName: r.packageName,
          approvedAmountInr: canSeeFinance ? r.proposedAmountInr : null,
          status: r.status,
          agreementStatus: r.agreementStatus || (r.ownerApproved ? 'signed' : 'pending'),
          agreementSignedAt: r.agreementSignedAt || null,
          startDate: r.startDate || r.createdAt,
          endDate: r.endDate || hk?.endDate || null,
          assignedOrgContactName: r.assignedOrgContactName || 'Organization Partner Desk',
          assignedOrgContactEmail: r.assignedOrgContactEmail || org?.contactEmail || '',
          agreedBenefits: r.agreedBenefits || r.deliverables.map((d) => d.title),
          deliverableStats: {
            total: deliverables.length,
            completed: deliverables.filter((d) => d.status === 'completed').length,
            pending: deliverables.filter((d) => !['completed', 'cancelled'].includes(d.status)).length,
          },
          paymentStats: canSeeFinance
            ? {
                totalInvoicedInr: totalDue,
                totalPaidInr: totalPaid,
                outstandingInr: Math.max(0, totalDue - totalPaid),
              }
            : null,
          history: r.history,
        };
      });

    res.json({ partnerships: list });
  }
);

// --- 6. BRAND & PROMOTIONS (sponsor cannot self-publish) ---
sponsorPortalRouter.get(
  '/sponsor/brand',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'brand');
    if (!ctx) return;

    const assets = db.data.sponsorBrandAssets
      .filter((a) => a.companyId === ctx.company.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((a) => ({
        ...a,
        organizationName: getOrgName(a.organizationId),
        hackathonTitle: getHackathonTitle(a.hackathonId),
      }));

    res.json({
      brandProfile: {
        name: ctx.company.name,
        logoUrl: ctx.company.logoUrl,
        description: ctx.company.description,
        brandGuidelines: ctx.company.brandGuidelines,
        website: ctx.company.website,
        socialLinks: ctx.company.socialLinks,
        brandColors: ctx.company.brandColors,
        contactName: ctx.company.contactName,
        contactEmail: ctx.company.contactEmail,
      },
      assets,
    });
  }
);

sponsorPortalRouter.post(
  '/sponsor/brand/assets',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'brand');
    if (!ctx) return;

    const schema = z.object({
      hackathonId: z.string().min(1),
      partnershipId: z.string().optional(),
      title: z.string().min(3).max(160),
      assetType: z.enum(['logo', 'banner', 'marketing_image', 'video', 'intro_doc', 'campaign_material', 'other']),
      urlOrRef: z.string().min(4).max(500),
      formatNote: z.string().max(240).default(''),
      targetPlacement: z.string().min(3).max(260),
      submitNow: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid brand asset.' });
      return;
    }

    const safeUrl = sanitizeRef(parsed.data.urlOrRef);
    if (!safeUrl) {
      res.status(400).json({ error: 'Provide a valid https://, http://, or vault:// asset link.' });
      return;
    }

    const hk = db.data.hackathons.find((h) => h.id === parsed.data.hackathonId);
    if (!hk) {
      res.status(404).json({ error: 'Hackathon not found.' });
      return;
    }

    const now = new Date().toISOString();
    const status = parsed.data.submitNow ? 'submitted' : 'draft';
    const asset = {
      id: `sba_${crypto.randomUUID().slice(0, 8)}`,
      companyId: ctx.company.id,
      organizationId: hk.organizationId,
      hackathonId: hk.id,
      partnershipId: parsed.data.partnershipId,
      title: parsed.data.title.trim(),
      assetType: parsed.data.assetType,
      urlOrRef: safeUrl,
      formatNote: parsed.data.formatNote.trim(),
      targetPlacement: parsed.data.targetPlacement.trim(),
      status: status as 'draft' | 'submitted',
      version: 1,
      history: [
        {
          id: `bah_${crypto.randomUUID().slice(0, 8)}`,
          actor: ctx.rep.name,
          action: status,
          note: status === 'submitted' ? 'Submitted asset for organization review.' : 'Saved brand asset draft.',
          createdAt: now,
        },
      ],
      uploadedBy: ctx.rep.name,
      createdAt: now,
      updatedAt: now,
    };
    db.data.sponsorBrandAssets.unshift(asset);
    db.scheduleSave();
    res.status(201).json({ asset });
  }
);

sponsorPortalRouter.post(
  '/sponsor/brand/assets/:id/resubmit',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'brand');
    if (!ctx) return;

    const schema = z.object({
      urlOrRef: z.string().min(4).max(500),
      note: z.string().min(2).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide an updated asset link and revision note.' });
      return;
    }
    const safeUrl = sanitizeRef(parsed.data.urlOrRef);
    if (!safeUrl) {
      res.status(400).json({ error: 'Provide a valid https://, http://, or vault:// asset link.' });
      return;
    }
    const asset = db.data.sponsorBrandAssets.find(
      (a) => a.id === req.params.id && a.companyId === ctx.company.id
    );
    if (!asset) {
      res.status(404).json({ error: 'Brand asset not found.' });
      return;
    }
    if (asset.status === 'published') {
      res.status(409).json({ error: 'Published assets require an organization correction request before replacement.' });
      return;
    }
    const now = new Date().toISOString();
    asset.urlOrRef = safeUrl;
    asset.status = 'submitted';
    asset.version += 1;
    asset.updatedAt = now;
    asset.history.push({
      id: `bah_${crypto.randomUUID().slice(0, 8)}`,
      actor: ctx.rep.name,
      action: 'resubmitted',
      note: parsed.data.note.trim(),
      createdAt: now,
    });
    db.scheduleSave();
    res.json({ asset });
  }
);

// --- 7. BENEFITS & DELIVERABLES ---
sponsorPortalRouter.get(
  '/sponsor/deliverables',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'deliverables');
    if (!ctx) return;

    const deliverables = db.data.sponsorDeliverables
      .filter((d) => d.companyId === ctx.company.id)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((d) => ({
        ...d,
        organizationName: getOrgName(d.organizationId),
        hackathonTitle: getHackathonTitle(d.hackathonId),
      }));

    res.json({ deliverables });
  }
);

sponsorPortalRouter.post(
  '/sponsor/deliverables/:id/action',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'deliverables');
    if (!ctx) return;

    const schema = z.object({
      action: z.enum(['confirm', 'request_correction', 'raise_dispute']),
      message: z.string().max(1000).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid deliverable action.' });
      return;
    }

    const del = db.data.sponsorDeliverables.find(
      (d) => d.id === req.params.id && d.companyId === ctx.company.id
    );
    if (!del) {
      res.status(404).json({ error: 'Deliverable not found.' });
      return;
    }

    const now = new Date().toISOString();
    if (parsed.data.action === 'confirm') {
      del.status = 'completed';
      del.sponsorConfirmationStatus = 'confirmed';
      del.completionDate = del.completionDate || now;
      del.history.push({
        id: `sdh_${crypto.randomUUID().slice(0, 8)}`,
        actor: ctx.rep.name,
        action: 'confirmed',
        note: parsed.data.message.trim() || 'Sponsor verified evidence and confirmed completion.',
        createdAt: now,
      });
    } else {
      if (parsed.data.message.trim().length < 5) {
        res.status(400).json({ error: 'Please explain the correction or issue (at least 5 characters).' });
        return;
      }
      const isDispute = parsed.data.action === 'raise_dispute';
      del.status = isDispute ? 'disputed' : 'in_progress';
      del.sponsorConfirmationStatus = isDispute ? 'disputed' : 'correction_requested';
      del.issues.unshift({
        id: `dis_${crypto.randomUUID().slice(0, 8)}`,
        raisedBy: ctx.rep.name,
        kind: isDispute ? 'formal_dispute' : 'correction_request',
        message: parsed.data.message.trim(),
        status: 'open',
        createdAt: now,
      });
      del.history.push({
        id: `sdh_${crypto.randomUUID().slice(0, 8)}`,
        actor: ctx.rep.name,
        action: parsed.data.action,
        note: parsed.data.message.trim(),
        createdAt: now,
      });
      db.data.sponsorMessages.unshift({
        id: `smsg_${crypto.randomUUID().slice(0, 8)}`,
        companyId: ctx.company.id,
        organizationId: del.organizationId,
        hackathonId: del.hackathonId,
        partnershipId: del.partnershipId,
        deliverableId: del.id,
        threadType: 'deliverable',
        senderSide: 'sponsor',
        senderName: `${ctx.rep.name} (${ctx.company.name})`,
        subject: `${isDispute ? 'Formal Issue' : 'Correction Request'}: ${del.title}`,
        content: parsed.data.message.trim(),
        attachments: [],
        createdAt: now,
      });
    }
    del.updatedAt = now;
    recordAuditLog({
      organizationId: del.organizationId,
      actorId: req.auth!.sub,
      actorName: ctx.rep.name,
      action: `sponsor_deliverable.${parsed.data.action}`,
      entityType: 'sponsorDeliverable',
      entityId: del.id,
      details: `${ctx.company.name} marked ${parsed.data.action} on "${del.title}".`,
    });
    db.scheduleSave();
    res.json({ deliverable: del });
  }
);

// --- 8. PERFORMANCE ANALYTICS & ROI (strictly verified metrics; no fake impressions) ---
sponsorPortalRouter.get(
  '/sponsor/analytics',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'analytics');
    if (!ctx) return;

    const canSeeFinance = ctx.rep.permissions.includes('payments');
    const orgFilter = String(req.query.organizationId || '').trim();
    const hkFilter = String(req.query.hackathonId || '').trim();

    const partnerships = db.data.sponsorRecords
      .filter((r) => (r.companyId === ctx.company.id || r.contactEmail.toLowerCase() === ctx.company.contactEmail.toLowerCase()) && r.status === 'confirmed')
      .filter((r) => !orgFilter || r.organizationId === orgFilter)
      .filter((r) => !hkFilter || r.hackathonId === hkFilter);

    const deliverables = db.data.sponsorDeliverables
      .filter((d) => d.companyId === ctx.company.id)
      .filter((d) => !orgFilter || d.organizationId === orgFilter)
      .filter((d) => !hkFilter || d.hackathonId === hkFilter);

    const assets = db.data.sponsorBrandAssets
      .filter((a) => a.companyId === ctx.company.id)
      .filter((a) => !orgFilter || a.organizationId === orgFilter)
      .filter((a) => !hkFilter || a.hackathonId === hkFilter);

    const byHackathon = partnerships.map((p) => {
      const hk = db.data.hackathons.find((h) => h.id === p.hackathonId);
      const regs = hk ? db.data.registrations.filter((r) => r.hackathonId === hk.id).length : 0;
      const teams = hk ? db.data.teams.filter((t) => t.hackathonId === hk.id).length : 0;
      const subs = hk ? db.data.submissions.filter((s) => s.hackathonId === hk.id).length : 0;
      const optInTalent = hk
        ? db.data.users.filter((u) => {
            const reg = db.data.registrations.some((r) => r.hackathonId === hk.id && r.userId === u.id);
            return reg && u.consentProfileShare;
          }).length
        : 0;
      const pDels = deliverables.filter((d) => d.partnershipId === p.id);
      const doneDels = pDels.filter((d) => d.status === 'completed').length;
      return {
        partnershipId: p.id,
        organizationId: p.organizationId,
        organizationName: getOrgName(p.organizationId),
        hackathonId: p.hackathonId || '',
        hackathonTitle: hk?.title || 'Hackathon',
        packageName: p.packageName,
        investmentInr: canSeeFinance ? p.proposedAmountInr : null,
        verifiedRegistrations: regs,
        verifiedTeams: teams,
        verifiedSubmissions: subs,
        optInTalentCount: optInTalent,
        deliverablesCompleted: doneDels,
        deliverablesTotal: pDels.length,
        publishedAssets: assets.filter((a) => a.hackathonId === p.hackathonId && a.status === 'published').length,
      };
    });

    const totalInvestmentInr = canSeeFinance
      ? partnerships.reduce((sum, p) => sum + p.proposedAmountInr, 0)
      : null;

    res.json({
      verifiedSummary: {
        activePartnerships: partnerships.length,
        totalInvestmentInr,
        totalRegistrations: byHackathon.reduce((s, x) => s + x.verifiedRegistrations, 0),
        totalTeams: byHackathon.reduce((s, x) => s + x.verifiedTeams, 0),
        totalSubmissions: byHackathon.reduce((s, x) => s + x.verifiedSubmissions, 0),
        optInTalentProfiles: byHackathon.reduce((s, x) => s + x.optInTalentCount, 0),
        deliverablesCompleted: deliverables.filter((d) => d.status === 'completed').length,
        deliverablesTotal: deliverables.length,
        publishedBrandAssets: assets.filter((a) => a.status === 'published').length,
      },
      externalIntegrations: [
        { metric: 'Website & Logo Impressions', available: false, status: 'Integration required', note: 'Connect Google Analytics or event tag tracking to record verified impressions.' },
        { metric: 'Social Media Reach & Engagement', available: false, status: 'Not connected', note: 'Connect organization LinkedIn / X campaign feeds for verified reach.' },
        { metric: 'Sponsor Link Clicks', available: false, status: 'Unavailable', note: 'Enable UTM redirect tracking on published sponsor links.' },
        { metric: 'Exhibition Booth Scans', available: false, status: 'Unavailable', note: 'Available only for in-person events using QR booth check-in.' },
      ],
      byHackathon,
    });
  }
);

// --- 9. PAYMENTS & INVOICES (strictly read-only financial records + dispute requests) ---
sponsorPortalRouter.get(
  '/sponsor/payments',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'payments');
    if (!ctx) return;

    const invoices = db.data.sponsorInvoices
      .filter((i) => i.companyId === ctx.company.id)
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
      .map((i) => ({
        ...i,
        outstandingAmountInr: Math.max(0, i.totalAmountInr - i.amountPaidInr),
        organizationName: getOrgName(i.organizationId),
        hackathonTitle: getHackathonTitle(i.hackathonId),
        readOnly: true,
      }));

    res.json({
      summary: {
        totalApprovedInr: invoices.reduce((s, i) => s + i.approvedAmountInr, 0),
        totalBilledInr: invoices.reduce((s, i) => s + i.totalAmountInr, 0),
        totalPaidInr: invoices.reduce((s, i) => s + i.amountPaidInr, 0),
        totalOutstandingInr: invoices.reduce((s, i) => s + i.outstandingAmountInr, 0),
      },
      invoices,
    });
  }
);

sponsorPortalRouter.post(
  '/sponsor/payments/:invoiceId/dispute',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'payments');
    if (!ctx) return;

    const schema = z.object({
      kind: z.enum(['clarification', 'correction', 'dispute']),
      message: z.string().min(6).max(1200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a clear description (at least 6 characters).' });
      return;
    }

    const inv = db.data.sponsorInvoices.find(
      (i) => i.id === req.params.invoiceId && i.companyId === ctx.company.id
    );
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const now = new Date().toISOString();
    inv.disputes.unshift({
      id: `idp_${crypto.randomUUID().slice(0, 8)}`,
      raisedBy: ctx.rep.name,
      kind: parsed.data.kind,
      message: parsed.data.message.trim(),
      status: 'open',
      createdAt: now,
    });
    if (parsed.data.kind === 'dispute') {
      inv.status = 'under_dispute';
    }
    inv.updatedAt = now;
    db.data.sponsorMessages.unshift({
      id: `smsg_${crypto.randomUUID().slice(0, 8)}`,
      companyId: ctx.company.id,
      organizationId: inv.organizationId,
      hackathonId: inv.hackathonId,
      partnershipId: inv.partnershipId,
      threadType: 'payment',
      senderSide: 'sponsor',
      senderName: `${ctx.rep.name} (${ctx.company.name})`,
      subject: `Invoice ${inv.invoiceNumber} — ${parsed.data.kind.replace(/_/g, ' ')}`,
      content: parsed.data.message.trim(),
      attachments: [],
      createdAt: now,
    });
    recordAuditLog({
      organizationId: inv.organizationId,
      actorId: req.auth!.sub,
      actorName: ctx.rep.name,
      action: `sponsor_invoice.${parsed.data.kind}`,
      entityType: 'sponsorInvoice',
      entityId: inv.id,
      details: `${ctx.company.name} submitted ${parsed.data.kind} on ${inv.invoiceNumber}.`,
    });
    db.scheduleSave();
    res.status(201).json({ invoice: inv });
  }
);

// --- 10. COMMUNICATION CENTER ---
sponsorPortalRouter.get(
  '/sponsor/comms',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'comms');
    if (!ctx) return;

    const messages = db.data.sponsorMessages
      .filter((m) => m.companyId === ctx.company.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((m) => ({
        ...m,
        organizationName: getOrgName(m.organizationId),
        hackathonTitle: m.hackathonId ? getHackathonTitle(m.hackathonId) : undefined,
      }));

    res.json({ messages });
  }
);

sponsorPortalRouter.post(
  '/sponsor/comms',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'comms');
    if (!ctx) return;

    const schema = z.object({
      organizationId: z.string().min(1),
      hackathonId: z.string().optional(),
      proposalId: z.string().optional(),
      partnershipId: z.string().optional(),
      deliverableId: z.string().optional(),
      threadType: z.enum(['proposal', 'negotiation', 'partnership', 'brand', 'deliverable', 'payment', 'event_update', 'support']),
      subject: z.string().min(3).max(160),
      content: z.string().min(2).max(2000),
      attachmentName: z.string().max(120).optional(),
      attachmentUrl: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
      return;
    }

    const orgExists = db.data.organizations.some((o) => o.id === parsed.data.organizationId);
    if (!orgExists) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const msg = {
      id: `smsg_${crypto.randomUUID().slice(0, 8)}`,
      companyId: ctx.company.id,
      organizationId: parsed.data.organizationId,
      hackathonId: parsed.data.hackathonId,
      proposalId: parsed.data.proposalId,
      partnershipId: parsed.data.partnershipId,
      deliverableId: parsed.data.deliverableId,
      threadType: parsed.data.threadType,
      senderSide: 'sponsor' as const,
      senderName: `${ctx.rep.name} (${ctx.company.name})`,
      subject: parsed.data.subject.trim(),
      content: parsed.data.content.trim(),
      attachments:
        parsed.data.attachmentName && parsed.data.attachmentUrl && sanitizeRef(parsed.data.attachmentUrl)
          ? [{ name: parsed.data.attachmentName.trim(), urlOrRef: sanitizeRef(parsed.data.attachmentUrl) }]
          : [],
      createdAt: new Date().toISOString(),
    };
    db.data.sponsorMessages.unshift(msg);
    db.scheduleSave();
    res.status(201).json({ message: msg });
  }
);

// --- 11. DOCUMENTS & AGREEMENTS (signed/legal records locked against overwrite) ---
sponsorPortalRouter.get(
  '/sponsor/documents',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'documents');
    if (!ctx) return;

    const category = String(req.query.category || '').trim();
    const docs = db.data.sponsorDocuments
      .filter((d) => d.companyId === ctx.company.id)
      .filter((d) => !category || d.category === category)
      .filter((d) => {
        if ((d.category === 'invoice' || d.category === 'receipt') && !ctx.rep.permissions.includes('payments')) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((d) => ({
        ...d,
        organizationName: getOrgName(d.organizationId),
        hackathonTitle: d.hackathonId ? getHackathonTitle(d.hackathonId) : undefined,
      }));

    res.json({ documents: docs });
  }
);

sponsorPortalRouter.post(
  '/sponsor/documents',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'documents');
    if (!ctx) return;

    const schema = z.object({
      organizationId: z.string().min(1),
      hackathonId: z.string().optional(),
      partnershipId: z.string().optional(),
      title: z.string().min(3).max(160),
      category: z.enum(['supporting', 'brand_guideline', 'proposal', 'other']),
      fileName: z.string().min(3).max(140),
      urlOrRef: z.string().min(4).max(500),
      note: z.string().max(400).default('Uploaded by sponsor representative.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document metadata.' });
      return;
    }
    const safeUrl = sanitizeRef(parsed.data.urlOrRef);
    if (!safeUrl) {
      res.status(400).json({ error: 'Provide a valid https://, http://, or vault:// document reference.' });
      return;
    }
    const now = new Date().toISOString();
    const doc = {
      id: `sdoc_${crypto.randomUUID().slice(0, 8)}`,
      companyId: ctx.company.id,
      organizationId: parsed.data.organizationId,
      hackathonId: parsed.data.hackathonId,
      partnershipId: parsed.data.partnershipId,
      title: parsed.data.title.trim(),
      category: parsed.data.category,
      fileName: parsed.data.fileName.trim(),
      urlOrRef: safeUrl,
      version: 1,
      signatureStatus: 'not_required' as const,
      approvalStatus: 'under_review' as const,
      lockedLegalRecord: false,
      versions: [{ version: 1, fileName: parsed.data.fileName.trim(), uploadedBy: ctx.rep.name, note: parsed.data.note.trim(), uploadedAt: now }],
      uploadedBy: ctx.rep.name,
      createdAt: now,
      updatedAt: now,
    };
    db.data.sponsorDocuments.unshift(doc);
    db.scheduleSave();
    res.status(201).json({ document: doc });
  }
);

sponsorPortalRouter.patch(
  '/sponsor/documents/:id',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'documents');
    if (!ctx) return;

    const doc = db.data.sponsorDocuments.find(
      (d) => d.id === req.params.id && d.companyId === ctx.company.id
    );
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (doc.lockedLegalRecord || doc.signatureStatus === 'signed') {
      res.status(409).json({
        error: 'Signed contracts and official financial records are locked and cannot be overwritten.',
      });
      return;
    }
    const parsed = z
      .object({ fileName: z.string().min(3).max(140), urlOrRef: z.string().min(4).max(500), note: z.string().max(400) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid updated file name, link, and note.' });
      return;
    }
    const safeUrl = sanitizeRef(parsed.data.urlOrRef);
    if (!safeUrl) {
      res.status(400).json({ error: 'Provide a valid https://, http://, or vault:// reference.' });
      return;
    }
    const now = new Date().toISOString();
    doc.version += 1;
    doc.fileName = parsed.data.fileName.trim();
    doc.urlOrRef = safeUrl;
    doc.versions.push({
      version: doc.version,
      fileName: doc.fileName,
      uploadedBy: ctx.rep.name,
      note: parsed.data.note.trim(),
      uploadedAt: now,
    });
    doc.updatedAt = now;
    db.scheduleSave();
    res.json({ document: doc });
  }
);

// --- 12. AI SPONSORSHIP ASSISTANT (strictly advisory, 25s timeout guard) ---
sponsorPortalRouter.post(
  '/sponsor/ai/assist',
  requireAuth,
  requireRoles(['sponsor']),
  aiLimiter,
  async (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'ai');
    if (!ctx) return;

    const schema = z.object({
      mode: z.enum(['matchmaking', 'proposal_draft', 'package_compare', 'custom_request', 'message_draft', 'roi_summary']),
      hackathonId: z.string().optional(),
      userPrompt: z.string().max(1500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid AI request.' });
      return;
    }

    if (!isGeminiConfigured()) {
      res.status(503).json({
        configured: false,
        error: 'Gemini AI is not configured on the server yet. Add GEMINI_API_KEY in Settings > Secrets to use the AI Sponsorship Assistant.',
      });
      return;
    }

    const companySnapshot = JSON.stringify({
      name: ctx.company.name,
      industry: ctx.company.industry,
      preferredDomains: ctx.company.preferredDomains,
      sponsorshipInterests: ctx.company.sponsorshipInterests,
      budgetRangeInr: [ctx.company.budgetMinInr, ctx.company.budgetMaxInr],
    });

    const canSeeFinance = ctx.rep.permissions.includes('payments');
    const discoverable = db.data.hackathons
      .filter((h) => h.status !== 'draft' && h.sponsorshipDiscoveryEnabled !== false)
      .filter((h) => !parsed.data.hackathonId || h.id === parsed.data.hackathonId)
      .map((h) => ({
        id: h.id,
        title: h.title,
        organization: getOrgName(h.organizationId),
        domain: h.domain || h.tracks.join(', '),
        mode: h.mode,
        expectedParticipants: h.maxParticipants,
        verifiedRegistrations: db.data.registrations.filter((r) => r.hackathonId === h.id).length,
        packages: db.data.sponsorPackages
          .filter((p) => p.organizationId === h.organizationId && p.active)
          .map((p) => ({ name: p.name, tier: p.tier, priceInr: p.priceInr, availableSlots: Math.max(0, p.totalSlots - p.filledSlots), benefits: p.benefits })),
      }));

    const myPartnerships = db.data.sponsorRecords
      .filter((r) => r.companyId === ctx.company.id && r.status === 'confirmed')
      .map((r) => ({
        hackathon: getHackathonTitle(r.hackathonId),
        packageName: r.packageName,
        amountInr: canSeeFinance ? r.proposedAmountInr : 'Restricted',
        deliverablesCompleted: db.data.sponsorDeliverables.filter((d) => d.partnershipId === r.id && d.status === 'completed').length,
        deliverablesTotal: db.data.sponsorDeliverables.filter((d) => d.partnershipId === r.id).length,
        publishedAssets: db.data.sponsorBrandAssets.filter((a) => a.hackathonId === r.hackathonId && a.status === 'published').length,
        externalReachMetrics: 'Unavailable (integration required)',
      }));

    const authorizedContext = JSON.stringify({
      discoverableHackathons: discoverable,
      companyConfirmedPartnerships: myPartnerships,
    });

    try {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        runSponsorAssistant({
          mode: parsed.data.mode,
          companySnapshot,
          authorizedContext,
          userPrompt: parsed.data.userPrompt,
        }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('AI_REQUEST_TIMEOUT')), 25000);
        }),
      ]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });

      recordAuditLog({
        organizationId: req.auth!.orgId,
        actorId: req.auth!.sub,
        actorName: ctx.rep.name,
        action: `sponsor_ai.${parsed.data.mode}`,
        entityType: 'sponsorCompany',
        entityId: ctx.company.id,
        details: `Ran advisory AI ${parsed.data.mode} for ${ctx.company.name}.`,
      });
      res.json({ configured: true, advisoryOnly: true, mode: parsed.data.mode, result, generatedAt: new Date().toISOString() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AI_REQUEST_TIMEOUT') {
        res.status(504).json({ error: 'The AI Sponsorship Assistant timed out. Please try again.' });
        return;
      }
      res.status(502).json({ error: 'Unable to reach AI service right now. Please try again.' });
    }
  }
);

// --- 13. COMPANY TEAM MANAGEMENT (RBAC — Company Owner only) ---
sponsorPortalRouter.get(
  '/sponsor/team',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'team');
    if (!ctx) return;

    const reps = db.data.sponsorRepresentatives
      .filter((r) => r.companyId === ctx.company.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    res.json({
      representatives: reps,
      roleDefaults: DEFAULT_REP_PERMISSIONS,
      allModules: ALL_MODULES,
    });
  }
);

sponsorPortalRouter.post(
  '/sponsor/team',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'team');
    if (!ctx) return;
    if (ctx.rep.role !== 'company_owner') {
      res.status(403).json({ error: 'Only the Company Owner can invite company representatives.' });
      return;
    }

    const schema = z.object({
      name: z.string().min(2).max(100),
      email: z.string().email(),
      title: z.string().min(2).max(100),
      role: z.enum(['sponsorship_manager', 'marketing_manager', 'finance_rep', 'company_owner']),
      permissions: z.array(z.enum([
        'dashboard', 'explore', 'packages', 'proposals', 'partnerships', 'brand',
        'deliverables', 'analytics', 'payments', 'comms', 'documents', 'ai',
        'team', 'notifications', 'profile',
      ])).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid representative details.' });
      return;
    }
    const existing = db.data.sponsorRepresentatives.find(
      (r) => r.companyId === ctx.company.id && r.email.toLowerCase() === parsed.data.email.toLowerCase() && r.status !== 'revoked'
    );
    if (existing) {
      res.status(409).json({ error: 'A representative with this email already belongs to your company.' });
      return;
    }

    const now = new Date().toISOString();
    const rep: SponsorRepresentative = {
      id: `srep_${crypto.randomUUID().slice(0, 8)}`,
      companyId: ctx.company.id,
      name: parsed.data.name.trim(),
      email: parsed.data.email.toLowerCase().trim(),
      title: parsed.data.title.trim(),
      role: parsed.data.role,
      status: 'invited',
      permissions: parsed.data.permissions?.length
        ? Array.from(new Set(parsed.data.permissions))
        : [...DEFAULT_REP_PERMISSIONS[parsed.data.role]],
      invitedBy: ctx.rep.name,
      createdAt: now,
      updatedAt: now,
    };
    db.data.sponsorRepresentatives.push(rep);
    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: ctx.rep.name,
      action: 'sponsor_team.invited',
      entityType: 'sponsorRepresentative',
      entityId: rep.id,
      details: `Invited ${rep.email} as ${rep.role} for ${ctx.company.name}.`,
    });
    db.scheduleSave();
    res.status(201).json({ representative: rep });
  }
);

sponsorPortalRouter.patch(
  '/sponsor/team/:repId',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'team');
    if (!ctx) return;
    if (ctx.rep.role !== 'company_owner') {
      res.status(403).json({ error: 'Only the Company Owner can update representative permissions.' });
      return;
    }

    const target = db.data.sponsorRepresentatives.find(
      (r) => r.id === req.params.repId && r.companyId === ctx.company.id
    );
    if (!target) {
      res.status(404).json({ error: 'Representative not found.' });
      return;
    }

    const schema = z.object({
      role: z.enum(['sponsorship_manager', 'marketing_manager', 'finance_rep', 'company_owner']).optional(),
      status: z.enum(['active', 'invited', 'revoked']).optional(),
      permissions: z.array(z.enum([
        'dashboard', 'explore', 'packages', 'proposals', 'partnerships', 'brand',
        'deliverables', 'analytics', 'payments', 'comms', 'documents', 'ai',
        'team', 'notifications', 'profile',
      ])).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload.' });
      return;
    }
    if (target.id === ctx.rep.id && parsed.data.status === 'revoked') {
      res.status(400).json({ error: 'You cannot revoke your own Company Owner access.' });
      return;
    }

    if (parsed.data.role) {
      target.role = parsed.data.role;
      if (!parsed.data.permissions) {
        target.permissions = [...DEFAULT_REP_PERMISSIONS[parsed.data.role]];
      }
    }
    if (parsed.data.permissions) {
      target.permissions = Array.from(new Set(parsed.data.permissions));
    }
    if (parsed.data.status) {
      target.status = parsed.data.status;
    }
    target.updatedAt = new Date().toISOString();

    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: ctx.rep.name,
      action: target.status === 'revoked' ? 'sponsor_team.revoked' : 'sponsor_team.updated',
      entityType: 'sponsorRepresentative',
      entityId: target.id,
      details: `Updated ${target.email} (role=${target.role}, status=${target.status}) for ${ctx.company.name}.`,
    });
    db.scheduleSave();
    res.json({ representative: target });
  }
);

// --- 14. NOTIFICATIONS & ACTIVITY CENTER ---
sponsorPortalRouter.get(
  '/sponsor/notifications',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'notifications');
    if (!ctx) return;

    const notifications = db.data.sponsorNotifications
      .filter((n) => n.companyId === ctx.company.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    let prefs = db.data.sponsorNotificationPrefs.find(
      (p) => p.companyId === ctx.company.id && p.userId === req.auth!.sub
    );
    if (!prefs) {
      prefs = {
        companyId: ctx.company.id,
        userId: req.auth!.sub,
        proposals: true,
        payments: true,
        brand: true,
        deliverables: true,
        events: true,
        messages: true,
        deadlines: true,
        team: true,
        updatedAt: new Date().toISOString(),
      };
      db.data.sponsorNotificationPrefs.push(prefs);
      db.scheduleSave();
    }

    const activities = db.data.auditLogs
      .filter((a) => a.entityId === ctx.company.id || a.details.includes(ctx.company.name))
      .slice(0, 25);

    res.json({ notifications, preferences: prefs, activities });
  }
);

sponsorPortalRouter.post(
  '/sponsor/notifications/read',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'notifications');
    if (!ctx) return;

    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    for (const n of db.data.sponsorNotifications) {
      if (n.companyId === ctx.company.id && (!id || n.id === id)) {
        n.read = true;
      }
    }
    db.scheduleSave();
    res.json({ ok: true });
  }
);

sponsorPortalRouter.patch(
  '/sponsor/notifications/preferences',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'notifications');
    if (!ctx) return;

    const parsed = z
      .object({
        proposals: z.boolean().optional(),
        payments: z.boolean().optional(),
        brand: z.boolean().optional(),
        deliverables: z.boolean().optional(),
        events: z.boolean().optional(),
        messages: z.boolean().optional(),
        deadlines: z.boolean().optional(),
        team: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preferences.' });
      return;
    }

    let prefs = db.data.sponsorNotificationPrefs.find(
      (p) => p.companyId === ctx.company.id && p.userId === req.auth!.sub
    );
    if (!prefs) {
      prefs = {
        companyId: ctx.company.id,
        userId: req.auth!.sub,
        proposals: true,
        payments: true,
        brand: true,
        deliverables: true,
        events: true,
        messages: true,
        deadlines: true,
        team: true,
        updatedAt: new Date().toISOString(),
      };
      db.data.sponsorNotificationPrefs.push(prefs);
    }
    Object.assign(prefs, parsed.data, { updatedAt: new Date().toISOString() });
    db.scheduleSave();
    res.json({ preferences: prefs });
  }
);

// --- 15. COMPANY PROFILE & SETTINGS ---
sponsorPortalRouter.get(
  '/sponsor/profile',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'profile');
    if (!ctx) return;

    const representatives = db.data.sponsorRepresentatives
      .filter((r) => r.companyId === ctx.company.id && r.status !== 'revoked')
      .map((r) => ({ id: r.id, name: r.name, email: r.email, title: r.title, role: r.role, status: r.status }));

    res.json({ company: ctx.company, representative: ctx.rep, representatives });
  }
);

sponsorPortalRouter.patch(
  '/sponsor/profile',
  requireAuth,
  requireRoles(['sponsor']),
  (req: AuthRequest, res) => {
    const ctx = resolveSponsorContext(req, res, 'profile');
    if (!ctx) return;

    const schema = z.object({
      description: z.string().max(1500).optional(),
      industry: z.string().max(120).optional(),
      website: z.string().max(260).optional(),
      logoUrl: z.string().max(400).optional(),
      contactPhone: z.string().max(40).optional(),
      address: z.string().max(240).optional(),
      city: z.string().max(80).optional(),
      state: z.string().max(80).optional(),
      preferredDomains: z.array(z.string().max(80)).max(15).optional(),
      sponsorshipInterests: z.array(z.string().max(80)).max(15).optional(),
      budgetMinInr: z.number().finite().min(0).max(100_000_000).optional(),
      budgetMaxInr: z.number().finite().min(0).max(100_000_000).optional(),
      brandGuidelines: z.string().max(1500).optional(),
      brandColors: z.array(z.string().max(20)).max(6).optional(),
      socialLinks: z
        .object({
          linkedin: z.string().max(260).optional(),
          twitter: z.string().max(260).optional(),
          youtube: z.string().max(260).optional(),
          instagram: z.string().max(260).optional(),
        })
        .optional(),
      requestVerifiedChange: z
        .object({
          field: z.enum(['name', 'gstNumber']),
          requestedValue: z.string().min(2).max(120),
          reason: z.string().min(5).max(400),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
      return;
    }

    const { company } = ctx;
    if (parsed.data.description !== undefined) company.description = parsed.data.description.trim();
    if (parsed.data.industry !== undefined) company.industry = parsed.data.industry.trim();
    if (parsed.data.website !== undefined) company.website = sanitizeRef(parsed.data.website);
    if (parsed.data.logoUrl !== undefined) company.logoUrl = sanitizeRef(parsed.data.logoUrl);
    if (parsed.data.contactPhone !== undefined) company.contactPhone = parsed.data.contactPhone.trim();
    if (parsed.data.address !== undefined) company.address = parsed.data.address.trim();
    if (parsed.data.city !== undefined) company.city = parsed.data.city.trim();
    if (parsed.data.state !== undefined) company.state = parsed.data.state.trim();
    if (parsed.data.preferredDomains !== undefined) company.preferredDomains = parsed.data.preferredDomains;
    if (parsed.data.sponsorshipInterests !== undefined) company.sponsorshipInterests = parsed.data.sponsorshipInterests;
    if (parsed.data.budgetMinInr !== undefined) company.budgetMinInr = Math.round(parsed.data.budgetMinInr);
    if (parsed.data.budgetMaxInr !== undefined) company.budgetMaxInr = Math.round(parsed.data.budgetMaxInr);
    if (parsed.data.brandGuidelines !== undefined) company.brandGuidelines = parsed.data.brandGuidelines.trim();
    if (parsed.data.brandColors !== undefined) company.brandColors = parsed.data.brandColors;
    if (parsed.data.socialLinks !== undefined) {
      company.socialLinks = {
        linkedin: sanitizeRef(parsed.data.socialLinks.linkedin || ''),
        twitter: sanitizeRef(parsed.data.socialLinks.twitter || ''),
        youtube: sanitizeRef(parsed.data.socialLinks.youtube || ''),
        instagram: sanitizeRef(parsed.data.socialLinks.instagram || ''),
      };
    }

    // Verified legal fields (company name / GST) cannot be silently overwritten — queued for review
    if (parsed.data.requestVerifiedChange) {
      if (!Array.isArray(company.verificationRequestedChange)) {
        company.verificationRequestedChange = [];
      }
      company.verificationRequestedChange.unshift({
        field: parsed.data.requestVerifiedChange.field,
        requestedValue: parsed.data.requestVerifiedChange.requestedValue.trim(),
        reason: parsed.data.requestVerifiedChange.reason.trim(),
        status: 'pending',
        requestedAt: new Date().toISOString(),
      });
    }

    company.updatedAt = new Date().toISOString();
    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: ctx.rep.name,
      action: 'sponsor_company.updated',
      entityType: 'sponsorCompany',
      entityId: company.id,
      details: `Updated company profile settings for ${company.name}.`,
    });
    db.scheduleSave();
    res.json({ company });
  }
);
