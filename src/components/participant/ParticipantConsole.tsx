import React from 'react';
import { ParticipantDashboardPage } from './ParticipantDashboardPage';
import { ParticipantDiscoverPage } from './ParticipantDiscoverPage';
import { ParticipantMyHackathonsPage } from './ParticipantMyHackathonsPage';
import { ParticipantEventWorkspace } from './ParticipantEventWorkspace';
import { ParticipantMentorshipHub } from './ParticipantMentorshipHub';
import {
  ParticipantAIAssistantPage,
  ParticipantAchievementsPage,
  ParticipantCodingPage,
  ParticipantNotificationsPage,
  ParticipantPortfolioPage,
  ParticipantProfilePage,
} from './ParticipantPortfolioAndProfile';
import type {
  EventCapabilities,
  GlobalCapabilities,
  MyHackathonSummary,
  ParticipantSection,
  WorkspaceModuleId,
} from './participantTypes';

export type {
  ParticipantSection,
  WorkspaceModuleId,
  MyHackathonSummary,
  EventCapabilities,
  GlobalCapabilities,
};

export function ParticipantConsole({
  tab,
  activeHackathonId,
  hackathons,
  workspaceModule,
  onSelectModule,
  onOpenWorkspace,
  onRefreshList,
  onNavigate,
}: {
  tab: ParticipantSection;
  activeHackathonId: string;
  hackathons: MyHackathonSummary[];
  workspaceModule: WorkspaceModuleId;
  onSelectModule: (m: WorkspaceModuleId) => void;
  onOpenWorkspace: (hackathonId: string, module?: WorkspaceModuleId) => void;
  onRefreshList: () => void;
  onNavigate: (tab: ParticipantSection) => void;
}) {
  switch (tab) {
    case 'overview':
      return (
        <ParticipantDashboardPage
          onOpenWorkspace={onOpenWorkspace}
          onNavigate={onNavigate}
        />
      );
    case 'discover':
      return (
        <ParticipantDiscoverPage
          onOpenWorkspace={(id) => {
            onRefreshList();
            onOpenWorkspace(id, 'overview');
          }}
        />
      );
    case 'hackathons':
      return (
        <ParticipantMyHackathonsPage
          onOpenWorkspace={(id, mod) => onOpenWorkspace(id, mod || 'overview')}
          onNavigate={onNavigate}
        />
      );
    case 'workspace':
      return (
        <ParticipantEventWorkspace
          hackathonId={activeHackathonId}
          hackathons={hackathons}
          moduleId={workspaceModule}
          onSelectModule={onSelectModule}
          onSelectHackathon={(id) => onOpenWorkspace(id, workspaceModule)}
          onRefreshList={onRefreshList}
          onGoDiscover={() => onNavigate('discover')}
          onOpenMentorshipHub={() => onNavigate('mentorship')}
        />
      );
    case 'mentorship':
      return (
        <ParticipantMentorshipHub
          initialHackathonId={activeHackathonId || undefined}
          onOpenWorkspace={(id) => onOpenWorkspace(id, 'overview')}
        />
      );
    case 'ai':
      return (
        <ParticipantAIAssistantPage
          hackathons={hackathons}
          defaultHackathonId={activeHackathonId}
        />
      );
    case 'coding':
      return <ParticipantCodingPage />;
    case 'portfolio':
      return <ParticipantPortfolioPage />;
    case 'achievements':
      return <ParticipantAchievementsPage />;
    case 'notifications':
      return <ParticipantNotificationsPage />;
    case 'profile':
      return <ParticipantProfilePage />;
    default:
      return (
        <ParticipantDashboardPage
          onOpenWorkspace={onOpenWorkspace}
          onNavigate={onNavigate}
        />
      );
  }
}
