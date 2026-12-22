import type { Request, Response, NextFunction } from 'express';
import { recordAuditLog, type AuthRequest } from './auth.ts';
import { db } from './db.ts';

export interface PermissionDefinition {
  key: string;
  label: string;
  description: string;
}

export interface PermissionCategory {
  id: string;
  name: string;
  permissions: PermissionDefinition[];
}

export const ORG_PERMISSION_CATEGORIES: PermissionCategory[] = [
  {
    id: 'organization',
    name: 'Organization management',
    permissions: [
      { key: 'org.profile.view', label: 'View organization profile', description: 'Read branding, contact, and verification info.' },
      { key: 'org.profile.edit', label: 'Edit organization profile', description: 'Update name, logo, banner, links, and address.' },
      { key: 'org.settings.view', label: 'View settings & security', description: 'View privacy, access, and audit records.' },
      { key: 'org.settings.edit', label: 'Edit organization settings', description: 'Change non-ownership access and notification rules.' },
      { key: 'org.approvals.submit', label: 'Submit approval requests', description: 'Send major decisions to the Owner approval queue.' },
    ],
  },
  {
    id: 'hackathon',
    name: 'Hackathon management',
    permissions: [
      { key: 'hackathon.view', label: 'View organization hackathons', description: 'Access hackathon listings and metrics.' },
      { key: 'hackathon.create', label: 'Create hackathons', description: 'Draft or propose new organizational hackathons.' },
      { key: 'hackathon.edit', label: 'Edit hackathon details', description: 'Update descriptions, rules, tracks, and prize pools.' },
      { key: 'hackathon.publish', label: 'Publish hackathons', description: 'Move approved events to published/live state.' },
      { key: 'hackathon.assign_organizer', label: 'Assign event organizers', description: 'Delegate event operations to organizers.' },
      { key: 'hackathon.monitor', label: 'Monitor event operations', description: 'View multi-event status, rounds, and judging.' },
    ],
  },
  {
    id: 'financial',
    name: 'Financial management',
    permissions: [
      { key: 'finance.budget.view', label: 'View budgets', description: 'Inspect organization and event budget allocations.' },
      { key: 'finance.expense.manage', label: 'Manage authorized expenses', description: 'Record and categorize expenses for review.' },
      { key: 'finance.invoice.view', label: 'View invoices & billing', description: 'Read organization invoices and plan usage.' },
      { key: 'finance.report.prepare', label: 'Prepare financial reports', description: 'Generate and export authorized financial summaries.' },
    ],
  },
  {
    id: 'members',
    name: 'Member management',
    permissions: [
      { key: 'members.view', label: 'View members & staff', description: 'Inspect member directory and role assignments.' },
      { key: 'members.invite', label: 'Invite members & staff', description: 'Create pending member and staff invitations.' },
      { key: 'members.approve_request', label: 'Review membership requests', description: 'Approve or reject incoming join requests.' },
      { key: 'members.manage', label: 'Manage memberships', description: 'Update member statuses and staff records.' },
    ],
  },
  {
    id: 'communication',
    name: 'Communication',
    permissions: [
      { key: 'comms.view', label: 'View communication history', description: 'Read organization announcements and logs.' },
      { key: 'comms.announce', label: 'Manage announcements', description: 'Draft, schedule, and publish org announcements.' },
      { key: 'comms.notify_staff', label: 'Send staff notifications', description: 'Dispatch authorized updates to staff and organizers.' },
    ],
  },
  {
    id: 'sponsorship',
    name: 'Sponsorship',
    permissions: [
      { key: 'sponsorship.view', label: 'View sponsorship pipeline', description: 'Read packages, enquiries, and partner records.' },
      { key: 'sponsorship.enquiries', label: 'Manage sponsor enquiries', description: 'Contact sponsors and share Owner-approved packages.' },
      { key: 'sponsorship.proposals', label: 'Send approved proposals', description: 'Submit proposals and track negotiations.' },
      { key: 'sponsorship.deliverables', label: 'Coordinate sponsor deliverables', description: 'Track logo placement and promised partner benefits.' },
    ],
  },
  {
    id: 'analytics',
    name: 'Analytics',
    permissions: [
      { key: 'analytics.view', label: 'View analytics', description: 'Access registration, event, and growth dashboards.' },
      { key: 'analytics.generate', label: 'Generate reports', description: 'Build organization performance summaries.' },
      { key: 'analytics.export', label: 'Export authorized reports', description: 'Download CSV and printable report snapshots.' },
    ],
  },
  {
    id: 'documents',
    name: 'Document management',
    permissions: [
      { key: 'documents.view', label: 'View authorized documents', description: 'Read shared org, event, and sponsor files.' },
      { key: 'documents.upload', label: 'Upload documents', description: 'Add new sponsorship, event, or compliance files.' },
      { key: 'documents.manage', label: 'Organize document metadata', description: 'Update categories, versions, and descriptions.' },
    ],
  },
  {
    id: 'resources',
    name: 'Resource management',
    permissions: [
      { key: 'resources.view', label: 'View directories & resources', description: 'Browse mentors, judges, venues, and equipment.' },
      { key: 'resources.manage', label: 'Manage resource inventory', description: 'Add venues, equipment, and volunteer entries.' },
      { key: 'resources.allocate', label: 'Allocate resources to events', description: 'Assign available resources to hackathons.' },
    ],
  },
  {
    id: 'tasks',
    name: 'Tasks & workflows',
    permissions: [
      { key: 'tasks.create', label: 'Create operational tasks', description: 'Create tasks within delegated administrative scope.' },
      { key: 'tasks.assign', label: 'Assign tasks to staff', description: 'Delegate tasks to other authorized staff members.' },
    ],
  },
];

export const ALL_ORG_PERMISSION_KEYS = ORG_PERMISSION_CATEGORIES.flatMap((c) =>
  c.permissions.map((p) => p.key)
);

export const DEFAULT_ROLE_TEMPLATES: {
  id: string;
  name: string;
  description: string;
  permissions: string[];
}[] = [
  {
    id: 'tpl_finance_admin',
    name: 'Finance Admin',
    description: 'View budgets, manage authorized expenses, view invoices, and prepare financial reports.',
    permissions: [
      'finance.budget.view',
      'finance.expense.manage',
      'finance.invoice.view',
      'finance.report.prepare',
      'org.approvals.submit',
    ],
  },
  {
    id: 'tpl_event_admin',
    name: 'Event Management Admin',
    description: 'Create and edit hackathons, assign Event Organizers where authorized, and monitor event operations.',
    permissions: [
      'hackathon.view',
      'hackathon.create',
      'hackathon.edit',
      'hackathon.assign_organizer',
      'hackathon.monitor',
      'resources.view',
      'resources.allocate',
    ],
  },
  {
    id: 'tpl_comms_admin',
    name: 'Communication Admin',
    description: 'Manage organization announcements, send authorized communications, and notify staff.',
    permissions: [
      'comms.view',
      'comms.announce',
      'comms.notify_staff',
      'hackathon.view',
    ],
  },
  {
    id: 'tpl_member_admin',
    name: 'Member Management Admin',
    description: 'Invite members, manage memberships, and maintain organization staff records.',
    permissions: [
      'members.view',
      'members.invite',
      'members.manage',
      'resources.view',
    ],
  },
  {
    id: 'tpl_sponsorship_admin',
    name: 'Sponsorship Admin',
    description: 'Manage sponsor enquiries, send approved proposals, track negotiations, and coordinate deliverables.',
    permissions: [
      'sponsorship.view',
      'sponsorship.enquiries',
      'sponsorship.proposals',
      'sponsorship.deliverables',
      'documents.view',
      'documents.upload',
      'org.approvals.submit',
    ],
  },
  {
    id: 'tpl_analytics_admin',
    name: 'Analytics Admin',
    description: 'View organization analytics, generate reports, and export authorized datasets.',
    permissions: [
      'analytics.view',
      'analytics.generate',
      'analytics.export',
      'hackathon.view',
      'sponsorship.view',
    ],
  },
];

export interface ResolvedOrgAccess {
  role: string | null;
  isOwner: boolean;
  membershipId: string | null;
  assignedRoles: { id: string; name: string; description: string; permissions: string[] }[];
  permissions: Set<string>;
  scopedHackathonIds: string[] | null; // null = org-wide access; string[] = restricted strictly to listed hackathons
}

export function resolveEffectiveOrgPermissions(userId: string, orgId: string): ResolvedOrgAccess {
  const mem = db.data.memberships.find(
    (m) => m.userId === userId && m.organizationId === orgId && m.status === 'active'
  );
  if (!mem) {
    return { role: null, isOwner: false, membershipId: null, assignedRoles: [], permissions: new Set(), scopedHackathonIds: [] };
  }
  if (mem.role === 'super_admin' || mem.role === 'org_owner') {
    return {
      role: mem.role,
      isOwner: true,
      membershipId: mem.id,
      assignedRoles: [],
      permissions: new Set(ALL_ORG_PERMISSION_KEYS),
      scopedHackathonIds: null,
    };
  }
  const perms = new Set<string>(mem.permissions || []);
  const roleIds = new Set<string>(mem.customRoleIds || []);
  if (mem.customRoleId) roleIds.add(mem.customRoleId);

  const assignedRoles: { id: string; name: string; description: string; permissions: string[] }[] = [];
  for (const rid of roleIds) {
    const customRole = db.data.orgCustomRoles.find(
      (r) => r.id === rid && r.organizationId === orgId
    );
    if (customRole) {
      assignedRoles.push({
        id: customRole.id,
        name: customRole.name,
        description: customRole.description,
        permissions: [...customRole.permissions],
      });
      for (const p of customRole.permissions) perms.add(p);
    }
  }
  const scoped =
    Array.isArray(mem.scopedHackathonIds) && mem.scopedHackathonIds.length > 0
      ? mem.scopedHackathonIds
      : null;

  return {
    role: mem.role,
    isOwner: false,
    membershipId: mem.id,
    assignedRoles,
    permissions: perms,
    scopedHackathonIds: scoped,
  };
}

export function canAccessHackathon(access: ResolvedOrgAccess, hackathonId?: string | null): boolean {
  if (access.isOwner || !access.scopedHackathonIds) return true;
  if (!hackathonId) return false;
  return access.scopedHackathonIds.includes(hackathonId);
}

export function requireOwnerOnly(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.auth.role === 'org_owner' || req.auth.role === 'super_admin') {
    next();
    return;
  }
  recordAuditLog({
    organizationId: req.auth.orgId,
    actorId: req.auth.sub,
    actorName: req.currentUser?.name || req.auth.email,
    action: 'security.owner_only_blocked',
    entityType: 'endpoint',
    entityId: req.path,
    details: `Blocked ${req.auth.role} from Owner-only action on ${req.method} ${req.path}.`,
  });
  res.status(403).json({ error: 'Only the Organization Owner can perform this action.' });
}

export function requireOrgPermission(required: string | string[]) {
  const list = Array.isArray(required) ? required : [required];
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.auth.role === 'super_admin' || req.auth.role === 'org_owner') {
      next();
      return;
    }
    const { permissions } = resolveEffectiveOrgPermissions(req.auth.sub, req.auth.orgId);
    const allowed = list.some((key) => permissions.has(key));
    if (allowed) {
      next();
      return;
    }
    res.status(403).json({
      error: `Missing required organization permission (${list.join(' or ')}).`,
    });
  };
}
