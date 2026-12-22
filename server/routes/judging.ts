import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { recordAuditLog, requireAuth, requireRoles, type AuthRequest } from '../auth.ts';
import { db } from '../db.ts';
import { emitOrgEvent, emitPresentationRoomEvent, emitTeamEvent } from '../realtime.ts';
import {
  ACTIVE_PRESENTATION_STATES,
  findActiveTeamInRoom,
  getOrderedRoomQueue,
  getPresentationChatRoomId,
  getTeamOfficialSubmission,
  isSafeMeetingUrl,
  isSubmissionLockedForTeam,
  notifyNextTeamInQueue,
  notifyTeamPresentationEvent,
  statusNotificationCopy,
} from '../presentationHelpers.ts';
import { smartAllocateJudges } from '../utils.ts';
import type { Team } from '../types.ts';

export const judgingRouter = Router();

// --- JUDGES & SMART ALLOCATION ---
judgingRouter.get('/judges', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const judges = db.data.judges
    .filter((j) => j.organizationId === orgId)
    .map((j) => {
      const assignments = db.data.judgeAssignments.filter((a) => a.judgeId === j.id);
      const completed = db.data.evaluations.filter((e) => e.judgeId === j.id && e.status === 'submitted').length;
      return {
        ...j,
        assignedCount: assignments.length,
        completedEvaluations: completed,
        assignedTeamIds: assignments.map((a) => a.teamId),
      };
    });
  const assignments = db.data.judgeAssignments.filter((a) => a.organizationId === orgId);
  res.json({ judges, assignments });
});

judgingRouter.patch(
  '/judges/:id/availability',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ availability: z.enum(['available', 'in_session', 'offline']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid availability status.' });
      return;
    }
    const judge = db.data.judges.find(
      (j) => j.id === req.params.id && j.organizationId === req.auth!.orgId
    );
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    judge.availability = parsed.data.availability;
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'judge:updated', judge);
    res.json({ judge });
  }
);

judgingRouter.post(
  '/judges/auto-allocate',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      judgesPerTeam: z.number().int().min(1).max(5).default(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid allocation request.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const judges = db.data.judges.filter((j) => j.organizationId === orgId);
    const teams = db.data.teams.filter(
      (t) => t.organizationId === orgId && t.hackathonId === parsed.data.hackathonId
    );
    const submissions = db.data.submissions.filter(
      (s) => s.organizationId === orgId && s.hackathonId === parsed.data.hackathonId
    );
    const existing = db.data.judgeAssignments.filter(
      (a) => a.organizationId === orgId && a.hackathonId === parsed.data.hackathonId
    );

    const result = smartAllocateJudges({
      organizationId: orgId,
      hackathonId: parsed.data.hackathonId,
      judges,
      teams,
      submissions,
      existingAssignments: existing,
      judgesPerTeam: parsed.data.judgesPerTeam,
    });

    db.data.judgeAssignments.push(...result.created);
    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: 'judges.auto_allocated',
      entityType: 'judgeAssignment',
      entityId: parsed.data.hackathonId,
      details: `Auto-allocated ${result.created.length} assignments while honoring conflicts of interest.`,
    });
    db.scheduleSave();
    emitOrgEvent(orgId, 'assignments:updated', { createdCount: result.created.length });
    res.json({ created: result.created, skipped: result.skipped });
  }
);

judgingRouter.post(
  '/judges/assignments/override',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      judgeId: z.string().min(1),
      teamId: z.string().min(1),
      overrideReason: z.string().min(4).max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide judge, team, and an override reason for the audit log.' });
      return;
    }
    const judge = db.data.judges.find(
      (j) => j.id === parsed.data.judgeId && j.organizationId === req.auth!.orgId
    );
    const team = db.data.teams.find(
      (t) => t.id === parsed.data.teamId && t.organizationId === req.auth!.orgId
    );
    if (!judge || !team) {
      res.status(404).json({ error: 'Judge or team not found.' });
      return;
    }
    if (judge.conflictTeamIds.includes(team.id)) {
      res.status(409).json({
        error: `${judge.name} has a declared conflict of interest with ${team.name} and cannot be assigned.`,
      });
      return;
    }
    const existing = db.data.judgeAssignments.find(
      (a) => a.judgeId === judge.id && a.teamId === team.id
    );
    if (existing) {
      res.status(409).json({ error: 'This judge is already assigned to that team.' });
      return;
    }
    const submission = db.data.submissions.find((s) => s.teamId === team.id);
    const assignment = {
      id: `jas_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: req.auth!.orgId,
      hackathonId: parsed.data.hackathonId,
      judgeId: judge.id,
      teamId: team.id,
      submissionId: submission?.id,
      assignedBy: 'manual_override' as const,
      overrideReason: parsed.data.overrideReason,
      assignedAt: new Date().toISOString(),
    };
    db.data.judgeAssignments.push(assignment);
    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: 'judge.assignment_override',
      entityType: 'judgeAssignment',
      entityId: assignment.id,
      details: `Assigned ${judge.name} to ${team.name}. Reason: ${parsed.data.overrideReason}`,
    });
    db.scheduleSave();
    res.status(201).json({ assignment });
  }
);

// --- EVALUATIONS ---
judgingRouter.get('/evaluations', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const isOrganizer = ['super_admin', 'org_owner', 'org_admin', 'organizer'].includes(req.auth!.role);
  const myJudgeProfile = db.data.judges.find((j) => j.userId === req.auth!.sub && j.organizationId === orgId);
  const list = db.data.evaluations.filter((e) => {
    if (e.organizationId !== orgId) return false;
    if (isOrganizer) return true;
    if (req.auth!.role === 'judge' && myJudgeProfile) return e.judgeId === myJudgeProfile.id;
    return false;
  });
  res.json({ evaluations: list });
});

judgingRouter.get('/evaluations/leaderboard/:hackathonId', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const teams = db.data.teams.filter(
    (t) => t.organizationId === orgId && t.hackathonId === req.params.hackathonId
  );
  const rows = teams
    .map((t) => {
      const evals = db.data.evaluations.filter(
        (e) => e.organizationId === orgId && e.teamId === t.id && e.status === 'submitted'
      );
      const avg =
        evals.length > 0
          ? Number((evals.reduce((acc, e) => acc + e.weightedTotal, 0) / evals.length).toFixed(2))
          : 0;
      const sub = db.data.submissions.find((s) => s.teamId === t.id);
      return {
        teamId: t.id,
        teamName: t.name,
        track: t.track,
        status: t.status,
        projectTitle: sub?.title || 'Pending submission',
        evaluationCount: evals.length,
        weightedScore: avg,
      };
    })
    .sort((a, b) => b.weightedScore - a.weightedScore);
  res.json({ leaderboard: rows });
});

judgingRouter.post(
  '/evaluations',
  requireAuth,
  requireRoles(['judge', 'org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      teamId: z.string().min(1),
      submissionId: z.string().min(1),
      scores: z.record(z.string(), z.number().min(0).max(100)),
      feedback: z.string().min(5).max(2000),
      status: z.enum(['draft', 'submitted']).default('submitted'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid evaluation data.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const hackathon = db.data.hackathons.find(
      (h) => h.id === parsed.data.hackathonId && h.organizationId === orgId
    );
    const team = db.data.teams.find(
      (t) => t.id === parsed.data.teamId && t.organizationId === orgId
    );
    if (!hackathon || !team) {
      res.status(404).json({ error: 'Hackathon or team not found.' });
      return;
    }
    const judgeProfile =
      db.data.judges.find((j) => j.userId === req.auth!.sub && j.organizationId === orgId) || {
        id: `jdg_usr_${req.auth!.sub}`,
        name: req.currentUser!.name,
        conflictTeamIds: [] as string[],
      };

    if (req.auth!.role === 'judge') {
      const assigned = db.data.judgeAssignments.some(
        (a) => a.organizationId === orgId && a.judgeId === judgeProfile.id && a.teamId === team.id
      );
      if (!assigned) {
        res.status(403).json({ error: 'You are not assigned to evaluate this team.' });
        return;
      }
      if (judgeProfile.conflictTeamIds?.includes(team.id)) {
        res.status(403).json({ error: 'Conflict of interest declared for this team.' });
        return;
      }
    }

    // Validate scores against each criterion maxScore and compute weighted total out of 100
    let totalWeight = 0;
    let weightedSum = 0;
    for (const c of hackathon.judgingCriteria) {
      const val = parsed.data.scores[c.id];
      if (typeof val !== 'number' || Number.isNaN(val) || val < 0 || val > c.maxScore) {
        res.status(400).json({
          error: `Score for "${c.name}" must be between 0 and ${c.maxScore}.`,
        });
        return;
      }
      totalWeight += c.weight;
      weightedSum += (val / c.maxScore) * c.weight;
    }
    const weightedTotal = totalWeight > 0 ? Number(((weightedSum / totalWeight) * 100).toFixed(1)) : 0;

    const now = new Date().toISOString();
    let evalRecord = db.data.evaluations.find(
      (e) => e.judgeId === judgeProfile.id && e.teamId === team.id && e.hackathonId === hackathon.id
    );
    if (req.auth!.role === 'judge' && evalRecord?.locked && evalRecord.status === 'submitted') {
      res.status(409).json({
        error: 'This evaluation is locked after submission. Request reopening from an Event Organizer.',
      });
      return;
    }
    if (evalRecord) {
      evalRecord.scores = parsed.data.scores;
      evalRecord.weightedTotal = weightedTotal;
      evalRecord.feedback = parsed.data.feedback;
      evalRecord.status = parsed.data.status;
      evalRecord.updatedAt = now;
    } else {
      evalRecord = {
        id: `ev_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: orgId,
        hackathonId: hackathon.id,
        judgeId: judgeProfile.id,
        judgeName: judgeProfile.name,
        teamId: team.id,
        teamName: team.name,
        submissionId: parsed.data.submissionId,
        scores: parsed.data.scores,
        weightedTotal,
        feedback: parsed.data.feedback,
        status: parsed.data.status,
        submittedAt: now,
        updatedAt: now,
      };
      db.data.evaluations.unshift(evalRecord);
    }

    const sub = db.data.submissions.find((s) => s.id === parsed.data.submissionId);
    if (sub && parsed.data.status === 'submitted') {
      sub.status = 'evaluated';
    }

    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser!.name,
      action: 'evaluation.submitted',
      entityType: 'evaluation',
      entityId: evalRecord.id,
      details: `Submitted evaluation for ${team.name} (${weightedTotal} / 100).`,
    });
    db.scheduleSave();
    emitOrgEvent(orgId, 'evaluation:submitted', {
      id: evalRecord.id,
      teamId: team.id,
      teamName: team.name,
      weightedTotal,
      judgeName: judgeProfile.name,
    });
    res.json({ evaluation: evalRecord });
  }
);

// --- COMMAND CENTER ---
judgingRouter.get('/command-center', requireAuth, (req: AuthRequest, res) => {
  const orgId = req.auth!.orgId;
  const hackathonId =
    (typeof req.query.hackathonId === 'string' && req.query.hackathonId) ||
    db.data.hackathons.find((h) => h.organizationId === orgId && h.status === 'live')?.id ||
    db.data.hackathons.find((h) => h.organizationId === orgId)?.id ||
    '';

  const registrations = db.data.registrations.filter(
    (r) => r.organizationId === orgId && (!hackathonId || r.hackathonId === hackathonId)
  );
  const teams = db.data.teams
    .filter((t) => t.organizationId === orgId && (!hackathonId || t.hackathonId === hackathonId))
    .sort((a, b) => (a.queueOrder || 999) - (b.queueOrder || 999));
  const rounds = db.data.rounds
    .filter((r) => r.organizationId === orgId && (!hackathonId || r.hackathonId === hackathonId))
    .sort((a, b) => a.order - b.order);
  const meetings = db.data.meetings.filter(
    (m) => m.organizationId === orgId && (!hackathonId || m.hackathonId === hackathonId)
  );
  const judges = db.data.judges.filter((j) => j.organizationId === orgId);
  const submissions = db.data.submissions.filter(
    (s) => s.organizationId === orgId && (!hackathonId || s.hackathonId === hackathonId)
  );
  const assignments = db.data.judgeAssignments.filter(
    (a) => a.organizationId === orgId && (!hackathonId || a.hackathonId === hackathonId)
  );
  const evaluations = db.data.evaluations.filter(
    (e) => e.organizationId === orgId && (!hackathonId || e.hackathonId === hackathonId)
  );
  const issues = db.data.technicalIssues.filter(
    (i) => i.organizationId === orgId && (!hackathonId || i.hackathonId === hackathonId)
  );

  res.json({
    hackathonId,
    snapshot: {
      totalRegistered: registrations.length,
      activeTeams: teams.length,
      activeRounds: rounds.filter((r) => r.status === 'active').length,
      ongoingMeetings: meetings.filter((m) => m.status === 'live').length,
      awaitingPresentation: teams.filter((t) => t.presentationStatus === 'in_queue' || t.presentationStatus === 'waiting').length,
      judgesAvailable: judges.filter((j) => j.availability === 'available').length,
      totalJudges: judges.length,
      pendingSubmissions: Math.max(0, teams.length - submissions.length),
      evaluationCompletionPct:
        assignments.length > 0
          ? Math.min(100, Math.round((evaluations.filter((e) => e.status === 'submitted').length / assignments.length) * 100))
          : 0,
    },
    presentationQueue: teams,
    rounds,
    meetings,
    judges,
    issues,
  });
});

judgingRouter.patch(
  '/command-center/queue/:teamId',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      presentationStatus: z
        .enum(['waiting', 'in_queue', 'invited', 'presenting', 'completed', 'postponed', 'cancelled', 'no_show'])
        .optional(),
      presentationRoomId: z.string().optional(),
      queueOrder: z.number().int().min(1).max(999).optional(),
      presentationSlot: z.string().max(120).optional(),
      presentationDurationMinutes: z.number().int().min(2).max(120).optional(),
      presentationInstructions: z.string().max(1000).optional(),
      presentationJudgeIds: z.array(z.string()).max(20).optional(),
      submissionReadOnlyDuringJudging: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid queue update.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const team = db.data.teams.find((t) => t.id === req.params.teamId && t.organizationId === orgId);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    const d = parsed.data;
    const targetRoomId = d.presentationRoomId !== undefined ? d.presentationRoomId || undefined : team.presentationRoomId;
    const targetStatus = d.presentationStatus || team.presentationStatus;

    if (targetRoomId) {
      const room = db.data.meetings.find((m) => m.id === targetRoomId && m.hackathonId === team.hackathonId);
      if (!room) {
        res.status(404).json({ error: 'Assigned judging room not found in this hackathon.' });
        return;
      }
      if (ACTIVE_PRESENTATION_STATES.has(targetStatus)) {
        const occupied = findActiveTeamInRoom(team.hackathonId, targetRoomId, team.id);
        if (occupied) {
          res.status(409).json({
            error: `One active team per room enforced: "${occupied.name}" is currently ${occupied.presentationStatus} in ${room.roomLabel || room.title}. Complete or pause them first.`,
          });
          return;
        }
      }
    }

    const prevStatus = team.presentationStatus;
    const prevSlot = team.presentationSlot;
    const prevOrder = team.queueOrder;
    const prevRoomId = team.presentationRoomId;
    const now = new Date().toISOString();

    if (d.presentationRoomId !== undefined) team.presentationRoomId = d.presentationRoomId || undefined;
    if (d.queueOrder !== undefined) team.queueOrder = d.queueOrder;
    if (d.presentationSlot !== undefined) team.presentationSlot = d.presentationSlot || undefined;
    if (d.presentationDurationMinutes !== undefined) team.presentationDurationMinutes = d.presentationDurationMinutes;
    if (d.presentationInstructions !== undefined) team.presentationInstructions = d.presentationInstructions;
    if (d.presentationJudgeIds !== undefined) team.presentationJudgeIds = d.presentationJudgeIds;
    if (d.submissionReadOnlyDuringJudging !== undefined) {
      team.submissionReadOnlyDuringJudging = d.submissionReadOnlyDuringJudging;
    }
    team.presentationStatus = targetStatus;
    team.presentationUpdatedAt = now;
    if (targetStatus === 'invited' && prevStatus !== 'invited') team.presentationInvitedAt = now;
    if (targetStatus === 'presenting' && prevStatus !== 'presenting') team.presentationStartedAt = now;
    if (targetStatus === 'completed' && prevStatus !== 'completed') team.presentationCompletedAt = now;

    const room = team.presentationRoomId
      ? db.data.meetings.find((m) => m.id === team.presentationRoomId)
      : undefined;
    const roomLabel = room?.roomLabel || room?.title || 'Judging Room';

    const copy =
      prevSlot !== team.presentationSlot && prevStatus === team.presentationStatus
        ? {
            title: `Presentation Rescheduled — ${roomLabel}`,
            body: `${team.name}'s presentation slot was updated. Check your waiting room for the latest schedule.`,
          }
        : statusNotificationCopy(team.presentationStatus, team.name, roomLabel);

    notifyTeamPresentationEvent({
      team,
      title: copy.title,
      body: copy.body,
      eventType:
        prevSlot !== team.presentationSlot && prevStatus === team.presentationStatus
          ? 'rescheduled'
          : prevOrder !== team.queueOrder && prevStatus === team.presentationStatus
          ? 'queue_updated'
          : team.presentationStatus,
    });

    if (
      team.presentationRoomId &&
      ['presenting', 'completed', 'no_show', 'cancelled', 'postponed'].includes(team.presentationStatus) &&
      prevStatus !== team.presentationStatus
    ) {
      notifyNextTeamInQueue(team.hackathonId, team.presentationRoomId, team.id);
    }

    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser?.name || req.auth!.email,
      action: 'presentation.queue_updated',
      entityType: 'team',
      entityId: team.id,
      details: `Updated ${team.name} presentation (${prevStatus} → ${team.presentationStatus}) in ${roomLabel}${prevRoomId !== team.presentationRoomId ? ' [room changed]' : ''}.`,
    });
    db.scheduleSave();
    emitOrgEvent(orgId, 'queue:updated', {
      teamId: team.id,
      teamName: team.name,
      hackathonId: team.hackathonId,
      roomId: team.presentationRoomId || null,
      presentationStatus: team.presentationStatus,
      queueOrder: team.queueOrder ?? null,
    });
    res.json({ team });
  }
);

// --- SHARED LIVE PRESENTATION ROOMS & QUEUE (Judge & Event Organizer) ---
judgingRouter.get(
  '/presentations/rooms',
  requireAuth,
  requireRoles(['super_admin', 'org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const hackathonId = typeof req.query.hackathonId === 'string' && req.query.hackathonId ? req.query.hackathonId : undefined;
    const isJudge = req.auth!.role === 'judge';
    const myJudge = db.data.judges.find((j) => j.userId === req.auth!.sub && j.organizationId === orgId);

    const rooms = db.data.meetings
      .filter((m) => m.organizationId === orgId && m.roomType === 'judging_room' && (!hackathonId || m.hackathonId === hackathonId))
      .map((room) => {
        const hk = db.data.hackathons.find((h) => h.id === room.hackathonId);
        const queue = getOrderedRoomQueue(room.hackathonId, room.id);
        const activeTeam = findActiveTeamInRoom(room.hackathonId, room.id);
        const activeSub = activeTeam ? getTeamOfficialSubmission(activeTeam) : null;
        const canControl =
          !isJudge ||
          !room.assignedJudgeIds?.length ||
          Boolean(myJudge && room.assignedJudgeIds.includes(myJudge.id));
        const assignedJudges = (room.assignedJudgeIds || [])
          .map((jid) => db.data.judges.find((j) => j.id === jid))
          .filter((j): j is NonNullable<typeof j> => Boolean(j))
          .map((j) => ({ id: j.id, name: j.name, title: j.title }));
        return {
          id: room.id,
          hackathonId: room.hackathonId,
          hackathonTitle: hk?.title || '',
          title: room.title,
          label: room.roomLabel || room.title,
          provider: room.provider,
          url: isSafeMeetingUrl(room.url),
          configured: Boolean(isSafeMeetingUrl(room.url)),
          status: room.status,
          chatEnabled: room.chatEnabled !== false,
          scheduledAt: room.scheduledAt,
          notes: room.notes || '',
          attendanceRule: room.attendanceRule || '',
          assignedJudges,
          canControl,
          activeTeamId: activeTeam?.id || null,
          activeTeamName: activeTeam?.name || null,
          activeTeamStatus: activeTeam?.presentationStatus || null,
          activeSubmission: activeSub
            ? {
                id: activeSub.id,
                title: activeSub.title,
                summary: activeSub.summary,
                status: activeSub.status,
                version: activeSub.version,
                githubUrl: activeSub.githubUrl,
                demoUrl: activeSub.demoUrl,
                documentationUrl: activeSub.documentationUrl || '',
                presentationUrl: activeSub.presentationUrl || '',
                documentName: activeSub.documentName,
              }
            : null,
          queue: queue.map((t, idx) => {
            const sub = getTeamOfficialSubmission(t);
            const lock = isSubmissionLockedForTeam(t);
            return {
              teamId: t.id,
              teamName: t.name,
              track: t.track,
              status: t.presentationStatus,
              queueOrder: t.queueOrder ?? idx + 1,
              slot: t.presentationSlot || null,
              durationMinutes: t.presentationDurationMinutes || 10,
              instructions: t.presentationInstructions || '',
              memberCount: t.memberIds.length,
              submissionId: sub?.id || null,
              submissionTitle: sub?.title || null,
              submissionStatus: sub?.status || null,
              submissionReadOnly: lock.locked,
              submissionReadOnlyOverride: t.submissionReadOnlyDuringJudging ?? null,
            };
          }),
        };
      });

    res.json({ rooms });
  }
);

judgingRouter.post(
  '/presentations/rooms/:meetingId/action',
  requireAuth,
  requireRoles(['super_admin', 'org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      action: z.enum([
        'invite_team',
        'start_presentation',
        'complete_presentation',
        'mark_no_show',
        'postpone',
        'cancel',
        'move_to_queue',
        'set_room_ready',
        'toggle_submission_lock',
      ]),
      teamId: z.string().min(1).optional(),
      locked: z.boolean().optional(),
      note: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid action.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const room = db.data.meetings.find((m) => m.id === req.params.meetingId && m.organizationId === orgId);
    if (!room) {
      res.status(404).json({ error: 'Judging room not found.' });
      return;
    }

    const isJudge = req.auth!.role === 'judge';
    if (isJudge && room.assignedJudgeIds?.length) {
      const myJudge = db.data.judges.find((j) => j.userId === req.auth!.sub && j.organizationId === orgId);
      if (!myJudge || !room.assignedJudgeIds.includes(myJudge.id)) {
        res.status(403).json({ error: 'You are not assigned as a judge for this judging room.' });
        return;
      }
    }

    const { action, teamId, locked, note } = parsed.data;
    const roomLabel = room.roomLabel || room.title;

    if (action === 'set_room_ready') {
      room.status = 'live';
      const queued = getOrderedRoomQueue(room.hackathonId, room.id).filter(
        (t) => ['waiting', 'in_queue', 'invited', 'presenting'].includes(t.presentationStatus)
      );
      for (const qt of queued) {
        notifyTeamPresentationEvent({
          team: qt,
          title: `Judging Room Ready — ${roomLabel}`,
          body: `${roomLabel} is now live. Waiting teams should complete camera, microphone, and audio checks.`,
          eventType: 'room_ready',
        });
      }
      recordAuditLog({
        organizationId: orgId,
        actorId: req.auth!.sub,
        actorName: req.currentUser?.name || req.auth!.email,
        action: 'presentation.room_ready',
        entityType: 'meeting',
        entityId: room.id,
        details: `Marked ${roomLabel} ready/live.`,
      });
      db.scheduleSave();
      emitPresentationRoomEvent(room.id, 'presentation:updated', { type: 'room_ready', roomId: room.id, status: room.status });
      res.json({ room });
      return;
    }

    if (!teamId) {
      res.status(400).json({ error: 'Select a team for this action.' });
      return;
    }
    const team = db.data.teams.find(
      (t) => t.id === teamId && t.organizationId === orgId && t.hackathonId === room.hackathonId
    );
    if (!team) {
      res.status(404).json({ error: 'Team not found in this hackathon.' });
      return;
    }

    if (action === 'toggle_submission_lock') {
      if (isJudge) {
        res.status(403).json({ error: 'Only an authorized Event Organizer can override submission read-only locks.' });
        return;
      }
      team.submissionReadOnlyDuringJudging = Boolean(locked);
      team.presentationUpdatedAt = new Date().toISOString();
      notifyTeamPresentationEvent({
        team,
        title: locked ? `Submission Locked for Judging — ${team.name}` : `Submission Update Permitted — ${team.name}`,
        body: locked
          ? 'Your official submission is now read-only during judging.'
          : 'An Event Organizer has temporarily permitted updates to your official submission.',
        eventType: 'submission_lock_changed',
      });
      recordAuditLog({
        organizationId: orgId,
        actorId: req.auth!.sub,
        actorName: req.currentUser?.name || req.auth!.email,
        action: 'presentation.submission_lock_updated',
        entityType: 'team',
        entityId: team.id,
        details: `Set submissionReadOnlyDuringJudging=${Boolean(locked)} for ${team.name}.`,
      });
      db.scheduleSave();
      res.json({ team });
      return;
    }

    // Map action -> target presentation status
    const statusMap: Record<string, Team['presentationStatus']> = {
      invite_team: 'invited',
      start_presentation: 'presenting',
      complete_presentation: 'completed',
      mark_no_show: 'no_show',
      postpone: 'postponed',
      cancel: 'cancelled',
      move_to_queue: 'in_queue',
    };
    const nextStatus = statusMap[action];
    if (!nextStatus) {
      res.status(400).json({ error: 'Unsupported action.' });
      return;
    }

    if (['mark_no_show', 'postpone', 'cancel'].includes(action) && isJudge) {
      // Allow judges to mark no-show only if needed? Spec says Organizer handles no-shows & exceptional queue changes.
      if (action === 'postpone' || action === 'cancel') {
        res.status(403).json({ error: 'Only an authorized Event Organizer can postpone or cancel presentation slots.' });
        return;
      }
    }

    if (ACTIVE_PRESENTATION_STATES.has(nextStatus)) {
      const occupied = findActiveTeamInRoom(room.hackathonId, room.id, team.id);
      if (occupied) {
        res.status(409).json({
          error: `One active team per room enforced: "${occupied.name}" is currently ${occupied.presentationStatus} in ${roomLabel}.`,
        });
        return;
      }
    }

    const now = new Date().toISOString();
    team.presentationRoomId = room.id;
    team.presentationStatus = nextStatus;
    team.presentationUpdatedAt = now;
    if (nextStatus === 'invited') {
      team.presentationInvitedAt = now;
      room.status = 'live';
    }
    if (nextStatus === 'presenting') {
      team.presentationStartedAt = now;
      room.status = 'live';
    }
    if (nextStatus === 'completed') {
      team.presentationCompletedAt = now;
    }

    const copy = statusNotificationCopy(nextStatus, team.name, roomLabel);
    notifyTeamPresentationEvent({
      team,
      title: copy.title,
      body: note ? `${copy.body} Note: ${note}` : copy.body,
      eventType: action,
    });

    if (['completed', 'no_show', 'postponed', 'cancelled'].includes(nextStatus)) {
      notifyNextTeamInQueue(room.hackathonId, room.id, team.id);
    }

    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser?.name || req.auth!.email,
      action: `presentation.${action}`,
      entityType: 'team',
      entityId: team.id,
      details: `${action} for ${team.name} in ${roomLabel}.${note ? ` Note: ${note}` : ''}`,
    });
    db.scheduleSave();
    emitOrgEvent(orgId, 'queue:updated', {
      teamId: team.id,
      teamName: team.name,
      hackathonId: room.hackathonId,
      roomId: room.id,
      presentationStatus: team.presentationStatus,
      queueOrder: team.queueOrder ?? null,
    });
    res.json({ team, room });
  }
);

judgingRouter.get(
  '/presentations/rooms/:meetingId/chat',
  requireAuth,
  requireRoles(['super_admin', 'org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const room = db.data.meetings.find((m) => m.id === req.params.meetingId && m.organizationId === req.auth!.orgId);
    if (!room) {
      res.status(404).json({ error: 'Judging room not found.' });
      return;
    }
    const activeTeam = findActiveTeamInRoom(room.hackathonId, room.id);
    const teamId = (typeof req.query.teamId === 'string' && req.query.teamId) || activeTeam?.id;
    if (!teamId) {
      res.json({ messages: [], activeTeamId: null, chatEnabled: room.chatEnabled !== false });
      return;
    }
    const chatRoomId = getPresentationChatRoomId(room.id, teamId);
    const messages = db.data.chatMessages
      .filter((m) => m.organizationId === req.auth!.orgId && m.roomId === chatRoomId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    res.json({ messages, activeTeamId: teamId, chatEnabled: room.chatEnabled !== false });
  }
);

judgingRouter.post(
  '/presentations/rooms/:meetingId/chat',
  requireAuth,
  requireRoles(['super_admin', 'org_owner', 'org_admin', 'organizer', 'judge']),
  (req: AuthRequest, res) => {
    const parsed = z
      .object({ content: z.string().min(1).max(1200), teamId: z.string().optional() })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    const room = db.data.meetings.find((m) => m.id === req.params.meetingId && m.organizationId === req.auth!.orgId);
    if (!room) {
      res.status(404).json({ error: 'Judging room not found.' });
      return;
    }
    if (room.chatEnabled === false) {
      res.status(403).json({ error: 'Chat is disabled for this judging room.' });
      return;
    }
    const activeTeam = findActiveTeamInRoom(room.hackathonId, room.id);
    const targetTeamId = parsed.data.teamId || activeTeam?.id;
    if (!targetTeamId) {
      res.status(409).json({ error: 'No active or invited team is currently in this room.' });
      return;
    }
    const chatRoomId = getPresentationChatRoomId(room.id, targetTeamId);
    const msg = {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: req.auth!.orgId,
      roomType: 'team' as const,
      roomId: chatRoomId,
      senderId: req.auth!.sub,
      senderName: req.currentUser!.name,
      senderRole: req.auth!.role,
      content: parsed.data.content.trim(),
      createdAt: new Date().toISOString(),
    };
    db.data.chatMessages.push(msg);
    db.scheduleSave();
    emitPresentationRoomEvent(room.id, 'presentation:chat', { ...msg, teamId: targetTeamId });
    res.status(201).json({ message: msg });
  }
);

judgingRouter.post('/command-center/issues', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    hackathonId: z.string().min(1),
    title: z.string().min(4).max(200),
    severity: z.enum(['low', 'medium', 'high']).default('medium'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a clear description of the technical issue.' });
    return;
  }
  const issue = {
    id: `iss_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: req.auth!.orgId,
    hackathonId: parsed.data.hackathonId,
    reportedBy: req.currentUser!.name,
    title: parsed.data.title,
    severity: parsed.data.severity,
    status: 'open' as const,
    createdAt: new Date().toISOString(),
  };
  db.data.technicalIssues.unshift(issue);
  db.scheduleSave();
  emitOrgEvent(req.auth!.orgId, 'issue:created', issue);
  res.status(201).json({ issue });
});

judgingRouter.patch(
  '/command-center/issues/:id',
  requireAuth,
  requireRoles(['org_owner', 'org_admin', 'organizer']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ status: z.enum(['open', 'investigating', 'resolved']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const issue = db.data.technicalIssues.find(
      (i) => i.id === req.params.id && i.organizationId === req.auth!.orgId
    );
    if (!issue) {
      res.status(404).json({ error: 'Issue not found.' });
      return;
    }
    issue.status = parsed.data.status;
    db.scheduleSave();
    emitOrgEvent(req.auth!.orgId, 'issue:updated', issue);
    res.json({ issue });
  }
);

// --- VIRTUAL ROOM CHAT ---
judgingRouter.get('/chat/:teamId', requireAuth, (req: AuthRequest, res) => {
  const team = db.data.teams.find(
    (t) => t.id === req.params.teamId && t.organizationId === req.auth!.orgId
  );
  if (!team) {
    res.status(404).json({ error: 'Team room not found.' });
    return;
  }
  const isStaff = ['super_admin', 'org_owner', 'org_admin', 'organizer', 'mentor', 'judge'].includes(req.auth!.role);
  if (!isStaff && !team.memberIds.includes(req.auth!.sub)) {
    res.status(403).json({ error: 'You do not have access to this team room.' });
    return;
  }
  const messages = db.data.chatMessages
    .filter((m) => m.organizationId === req.auth!.orgId && m.roomId === team.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  res.json({ messages });
});

judgingRouter.post('/chat/:teamId', requireAuth, (req: AuthRequest, res) => {
  const parsed = z.object({ content: z.string().min(1).max(1200) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  const team = db.data.teams.find(
    (t) => t.id === req.params.teamId && t.organizationId === req.auth!.orgId
  );
  if (!team) {
    res.status(404).json({ error: 'Team room not found.' });
    return;
  }
  const isStaff = ['super_admin', 'org_owner', 'org_admin', 'organizer', 'mentor', 'judge'].includes(req.auth!.role);
  if (!isStaff && !team.memberIds.includes(req.auth!.sub)) {
    res.status(403).json({ error: 'You do not have access to post in this team room.' });
    return;
  }
  const msg = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    organizationId: req.auth!.orgId,
    roomType: 'team' as const,
    roomId: team.id,
    senderId: req.auth!.sub,
    senderName: req.currentUser!.name,
    senderRole: req.auth!.role,
    content: parsed.data.content.trim(),
    createdAt: new Date().toISOString(),
  };
  db.data.chatMessages.push(msg);
  db.scheduleSave();
  emitTeamEvent(team.id, 'chat:message', msg);
  res.status(201).json({ message: msg });
});
