import crypto from 'crypto';
import { db } from './db.ts';
import {
  emitHackathonPresentationEvent,
  emitOrgEvent,
  emitPresentationRoomEvent,
  emitUserEvent,
} from './realtime.ts';
import type { Meeting, Submission, Team } from './types.ts';

export const ACTIVE_PRESENTATION_STATES = new Set<Team['presentationStatus']>(['invited', 'presenting']);
export const QUEUED_PRESENTATION_STATES = new Set<Team['presentationStatus']>(['waiting', 'in_queue']);

export function isSafeMeetingUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export function getJudgingRoomsForHackathon(hackathonId: string): Meeting[] {
  return db.data.meetings.filter(
    (m) => m.hackathonId === hackathonId && m.roomType === 'judging_room'
  );
}

export function getTeamPresentationRoom(team: Team): Meeting | null {
  if (team.presentationRoomId) {
    const found = db.data.meetings.find(
      (m) => m.id === team.presentationRoomId && m.hackathonId === team.hackathonId
    );
    if (found) return found;
  }
  const direct = db.data.meetings.find(
    (m) => m.hackathonId === team.hackathonId && m.teamId === team.id && m.roomType === 'judging_room'
  );
  return direct || null;
}

export function getOrderedRoomQueue(hackathonId: string, roomId: string): Team[] {
  return db.data.teams
    .filter((t) => t.hackathonId === hackathonId && t.presentationRoomId === roomId)
    .sort((a, b) => (a.queueOrder ?? 999) - (b.queueOrder ?? 999) || a.createdAt.localeCompare(b.createdAt));
}

export function findActiveTeamInRoom(hackathonId: string, roomId: string, excludeTeamId?: string): Team | null {
  return (
    db.data.teams.find(
      (t) =>
        t.hackathonId === hackathonId &&
        t.presentationRoomId === roomId &&
        t.id !== excludeTeamId &&
        ACTIVE_PRESENTATION_STATES.has(t.presentationStatus)
    ) || null
  );
}

export function isSubmissionLockedForTeam(team: Team): { locked: boolean; reason: string } {
  if (team.submissionReadOnlyDuringJudging === false) {
    return { locked: false, reason: 'Unlocked by Event Organizer for revision.' };
  }
  if (team.submissionReadOnlyDuringJudging === true) {
    return { locked: true, reason: 'Submission is locked read-only by the Event Organizer for judging.' };
  }
  if (team.presentationStatus === 'invited' || team.presentationStatus === 'presenting') {
    return {
      locked: true,
      reason: 'Official submissions are read-only during active judging and live presentations.',
    };
  }
  return { locked: false, reason: '' };
}

export function getTeamOfficialSubmission(team: Team): Submission | null {
  const subs = db.data.submissions
    .filter((s) => s.hackathonId === team.hackathonId && s.teamId === team.id)
    .sort((a, b) => b.version - a.version || b.submittedAt.localeCompare(a.submittedAt));
  return subs[0] || null;
}

export function getPresentationChatRoomId(meetingId: string, teamId: string): string {
  return `pres:${meetingId}:${teamId}`;
}

export function buildParticipantPresentationSnapshot(team: Team) {
  const hackathon = db.data.hackathons.find((h) => h.id === team.hackathonId);
  const room = getTeamPresentationRoom(team);
  const roomQueue = room ? getOrderedRoomQueue(team.hackathonId, room.id) : [];
  const activeQueue = roomQueue.filter(
    (t) => !['completed', 'cancelled', 'no_show', 'postponed'].includes(t.presentationStatus)
  );
  const myIndex = activeQueue.findIndex((t) => t.id === team.id);
  const activeTeam = room ? findActiveTeamInRoom(team.hackathonId, room.id) : null;

  let queuePosition: number | null = null;
  let teamsAhead = 0;
  let estimatedWaitMinutes = 0;
  const durationMin = team.presentationDurationMinutes || 10;

  if (ACTIVE_PRESENTATION_STATES.has(team.presentationStatus)) {
    queuePosition = 0;
    teamsAhead = 0;
    estimatedWaitMinutes = 0;
  } else if (QUEUED_PRESENTATION_STATES.has(team.presentationStatus) && myIndex >= 0) {
    queuePosition = myIndex + 1;
    teamsAhead = myIndex;
    estimatedWaitMinutes = activeQueue
      .slice(0, myIndex)
      .reduce((sum, t) => sum + (t.presentationDurationMinutes || 10), 0);
  }

  const officialSubmission = getTeamOfficialSubmission(team);
  const lock = isSubmissionLockedForTeam(team);
  const members = team.memberIds
    .map((uid) => db.data.users.find((u) => u.id === uid))
    .filter((u): u is NonNullable<typeof u> => Boolean(u))
    .map((u) => ({
      id: u.id,
      name: u.name,
      avatarInitials: u.avatarInitials,
      isLeader: u.id === team.leaderId,
    }));

  const judgeIds = new Set<string>([
    ...(team.presentationJudgeIds || []),
    ...(room?.assignedJudgeIds || []),
  ]);
  const assignedJudges = Array.from(judgeIds)
    .map((jid) => db.data.judges.find((j) => j.id === jid))
    .filter((j): j is NonNullable<typeof j> => Boolean(j))
    .map((j) => ({ id: j.id, name: j.name, title: j.title }));

  const validUrl = isSafeMeetingUrl(room?.url);
  const canJoinLiveMeeting =
    Boolean(validUrl) &&
    ACTIVE_PRESENTATION_STATES.has(team.presentationStatus) &&
    room?.status !== 'cancelled';

  const canEnterWaitingRoom =
    Boolean(room) &&
    !['completed', 'cancelled', 'no_show'].includes(team.presentationStatus) &&
    room?.status !== 'cancelled';

  return {
    teamId: team.id,
    teamName: team.name,
    track: team.track,
    hackathonId: team.hackathonId,
    hackathonTitle: hackathon?.title || 'Hackathon',
    presentationStatus: team.presentationStatus,
    queueOrder: team.queueOrder ?? null,
    queuePosition,
    teamsAhead,
    estimatedWaitMinutes,
    durationMinutes: durationMin,
    scheduledSlot: team.presentationSlot || room?.scheduledAt || null,
    instructions:
      team.presentationInstructions ||
      room?.notes ||
      'Enter the waiting room 5 minutes early and verify camera, microphone, and audio before your turn.',
    attendanceRule:
      room?.attendanceRule ||
      'At least one authorized team member must be present when invited; unexcused absence may be marked no-show by the organizer.',
    room: room
      ? {
          id: room.id,
          label: room.roomLabel || room.title,
          title: room.title,
          provider: room.provider,
          status: room.status,
          configured: Boolean(validUrl),
          chatEnabled: room.chatEnabled !== false,
          // Reveal the actual live URL ONLY when the team is invited or presenting
          meetingUrl: canJoinLiveMeeting ? validUrl : null,
          activeTeamStatus: activeTeam ? activeTeam.presentationStatus : null,
          roomOccupiedByOther: Boolean(activeTeam && activeTeam.id !== team.id),
          totalInRoomQueue: activeQueue.length,
        }
      : null,
    assignedJudges,
    authorizedMembers: members,
    officialSubmission: officialSubmission
      ? {
          id: officialSubmission.id,
          title: officialSubmission.title,
          summary: officialSubmission.summary,
          status: officialSubmission.status,
          version: officialSubmission.version,
          submittedAt: officialSubmission.submittedAt,
          githubUrl: officialSubmission.githubUrl,
          demoUrl: officialSubmission.demoUrl,
          documentationUrl: officialSubmission.documentationUrl || '',
          presentationUrl: officialSubmission.presentationUrl || '',
          documentName: officialSubmission.documentName,
          readOnly: lock.locked,
          readOnlyReason: lock.reason,
        }
      : null,
    readOnlyLock: lock,
    canEnterWaitingRoom,
    canJoinLiveMeeting,
    isTurnApproaching: queuePosition === 1 && !ACTIVE_PRESENTATION_STATES.has(team.presentationStatus),
    invitedAt: team.presentationInvitedAt || null,
    startedAt: team.presentationStartedAt || null,
    completedAt: team.presentationCompletedAt || null,
    updatedAt: team.presentationUpdatedAt || null,
  };
}

export function notifyTeamPresentationEvent(params: {
  team: Team;
  title: string;
  body: string;
  eventType: string;
}): void {
  const { team, title, body, eventType } = params;
  const now = new Date().toISOString();
  for (const uid of team.memberIds) {
    const item = {
      id: `ntf_${crypto.randomUUID().slice(0, 8)}`,
      organizationId: team.organizationId,
      userId: uid,
      title,
      body,
      category: 'presentation' as const,
      read: false,
      createdAt: now,
    };
    db.data.notifications.unshift(item);
    emitUserEvent(uid, 'notification:new', item);
  }
  const payload = {
    type: eventType,
    teamId: team.id,
    teamName: team.name,
    hackathonId: team.hackathonId,
    roomId: team.presentationRoomId || null,
    presentationStatus: team.presentationStatus,
    queueOrder: team.queueOrder ?? null,
    timestamp: now,
  };
  emitOrgEvent(team.organizationId, 'presentation:updated', payload);
  emitHackathonPresentationEvent(team.hackathonId, 'presentation:updated', payload);
  if (team.presentationRoomId) {
    emitPresentationRoomEvent(team.presentationRoomId, 'presentation:updated', payload);
  }
}

export function notifyNextTeamInQueue(hackathonId: string, roomId: string, justActivatedTeamId: string): void {
  const next = getOrderedRoomQueue(hackathonId, roomId).find(
    (t) => t.id !== justActivatedTeamId && QUEUED_PRESENTATION_STATES.has(t.presentationStatus)
  );
  if (!next) return;
  const room = db.data.meetings.find((m) => m.id === roomId);
  notifyTeamPresentationEvent({
    team: next,
    title: `Turn Approaching — ${room?.roomLabel || room?.title || 'Judging Room'}`,
    body: `Your team (${next.name}) is next in queue. Please enter the waiting room and verify your camera, microphone, and screen share.`,
    eventType: 'turn_approaching',
  });
}

export function statusNotificationCopy(
  status: Team['presentationStatus'],
  teamName: string,
  roomLabel: string
): { title: string; body: string } {
  switch (status) {
    case 'invited':
      return {
        title: `You're Invited to Present — ${roomLabel}`,
        body: `The judge has invited ${teamName} into ${roomLabel}. You may now enter the Live Presentation Room.`,
      };
    case 'presenting':
      return {
        title: `Presentation Started — ${roomLabel}`,
        body: `${teamName}'s live presentation session is now active in ${roomLabel}. Official submission materials are open for the judge.`,
      };
    case 'completed':
      return {
        title: `Presentation Completed — ${teamName}`,
        body: `Thank you for presenting in ${roomLabel}. Evaluations remain private until results are released by the organizer.`,
      };
    case 'postponed':
      return {
        title: `Presentation Postponed — ${teamName}`,
        body: `Your presentation in ${roomLabel} has been postponed. Watch for an updated schedule notification.`,
      };
    case 'cancelled':
      return {
        title: `Presentation Cancelled — ${teamName}`,
        body: `Your scheduled presentation slot in ${roomLabel} was cancelled by the event organizer.`,
      };
    case 'no_show':
      return {
        title: `Missed Presentation Slot — ${teamName}`,
        body: `${teamName} was marked no-show in ${roomLabel}. Contact the Event Organizer if you need rescheduling.`,
      };
    case 'in_queue':
      return {
        title: `Queue Updated — ${roomLabel}`,
        body: `${teamName} is in the waiting queue for ${roomLabel}. You will be notified when your turn approaches.`,
      };
    default:
      return {
        title: `Presentation Scheduled — ${roomLabel}`,
        body: `${teamName} is scheduled for ${roomLabel}. Check your waiting room for instructions and queue updates.`,
      };
  }
}
