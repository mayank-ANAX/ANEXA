import React from 'react';
import { Crown, GraduationCap, User } from 'lucide-react';

export type ParticipantSection =
  | 'overview'
  | 'discover'
  | 'hackathons'
  | 'workspace'
  | 'mentorship'
  | 'ai'
  | 'coding'
  | 'portfolio'
  | 'achievements'
  | 'notifications'
  | 'profile';

export type WorkspaceModuleId =
  | 'overview'
  | 'announcements'
  | 'rounds'
  | 'team'
  | 'project'
  | 'submissions'
  | 'mentorship'
  | 'rooms'
  | 'resources'
  | 'leaderboard'
  | 'certificates'
  | 'support';

export interface EventCapabilities {
  isParticipant: boolean;
  isTeamLeader: boolean;
  isMentor: boolean;
}

export interface GlobalCapabilities {
  hasParticipant: boolean;
  hasTeamLeader: boolean;
  hasMentor: boolean;
  participantHackathonIds: string[];
  ledHackathonIds: string[];
  mentorHackathonIds: string[];
}

export interface MyHackathonSummary {
  hackathonId: string;
  organizationId: string;
  organizationName: string;
  title: string;
  tagline: string;
  bannerUrl: string;
  mode: 'online' | 'hybrid' | 'in_person';
  eventStatus: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  registrationStatus: string;
  trackPreference: string;
  displayStatus: string;
  eventRole: 'team_leader' | 'mentor' | 'participant';
  capabilities?: EventCapabilities;
  team: {
    id: string;
    name: string;
    track: string;
    status: string;
    memberCount: number;
    isLeader: boolean;
  } | null;
  currentRound: { id: string; name: string; endTime: string; status: string } | null;
  nextDeadline: string;
  submissionsCount: number;
  unreadAnnouncements: number;
  presentation?: ParticipantPresentationSnapshot | null;
}

export interface ParticipantPresentationSnapshot {
  teamId: string;
  teamName: string;
  track: string;
  hackathonId: string;
  hackathonTitle: string;
  presentationStatus: 'waiting' | 'in_queue' | 'invited' | 'presenting' | 'completed' | 'postponed' | 'cancelled' | 'no_show';
  queueOrder: number | null;
  queuePosition: number | null;
  teamsAhead: number;
  estimatedWaitMinutes: number;
  durationMinutes: number;
  scheduledSlot: string | null;
  instructions: string;
  attendanceRule: string;
  room: {
    id: string;
    label: string;
    title: string;
    provider: 'jitsi' | 'google_meet';
    status: string;
    configured: boolean;
    chatEnabled: boolean;
    meetingUrl: string | null;
    activeTeamStatus: string | null;
    roomOccupiedByOther: boolean;
    totalInRoomQueue: number;
  } | null;
  assignedJudges: { id: string; name: string; title: string }[];
  authorizedMembers: { id: string; name: string; avatarInitials: string; isLeader: boolean }[];
  officialSubmission: {
    id: string;
    title: string;
    summary: string;
    status: string;
    version: number;
    submittedAt: string;
    githubUrl: string;
    demoUrl: string;
    documentationUrl: string;
    presentationUrl: string;
    documentName: string;
    readOnly: boolean;
    readOnlyReason: string;
  } | null;
  readOnlyLock: { locked: boolean; reason: string };
  canEnterWaitingRoom: boolean;
  canJoinLiveMeeting: boolean;
  isTurnApproaching: boolean;
  invitedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string | null;
}

export function eventRoleSummaryLabel(role: 'team_leader' | 'mentor' | 'participant', caps?: EventCapabilities): string {
  if (caps) {
    const parts: string[] = [];
    if (caps.isTeamLeader) parts.push('Team Leader');
    else if (caps.isParticipant) parts.push('Participant');
    if (caps.isMentor) parts.push('Mentor');
    if (parts.length > 0) return parts.join(' · ');
  }
  if (role === 'team_leader') return 'Team Leader';
  if (role === 'mentor') return 'Mentor';
  return 'Participant';
}

export function EventRoleTag({
  role,
  capabilities,
}: {
  role: 'team_leader' | 'mentor' | 'participant';
  capabilities?: EventCapabilities;
}) {
  const showLeader = capabilities ? capabilities.isTeamLeader : role === 'team_leader';
  const showMentor = capabilities ? capabilities.isMentor : role === 'mentor';
  const showParticipant = capabilities ? capabilities.isParticipant && !capabilities.isTeamLeader : role === 'participant';

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {showLeader && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24] border border-[#F59E0B]/30 whitespace-nowrap">
          <Crown className="w-3 h-3" />
          Team Leader
        </span>
      )}
      {showMentor && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#2DD4BF] border border-[#14B8A6]/30 whitespace-nowrap">
          <GraduationCap className="w-3 h-3" />
          Mentor
        </span>
      )}
      {showParticipant && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium glass-subtle text-[#475569] dark:text-[#94A3B8] whitespace-nowrap">
          <User className="w-3 h-3" />
          Participant
        </span>
      )}
    </span>
  );
}

export function PriorityDot({ level }: { level: 'urgent' | 'high' | 'medium' }) {
  const cls =
    level === 'urgent'
      ? 'bg-[#EF4444] text-[#DC2626] dark:text-[#FCA5A5]'
      : level === 'high'
      ? 'bg-[#F59E0B] text-[#B45309] dark:text-[#FBBF24]'
      : 'bg-[#3B82F6] text-[#2563EB] dark:text-[#93C5FD]';
  const [dotBg, textColor] = cls.split(' ').reduce<[string, string]>(
    (acc, token) => {
      if (token.startsWith('bg-')) acc[0] = token;
      else acc[1] = `${acc[1]} ${token}`.trim();
      return acc;
    },
    ['', '']
  );
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${textColor}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dotBg}`} />
      {level}
    </span>
  );
}

export function safeHref(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
  return null;
}

export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value || 0)));
  return (
    <div className={`h-2 rounded-full bg-[#0F172A]/10 dark:bg-white/10 overflow-hidden ${className}`}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#14B8A6] transition-all duration-300"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
