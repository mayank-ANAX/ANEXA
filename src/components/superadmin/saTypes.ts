export type SuperAdminSection =
  | 'dashboard'
  | 'organizations'
  | 'users'
  | 'hackathons'
  | 'billing'
  | 'ai'
  | 'analytics'
  | 'communications'
  | 'security'
  | 'developer'
  | 'support'
  | 'command-center'
  | 'trust'
  | 'settings';

export interface SaSearchResult {
  id: string;
  category: 'users' | 'organizations' | 'hackathons' | 'tickets' | 'subscriptions' | 'audit';
  title: string;
  subtitle: string;
  targetPage: SuperAdminSection;
  entityId: string;
}

export interface SaOrgRow {
  id: string;
  name: string;
  slug: string;
  type: 'university' | 'college' | 'company' | 'independent';
  domain: string;
  website: string;
  description: string;
  plan: string;
  verificationStatus?: 'pending' | 'verified' | 'rejected';
  suspended?: boolean;
  suspensionReason?: string;
  healthScore?: number;
  riskLevel?: 'low' | 'medium' | 'high';
  documents?: { id: string; name: string; type: string; status: 'pending' | 'verified' | 'rejected'; uploadedAt: string }[];
  adminNotes?: { id: string; author: string; text: string; createdAt: string }[];
  verificationHistory?: { id: string; status: string; reviewer: string; note: string; createdAt: string }[];
  memberCount: number;
  hackathonCount: number;
  submissionCount: number;
  owners: { id: string; name: string; email: string }[];
  subscription: { id: string; planId: string; planName: string; status: string; billingCycle: string; amountInr: number; currentPeriodEnd: string } | null;
  createdAt: string;
}

export interface SaUserRow {
  id: string;
  name: string;
  email: string;
  avatarInitials: string;
  headline: string;
  verified?: boolean;
  suspended?: boolean;
  suspensionReason?: string;
  mfaEnabled?: boolean;
  isDemo: boolean;
  lastLoginAt?: string;
  createdAt: string;
  reportsCount: number;
  memberships: { id: string; organizationId: string; organizationName: string; role: string; status: string }[];
}

export interface SaHackathonRow {
  id: string;
  organizationId: string;
  organizationName: string;
  title: string;
  tagline: string;
  description: string;
  mode: 'online' | 'hybrid' | 'in_person';
  status: 'draft' | 'published' | 'live' | 'judging' | 'completed';
  tracks: string[];
  startDate: string;
  endDate: string;
  prizePool: string;
  featured?: boolean;
  qualityNote?: string;
  isDemoData: boolean;
  registrationCount: number;
  teamCount: number;
  submissionCount: number;
  judgeCount: number;
  roundsCount: number;
  complaintsCount: number;
}
