import React from 'react';
import {
  OrganizerEventDashboardPage,
  OrganizerMyHackathonsPage,
  OrganizerSetupPage,
} from './OrganizerSwitcherAndDash';
import {
  OrganizerRegistrationsPage,
  OrganizerRoundsPage,
  OrganizerSubmissionsPage,
  OrganizerTeamsPage,
} from './OrganizerParticipationPages';
import {
  OrganizerEvaluationsPage,
  OrganizerJudgesPage,
  OrganizerMentorsPage,
  OrganizerSchedulePage,
} from './OrganizerJudgingPages';
import {
  OrganizerAIAssistantPage,
  OrganizerAssessmentsPage,
  OrganizerCommsPage,
  OrganizerRoomsPage,
} from './OrganizerCollabPages';
import {
  OrganizerAnalyticsPage,
  OrganizerApprovalsPage,
  OrganizerCertificatesPage,
  OrganizerIssuesPage,
  OrganizerNotificationsPage,
  OrganizerProfilePage,
  OrganizerResourcesPage,
  OrganizerSettingsPage,
  OrganizerStaffPage,
} from './OrganizerOpsGovPages';
import {
  AccessDeniedPanel,
  ORGANIZER_MODULE_LABELS,
  type AssignedHackathonSummary,
  type EventPermissionsProfile,
  type OrganizerSection,
} from './organizerTypes';

export type { AssignedHackathonSummary, EventPermissionsProfile, OrganizerSection };

export function OrganizerConsole({
  tab,
  activeHackathonId,
  profile,
  onSelectHackathon,
  onNavigate,
  onSyncPermissions,
}: {
  tab: OrganizerSection;
  activeHackathonId: string;
  profile: EventPermissionsProfile | null;
  onSelectHackathon: (id: string) => void;
  onNavigate: (section: OrganizerSection) => void;
  onSyncPermissions: () => Promise<void>;
}) {
  // Multi-event overview, notifications, and profile work even before selecting a single event
  if (tab === 'hackathons') {
    return (
      <OrganizerMyHackathonsPage
        activeHackathonId={activeHackathonId}
        onSelectHackathon={onSelectHackathon}
        onNavigate={onNavigate}
      />
    );
  }
  if (tab === 'notifications') return <OrganizerNotificationsPage />;
  if (tab === 'profile') return <OrganizerProfilePage onSyncPermissions={onSyncPermissions} />;

  if (!activeHackathonId || !profile || !profile.assigned) {
    return (
      <OrganizerMyHackathonsPage
        activeHackathonId={activeHackathonId}
        onSelectHackathon={onSelectHackathon}
        onNavigate={onNavigate}
      />
    );
  }

  // Enforce per-event module authorization even if a revoked module tab is targeted directly
  if (!profile.allowedModules.includes(tab)) {
    return (
      <AccessDeniedPanel
        moduleLabel={ORGANIZER_MODULE_LABELS[tab] || tab}
        hackathonTitle={profile.hackathon.title}
        onBack={() => onNavigate('dashboard')}
      />
    );
  }

  switch (tab) {
    case 'setup':
      return <OrganizerSetupPage hackathonId={activeHackathonId} />;
    case 'registrations':
      return <OrganizerRegistrationsPage hackathonId={activeHackathonId} />;
    case 'teams':
      return <OrganizerTeamsPage hackathonId={activeHackathonId} />;
    case 'rounds':
      return <OrganizerRoundsPage hackathonId={activeHackathonId} />;
    case 'submissions':
      return <OrganizerSubmissionsPage hackathonId={activeHackathonId} />;
    case 'judges':
      return <OrganizerJudgesPage hackathonId={activeHackathonId} />;
    case 'evaluations':
      return <OrganizerEvaluationsPage hackathonId={activeHackathonId} />;
    case 'mentors':
      return <OrganizerMentorsPage hackathonId={activeHackathonId} />;
    case 'schedule':
      return <OrganizerSchedulePage hackathonId={activeHackathonId} />;
    case 'communications':
      return <OrganizerCommsPage hackathonId={activeHackathonId} />;
    case 'rooms':
      return <OrganizerRoomsPage hackathonId={activeHackathonId} />;
    case 'assessments':
      return <OrganizerAssessmentsPage hackathonId={activeHackathonId} />;
    case 'ai':
      return <OrganizerAIAssistantPage hackathonId={activeHackathonId} hackathonTitle={profile.hackathon.title} />;
    case 'resources':
      return <OrganizerResourcesPage hackathonId={activeHackathonId} />;
    case 'certificates':
      return <OrganizerCertificatesPage hackathonId={activeHackathonId} />;
    case 'analytics':
      return <OrganizerAnalyticsPage hackathonId={activeHackathonId} />;
    case 'issues':
      return <OrganizerIssuesPage hackathonId={activeHackathonId} />;
    case 'approvals':
      return <OrganizerApprovalsPage hackathonId={activeHackathonId} />;
    case 'staff':
      return <OrganizerStaffPage hackathonId={activeHackathonId} />;
    case 'settings':
      return <OrganizerSettingsPage hackathonId={activeHackathonId} />;
    case 'dashboard':
    default:
      return (
        <OrganizerEventDashboardPage
          hackathonId={activeHackathonId}
          profile={profile}
          onNavigate={onNavigate}
          onSyncPermissions={onSyncPermissions}
        />
      );
  }
}
