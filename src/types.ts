export type Role =
  | 'super_admin'
  | 'org_owner'
  | 'org_admin'
  | 'organizer'
  | 'participant'
  | 'team_leader'
  | 'judge'
  | 'mentor'
  | 'sponsor';

export interface UserPreferences {
  theme?: 'light' | 'dark' | 'system';
  accentColor?: 'cobalt' | 'teal' | 'indigo' | 'amber';
  fontSize?: 'small' | 'default' | 'large';
  language?: 'en' | 'hi' | 'mr';
  reducedMotion?: boolean;
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  avatarInitials: string;
  headline: string;
  skills: string[];
  preferredTech: string[];
  interests: string[];
  desiredRoles: string[];
  experience: string;
  availability: string;
  openToTeamMatch: boolean;
  consentProfileShare: boolean;
  isDemo: boolean;
  verified?: boolean;
  mfaEnabled?: boolean;
  lastLoginAt?: string;
  passwordChangedAt?: string;
  notificationPrefs?: Record<string, boolean | undefined>;
  preferences?: UserPreferences;
  phone?: string;
  institution?: string;
  education?: string;
  graduationYear?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  photoUrl?: string;
  lastAccessedHackathonId?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  type: 'university' | 'college' | 'company' | 'independent';
  domain: string;
  primaryColor: string;
  description: string;
  website: string;
  plan: 'starter' | 'campus' | 'enterprise';
}

export interface MembershipWithOrg {
  id: string;
  userId: string;
  organizationId: string;
  role: Role;
  status: 'active' | 'invited';
  organization: Organization;
}

export interface DemoAccount {
  id: string;
  name: string;
  email: string;
  headline: string;
  avatarInitials: string;
  role: Role;
  organizationId: string;
  organizationName: string;
  hasMentor?: boolean;
  hasTeamLeader?: boolean;
}

export interface Hackathon {
  id: string;
  organizationId: string;
  organizationName?: string;
  organizationType?: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  mode: 'online' | 'hybrid' | 'in_person';
  status: 'draft' | 'published' | 'live' | 'judging' | 'completed';
  bannerUrl: string;
  themeColor: string;
  tracks: string[];
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  eligibility: string;
  rules: string;
  prizePool: string;
  maxParticipants: number;
  minTeamSize: number;
  maxTeamSize: number;
  meetingProvider: 'jitsi' | 'google_meet';
  defaultMeetingUrl: string;
  problemStatements: { id: string; title: string; track: string; description: string }[];
  judgingCriteria: { id: string; name: string; weight: number; maxScore: number; description: string }[];
  registrationCount?: number;
  teamCount?: number;
  submissionCount?: number;
  isDemoData?: boolean;
  registrationStatus?: 'registration_open' | 'coming_soon' | 'registration_closed' | 'ongoing' | 'completed';
  domain?: string;
  category?: string;
  location?: string;
  eventTheme?: string;
  featured?: boolean;
  logoUrl?: string;
  organizationWebsite?: string;
  organizationContactEmail?: string;
  organizationSocialLinks?: {
    linkedin?: string;
    twitter?: string;
    github?: string;
  };
}

export interface Round {
  id: string;
  hackathonId: string;
  name: string;
  order: number;
  type: 'ideation' | 'coding' | 'prototype' | 'pitch' | 'final';
  description: string;
  startTime: string;
  endTime: string;
  status: 'upcoming' | 'active' | 'completed';
}

export interface Team {
  id: string;
  organizationId: string;
  hackathonId: string;
  name: string;
  leaderId: string;
  memberIds: string[];
  members?: SafeUser[];
  track: string;
  problemStatementId?: string;
  status: 'forming' | 'active' | 'qualified' | 'finalist' | 'eliminated';
  presentationStatus: 'waiting' | 'in_queue' | 'invited' | 'presenting' | 'completed' | 'postponed' | 'cancelled' | 'no_show';
  queueOrder?: number;
  presentationRoomId?: string;
  presentationSlot?: string;
  presentationDurationMinutes?: number;
  presentationInstructions?: string;
  presentationJudgeIds?: string[];
  submissionReadOnlyDuringJudging?: boolean;
  announcement: string;
  sharedResources: { id: string; title: string; url: string; addedBy: string }[];
  createdAt: string;
}

export interface Meeting {
  id: string;
  hackathonId: string;
  roundId?: string;
  teamId?: string;
  title: string;
  provider: 'jitsi' | 'google_meet';
  url: string;
  hostName: string;
  scheduledAt: string;
  durationMinutes: number;
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
  notes?: string;
  roomType?: string;
  roomLabel?: string;
  presentationStage?: 'introduction' | 'presentation' | 'live_demo' | 'qa' | 'evaluation';
  timerRunning?: boolean;
  timerStartedAt?: string | null;
  timerElapsedSec?: number;
  stageElapsedByStage?: Record<string, number>;
  stageSuggestedMinutes?: Record<string, number>;
  queuePaused?: boolean;
}

export interface AIAnalysis {
  id: string;
  submissionId: string;
  summary: string;
  problemAnalysis: string;
  solutionOverview: string;
  detectedTechStack: string[];
  strengths: string[];
  feasibilityNotes: string;
  impactNotes: string;
  documentationCompleteness: string;
  editedByJudge: boolean;
  generatedAt: string;
}

export interface Submission {
  id: string;
  hackathonId: string;
  roundId: string;
  teamId: string;
  teamName: string;
  title: string;
  summary: string;
  problemStatement: string;
  solution: string;
  techStack: string[];
  githubUrl: string;
  demoUrl: string;
  documentName: string;
  documentText: string;
  version: number;
  status: 'draft' | 'submitted' | 'under_review' | 'evaluated';
  submittedAt: string;
  integrityFlags: {
    similarityScore: number;
    matchedSubmissionId?: string;
    matchedTeamName?: string;
    status: 'clear' | 'needs_review' | 'reviewed';
    reviewerNote?: string;
    checkedAt: string;
  };
  versions?: { id: string; version: number; title: string; githubUrl: string; note: string; createdBy: string; createdAt: string }[];
  aiAnalysis?: AIAnalysis | null;
}

export interface Registration {
  id: string;
  hackathonId: string;
  userId: string;
  userName: string;
  userEmail: string;
  institution: string;
  trackPreference: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  teamId?: string;
  registeredAt: string;
}

export interface JudgeProfile {
  id: string;
  userId: string;
  name: string;
  email: string;
  title: string;
  expertise: string[];
  availability: 'available' | 'in_session' | 'offline';
  maxAssignments: number;
  conflictTeamIds: string[];
  assignedCount?: number;
  completedEvaluations?: number;
  assignedTeamIds?: string[];
  bio?: string;
  organizationName?: string;
  domains?: string[];
  availabilitySlots?: string[];
  linkedinUrl?: string;
  githubUrl?: string;
}

export interface JudgeAssignment {
  id: string;
  hackathonId: string;
  judgeId: string;
  teamId: string;
  submissionId?: string;
  roundId?: string;
  judgingMode?: 'individual' | 'panel';
  isLeadJudge?: boolean;
  deadline?: string;
  assignedBy: 'auto' | 'manual_override';
  overrideReason?: string;
  assignedAt: string;
}

export interface Evaluation {
  id: string;
  hackathonId: string;
  judgeId: string;
  judgeName: string;
  teamId: string;
  teamName: string;
  submissionId: string;
  scores: Record<string, number>;
  weightedTotal: number;
  feedback: string;
  privateNotes?: string;
  strengths?: string;
  weaknesses?: string;
  improvements?: string;
  presentationNotes?: string;
  qaNotes?: string;
  judgingMode?: 'individual' | 'panel';
  visibilityStage?: 'independent' | 'panel_review' | 'consolidated';
  sharedNotesWithPanel?: boolean;
  locked?: boolean;
  reopenRequested?: boolean;
  reopenReason?: string;
  status: 'draft' | 'submitted';
  submittedAt: string;
  updatedAt?: string;
}

export interface MentorProfile {
  id: string;
  name: string;
  email: string;
  title: string;
  organizationName: string;
  expertise: string[];
  availabilitySlots: string[];
  bio: string;
}

export interface MentorSession {
  id: string;
  hackathonId: string;
  mentorId: string;
  mentorName: string;
  teamId: string;
  teamName: string;
  requestedBy: string;
  topic: string;
  question: string;
  preferredSlot: string;
  status: 'pending' | 'accepted' | 'completed' | 'declined';
  meetingUrl?: string;
  feedback?: string;
  createdAt: string;
}

export interface CodingChallenge {
  id: string;
  hackathonId: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  languageOptions: string[];
  timeLimitMinutes: number;
  prompt: string;
  starterCode: string;
  testCases: { id: string; input: string; expectedOutput: string; isHidden: boolean }[];
  attempts?: { id: string; language: string; code: string; status: string; executionNote: string; submittedAt: string }[];
}

export interface Certificate {
  id: string;
  certificateCode: string;
  organizationName: string;
  hackathonTitle: string;
  recipientName: string;
  teamName: string;
  awardTitle: string;
  issuedAt: string;
  publicVisible?: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  read: boolean;
  createdAt: string;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  configured: boolean;
  mode: string;
}

export interface TechnicalIssue {
  id: string;
  hackathonId: string;
  reportedBy: string;
  title: string;
  severity: 'low' | 'medium' | 'high';
  status: 'open' | 'investigating' | 'resolved';
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: Role;
  content: string;
  createdAt: string;
}
