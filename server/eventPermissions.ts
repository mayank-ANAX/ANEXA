import { db } from './db.ts';
import type { Hackathon } from './types.ts';

export type OrganizerSection =
  | 'dashboard'
  | 'hackathons'
  | 'setup'
  | 'registrations'
  | 'teams'
  | 'rounds'
  | 'submissions'
  | 'judges'
  | 'evaluations'
  | 'mentors'
  | 'schedule'
  | 'communications'
  | 'rooms'
  | 'assessments'
  | 'ai'
  | 'resources'
  | 'certificates'
  | 'analytics'
  | 'issues'
  | 'approvals'
  | 'staff'
  | 'settings'
  | 'notifications'
  | 'profile';

export type EventPermissionLevel = 'view' | 'create' | 'edit' | 'delete' | 'manage' | 'approve' | 'export';

export interface EventPermissionCategoryDef {
  id: string;
  label: string;
  module: OrganizerSection;
  levels: EventPermissionLevel[];
  description: string;
}

export const EVENT_PERMISSION_CATEGORIES: EventPermissionCategoryDef[] = [
  { id: 'setup', label: 'Hackathon Configuration', module: 'setup', levels: ['view', 'edit', 'manage'], description: 'Edit permitted event details, tracks, rules, and problem statements.' },
  { id: 'registrations', label: 'Registration Management', module: 'registrations', levels: ['view', 'edit', 'approve', 'export', 'manage'], description: 'Review applications, approve/reject/waitlist, and export lists.' },
  { id: 'teams', label: 'Team Management', module: 'teams', levels: ['view', 'edit', 'delete', 'manage'], description: 'Manage team statuses, completeness, and team-size rules.' },
  { id: 'rounds', label: 'Round Management', module: 'rounds', levels: ['view', 'create', 'edit', 'delete', 'manage'], description: 'Create, publish, open, and close hackathon rounds.' },
  { id: 'submissions', label: 'Submission Management', module: 'submissions', levels: ['view', 'edit', 'manage', 'export'], description: 'Configure submission rules, review entries, and export records.' },
  { id: 'judges', label: 'Judge Management', module: 'judges', levels: ['view', 'create', 'edit', 'manage'], description: 'Coordinate judges, expertise, availability, and project allocation.' },
  { id: 'evaluations', label: 'Evaluation & Results', module: 'evaluations', levels: ['view', 'edit', 'manage', 'approve', 'export'], description: 'Manage rubrics, monitor scoring, prepare/publish results.' },
  { id: 'mentors', label: 'Mentor Management', module: 'mentors', levels: ['view', 'create', 'edit', 'manage'], description: 'Coordinate mentors, tracks, and mentoring sessions.' },
  { id: 'schedule', label: 'Schedule & Timeline', module: 'schedule', levels: ['view', 'create', 'edit', 'delete', 'manage'], description: 'Manage sessions, workshops, deadlines, and conflict warnings.' },
  { id: 'communications', label: 'Communication Center', module: 'communications', levels: ['view', 'create', 'manage'], description: 'Draft templates and send event-scoped announcements.' },
  { id: 'rooms', label: 'Virtual Hackathon Rooms', module: 'rooms', levels: ['view', 'create', 'edit', 'manage'], description: 'Create and coordinate team, mentor, judge, and event rooms.' },
  { id: 'assessments', label: 'Live Coding Assessments', module: 'assessments', levels: ['view', 'create', 'edit', 'delete', 'export'], description: 'Configure sandboxed coding challenges and monitor attempts.' },
  { id: 'resources', label: 'Event Resources & Operations', module: 'resources', levels: ['view', 'create', 'edit', 'manage'], description: 'Coordinate venues, equipment, volunteers, and resource requests.' },
  { id: 'certificates', label: 'Certificates & Rewards', module: 'certificates', levels: ['view', 'create', 'manage', 'export'], description: 'Generate QR-verifiable certificates and track awards.' },
  { id: 'analytics', label: 'Analytics & Reports', module: 'analytics', levels: ['view', 'export'], description: 'Inspect real-time event metrics and export CSV reports.' },
  { id: 'staff', label: 'Event Staff Management', module: 'staff', levels: ['view', 'create', 'edit', 'delete', 'manage'], description: 'Coordinate event volunteers, staff, and operational tasks.' },
  { id: 'settings', label: 'Event Settings & Logs', module: 'settings', levels: ['view', 'edit', 'manage'], description: 'Manage event-specific visibility, preferences, and audit history.' },
];

export const ALL_EVENT_PERMISSION_KEYS: string[] = EVENT_PERMISSION_CATEGORIES.flatMap((cat) =>
  cat.levels.map((lvl) => `${cat.id}.${lvl}`)
);

const FULL_EVENT_MANAGER_PERMS: string[] = EVENT_PERMISSION_CATEGORIES.flatMap((cat) =>
  cat.levels
    .filter((lvl) => !(cat.id === 'evaluations' && lvl === 'approve')) // Final result publication approval stays explicit/policy-gated
    .map((lvl) => `${cat.id}.${lvl}`)
);

export interface EventPermissionPreset {
  id: 'full_event_manager' | 'registration_team_manager' | 'judge_eval_manager' | 'comms_schedule_manager' | 'custom';
  name: string;
  description: string;
  permissions: string[];
}

export const EVENT_PERMISSION_PRESETS: EventPermissionPreset[] = [
  {
    id: 'full_event_manager',
    name: 'Full Event Manager',
    description:
      'Complete routine operational control for the selected hackathon without organization-wide authority or bypassing Level 3 approvals.',
    permissions: FULL_EVENT_MANAGER_PERMS,
  },
  {
    id: 'registration_team_manager',
    name: 'Registration & Team Manager',
    description: 'Manage participant applications, waitlists, teams, event communications, and registration exports.',
    permissions: [
      'registrations.view',
      'registrations.edit',
      'registrations.approve',
      'registrations.export',
      'registrations.manage',
      'teams.view',
      'teams.edit',
      'teams.manage',
      'communications.view',
      'communications.create',
      'analytics.view',
      'schedule.view',
    ],
  },
  {
    id: 'judge_eval_manager',
    name: 'Judge & Evaluation Manager',
    description: 'Coordinate judges, smart allocation, rubrics, evaluation progress, and preliminary leaderboards.',
    permissions: [
      'judges.view',
      'judges.create',
      'judges.edit',
      'judges.manage',
      'evaluations.view',
      'evaluations.edit',
      'evaluations.manage',
      'evaluations.export',
      'submissions.view',
      'rounds.view',
      'analytics.view',
    ],
  },
  {
    id: 'comms_schedule_manager',
    name: 'Schedule, Rooms & Comms Lead',
    description: 'Manage event schedules, virtual rooms, mentor coordination, and participant announcements.',
    permissions: [
      'schedule.view',
      'schedule.create',
      'schedule.edit',
      'schedule.delete',
      'schedule.manage',
      'rooms.view',
      'rooms.create',
      'rooms.edit',
      'rooms.manage',
      'mentors.view',
      'mentors.create',
      'mentors.edit',
      'communications.view',
      'communications.create',
      'communications.manage',
    ],
  },
  {
    id: 'custom',
    name: 'Custom Permissions',
    description: 'Individually configure exact permissions per category for this hackathon.',
    permissions: [],
  },
];

// Expand legacy permission names stored on older organizerAssignments into normalized keys
export function normalizeLegacyEventPermissions(raw: string[]): string[] {
  const out = new Set<string>();
  for (const key of raw) {
    if (key === '*' || key === 'full_event_manager') {
      FULL_EVENT_MANAGER_PERMS.forEach((p) => out.add(p));
      continue;
    }
    if (key.includes('.')) {
      out.add(key);
      continue;
    }
    // Map legacy coarse strings if any exist
    if (key === 'registrations') ['registrations.view', 'registrations.edit', 'registrations.approve', 'registrations.manage', 'registrations.export'].forEach((p) => out.add(p));
    if (key === 'teams') ['teams.view', 'teams.edit', 'teams.manage'].forEach((p) => out.add(p));
    if (key === 'rounds') ['rounds.view', 'rounds.create', 'rounds.edit', 'rounds.manage'].forEach((p) => out.add(p));
    if (key === 'submissions') ['submissions.view', 'submissions.edit', 'submissions.manage'].forEach((p) => out.add(p));
    if (key === 'judges') ['judges.view', 'judges.edit', 'judges.manage'].forEach((p) => out.add(p));
    if (key === 'mentors') ['mentors.view', 'mentors.edit', 'mentors.manage'].forEach((p) => out.add(p));
  }
  return Array.from(out);
}

export interface ResolvedEventAccess {
  assigned: boolean;
  isOrgOwner: boolean;
  preset: string;
  responsibilities: string;
  permissions: Set<string>;
  allowedModules: OrganizerSection[];
  requireResultApproval: boolean;
}

export function computeAllowedModulesFromPermissions(perms: Set<string>, assigned: boolean): OrganizerSection[] {
  const always: OrganizerSection[] = ['dashboard', 'hackathons', 'notifications', 'profile'];
  if (!assigned) return always;
  const mods = new Set<OrganizerSection>([
    ...always,
    'ai',
    'issues',
    'approvals',
  ]);
  for (const cat of EVENT_PERMISSION_CATEGORIES) {
    const hasAny = cat.levels.some((lvl) => perms.has(`${cat.id}.${lvl}`));
    if (hasAny) mods.add(cat.module);
  }
  // Keep ordered strictly according to sidebar order
  const ORDER: OrganizerSection[] = [
    'dashboard',
    'hackathons',
    'setup',
    'registrations',
    'teams',
    'rounds',
    'submissions',
    'judges',
    'evaluations',
    'mentors',
    'schedule',
    'communications',
    'rooms',
    'assessments',
    'ai',
    'resources',
    'certificates',
    'analytics',
    'issues',
    'approvals',
    'staff',
    'settings',
    'notifications',
    'profile',
  ];
  return ORDER.filter((m) => mods.has(m));
}

export function resolveOrganizerEventAccess(
  userId: string,
  orgId: string,
  hackathon: Hackathon | undefined
): ResolvedEventAccess {
  if (!hackathon || hackathon.organizationId !== orgId) {
    return {
      assigned: false,
      isOrgOwner: false,
      preset: 'none',
      responsibilities: '',
      permissions: new Set(),
      allowedModules: computeAllowedModulesFromPermissions(new Set(), false),
      requireResultApproval: true,
    };
  }
  const membership = db.data.memberships.find(
    (m) => m.userId === userId && m.organizationId === orgId && m.status === 'active'
  );
  if (!membership) {
    return {
      assigned: false,
      isOrgOwner: false,
      preset: 'none',
      responsibilities: '',
      permissions: new Set(),
      allowedModules: computeAllowedModulesFromPermissions(new Set(), false),
      requireResultApproval: true,
    };
  }
  if (membership.role === 'org_owner' || membership.role === 'super_admin') {
    const allPerms = new Set(ALL_EVENT_PERMISSION_KEYS);
    return {
      assigned: true,
      isOrgOwner: true,
      preset: 'full_event_manager',
      responsibilities: 'Organization Owner Oversight',
      permissions: allPerms,
      allowedModules: computeAllowedModulesFromPermissions(allPerms, true),
      requireResultApproval: false,
    };
  }

  const assignment = (hackathon.organizerAssignments || []).find((a) => a.userId === userId);
  if (!assignment) {
    return {
      assigned: false,
      isOrgOwner: false,
      preset: 'none',
      responsibilities: '',
      permissions: new Set(),
      allowedModules: computeAllowedModulesFromPermissions(new Set(), false),
      requireResultApproval: true,
    };
  }

  const normalized = normalizeLegacyEventPermissions(assignment.permissions || []);
  const permSet = new Set(normalized);
  return {
    assigned: true,
    isOrgOwner: false,
    preset: assignment.preset || (normalized.length >= FULL_EVENT_MANAGER_PERMS.length - 2 ? 'full_event_manager' : 'custom'),
    responsibilities: assignment.responsibilities || 'Assigned Event Organizer',
    permissions: permSet,
    allowedModules: computeAllowedModulesFromPermissions(permSet, true),
    requireResultApproval: assignment.requireResultApproval !== false,
  };
}

export function listAssignedHackathons(userId: string, orgId: string): Hackathon[] {
  const membership = db.data.memberships.find(
    (m) => m.userId === userId && m.organizationId === orgId && m.status === 'active'
  );
  if (!membership) return [];
  const orgHackathons = db.data.hackathons.filter((h) => h.organizationId === orgId);
  if (membership.role === 'org_owner' || membership.role === 'super_admin') {
    return orgHackathons;
  }
  return orgHackathons.filter((h) =>
    (h.organizerAssignments || []).some((a) => a.userId === userId)
  );
}

export function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
