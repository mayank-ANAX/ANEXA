import React from 'react';
import { ShieldOff } from 'lucide-react';
import { Button, Surface } from '../ui';
import { getAuthToken } from '../../lib/api';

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

export interface AssignedHackathonSummary {
  id: string;
  title: string;
  status: string;
  mode: string;
}

export interface EventPermissionsProfile {
  organization: { id: string; name: string; type: string } | null;
  hackathon: {
    id: string;
    title: string;
    status: string;
    mode: string;
    startDate: string;
    endDate: string;
  };
  assigned: boolean;
  isOrgOwner: boolean;
  preset: string;
  presetName: string;
  responsibilities: string;
  permissions: string[];
  allowedModules: OrganizerSection[];
  requireResultApproval: boolean;
  updatedAt: string;
}

export const ORGANIZER_MODULE_LABELS: Record<OrganizerSection, string> = {
  dashboard: 'Event Command Center',
  hackathons: 'My Hackathons & Workload',
  setup: 'Hackathon Setup',
  registrations: 'Registration Management',
  teams: 'Team Management',
  rounds: 'Round Management',
  submissions: 'Submission Management',
  judges: 'Judge Management',
  evaluations: 'Evaluation & Results',
  mentors: 'Mentor Management',
  schedule: 'Schedule & Timeline',
  communications: 'Communication Center',
  rooms: 'Virtual Hackathon Rooms',
  assessments: 'Live Coding Assessment',
  ai: 'AI Event Assistant',
  resources: 'Event Resources & Ops',
  certificates: 'Certificates & Rewards',
  analytics: 'Analytics & Reports',
  issues: 'Issues & Support',
  approvals: 'Event Approval Center',
  staff: 'Event Staff Management',
  settings: 'Event Settings',
  notifications: 'Notifications',
  profile: 'Profile & Settings',
};

export function AccessDeniedPanel({
  moduleLabel,
  hackathonTitle,
  detail,
  onBack,
}: {
  moduleLabel: string;
  hackathonTitle?: string;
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
            `Your current permissions for ${hackathonTitle ? `"${hackathonTitle}"` : 'this hackathon'} do not include ${moduleLabel}. Ask your Organization Owner or authorized Admin to update your event assignment.`}
        </p>
      </div>
      {onBack && (
        <Button variant="secondary" size="sm" onClick={onBack}>
          Back to Event Dashboard
        </Button>
      )}
    </Surface>
  );
}

export async function downloadEventCsv(path: string, filename: string): Promise<void> {
  const token = getAuthToken();
  const res = await fetch(`/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Export failed.' }));
    throw new Error(err.error || 'Export failed.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
