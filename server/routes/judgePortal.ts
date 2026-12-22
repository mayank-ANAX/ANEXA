import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { recordAuditLog, requireAuth, requireRoles, type AuthRequest } from '../auth.ts';
import { isGeminiConfigured, runJudgeIntelligenceAssistant } from '../ai.ts';
import { db } from '../db.ts';
import {
  emitOrgEvent,
  emitPresentationRoomEvent,
  emitUserEvent,
} from '../realtime.ts';
import {
  findActiveTeamInRoom,
  getOrderedRoomQueue,
  getTeamOfficialSubmission,
  isSafeMeetingUrl,
} from '../presentationHelpers.ts';
import type { Evaluation, JudgeAssignment, JudgeProfile, Meeting } from '../types.ts';

export const judgePortalRouter = Router();

const PRESENTATION_STAGES: NonNullable<Meeting['presentationStage']>[] = [
  'introduction',
  'presentation',
  'live_demo',
  'qa',
  'evaluation',
];

const DEFAULT_STAGE_MINUTES: Record<string, number> = {
  introduction: 2,
  presentation: 5,
  live_demo: 3,
  qa: 3,
  evaluation: 2,
};

function getMyJudgeProfile(req: AuthRequest): JudgeProfile | undefined {
  const orgId = req.auth!.orgId;
  return db.data.judges.find((j) => j.userId === req.auth!.sub && j.organizationId === orgId);
}

function getScopedAssignments(req: AuthRequest, judge: JudgeProfile | undefined, hackathonId?: string): JudgeAssignment[] {
  const orgId = req.auth!.orgId;
  if (!judge) return [];
  return db.data.judgeAssignments.filter(
    (a) =>
      a.organizationId === orgId &&
      a.judgeId === judge.id &&
      (!hackathonId || a.hackathonId === hackathonId)
  );
}

function getAssignedHackathonIds(judge: JudgeProfile | undefined, orgId: string): string[] {
  if (!judge) return [];
  const ids = new Set<string>();
  for (const a of db.data.judgeAssignments) {
    if (a.organizationId === orgId && a.judgeId === judge.id) ids.add(a.hackathonId);
  }
  for (const m of db.data.meetings) {
    if (m.organizationId === orgId && m.roomType === 'judging_room' && m.assignedJudgeIds?.includes(judge.id)) {
      ids.add(m.hackathonId);
    }
  }
  return [...ids];
}

function isTeamAssignedToJudge(judge: JudgeProfile | undefined, orgId: string, teamId: string): boolean {
  if (!judge) return false;
  if (db.data.judgeAssignments.some((a) => a.organizationId === orgId && a.judgeId === judge.id && a.teamId === teamId)) {
    return true;
  }
  const team = db.data.teams.find((t) => t.id === teamId && t.organizationId === orgId);
  if (!team) return false;
  if (team.presentationRoomId) {
    const room = db.data.meetings.find((m) => m.id === team.presentationRoomId && m.organizationId === orgId);
    if (room?.assignedJudgeIds?.includes(judge.id)) return true;
  }
  return false;
}

function computePanelVisibilityStage(
  orgId: string,
  teamId: string,
  hackathonId: string
): {
  mode: 'individual' | 'panel';
  stage: 'independent' | 'panel_review' | 'consolidated';
  totalPanelJudges: number;
  submittedCount: number;
  discrepancySpread: number;
  resultsPublished: boolean;
} {
  const assignments = db.data.judgeAssignments.filter(
    (a) => a.organizationId === orgId && a.hackathonId === hackathonId && a.teamId === teamId
  );
  const mode: 'individual' | 'panel' =
    assignments.length > 1 || assignments.some((a) => a.judgingMode === 'panel') ? 'panel' : 'individual';
  const judgeIds = new Set(assignments.map((a) => a.judgeId));
  const submitted = db.data.evaluations.filter(
    (e) =>
      e.organizationId === orgId &&
      e.hackathonId === hackathonId &&
      e.teamId === teamId &&
      e.status === 'submitted' &&
      (judgeIds.size === 0 || judgeIds.has(e.judgeId))
  );
  const hk = db.data.hackathons.find((h) => h.id === hackathonId && h.organizationId === orgId);
  const resultsPublished = hk?.resultPublication?.status === 'published';

  let spread = 0;
  if (submitted.length >= 2) {
    const totals = submitted.map((e) => e.weightedTotal);
    spread = Number((Math.max(...totals) - Math.min(...totals)).toFixed(1));
  }

  let stage: 'independent' | 'panel_review' | 'consolidated' = 'independent';
  if (resultsPublished) {
    stage = 'consolidated';
  } else if (mode === 'panel' && assignments.length > 0 && submitted.length >= assignments.length) {
    stage = 'panel_review';
  }
  return {
    mode,
    stage,
    totalPanelJudges: Math.max(assignments.length, mode === 'panel' ? 2 : 1),
    submittedCount: submitted.length,
    discrepancySpread: spread,
    resultsPublished,
  };
}

function getLiveElapsedSec(room: Meeting): {
  running: boolean;
  totalElapsedSec: number;
  stageElapsedSec: number;
  currentStage: NonNullable<Meeting['presentationStage']>;
  stageSuggestedSec: number;
  stageWarning: 'ok' | 'approaching' | 'exceeded';
} {
  const stage = room.presentationStage || 'introduction';
  const baseTotal = room.timerElapsedSec || 0;
  const stageMap = room.stageElapsedByStage || {};
  const baseStage = stageMap[stage] || 0;
  const delta =
    room.timerRunning && room.timerStartedAt
      ? Math.max(0, Math.floor((Date.now() - new Date(room.timerStartedAt).getTime()) / 1000))
      : 0;
  const totalElapsedSec = baseTotal + delta;
  const stageElapsedSec = baseStage + delta;
  const suggestedMin = (room.stageSuggestedMinutes || DEFAULT_STAGE_MINUTES)[stage] ?? 3;
  const stageSuggestedSec = suggestedMin * 60;
  let stageWarning: 'ok' | 'approaching' | 'exceeded' = 'ok';
  if (stageElapsedSec > stageSuggestedSec) stageWarning = 'exceeded';
  else if (stageElapsedSec >= Math.floor(stageSuggestedSec * 0.8)) stageWarning = 'approaching';

  return {
    running: Boolean(room.timerRunning),
    totalElapsedSec,
    stageElapsedSec,
    currentStage: stage,
    stageSuggestedSec,
    stageWarning,
  };
}

function notifyOrgOrganizers(orgId: string, title: string, body: string, category: 'evaluation' | 'presentation' | 'system') {
  const orgMembers = db.data.memberships.filter(
    (m) => m.organizationId === orgId && ['organizer', 'org_owner', 'org_admin'].includes(m.role) && m.status === 'active'
  );
  const now = new Date().toISOString();
  for (const m of orgMembers) {
    const item = {
      id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: orgId,
      userId: m.userId,
      title,
      body,
      category,
      read: false,
      createdAt: now,
    };
    db.data.notifications.unshift(item);
    emitUserEvent(m.userId, 'notification:new', item);
  }
}

function computeWeightedScore(
  criteria: { id: string; name: string; weight: number; maxScore: number }[],
  scores: Record<string, number>
): { ok: true; weightedTotal: number } | { ok: false; error: string } {
  let totalWeight = 0;
  let weightedSum = 0;
  for (const c of criteria) {
    const val = scores[c.id];
    if (typeof val !== 'number' || Number.isNaN(val) || val < 0 || val > c.maxScore) {
      return { ok: false, error: `Score for "${c.name}" must be between 0 and ${c.maxScore}.` };
    }
    totalWeight += c.weight;
    weightedSum += (val / c.maxScore) * c.weight;
  }
  const weightedTotal = totalWeight > 0 ? Number(((weightedSum / totalWeight) * 100).toFixed(1)) : 0;
  return { ok: true, weightedTotal };
}

function sanitizeEvaluationForViewer(ev: Evaluation, isOwner: boolean, stage: 'independent' | 'panel_review' | 'consolidated') {
  if (isOwner) return ev;
  // Never reveal another judge's draft evaluations or unshared private notes
  if (ev.status !== 'submitted' || stage === 'independent') return null;
  return {
    id: ev.id,
    judgeId: ev.judgeId,
    judgeName: ev.judgeName,
    teamId: ev.teamId,
    teamName: ev.teamName,
    scores: ev.scores,
    weightedTotal: ev.weightedTotal,
    feedback: ev.feedback,
    strengths: ev.strengths || '',
    weaknesses: ev.weaknesses || '',
    improvements: ev.improvements || '',
    sharedNote: ev.sharedNotesWithPanel ? ev.privateNotes || '' : null,
    submittedAt: ev.submittedAt,
    status: ev.status,
  };
}

// --- 1. JUDGE DASHBOARD ---
judgePortalRouter.get(
  '/judge/dashboard',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not configured for this organization.' });
      return;
    }
    const filterHkId = typeof req.query.hackathonId === 'string' && req.query.hackathonId ? req.query.hackathonId : undefined;
    const assignedHkIds = getAssignedHackathonIds(judge, orgId);
    if (filterHkId && !assignedHkIds.includes(filterHkId)) {
      res.status(403).json({ error: 'You are not assigned to this hackathon.' });
      return;
    }

    const activeHkIds = filterHkId ? [filterHkId] : assignedHkIds;
    const hackathons = db.data.hackathons.filter(
      (h) => h.organizationId === orgId && assignedHkIds.includes(h.id)
    );
    const scopedAssignments = getScopedAssignments(req, judge, filterHkId);
    const uniqueTeamIds = [...new Set(scopedAssignments.map((a) => a.teamId))];
    const myEvals = db.data.evaluations.filter(
      (e) =>
        e.organizationId === orgId &&
        e.judgeId === judge.id &&
        activeHkIds.includes(e.hackathonId)
    );
    const completedTeamIds = new Set(myEvals.filter((e) => e.status === 'submitted').map((e) => e.teamId));
    const draftTeamIds = new Set(myEvals.filter((e) => e.status === 'draft').map((e) => e.teamId));

    const myRooms = db.data.meetings.filter(
      (m) =>
        m.organizationId === orgId &&
        m.roomType === 'judging_room' &&
        activeHkIds.includes(m.hackathonId) &&
        (!m.assignedJudgeIds?.length || m.assignedJudgeIds.includes(judge.id))
    );

    const schedule: {
      teamId: string;
      teamName: string;
      projectTitle: string;
      hackathonId: string;
      hackathonTitle: string;
      roomId: string | null;
      roomLabel: string;
      slot: string | null;
      status: string;
      evalStatus: string;
      judgingMode: 'individual' | 'panel';
    }[] = [];

    let activePresentations = 0;
    let waitingTeams = 0;
    let upcomingPresentations = 0;

    for (const room of myRooms) {
      const queue = getOrderedRoomQueue(room.hackathonId, room.id);
      const hk = hackathons.find((h) => h.id === room.hackathonId);
      for (const team of queue) {
        if (['invited', 'presenting'].includes(team.presentationStatus)) activePresentations++;
        if (['waiting', 'in_queue'].includes(team.presentationStatus)) waitingTeams++;
        if (['waiting', 'in_queue', 'invited'].includes(team.presentationStatus)) upcomingPresentations++;
        const sub = getTeamOfficialSubmission(team);
        const asn = scopedAssignments.find((a) => a.teamId === team.id);
        schedule.push({
          teamId: team.id,
          teamName: team.name,
          projectTitle: sub?.title || 'Submission pending',
          hackathonId: room.hackathonId,
          hackathonTitle: hk?.title || '',
          roomId: room.id,
          roomLabel: room.roomLabel || room.title,
          slot: team.presentationSlot || null,
          status: team.presentationStatus,
          evalStatus: completedTeamIds.has(team.id)
            ? 'submitted'
            : draftTeamIds.has(team.id)
            ? 'draft'
            : 'pending',
          judgingMode: asn?.judgingMode || 'individual',
        });
      }
    }

    const individualCount = scopedAssignments.filter((a) => (a.judgingMode || 'individual') === 'individual').length;
    const panelCount = scopedAssignments.filter((a) => a.judgingMode === 'panel').length;

    const pendingPanelDiscussions = scopedAssignments.filter((a) => {
      if (a.judgingMode !== 'panel') return false;
      const vis = computePanelVisibilityStage(orgId, a.teamId, a.hackathonId);
      return vis.stage === 'panel_review' && !db.data.panelDiscussions.some(
        (d) => d.teamId === a.teamId && d.kind === 'consensus_recommendation'
      );
    }).length;

    const progressByHackathon = hackathons
      .filter((h) => activeHkIds.includes(h.id))
      .map((hk) => {
        const hkAssignments = scopedAssignments.filter((a) => a.hackathonId === hk.id);
        const done = hkAssignments.filter((a) => completedTeamIds.has(a.teamId)).length;
        const rounds = db.data.rounds
          .filter((r) => r.organizationId === orgId && r.hackathonId === hk.id)
          .sort((a, b) => a.order - b.order)
          .map((r) => {
            const rAsn = hkAssignments.filter((a) => a.roundId === r.id);
            const rDone = rAsn.filter((a) => completedTeamIds.has(a.teamId)).length;
            return {
              id: r.id,
              name: r.name,
              status: r.status,
              assigned: rAsn.length,
              completed: rDone,
              pct: rAsn.length > 0 ? Math.round((rDone / rAsn.length) * 100) : 0,
            };
          });
        return {
          hackathonId: hk.id,
          title: hk.title,
          status: hk.status,
          assigned: hkAssignments.length,
          completed: done,
          pct: hkAssignments.length > 0 ? Math.round((done / hkAssignments.length) * 100) : 0,
          rounds,
        };
      });

    const pendingActions: {
      id: string;
      title: string;
      subtitle: string;
      priority: 'urgent' | 'high' | 'normal';
      targetTab: string;
      teamId?: string;
      hackathonId?: string;
    }[] = [];

    for (const s of schedule) {
      if (['invited', 'presenting'].includes(s.status)) {
        pendingActions.push({
          id: `act_live_${s.teamId}`,
          title: `Live session: ${s.teamName}`,
          subtitle: `${s.roomLabel} · ${s.projectTitle}`,
          priority: 'urgent',
          targetTab: 'rooms',
          teamId: s.teamId,
          hackathonId: s.hackathonId,
        });
      }
    }
    for (const a of scopedAssignments) {
      if (!completedTeamIds.has(a.teamId)) {
        const team = db.data.teams.find((t) => t.id === a.teamId);
        const sub = team ? getTeamOfficialSubmission(team) : null;
        pendingActions.push({
          id: `act_eval_${a.id}`,
          title: draftTeamIds.has(a.teamId)
            ? `Finish draft: ${sub?.title || team?.name}`
            : `Evaluate: ${sub?.title || team?.name}`,
          subtitle: `${a.judgingMode === 'panel' ? 'Panel' : 'Individual'}${a.isLeadJudge ? ' · Lead Judge' : ''}`,
          priority: draftTeamIds.has(a.teamId) ? 'high' : 'normal',
          targetTab: 'projects',
          teamId: a.teamId,
          hackathonId: a.hackathonId,
        });
      }
    }

    const continueItem = (() => {
      const draftEval = myEvals.find((e) => e.status === 'draft');
      if (draftEval) {
        const sub = db.data.submissions.find((s) => s.id === draftEval.submissionId);
        return {
          teamId: draftEval.teamId,
          hackathonId: draftEval.hackathonId,
          teamName: draftEval.teamName,
          projectTitle: sub?.title || draftEval.teamName,
          reason: 'Resume saved evaluation draft',
        };
      }
      const nextPending = scopedAssignments.find((a) => !completedTeamIds.has(a.teamId));
      if (nextPending) {
        const team = db.data.teams.find((t) => t.id === nextPending.teamId);
        const sub = team ? getTeamOfficialSubmission(team) : null;
        return {
          teamId: nextPending.teamId,
          hackathonId: nextPending.hackathonId,
          teamName: team?.name || '',
          projectTitle: sub?.title || team?.name || '',
          reason: 'Next assigned project awaiting evaluation',
        };
      }
      return null;
    })();

    const deadlines = scopedAssignments
      .filter((a) => a.deadline)
      .map((a) => {
        const team = db.data.teams.find((t) => t.id === a.teamId);
        const hk = hackathons.find((h) => h.id === a.hackathonId);
        return {
          id: a.id,
          teamId: a.teamId,
          teamName: team?.name || '',
          hackathonTitle: hk?.title || '',
          deadline: a.deadline!,
          completed: completedTeamIds.has(a.teamId),
        };
      })
      .sort((a, b) => a.deadline.localeCompare(b.deadline));

    const announcements = db.data.orgAnnouncements
      .filter(
        (a) =>
          a.organizationId === orgId &&
          a.status === 'sent' &&
          (!a.hackathonId || assignedHkIds.includes(a.hackathonId)) &&
          ['all_org', 'staff_admins', 'organizers', 'hackathon'].includes(a.audience)
      )
      .slice(0, 5);

    const notifications = db.data.notifications
      .filter((n) => n.userId === req.auth!.sub)
      .slice(0, 8);

    const recentActivities = db.data.auditLogs
      .filter(
        (l) =>
          l.organizationId === orgId &&
          (l.actorId === req.auth!.sub || l.action.startsWith('presentation.') || l.action.startsWith('evaluation.'))
      )
      .slice(0, 8);

    res.json({
      judge: {
        id: judge.id,
        name: judge.name,
        title: judge.title,
        availability: judge.availability,
        maxAssignments: judge.maxAssignments,
      },
      metrics: {
        totalAssignedHackathons: hackathons.length,
        activeHackathons: hackathons.filter((h) => ['live', 'judging', 'published'].includes(h.status)).length,
        assignedProjects: uniqueTeamIds.length,
        pendingEvaluations: uniqueTeamIds.filter((tid) => !completedTeamIds.has(tid)).length,
        completedEvaluations: uniqueTeamIds.filter((tid) => completedTeamIds.has(tid)).length,
        upcomingPresentations,
        activePresentations,
        waitingTeams,
        individualAssignments: individualCount,
        panelAssignments: panelCount,
        pendingPanelDiscussions,
        workloadCapacity: judge.maxAssignments,
      },
      deadlines,
      schedule,
      pendingActions: pendingActions.slice(0, 8),
      continueJudging: continueItem,
      progressByHackathon,
      announcements,
      notifications,
      recentActivities,
      aiConfigured: isGeminiConfigured(),
    });
  }
);

// --- 2. MY HACKATHONS (MULTIPLE EVENT WORKSPACES) ---
judgePortalRouter.get(
  '/judge/hackathons',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const assignedHkIds = getAssignedHackathonIds(judge, orgId);
    const list = db.data.hackathons
      .filter((h) => h.organizationId === orgId && assignedHkIds.includes(h.id))
      .map((hk) => {
        const assignments = db.data.judgeAssignments.filter(
          (a) => a.organizationId === orgId && a.hackathonId === hk.id && a.judgeId === judge.id
        );
        const teams = assignments
          .map((a) => db.data.teams.find((t) => t.id === a.teamId))
          .filter((t): t is NonNullable<typeof t> => Boolean(t));
        const myEvals = db.data.evaluations.filter(
          (e) => e.organizationId === orgId && e.hackathonId === hk.id && e.judgeId === judge.id
        );
        const completed = myEvals.filter((e) => e.status === 'submitted').length;
        const rounds = db.data.rounds
          .filter((r) => r.organizationId === orgId && r.hackathonId === hk.id)
          .sort((a, b) => a.order - b.order);
        const rooms = db.data.meetings
          .filter((m) => m.organizationId === orgId && m.hackathonId === hk.id && m.roomType === 'judging_room')
          .filter((m) => !m.assignedJudgeIds?.length || m.assignedJudgeIds.includes(judge.id));
        const announcements = db.data.orgAnnouncements.filter(
          (a) => a.organizationId === orgId && a.hackathonId === hk.id && a.status === 'sent'
        );
        const modes = [...new Set(assignments.map((a) => a.judgingMode || 'individual'))];
        return {
          id: hk.id,
          title: hk.title,
          tagline: hk.tagline,
          status: hk.status,
          mode: hk.mode,
          startDate: hk.startDate,
          endDate: hk.endDate,
          rules: hk.rules,
          assignedTracks: [...new Set(teams.map((t) => t.track))],
          judgingModes: modes,
          isLeadJudge: assignments.some((a) => a.isLeadJudge),
          assignedProjectCount: assignments.length,
          completedEvaluationCount: completed,
          progressPct: assignments.length > 0 ? Math.round((completed / assignments.length) * 100) : 0,
          rounds,
          criteria: hk.judgingCriteria,
          rooms: rooms.map((r) => ({
            id: r.id,
            label: r.roomLabel || r.title,
            status: r.status,
            scheduledAt: r.scheduledAt,
            configured: Boolean(isSafeMeetingUrl(r.url)),
            queueCount: getOrderedRoomQueue(hk.id, r.id).length,
          })),
          announcements,
          teams: teams.map((t) => ({ id: t.id, name: t.name, track: t.track, presentationStatus: t.presentationStatus })),
        };
      });
    res.json({ hackathons: list });
  }
);

// --- 3. PROJECT EVALUATION CENTER ---
judgePortalRouter.get(
  '/judge/projects',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const { hackathonId, track, roundId, evalStatus, presStatus, mode, search } = req.query as Record<string, string | undefined>;
    const assignedHkIds = getAssignedHackathonIds(judge, orgId);
    if (hackathonId && !assignedHkIds.includes(hackathonId)) {
      res.status(403).json({ error: 'You are not assigned to this hackathon.' });
      return;
    }

    const assignments = getScopedAssignments(req, judge, hackathonId);
    const items = assignments
      .map((a) => {
        const hk = db.data.hackathons.find((h) => h.id === a.hackathonId);
        const team = db.data.teams.find((t) => t.id === a.teamId);
        if (!hk || !team) return null;
        const sub = getTeamOfficialSubmission(team);
        const round = db.data.rounds.find((r) => r.id === (a.roundId || sub?.roundId));
        const myEval = db.data.evaluations.find(
          (e) => e.organizationId === orgId && e.judgeId === judge.id && e.teamId === team.id && e.hackathonId === hk.id
        );
        const allTeamAssignments = db.data.judgeAssignments.filter(
          (x) => x.organizationId === orgId && x.hackathonId === hk.id && x.teamId === team.id
        );
        const panelMembers = allTeamAssignments
          .map((x) => {
            const jp = db.data.judges.find((j) => j.id === x.judgeId);
            return jp ? { id: jp.id, name: jp.name, isLeadJudge: Boolean(x.isLeadJudge) } : null;
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        const eStatus = myEval?.status === 'submitted' ? 'submitted' : myEval?.status === 'draft' ? 'draft' : 'pending';
        const jMode = a.judgingMode || (allTeamAssignments.length > 1 ? 'panel' : 'individual');
        const vis = computePanelVisibilityStage(orgId, team.id, hk.id);
        return {
          assignmentId: a.id,
          hackathonId: hk.id,
          hackathonTitle: hk.title,
          teamId: team.id,
          teamName: team.name,
          track: team.track,
          roundId: round?.id || '',
          roundName: round?.name || 'Evaluation Round',
          submissionId: sub?.id || null,
          projectTitle: sub?.title || 'Submission pending',
          summary: sub?.summary || '',
          submittedAt: sub?.submittedAt || null,
          deadline: a.deadline || null,
          evaluationStatus: eStatus,
          evaluationLocked: Boolean(myEval?.locked),
          reopenRequested: Boolean(myEval?.reopenRequested),
          myWeightedScore: myEval ? myEval.weightedTotal : null,
          presentationStatus: team.presentationStatus,
          presentationRoomId: team.presentationRoomId || null,
          judgingMode: jMode,
          isLeadJudge: Boolean(a.isLeadJudge),
          visibilityStage: vis.stage,
          panelMembers,
          hasConflict: judge.conflictTeamIds.includes(team.id),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .filter((x) => (!track || x.track === track))
      .filter((x) => (!roundId || x.roundId === roundId))
      .filter((x) => (!evalStatus || x.evaluationStatus === evalStatus))
      .filter((x) => (!presStatus || x.presentationStatus === presStatus))
      .filter((x) => (!mode || x.judgingMode === mode))
      .filter((x) => {
        if (!search) return true;
        const q = search.toLowerCase();
        return (
          x.projectTitle.toLowerCase().includes(q) ||
          x.teamName.toLowerCase().includes(q) ||
          x.track.toLowerCase().includes(q)
        );
      });

    res.json({ projects: items });
  }
);

judgePortalRouter.get(
  '/judge/projects/:teamId',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    const teamId = req.params.teamId;
    if (!judge || !isTeamAssignedToJudge(judge, orgId, teamId)) {
      res.status(403).json({ error: 'You are not authorized to access this project.' });
      return;
    }
    const team = db.data.teams.find((t) => t.id === teamId && t.organizationId === orgId);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    const hk = db.data.hackathons.find((h) => h.id === team.hackathonId && h.organizationId === orgId);
    if (!hk) {
      res.status(404).json({ error: 'Hackathon not found.' });
      return;
    }
    const sub = getTeamOfficialSubmission(team);
    const assignment = db.data.judgeAssignments.find(
      (a) => a.organizationId === orgId && a.judgeId === judge.id && a.teamId === team.id
    );
    const myEval = db.data.evaluations.find(
      (e) => e.organizationId === orgId && e.judgeId === judge.id && e.teamId === team.id && e.hackathonId === hk.id
    );
    const vis = computePanelVisibilityStage(orgId, team.id, hk.id);
    const allTeamAssignments = db.data.judgeAssignments.filter(
      (a) => a.organizationId === orgId && a.hackathonId === hk.id && a.teamId === team.id
    );
    const panelMembers = allTeamAssignments
      .map((a) => {
        const jp = db.data.judges.find((j) => j.id === a.judgeId);
        const ev = db.data.evaluations.find(
          (e) => e.organizationId === orgId && e.hackathonId === hk.id && e.teamId === team.id && e.judgeId === a.judgeId
        );
        return jp
          ? {
              judgeId: jp.id,
              name: jp.name,
              title: jp.title,
              isLeadJudge: Boolean(a.isLeadJudge),
              evalStatus: ev?.status || 'pending',
              submittedAt: ev?.status === 'submitted' ? ev.submittedAt : null,
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const otherEvals = db.data.evaluations
      .filter(
        (e) => e.organizationId === orgId && e.hackathonId === hk.id && e.teamId === team.id && e.judgeId !== judge.id
      )
      .map((e) => sanitizeEvaluationForViewer(e, false, vis.stage))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const aiAnalysis = sub
      ? db.data.aiAnalyses.find((a) => a.organizationId === orgId && a.submissionId === sub.id) || null
      : null;

    res.json({
      hackathon: {
        id: hk.id,
        title: hk.title,
        status: hk.status,
        criteria: hk.judgingCriteria,
        resultsPublished: vis.resultsPublished,
      },
      team: {
        id: team.id,
        name: team.name,
        track: team.track,
        presentationStatus: team.presentationStatus,
        presentationRoomId: team.presentationRoomId || null,
        presentationSlot: team.presentationSlot || null,
        presentationInstructions: team.presentationInstructions || '',
        memberCount: team.memberIds.length,
      },
      assignment: assignment || null,
      submission: sub
        ? {
            id: sub.id,
            title: sub.title,
            summary: sub.summary,
            problemStatement: sub.problemStatement,
            solution: sub.solution,
            techStack: sub.techStack,
            githubUrl: isSafeMeetingUrl(sub.githubUrl) || sub.githubUrl,
            demoUrl: isSafeMeetingUrl(sub.demoUrl) || sub.demoUrl,
            presentationUrl: isSafeMeetingUrl(sub.presentationUrl) || sub.presentationUrl || '',
            documentationUrl: isSafeMeetingUrl(sub.documentationUrl) || sub.documentationUrl || '',
            imageUrls: sub.imageUrls || [],
            documentName: sub.documentName,
            documentText: sub.documentText,
            version: sub.version,
            status: sub.status,
            submittedAt: sub.submittedAt,
            readOnly: true,
          }
        : null,
      myEvaluation: myEval || null,
      visibility: vis,
      panelMembers,
      permittedPanelEvaluations: otherEvals,
      aiAnalysis,
      aiConfigured: isGeminiConfigured(),
    });
  }
);

// --- 4. EVALUATIONS (SERVER-VALIDATED WEIGHTING, DRAFT/SUBMIT/LOCK, REOPEN) ---
judgePortalRouter.get(
  '/judge/evaluations',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const hackathonId = typeof req.query.hackathonId === 'string' && req.query.hackathonId ? req.query.hackathonId : undefined;
    const list = db.data.evaluations
      .filter((e) => e.organizationId === orgId && e.judgeId === judge.id && (!hackathonId || e.hackathonId === hackathonId))
      .map((e) => {
        const hk = db.data.hackathons.find((h) => h.id === e.hackathonId);
        const sub = db.data.submissions.find((s) => s.id === e.submissionId);
        const vis = computePanelVisibilityStage(orgId, e.teamId, e.hackathonId);
        return {
          ...e,
          hackathonTitle: hk?.title || '',
          projectTitle: sub?.title || e.teamName,
          visibilityStage: vis.stage,
          judgingMode: e.judgingMode || vis.mode,
        };
      });
    res.json({ evaluations: list });
  }
);

judgePortalRouter.post(
  '/judge/evaluations',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      hackathonId: z.string().min(1),
      teamId: z.string().min(1),
      submissionId: z.string().min(1),
      scores: z.record(z.string(), z.number().min(0).max(100)),
      feedback: z.string().max(3000).default(''),
      privateNotes: z.string().max(3000).optional(),
      strengths: z.string().max(1500).optional(),
      weaknesses: z.string().max(1500).optional(),
      improvements: z.string().max(1500).optional(),
      presentationNotes: z.string().max(2000).optional(),
      qaNotes: z.string().max(2000).optional(),
      status: z.enum(['draft', 'submitted']).default('draft'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid evaluation payload.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge || !isTeamAssignedToJudge(judge, orgId, parsed.data.teamId)) {
      res.status(403).json({ error: 'You are not assigned to evaluate this project.' });
      return;
    }
    if (judge.conflictTeamIds.includes(parsed.data.teamId)) {
      res.status(403).json({ error: 'You have a declared conflict of interest with this team.' });
      return;
    }
    if (parsed.data.status === 'submitted' && parsed.data.feedback.trim().length < 5) {
      res.status(400).json({ error: 'Provide overall constructive feedback (at least 5 characters) before final submission.' });
      return;
    }

    const hackathon = db.data.hackathons.find(
      (h) => h.id === parsed.data.hackathonId && h.organizationId === orgId
    );
    const team = db.data.teams.find(
      (t) => t.id === parsed.data.teamId && t.organizationId === orgId && t.hackathonId === parsed.data.hackathonId
    );
    if (!hackathon || !team) {
      res.status(404).json({ error: 'Hackathon or team not found.' });
      return;
    }

    const calc = computeWeightedScore(hackathon.judgingCriteria, parsed.data.scores);
    if (!calc.ok) {
      res.status(400).json({ error: calc.error });
      return;
    }

    let evalRecord = db.data.evaluations.find(
      (e) => e.organizationId === orgId && e.judgeId === judge.id && e.teamId === team.id && e.hackathonId === hackathon.id
    );
    if (evalRecord?.locked && evalRecord.status === 'submitted') {
      res.status(409).json({
        error: 'This evaluation is submitted and locked. Submit a reopening request for authorized organizer review.',
      });
      return;
    }

    const now = new Date().toISOString();
    const assignment = db.data.judgeAssignments.find(
      (a) => a.organizationId === orgId && a.judgeId === judge.id && a.teamId === team.id
    );
    const vis = computePanelVisibilityStage(orgId, team.id, hackathon.id);
    const historyEntry = {
      id: `evh_${crypto.randomUUID().slice(0, 8)}`,
      actorId: req.auth!.sub,
      actorName: judge.name,
      action: (parsed.data.status === 'submitted' ? 'submitted' : 'draft_saved') as 'submitted' | 'draft_saved',
      weightedTotal: calc.weightedTotal,
      note:
        parsed.data.status === 'submitted'
          ? 'Final evaluation submitted and locked.'
          : 'Evaluation draft saved.',
      createdAt: now,
    };

    if (evalRecord) {
      evalRecord.scores = parsed.data.scores;
      evalRecord.weightedTotal = calc.weightedTotal;
      evalRecord.feedback = parsed.data.feedback;
      evalRecord.privateNotes = parsed.data.privateNotes ?? evalRecord.privateNotes;
      evalRecord.strengths = parsed.data.strengths ?? evalRecord.strengths;
      evalRecord.weaknesses = parsed.data.weaknesses ?? evalRecord.weaknesses;
      evalRecord.improvements = parsed.data.improvements ?? evalRecord.improvements;
      evalRecord.presentationNotes = parsed.data.presentationNotes ?? evalRecord.presentationNotes;
      evalRecord.qaNotes = parsed.data.qaNotes ?? evalRecord.qaNotes;
      evalRecord.status = parsed.data.status;
      evalRecord.locked = parsed.data.status === 'submitted';
      evalRecord.judgingMode = assignment?.judgingMode || vis.mode;
      evalRecord.updatedAt = now;
      if (parsed.data.status === 'submitted') evalRecord.submittedAt = now;
      evalRecord.history = [...(evalRecord.history || []), historyEntry];
    } else {
      evalRecord = {
        id: `ev_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: orgId,
        hackathonId: hackathon.id,
        judgeId: judge.id,
        judgeName: judge.name,
        teamId: team.id,
        teamName: team.name,
        submissionId: parsed.data.submissionId,
        scores: parsed.data.scores,
        weightedTotal: calc.weightedTotal,
        feedback: parsed.data.feedback,
        privateNotes: parsed.data.privateNotes || '',
        strengths: parsed.data.strengths || '',
        weaknesses: parsed.data.weaknesses || '',
        improvements: parsed.data.improvements || '',
        presentationNotes: parsed.data.presentationNotes || '',
        qaNotes: parsed.data.qaNotes || '',
        judgingMode: assignment?.judgingMode || vis.mode,
        visibilityStage: vis.stage,
        sharedNotesWithPanel: false,
        locked: parsed.data.status === 'submitted',
        history: [historyEntry],
        status: parsed.data.status,
        submittedAt: now,
        updatedAt: now,
      };
      db.data.evaluations.unshift(evalRecord);
    }

    const sub = db.data.submissions.find((s) => s.id === parsed.data.submissionId && s.organizationId === orgId);
    if (sub && parsed.data.status === 'submitted') {
      sub.status = 'evaluated';
    }

    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: judge.name,
      action: parsed.data.status === 'submitted' ? 'evaluation.submitted_locked' : 'evaluation.draft_saved',
      entityType: 'evaluation',
      entityId: evalRecord.id,
      details: `${parsed.data.status === 'submitted' ? 'Submitted & locked' : 'Saved draft'} evaluation for ${team.name} (${calc.weightedTotal}/100).`,
    });
    db.scheduleSave();
    emitOrgEvent(orgId, 'evaluation:submitted', {
      id: evalRecord.id,
      teamId: team.id,
      teamName: team.name,
      status: evalRecord.status,
      weightedTotal: calc.weightedTotal,
    });
    res.json({ evaluation: evalRecord });
  }
);

judgePortalRouter.post(
  '/judge/evaluations/:evalId/request-reopen',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ reason: z.string().min(6).max(600) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a reason (at least 6 characters) to request reopening.' });
      return;
    }
    const judge = getMyJudgeProfile(req);
    const ev = db.data.evaluations.find(
      (e) => e.id === req.params.evalId && e.organizationId === req.auth!.orgId && e.judgeId === judge?.id
    );
    if (!ev) {
      res.status(404).json({ error: 'Evaluation not found.' });
      return;
    }
    ev.reopenRequested = true;
    ev.reopenReason = parsed.data.reason.trim();
    ev.history = [
      ...(ev.history || []),
      {
        id: `evh_${crypto.randomUUID().slice(0, 8)}`,
        actorId: req.auth!.sub,
        actorName: judge!.name,
        action: 'reopen_requested',
        weightedTotal: ev.weightedTotal,
        note: ev.reopenReason,
        createdAt: new Date().toISOString(),
      },
    ];
    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: judge!.name,
      action: 'evaluation.reopen_requested',
      entityType: 'evaluation',
      entityId: ev.id,
      details: `Requested reopening evaluation for ${ev.teamName}. Reason: ${ev.reopenReason}`,
    });
    notifyOrgOrganizers(
      req.auth!.orgId,
      `Evaluation Reopen Request — ${ev.teamName}`,
      `${judge!.name} requested reopening a locked evaluation: ${ev.reopenReason}`,
      'evaluation'
    );
    db.scheduleSave();
    res.json({ evaluation: ev });
  }
);

judgePortalRouter.post(
  '/judge/evaluations/:evalId/toggle-share-note',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ shared: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid share toggle.' });
      return;
    }
    const judge = getMyJudgeProfile(req);
    const ev = db.data.evaluations.find(
      (e) => e.id === req.params.evalId && e.organizationId === req.auth!.orgId && e.judgeId === judge?.id
    );
    if (!ev) {
      res.status(404).json({ error: 'Evaluation not found.' });
      return;
    }
    ev.sharedNotesWithPanel = parsed.data.shared;
    ev.history = [
      ...(ev.history || []),
      {
        id: `evh_${crypto.randomUUID().slice(0, 8)}`,
        actorId: req.auth!.sub,
        actorName: judge!.name,
        action: parsed.data.shared ? 'note_shared' : 'note_unshared',
        weightedTotal: ev.weightedTotal,
        note: parsed.data.shared ? 'Explicitly shared notes with authorized panel.' : 'Revoked note sharing with panel.',
        createdAt: new Date().toISOString(),
      },
    ];
    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: judge!.name,
      action: parsed.data.shared ? 'evaluation.note_shared' : 'evaluation.note_unshared',
      entityType: 'evaluation',
      entityId: ev.id,
      details: `${parsed.data.shared ? 'Shared' : 'Unshared'} notes with panel for ${ev.teamName}.`,
    });
    db.scheduleSave();
    res.json({ evaluation: ev });
  }
);

// --- 5. JUDGE PANEL & COLLABORATION (3-STAGE CONTROLLED VISIBILITY) ---
judgePortalRouter.get(
  '/judge/panels',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const hackathonId = typeof req.query.hackathonId === 'string' && req.query.hackathonId ? req.query.hackathonId : undefined;
    const myPanelAssignments = getScopedAssignments(req, judge, hackathonId).filter(
      (a) =>
        a.judgingMode === 'panel' ||
        db.data.judgeAssignments.filter((x) => x.organizationId === orgId && x.teamId === a.teamId).length > 1
    );

    const panels = myPanelAssignments.map((a) => {
      const team = db.data.teams.find((t) => t.id === a.teamId);
      const hk = db.data.hackathons.find((h) => h.id === a.hackathonId);
      const sub = team ? getTeamOfficialSubmission(team) : null;
      const vis = computePanelVisibilityStage(orgId, a.teamId, a.hackathonId);
      const allAsn = db.data.judgeAssignments.filter(
        (x) => x.organizationId === orgId && x.hackathonId === a.hackathonId && x.teamId === a.teamId
      );
      const members = allAsn
        .map((x) => {
          const jp = db.data.judges.find((j) => j.id === x.judgeId);
          if (!jp) return null;
          const ev = db.data.evaluations.find(
            (e) => e.organizationId === orgId && e.teamId === a.teamId && e.judgeId === jp.id
          );
          const sanitized = ev ? sanitizeEvaluationForViewer(ev, jp.id === judge.id, vis.stage) : null;
          return {
            judgeId: jp.id,
            name: jp.name,
            title: jp.title,
            isLeadJudge: Boolean(x.isLeadJudge),
            isMe: jp.id === judge.id,
            evalStatus: ev?.status || 'pending',
            weightedTotal: sanitized ? sanitized.weightedTotal : null,
            sharedNote: jp.id === judge.id ? ev?.privateNotes || '' : (sanitized as { sharedNote?: string | null } | null)?.sharedNote || null,
            feedback: sanitized ? sanitized.feedback : null,
            submittedAt: ev?.status === 'submitted' ? ev.submittedAt : null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const messages = db.data.panelDiscussions
        .filter((d) => d.organizationId === orgId && d.teamId === a.teamId)
        .sort((x, y) => x.createdAt.localeCompare(y.createdAt));

      return {
        teamId: a.teamId,
        teamName: team?.name || '',
        projectTitle: sub?.title || 'Submission pending',
        hackathonId: a.hackathonId,
        hackathonTitle: hk?.title || '',
        isLeadJudge: Boolean(a.isLeadJudge),
        visibility: vis,
        members,
        messages,
      };
    });

    res.json({ panels });
  }
);

judgePortalRouter.post(
  '/judge/panels/:teamId/messages',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      content: z.string().min(2).max(2000),
      kind: z.enum(['discussion', 'shared_note', 'consensus_recommendation']).default('discussion'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message must be at least 2 characters.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    const teamId = req.params.teamId;
    if (!judge || !isTeamAssignedToJudge(judge, orgId, teamId)) {
      res.status(403).json({ error: 'You are not assigned to this panel.' });
      return;
    }
    const assignment = db.data.judgeAssignments.find(
      (a) => a.organizationId === orgId && a.judgeId === judge.id && a.teamId === teamId
    );
    if (parsed.data.kind === 'consensus_recommendation' && !assignment?.isLeadJudge) {
      res.status(403).json({ error: 'Only the designated Lead Judge can submit the panel consensus recommendation.' });
      return;
    }
    const team = db.data.teams.find((t) => t.id === teamId && t.organizationId === orgId);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    const msg = {
      id: `pdisc_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: orgId,
      hackathonId: team.hackathonId,
      teamId,
      senderId: req.auth!.sub,
      senderName: judge.name,
      isLeadJudge: Boolean(assignment?.isLeadJudge),
      kind: parsed.data.kind,
      content: parsed.data.content.trim(),
      createdAt: new Date().toISOString(),
    };
    db.data.panelDiscussions.push(msg);

    if (parsed.data.kind === 'consensus_recommendation') {
      notifyOrgOrganizers(
        orgId,
        `Panel Recommendation — ${team.name}`,
        `Lead Judge ${judge.name} submitted a panel consensus recommendation for ${team.name}.`,
        'evaluation'
      );
    }
    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: judge.name,
      action: `panel.${parsed.data.kind}`,
      entityType: 'team',
      entityId: teamId,
      details: `Posted ${parsed.data.kind.replace(/_/g, ' ')} for ${team.name}.`,
    });
    db.scheduleSave();
    res.status(201).json({ message: msg });
  }
);

// --- 6. MANUAL PRESENTATION TIMER, STAGE & QUEUE CONTROLS ---
judgePortalRouter.get(
  '/judge/rooms',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const hackathonId = typeof req.query.hackathonId === 'string' && req.query.hackathonId ? req.query.hackathonId : undefined;
    const rooms = db.data.meetings
      .filter(
        (m) =>
          m.organizationId === orgId &&
          m.roomType === 'judging_room' &&
          (!hackathonId || m.hackathonId === hackathonId) &&
          (!m.assignedJudgeIds?.length || m.assignedJudgeIds.includes(judge.id))
      )
      .map((room) => {
        const hk = db.data.hackathons.find((h) => h.id === room.hackathonId);
        const queue = getOrderedRoomQueue(room.hackathonId, room.id);
        const activeTeam = findActiveTeamInRoom(room.hackathonId, room.id);
        const activeSub = activeTeam ? getTeamOfficialSubmission(activeTeam) : null;
        const timer = getLiveElapsedSec(room);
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
          queuePaused: Boolean(room.queuePaused),
          attendanceRule: room.attendanceRule || '',
          notes: room.notes || '',
          criteria: hk?.judgingCriteria || [],
          timer: {
            running: Boolean(room.timerRunning),
            currentStage: timer.currentStage,
            stages: PRESENTATION_STAGES,
            totalElapsedSec: timer.totalElapsedSec,
            stageElapsedSec: timer.stageElapsedSec,
            stageSuggestedSec: timer.stageSuggestedSec,
            stageWarning: timer.stageWarning,
            stageSuggestedMinutes: room.stageSuggestedMinutes || DEFAULT_STAGE_MINUTES,
            stageElapsedByStage: room.stageElapsedByStage || {},
            history: (room.timerHistory || []).slice(-10),
          },
          activeTeam: activeTeam
            ? {
                id: activeTeam.id,
                name: activeTeam.name,
                track: activeTeam.track,
                presentationStatus: activeTeam.presentationStatus,
                instructions: activeTeam.presentationInstructions || '',
                memberCount: activeTeam.memberIds.length,
              }
            : null,
          activeSubmission: activeSub
            ? {
                id: activeSub.id,
                title: activeSub.title,
                summary: activeSub.summary,
                problemStatement: activeSub.problemStatement,
                solution: activeSub.solution,
                techStack: activeSub.techStack,
                githubUrl: isSafeMeetingUrl(activeSub.githubUrl) || activeSub.githubUrl,
                demoUrl: isSafeMeetingUrl(activeSub.demoUrl) || activeSub.demoUrl,
                presentationUrl: isSafeMeetingUrl(activeSub.presentationUrl) || activeSub.presentationUrl || '',
                documentationUrl: isSafeMeetingUrl(activeSub.documentationUrl) || activeSub.documentationUrl || '',
                documentName: activeSub.documentName,
                documentText: activeSub.documentText,
                version: activeSub.version,
                status: activeSub.status,
              }
            : null,
          queue: queue.map((t, idx) => {
            const sub = getTeamOfficialSubmission(t);
            const myEval = db.data.evaluations.find(
              (e) => e.organizationId === orgId && e.judgeId === judge.id && e.teamId === t.id
            );
            return {
              teamId: t.id,
              teamName: t.name,
              track: t.track,
              status: t.presentationStatus,
              queueOrder: t.queueOrder ?? idx + 1,
              slot: t.presentationSlot || null,
              durationMinutes: t.presentationDurationMinutes || 10,
              estimatedWaitMinutes: idx * (t.presentationDurationMinutes || 10),
              submissionId: sub?.id || null,
              submissionTitle: sub?.title || null,
              evalStatus: myEval?.status || 'pending',
            };
          }),
        };
      });
    res.json({ rooms });
  }
);

judgePortalRouter.post(
  '/judge/presentations/:meetingId/timer',
  requireAuth,
  requireRoles(['judge', 'organizer', 'org_admin', 'org_owner']),
  (req: AuthRequest, res) => {
    const schema = z.object({
      action: z.enum([
        'start',
        'pause',
        'resume',
        'next_stage',
        'prev_stage',
        'set_stage',
        'extend',
        'reset_for_next_team',
        'pause_queue',
        'resume_queue',
      ]),
      stage: z.enum(['introduction', 'presentation', 'live_demo', 'qa', 'evaluation']).optional(),
      extendMinutes: z.number().int().min(1).max(30).optional(),
      note: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid timer action.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const room = db.data.meetings.find((m) => m.id === req.params.meetingId && m.organizationId === orgId);
    if (!room) {
      res.status(404).json({ error: 'Judging room not found.' });
      return;
    }
    if (req.auth!.role === 'judge') {
      const judge = getMyJudgeProfile(req);
      if (room.assignedJudgeIds?.length && (!judge || !room.assignedJudgeIds.includes(judge.id))) {
        res.status(403).json({ error: 'You are not assigned to control this judging room.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const { action, stage, extendMinutes, note } = parsed.data;
    const currentStage = room.presentationStage || 'introduction';
    const stageMap = { ...(room.stageElapsedByStage || {}) };
    const suggestedMap = { ...DEFAULT_STAGE_MINUTES, ...(room.stageSuggestedMinutes || {}) };

    // Commit running elapsed delta before transitioning
    if (room.timerRunning && room.timerStartedAt) {
      const delta = Math.max(0, Math.floor((Date.now() - new Date(room.timerStartedAt).getTime()) / 1000));
      room.timerElapsedSec = (room.timerElapsedSec || 0) + delta;
      stageMap[currentStage] = (stageMap[currentStage] || 0) + delta;
      room.stageElapsedByStage = stageMap;
      room.timerStartedAt = now;
    }

    if (action === 'start' || action === 'resume') {
      room.timerRunning = true;
      room.timerStartedAt = now;
      if (!room.presentationStage) room.presentationStage = 'introduction';
    } else if (action === 'pause') {
      room.timerRunning = false;
      room.timerStartedAt = null;
    } else if (action === 'next_stage') {
      const idx = PRESENTATION_STAGES.indexOf(currentStage);
      if (idx < PRESENTATION_STAGES.length - 1) room.presentationStage = PRESENTATION_STAGES[idx + 1];
    } else if (action === 'prev_stage') {
      const idx = PRESENTATION_STAGES.indexOf(currentStage);
      if (idx > 0) room.presentationStage = PRESENTATION_STAGES[idx - 1];
    } else if (action === 'set_stage' && stage) {
      room.presentationStage = stage;
    } else if (action === 'extend') {
      const addMin = extendMinutes || 2;
      suggestedMap[currentStage] = (suggestedMap[currentStage] || 3) + addMin;
      room.stageSuggestedMinutes = suggestedMap;
    } else if (action === 'reset_for_next_team') {
      room.timerRunning = false;
      room.timerStartedAt = null;
      room.timerElapsedSec = 0;
      room.presentationStage = 'introduction';
      room.stageElapsedByStage = { introduction: 0, presentation: 0, live_demo: 0, qa: 0, evaluation: 0 };
      room.stageSuggestedMinutes = { ...DEFAULT_STAGE_MINUTES };
    } else if (action === 'pause_queue') {
      room.queuePaused = true;
    } else if (action === 'resume_queue') {
      room.queuePaused = false;
    }

    const histEntry = {
      id: `tmr_${crypto.randomUUID().slice(0, 8)}`,
      action,
      stage: room.presentationStage || currentStage,
      actorName: req.currentUser?.name || req.auth!.email,
      note,
      timestamp: now,
    };
    room.timerHistory = [...(room.timerHistory || []), histEntry].slice(-40);

    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: req.currentUser?.name || req.auth!.email,
      action: `presentation.timer_${action}`,
      entityType: 'meeting',
      entityId: room.id,
      details: `Timer/queue ${action} in ${room.roomLabel || room.title} (stage: ${room.presentationStage}).${note ? ` ${note}` : ''}`,
    });
    db.scheduleSave();
    emitPresentationRoomEvent(room.id, 'presentation:updated', { type: 'timer_updated', roomId: room.id });

    res.json({ roomId: room.id, queuePaused: Boolean(room.queuePaused), timer: getLiveElapsedSec(room) });
  }
);

// --- 7. AI JUDGE INTELLIGENCE CENTER ---
judgePortalRouter.post(
  '/judge/ai/assist',
  requireAuth,
  requireRoles(['judge']),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      teamId: z.string().min(1),
      mode: z.enum(['briefing', 'questions', 'consistency', 'criteria_guide', 'feedback_draft', 'organize_notes']),
      judgeNotes: z.string().max(3000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid AI request.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge || !isTeamAssignedToJudge(judge, orgId, parsed.data.teamId)) {
      res.status(403).json({ error: 'You can only request AI briefings for assigned projects.' });
      return;
    }
    if (!isGeminiConfigured()) {
      res.status(503).json({
        configured: false,
        error: 'Gemini AI is not configured on the server yet. Add GEMINI_API_KEY in Settings > Secrets to run live AI Judge Intelligence.',
      });
      return;
    }
    const team = db.data.teams.find((t) => t.id === parsed.data.teamId && t.organizationId === orgId);
    const sub = team ? getTeamOfficialSubmission(team) : null;
    const hk = team ? db.data.hackathons.find((h) => h.id === team.hackathonId) : null;
    if (!team || !sub || !hk) {
      res.status(404).json({ error: 'No submitted project found for this team yet.' });
      return;
    }
    try {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        runJudgeIntelligenceAssistant({
          mode: parsed.data.mode,
          hackathonTitle: hk.title,
          criteria: hk.judgingCriteria,
          submission: sub,
          judgeNotes: parsed.data.judgeNotes,
        }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('AI_REQUEST_TIMEOUT')), 25000);
        }),
      ]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });
      recordAuditLog({
        organizationId: orgId,
        actorId: req.auth!.sub,
        actorName: judge.name,
        action: `judge_ai.${parsed.data.mode}`,
        entityType: 'submission',
        entityId: sub.id,
        details: `Ran advisory AI ${parsed.data.mode} for ${team.name}.`,
      });
      res.json({
        configured: true,
        advisoryOnly: true,
        teamName: team.name,
        projectTitle: sub.title,
        mode: parsed.data.mode,
        result,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Judge AI Error]', msg);
      if (msg === 'AI_REQUEST_TIMEOUT') {
        res.status(504).json({ error: 'The AI assistant timed out while responding. Please try again.' });
        return;
      }
      res.status(502).json({ error: 'Unable to reach AI service right now. Please try again.' });
    }
  }
);

// --- 8. JUDGING SCHEDULE ---
judgePortalRouter.get(
  '/judge/schedule',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const assignments = getScopedAssignments(req, judge);
    const items = assignments.map((a) => {
      const hk = db.data.hackathons.find((h) => h.id === a.hackathonId);
      const team = db.data.teams.find((t) => t.id === a.teamId);
      const sub = team ? getTeamOfficialSubmission(team) : null;
      const room = team?.presentationRoomId
        ? db.data.meetings.find((m) => m.id === team.presentationRoomId)
        : undefined;
      const round = db.data.rounds.find((r) => r.id === (a.roundId || sub?.roundId));
      const panelNames = db.data.judgeAssignments
        .filter((x) => x.organizationId === orgId && x.teamId === a.teamId)
        .map((x) => db.data.judges.find((j) => j.id === x.judgeId)?.name)
        .filter((n): n is string => Boolean(n));
      const myEval = db.data.evaluations.find(
        (e) => e.organizationId === orgId && e.judgeId === judge.id && e.teamId === a.teamId
      );
      return {
        id: a.id,
        teamId: a.teamId,
        teamName: team?.name || '',
        projectTitle: sub?.title || 'Submission pending',
        hackathonId: a.hackathonId,
        hackathonTitle: hk?.title || '',
        roundName: round?.name || 'Judging Round',
        roomId: room?.id || null,
        roomLabel: room?.roomLabel || room?.title || 'Unassigned room',
        sessionTime: team?.presentationSlot || room?.scheduledAt || null,
        deadline: a.deadline || null,
        status: team?.presentationStatus || 'waiting',
        evalStatus: myEval?.status || 'pending',
        panelMembers: panelNames,
      };
    });
    res.json({ schedule: items });
  }
);

// --- 9. JUDGE-SPECIFIC ANALYTICS & HISTORY ---
judgePortalRouter.get(
  '/judge/analytics',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const { hackathonId, track, roundId } = req.query as Record<string, string | undefined>;
    const assignments = getScopedAssignments(req, judge, hackathonId).filter((a) => {
      const team = db.data.teams.find((t) => t.id === a.teamId);
      if (track && team?.track !== track) return false;
      if (roundId && a.roundId !== roundId) return false;
      return true;
    });
    const teamIds = new Set(assignments.map((a) => a.teamId));
    const myEvals = db.data.evaluations.filter(
      (e) => e.organizationId === orgId && e.judgeId === judge.id && teamIds.has(e.teamId)
    );
    const completed = myEvals.filter((e) => e.status === 'submitted');
    const pending = Math.max(0, assignments.length - completed.length);
    const avgScore =
      completed.length > 0
        ? Number((completed.reduce((s, e) => s + e.weightedTotal, 0) / completed.length).toFixed(1))
        : 0;
    const individualCount = assignments.filter((a) => (a.judgingMode || 'individual') === 'individual').length;
    const panelCount = assignments.filter((a) => a.judgingMode === 'panel').length;

    const presentationAttended = assignments.filter((a) => {
      const t = db.data.teams.find((tm) => tm.id === a.teamId);
      return t && ['presenting', 'completed'].includes(t.presentationStatus);
    }).length;

    const byTrackMap: Record<string, { track: string; assigned: number; completed: number }> = {};
    for (const a of assignments) {
      const t = db.data.teams.find((tm) => tm.id === a.teamId);
      const tr = t?.track || 'General';
      if (!byTrackMap[tr]) byTrackMap[tr] = { track: tr, assigned: 0, completed: 0 };
      byTrackMap[tr].assigned += 1;
      if (completed.some((e) => e.teamId === a.teamId)) byTrackMap[tr].completed += 1;
    }

    res.json({
      summary: {
        assignedProjects: assignments.length,
        completedEvaluations: completed.length,
        pendingEvaluations: pending,
        completionRatePct: assignments.length > 0 ? Math.round((completed.length / assignments.length) * 100) : 0,
        averageScoreGiven: avgScore,
        individualCount,
        panelCount,
        presentationAttended,
        workloadCapacity: judge.maxAssignments,
        upcomingDeadlines: assignments.filter((a) => a.deadline && new Date(a.deadline) > new Date()).length,
      },
      byTrack: Object.values(byTrackMap),
      history: completed.map((e) => ({
        id: e.id,
        teamName: e.teamName,
        hackathonTitle: db.data.hackathons.find((h) => h.id === e.hackathonId)?.title || '',
        judgingMode: e.judgingMode || 'individual',
        weightedTotal: e.weightedTotal,
        locked: Boolean(e.locked),
        submittedAt: e.submittedAt,
      })),
    });
  }
);

// --- 10. INTEGRITY, CONFLICTS & AUDIT ---
judgePortalRouter.get(
  '/judge/integrity',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const assigned = getScopedAssignments(req, judge);
    const assignedTeams = assigned
      .map((a) => db.data.teams.find((t) => t.id === a.teamId))
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .map((t) => ({ id: t.id, name: t.name, track: t.track, hackathonId: t.hackathonId }));

    const reviewSignals = assigned
      .filter((a) => a.judgingMode === 'panel')
      .map((a) => {
        const vis = computePanelVisibilityStage(orgId, a.teamId, a.hackathonId);
        const team = db.data.teams.find((t) => t.id === a.teamId);
        if (vis.stage === 'independent' || vis.discrepancySpread < 12) return null;
        return {
          teamId: a.teamId,
          teamName: team?.name || '',
          spread: vis.discrepancySpread,
          note: 'Notable scoring spread across panel evaluations — flagged as a human review signal, not misconduct.',
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const auditLogs = db.data.auditLogs
      .filter((l) => l.organizationId === orgId && l.actorId === req.auth!.sub)
      .slice(0, 30);

    res.json({
      blindJudgingOnly: Boolean(judge.blindJudgingOnly),
      conflictTeamIds: judge.conflictTeamIds,
      conflictDeclarations: judge.conflictDeclarations || [],
      reassignmentRequests: judge.reassignmentRequests || [],
      assignedTeams,
      reviewSignals,
      auditLogs,
    });
  }
);

judgePortalRouter.post(
  '/judge/integrity/conflict',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ teamId: z.string().min(1), reason: z.string().min(6).max(500) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a team and describe the conflict of interest.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    const team = db.data.teams.find((t) => t.id === parsed.data.teamId && t.organizationId === orgId);
    if (!judge || !team) {
      res.status(404).json({ error: 'Judge or team not found.' });
      return;
    }
    if (!judge.conflictTeamIds.includes(team.id)) {
      judge.conflictTeamIds.push(team.id);
    }
    const entry = {
      id: `coi_${crypto.randomUUID().slice(0, 8)}`,
      teamId: team.id,
      teamName: team.name,
      reason: parsed.data.reason.trim(),
      status: 'declared' as const,
      createdAt: new Date().toISOString(),
    };
    judge.conflictDeclarations = [entry, ...(judge.conflictDeclarations || [])];
    notifyOrgOrganizers(
      orgId,
      `Conflict of Interest Declared — ${team.name}`,
      `${judge.name} declared a conflict of interest with ${team.name}: ${entry.reason}`,
      'evaluation'
    );
    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: judge.name,
      action: 'judge.conflict_declared',
      entityType: 'team',
      entityId: team.id,
      details: `Declared COI with ${team.name}: ${entry.reason}`,
    });
    db.scheduleSave();
    res.status(201).json({ declaration: entry });
  }
);

judgePortalRouter.post(
  '/judge/integrity/reassignment',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({ teamId: z.string().min(1), reason: z.string().min(6).max(500) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a clear reason for reassignment.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    const team = db.data.teams.find((t) => t.id === parsed.data.teamId && t.organizationId === orgId);
    if (!judge || !team) {
      res.status(404).json({ error: 'Judge or team not found.' });
      return;
    }
    const entry = {
      id: `reas_${crypto.randomUUID().slice(0, 8)}`,
      teamId: team.id,
      teamName: team.name,
      reason: parsed.data.reason.trim(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    judge.reassignmentRequests = [entry, ...(judge.reassignmentRequests || [])];
    notifyOrgOrganizers(
      orgId,
      `Reassignment Request — ${team.name}`,
      `${judge.name} requested reassignment for ${team.name}: ${entry.reason}`,
      'evaluation'
    );
    recordAuditLog({
      organizationId: orgId,
      actorId: req.auth!.sub,
      actorName: judge.name,
      action: 'judge.reassignment_requested',
      entityType: 'team',
      entityId: team.id,
      details: `Requested reassignment for ${team.name}: ${entry.reason}`,
    });
    db.scheduleSave();
    res.status(201).json({ request: entry });
  }
);

// --- 11. COMMUNICATION & SUPPORT ---
judgePortalRouter.get(
  '/judge/communications',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const assignedHkIds = getAssignedHackathonIds(judge, orgId);
    const announcements = db.data.orgAnnouncements
      .filter(
        (a) =>
          a.organizationId === orgId &&
          a.status === 'sent' &&
          (!a.hackathonId || assignedHkIds.includes(a.hackathonId))
      )
      .slice(0, 20);
    const tickets = db.data.judgeSupportRequests
      .filter((t) => t.organizationId === orgId && t.judgeId === judge.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const notifications = db.data.notifications.filter((n) => n.userId === req.auth!.sub).slice(0, 15);
    res.json({ announcements, tickets, notifications });
  }
);

judgePortalRouter.post(
  '/judge/communications/support',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({
      hackathonId: z.string().optional(),
      category: z.enum(['technical', 'room_audio', 'queue_issue', 'assignment', 'policy', 'other']),
      subject: z.string().min(4).max(160),
      message: z.string().min(8).max(2000),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Complete all support request fields.' });
      return;
    }
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const reqItem = {
      id: `jsup_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: orgId,
      hackathonId: parsed.data.hackathonId,
      judgeId: judge.id,
      judgeName: judge.name,
      category: parsed.data.category,
      subject: parsed.data.subject.trim(),
      message: parsed.data.message.trim(),
      status: 'open' as const,
      createdAt: new Date().toISOString(),
    };
    db.data.judgeSupportRequests.unshift(reqItem);
    notifyOrgOrganizers(
      orgId,
      `Judge Support: ${reqItem.subject}`,
      `${judge.name} (${reqItem.category.replace(/_/g, ' ')}): ${reqItem.message}`,
      'system'
    );
    db.scheduleSave();
    res.status(201).json({ ticket: reqItem });
  }
);

// --- 12. JUDGE PROFILE & SETTINGS ---
judgePortalRouter.get(
  '/judge/profile',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const orgId = req.auth!.orgId;
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const user = req.currentUser!;
    const sessions = db.data.securitySessions
      .filter((s) => s.userId === user.id && s.status === 'active')
      .slice(0, 10)
      .map((s) => ({
        id: s.id,
        role: s.role,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
      }));
    res.json({
      profile: {
        id: judge.id,
        name: judge.name,
        email: judge.email,
        title: judge.title,
        organizationName: judge.organizationName || '',
        bio: judge.bio || '',
        expertise: judge.expertise,
        domains: judge.domains || [],
        availability: judge.availability,
        availabilitySlots: judge.availabilitySlots || [],
        maxAssignments: judge.maxAssignments,
        linkedinUrl: judge.linkedinUrl || '',
        githubUrl: judge.githubUrl || '',
      },
      notificationPrefs: user.notificationPrefs || {},
      mfaEnabled: Boolean(user.mfaEnabled),
      activeSessions: sessions,
    });
  }
);

judgePortalRouter.patch(
  '/judge/profile',
  requireAuth,
  requireRoles(['judge']),
  (req: AuthRequest, res) => {
    const parsed = z.object({
      title: z.string().min(2).max(160).optional(),
      bio: z.string().max(1000).optional(),
      organizationName: z.string().max(160).optional(),
      expertise: z.array(z.string().max(60)).max(15).optional(),
      domains: z.array(z.string().max(60)).max(15).optional(),
      availability: z.enum(['available', 'in_session', 'offline']).optional(),
      availabilitySlots: z.array(z.string().max(120)).max(10).optional(),
      linkedinUrl: z.string().max(240).optional(),
      githubUrl: z.string().max(240).optional(),
      notificationPrefs: z.record(z.string(), z.boolean()).optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
      return;
    }
    const judge = getMyJudgeProfile(req);
    if (!judge) {
      res.status(404).json({ error: 'Judge profile not found.' });
      return;
    }
    const d = parsed.data;
    if (d.title !== undefined) judge.title = d.title;
    if (d.bio !== undefined) judge.bio = d.bio;
    if (d.organizationName !== undefined) judge.organizationName = d.organizationName;
    if (d.expertise !== undefined) judge.expertise = d.expertise;
    if (d.domains !== undefined) judge.domains = d.domains;
    if (d.availability !== undefined) judge.availability = d.availability;
    if (d.availabilitySlots !== undefined) judge.availabilitySlots = d.availabilitySlots;
    if (d.linkedinUrl !== undefined) judge.linkedinUrl = d.linkedinUrl;
    if (d.githubUrl !== undefined) judge.githubUrl = d.githubUrl;

    if (d.notificationPrefs && req.currentUser) {
      req.currentUser.notificationPrefs = {
        ...(req.currentUser.notificationPrefs || {}),
        ...d.notificationPrefs,
      };
    }

    recordAuditLog({
      organizationId: req.auth!.orgId,
      actorId: req.auth!.sub,
      actorName: judge.name,
      action: 'judge.profile_updated',
      entityType: 'judge',
      entityId: judge.id,
      details: 'Updated judge profile/availability preferences (assignments and permissions unchanged).',
    });
    db.scheduleSave();
    res.json({ profile: judge });
  }
);
