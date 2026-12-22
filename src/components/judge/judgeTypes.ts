export type JudgeSection =
  | 'dashboard'
  | 'hackathons'
  | 'projects'
  | 'rooms'
  | 'queue'
  | 'evaluations'
  | 'panel'
  | 'schedule'
  | 'ai'
  | 'analytics'
  | 'integrity'
  | 'communications'
  | 'profile';

export interface JudgeHackathonSummary {
  id: string;
  title: string;
  tagline: string;
  status: string;
  mode: string;
  startDate: string;
  endDate: string;
  rules: string;
  assignedTracks: string[];
  judgingModes: string[];
  isLeadJudge: boolean;
  assignedProjectCount: number;
  completedEvaluationCount: number;
  progressPct: number;
  rounds: { id: string; name: string; status: string; order: number; startTime: string; endTime: string }[];
  criteria: { id: string; name: string; weight: number; maxScore: number; description: string }[];
  rooms: { id: string; label: string; status: string; scheduledAt: string; configured: boolean; queueCount: number }[];
  announcements: { id: string; title: string; body: string; createdAt: string }[];
  teams: { id: string; name: string; track: string; presentationStatus: string }[];
}

export interface JudgeProjectRow {
  assignmentId: string;
  hackathonId: string;
  hackathonTitle: string;
  teamId: string;
  teamName: string;
  track: string;
  roundId: string;
  roundName: string;
  submissionId: string | null;
  projectTitle: string;
  summary: string;
  submittedAt: string | null;
  deadline: string | null;
  evaluationStatus: 'pending' | 'draft' | 'submitted';
  evaluationLocked: boolean;
  reopenRequested: boolean;
  myWeightedScore: number | null;
  presentationStatus: string;
  presentationRoomId: string | null;
  judgingMode: 'individual' | 'panel';
  isLeadJudge: boolean;
  visibilityStage: 'independent' | 'panel_review' | 'consolidated';
  panelMembers: { id: string; name: string; isLeadJudge: boolean }[];
  hasConflict: boolean;
}

export function safeExternalHref(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}
