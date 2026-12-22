import crypto from 'crypto';
import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import {
  hashPassword,
  isSafeHttpUrl,
  rateLimit,
  recordAuditLog,
  requireAuth,
  toSafeUser,
  verifyPassword,
  type AuthRequest,
} from '../auth.ts';
import { isGeminiConfigured, runParticipantAssistant } from '../ai.ts';
import { db } from '../db.ts';
import { emitOrgEvent, emitPresentationRoomEvent, emitTeamEvent } from '../realtime.ts';
import {
  ACTIVE_PRESENTATION_STATES,
  buildParticipantPresentationSnapshot,
  getPresentationChatRoomId,
  getTeamPresentationRoom,
  isSafeMeetingUrl,
  isSubmissionLockedForTeam,
} from '../presentationHelpers.ts';
import { computeSubmissionSimilarity } from '../utils.ts';
import type { Hackathon, NotificationItem, ParticipantProject, Team } from '../types.ts';

export const participantRouter = Router();

const aiLimiter = rateLimit(60_000, 20);

function pushNotification(params: {
  organizationId: string;
  userId: string;
  title: string;
  body: string;
  category: NotificationItem['category'];
}) {
  db.data.notifications.unshift({
    id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: params.organizationId,
    userId: params.userId,
    title: params.title,
    body: params.body,
    category: params.category,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

function getParticipantHackathonIds(userId: string): Set<string> {
  const ids = new Set<string>();
  for (const r of db.data.registrations) {
    if (r.userId === userId && r.status !== 'withdrawn') {
      ids.add(r.hackathonId);
    }
  }
  for (const t of db.data.teams) {
    if (t.memberIds.includes(userId)) {
      ids.add(t.hackathonId);
    }
  }
  return ids;
}

function getUserTeamInHackathon(userId: string, hackathonId: string): Team | undefined {
  return db.data.teams.find((t) => t.hackathonId === hackathonId && t.memberIds.includes(userId));
}

function getMentorProfilesForUser(userId: string) {
  return db.data.mentors.filter((m) => m.userId === userId && m.status !== 'inactive');
}

function getMentorHackathonIds(userId: string): Set<string> {
  const ids = new Set<string>();
  for (const m of getMentorProfilesForUser(userId)) {
    if (Array.isArray(m.assignedHackathonIds)) {
      for (const hid of m.assignedHackathonIds) ids.add(hid);
    } else {
      for (const s of db.data.mentorSessions) {
        if (s.mentorId === m.id) ids.add(s.hackathonId);
      }
    }
  }
  return ids;
}

function isMentorForHackathon(userId: string, hackathonId: string): boolean {
  return getMentorHackathonIds(userId).has(hackathonId);
}

function getEventCapabilities(userId: string, hackathonId: string) {
  const reg = db.data.registrations.find(
    (r) => r.hackathonId === hackathonId && r.userId === userId && r.status !== 'withdrawn'
  );
  const team = getUserTeamInHackathon(userId, hackathonId);
  const isParticipant = Boolean(reg || team);
  const isTeamLeader = Boolean(team && team.leaderId === userId);
  const isMentor = isMentorForHackathon(userId, hackathonId);
  return { isParticipant, isTeamLeader, isMentor };
}

function getAllAuthorizedHackathonIds(userId: string): Set<string> {
  const ids = getParticipantHackathonIds(userId);
  for (const hid of getMentorHackathonIds(userId)) {
    ids.add(hid);
  }
  return ids;
}

function getEventRole(userId: string, hackathonId: string): 'team_leader' | 'mentor' | 'participant' {
  const caps = getEventCapabilities(userId, hackathonId);
  if (caps.isTeamLeader) return 'team_leader';
  if (caps.isMentor && !caps.isParticipant) return 'mentor';
  return 'participant';
}

function getOrBuildProject(team: Team, actorName: string): ParticipantProject {
  let proj = db.data.participantProjects.find(
    (p) => p.teamId === team.id && p.hackathonId === team.hackathonId
  );
  if (!proj) {
    const latestSub = db.data.submissions
      .filter((s) => s.teamId === team.id && s.hackathonId === team.hackathonId)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
    const now = new Date().toISOString();
    proj = {
      id: `proj_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: team.organizationId,
      hackathonId: team.hackathonId,
      teamId: team.id,
      title: latestSub?.title || `${team.name} Project`,
      description: latestSub?.summary || team.tagline || '',
      domain: team.track,
      techStack: latestSub?.techStack || [],
      githubUrl: latestSub?.githubUrl || '',
      demoUrl: latestSub?.demoUrl || '',
      docsUrl: latestSub?.documentationUrl || '',
      presentationUrl: latestSub?.presentationUrl || '',
      imageUrls: latestSub?.imageUrls || [],
      progressPct: latestSub ? 60 : 15,
      history: [
        {
          id: `ph_${crypto.randomUUID().slice(0, 6)}`,
          actor: actorName,
          summary: 'Initialized team project workspace.',
          createdAt: now,
        },
      ],
      updatedBy: actorName,
      updatedAt: now,
    };
    db.data.participantProjects.push(proj);
    db.scheduleSave();
  }
  return proj;
}

function getHackathonAnnouncements(hk: Hackathon) {
  return db.data.orgAnnouncements
    .filter((a) => {
      if (a.organizationId !== hk.organizationId || a.status !== 'sent') return false;
      if (a.audience === 'hackathon') return a.hackathonId === hk.id;
      return a.audience === 'all_org' || a.audience === 'participants';
    })
    .sort((a, b) => (b.sentAt || b.createdAt).localeCompare(a.sentAt || a.createdAt));
}

function computeEligibility(hk: Hackathon, userId: string) {
  const reasons: string[] = [];
  const now = Date.now();
  const regCount = db.data.registrations.filter(
    (r) => r.hackathonId === hk.id && r.status !== 'rejected' && r.status !== 'withdrawn'
  ).length;
  const alreadyRegistered = db.data.registrations.some(
    (r) => r.hackathonId === hk.id && r.userId === userId && r.status !== 'withdrawn'
  );
  const deadlinePassed = hk.registrationDeadline ? new Date(hk.registrationDeadline).getTime() < now : false;
  const isFull = hk.maxParticipants > 0 && regCount >= hk.maxParticipants;

  if (alreadyRegistered) reasons.push('Already registered');
  if (hk.status === 'draft') reasons.push('Not yet published');
  if (hk.status === 'completed') reasons.push('Event has completed');
  if (hk.status === 'judging') reasons.push('Registration closed (in judging)');
  if (hk.paused) reasons.push('Event temporarily paused by organizer');
  if (deadlinePassed) reasons.push('Registration deadline passed');
  if (isFull && !hk.eventSettings?.waitlistEnabled) reasons.push('Event capacity reached');

  const canWaitlist = !alreadyRegistered && isFull && Boolean(hk.eventSettings?.waitlistEnabled) && !deadlinePassed && ['published', 'live'].includes(hk.status);
  const eligible = reasons.length === 0 || canWaitlist;
  return { eligible, alreadyRegistered, deadlinePassed, isFull, canWaitlist, reasons, regCount };
}

function optionalSafeUrl(raw?: string): string | null {
  if (!raw || raw.trim() === '') return '';
  return isSafeHttpUrl(raw.trim()) ? raw.trim() : null;
}

function computeParticipantStatusLabel(hk: Hackathon, regStatus?: string, teamStatus?: string): string {
  if (regStatus === 'rejected') return 'rejected';
  if (regStatus === 'withdrawn') return 'withdrawn';
  if (regStatus === 'waitlisted') return 'waitlisted';
  if (regStatus === 'pending') return 'pending';
  if (hk.status === 'completed') return 'completed';
  if (teamStatus === 'finalist' || teamStatus === 'qualified') return 'shortlisted';
  if (hk.status === 'live' || hk.status === 'judging') return 'ongoing';
  return 'approved';
}

// Middleware: user must belong to this hackathon via registration, team membership, OR explicit mentor assignment
function requireEventMember(req: AuthRequest, res: Response, next: NextFunction): void {
  const hackathonId = req.params.hackathonId;
  const hk = db.data.hackathons.find((h) => h.id === hackathonId && h.status !== 'draft');
  if (!hk) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  const userId = req.auth!.sub;
  const caps = getEventCapabilities(userId, hackathonId);
  if (!caps.isParticipant && !caps.isMentor) {
    res.status(403).json({ error: 'You are not assigned to or registered for this hackathon workspace.' });
    return;
  }
  next();
}

// Middleware: competing participant / team member only (mentors cannot hijack teams or submit projects)
function requireEventParticipant(req: AuthRequest, res: Response, next: NextFunction): void {
  const hackathonId = req.params.hackathonId;
  const hk = db.data.hackathons.find((h) => h.id === hackathonId && h.status !== 'draft');
  if (!hk) {
    res.status(404).json({ error: 'Hackathon not found.' });
    return;
  }
  const caps = getEventCapabilities(req.auth!.sub, hackathonId);
  if (!caps.isParticipant) {
    res.status(403).json({ error: 'This action is restricted to registered participants of this hackathon.' });
    return;
  }
  next();
}

function requireSafeMemberCard(userId: string) {
  const u = db.data.users.find((x) => x.id === userId);
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    avatarInitials: u.avatarInitials,
    headline: u.headline,
    skills: u.skills,
    desiredRoles: u.desiredRoles,
    institution: u.institution || '',
    githubUrl: u.githubUrl || '',
    portfolioUrl: u.portfolioUrl || '',
  };
}

// All routes require authentication
participantRouter.use('/participant', requireAuth);

// =========================================================
// 1. DASHBOARD, SMART PRIORITY, CONTINUE & CALENDAR
// =========================================================
participantRouter.get('/participant/dashboard', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const user = req.currentUser!;
  const myHkIds = getAllAuthorizedHackathonIds(userId);
  const mentorHkIds = getMentorHackathonIds(userId);
  const myMentorProfiles = getMentorProfilesForUser(userId);
  const myMentorIds = new Set(myMentorProfiles.map((m) => m.id));
  const myHackathons = db.data.hackathons.filter((h) => myHkIds.has(h.id) && h.status !== 'draft');
  const myRegs = db.data.registrations.filter((r) => r.userId === userId && r.status !== 'withdrawn');
  const myTeams = db.data.teams.filter((t) => t.memberIds.includes(userId));
  const ledTeams = myTeams.filter((t) => t.leaderId === userId);
  const ledTeamIds = new Set(ledTeams.map((t) => t.id));
  const myTeamIds = new Set(myTeams.map((t) => t.id));
  const mySubmissions = db.data.submissions.filter((s) => myTeamIds.has(s.teamId));
  const myInvites = db.data.teamInvitations.filter(
    (i) =>
      i.status === 'pending' &&
      (i.inviteeId === userId || i.inviteeEmail.toLowerCase() === user.email.toLowerCase())
  );
  const myMilestones = db.data.projectMilestones.filter((m) => myTeamIds.has(m.teamId));
  const myReminders = db.data.participantReminders.filter((r) => r.userId === userId);
  const myMentorSessions = db.data.mentorSessions.filter((s) => myTeamIds.has(s.teamId));
  const myNotifications = db.data.notifications
    .filter((n) => n.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const readSet = new Set(
    db.data.announcementReads.filter((ar) => ar.userId === userId).map((ar) => ar.announcementId)
  );

  // Rounds across my hackathons
  const myRounds = db.data.rounds
    .filter((r) => myHkIds.has(r.hackathonId))
    .sort((a, b) => a.endTime.localeCompare(b.endTime));
  const currentRounds = myRounds
    .filter((r) => r.status === 'active')
    .map((r) => ({
      ...r,
      hackathonTitle: myHackathons.find((h) => h.id === r.hackathonId)?.title || r.hackathonId,
    }));

  // Announcements across my hackathons
  const recentAnnouncements = myHackathons
    .flatMap((hk) =>
      getHackathonAnnouncements(hk).map((a) => ({
        id: a.id,
        hackathonId: hk.id,
        hackathonTitle: hk.title,
        title: a.title,
        body: a.body,
        priority: a.audience === 'hackathon' ? 'high' : 'normal',
        createdAt: a.sentAt || a.createdAt,
        read: readSet.has(a.id),
      }))
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  // Upcoming workshops / mentor sessions / event schedule items
  const upcomingSessions = [
    ...db.data.eventScheduleItems
      .filter((s) => myHkIds.has(s.hackathonId) && s.status !== 'cancelled' && s.status !== 'completed' && s.type !== 'judge')
      .map((s) => ({
        id: s.id,
        hackathonId: s.hackathonId,
        hackathonTitle: myHackathons.find((h) => h.id === s.hackathonId)?.title || '',
        title: s.title,
        type: s.type,
        startTime: s.startTime,
        endTime: s.endTime,
        location: s.location,
        meetingUrl: s.meetingUrl || '',
        hostName: s.hostName,
      })),
    ...myMentorSessions
      .filter((s) => s.status === 'accepted' || s.status === 'pending')
      .map((s) => ({
        id: s.id,
        hackathonId: s.hackathonId,
        hackathonTitle: myHackathons.find((h) => h.id === s.hackathonId)?.title || '',
        title: `Mentor Session: ${s.topic}`,
        type: 'mentor' as const,
        startTime: s.createdAt,
        endTime: s.createdAt,
        location: s.preferredSlot,
        meetingUrl: s.meetingUrl || '',
        hostName: s.mentorName,
      })),
  ].slice(0, 8);

  // Smart Priority Actions (computed from live DB state)
  const smartPriorities: {
    id: string;
    priority: 'urgent' | 'high' | 'medium';
    category: string;
    title: string;
    description: string;
    hackathonId?: string;
    actionTab: string;
    workspaceModule?: string;
    dueAt?: string;
  }[] = [];

  for (const inv of myInvites) {
    smartPriorities.push({
      id: `prio_inv_${inv.id}`,
      priority: 'urgent',
      category: 'Team Invitation',
      title: `Respond to invite from ${inv.teamName}`,
      description: inv.message || 'You have a pending team invitation waiting for your response.',
      hackathonId: inv.hackathonId,
      actionTab: 'workspace',
      workspaceModule: 'team',
    });
  }

  for (const hk of myHackathons) {
    const team = myTeams.find((t) => t.hackathonId === hk.id);
    const reg = myRegs.find((r) => r.hackathonId === hk.id);
    if (reg?.status === 'approved' && !team && ['published', 'live'].includes(hk.status)) {
      smartPriorities.push({
        id: `prio_team_${hk.id}`,
        priority: 'high',
        category: 'Team Setup',
        title: `Join or create a team for ${hk.title}`,
        description: `Team size requirement: ${hk.minTeamSize}–${hk.maxTeamSize} members.`,
        hackathonId: hk.id,
        actionTab: 'workspace',
        workspaceModule: 'team',
      });
    }
    if (team && team.leaderId === userId) {
      const pendingJoinReqs = db.data.teamJoinRequests.filter(
        (jr) => jr.teamId === team.id && jr.status === 'pending'
      ).length;
      if (pendingJoinReqs > 0) {
        smartPriorities.push({
          id: `prio_jr_${team.id}`,
          priority: 'high',
          category: 'Team Leader Action',
          title: `Review ${pendingJoinReqs} join request${pendingJoinReqs > 1 ? 's' : ''} for ${team.name}`,
          description: 'Applicants are waiting for your approval as Team Leader.',
          hackathonId: hk.id,
          actionTab: 'workspace',
          workspaceModule: 'team',
        });
      }
    }
    const activeRound = myRounds.find((r) => r.hackathonId === hk.id && r.status === 'active');
    if (activeRound && team) {
      const hasSub = mySubmissions.some((s) => s.teamId === team.id && s.roundId === activeRound.id);
      if (!hasSub) {
        smartPriorities.push({
          id: `prio_sub_${activeRound.id}`,
          priority: 'urgent',
          category: 'Submission Due',
          title: `Upload submission for ${activeRound.name}`,
          description: `${hk.title} · Deadline soon`,
          hackathonId: hk.id,
          actionTab: 'workspace',
          workspaceModule: 'submissions',
          dueAt: activeRound.endTime,
        });
      }
    }
    const releasedFeedbackSub = mySubmissions.find(
      (s) => s.hackathonId === hk.id && s.feedbackReleased && s.releasedFeedback
    );
    if (releasedFeedbackSub) {
      smartPriorities.push({
        id: `prio_fb_${releasedFeedbackSub.id}`,
        priority: 'medium',
        category: 'Feedback Released',
        title: `Review feedback for ${releasedFeedbackSub.title}`,
        description: releasedFeedbackSub.releasedFeedback!.slice(0, 110),
        hackathonId: hk.id,
        actionTab: 'workspace',
        workspaceModule: 'submissions',
      });
    }
  }

  for (const m of myMilestones.filter((ms) => ms.status !== 'done').slice(0, 3)) {
    smartPriorities.push({
      id: `prio_ms_${m.id}`,
      priority: 'medium',
      category: 'Project Milestone',
      title: `Complete milestone: ${m.title}`,
      description: `Assigned to ${m.assigneeName} · Status: ${m.status.replace('_', ' ')}`,
      hackathonId: m.hackathonId,
      actionTab: 'workspace',
      workspaceModule: 'project',
      dueAt: m.dueDate,
    });
  }

  for (const a of recentAnnouncements.filter((x) => !x.read).slice(0, 2)) {
    smartPriorities.push({
      id: `prio_ann_${a.id}`,
      priority: a.priority === 'high' ? 'high' : 'medium',
      category: 'Announcement',
      title: `Read: ${a.title}`,
      description: a.hackathonTitle,
      hackathonId: a.hackathonId,
      actionTab: 'workspace',
      workspaceModule: 'announcements',
    });
  }

  const prioRank = { urgent: 0, high: 1, medium: 2 };
  smartPriorities.sort((a, b) => prioRank[a.priority] - prioRank[b.priority]);

  // Continue Where You Left Off
  const lastHk =
    myHackathons.find((h) => h.id === user.lastAccessedHackathonId) ||
    myHackathons.find((h) => h.status === 'live') ||
    myHackathons[0] ||
    null;

  let continueWhereLeftOff = null;
  if (lastHk) {
    const team = myTeams.find((t) => t.hackathonId === lastHk.id) || null;
    const activeRound = myRounds.find((r) => r.hackathonId === lastHk.id && r.status === 'active')
      || myRounds.find((r) => r.hackathonId === lastHk.id && r.status === 'upcoming')
      || null;
    const proj = team
      ? db.data.participantProjects.find((p) => p.teamId === team.id && p.hackathonId === lastHk.id)
      : null;
    const nextDeadline = activeRound?.endTime || lastHk.registrationDeadline || lastHk.endDate;
    const lastCaps = getEventCapabilities(userId, lastHk.id);
    continueWhereLeftOff = {
      hackathonId: lastHk.id,
      title: lastHk.title,
      organizationName: db.data.organizations.find((o) => o.id === lastHk.organizationId)?.name || '',
      bannerUrl: lastHk.bannerUrl,
      status: lastHk.status,
      eventRole: getEventRole(userId, lastHk.id),
      capabilities: lastCaps,
      teamName: team?.name || null,
      currentRound: activeRound?.name || 'Registration Stage',
      projectProgressPct: proj?.progressPct ?? (team ? 20 : 0),
      nextDeadline,
    };
  }

  // Upcoming deadlines
  const upcomingDeadlines = [
    ...myRounds
      .filter((r) => r.status !== 'completed')
      .map((r) => ({
        id: `dl_rnd_${r.id}`,
        title: r.name,
        hackathonId: r.hackathonId,
        hackathonTitle: myHackathons.find((h) => h.id === r.hackathonId)?.title || '',
        dueAt: r.endTime,
        type: 'round' as const,
      })),
    ...myHackathons
      .filter((h) => h.status === 'published' && h.registrationDeadline)
      .map((h) => ({
        id: `dl_reg_${h.id}`,
        title: 'Registration Deadline',
        hackathonId: h.id,
        hackathonTitle: h.title,
        dueAt: h.registrationDeadline,
        type: 'deadline' as const,
      })),
  ].sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  // Dashboard Calendar items
  const calendarEvents = [
    ...upcomingDeadlines.map((d) => ({
      id: d.id,
      title: `${d.title} — ${d.hackathonTitle}`,
      date: d.dueAt,
      category: d.type,
      hackathonId: d.hackathonId,
      completed: false,
    })),
    ...db.data.eventScheduleItems
      .filter((s) => myHkIds.has(s.hackathonId) && s.status !== 'cancelled' && s.type !== 'judge')
      .map((s) => ({
        id: `cal_sch_${s.id}`,
        title: s.title,
        date: s.startTime,
        category: s.type === 'workshop' ? 'workshop' : s.type === 'mentor' ? 'mentor' : 'round',
        hackathonId: s.hackathonId,
        completed: s.status === 'completed',
      })),
    ...myReminders.map((r) => ({
      id: `cal_rem_${r.id}`,
      reminderId: r.id,
      title: r.title,
      date: r.dueAt,
      category: r.category,
      hackathonId: r.hackathonId,
      completed: r.completed,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  // Recommended hackathons (unregistered, scored by skills/interests overlap)
  const userTokens = new Set(
    [...user.skills, ...user.interests, ...user.preferredTech].map((s) => s.toLowerCase())
  );
  const recommendedHackathons = db.data.hackathons
    .filter((h) => !myHkIds.has(h.id) && ['published', 'live'].includes(h.status) && !h.paused)
    .map((h) => {
      const text = `${h.title} ${h.tagline} ${h.description} ${h.tracks.join(' ')}`.toLowerCase();
      let score = 0;
      for (const tok of userTokens) {
        if (tok && text.includes(tok)) score += 1;
      }
      const org = db.data.organizations.find((o) => o.id === h.organizationId);
      const elig = computeEligibility(h, userId);
      return {
        ...h,
        organizationName: org?.name || 'ANEXA Org',
        matchScore: score,
        eligibility: elig,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 4);

  // Recent Activity from notifications + audit logs matching user or their teams
  const recentActivity = [
    ...myNotifications.slice(0, 6).map((n) => ({
      id: n.id,
      title: n.title,
      detail: n.body,
      category: n.category,
      createdAt: n.createdAt,
    })),
  ];

  // Overall project progress
  const projects = db.data.participantProjects.filter((p) => myTeamIds.has(p.teamId));
  const avgProgress = projects.length
    ? Math.round(projects.reduce((sum, p) => sum + p.progressPct, 0) / projects.length)
    : 0;

  // Mentor incoming requests summary (strictly from explicit MentorProfile assignments)
  const incomingMentorSessions = db.data.mentorSessions.filter(
    (s) => myMentorIds.has(s.mentorId) && mentorHkIds.has(s.hackathonId)
  );
  const mentorPendingSessions = incomingMentorSessions.filter((s) => s.status === 'pending');
  const mentorAcceptedSessions = incomingMentorSessions.filter((s) => s.status === 'accepted');
  const mentorCompletedSessions = incomingMentorSessions.filter((s) => s.status === 'completed');

  for (const ms of mentorPendingSessions.slice(0, 3)) {
    smartPriorities.unshift({
      id: `prio_mnt_req_${ms.id}`,
      priority: 'high',
      category: 'Mentor Action',
      title: `Review mentor request: ${ms.teamName}`,
      description: `${ms.topic} · Requested slot: ${ms.preferredSlot}`,
      hackathonId: ms.hackathonId,
      actionTab: 'mentorship',
    });
  }

  // Live presentation snapshots for all teams the user belongs to (same single queue record)
  const myPresentations = db.data.teams
    .filter((t) => myTeamIds.has(t.id) && (t.presentationRoomId || t.presentationStatus !== 'waiting'))
    .map((t) => buildParticipantPresentationSnapshot(t))
    .filter((p) => p.room !== null || p.presentationStatus !== 'waiting');

  for (const pres of myPresentations) {
    if (pres.presentationStatus === 'invited' || pres.presentationStatus === 'presenting') {
      smartPriorities.unshift({
        id: `prio_pres_live_${pres.teamId}`,
        priority: 'urgent',
        category: 'Live Presentation',
        title:
          pres.presentationStatus === 'invited'
            ? `You're invited to present: ${pres.teamName}`
            : `Live presentation active: ${pres.teamName}`,
        description: `${pres.room?.label || 'Judging Room'} · Join now to present to the judges.`,
        hackathonId: pres.hackathonId,
        actionTab: 'workspace',
        workspaceModule: 'rooms',
      });
    } else if (pres.isTurnApproaching) {
      smartPriorities.unshift({
        id: `prio_pres_next_${pres.teamId}`,
        priority: 'high',
        category: 'Turn Approaching',
        title: `Up next: ${pres.teamName} in ${pres.room?.label || 'Judging Room'}`,
        description: `Queue position #1 · Est. wait ${pres.estimatedWaitMinutes} min. Enter waiting room and check devices.`,
        hackathonId: pres.hackathonId,
        actionTab: 'workspace',
        workspaceModule: 'rooms',
      });
    }
  }

  const pendingJoinRequestsCount = db.data.teamJoinRequests.filter(
    (jr) => ledTeamIds.has(jr.teamId) && jr.status === 'pending'
  ).length;

  const hasParticipant = getParticipantHackathonIds(userId).size > 0;
  const hasTeamLeader = ledTeams.length > 0;
  const hasMentor = mentorHkIds.size > 0;

  res.json({
    presentations: myPresentations,
    capabilities: {
      hasParticipant,
      hasTeamLeader,
      hasMentor,
    },
    teamLeaderSummary: hasTeamLeader
      ? {
          ledTeamsCount: ledTeams.length,
          pendingJoinRequestsCount,
          ledTeams: ledTeams.map((t) => ({
            id: t.id,
            name: t.name,
            hackathonId: t.hackathonId,
            hackathonTitle: myHackathons.find((h) => h.id === t.hackathonId)?.title || t.hackathonId,
            memberCount: t.memberIds.length,
            status: t.status,
          })),
        }
      : null,
    mentorSummary: hasMentor
      ? {
          assignedHackathonsCount: mentorHkIds.size,
          pendingRequestsCount: mentorPendingSessions.length,
          acceptedSessionsCount: mentorAcceptedSessions.length,
          completedSessionsCount: mentorCompletedSessions.length,
          assignedHackathons: myHackathons
            .filter((h) => mentorHkIds.has(h.id))
            .map((h) => ({
              id: h.id,
              title: h.title,
              status: h.status,
              organizationName: db.data.organizations.find((o) => o.id === h.organizationId)?.name || '',
            })),
        }
      : null,
    metrics: {
      totalRegistered: myHackathons.length,
      activeHackathons: myHackathons.filter((h) => ['live', 'judging', 'published'].includes(h.status)).length,
      upcomingDeadlinesCount: upcomingDeadlines.length,
      teamMemberships: myTeams.length,
      teamInvitesCount: myInvites.length,
      pendingTasksCount: myMilestones.filter((m) => m.status !== 'done').length + myReminders.filter((r) => !r.completed).length,
      submissionsCount: mySubmissions.length,
      avgProjectProgress: avgProgress,
      unreadNotifications: myNotifications.filter((n) => !n.read).length,
      certificatesCount: db.data.certificates.filter((c) => c.userId === userId).length,
    },
    smartPriorities: smartPriorities.slice(0, 8),
    continueWhereLeftOff,
    currentRounds,
    upcomingDeadlines: upcomingDeadlines.slice(0, 6),
    recentAnnouncements,
    upcomingSessions,
    recentActivity,
    calendarEvents,
    reminders: myReminders.sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    recommendedHackathons,
    activeWorkspaces: myHackathons.map((hk) => {
      const team = myTeams.find((t) => t.hackathonId === hk.id);
      return {
        id: hk.id,
        title: hk.title,
        status: hk.status,
        organizationName: db.data.organizations.find((o) => o.id === hk.organizationId)?.name || '',
        eventRole: getEventRole(userId, hk.id),
        capabilities: getEventCapabilities(userId, hk.id),
        teamName: team?.name || null,
      };
    }),
  });
});

// Reminders CRUD
participantRouter.post('/participant/reminders', (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().min(2).max(140),
    dueAt: z.string().min(4),
    category: z.enum(['deadline', 'round', 'workshop', 'mentor', 'task']).default('task'),
    hackathonId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid reminder title and date.' });
    return;
  }
  const rem = {
    id: `rem_${crypto.randomUUID().slice(0, 8)}`,
    userId: req.auth!.sub,
    hackathonId: parsed.data.hackathonId,
    title: parsed.data.title.trim(),
    dueAt: parsed.data.dueAt,
    category: parsed.data.category,
    completed: false,
    createdAt: new Date().toISOString(),
  };
  db.data.participantReminders.unshift(rem);
  db.scheduleSave();
  res.status(201).json({ reminder: rem });
});

participantRouter.patch('/participant/reminders/:id', (req: AuthRequest, res) => {
  const rem = db.data.participantReminders.find(
    (r) => r.id === req.params.id && r.userId === req.auth!.sub
  );
  if (!rem) {
    res.status(404).json({ error: 'Reminder not found.' });
    return;
  }
  const parsed = z.object({ completed: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update.' });
    return;
  }
  rem.completed = parsed.data.completed;
  db.scheduleSave();
  res.json({ reminder: rem });
});

participantRouter.delete('/participant/reminders/:id', (req: AuthRequest, res) => {
  const idx = db.data.participantReminders.findIndex(
    (r) => r.id === req.params.id && r.userId === req.auth!.sub
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Reminder not found.' });
    return;
  }
  db.data.participantReminders.splice(idx, 1);
  db.scheduleSave();
  res.json({ ok: true });
});

// =========================================================
// 2. HACKATHON DISCOVERY & REGISTRATION
// =========================================================
participantRouter.get('/participant/hackathons/discover', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const q = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';
  const mode = typeof req.query.mode === 'string' ? req.query.mode : 'all';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const domain = typeof req.query.domain === 'string' ? req.query.domain.toLowerCase().trim() : '';
  const tech = typeof req.query.tech === 'string' ? req.query.tech.toLowerCase().trim() : '';
  const eligibleOnly = req.query.eligibleOnly === 'true';

  const list = db.data.hackathons
    .filter((h) => h.status !== 'draft' && (h.eventSettings?.visibility || 'public') === 'public')
    .map((h) => {
      const org = db.data.organizations.find((o) => o.id === h.organizationId);
      const reg = db.data.registrations.find(
        (r) => r.hackathonId === h.id && r.userId === userId && r.status !== 'withdrawn'
      );
      const team = getUserTeamInHackathon(userId, h.id);
      const elig = computeEligibility(h, userId);
      const rounds = db.data.rounds
        .filter((r) => r.hackathonId === h.id)
        .sort((a, b) => a.order - b.order)
        .map((r) => ({
          id: r.id,
          name: r.name,
          type: r.type,
          status: r.status,
          startTime: r.startTime,
          endTime: r.endTime,
        }));
      return {
        ...h,
        organizationName: org?.name || 'ANEXA Organization',
        organizationType: org?.type || 'independent',
        organizerContactName: h.eventSettings?.organizerContactName || 'Event Organizer',
        organizerContactEmail: h.eventSettings?.organizerContactEmail || org?.contactEmail || '',
        rounds,
        registrationStatus: reg?.status || null,
        selectionStatus: team?.status || null,
        eligibilityCheck: elig,
        eventRole: team && team.leaderId === userId ? 'team_leader' : reg ? 'participant' : null,
      };
    })
    .filter((h) => {
      if (mode && mode !== 'all' && h.mode !== mode) return false;
      if (status && status !== 'all' && h.status !== status) return false;
      if (domain && !h.tracks.some((t) => t.toLowerCase().includes(domain)) && !h.description.toLowerCase().includes(domain)) return false;
      if (tech && !`${h.title} ${h.description} ${h.tracks.join(' ')} ${h.problemStatements.map((p) => p.description).join(' ')}`.toLowerCase().includes(tech)) return false;
      if (q && !`${h.title} ${h.tagline} ${h.description} ${h.organizationName} ${h.tracks.join(' ')}`.toLowerCase().includes(q)) return false;
      if (eligibleOnly && !h.eligibilityCheck.eligible) return false;
      return true;
    });

  res.json({ hackathons: list });
});

participantRouter.post('/participant/hackathons/:hackathonId/register', (req: AuthRequest, res) => {
  const schema = z.object({
    institution: z.string().min(2).max(140),
    trackPreference: z.string().min(1).max(100),
    skills: z.array(z.string().max(40)).max(20).optional().default([]),
    eligibilityNote: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required registration fields.' });
    return;
  }
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId && h.status !== 'draft');
  if (!hk) {
    res.status(404).json({ error: 'Hackathon not found or not published.' });
    return;
  }
  const elig = computeEligibility(hk, req.auth!.sub);
  if (elig.alreadyRegistered) {
    res.status(409).json({ error: 'You are already registered for this hackathon.' });
    return;
  }
  if (!elig.eligible) {
    res.status(400).json({ error: elig.reasons[0] || 'You do not meet the registration requirements for this event.' });
    return;
  }

  const autoApprove = hk.registrationConfig?.autoApprove !== false;
  const regStatus = elig.canWaitlist ? 'waitlisted' : autoApprove ? 'approved' : 'pending';
  const now = new Date().toISOString();

  const reg = {
    id: `reg_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hk.organizationId,
    hackathonId: hk.id,
    userId: req.auth!.sub,
    userName: req.currentUser!.name,
    userEmail: req.currentUser!.email,
    institution: parsed.data.institution.trim(),
    trackPreference: parsed.data.trackPreference.trim(),
    skills: parsed.data.skills.length ? parsed.data.skills : req.currentUser!.skills,
    eligibilityNote: parsed.data.eligibilityNote.trim(),
    status: regStatus as 'approved' | 'pending' | 'waitlisted',
    registeredAt: now,
  };
  db.data.registrations.unshift(reg);

  // Ensure unified account has a participant membership in the hosting organization without overwriting higher/existing roles
  const hasMembership = db.data.memberships.some(
    (m) => m.userId === req.auth!.sub && m.organizationId === hk.organizationId
  );
  if (!hasMembership) {
    db.data.memberships.push({
      id: `mem_${crypto.randomUUID().slice(0, 8)}`,
      userId: req.auth!.sub,
      organizationId: hk.organizationId,
      role: 'participant',
      status: 'active',
      createdAt: now,
    });
  }

  pushNotification({
    organizationId: hk.organizationId,
    userId: req.auth!.sub,
    title: `Registration ${regStatus === 'approved' ? 'Confirmed' : regStatus === 'waitlisted' ? 'Waitlisted' : 'Received'}`,
    body: `Your registration for ${hk.title} is currently ${regStatus}.`,
    category: 'system',
  });
  recordAuditLog({
    organizationId: hk.organizationId,
    actorId: req.auth!.sub,
    actorName: req.currentUser!.name,
    action: 'participant.registered',
    entityType: 'registration',
    entityId: reg.id,
    details: `Registered for "${hk.title}" (status: ${regStatus}, track: ${reg.trackPreference}).`,
  });
  db.scheduleSave();
  emitOrgEvent(hk.organizationId, 'registration:created', reg);
  res.status(201).json({ registration: reg });
});

// =========================================================
// 3. MY HACKATHONS (MULTI-HACKATHON ISOLATED LIST)
// =========================================================
participantRouter.get('/participant/capabilities', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const participantHackathonIds = Array.from(getParticipantHackathonIds(userId));
  const ledHackathonIds = Array.from(
    new Set(db.data.teams.filter((t) => t.leaderId === userId).map((t) => t.hackathonId))
  );
  const mentorHackathonIds = Array.from(getMentorHackathonIds(userId));
  res.json({
    hasParticipant: participantHackathonIds.length > 0,
    hasTeamLeader: ledHackathonIds.length > 0,
    hasMentor: mentorHackathonIds.length > 0,
    participantHackathonIds,
    ledHackathonIds,
    mentorHackathonIds,
  });
});

participantRouter.get('/participant/my-hackathons', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const myHkIds = getAllAuthorizedHackathonIds(userId);
  const readSet = new Set(
    db.data.announcementReads.filter((ar) => ar.userId === userId).map((ar) => ar.announcementId)
  );

  const items = db.data.hackathons
    .filter((h) => myHkIds.has(h.id) && h.status !== 'draft')
    .map((hk) => {
      const org = db.data.organizations.find((o) => o.id === hk.organizationId);
      const reg = db.data.registrations.find(
        (r) => r.hackathonId === hk.id && r.userId === userId && r.status !== 'withdrawn'
      );
      const team = getUserTeamInHackathon(userId, hk.id);
      const rounds = db.data.rounds
        .filter((r) => r.hackathonId === hk.id)
        .sort((a, b) => a.order - b.order);
      const activeRound = rounds.find((r) => r.status === 'active') || rounds.find((r) => r.status === 'upcoming') || null;
      const submissionsCount = team
        ? db.data.submissions.filter((s) => s.hackathonId === hk.id && s.teamId === team.id).length
        : 0;
      const unreadAnnouncements = getHackathonAnnouncements(hk).filter((a) => !readSet.has(a.id)).length;
      const capabilities = getEventCapabilities(userId, hk.id);
      const eventRole = getEventRole(userId, hk.id);

      return {
        hackathonId: hk.id,
        organizationId: hk.organizationId,
        organizationName: org?.name || 'ANEXA Org',
        title: hk.title,
        tagline: hk.tagline,
        bannerUrl: hk.bannerUrl,
        mode: hk.mode,
        eventStatus: hk.status,
        startDate: hk.startDate,
        endDate: hk.endDate,
        registrationDeadline: hk.registrationDeadline,
        registrationStatus: reg?.status || (capabilities.isMentor ? 'mentor_assigned' : 'approved'),
        trackPreference: reg?.trackPreference || team?.track || (capabilities.isMentor ? 'Mentor Assignment' : ''),
        displayStatus:
          !capabilities.isParticipant && capabilities.isMentor
            ? hk.status === 'completed'
              ? 'completed'
              : 'ongoing'
            : computeParticipantStatusLabel(hk, reg?.status, team?.status),
        eventRole,
        capabilities,
        team: team
          ? {
              id: team.id,
              name: team.name,
              track: team.track,
              status: team.status,
              memberCount: team.memberIds.length,
              isLeader: team.leaderId === userId,
            }
          : null,
        currentRound: activeRound ? { id: activeRound.id, name: activeRound.name, endTime: activeRound.endTime, status: activeRound.status } : null,
        nextDeadline: activeRound?.endTime || hk.registrationDeadline || hk.endDate,
        submissionsCount,
        unreadAnnouncements,
        presentation: team ? buildParticipantPresentationSnapshot(team) : null,
      };
    });

  res.json({ hackathons: items });
});

participantRouter.post('/participant/my-hackathons/:hackathonId/touch', requireEventMember, (req: AuthRequest, res) => {
  req.currentUser!.lastAccessedHackathonId = req.params.hackathonId;
  db.scheduleSave();
  res.json({ ok: true, lastAccessedHackathonId: req.params.hackathonId });
});

// =========================================================
// 4. INDIVIDUAL HACKATHON WORKSPACE (STRICT ISOLATION)
// =========================================================

// A. Overview
participantRouter.get('/participant/events/:hackathonId/overview', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const org = db.data.organizations.find((o) => o.id === hk.organizationId);
  const reg = db.data.registrations.find((r) => r.hackathonId === hk.id && r.userId === userId && r.status !== 'withdrawn');
  const team = getUserTeamInHackathon(userId, hk.id);
  const rounds = db.data.rounds.filter((r) => r.hackathonId === hk.id).sort((a, b) => a.order - b.order);
  const currentRound = rounds.find((r) => r.status === 'active') || rounds.find((r) => r.status === 'upcoming') || rounds[rounds.length - 1] || null;
  const project = team ? db.data.participantProjects.find((p) => p.teamId === team.id && p.hackathonId === hk.id) : null;
  const announcements = getHackathonAnnouncements(hk).slice(0, 3);
  const upcomingSessions = db.data.eventScheduleItems
    .filter((s) => s.hackathonId === hk.id && s.status !== 'cancelled' && s.type !== 'judge')
    .slice(0, 4);
  const submissions = team ? db.data.submissions.filter((s) => s.hackathonId === hk.id && s.teamId === team.id) : [];

  const capabilities = getEventCapabilities(userId, hk.id);
  res.json({
    hackathon: hk,
    organization: org ? { id: org.id, name: org.name, type: org.type, contactEmail: org.contactEmail } : null,
    registration: reg || null,
    eventRole: getEventRole(userId, hk.id),
    capabilities,
    displayStatus:
      !capabilities.isParticipant && capabilities.isMentor
        ? hk.status === 'completed'
          ? 'completed'
          : 'ongoing'
        : computeParticipantStatusLabel(hk, reg?.status, team?.status),
    team: team
      ? {
          id: team.id,
          name: team.name,
          track: team.track,
          status: team.status,
          leaderId: team.leaderId,
          memberCount: team.memberIds.length,
          maxTeamSize: hk.maxTeamSize,
          isLeader: team.leaderId === userId,
        }
      : null,
    currentRound,
    nextDeadline: currentRound?.endTime || hk.registrationDeadline || hk.endDate,
    project: project ? { title: project.title, progressPct: project.progressPct, updatedAt: project.updatedAt } : null,
    submissionsCount: submissions.length,
    latestAnnouncements: announcements,
    upcomingSessions,
    organizerContact: {
      name: hk.eventSettings?.organizerContactName || 'Event Organizer',
      email: hk.eventSettings?.organizerContactEmail || org?.contactEmail || '',
    },
  });
});

// B. Announcements
participantRouter.get('/participant/events/:hackathonId/announcements', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const readSet = new Set(
    db.data.announcementReads.filter((ar) => ar.userId === userId).map((ar) => ar.announcementId)
  );
  const team = getUserTeamInHackathon(userId, hk.id);
  const official = getHackathonAnnouncements(hk).map((a) => ({
    id: a.id,
    source: 'organizer',
    title: a.title,
    body: a.body,
    priority: a.audience === 'hackathon' ? 'high' : 'normal',
    pinned: a.audience === 'hackathon',
    createdBy: a.createdBy,
    createdAt: a.sentAt || a.createdAt,
    read: readSet.has(a.id),
  }));
  if (team && team.announcement) {
    const teamAnnId = `team_ann_${team.id}`;
    official.push({
      id: teamAnnId,
      source: 'team',
      title: `Team Room Update — ${team.name}`,
      body: team.announcement,
      priority: 'normal',
      pinned: false,
      createdBy: 'Team Workspace',
      createdAt: team.createdAt,
      read: readSet.has(teamAnnId),
    });
  }
  official.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
  res.json({ announcements: official });
});

participantRouter.post('/participant/events/:hackathonId/announcements/:annId/read', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const annId = req.params.annId;
  if (!db.data.announcementReads.some((r) => r.userId === userId && r.announcementId === annId)) {
    db.data.announcementReads.push({ userId, announcementId: annId, readAt: new Date().toISOString() });
    db.scheduleSave();
  }
  res.json({ ok: true });
});

// C. Rounds & Timeline (respects unreleased future-round material gating)
participantRouter.get('/participant/events/:hackathonId/rounds', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  const rounds = db.data.rounds
    .filter((r) => r.hackathonId === hk.id)
    .sort((a, b) => a.order - b.order)
    .map((r) => {
      const released = r.materialsReleased !== false || r.status !== 'upcoming';
      const sub = team ? db.data.submissions.find((s) => s.teamId === team.id && s.roundId === r.id) : null;
      return {
        id: r.id,
        name: r.name,
        order: r.order,
        type: r.type,
        status: r.status,
        startTime: r.startTime,
        endTime: r.endTime,
        description: released ? r.description : 'Detailed instructions will be released by the organizer when this round opens.',
        materialsReleased: released,
        deliverables: released ? r.deliverables || [] : [],
        eligibilityNote: released ? r.eligibilityNote || 'All approved teams are eligible.' : 'Pending release',
        submissionInstructions: released ? r.submissionInstructions || '' : '',
        evaluationCriteria:
          released && r.evaluationCriteriaVisible !== false ? hk.judgingCriteria : null,
        submitted: Boolean(sub),
        submissionStatus: sub?.status || null,
        qualificationStatus: team?.status || null,
      };
    });
  res.json({ rounds });
});

// D. Team Workspace (Event-Specific Automatic Leader & Leadership Transfer)
participantRouter.get('/participant/events/:hackathonId/team', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const myTeam = getUserTeamInHackathon(userId, hk.id);

  // Sanitized browseable teams in this hackathon (NO private emails, chats, or submissions!)
  const openTeams = db.data.teams
    .filter((t) => t.hackathonId === hk.id && t.id !== myTeam?.id)
    .map((t) => {
      const leader = db.data.users.find((u) => u.id === t.leaderId);
      const hasPendingRequest = db.data.teamJoinRequests.some(
        (jr) => jr.teamId === t.id && jr.userId === userId && jr.status === 'pending'
      );
      return {
        id: t.id,
        name: t.name,
        tagline: t.tagline || '',
        track: t.track,
        status: t.status,
        leaderName: leader?.name || 'Team Leader',
        memberCount: t.memberIds.length,
        maxTeamSize: hk.maxTeamSize,
        isOpenToJoin: Boolean(t.isOpenToJoin) && t.memberIds.length < hk.maxTeamSize,
        hasPendingRequest,
      };
    });

  const myInvites = db.data.teamInvitations
    .filter(
      (i) =>
        i.hackathonId === hk.id &&
        (i.inviteeId === userId ||
          i.inviteeEmail.toLowerCase() === req.currentUser!.email.toLowerCase() ||
          (myTeam && i.teamId === myTeam.id))
    )
    .map((i) => ({
      ...i,
      canRespond:
        i.status === 'pending' &&
        (i.inviteeId === userId || i.inviteeEmail.toLowerCase() === req.currentUser!.email.toLowerCase()),
    }));

  const myJoinRequests = db.data.teamJoinRequests.filter(
    (jr) => jr.hackathonId === hk.id && jr.userId === userId
  );

  const incomingJoinRequests =
    myTeam && myTeam.leaderId === userId
      ? db.data.teamJoinRequests.filter((jr) => jr.teamId === myTeam.id)
      : [];

  res.json({
    hackathonRules: {
      minTeamSize: hk.minTeamSize,
      maxTeamSize: hk.maxTeamSize,
      allowTeamCreation: hk.eventSettings?.allowTeamCreation !== false,
      allowTeamJoins: hk.eventSettings?.allowTeamJoins !== false,
      tracks: hk.tracks,
      problemStatements: hk.problemStatements,
    },
    eventRole: myTeam && myTeam.leaderId === userId ? 'team_leader' : 'participant',
    myTeam: myTeam
      ? {
          ...myTeam,
          isLeader: myTeam.leaderId === userId,
          members: myTeam.memberIds.map((id) => requireSafeMemberCard(id)).filter(Boolean),
        }
      : null,
    invitations: myInvites,
    myJoinRequests,
    incomingJoinRequests,
    openTeams,
    presentation: myTeam ? buildParticipantPresentationSnapshot(myTeam) : null,
  });
});

participantRouter.post('/participant/events/:hackathonId/team', requireEventParticipant, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  if (hk.eventSettings?.allowTeamCreation === false) {
    res.status(403).json({ error: 'Participant-created teams are disabled for this hackathon.' });
    return;
  }
  if (getUserTeamInHackathon(userId, hk.id)) {
    res.status(409).json({ error: 'You already belong to a team in this hackathon.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(80),
    tagline: z.string().max(160).optional().default(''),
    track: z.string().min(1).max(80),
    problemStatementId: z.string().optional(),
    isOpenToJoin: z.boolean().optional().default(true),
    logoUrl: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team details.' });
    return;
  }
  const safeLogo = optionalSafeUrl(parsed.data.logoUrl);
  if (safeLogo === null) {
    res.status(400).json({ error: 'Logo URL must start with http:// or https://.' });
    return;
  }

  const team: Team = {
    id: `tm_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hk.organizationId,
    hackathonId: hk.id,
    name: parsed.data.name.trim(),
    tagline: parsed.data.tagline.trim(),
    leaderId: userId, // Mandatory automatic Team Leader assignment for this hackathon only
    memberIds: [userId],
    track: parsed.data.track,
    problemStatementId: parsed.data.problemStatementId || undefined,
    status: 'forming',
    presentationStatus: 'waiting',
    queueOrder: db.data.teams.filter((t) => t.hackathonId === hk.id).length + 1,
    announcement: `Welcome to ${parsed.data.name.trim()}. Share links, plan milestones, and collaborate here.`,
    logoUrl: safeLogo,
    isOpenToJoin: parsed.data.isOpenToJoin,
    sharedResources: [],
    createdAt: new Date().toISOString(),
  };
  db.data.teams.unshift(team);
  const reg = db.data.registrations.find((r) => r.hackathonId === hk.id && r.userId === userId);
  if (reg) reg.teamId = team.id;

  pushNotification({
    organizationId: hk.organizationId,
    userId,
    title: `Team Created: ${team.name}`,
    body: `You are automatically assigned as Team Leader for ${team.name} in ${hk.title}.`,
    category: 'team',
  });
  recordAuditLog({
    organizationId: hk.organizationId,
    actorId: userId,
    actorName: req.currentUser!.name,
    action: 'team.created_auto_leader',
    entityType: 'team',
    entityId: team.id,
    details: `${req.currentUser!.name} created "${team.name}" in "${hk.title}" and became Team Leader.`,
  });
  db.scheduleSave();
  emitOrgEvent(hk.organizationId, 'team:created', team);
  res.status(201).json({ team, eventRole: 'team_leader' });
});

participantRouter.patch('/participant/events/:hackathonId/team/:teamId', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const team = db.data.teams.find(
    (t) => t.id === req.params.teamId && t.hackathonId === req.params.hackathonId
  );
  if (!team) {
    res.status(404).json({ error: 'Team not found in this hackathon.' });
    return;
  }
  if (team.leaderId !== userId) {
    res.status(403).json({ error: 'Only the current Team Leader can edit team details.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(80).optional(),
    tagline: z.string().max(160).optional(),
    track: z.string().min(1).max(80).optional(),
    problemStatementId: z.string().optional(),
    announcement: z.string().max(500).optional(),
    isOpenToJoin: z.boolean().optional(),
    logoUrl: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid team update payload.' });
    return;
  }
  if (parsed.data.logoUrl !== undefined) {
    const safeLogo = optionalSafeUrl(parsed.data.logoUrl);
    if (safeLogo === null) {
      res.status(400).json({ error: 'Logo URL must use http or https.' });
      return;
    }
    team.logoUrl = safeLogo;
  }
  if (parsed.data.name !== undefined) team.name = parsed.data.name.trim();
  if (parsed.data.tagline !== undefined) team.tagline = parsed.data.tagline.trim();
  if (parsed.data.track !== undefined) team.track = parsed.data.track;
  if (parsed.data.problemStatementId !== undefined) team.problemStatementId = parsed.data.problemStatementId || undefined;
  if (parsed.data.announcement !== undefined) team.announcement = parsed.data.announcement.trim();
  if (parsed.data.isOpenToJoin !== undefined) team.isOpenToJoin = parsed.data.isOpenToJoin;

  db.scheduleSave();
  res.json({ team });
});

participantRouter.post('/participant/events/:hackathonId/team/:teamId/invite', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = db.data.teams.find((t) => t.id === req.params.teamId && t.hackathonId === hk.id);
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  if (team.leaderId !== userId) {
    res.status(403).json({ error: 'Only the current Team Leader can invite members.' });
    return;
  }
  if (team.memberIds.length >= hk.maxTeamSize) {
    res.status(400).json({ error: `Team has reached the maximum size of ${hk.maxTeamSize}.` });
    return;
  }
  const parsed = z.object({ inviteeEmail: z.string().email(), message: z.string().max(300).optional().default('') }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const email = parsed.data.inviteeEmail.toLowerCase();
  const targetUser = db.data.users.find((u) => u.email.toLowerCase() === email);
  const invite = {
    id: `inv_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hk.organizationId,
    hackathonId: hk.id,
    teamId: team.id,
    teamName: team.name,
    inviterId: userId,
    inviteeId: targetUser?.id || '',
    inviteeEmail: email,
    message: parsed.data.message.trim(),
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
  };
  db.data.teamInvitations.unshift(invite);
  if (targetUser) {
    pushNotification({
      organizationId: hk.organizationId,
      userId: targetUser.id,
      title: `Team Invitation: ${team.name}`,
      body: `${req.currentUser!.name} invited you to join ${team.name} for ${hk.title}.`,
      category: 'team',
    });
  }
  db.scheduleSave();
  res.status(201).json({ invitation: invite });
});

participantRouter.post('/participant/events/:hackathonId/team/invitations/:inviteId/respond', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const parsed = z.object({ decision: z.enum(['accepted', 'declined']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  const invite = db.data.teamInvitations.find(
    (i) =>
      i.id === req.params.inviteId &&
      i.hackathonId === hk.id &&
      i.status === 'pending' &&
      (i.inviteeId === userId || i.inviteeEmail.toLowerCase() === req.currentUser!.email.toLowerCase())
  );
  if (!invite) {
    res.status(404).json({ error: 'Pending invitation not found.' });
    return;
  }
  if (parsed.data.decision === 'accepted') {
    if (getUserTeamInHackathon(userId, hk.id)) {
      res.status(409).json({ error: 'You already belong to a team in this hackathon. Leave your current team first.' });
      return;
    }
    const team = db.data.teams.find((t) => t.id === invite.teamId && t.hackathonId === hk.id);
    if (!team) {
      res.status(404).json({ error: 'Team no longer exists.' });
      return;
    }
    if (team.memberIds.length >= hk.maxTeamSize) {
      res.status(400).json({ error: `Team is full (max ${hk.maxTeamSize} members).` });
      return;
    }
    team.memberIds.push(userId);
    if (team.memberIds.length >= hk.minTeamSize && team.status === 'forming') team.status = 'active';
    const reg = db.data.registrations.find((r) => r.hackathonId === hk.id && r.userId === userId);
    if (reg) reg.teamId = team.id;
    pushNotification({
      organizationId: hk.organizationId,
      userId: team.leaderId,
      title: `Invitation Accepted: ${team.name}`,
      body: `${req.currentUser!.name} joined ${team.name}.`,
      category: 'team',
    });
    recordAuditLog({
      organizationId: hk.organizationId,
      actorId: userId,
      actorName: req.currentUser!.name,
      action: 'team.invite_accepted',
      entityType: 'team',
      entityId: team.id,
      details: `${req.currentUser!.name} joined "${team.name}" in "${hk.title}".`,
    });
  }
  invite.status = parsed.data.decision;
  db.scheduleSave();
  res.json({ invitation: invite });
});

participantRouter.post('/participant/events/:hackathonId/team/:teamId/join-requests', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  if (hk.eventSettings?.allowTeamJoins === false) {
    res.status(403).json({ error: 'Team joining is currently disabled for this hackathon.' });
    return;
  }
  if (getUserTeamInHackathon(userId, hk.id)) {
    res.status(409).json({ error: 'You already belong to a team in this hackathon.' });
    return;
  }
  const team = db.data.teams.find((t) => t.id === req.params.teamId && t.hackathonId === hk.id);
  if (!team || !team.isOpenToJoin || team.memberIds.length >= hk.maxTeamSize) {
    res.status(400).json({ error: 'This team is not currently accepting join requests.' });
    return;
  }
  const dup = db.data.teamJoinRequests.find(
    (jr) => jr.teamId === team.id && jr.userId === userId && jr.status === 'pending'
  );
  if (dup) {
    res.status(409).json({ error: 'You already have a pending join request for this team.' });
    return;
  }
  const parsed = z.object({ message: z.string().min(4).max(400) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please include a short note introducing your skills.' });
    return;
  }
  const jr = {
    id: `tjr_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hk.organizationId,
    hackathonId: hk.id,
    teamId: team.id,
    teamName: team.name,
    userId,
    userName: req.currentUser!.name,
    userEmail: req.currentUser!.email,
    message: parsed.data.message.trim(),
    skills: req.currentUser!.skills,
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
  };
  db.data.teamJoinRequests.unshift(jr);
  pushNotification({
    organizationId: hk.organizationId,
    userId: team.leaderId,
    title: `Join Request: ${team.name}`,
    body: `${jr.userName} requested to join ${team.name}.`,
    category: 'team',
  });
  db.scheduleSave();
  res.status(201).json({ joinRequest: jr });
});

participantRouter.patch('/participant/events/:hackathonId/team/:teamId/join-requests/:reqId', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = db.data.teams.find((t) => t.id === req.params.teamId && t.hackathonId === hk.id);
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  if (team.leaderId !== userId) {
    res.status(403).json({ error: 'Only the current Team Leader can review join requests.' });
    return;
  }
  const jr = db.data.teamJoinRequests.find((x) => x.id === req.params.reqId && x.teamId === team.id);
  if (!jr || jr.status !== 'pending') {
    res.status(404).json({ error: 'Pending join request not found.' });
    return;
  }
  const parsed = z.object({ decision: z.enum(['approved', 'rejected']), reviewNote: z.string().max(240).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  if (parsed.data.decision === 'approved') {
    if (team.memberIds.length >= hk.maxTeamSize) {
      res.status(400).json({ error: `Team is already full (max ${hk.maxTeamSize}).` });
      return;
    }
    if (getUserTeamInHackathon(jr.userId, hk.id)) {
      res.status(409).json({ error: 'Applicant already joined another team in this hackathon.' });
      return;
    }
    team.memberIds.push(jr.userId);
    if (team.memberIds.length >= hk.minTeamSize && team.status === 'forming') team.status = 'active';
    const reg = db.data.registrations.find((r) => r.hackathonId === hk.id && r.userId === jr.userId);
    if (reg) reg.teamId = team.id;
  }
  jr.status = parsed.data.decision;
  jr.reviewNote = parsed.data.reviewNote?.trim();
  jr.reviewedBy = req.currentUser!.name;
  jr.reviewedAt = new Date().toISOString();
  pushNotification({
    organizationId: hk.organizationId,
    userId: jr.userId,
    title: `Join Request ${parsed.data.decision === 'approved' ? 'Approved' : 'Declined'}: ${team.name}`,
    body: `${team.name} ${parsed.data.decision} your request to join.`,
    category: 'team',
  });
  recordAuditLog({
    organizationId: hk.organizationId,
    actorId: userId,
    actorName: req.currentUser!.name,
    action: `team.join_request_${parsed.data.decision}`,
    entityType: 'team',
    entityId: team.id,
    details: `${parsed.data.decision} join request from ${jr.userName} for "${team.name}".`,
  });
  db.scheduleSave();
  res.json({ joinRequest: jr });
});

participantRouter.delete('/participant/events/:hackathonId/team/:teamId/members/:memberId', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const targetMemberId = req.params.memberId;
  const team = db.data.teams.find(
    (t) => t.id === req.params.teamId && t.hackathonId === req.params.hackathonId
  );
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  const isSelf = targetMemberId === userId;
  const isLeader = team.leaderId === userId;
  if (!isLeader && !isSelf) {
    res.status(403).json({ error: 'Only the Team Leader can remove other members.' });
    return;
  }
  if (targetMemberId === team.leaderId) {
    res.status(400).json({ error: 'Transfer Team Leadership to another member before leaving the team.' });
    return;
  }
  if (!team.memberIds.includes(targetMemberId)) {
    res.status(404).json({ error: 'Member not found in this team.' });
    return;
  }
  team.memberIds = team.memberIds.filter((id) => id !== targetMemberId);
  const reg = db.data.registrations.find((r) => r.hackathonId === team.hackathonId && r.userId === targetMemberId);
  if (reg && reg.teamId === team.id) reg.teamId = undefined;
  recordAuditLog({
    organizationId: team.organizationId,
    actorId: userId,
    actorName: req.currentUser!.name,
    action: isSelf ? 'team.member_left' : 'team.member_removed',
    entityType: 'team',
    entityId: team.id,
    details: `${isSelf ? 'Member left' : 'Team Leader removed member'} (${targetMemberId}) from "${team.name}".`,
  });
  db.scheduleSave();
  res.json({ team });
});

participantRouter.post('/participant/events/:hackathonId/team/:teamId/transfer-leadership', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = db.data.teams.find((t) => t.id === req.params.teamId && t.hackathonId === hk.id);
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return;
  }
  if (team.leaderId !== userId) {
    res.status(403).json({ error: 'Only the current Team Leader can transfer leadership.' });
    return;
  }
  const parsed = z.object({ newLeaderId: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select an eligible team member.' });
    return;
  }
  const nextId = parsed.data.newLeaderId;
  if (nextId === userId) {
    res.status(400).json({ error: 'You are already the Team Leader.' });
    return;
  }
  if (!team.memberIds.includes(nextId)) {
    res.status(400).json({ error: 'Leadership can only be transferred to an active member of this team.' });
    return;
  }
  const nextLeader = db.data.users.find((u) => u.id === nextId);
  if (!nextLeader) {
    res.status(404).json({ error: 'Selected member account not found.' });
    return;
  }
  team.leaderId = nextId;
  pushNotification({
    organizationId: hk.organizationId,
    userId: nextId,
    title: `Team Leadership Transferred: ${team.name}`,
    body: `${req.currentUser!.name} transferred Team Leader permissions for ${team.name} (${hk.title}) to you.`,
    category: 'team',
  });
  pushNotification({
    organizationId: hk.organizationId,
    userId,
    title: `Leadership Updated: ${team.name}`,
    body: `You transferred Team Leader permissions for ${team.name} to ${nextLeader.name}.`,
    category: 'team',
  });
  recordAuditLog({
    organizationId: hk.organizationId,
    actorId: userId,
    actorName: req.currentUser!.name,
    action: 'team.leadership_transferred',
    entityType: 'team',
    entityId: team.id,
    details: `Leadership of "${team.name}" in "${hk.title}" transferred from ${req.currentUser!.name} to ${nextLeader.name}.`,
  });
  db.scheduleSave();
  res.json({ team, eventRole: 'participant', newLeaderId: nextId, newLeaderName: nextLeader.name });
});

// E. Project Workspace & Milestones (Team Members Only)
participantRouter.get('/participant/events/:hackathonId/project', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const team = getUserTeamInHackathon(userId, req.params.hackathonId);
  if (!team) {
    res.json({ team: null, project: null, milestones: [] });
    return;
  }
  const project = getOrBuildProject(team, req.currentUser!.name);
  const milestones = db.data.projectMilestones
    .filter((m) => m.teamId === team.id && m.hackathonId === team.hackathonId)
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  res.json({
    team: { id: team.id, name: team.name, track: team.track, isLeader: team.leaderId === userId },
    project,
    milestones,
  });
});

participantRouter.patch('/participant/events/:hackathonId/project', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const team = getUserTeamInHackathon(userId, req.params.hackathonId);
  if (!team) {
    res.status(403).json({ error: 'Join or create a team before editing a project workspace.' });
    return;
  }
  const schema = z.object({
    title: z.string().min(2).max(140).optional(),
    description: z.string().max(2500).optional(),
    domain: z.string().max(80).optional(),
    techStack: z.array(z.string().max(40)).max(25).optional(),
    githubUrl: z.string().optional(),
    demoUrl: z.string().optional(),
    docsUrl: z.string().optional(),
    presentationUrl: z.string().optional(),
    imageUrls: z.array(z.string()).max(6).optional(),
    progressPct: z.number().int().min(0).max(100).optional(),
    updateSummary: z.string().max(240).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project update.' });
    return;
  }
  const project = getOrBuildProject(team, req.currentUser!.name);
  const urlFields: Array<'githubUrl' | 'demoUrl' | 'docsUrl' | 'presentationUrl'> = [
    'githubUrl', 'demoUrl', 'docsUrl', 'presentationUrl',
  ];
  for (const field of urlFields) {
    if (parsed.data[field] !== undefined) {
      const safe = optionalSafeUrl(parsed.data[field]);
      if (safe === null) {
        res.status(400).json({ error: `${field} must start with http:// or https://.` });
        return;
      }
      project[field] = safe;
    }
  }
  if (parsed.data.imageUrls !== undefined) {
    const cleanImgs = parsed.data.imageUrls
      .map((u) => u.trim())
      .filter((u) => u.startsWith('/') || isSafeHttpUrl(u));
    project.imageUrls = cleanImgs;
  }
  if (parsed.data.title !== undefined) project.title = parsed.data.title.trim();
  if (parsed.data.description !== undefined) project.description = parsed.data.description.trim();
  if (parsed.data.domain !== undefined) project.domain = parsed.data.domain.trim();
  if (parsed.data.techStack !== undefined) project.techStack = parsed.data.techStack.map((s) => s.trim()).filter(Boolean);
  if (parsed.data.progressPct !== undefined) project.progressPct = parsed.data.progressPct;
  const now = new Date().toISOString();
  project.updatedBy = req.currentUser!.name;
  project.updatedAt = now;
  project.history.unshift({
    id: `ph_${crypto.randomUUID().slice(0, 6)}`,
    actor: req.currentUser!.name,
    summary: parsed.data.updateSummary?.trim() || 'Updated project workspace details.',
    createdAt: now,
  });
  if (project.history.length > 25) project.history = project.history.slice(0, 25);
  db.scheduleSave();
  res.json({ project });
});

participantRouter.post('/participant/events/:hackathonId/project/milestones', requireEventMember, (req: AuthRequest, res) => {
  const team = getUserTeamInHackathon(req.auth!.sub, req.params.hackathonId);
  if (!team) {
    res.status(403).json({ error: 'Join or create a team first.' });
    return;
  }
  const schema = z.object({
    title: z.string().min(2).max(120),
    description: z.string().max(500).optional().default(''),
    assigneeName: z.string().max(80).optional().default(''),
    dueDate: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a milestone title.' });
    return;
  }
  const now = new Date().toISOString();
  const ms = {
    id: `pm_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: team.organizationId,
    hackathonId: team.hackathonId,
    teamId: team.id,
    title: parsed.data.title.trim(),
    description: parsed.data.description.trim(),
    assigneeName: parsed.data.assigneeName.trim() || req.currentUser!.name,
    dueDate: parsed.data.dueDate || undefined,
    status: 'todo' as const,
    createdBy: req.currentUser!.name,
    createdAt: now,
    updatedAt: now,
  };
  db.data.projectMilestones.push(ms);
  db.scheduleSave();
  res.status(201).json({ milestone: ms });
});

participantRouter.patch('/participant/events/:hackathonId/project/milestones/:mid', requireEventMember, (req: AuthRequest, res) => {
  const team = getUserTeamInHackathon(req.auth!.sub, req.params.hackathonId);
  if (!team) {
    res.status(403).json({ error: 'No team found for this hackathon.' });
    return;
  }
  const ms = db.data.projectMilestones.find((m) => m.id === req.params.mid && m.teamId === team.id);
  if (!ms) {
    res.status(404).json({ error: 'Milestone not found.' });
    return;
  }
  const parsed = z.object({ status: z.enum(['todo', 'in_progress', 'done']).optional(), title: z.string().min(2).max(120).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid milestone update.' });
    return;
  }
  if (parsed.data.status) ms.status = parsed.data.status;
  if (parsed.data.title) ms.title = parsed.data.title.trim();
  ms.updatedAt = new Date().toISOString();
  db.scheduleSave();
  res.json({ milestone: ms });
});

participantRouter.delete('/participant/events/:hackathonId/project/milestones/:mid', requireEventMember, (req: AuthRequest, res) => {
  const team = getUserTeamInHackathon(req.auth!.sub, req.params.hackathonId);
  if (!team) {
    res.status(403).json({ error: 'No team found for this hackathon.' });
    return;
  }
  const idx = db.data.projectMilestones.findIndex((m) => m.id === req.params.mid && m.teamId === team.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Milestone not found.' });
    return;
  }
  db.data.projectMilestones.splice(idx, 1);
  db.scheduleSave();
  res.json({ ok: true });
});

// F. Submissions Management (Backend Deadline & Resubmission Enforcement; Never leaks confidential judge notes)
participantRouter.get('/participant/events/:hackathonId/submissions', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  const rounds = db.data.rounds.filter((r) => r.hackathonId === hk.id).sort((a, b) => a.order - b.order);
  const config = hk.submissionConfig || {
    requiredFields: ['title', 'summary', 'githubUrl', 'demoUrl'],
    allowResubmission: true,
    allowLateSubmissions: false,
    maxFileSizeMb: 25,
  };
  const submissions = team
    ? db.data.submissions
        .filter((s) => s.hackathonId === hk.id && s.teamId === team.id)
        .map((s) => ({
          id: s.id,
          roundId: s.roundId,
          teamId: s.teamId,
          teamName: s.teamName,
          title: s.title,
          summary: s.summary,
          problemStatement: s.problemStatement,
          solution: s.solution,
          techStack: s.techStack,
          githubUrl: s.githubUrl,
          demoUrl: s.demoUrl,
          documentName: s.documentName,
          documentText: s.documentText,
          documentationUrl: s.documentationUrl || '',
          presentationUrl: s.presentationUrl || '',
          isLate: Boolean(s.isLate),
          version: s.version,
          status: s.status,
          submittedAt: s.submittedAt,
          // Strictly hide confidential judge feedback unless explicitly released
          feedbackReleased: Boolean(s.feedbackReleased),
          releasedFeedback: s.feedbackReleased ? s.releasedFeedback || '' : '',
          versions: db.data.submissionVersions
            .filter((v) => v.submissionId === s.id)
            .sort((a, b) => b.version - a.version),
        }))
    : [];

  res.json({
    team: team ? { id: team.id, name: team.name } : null,
    config,
    rounds,
    submissions,
    readOnlyLock: team ? isSubmissionLockedForTeam(team) : { locked: false, reason: '' },
    presentation: team ? buildParticipantPresentationSnapshot(team) : null,
  });
});

participantRouter.post('/participant/events/:hackathonId/submissions', requireEventParticipant, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(userId, hk.id);
  if (!team) {
    res.status(403).json({ error: 'Create or join a team before submitting a project.' });
    return;
  }
  const lock = isSubmissionLockedForTeam(team);
  if (lock.locked) {
    res.status(403).json({ error: lock.reason || 'Official submissions are read-only during judging.' });
    return;
  }
  const config = hk.submissionConfig || {
    requiredFields: ['title', 'summary'],
    allowResubmission: true,
    allowLateSubmissions: false,
    maxFileSizeMb: 25,
  };
  const schema = z.object({
    roundId: z.string().min(1),
    title: z.string().min(3).max(140),
    summary: z.string().min(10).max(800),
    problemStatement: z.string().min(5).max(1500),
    solution: z.string().min(5).max(2500),
    techStack: z.array(z.string()).min(1),
    githubUrl: z.string().optional().default(''),
    demoUrl: z.string().optional().default(''),
    documentationUrl: z.string().optional().default(''),
    presentationUrl: z.string().optional().default(''),
    documentName: z.string().max(120).optional().default('project-documentation.pdf'),
    documentText: z.string().max(5000).optional().default(''),
    note: z.string().max(300).optional().default('Submitted via Participant Portal'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid submission fields.' });
    return;
  }
  const d = parsed.data;
  const round = db.data.rounds.find((r) => r.id === d.roundId && r.hackathonId === hk.id);
  if (!round) {
    res.status(404).json({ error: 'Selected round does not belong to this hackathon.' });
    return;
  }
  if (round.status === 'upcoming' && round.materialsReleased === false) {
    res.status(400).json({ error: 'This round is not yet open for submissions.' });
    return;
  }
  const isLate = round.endTime ? new Date(round.endTime).getTime() < Date.now() : false;
  if (isLate && !config.allowLateSubmissions) {
    res.status(400).json({ error: 'The submission deadline for this round has passed and late submissions are disabled.' });
    return;
  }

  for (const field of ['githubUrl', 'demoUrl', 'documentationUrl', 'presentationUrl'] as const) {
    const safe = optionalSafeUrl(d[field]);
    if (safe === null) {
      res.status(400).json({ error: `${field} must start with http:// or https://.` });
      return;
    }
    d[field] = safe;
  }

  let sub = db.data.submissions.find((s) => s.teamId === team.id && s.roundId === round.id);
  if (sub && !config.allowResubmission) {
    res.status(400).json({ error: 'Resubmissions are disabled by the organizer for this hackathon.' });
    return;
  }
  const now = new Date().toISOString();
  if (sub) {
    sub.title = d.title.trim();
    sub.summary = d.summary.trim();
    sub.problemStatement = d.problemStatement.trim();
    sub.solution = d.solution.trim();
    sub.techStack = d.techStack.map((t) => t.trim()).filter(Boolean);
    sub.githubUrl = d.githubUrl;
    sub.demoUrl = d.demoUrl;
    sub.documentationUrl = d.documentationUrl;
    sub.presentationUrl = d.presentationUrl;
    sub.documentName = d.documentName;
    sub.documentText = d.documentText;
    sub.isLate = isLate;
    sub.version += 1;
    sub.status = 'submitted';
    sub.submittedAt = now;
  } else {
    sub = {
      id: `sub_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: hk.organizationId,
      hackathonId: hk.id,
      roundId: round.id,
      teamId: team.id,
      teamName: team.name,
      title: d.title.trim(),
      summary: d.summary.trim(),
      problemStatement: d.problemStatement.trim(),
      solution: d.solution.trim(),
      techStack: d.techStack.map((t) => t.trim()).filter(Boolean),
      githubUrl: d.githubUrl,
      demoUrl: d.demoUrl,
      documentationUrl: d.documentationUrl,
      presentationUrl: d.presentationUrl,
      documentName: d.documentName,
      documentText: d.documentText,
      isLate,
      version: 1,
      status: 'submitted',
      submittedAt: now,
      integrityFlags: { similarityScore: 0, status: 'clear', checkedAt: now },
    };
    db.data.submissions.unshift(sub);
  }

  const peers = db.data.submissions.filter((s) => s.hackathonId === hk.id);
  const sim = computeSubmissionSimilarity(sub, peers);
  sub.integrityFlags = {
    ...sim,
    status: sim.similarityScore >= 28 ? 'needs_review' : 'clear',
    checkedAt: now,
  };
  db.data.submissionVersions.unshift({
    id: `sv_${crypto.randomUUID().slice(0, 8)}`,
    submissionId: sub.id,
    organizationId: hk.organizationId,
    version: sub.version,
    title: sub.title,
    githubUrl: sub.githubUrl,
    note: d.note.trim(),
    createdBy: req.currentUser!.name,
    createdAt: now,
  });

  // Sync project workspace
  const proj = getOrBuildProject(team, req.currentUser!.name);
  proj.title = sub.title;
  if (sub.githubUrl) proj.githubUrl = sub.githubUrl;
  if (sub.demoUrl) proj.demoUrl = sub.demoUrl;
  if (sub.documentationUrl) proj.docsUrl = sub.documentationUrl;
  if (sub.presentationUrl) proj.presentationUrl = sub.presentationUrl;
  proj.progressPct = Math.max(proj.progressPct, 85);
  proj.updatedAt = now;
  proj.updatedBy = req.currentUser!.name;

  pushNotification({
    organizationId: hk.organizationId,
    userId,
    title: `Submission Received (v${sub.version})`,
    body: `"${sub.title}" was submitted for ${round.name}${isLate ? ' (marked late).' : '.'}`,
    category: 'submission',
  });
  recordAuditLog({
    organizationId: hk.organizationId,
    actorId: userId,
    actorName: req.currentUser!.name,
    action: sub.version > 1 ? 'submission.resubmitted' : 'submission.created',
    entityType: 'submission',
    entityId: sub.id,
    details: `${team.name} submitted "${sub.title}" v${sub.version} for "${round.name}".`,
  });
  db.scheduleSave();
  emitOrgEvent(hk.organizationId, 'submission:created', sub);
  res.status(201).json({
    submission: sub,
    receipt: {
      submissionId: sub.id,
      version: sub.version,
      submittedAt: now,
      isLate,
      roundName: round.name,
    },
  });
});

// G. Mentorship
participantRouter.get('/participant/events/:hackathonId/mentorship', requireEventMember, (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(userId, hk.id);
  const myMentorProfiles = getMentorProfilesForUser(userId);
  const myMentorIds = new Set(myMentorProfiles.map((m) => m.id));
  const isMentorHere = isMentorForHackathon(userId, hk.id);
  const mentors = db.data.mentors.filter(
    (m) =>
      m.organizationId === hk.organizationId &&
      m.status !== 'inactive' &&
      (!Array.isArray(m.assignedHackathonIds) || m.assignedHackathonIds.includes(hk.id))
  );
  const sessions = team
    ? db.data.mentorSessions.filter((s) => s.hackathonId === hk.id && s.teamId === team.id)
    : [];
  const incomingRequests = isMentorHere
    ? db.data.mentorSessions.filter((s) => s.hackathonId === hk.id && myMentorIds.has(s.mentorId))
    : [];
  const resources = db.data.orgDocuments.filter(
    (d) =>
      d.organizationId === hk.organizationId &&
      d.visibility === 'public' &&
      (!d.hackathonId || d.hackathonId === hk.id)
  );
  res.json({
    mentorshipEnabled: hk.eventSettings?.mentorshipEnabled !== false,
    isMentorForEvent: isMentorHere,
    team: team ? { id: team.id, name: team.name } : null,
    mentors,
    sessions,
    incomingRequests,
    resources,
  });
});

participantRouter.post('/participant/events/:hackathonId/mentorship/requests', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  if (hk.eventSettings?.mentorshipEnabled === false) {
    res.status(403).json({ error: 'Mentorship requests are disabled for this hackathon.' });
    return;
  }
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  if (!team) {
    res.status(403).json({ error: 'Join or create a team before requesting a mentor session.' });
    return;
  }
  const schema = z.object({
    mentorId: z.string().min(1),
    topic: z.string().min(3).max(140),
    question: z.string().min(5).max(800),
    preferredSlot: z.string().min(2).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete the mentor request details.' });
    return;
  }
  const mentor = db.data.mentors.find(
    (m) => m.id === parsed.data.mentorId && m.organizationId === hk.organizationId
  );
  if (!mentor) {
    res.status(404).json({ error: 'Mentor not found for this hackathon.' });
    return;
  }
  const session = {
    id: `ms_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hk.organizationId,
    hackathonId: hk.id,
    mentorId: mentor.id,
    mentorName: mentor.name,
    teamId: team.id,
    teamName: team.name,
    requestedBy: req.currentUser!.name,
    topic: parsed.data.topic.trim(),
    question: parsed.data.question.trim(),
    preferredSlot: parsed.data.preferredSlot.trim(),
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
  };
  db.data.mentorSessions.unshift(session);
  pushNotification({
    organizationId: hk.organizationId,
    userId: req.auth!.sub,
    title: `Mentor Request Sent: ${mentor.name}`,
    body: `Requested "${session.topic}" (${session.preferredSlot}).`,
    category: 'mentor',
  });
  db.scheduleSave();
  res.status(201).json({ session });
});

// H. Virtual Rooms, Live Presentations & Team Chat (Strict Membership, Queue & Access Scope Checks)
participantRouter.get('/participant/presentations', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const list = db.data.teams
    .filter((t) => t.memberIds.includes(userId))
    .map((t) => buildParticipantPresentationSnapshot(t))
    .filter((p) => p.room !== null || p.presentationStatus !== 'waiting');
  res.json({ presentations: list });
});

participantRouter.get('/participant/events/:hackathonId/presentation', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  if (!team) {
    res.json({ presentation: null, message: 'Join or create a team to receive a live presentation assignment.' });
    return;
  }
  res.json({ presentation: buildParticipantPresentationSnapshot(team) });
});

participantRouter.post('/participant/events/:hackathonId/presentation/join-waiting-room', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  if (!team) {
    res.status(403).json({ error: 'You must belong to an authorized team in this hackathon to enter the waiting room.' });
    return;
  }
  const snap = buildParticipantPresentationSnapshot(team);
  if (!snap.room || !snap.canEnterWaitingRoom) {
    res.status(403).json({ error: 'Your team does not have an active waiting room assignment for this hackathon.' });
    return;
  }
  recordAuditLog({
    organizationId: hk.organizationId,
    actorId: req.auth!.sub,
    actorName: req.currentUser?.name || req.auth!.email,
    action: 'presentation.waiting_room_entered',
    entityType: 'team',
    entityId: team.id,
    details: `${req.currentUser?.name || req.auth!.email} entered waiting room for ${team.name} (${snap.room.label}).`,
  });
  emitPresentationRoomEvent(snap.room.id, 'presentation:presence', {
    roomId: snap.room.id,
    teamId: team.id,
    teamName: team.name,
    userName: req.currentUser?.name || req.auth!.email,
    state: 'waiting_room',
    at: new Date().toISOString(),
  });
  res.json({ ok: true, presentation: snap });
});

participantRouter.post('/participant/events/:hackathonId/presentation/join-live', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  if (!team) {
    res.status(403).json({ error: 'You must belong to the invited team to join this live presentation room.' });
    return;
  }
  const room = getTeamPresentationRoom(team);
  if (!room || room.status === 'cancelled') {
    res.status(404).json({ error: 'No active judging room is assigned to your team.' });
    return;
  }
  if (!ACTIVE_PRESENTATION_STATES.has(team.presentationStatus)) {
    res.status(403).json({
      error: 'Admission denied: wait in the waiting room until the judge or organizer invites your team.',
    });
    return;
  }
  const validUrl = isSafeMeetingUrl(room.url);
  if (!validUrl) {
    res.status(409).json({
      error: 'Live meeting provider is not configured for this judging room. Contact the Event Organizer.',
    });
    return;
  }
  recordAuditLog({
    organizationId: hk.organizationId,
    actorId: req.auth!.sub,
    actorName: req.currentUser?.name || req.auth!.email,
    action: 'presentation.live_room_joined',
    entityType: 'team',
    entityId: team.id,
    details: `${req.currentUser?.name || req.auth!.email} joined live judging room ${room.roomLabel || room.title} for ${team.name}.`,
  });
  emitPresentationRoomEvent(room.id, 'presentation:presence', {
    roomId: room.id,
    teamId: team.id,
    teamName: team.name,
    userName: req.currentUser?.name || req.auth!.email,
    state: 'live_room',
    at: new Date().toISOString(),
  });
  res.json({
    ok: true,
    meetingUrl: validUrl,
    provider: room.provider,
    roomLabel: room.roomLabel || room.title,
    chatEnabled: room.chatEnabled !== false,
    presentation: buildParticipantPresentationSnapshot(team),
  });
});

participantRouter.get('/participant/events/:hackathonId/presentation/chat', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  if (!team) {
    res.status(403).json({ error: 'Team membership is required to view presentation chat.' });
    return;
  }
  const room = getTeamPresentationRoom(team);
  if (!room) {
    res.json({ messages: [], chatEnabled: false });
    return;
  }
  if (!ACTIVE_PRESENTATION_STATES.has(team.presentationStatus)) {
    res.status(403).json({ error: 'Presentation chat unlocks only after your team is invited into the room.' });
    return;
  }
  const chatRoomId = getPresentationChatRoomId(room.id, team.id);
  const messages = db.data.chatMessages
    .filter((m) => m.organizationId === hk.organizationId && m.roomId === chatRoomId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  res.json({ messages, chatEnabled: room.chatEnabled !== false });
});

participantRouter.post('/participant/events/:hackathonId/presentation/chat', requireEventMember, (req: AuthRequest, res) => {
  const parsed = z.object({ content: z.string().min(1).max(1200) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  if (!team) {
    res.status(403).json({ error: 'Team membership is required to send presentation chat messages.' });
    return;
  }
  const room = getTeamPresentationRoom(team);
  if (!room) {
    res.status(404).json({ error: 'No judging room assigned to your team.' });
    return;
  }
  if (!ACTIVE_PRESENTATION_STATES.has(team.presentationStatus)) {
    res.status(403).json({ error: 'You can message the judging room only after your team is invited.' });
    return;
  }
  if (room.chatEnabled === false) {
    res.status(403).json({ error: 'Chat is disabled for this judging room.' });
    return;
  }
  const chatRoomId = getPresentationChatRoomId(room.id, team.id);
  const msg = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hk.organizationId,
    roomType: 'team' as const,
    roomId: chatRoomId,
    senderId: req.auth!.sub,
    senderName: req.currentUser?.name || req.auth!.email,
    senderRole: team.leaderId === req.auth!.sub ? ('team_leader' as const) : ('participant' as const),
    content: parsed.data.content.trim(),
    createdAt: new Date().toISOString(),
  };
  db.data.chatMessages.push(msg);
  db.scheduleSave();
  emitPresentationRoomEvent(room.id, 'presentation:chat', { ...msg, teamId: team.id });
  res.status(201).json({ message: msg });
});

participantRouter.get('/participant/events/:hackathonId/rooms', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  const meetings = db.data.meetings.filter((m) => {
    if (m.hackathonId !== hk.id) return false;
    // Never leak another team's private judging room URL in the generic rooms list
    if (m.roomType === 'judging_room') return false;
    const scope = m.accessScope || (m.teamId ? 'team_only' : 'all_event');
    if (scope === 'judges' || scope === 'organizers' || scope === 'mentors') return false;
    if (scope === 'team_only' && (!team || m.teamId !== team.id)) return false;
    return true;
  });
  const workshopRooms = db.data.eventScheduleItems.filter(
    (s) => s.hackathonId === hk.id && s.status !== 'cancelled' && ['workshop', 'session', 'speaker', 'mentor'].includes(s.type)
  );
  res.json({
    team: team ? { id: team.id, name: team.name, sharedResources: team.sharedResources } : null,
    defaultMeetingUrl: hk.defaultMeetingUrl,
    meetingProvider: hk.meetingProvider,
    meetings,
    workshopRooms,
    presentation: team ? buildParticipantPresentationSnapshot(team) : null,
  });
});

participantRouter.get('/participant/events/:hackathonId/team-chat', requireEventMember, (req: AuthRequest, res) => {
  const team = getUserTeamInHackathon(req.auth!.sub, req.params.hackathonId);
  if (!team) {
    res.json({ messages: [] });
    return;
  }
  const messages = db.data.chatMessages
    .filter((m) => m.roomType === 'team' && m.roomId === team.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  res.json({ teamId: team.id, messages });
});

participantRouter.post('/participant/events/:hackathonId/team-chat', requireEventMember, (req: AuthRequest, res) => {
  const team = getUserTeamInHackathon(req.auth!.sub, req.params.hackathonId);
  if (!team) {
    res.status(403).json({ error: 'Join or create a team to use team chat.' });
    return;
  }
  const parsed = z.object({ content: z.string().min(1).max(1500) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  const msg = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: team.organizationId,
    roomType: 'team' as const,
    roomId: team.id,
    senderId: req.auth!.sub,
    senderName: req.currentUser!.name,
    senderRole: (team.leaderId === req.auth!.sub ? 'team_leader' : 'participant') as 'team_leader' | 'participant',
    content: parsed.data.content.trim(),
    createdAt: new Date().toISOString(),
  };
  db.data.chatMessages.push(msg);
  db.scheduleSave();
  emitTeamEvent(team.id, 'chat:message', msg);
  res.status(201).json({ message: msg });
});

participantRouter.post('/participant/events/:hackathonId/team/resources', requireEventMember, (req: AuthRequest, res) => {
  const team = getUserTeamInHackathon(req.auth!.sub, req.params.hackathonId);
  if (!team) {
    res.status(403).json({ error: 'Join or create a team first.' });
    return;
  }
  const parsed = z.object({ title: z.string().min(2).max(100), url: z.string().url() }).safeParse(req.body);
  if (!parsed.success || !isSafeHttpUrl(parsed.data.url)) {
    res.status(400).json({ error: 'Please provide a valid title and http/https URL.' });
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

// I. Resources (strictly public/hackathon-published only; NEVER leaks owner_only/admins docs)
participantRouter.get('/participant/events/:hackathonId/resources', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const documents = db.data.orgDocuments.filter(
    (d) =>
      d.organizationId === hk.organizationId &&
      d.visibility === 'public' &&
      (!d.hackathonId || d.hackathonId === hk.id)
  );
  res.json({
    problemStatements: hk.problemStatements,
    rules: hk.rules,
    eligibility: hk.eligibility,
    prizePool: hk.prizePool,
    tracks: hk.tracks,
    documents,
  });
});

// J. Leaderboard (only visible when organizer enables or results published; NEVER leaks confidential judge notes)
participantRouter.get('/participant/events/:hackathonId/leaderboard', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const resultsPublished = hk.resultPublication?.status === 'published';
  const visible = Boolean(hk.eventSettings?.leaderboardVisible) || resultsPublished;
  if (!visible) {
    res.json({ visible: false, resultsPublished: false, message: 'The organizer has not enabled the public leaderboard for this hackathon yet.', entries: [] });
    return;
  }
  const teams = db.data.teams.filter((t) => t.hackathonId === hk.id);
  const evals = db.data.evaluations.filter((e) => e.hackathonId === hk.id && e.status === 'submitted');
  const entries = teams
    .map((t) => {
      const teamEvals = evals.filter((e) => e.teamId === t.id);
      const score = resultsPublished && teamEvals.length
        ? Number((teamEvals.reduce((sum, e) => sum + e.weightedTotal, 0) / teamEvals.length).toFixed(1))
        : null;
      const sub = db.data.submissions.find((s) => s.teamId === t.id && s.hackathonId === hk.id);
      return {
        teamId: t.id,
        teamName: t.name,
        track: t.track,
        status: t.status,
        projectTitle: sub?.title || 'In progress',
        score,
        isMyTeam: t.memberIds.includes(req.auth!.sub),
      };
    })
    .sort((a, b) => {
      if (resultsPublished) return (b.score ?? -1) - (a.score ?? -1);
      const statusRank: Record<string, number> = { finalist: 0, qualified: 1, active: 2, forming: 3, eliminated: 4 };
      return (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
    })
    .map((e, idx) => ({ ...e, rank: idx + 1 }));

  res.json({ visible: true, resultsPublished, entries });
});

// K. Certificates & Rewards
participantRouter.get('/participant/events/:hackathonId/certificates', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const certs = db.data.certificates.filter(
    (c) => c.hackathonId === hk.id && c.userId === req.auth!.sub
  );
  const team = getUserTeamInHackathon(req.auth!.sub, hk.id);
  const reg = db.data.registrations.find((r) => r.hackathonId === hk.id && r.userId === req.auth!.sub);
  res.json({
    prizePool: hk.prizePool,
    resultsPublished: hk.resultPublication?.status === 'published',
    eligibleForParticipation: Boolean(reg && reg.status === 'approved'),
    teamStatus: team?.status || null,
    certificates: certs,
  });
});

// L. Event Help & Support
participantRouter.get('/participant/events/:hackathonId/support', requireEventMember, (req: AuthRequest, res) => {
  const userName = req.currentUser!.name;
  const issues = db.data.eventIssues
    .filter((i) => i.hackathonId === req.params.hackathonId && i.reportedBy === userName)
    .map((i) => ({
      id: i.id,
      title: i.title,
      description: i.description,
      category: i.category,
      priority: i.priority,
      status: i.status,
      assignedTo: i.assignedTo,
      resolutionNote: i.resolutionNote || '',
      responses: i.internalNotes.map((n) => ({
        id: n.id,
        author: n.author,
        text: n.text,
        createdAt: n.createdAt,
      })),
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ tickets: issues });
});

participantRouter.post('/participant/events/:hackathonId/support', requireEventMember, (req: AuthRequest, res) => {
  const hk = db.data.hackathons.find((h) => h.id === req.params.hackathonId)!;
  const schema = z.object({
    title: z.string().min(4).max(140),
    description: z.string().min(10).max(1500),
    category: z.enum(['registration', 'team', 'submission', 'technical', 'complaint', 'eligibility', 'other']).default('other'),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please describe your issue clearly.' });
    return;
  }
  const now = new Date().toISOString();
  const issue = {
    id: `eiss_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: hk.organizationId,
    hackathonId: hk.id,
    title: parsed.data.title.trim(),
    description: parsed.data.description.trim(),
    category: parsed.data.category,
    priority: parsed.data.priority,
    status: 'open' as const,
    reportedBy: req.currentUser!.name,
    assignedTo: hk.eventSettings?.organizerContactName || 'Event Organizer',
    internalNotes: [],
    createdAt: now,
    updatedAt: now,
  };
  db.data.eventIssues.unshift(issue);
  pushNotification({
    organizationId: hk.organizationId,
    userId: req.auth!.sub,
    title: `Support Request Submitted`,
    body: `Your ticket "${issue.title}" for ${hk.title} was received.`,
    category: 'system',
  });
  db.scheduleSave();
  res.status(201).json({ ticket: issue });
});

// =========================================================
// 5. PERSONAL PROJECT PORTFOLIO & ACHIEVEMENTS
// =========================================================
participantRouter.get('/participant/portfolio', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const myTeamIds = new Set(db.data.teams.filter((t) => t.memberIds.includes(userId)).map((t) => t.id));
  let passport = db.data.passports.find((p) => p.userId === userId);
  if (!passport) {
    passport = {
      id: `psp_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      verifiedEvents: 0,
      bio: '',
      badges: ['Verified Member'],
      publicSlug: userId,
      showEmailPublicly: false,
      publicProjectIds: [],
      showEducationPublicly: true,
      showLinksPublicly: true,
    };
    db.data.passports.push(passport);
    db.scheduleSave();
  }
  const publicIds = new Set(passport.publicProjectIds || []);
  const projects = db.data.participantProjects
    .filter((p) => myTeamIds.has(p.teamId))
    .map((p) => {
      const hk = db.data.hackathons.find((h) => h.id === p.hackathonId);
      const team = db.data.teams.find((t) => t.id === p.teamId);
      const certs = db.data.certificates.filter((c) => c.hackathonId === p.hackathonId && c.userId === userId);
      return {
        ...p,
        hackathonTitle: hk?.title || p.hackathonId,
        teamName: team?.name || '',
        teamStatus: team?.status || '',
        awards: certs.map((c) => c.awardTitle),
        isPublic: publicIds.has(p.id),
      };
    });

  res.json({ passport, projects });
});

participantRouter.patch('/participant/portfolio', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const schema = z.object({
    bio: z.string().max(600).optional(),
    publicProjectIds: z.array(z.string()).optional(),
    showEmailPublicly: z.boolean().optional(),
    showEducationPublicly: z.boolean().optional(),
    showLinksPublicly: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid portfolio settings.' });
    return;
  }
  let passport = db.data.passports.find((p) => p.userId === userId);
  if (!passport) {
    passport = {
      id: `psp_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      verifiedEvents: 0,
      bio: '',
      badges: ['Verified Member'],
      publicSlug: userId,
      showEmailPublicly: false,
      publicProjectIds: [],
    };
    db.data.passports.push(passport);
  }
  if (parsed.data.bio !== undefined) passport.bio = parsed.data.bio.trim();
  if (parsed.data.showEmailPublicly !== undefined) passport.showEmailPublicly = parsed.data.showEmailPublicly;
  if (parsed.data.showEducationPublicly !== undefined) passport.showEducationPublicly = parsed.data.showEducationPublicly;
  if (parsed.data.showLinksPublicly !== undefined) passport.showLinksPublicly = parsed.data.showLinksPublicly;
  if (parsed.data.publicProjectIds !== undefined) {
    const myTeamIds = new Set(db.data.teams.filter((t) => t.memberIds.includes(userId)).map((t) => t.id));
    const allowedProjIds = new Set(
      db.data.participantProjects.filter((p) => myTeamIds.has(p.teamId)).map((p) => p.id)
    );
    passport.publicProjectIds = parsed.data.publicProjectIds.filter((id) => allowedProjIds.has(id));
  }
  db.scheduleSave();
  res.json({ passport });
});

participantRouter.get('/participant/achievements', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const myHkIds = getParticipantHackathonIds(userId);
  const myTeams = db.data.teams.filter((t) => t.memberIds.includes(userId));
  const certificates = db.data.certificates.filter((c) => c.userId === userId);
  const passport = db.data.passports.find((p) => p.userId === userId) || {
    badges: ['Verified Member'],
    verifiedEvents: myHkIds.size,
    bio: '',
  };
  const eventHistory = db.data.hackathons
    .filter((h) => myHkIds.has(h.id))
    .map((h) => {
      const team = myTeams.find((t) => t.hackathonId === h.id);
      const reg = db.data.registrations.find((r) => r.hackathonId === h.id && r.userId === userId);
      const org = db.data.organizations.find((o) => o.id === h.organizationId);
      return {
        hackathonId: h.id,
        title: h.title,
        organizationName: org?.name || '',
        status: h.status,
        role: team && team.leaderId === userId ? 'team_leader' : 'participant',
        teamName: team?.name || '',
        teamStatus: team?.status || '',
        registeredAt: reg?.registeredAt || h.startDate,
        endDate: h.endDate,
      };
    });
  const workshops = db.data.eventScheduleItems
    .filter((s) => myHkIds.has(s.hackathonId) && ['workshop', 'speaker', 'session'].includes(s.type))
    .map((s) => ({
      ...s,
      hackathonTitle: db.data.hackathons.find((h) => h.id === s.hackathonId)?.title || '',
    }));
  const learningResources = db.data.orgDocuments.filter(
    (d) =>
      d.visibility === 'public' &&
      (!d.hackathonId || myHkIds.has(d.hackathonId)) &&
      db.data.hackathons.some((h) => myHkIds.has(h.id) && h.organizationId === d.organizationId)
  );
  res.json({ passport, certificates, eventHistory, workshops, learningResources });
});

// =========================================================
// 6. NOTIFICATIONS, PROFILE & PASSWORD
// =========================================================
participantRouter.get('/participant/notifications', (req: AuthRequest, res) => {
  const notifications = db.data.notifications
    .filter((n) => n.userId === req.auth!.sub)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ notifications, prefs: req.currentUser!.notificationPrefs || {} });
});

participantRouter.patch('/participant/notifications/:id/read', (req: AuthRequest, res) => {
  const item = db.data.notifications.find((n) => n.id === req.params.id && n.userId === req.auth!.sub);
  if (!item) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  item.read = true;
  db.scheduleSave();
  res.json({ notification: item });
});

participantRouter.post('/participant/notifications/read-all', (req: AuthRequest, res) => {
  db.data.notifications.forEach((n) => {
    if (n.userId === req.auth!.sub) n.read = true;
  });
  db.scheduleSave();
  res.json({ ok: true });
});

participantRouter.patch('/participant/notification-prefs', (req: AuthRequest, res) => {
  const schema = z.object({
    team: z.boolean().optional(),
    submissions: z.boolean().optional(),
    rounds: z.boolean().optional(),
    mentor: z.boolean().optional(),
    announcements: z.boolean().optional(),
    deadlines: z.boolean().optional(),
    certificates: z.boolean().optional(),
    support: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid preferences.' });
    return;
  }
  req.currentUser!.notificationPrefs = {
    ...(req.currentUser!.notificationPrefs || {}),
    ...parsed.data,
  };
  db.scheduleSave();
  res.json({ prefs: req.currentUser!.notificationPrefs });
});

participantRouter.get('/participant/profile', (req: AuthRequest, res) => {
  res.json({ user: toSafeUser(req.currentUser!) });
});

participantRouter.patch('/participant/profile', (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80).optional(),
    headline: z.string().max(160).optional(),
    phone: z.string().max(40).optional(),
    institution: z.string().max(140).optional(),
    education: z.string().max(140).optional(),
    graduationYear: z.string().max(12).optional(),
    skills: z.array(z.string().max(40)).max(25).optional(),
    preferredTech: z.array(z.string().max(40)).max(25).optional(),
    interests: z.array(z.string().max(40)).max(20).optional(),
    desiredRoles: z.array(z.string().max(40)).max(10).optional(),
    experience: z.string().max(80).optional(),
    availability: z.string().max(120).optional(),
    githubUrl: z.string().optional(),
    portfolioUrl: z.string().optional(),
    linkedinUrl: z.string().optional(),
    twitterUrl: z.string().optional(),
    photoUrl: z.string().optional(),
    openToTeamMatch: z.boolean().optional(),
    consentProfileShare: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields.' });
    return;
  }
  const user = req.currentUser!;
  for (const field of ['githubUrl', 'portfolioUrl', 'linkedinUrl', 'twitterUrl', 'photoUrl'] as const) {
    if (parsed.data[field] !== undefined) {
      const val = parsed.data[field]!.trim();
      if (val && !val.startsWith('/') && !isSafeHttpUrl(val)) {
        res.status(400).json({ error: `${field} must start with http:// or https://.` });
        return;
      }
      user[field] = val;
    }
  }
  const { githubUrl: _g, portfolioUrl: _p, linkedinUrl: _l, twitterUrl: _t, photoUrl: _ph, ...rest } = parsed.data;
  Object.assign(user, rest);
  if (parsed.data.name) {
    user.avatarInitials = parsed.data.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || user.avatarInitials;
  }
  db.scheduleSave();
  res.json({ user: toSafeUser(user) });
});

participantRouter.post('/participant/profile/change-password', (req: AuthRequest, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  const user = req.currentUser!;
  if (user.isDemo) {
    res.status(403).json({ error: 'Demo workspace accounts use managed credentials and cannot change passwords.' });
    return;
  }
  if (!verifyPassword(parsed.data.currentPassword, user.passwordHash, user.salt)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  const { hash, salt } = hashPassword(parsed.data.newPassword);
  user.passwordHash = hash;
  user.salt = salt;
  user.passwordChangedAt = new Date().toISOString();
  db.scheduleSave();
  res.json({ ok: true });
});

// =========================================================
// 7. AI PARTICIPANT ASSISTANT (AUTHORIZED SCOPE ONLY)
// =========================================================
participantRouter.get('/participant/ai/status', (_req, res) => {
  res.json({ configured: isGeminiConfigured(), model: 'gemini-helium' });
});

participantRouter.post('/participant/ai/assistant', aiLimiter, async (req: AuthRequest, res) => {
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
    res.status(400).json({ error: 'Please enter a valid question.' });
    return;
  }
  if (!isGeminiConfigured()) {
    res.status(503).json({
      error: 'Gemini AI is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to enable the assistant.',
    });
    return;
  }
  const userId = req.auth!.sub;
  const myHkIds = getParticipantHackathonIds(userId);
  const targetHkId = parsed.data.hackathonId;
  if (targetHkId && !myHkIds.has(targetHkId)) {
    res.status(403).json({ error: 'You can only ask the assistant about hackathons you are registered in.' });
    return;
  }
  const targetHackathons = db.data.hackathons.filter(
    (h) => myHkIds.has(h.id) && h.status !== 'draft' && (!targetHkId || h.id === targetHkId)
  );
  const snapshotParts = targetHackathons.map((hk) => {
    const team = getUserTeamInHackathon(userId, hk.id);
    const rounds = db.data.rounds
      .filter((r) => r.hackathonId === hk.id && (r.materialsReleased !== false || r.status !== 'upcoming'))
      .sort((a, b) => a.order - b.order)
      .map((r) => `  - ${r.name} [${r.status}] Ends: ${r.endTime} | Deliverables: ${(r.deliverables || []).join(', ')}`)
      .join('\n');
    const anns = getHackathonAnnouncements(hk)
      .slice(0, 4)
      .map((a) => `  - ${a.title}: ${a.body}`)
      .join('\n');
    const proj = team ? db.data.participantProjects.find((p) => p.teamId === team.id && p.hackathonId === hk.id) : null;
    const ms = team
      ? db.data.projectMilestones
          .filter((m) => m.teamId === team.id && m.hackathonId === hk.id)
          .map((m) => `  - [${m.status}] ${m.title} (${m.assigneeName})`)
          .join('\n')
      : '';
    const sub = team
      ? db.data.submissions.find((s) => s.teamId === team.id && s.hackathonId === hk.id)
      : null;
    const feedback = sub?.feedbackReleased ? sub.releasedFeedback : 'No released feedback yet.';
    const mentorFb = team
      ? db.data.mentorSessions
          .filter((s) => s.teamId === team.id && s.hackathonId === hk.id && s.feedback)
          .map((s) => `  - ${s.mentorName}: ${s.feedback}`)
          .join('\n')
      : '';
    const docs = db.data.orgDocuments
      .filter((d) => d.organizationId === hk.organizationId && d.visibility === 'public' && (!d.hackathonId || d.hackathonId === hk.id))
      .map((d) => `  - ${d.title}: ${d.description || ''}`)
      .join('\n');

    return [
      `HACKATHON: ${hk.title} (${hk.status}, ${hk.mode})`,
      `Your Event Role: ${team && team.leaderId === userId ? 'Team Leader' : 'Participant'}`,
      `Dates: ${hk.startDate} to ${hk.endDate} | Reg Deadline: ${hk.registrationDeadline}`,
      `Team Size: ${hk.minTeamSize}-${hk.maxTeamSize} | Tracks: ${hk.tracks.join(', ')}`,
      `Prize Pool: ${hk.prizePool}`,
      `Rules: ${hk.rules}`,
      `Eligibility: ${hk.eligibility}`,
      `My Team: ${team ? `${team.name} (${team.track}, ${team.memberIds.length} members, status: ${team.status})` : 'No team yet'}`,
      `My Project: ${proj ? `${proj.title} (${proj.progressPct}% done) — Tech: ${proj.techStack.join(', ')}` : 'Not started'}`,
      `Released Feedback: ${feedback}`,
      `Released Rounds:\n${rounds || '  None released yet.'}`,
      `Announcements:\n${anns || '  None.'}`,
      `Milestones:\n${ms || '  None.'}`,
      `Mentor Feedback:\n${mentorFb || '  None.'}`,
      `Public Resources:\n${docs || '  None.'}`,
    ].join('\n');
  });

  try {
    const answer = await runParticipantAssistant({
      question: parsed.data.question,
      participantName: req.currentUser!.name,
      activeHackathonTitle: targetHkId ? targetHackathons[0]?.title : undefined,
      authorizedSnapshot: snapshotParts.join('\n\n===\n\n') || 'You are not registered for any active hackathons yet.',
      history: parsed.data.history,
    });
    res.json({ answer });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach AI assistant.';
    res.status(502).json({ error: `AI assistant error: ${msg}` });
  }
});

// =========================================================
// 8. UNIFIED MENTORSHIP HUB (AUTHORIZED MENTOR PROFILES ONLY)
// =========================================================
participantRouter.get('/participant/mentorship/overview', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const profiles = getMentorProfilesForUser(userId);
  const assignedHkIds = getMentorHackathonIds(userId);
  if (profiles.length === 0 || assignedHkIds.size === 0) {
    res.status(403).json({
      error: 'Mentor capabilities require authorized assignment by an Event Organizer.',
    });
    return;
  }
  const myMentorIds = new Set(profiles.map((p) => p.id));
  const assignedHackathons = db.data.hackathons
    .filter((h) => assignedHkIds.has(h.id) && h.status !== 'draft')
    .map((h) => {
      const org = db.data.organizations.find((o) => o.id === h.organizationId);
      const profile = profiles.find((p) => p.assignedHackathonIds?.includes(h.id) || p.organizationId === h.organizationId);
      const hSessions = db.data.mentorSessions.filter(
        (s) => s.hackathonId === h.id && myMentorIds.has(s.mentorId)
      );
      return {
        id: h.id,
        title: h.title,
        status: h.status,
        mode: h.mode,
        bannerUrl: h.bannerUrl,
        organizationName: org?.name || 'ANEXA',
        startDate: h.startDate,
        endDate: h.endDate,
        assignedBy: profile?.assignedBy || 'Event Organizer',
        pendingCount: hSessions.filter((s) => s.status === 'pending').length,
        acceptedCount: hSessions.filter((s) => s.status === 'accepted').length,
        completedCount: hSessions.filter((s) => s.status === 'completed').length,
      };
    });

  const sessions = db.data.mentorSessions
    .filter((s) => myMentorIds.has(s.mentorId) && assignedHkIds.has(s.hackathonId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((s) => ({
      ...s,
      hackathonTitle: db.data.hackathons.find((h) => h.id === s.hackathonId)?.title || s.hackathonId,
    }));

  // Assigned teams with strictly permitted project info (NO judge scores, private chats, or emails)
  const explicitTeamIds = new Set<string>();
  for (const p of profiles) {
    for (const tid of p.assignedTeamIds || []) explicitTeamIds.add(tid);
  }
  const sessionTeamIds = new Set(sessions.map((s) => s.teamId));

  const assignedTeams = db.data.teams
    .filter((t) => {
      if (!assignedHkIds.has(t.hackathonId)) return false;
      if (explicitTeamIds.size > 0) {
        return explicitTeamIds.has(t.id) || sessionTeamIds.has(t.id);
      }
      return true;
    })
    .map((t) => {
      const hk = db.data.hackathons.find((h) => h.id === t.hackathonId);
      const proj = db.data.participantProjects.find((p) => p.teamId === t.id && p.hackathonId === t.hackathonId);
      const sub = db.data.submissions
        .filter((s) => s.teamId === t.id && s.hackathonId === t.hackathonId)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
      const members = t.memberIds
        .map((mid) => {
          const u = db.data.users.find((x) => x.id === mid);
          return u
            ? {
                id: u.id,
                name: u.name,
                avatarInitials: u.avatarInitials,
                skills: u.skills.slice(0, 5),
                isLeader: t.leaderId === mid,
              }
            : null;
        })
        .filter(Boolean);
      const ms = db.data.projectMilestones.filter((m) => m.teamId === t.id && m.hackathonId === t.hackathonId);
      return {
        id: t.id,
        name: t.name,
        tagline: t.tagline || '',
        track: t.track,
        status: t.status,
        hackathonId: t.hackathonId,
        hackathonTitle: hk?.title || t.hackathonId,
        memberCount: t.memberIds.length,
        members,
        project: proj
          ? {
              title: proj.title,
              description: proj.description,
              techStack: proj.techStack,
              githubUrl: proj.githubUrl,
              demoUrl: proj.demoUrl,
              docsUrl: proj.docsUrl,
              progressPct: proj.progressPct,
              updatedAt: proj.updatedAt,
            }
          : sub
          ? {
              title: sub.title,
              description: sub.summary,
              techStack: sub.techStack,
              githubUrl: sub.githubUrl,
              demoUrl: sub.demoUrl,
              docsUrl: sub.documentationUrl || '',
              progressPct: 80,
              updatedAt: sub.submittedAt,
            }
          : null,
        milestones: ms.map((m) => ({
          id: m.id,
          title: m.title,
          status: m.status,
          assigneeName: m.assigneeName,
          dueDate: m.dueDate,
        })),
        sessionsCount: sessions.filter((s) => s.teamId === t.id).length,
      };
    });

  const activity = [
    ...sessions.map((s) => ({
      id: `act_ms_${s.id}`,
      title: `${s.status.charAt(0).toUpperCase() + s.status.slice(1)}: ${s.topic}`,
      detail: `${s.teamName} · ${s.hackathonTitle} · ${s.scheduledSlot || s.preferredSlot}`,
      status: s.status,
      createdAt: s.updatedAt || s.createdAt,
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  res.json({
    profiles,
    metrics: {
      assignedHackathons: assignedHackathons.length,
      pendingRequests: sessions.filter((s) => s.status === 'pending').length,
      acceptedSessions: sessions.filter((s) => s.status === 'accepted').length,
      completedSessions: sessions.filter((s) => s.status === 'completed').length,
      assignedTeams: assignedTeams.length,
      feedbackCount: sessions.filter((s) => Boolean(s.feedback?.trim())).length,
    },
    assignedHackathons,
    sessions,
    assignedTeams,
    activity: activity.slice(0, 15),
  });
});

participantRouter.patch('/participant/mentorship/profile', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const profiles = getMentorProfilesForUser(userId);
  if (profiles.length === 0) {
    res.status(403).json({
      error: 'You do not have an authorized mentor profile to edit.',
    });
    return;
  }
  const schema = z.object({
    profileId: z.string().optional(),
    title: z.string().min(2).max(120).optional(),
    organizationName: z.string().min(2).max(120).optional(),
    expertise: z.array(z.string().max(40)).max(12).optional(),
    availabilitySlots: z.array(z.string().max(80)).max(12).optional(),
    bio: z.string().max(800).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mentor profile update.' });
    return;
  }
  const target = parsed.data.profileId
    ? profiles.find((p) => p.id === parsed.data.profileId)
    : profiles[0];
  if (!target) {
    res.status(404).json({ error: 'Authorized mentor profile not found.' });
    return;
  }
  if (parsed.data.title !== undefined) target.title = parsed.data.title.trim();
  if (parsed.data.organizationName !== undefined) target.organizationName = parsed.data.organizationName.trim();
  if (parsed.data.expertise !== undefined) target.expertise = parsed.data.expertise.map((s) => s.trim()).filter(Boolean);
  if (parsed.data.availabilitySlots !== undefined) {
    target.availabilitySlots = parsed.data.availabilitySlots.map((s) => s.trim()).filter(Boolean);
  }
  if (parsed.data.bio !== undefined) target.bio = parsed.data.bio.trim();
  db.scheduleSave();
  res.json({ profile: target });
});

participantRouter.patch('/participant/mentorship/sessions/:sessionId', (req: AuthRequest, res) => {
  const userId = req.auth!.sub;
  const profiles = getMentorProfilesForUser(userId);
  const myMentorIds = new Set(profiles.map((p) => p.id));
  const assignedHkIds = getMentorHackathonIds(userId);
  const session = db.data.mentorSessions.find((s) => s.id === req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: 'Mentor session not found.' });
    return;
  }
  if (!myMentorIds.has(session.mentorId) || !assignedHkIds.has(session.hackathonId)) {
    res.status(403).json({ error: 'You are not authorized to manage this mentorship session.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['pending', 'accepted', 'declined', 'completed']).optional(),
    scheduledSlot: z.string().max(100).optional(),
    meetingUrl: z.string().optional(),
    feedback: z.string().max(1500).optional(),
    notes: z.string().max(1500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid session update.' });
    return;
  }
  if (parsed.data.meetingUrl !== undefined) {
    const safe = optionalSafeUrl(parsed.data.meetingUrl);
    if (safe === null) {
      res.status(400).json({ error: 'Meeting URL must start with http:// or https://.' });
      return;
    }
    session.meetingUrl = safe || undefined;
  }
  if (parsed.data.status !== undefined) session.status = parsed.data.status;
  if (parsed.data.scheduledSlot !== undefined) session.scheduledSlot = parsed.data.scheduledSlot.trim();
  if (parsed.data.feedback !== undefined) session.feedback = parsed.data.feedback.trim();
  if (parsed.data.notes !== undefined) session.notes = parsed.data.notes.trim();
  if (session.status === 'accepted' && !session.meetingUrl) {
    session.meetingUrl = `https://meet.jit.si/ANEXA-Mentor-${session.id}`;
  }
  session.updatedAt = new Date().toISOString();

  // Notify team leader
  const team = db.data.teams.find((t) => t.id === session.teamId);
  if (team) {
    const recipients = new Set<string>([team.leaderId]);
    for (const mid of team.memberIds) recipients.add(mid);
    for (const uid of recipients) {
      pushNotification({
        organizationId: session.organizationId,
        userId: uid,
        title: `Mentor Session Updated (${session.status})`,
        body: `${session.mentorName} updated "${session.topic}" (${session.scheduledSlot || session.preferredSlot}).`,
        category: 'mentor',
      });
    }
  }
  recordAuditLog({
    organizationId: session.organizationId,
    actorId: userId,
    actorName: req.currentUser!.name,
    action: `mentor.session_${session.status}`,
    entityType: 'mentor_session',
    entityId: session.id,
    details: `${req.currentUser!.name} set session "${session.topic}" for ${session.teamName} to ${session.status}.`,
  });
  db.scheduleSave();
  res.json({ session });
});
