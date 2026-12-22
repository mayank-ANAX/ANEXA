export type SponsorSection =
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

export type SponsorRepRole =
  | 'company_owner'
  | 'sponsorship_manager'
  | 'marketing_manager'
  | 'finance_rep';

export interface SponsorAccessProfile {
  company: {
    id: string;
    name: string;
    industry: string;
    verified: boolean;
  };
  representative: {
    id: string;
    name: string;
    email: string;
    title: string;
    role: SponsorRepRole;
    status: 'active' | 'invited' | 'revoked';
    permissions: SponsorSection[];
  };
}

export interface SponsorExploreHackathon {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationWebsite: string;
  organizationContactEmail: string;
  title: string;
  tagline: string;
  description: string;
  bannerUrl: string;
  logoUrl: string;
  eventTheme: string;
  domain: string;
  category: string;
  tracks: string[];
  mode: 'online' | 'hybrid' | 'in_person';
  status: string;
  location: string;
  startDate: string;
  endDate: string;
  sponsorshipDeadline: string;
  expectedAudience: number;
  expectedReach: string | null;
  targetIndustries: string[];
  prizePool: string;
  packagesCount: number;
  lowestPackagePriceInr: number | null;
  packages: Array<{
    id: string;
    tier: string;
    name: string;
    priceInr: number;
    availableSlots: number;
    totalSlots: number;
    benefits: string[];
  }>;
}

export interface SponsorPackageRow {
  id: string;
  organizationId: string;
  organizationName: string;
  tier: string;
  name: string;
  priceInr: number;
  totalSlots: number;
  filledSlots: number;
  availableSlots: number;
  benefits: string[];
  brandingVisibility: string;
  logoPlacement: string;
  promotionalOps: string;
  eventPrivileges: string;
  exclusivity: string;
  deliverables: string[];
  readOnly: boolean;
  hackathons: Array<{ id: string; title: string }>;
}

export interface ProposalDraftSeed {
  hackathonId?: string;
  packageId?: string;
  isCustom?: boolean;
  amountInr?: number;
  title?: string;
}

export function safeExternalHref(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('vault://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export function repRoleLabel(role: SponsorRepRole | string): string {
  switch (role) {
    case 'company_owner':
      return 'Company Owner';
    case 'sponsorship_manager':
      return 'Sponsorship Manager';
    case 'marketing_manager':
      return 'Marketing Manager';
    case 'finance_rep':
      return 'Finance Representative';
    default:
      return role.replace(/_/g, ' ');
  }
}

export function moduleLabel(id: SponsorSection): string {
  const labels: Record<SponsorSection, string> = {
    dashboard: 'Dashboard',
    explore: 'Explore Hackathons',
    packages: 'Sponsorship Packages',
    proposals: 'My Proposals',
    partnerships: 'My Partnerships',
    brand: 'Brand & Promotions',
    deliverables: 'Benefits & Deliverables',
    analytics: 'Performance Analytics',
    payments: 'Payments & Invoices',
    comms: 'Communication Center',
    documents: 'Documents & Agreements',
    ai: 'AI Sponsorship Assistant',
    team: 'Company Team Management',
    notifications: 'Notifications & Activity',
    profile: 'Profile & Settings',
  };
  return labels[id] || id;
}
