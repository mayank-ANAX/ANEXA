import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  isSafeHttpUrl,
  rateLimit,
  recordAuditLog,
  requireAuth,
  requireRoles,
  toSafeUser,
  type AuthRequest,
} from '../auth.ts';
import {
  isGeminiConfigured,
  runHackathonAssistant,
  runProjectAnalysis,
  runTeamMatching,
} from '../ai.ts';
import { db } from '../db.ts';

export const ecosystemRouter = Router();

const aiLimiter = rateLimit(60_000, 15);

// --- AI SERVICES (Server-side Gemini Interactions API) ---
ecosystemRouter.get('/ai/status', requireAuth, (_req, res) => {
  res.json({ configured: isGeminiConfigured(), model: 'gemini-helium' });
});

ecosystemRouter.post('/ai/assistant', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    question: z.string().min(2).max(1000),
    hackathonId: z.string().optional(),
    history: z
      .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() }))
      .optional()
      .default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a question.' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'Gemini AI is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to enable the assistant.',
    });
    return;
  }

  try {
    const orgId = req.auth!.orgId;
    const org = db.data.organizations.find((o) => o.id === orgId);
    const hackathons = db.data.hackathons.filter(
      (h) =>
        h.organizationId === orgId &&
        h.status !== 'draft' &&
        (!parsed.data.hackathonId || h.id === parsed.data.hackathonId)
    );
    const roundsSummary = db.data.rounds
      .filter((r) => r.organizationId === orgId && (!parsed.data.hackathonId || r.hackathonId === parsed.data.hackathonId))
      .sort((a, b) => a.order - b.order)
      .map((r) => `${r.name} [${r.status}] (${r.startTime} → ${r.endTime}): ${r.description}`)
      .join('\n');
    const announcementsSummary = db.data.teams
      .filter((t) => t.organizationId === orgId && t.memberIds.includes(req.auth!.sub))
      .map((t) => `Your team "${t.name}": ${t.announcement}`)
      .join('\n');

    const answer = await runHackathonAssistant({
      question: parsed.data.question,
      history: parsed.data.history,
      hackathonContext: hackathons,
      roundsSummary,
      announcementsSummary,
      userRole: req.auth!.role,
      orgName: org?.name || 'ANEXA Organization',
    });

    res.json({ answer });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach AI service.';
    res.status(502).json({ error: `AI assistant error: ${msg}` });
  }
});

ecosystemRouter.post('/ai/team-match', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({ desiredTrack: z.string().max(80).optional().default('') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }
  const seeker = req.currentUser!;
  if (!seeker.consentProfileShare) {
    res.status(400).json({
      error: 'Please opt in to profile sharing consent before running AI team matching.',
    });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'Gemini AI is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to generate matches.',
    });
    return;
  }

  const orgMemberIds = new Set(
    db.data.memberships
      .filter((m) => m.organizationId === req.auth!.orgId && m.status === 'active')
      .map((m) => m.userId)
  );
  const candidates = db.data.users
    .filter(
      (u) =>
        u.id !== seeker.id &&
        orgMemberIds.has(u.id) &&
        u.openToTeamMatch &&
        u.consentProfileShare
    )
    .map(toSafeUser);

  if (candidates.length === 0) {
    res.json({ matches: [], note: 'No other consenting participants are currently open to matching.' });
    return;
  }

  try {
    const matches = await runTeamMatching({
      seeker: toSafeUser(seeker),
      candidates,
      desiredTrack: parsed.data.desiredTrack,
    });
    const enriched = matches.map((m) => ({
      ...m,
      profile: candidates.find((c) => c.id === m.candidateId) || null,
    }));
    res.json({ matches: enriched });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Matching error.';
    res.status(502).json({ error: `AI team matching failed: ${msg}` });
  }
});

ecosystemRouter.post(
  '/ai/analyze-project/:submissionId',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer', 'judge']),
  aiLimiter,
  async (req: AuthRequest, res) => {
    const sub = db.data.submissions.find(
      (s) => s.id === req.params.submissionId && s.organizationId === req.auth!.orgId
    );
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (!isGeminiConfigured()) {
      res.status(503).json({
        error: 'Gemini AI is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to generate project briefs.',
      });
      return;
    }
    try {
      const result = await runProjectAnalysis(sub);
      const analysis = {
        id: `aia_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: req.auth!.orgId,
        submissionId: sub.id,
        ...result,
        editedByJudge: false,
        generatedAt: new Date().toISOString(),
      };
      db.data.aiAnalyses = db.data.aiAnalyses.filter((a) => a.submissionId !== sub.id);
      db.data.aiAnalyses.push(analysis);
      db.scheduleSave();
      res.json({ analysis });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed.';
      res.status(502).json({ error: `AI analysis error: ${msg}` });
    }
  }
);

ecosystemRouter.patch(
  '/ai/analyses/:submissionId',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ summary: z.string().min(5).max(3000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Summary cannot be empty.' });
      return;
    }
    const analysis = db.data.aiAnalyses.find(
      (a) => a.submissionId === req.params.submissionId && a.organizationId === req.auth!.orgId
    );
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found.' });
      return;
    }
    analysis.summary = parsed.data.summary;
    analysis.editedByJudge = true;
    db.scheduleSave();
    res.json({ analysis });
  }
);

// --- CODING CHALLENGES (Safe external sandbox adapter — never executes untrusted code on host) ---
ecosystemRouter.get('/coding/challenges', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const list = db.data.challenges
    .filter((c) => c.organizationId === orgId)
    .map((c) => ({
      ...c,
      testCases: c.testCases.map((tc) => (tc.isHidden ? { id: tc.id, input: 'Hidden test case', expectedOutput: 'Hidden', isHidden: true } : tc)),
      attempts: db.data.codeAttempts.filter((a) => a.challengeId === c.id && a.userId === req.auth!.sub),
    }));
  res.json({
    sandboxConfigured: Boolean(process.env.CODE_EXECUTOR_URL),
    challenges: list,
  });
});

ecosystemRouter.post(
  '/coding/challenges',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      title: z.string().min(3).max(120),
      difficulty: z.enum(['easy', 'medium', 'hard']),
      languageOptions: z.array(z.string()).min(1),
      timeLimitMinutes: z.number().int().min(5).max(240),
      prompt: z.string().min(10).max(3000),
      starterCode: z.string().max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid challenge payload.' });
      return;
    }
    const ch = {
      id: `chg_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: req.auth!.orgId,
      ...parsed.data,
      testCases: [],
      createdAt: new Date().toISOString(),
    };
    db.data.challenges.unshift(ch);
    db.scheduleSave();
    res.status(201).json({ challenge: ch });
  }
);

ecosystemRouter.post('/coding/attempts', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    challengeId: z.string().min(1),
    language: z.string().min(1).max(30),
    code: z.string().min(1).max(15000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attempt submission.' });
    return;
  }
  const ch = db.data.challenges.find(
    (c) => c.id === parsed.data.challengeId && c.organizationId === req.auth!.orgId
  );
  if (!ch) {
    res.status(404).json({ error: 'Challenge not found.' });
    return;
  }
  const sandboxReady = Boolean(process.env.CODE_EXECUTOR_URL);
  const attempt = {
    id: `att_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: req.auth!.orgId,
    challengeId: ch.id,
    userId: req.auth!.sub,
    userName: req.currentUser!.name,
    language: parsed.data.language,
    code: parsed.data.code,
    status: sandboxReady ? ('awaiting_sandbox' as const) : ('saved_draft' as const),
    executionNote: sandboxReady
      ? 'Queued for execution on external isolated sandbox service.'
      : 'Saved safely without executing on the API server. Set CODE_EXECUTOR_URL to enable isolated test execution.',
    submittedAt: new Date().toISOString(),
  };
  db.data.codeAttempts.unshift(attempt);
  db.scheduleSave();
  res.status(201).json({ attempt, sandboxConfigured: sandboxReady });
});

// --- MENTORS ---
ecosystemRouter.get('/mentors', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const mentors = db.data.mentors.filter((m) => m.organizationId === orgId);
  const sessions = db.data.mentorSessions.filter((s) => s.organizationId === orgId);
  res.json({ mentors, sessions });
});

ecosystemRouter.post('/mentors/sessions', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    hackathonId: z.string().min(1),
    mentorId: z.string().min(1),
    teamId: z.string().min(1),
    topic: z.string().min(3).max(140),
    question: z.string().min(5).max(800),
    preferredSlot: z.string().min(2).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete the mentor request form.' });
    return;
  }
  const mentor = db.data.mentors.find(
    (m) => m.id === parsed.data.mentorId && m.organizationId === req.auth!.orgId
  );
  const team = db.data.teams.find(
    (t) => t.id === parsed.data.teamId && t.organizationId === req.auth!.orgId
  );
  if (!mentor || !team) {
    res.status(404).json({ error: 'Mentor or team not found.' });
    return;
  }
  const session = {
    id: `ms_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: req.auth!.orgId,
    hackathonId: parsed.data.hackathonId,
    mentorId: mentor.id,
    mentorName: mentor.name,
    teamId: team.id,
    teamName: team.name,
    requestedBy: req.currentUser!.name,
    topic: parsed.data.topic,
    question: parsed.data.question,
    preferredSlot: parsed.data.preferredSlot,
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
  };
  db.data.mentorSessions.unshift(session);
  db.scheduleSave();
  res.status(201).json({ session });
});

ecosystemRouter.patch(
  '/mentors/sessions/:id',
  requireAuth,
  requireRoles(['mentor', 'organizer', 'org_owner', 'org_admin']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      status: z.enum(['accepted', 'declined', 'completed']),
      feedback: z.string().max(1000).optional(),
      meetingUrl: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid session update.' });
      return;
    }
    const session = db.data.mentorSessions.find(
      (s) => s.id === req.params.id && s.organizationId === req.auth!.orgId
    );
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    const isStaff = ['organizer', 'org_owner', 'org_admin', 'super_admin'].includes(req.auth!.role);
    if (!isStaff) {
      const mentorProfile = db.data.mentors.find(
        (m) => m.id === session.mentorId && m.userId === req.auth!.sub && m.status !== 'inactive'
      );
      if (!mentorProfile) {
        res.status(403).json({ error: 'You can only update sessions assigned to your mentor profile.' });
        return;
      }
    }
    session.status = parsed.data.status;
    if (parsed.data.feedback !== undefined) session.feedback = parsed.data.feedback;
    session.updatedAt = new Date().toISOString();
    if (parsed.data.status === 'accepted' && !session.meetingUrl) {
      session.meetingUrl =
        parsed.data.meetingUrl && isSafeHttpUrl(parsed.data.meetingUrl)
          ? parsed.data.meetingUrl
          : `https://meet.jit.si/ANEXA-Mentor-${session.id}`;
    }
    db.scheduleSave();
    res.json({ session });
  }
);

// --- CERTIFICATES & DIGITAL PASSPORT ---
ecosystemRouter.get('/certificates', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const isStaff = ['super_admin', 'org_owner', 'org_admin', 'organizer'].includes(req.auth!.role);
  const certs = db.data.certificates.filter(
    (c) => c.organizationId === orgId && (isStaff || c.userId === req.auth!.sub)
  );
  res.json({ certificates: certs });
});

ecosystemRouter.post(
  '/certificates',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      recipientName: z.string().min(2).max(100),
      userId: z.string().min(1),
      teamName: z.string().min(1).max(100),
      awardTitle: z.string().min(2).max(140),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid certificate payload.' });
      return;
    }
    const org = db.data.organizations.find((o) => o.id === req.auth!.orgId);
    const hackathon = db.data.hackathons.find(
      (h) => h.id === parsed.data.hackathonId && h.organizationId === req.auth!.orgId
    );
    if (!org || !hackathon) {
      res.status(404).json({ error: 'Hackathon not found.' });
      return;
    }
    const code = `HS-${org.slug.slice(0, 3).toUpperCase()}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const cert = {
      id: `cert_${crypto.randomUUID().slice(0, 8)}`,
      certificateCode: code,
      organizationId: org.id,
      organizationName: org.name,
      hackathonId: hackathon.id,
      hackathonTitle: hackathon.title,
      userId: parsed.data.userId,
      recipientName: parsed.data.recipientName,
      teamName: parsed.data.teamName,
      awardTitle: parsed.data.awardTitle,
      issuedAt: new Date().toISOString(),
      publicVisible: true,
    };
    db.data.certificates.unshift(cert);
    recordAuditLog({
      organizationId: org.id,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: 'certificate.issued',
      entityType: 'certificate',
      entityId: cert.id,
      details: `Issued "${cert.awardTitle}" certificate (${cert.certificateCode}) to ${cert.recipientName}.`,
    });
    db.scheduleSave();
    res.status(201).json({ certificate: cert });
  }
);

ecosystemRouter.get('/passport/me', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  let passport = db.data.passports.find((p) => p.userId === user.id);
  if (!passport) {
    passport = {
      id: `psp_${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      verifiedEvents: 0,
      bio: '',
      badges: ['Verified Member'],
      publicSlug: user.id,
      showEmailPublicly: false,
    };
    db.data.passports.push(passport);
    db.scheduleSave();
  }
  const certificates = db.data.certificates.filter((c) => c.userId === user.id);
  const myTeams = db.data.teams.filter((t) => t.memberIds.includes(user.id));
  const projects = db.data.submissions.filter((s) => myTeams.some((t) => t.id === s.teamId));
  res.json({ passport, user: toSafeUser(user), certificates, projects });
});
