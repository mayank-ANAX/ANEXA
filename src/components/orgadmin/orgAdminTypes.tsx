import React from 'react';
import { ShieldOff } from 'lucide-react';
import { Button, Surface } from '../ui';

export type OrgAdminSection =
  | 'dashboard'
  | 'members'
  | 'hackathons'
  | 'sponsors'
  | 'finance'
  | 'communications'
  | 'tasks'
  | 'approvals'
  | 'resources'
  | 'documents'
  | 'analytics'
  | 'ai'
  | 'notifications'
  | 'profile';

export interface AdminPermissionsProfile {
  organization: { id: string; name: string; type: string; verificationStatus?: string } | null;
  role: string | null;
  isOwner: boolean;
  assignedRoles: { id: string; name: string; description: string; permissions: string[] }[];
  permissions: string[];
  allowedModules: OrgAdminSection[];
  scopedHackathonIds: string[] | null;
  scopedHackathons: { id: string; title: string }[] | null;
  categories: {
    id: string;
    name: string;
    permissions: { key: string; label: string; description: string }[];
  }[];
  updatedAt: string;
}

export function hasAdminPerm(profile: AdminPermissionsProfile | null, ...keys: string[]): boolean {
  if (!profile) return false;
  if (profile.isOwner) return true;
  return keys.some((k) => profile.permissions.includes(k));
}

export function AccessDeniedPanel({
  moduleLabel,
  detail,
  onBack,
}: {
  moduleLabel: string;
  detail?: string;
  onBack?: () => void;
}) {
  return (
    <Surface className="p-8 text-center space-y-4 max-w-xl mx-auto mt-6">
      <div className="w-12 h-12 rounded-2xl bg-[#F97373]/14 text-[#DC2626] dark:text-[#FCA5A5] flex items-center justify-center mx-auto">
        <ShieldOff className="w-6 h-6" />
      </div>
      <div className="space-y-1">
        <h2 className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Access Restricted — {moduleLabel}
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
          {detail ||
            'Your current assigned roles do not include permission for this module. Ask your Organization Owner to update your delegated permissions if you need access.'}
        </p>
      </div>
      {onBack && (
        <Button variant="secondary" size="sm" onClick={onBack}>
          Return to Dashboard
        </Button>
      )}
    </Surface>
  );
}
