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

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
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
  suspended?: boolean;
  suspensionReason?: string;
  mfaEnabled?: boolean;
  lastLoginAt?: string;
  platformPermissions?: string[];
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
  notificationPrefs?: {
    tasks?: boolean;
    approvals?: boolean;
    sponsorship?: boolean;
    finance?: boolean;
    announcements?: boolean;
    deadlines?: boolean;
    team?: boolean;
    submissions?: boolean;
    rounds?: boolean;
    mentor?: boolean;
    certificates?: boolean;
    support?: boolean;
    email?: boolean;
    inApp?: boolean;
  };
  preferences?: UserPreferences;
  passwordChangedAt?: string;
  recoveryRequestedAt?: string;
  createdAt: string;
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
  suspended?: boolean;
  suspensionReason?: string;
  mfaEnabled?: boolean;
  lastLoginAt?: string;
  platformPermissions?: string[];
  phone?: string;
  institution?: string;
  education?: string;
  graduationYear?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  preferences?: UserPreferences;
  passwordChangedAt?: string;
  photoUrl?: string;
  lastAccessedHackathonId?: string;
  notificationPrefs?: {
    tasks?: boolean;
    approvals?: boolean;
    sponsorship?: boolean;
    finance?: boolean;
    announcements?: boolean;
    deadlines?: boolean;
    team?: boolean;
    submissions?: boolean;
    rounds?: boolean;
    mentor?: boolean;
    certificates?: boolean;
    support?: boolean;
    email?: boolean;
    inApp?: boolean;
  };
  createdAt: string;
}

export interface OrgDocument {
  id: string;
  name: string;
  type: string;
  status: 'pending' | 'verified' | 'rejected';
  uploadedAt: string;
}

export interface OrgAdminNote {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface OrgVerificationEntry {
  id: string;
  status: string;
  reviewer: string;
  note: string;
  createdAt: string;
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
  logoUrl?: string;
  bannerUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  socialLinks?: {
    linkedin?: string;
    twitter?: string;
    github?: string;
    instagram?: string;
    youtube?: string;
  };
  address?: {
    line1?: string;
    city?: string;
    state?: string;
    pincode?: string;
    country?: string;
  };
  visibility?: 'public' | 'unlisted' | 'private';
  publicProfileEnabled?: boolean;
  settings?: {
    requireOrganizerReview?: boolean;
    requireFinancialApproval?: boolean;
    notifyOnApprovals?: boolean;
    notifyOnSponsorship?: boolean;
    digestEnabled?: boolean;
    mfaRecommended?: boolean;
    allowSelfSignup?: boolean;
    dataRetentionDays?: number;
  };
  verificationStatus?: 'pending' | 'verified' | 'rejected';
  suspended?: boolean;
  suspensionReason?: string;
  healthScore?: number;
  riskLevel?: 'low' | 'medium' | 'high';
  ownerUserId?: string;
  documents?: OrgDocument[];
  adminNotes?: OrgAdminNote[];
  verificationHistory?: OrgVerificationEntry[];
  createdAt: string;
}

export interface Membership {
  id: string;
  userId: string;
  organizationId: string;
  role: Role;
  status: 'active' | 'invited' | 'suspended';
  customRoleId?: string;
  customRoleIds?: string[];
  scopedHackathonIds?: string[];
  permissions?: string[];
  responsibilities?: string;
  suspendedReason?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface ProblemStatement {
  id: string;
  title: string;
  track: string;
  description: string;
}

export interface JudgingCriterion {
  id: string;
  name: string;
  weight: number;
  maxScore: number;
  description: string;
}

export interface Hackathon {
  id: string;
  organizationId: string;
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
  problemStatements: ProblemStatement[];
  judgingCriteria: JudgingCriterion[];
  createdBy: string;
  isDemoData: boolean;
  featured?: boolean;
  reportedCount?: number;
  qualityNote?: string;
  logoUrl?: string;
  publishMode?: 'direct' | 'organizer_review';
  reviewStatus?: 'not_required' | 'pending_review' | 'approved' | 'changes_requested';
  organizerAssignments?: {
    userId: string;
    userName: string;
    userEmail: string;
    preset?: string;
    responsibilities: string;
    permissions: string[];
    requireResultApproval?: boolean;
    assignedAt: string;
  }[];
  archived?: boolean;
  paused?: boolean;
  pauseReason?: string;
  cancelReason?: string;
  allocatedBudgetInr?: number;
  sponsorshipDiscoveryEnabled?: boolean;
  sponsorshipDeadline?: string;
  expectedReach?: string;
  targetIndustries?: string[];
  domain?: string;
  category?: string;
  location?: string;
  eventTheme?: string;
  registrationConfig?: {
    autoApprove?: boolean;
    requireInstitution?: boolean;
    requireTrack?: boolean;
    waitlistEnabled?: boolean;
    customFields?: string[];
  };
  submissionConfig?: {
    requiredFields: string[];
    allowResubmission: boolean;
    allowLateSubmissions: boolean;
    maxFileSizeMb: number;
  };
  resultPublication?: {
    status: 'draft' | 'pending_approval' | 'approved' | 'published';
    preparedBy?: string;
    preparedAt?: string;
    approvedBy?: string;
    approvedAt?: string;
    publishedAt?: string;
    note?: string;
  };
  eventSettings?: {
    waitlistEnabled: boolean;
    allowTeamJoins: boolean;
    allowTeamCreation?: boolean;
    leaderboardVisible?: boolean;
    mentorshipEnabled?: boolean;
    organizerContactName?: string;
    organizerContactEmail?: string;
    visibility: 'public' | 'unlisted' | 'private';
    notifyOnRegistration: boolean;
    notifyOnSubmission: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Registration {
  id: string;
  organizationId: string;
  hackathonId: string;
  userId: string;
  userName: string;
  userEmail: string;
  institution: string;
  trackPreference: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'waitlisted';
  teamId?: string;
  skills?: string[];
  eligibilityNote?: string;
  decisionNote?: string;
  decidedBy?: string;
  decidedAt?: string;
  registeredAt: string;
}

export interface Team {
  id: string;
  organizationId: string;
  hackathonId: string;
  name: string;
  leaderId: string;
  memberIds: string[];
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
  presentationInvitedAt?: string;
  presentationStartedAt?: string;
  presentationCompletedAt?: string;
  presentationUpdatedAt?: string;
  submissionReadOnlyDuringJudging?: boolean;
  announcement: string;
  logoUrl?: string;
  tagline?: string;
  isOpenToJoin?: boolean;
  sharedResources: { id: string; title: string; url: string; addedBy: string }[];
  createdAt: string;
}

export interface TeamInvitation {
  id: string;
  organizationId: string;
  hackathonId: string;
  teamId: string;
  teamName: string;
  inviterId: string;
  inviteeId: string;
  inviteeEmail: string;
  message: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface Round {
  id: string;
  organizationId: string;
  hackathonId: string;
  name: string;
  order: number;
  type: 'ideation' | 'coding' | 'prototype' | 'pitch' | 'final';
  description: string;
  startTime: string;
  endTime: string;
  status: 'upcoming' | 'active' | 'completed';
  deliverables?: string[];
  eligibilityNote?: string;
  submissionInstructions?: string;
  evaluationCriteriaVisible?: boolean;
  materialsReleased?: boolean;
}

export interface Meeting {
  id: string;
  organizationId: string;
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
  roomType?: 'event' | 'team' | 'mentor' | 'judge' | 'organizer' | 'judging_room';
  accessScope?: 'all_event' | 'team_only' | 'judges' | 'mentors' | 'organizers';
  roomLabel?: string;
  assignedJudgeIds?: string[];
  chatEnabled?: boolean;
  attendanceRule?: string;
  resources?: string[];
  notes?: string;
  presentationStage?: 'introduction' | 'presentation' | 'live_demo' | 'qa' | 'evaluation';
  timerRunning?: boolean;
  timerStartedAt?: string | null;
  timerElapsedSec?: number;
  stageStartedAt?: string | null;
  stageElapsedByStage?: Record<string, number>;
  stageSuggestedMinutes?: Record<string, number>;
  queuePaused?: boolean;
  timerHistory?: {
    id: string;
    action: string;
    stage: string;
    actorName: string;
    note?: string;
    timestamp: string;
  }[];
}

export interface Submission {
  id: string;
  organizationId: string;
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
  presentationUrl?: string;
  documentationUrl?: string;
  imageUrls?: string[];
  isLate?: boolean;
  feedbackReleased?: boolean;
  releasedFeedback?: string;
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
}

export interface SubmissionVersion {
  id: string;
  submissionId: string;
  organizationId: string;
  version: number;
  title: string;
  githubUrl: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface JudgeConflictDeclaration {
  id: string;
  teamId: string;
  teamName: string;
  reason: string;
  status: 'declared' | 'reviewing' | 'recused' | 'cleared';
  createdAt: string;
}

export interface JudgeReassignmentRequest {
  id: string;
  teamId: string;
  teamName: string;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
  createdAt: string;
}

export interface JudgeProfile {
  id: string;
  organizationId: string;
  userId: string;
  name: string;
  email: string;
  title: string;
  expertise: string[];
  availability: 'available' | 'in_session' | 'offline';
  maxAssignments: number;
  conflictTeamIds: string[];
  bio?: string;
  organizationName?: string;
  domains?: string[];
  availabilitySlots?: string[];
  linkedinUrl?: string;
  githubUrl?: string;
  blindJudgingOnly?: boolean;
  conflictDeclarations?: JudgeConflictDeclaration[];
  reassignmentRequests?: JudgeReassignmentRequest[];
}

export interface JudgeAssignment {
  id: string;
  organizationId: string;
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

export interface EvaluationHistoryEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: 'draft_saved' | 'submitted' | 'reopen_requested' | 'reopened' | 'note_shared' | 'note_unshared';
  weightedTotal: number;
  note?: string;
  createdAt: string;
}

export interface Evaluation {
  id: string;
  organizationId: string;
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
  history?: EvaluationHistoryEntry[];
  status: 'draft' | 'submitted';
  submittedAt: string;
  updatedAt: string;
}

export interface CodingChallenge {
  id: string;
  organizationId: string;
  hackathonId: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  languageOptions: string[];
  timeLimitMinutes: number;
  prompt: string;
  starterCode: string;
  testCases: { id: string; input: string; expectedOutput: string; isHidden: boolean }[];
  createdAt: string;
}

export interface CodeAttempt {
  id: string;
  organizationId: string;
  challengeId: string;
  userId: string;
  userName: string;
  language: string;
  code: string;
  status: 'saved_draft' | 'awaiting_sandbox' | 'passed' | 'failed';
  executionNote: string;
  submittedAt: string;
}

export interface MentorProfile {
  id: string;
  organizationId: string;
  userId: string;
  name: string;
  email: string;
  title: string;
  organizationName: string;
  expertise: string[];
  availabilitySlots: string[];
  bio: string;
  assignedHackathonIds?: string[];
  assignedTeamIds?: string[];
  assignedBy?: string;
  assignedAt?: string;
  status?: 'active' | 'inactive';
}

export interface MentorSession {
  id: string;
  organizationId: string;
  hackathonId: string;
  mentorId: string;
  mentorName: string;
  teamId: string;
  teamName: string;
  requestedBy: string;
  topic: string;
  question: string;
  preferredSlot: string;
  scheduledSlot?: string;
  status: 'pending' | 'accepted' | 'completed' | 'declined';
  meetingUrl?: string;
  feedback?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AIAnalysis {
  id: string;
  organizationId: string;
  submissionId: string;
  summary: string;
  problemAnalysis: string;
  solutionOverview: string;
  detectedTechStack: string[];
  strengths: string[];
  feasibilityNotes: string;
  impactNotes: string;
  documentationCompleteness: string;
  suggestedQuestions?: string[];
  consistencyNotes?: string[];
  missingInfo?: string[];
  feedbackDraft?: string;
  editedByJudge: boolean;
  generatedAt: string;
}

export interface NotificationItem {
  id: string;
  organizationId: string;
  userId: string;
  title: string;
  body: string;
  category: 'round' | 'team' | 'submission' | 'evaluation' | 'mentor' | 'presentation' | 'system';
  read: boolean;
  createdAt: string;
}

export interface Certificate {
  id: string;
  certificateCode: string;
  organizationId: string;
  organizationName: string;
  hackathonId: string;
  hackathonTitle: string;
  userId: string;
  recipientName: string;
  teamName: string;
  awardTitle: string;
  issuedAt: string;
  publicVisible: boolean;
  certificateType?: string;
  status?: 'active' | 'revoked';
  revokedAt?: string;
}

export interface PassportRecord {
  id: string;
  userId: string;
  verifiedEvents: number;
  bio: string;
  badges: string[];
  publicSlug: string;
  showEmailPublicly: boolean;
  publicProjectIds?: string[];
  showEducationPublicly?: boolean;
  showLinksPublicly?: boolean;
}

export interface AuditLog {
  id: string;
  organizationId: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  organizationId: string;
  roomType: 'team' | 'command_center';
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: Role;
  content: string;
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  organization: string;
  topic: string;
  message: string;
  createdAt: string;
}

export interface TechnicalIssue {
  id: string;
  organizationId: string;
  hackathonId: string;
  reportedBy: string;
  title: string;
  description?: string;
  severity: 'low' | 'medium' | 'high';
  status: 'open' | 'investigating' | 'resolved';
  createdAt: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  tier: 'free' | 'pro' | 'enterprise' | 'custom';
  monthlyPriceInr: number;
  annualPriceInr: number;
  maxHackathons: number;
  maxParticipantsPerEvent: number;
  maxJudges: number;
  customBranding: boolean;
  aiFeatures: boolean;
  apiAccess: boolean;
  ssoEnabled: boolean;
  description: string;
  active: boolean;
  createdAt: string;
}

export interface OrgSubscription {
  id: string;
  organizationId: string;
  planId: string;
  status: 'active' | 'trialing' | 'past_due' | 'cancelled';
  billingCycle: 'monthly' | 'annual';
  amountInr: number;
  currentPeriodEnd: string;
  trialEndsAt?: string;
  couponCode?: string;
  customLimits?: { maxHackathons?: number; maxParticipants?: number };
  updatedAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  discountPct: number;
  durationMonths: number;
  maxRedemptions: number;
  redeemedCount: number;
  expiresAt: string;
  active: boolean;
  createdAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  organizationId: string;
  planName: string;
  amountInr: number;
  gstRatePct?: number;
  gstAmountInr?: number;
  status: 'paid' | 'open' | 'void';
  issuedAt: string;
  dueAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  organizationId?: string;
  userId?: string;
  relatedEntityId?: string;
  requesterName: string;
  requesterEmail: string;
  category: 'support' | 'user_report' | 'org_dispute' | 'event_complaint' | 'feedback';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'waiting' | 'resolved' | 'closed';
  subject: string;
  description: string;
  assignedTo: string;
  resolutionNote?: string;
  internalNotes: { id: string; author: string; text: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface GlobalAnnouncement {
  id: string;
  title: string;
  body: string;
  type: 'global' | 'targeted' | 'emergency';
  audience: 'all' | 'org_owners' | 'participants' | 'judges' | 'mentors' | 'sponsors' | 'specific_org';
  targetOrgId?: string;
  channels: ('in_app' | 'email')[];
  status: 'draft' | 'scheduled' | 'sent';
  scheduledFor?: string;
  sentAt?: string;
  recipientCount: number;
  emailNote: string;
  createdBy: string;
  createdAt: string;
}

export interface TrustCase {
  id: string;
  caseNumber: string;
  organizationId?: string;
  type: 'registration_anomaly' | 'submission_similarity' | 'evaluation_anomaly' | 'org_verification' | 'dispute' | 'ai_flagged';
  severity: 'low' | 'medium' | 'high';
  entityType: string;
  entityId: string;
  entityLabel: string;
  summary: string;
  evidence: string;
  source: 'system' | 'ai_advisory' | 'user_report' | 'admin';
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  assignedTo: string;
  resolutionNote?: string;
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  keyHash: string;
  scopes: string[];
  organizationId?: string;
  createdBy: string;
  status: 'active' | 'revoked';
  requestCount: number;
  createdAt: string;
  revokedAt?: string;
}

export interface WebhookEndpoint {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  signingHint: string;
  lastDeliveryStatus: 'never' | 'ok' | 'failed';
  createdAt: string;
}

export interface SecuritySession {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  organizationId: string;
  role: Role;
  ipAddress: string;
  userAgent: string;
  status: 'active' | 'revoked';
  createdAt: string;
  lastSeenAt: string;
  revokedAt?: string;
}

export interface LoginEvent {
  id: string;
  userId?: string;
  email: string;
  status: 'success' | 'failed';
  ipAddress: string;
  userAgent: string;
  reason?: string;
  createdAt: string;
}

export interface DataRequest {
  id: string;
  type: 'export' | 'deletion';
  userId?: string;
  userEmail: string;
  status: 'pending' | 'processing' | 'completed' | 'rejected';
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledReport {
  id: string;
  name: string;
  reportType: 'platform_growth' | 'organizations' | 'hackathons' | 'subscriptions' | 'security_audit';
  frequency: 'daily' | 'weekly' | 'monthly';
  recipients: string;
  format: 'csv' | 'pdf_summary';
  active: boolean;
  createdAt: string;
}

export interface ApiLogEntry {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  actorRole?: string;
  createdAt: string;
}

export interface PlatformSettings {
  platformName: string;
  tagline: string;
  logoUrl: string;
  supportEmail: string;
  homepageBannerTitle: string;
  homepageBannerText: string;
  homepageBannerEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  enforce2FAForAdmins: boolean;
  sessionTimeoutHours: number;
  maxFailedLoginAlerts: number;
  allowPublicRegistration: boolean;
  allowNewOrganizations: boolean;
  emailSenderName: string;
  emailFromAddress: string;
  digestNotificationsEnabled: boolean;
  country: string;
  currency: 'INR';
  timezone: string;
  gstRatePct: number;
  featureFlags: {
    aiIntelligenceCenter: boolean;
    codingChallenges: boolean;
    publicCertificates: boolean;
    sponsorPortal: boolean;
    webhookDelivery: boolean;
    teamMatching: boolean;
  };
  updatedAt: string;
}

export interface DatabaseSchema {
  users: User[];
  organizations: Organization[];
  memberships: Membership[];
  hackathons: Hackathon[];
  registrations: Registration[];
  teams: Team[];
  teamInvitations: TeamInvitation[];
  rounds: Round[];
  meetings: Meeting[];
  submissions: Submission[];
  submissionVersions: SubmissionVersion[];
  judges: JudgeProfile[];
  judgeAssignments: JudgeAssignment[];
  evaluations: Evaluation[];
  challenges: CodingChallenge[];
  codeAttempts: CodeAttempt[];
  mentors: MentorProfile[];
  mentorSessions: MentorSession[];
  aiAnalyses: AIAnalysis[];
  notifications: NotificationItem[];
  certificates: Certificate[];
  passports: PassportRecord[];
  auditLogs: AuditLog[];
  chatMessages: ChatMessage[];
  contactInquiries: ContactInquiry[];
  technicalIssues: TechnicalIssue[];
  subscriptionPlans: SubscriptionPlan[];
  orgSubscriptions: OrgSubscription[];
  coupons: Coupon[];
  invoices: Invoice[];
  supportTickets: SupportTicket[];
  announcements: GlobalAnnouncement[];
  trustCases: TrustCase[];
  apiKeys: ApiKeyRecord[];
  webhooks: WebhookEndpoint[];
  securitySessions: SecuritySession[];
  loginEvents: LoginEvent[];
  dataRequests: DataRequest[];
  scheduledReports: ScheduledReport[];
  apiLogs: ApiLogEntry[];
  platformSettings: PlatformSettings;
  // Organization Owner collections (strictly tenant-isolated by organizationId)
  orgCustomRoles: OrgCustomRole[];
  orgStaffInvites: OrgStaffInvite[];
  sponsorPackages: SponsorPackage[];
  sponsorRecords: SponsorRecord[];
  orgBudgets: OrgBudget[];
  orgExpenses: OrgExpense[];
  orgResources: OrgResource[];
  orgAnnouncements: OrgAnnouncement[];
  orgDocuments: OrgStoredDocument[];
  orgApprovals: OrgApprovalRequest[];
  orgTasks: AdminTask[];
  orgAnnouncementTemplates: OrgAnnouncementTemplate[];
  orgMembershipRequests: OrgMembershipRequest[];
  // Event Organizer collections (strictly isolated by organizationId + hackathonId)
  eventScheduleItems: EventScheduleItem[];
  eventTasks: EventTask[];
  eventStaff: EventStaffMember[];
  eventApprovals: EventApprovalRequest[];
  eventIssues: EventIssue[];
  // Participant Portal collections (strictly isolated by hackathonId / teamId / userId)
  teamJoinRequests: TeamJoinRequest[];
  projectMilestones: ProjectMilestone[];
  participantProjects: ParticipantProject[];
  announcementReads: AnnouncementRead[];
  participantReminders: ParticipantReminder[];
  // Upgraded Judge Portal collections
  panelDiscussions: PanelDiscussionMessage[];
  judgeSupportRequests: JudgeSupportRequest[];
  // Upgraded Sponsor Portal collections
  sponsorCompanies: SponsorCompany[];
  sponsorRepresentatives: SponsorRepresentative[];
  sponsorProposals: SponsorProposal[];
  sponsorBrandAssets: SponsorBrandAsset[];
  sponsorDeliverables: SponsorDeliverable[];
  sponsorInvoices: SponsorInvoice[];
  sponsorDocuments: SponsorDocument[];
  sponsorMessages: SponsorMessage[];
  sponsorNotifications: SponsorNotification[];
  sponsorNotificationPrefs: SponsorNotificationPreference[];
}

export interface PanelDiscussionMessage {
  id: string;
  organizationId: string;
  hackathonId: string;
  teamId: string;
  senderId: string;
  senderName: string;
  isLeadJudge: boolean;
  kind: 'discussion' | 'shared_note' | 'consensus_recommendation';
  content: string;
  createdAt: string;
}

export interface JudgeSupportRequest {
  id: string;
  organizationId: string;
  hackathonId?: string;
  judgeId: string;
  judgeName: string;
  category: 'technical' | 'room_audio' | 'queue_issue' | 'assignment' | 'policy' | 'other';
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
}

export interface OrgCustomRole {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  permissions: string[];
  isTemplate: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrgStaffInvite {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: 'org_admin' | 'organizer' | 'judge' | 'mentor' | 'sponsor' | 'participant';
  customRoleId?: string;
  responsibilities: string;
  permissions: string[];
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  createdAt: string;
}

export interface SponsorPackage {
  id: string;
  organizationId: string;
  tier: 'title' | 'platinum' | 'gold' | 'silver' | 'bronze' | 'custom';
  name: string;
  priceInr: number;
  targetContributionInr: number;
  totalSlots: number;
  filledSlots: number;
  benefits: string[];
  brandingVisibility: string;
  logoPlacement: string;
  promotionalOps: string;
  eventPrivileges: string;
  exclusivity: string;
  active: boolean;
  approvedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SponsorRecord {
  id: string;
  organizationId: string;
  hackathonId?: string;
  companyId?: string;
  packageId?: string;
  packageName: string;
  companyName: string;
  contactName: string;
  contactEmail: string;
  status: 'prospect' | 'contacted' | 'negotiating' | 'pending_approval' | 'confirmed' | 'declined';
  proposedAmountInr: number;
  discountRequestedPct?: number;
  specialTerms?: string;
  followUpDate?: string;
  startDate?: string;
  endDate?: string;
  agreementStatus?: 'pending' | 'sent' | 'signed' | 'archived';
  agreementSignedAt?: string;
  assignedOrgContactName?: string;
  assignedOrgContactEmail?: string;
  agreedBenefits?: string[];
  deliverables: { id: string; title: string; done: boolean }[];
  ownerApproved: boolean;
  notes: string;
  proposalSentAt?: string;
  communicationLog?: { id: string; actor: string; channel: string; summary: string; createdAt: string }[];
  history: { id: string; actor: string; note: string; createdAt: string }[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type SponsorRepRole = 'company_owner' | 'sponsorship_manager' | 'marketing_manager' | 'finance_rep';

export type SponsorModuleId =
  | 'dashboard'
  | 'explore'
  | 'packages'
  | 'proposals'
  | 'partnerships'
  | 'brand'
  | 'deliverables'
  | 'analytics'
  | 'payments'
  | 'comms'
  | 'documents'
  | 'ai'
  | 'team'
  | 'notifications'
  | 'profile';

export interface SponsorCompany {
  id: string;
  name: string;
  logoUrl: string;
  description: string;
  industry: string;
  website: string;
  socialLinks: {
    linkedin?: string;
    twitter?: string;
    youtube?: string;
    instagram?: string;
  };
  address: string;
  city: string;
  state: string;
  country: string;
  gstNumber?: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  preferredDomains: string[];
  sponsorshipInterests: string[];
  budgetMinInr: number;
  budgetMaxInr: number;
  brandColors: string[];
  brandGuidelines: string;
  verified: boolean;
  verificationNote?: string;
  verificationRequestedChange?: {
    field: string;
    requestedValue: string;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
    requestedAt: string;
  }[];
  businessDocuments: {
    id: string;
    name: string;
    category: string;
    urlOrRef: string;
    status: 'verified' | 'pending' | 'expired';
    uploadedAt: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface SponsorRepresentative {
  id: string;
  companyId: string;
  userId?: string;
  name: string;
  email: string;
  title: string;
  role: SponsorRepRole;
  status: 'active' | 'invited' | 'revoked';
  permissions: SponsorModuleId[];
  invitedBy: string;
  lastActiveAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type SponsorProposalStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'negotiation'
  | 'changes_requested'
  | 'approved'
  | 'rejected'
  | 'withdrawn';

export interface SponsorProposalHistoryEntry {
  id: string;
  actor: string;
  actorSide: 'sponsor' | 'organization';
  action: string;
  note: string;
  amountInr?: number;
  createdAt: string;
}

export interface SponsorProposal {
  id: string;
  companyId: string;
  organizationId: string;
  hackathonId: string;
  packageId?: string;
  packageName: string;
  isCustom: boolean;
  title: string;
  companyName: string;
  contactName: string;
  contactEmail: string;
  proposedAmountInr: number;
  counterOfferAmountInr?: number;
  counterOfferNote?: string;
  counterOfferStatus?: 'pending' | 'accepted' | 'declined';
  objectives: string;
  requestedBenefits: string[];
  specialRequirements: string;
  preferredTerms: string;
  supportingDocs: { id: string; name: string; urlOrRef: string; uploadedAt: string }[];
  status: SponsorProposalStatus;
  orgResponse?: string;
  nextAction?: string;
  linkedSponsorRecordId?: string;
  submittedAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  history: SponsorProposalHistoryEntry[];
}

export type SponsorBrandAssetStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'changes_requested'
  | 'approved'
  | 'published'
  | 'rejected';

export interface SponsorBrandAsset {
  id: string;
  companyId: string;
  organizationId: string;
  hackathonId: string;
  partnershipId?: string;
  title: string;
  assetType: 'logo' | 'banner' | 'marketing_image' | 'video' | 'intro_doc' | 'campaign_material' | 'other';
  urlOrRef: string;
  formatNote: string;
  targetPlacement: string;
  publishedPlacement?: string;
  status: SponsorBrandAssetStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  version: number;
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type SponsorDeliverableStatus =
  | 'pending'
  | 'in_progress'
  | 'submitted_for_review'
  | 'completed'
  | 'awaiting_confirmation'
  | 'disputed'
  | 'overdue'
  | 'cancelled';

export interface SponsorDeliverable {
  id: string;
  companyId: string;
  organizationId: string;
  hackathonId: string;
  partnershipId: string;
  title: string;
  description: string;
  category: 'branding' | 'promotion' | 'stage' | 'booth' | 'talent' | 'demo' | 'other';
  dueDate: string;
  responsibleContactName: string;
  responsibleContactEmail: string;
  status: SponsorDeliverableStatus;
  evidence: { id: string; label: string; urlOrRef: string; uploadedBy: string; uploadedAt: string }[];
  completionDate?: string;
  sponsorConfirmationStatus: 'pending' | 'confirmed' | 'correction_requested' | 'disputed';
  issues: {
    id: string;
    raisedBy: string;
    kind: 'correction_request' | 'formal_dispute';
    message: string;
    status: 'open' | 'resolved';
    createdAt: string;
  }[];
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export type SponsorPaymentStatus =
  | 'pending'
  | 'payment_initiated'
  | 'partially_paid'
  | 'paid'
  | 'failed'
  | 'overdue'
  | 'refunded'
  | 'under_dispute';

export interface SponsorInvoice {
  id: string;
  invoiceNumber: string;
  companyId: string;
  organizationId: string;
  hackathonId: string;
  partnershipId: string;
  approvedAmountInr: number;
  gstPct: number;
  gstAmountInr: number;
  totalAmountInr: number;
  amountPaidInr: number;
  dueDate: string;
  status: SponsorPaymentStatus;
  transactionRef?: string;
  receiptNumber?: string;
  paymentMethod?: string;
  paidAt?: string;
  transactions: {
    id: string;
    amountInr: number;
    reference: string;
    method: string;
    status: 'confirmed' | 'initiated' | 'failed' | 'refunded';
    recordedAt: string;
  }[];
  disputes: {
    id: string;
    raisedBy: string;
    kind: 'clarification' | 'correction' | 'dispute';
    message: string;
    status: 'open' | 'under_review' | 'resolved';
    createdAt: string;
  }[];
  issuedAt: string;
  updatedAt: string;
}

export interface SponsorDocument {
  id: string;
  companyId: string;
  organizationId: string;
  hackathonId?: string;
  partnershipId?: string;
  proposalId?: string;
  title: string;
  category:
    | 'agreement'
    | 'signed_contract'
    | 'proposal'
    | 'invoice'
    | 'receipt'
    | 'brand_guideline'
    | 'supporting'
    | 'deliverable_evidence'
    | 'other';
  fileName: string;
  urlOrRef: string;
  version: number;
  signatureStatus: 'not_required' | 'pending_signature' | 'signed' | 'superseded';
  approvalStatus: 'draft' | 'under_review' | 'approved' | 'rejected';
  expiresAt?: string;
  lockedLegalRecord: boolean;
  versions: { version: number; fileName: string; uploadedBy: string; note: string; uploadedAt: string }[];
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SponsorMessage {
  id: string;
  companyId: string;
  organizationId: string;
  hackathonId?: string;
  proposalId?: string;
  partnershipId?: string;
  deliverableId?: string;
  threadType: 'proposal' | 'negotiation' | 'partnership' | 'brand' | 'deliverable' | 'payment' | 'event_update' | 'support';
  senderSide: 'sponsor' | 'organization';
  senderName: string;
  subject: string;
  content: string;
  attachments: { name: string; urlOrRef: string }[];
  createdAt: string;
}

export interface SponsorNotification {
  id: string;
  companyId: string;
  userId?: string;
  category:
    | 'proposal'
    | 'negotiation'
    | 'partnership'
    | 'agreement'
    | 'payment'
    | 'brand'
    | 'deliverable'
    | 'event'
    | 'message'
    | 'deadline'
    | 'team';
  title: string;
  body: string;
  read: boolean;
  relatedId?: string;
  relatedTab?: SponsorModuleId;
  createdAt: string;
}

export interface SponsorNotificationPreference {
  companyId: string;
  userId: string;
  proposals: boolean;
  payments: boolean;
  brand: boolean;
  deliverables: boolean;
  events: boolean;
  messages: boolean;
  deadlines: boolean;
  team: boolean;
  updatedAt: string;
}

export interface OrgBudget {
  id: string;
  organizationId: string;
  fiscalYear: string;
  totalBudgetInr: number;
  allocations: { hackathonId: string; amountInr: number; note?: string }[];
  updatedAt: string;
}

export interface OrgExpense {
  id: string;
  organizationId: string;
  hackathonId?: string;
  title: string;
  category: 'venue' | 'prizes' | 'catering' | 'marketing' | 'software' | 'travel' | 'swag' | 'other';
  vendor: string;
  amountInr: number;
  gstPct: number;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  receiptNote?: string;
  requestedBy: string;
  reviewedBy?: string;
  reviewNote?: string;
  incurredAt: string;
  createdAt: string;
}

export interface OrgResource {
  id: string;
  organizationId: string;
  type: 'venue' | 'equipment' | 'volunteer' | 'staff';
  name: string;
  details: string;
  quantity: number;
  location?: string;
  contact?: string;
  availability: 'available' | 'allocated' | 'maintenance';
  assignedHackathonId?: string;
  createdAt: string;
}

export interface OrgAnnouncement {
  id: string;
  organizationId: string;
  title: string;
  body: string;
  audience: 'all_org' | 'staff_admins' | 'organizers' | 'participants' | 'hackathon';
  hackathonId?: string;
  channel: 'in_app' | 'email_note';
  status: 'draft' | 'scheduled' | 'sent';
  scheduledFor?: string;
  sentAt?: string;
  recipientCount: number;
  createdBy: string;
  createdAt: string;
}

export interface OrgStoredDocument {
  id: string;
  organizationId: string;
  title: string;
  category: 'verification' | 'sponsorship' | 'financial' | 'hackathon' | 'policy' | 'other';
  hackathonId?: string;
  fileName: string;
  mimeNote: string;
  urlOrRef: string;
  visibility: 'owner_only' | 'admins' | 'organizers' | 'public';
  sizeLabel: string;
  description?: string;
  sharedWithUserIds?: string[];
  uploadedBy: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrgApprovalRequest {
  id: string;
  organizationId: string;
  hackathonId?: string;
  title: string;
  category:
    | 'sponsorship_proposal'
    | 'sponsorship_discount'
    | 'sponsorship_terms'
    | 'financial'
    | 'budget_request'
    | 'resource_request'
    | 'permission_request'
    | 'event_change'
    | 'partnership'
    | 'other';
  requestedBy: string;
  requestedByUserId?: string;
  requestedByRole: string;
  description: string;
  amountInr?: number;
  relatedEntityType?: string;
  relatedEntityId?: string;
  documentRefs: string[];
  status: 'draft' | 'pending' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'changes_requested';
  decisionComment?: string;
  adminResponse?: string;
  decidedBy?: string;
  decidedAt?: string;
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  createdAt: string;
  updatedAt?: string;
}

export interface AdminTask {
  id: string;
  organizationId: string;
  hackathonId?: string;
  title: string;
  description: string;
  category: 'general' | 'finance' | 'sponsorship' | 'events' | 'members' | 'comms' | 'resources' | 'documents';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'under_review' | 'completed' | 'overdue' | 'blocked';
  assigneeUserId: string;
  assigneeName: string;
  createdByUserId: string;
  createdByName: string;
  dueDate?: string;
  escalated?: boolean;
  escalationNote?: string;
  attachmentRefs: string[];
  comments: { id: string; author: string; text: string; createdAt: string }[];
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface OrgAnnouncementTemplate {
  id: string;
  organizationId: string;
  name: string;
  title: string;
  body: string;
  audience: 'all_org' | 'staff_admins' | 'organizers' | 'participants' | 'hackathon';
  createdBy: string;
  createdAt: string;
}

export interface OrgMembershipRequest {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  requestedRole: 'participant' | 'team_leader' | 'judge' | 'mentor' | 'organizer';
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventScheduleItem {
  id: string;
  organizationId: string;
  hackathonId: string;
  title: string;
  type: 'session' | 'workshop' | 'mentor' | 'judge' | 'speaker' | 'deadline';
  description: string;
  startTime: string;
  endTime: string;
  location: string;
  meetingUrl?: string;
  hostName: string;
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
  createdBy: string;
  createdAt: string;
}

export interface EventTask {
  id: string;
  organizationId: string;
  hackathonId: string;
  title: string;
  description: string;
  category: 'registrations' | 'teams' | 'rounds' | 'submissions' | 'judging' | 'mentoring' | 'logistics' | 'comms' | 'general';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  assigneeUserId: string;
  assigneeName: string;
  dueDate?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventStaffMember {
  id: string;
  organizationId: string;
  hackathonId: string;
  name: string;
  email: string;
  roleLabel: string;
  assignedArea: string;
  shift: string;
  status: 'active' | 'on_break' | 'off_duty';
  notes?: string;
  createdAt: string;
}

export interface EventApprovalRequest {
  id: string;
  organizationId: string;
  hackathonId: string;
  type:
    | 'date_change'
    | 'prize_change'
    | 'rule_change'
    | 'eligibility_exception'
    | 'budget_request'
    | 'sponsorship_change'
    | 'event_cancellation'
    | 'result_publication'
    | 'commitment_change'
    | 'other';
  title: string;
  description: string;
  reason: string;
  documentRefs: string[];
  requestedByUserId: string;
  requestedByName: string;
  status:
    | 'draft'
    | 'submitted'
    | 'under_review'
    | 'approved'
    | 'rejected'
    | 'changes_requested'
    | 'implemented'
    | 'cancelled';
  approverComment?: string;
  decidedBy?: string;
  decidedAt?: string;
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface EventIssue {
  id: string;
  organizationId: string;
  hackathonId: string;
  title: string;
  description: string;
  category: 'registration' | 'team' | 'submission' | 'technical' | 'complaint' | 'eligibility' | 'other';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'escalated' | 'resolved' | 'closed';
  reportedBy: string;
  assignedTo: string;
  internalNotes: { id: string; author: string; text: string; createdAt: string }[];
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeamJoinRequest {
  id: string;
  organizationId: string;
  hackathonId: string;
  teamId: string;
  teamName: string;
  userId: string;
  userName: string;
  userEmail: string;
  message: string;
  skills: string[];
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  reviewedBy?: string;
  reviewNote?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface ProjectMilestone {
  id: string;
  organizationId: string;
  hackathonId: string;
  teamId: string;
  title: string;
  description: string;
  assigneeName: string;
  dueDate?: string;
  status: 'todo' | 'in_progress' | 'done';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParticipantProject {
  id: string;
  organizationId: string;
  hackathonId: string;
  teamId: string;
  title: string;
  description: string;
  domain: string;
  techStack: string[];
  githubUrl: string;
  demoUrl: string;
  docsUrl: string;
  presentationUrl: string;
  imageUrls: string[];
  progressPct: number;
  history: { id: string; actor: string; summary: string; createdAt: string }[];
  updatedBy: string;
  updatedAt: string;
}

export interface AnnouncementRead {
  userId: string;
  announcementId: string;
  readAt: string;
}

export interface ParticipantReminder {
  id: string;
  userId: string;
  hackathonId?: string;
  title: string;
  dueAt: string;
  category: 'deadline' | 'round' | 'workshop' | 'mentor' | 'task';
  completed: boolean;
  createdAt: string;
}

