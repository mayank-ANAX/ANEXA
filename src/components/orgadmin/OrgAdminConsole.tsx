import React from 'react';
import {
  AdminHackathonsPage,
  AdminDashboardPage,
  AdminMembersPage,
  AdminSponsorsPage,
} from './OrgAdminCorePages';
import {
  AdminApprovalsPage,
  AdminCommsPage,
  AdminFinancePage,
  AdminResourcesPage,
  AdminTasksPage,
} from './OrgAdminOpsPages';
import {
  AdminAIAssistantPage,
  AdminAnalyticsPage,
  AdminDocumentsPage,
  AdminNotificationsPage,
  AdminProfilePage,
} from './OrgAdminInsightsPages';
import {
  AccessDeniedPanel,
  type AdminPermissionsProfile,
  type OrgAdminSection,
} from './orgAdminTypes';

export type { AdminPermissionsProfile, OrgAdminSection };

const LABELS: Record<OrgAdminSection, string> = {
  dashboard: 'Dashboard',
  members: 'Member Management',
  hackathons: 'Hackathon Administration',
  sponsors: 'Sponsorship Management',
  finance: 'Finance & Expenses',
  communications: 'Communication Center',
  tasks: 'Tasks & Workflows',
  approvals: 'Approval Requests',
  resources: 'Resource Management',
  documents: 'Documents & Files',
  analytics: 'Analytics & Reports',
  ai: 'AI Admin Assistant',
  notifications: 'Notifications',
  profile: 'Admin Profile & Settings',
};

export function OrgAdminConsole({
  tab,
  profile,
  onNavigate,
  onSyncPermissions,
}: {
  tab: OrgAdminSection;
  profile: AdminPermissionsProfile;
  onNavigate: (section: OrgAdminSection) => void;
  onSyncPermissions: () => Promise<void>;
}) {
  // Enforce module authorization even if a revoked/unauthorized tab is targeted directly
  if (!profile.allowedModules.includes(tab)) {
    return (
      <AccessDeniedPanel
        moduleLabel={LABELS[tab] || tab}
        onBack={() => onNavigate('dashboard')}
      />
    );
  }

  switch (tab) {
    case 'members':
      return <AdminMembersPage />;
    case 'hackathons':
      return <AdminHackathonsPage />;
    case 'sponsors':
      return <AdminSponsorsPage onNavigate={onNavigate} />;
    case 'finance':
      return <AdminFinancePage />;
    case 'communications':
      return <AdminCommsPage />;
    case 'tasks':
      return <AdminTasksPage />;
    case 'approvals':
      return <AdminApprovalsPage />;
    case 'resources':
      return <AdminResourcesPage />;
    case 'documents':
      return <AdminDocumentsPage />;
    case 'analytics':
      return <AdminAnalyticsPage />;
    case 'ai':
      return <AdminAIAssistantPage />;
    case 'notifications':
      return <AdminNotificationsPage />;
    case 'profile':
      return <AdminProfilePage onSyncPermissions={onSyncPermissions} />;
    case 'dashboard':
    default:
      return (
        <AdminDashboardPage
          profile={profile}
          onNavigate={onNavigate}
          onSyncPermissions={onSyncPermissions}
        />
      );
  }
}
