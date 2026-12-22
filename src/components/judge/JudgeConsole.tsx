import React, { useState } from 'react';
import type { JudgeHackathonSummary, JudgeSection } from './judgeTypes';
import { JudgeDashboardPage } from './JudgeDashboardPage';
import { JudgeHackathonsPage } from './JudgeHackathonsPage';
import { JudgeEvaluationCenter } from './JudgeEvaluationCenter';
import { JudgeLiveRoomPage } from './JudgeLiveRoomPage';
import { JudgeMyEvaluationsPage, JudgePanelPage } from './JudgeEvaluationsAndPanel';
import { JudgeAIIntelligencePage } from './JudgeAIIntelligencePage';
import { JudgeAnalyticsPage, JudgeSchedulePage } from './JudgeScheduleAndAnalytics';
import {
  JudgeCommunicationsPage,
  JudgeIntegrityPage,
  JudgeProfilePage,
} from './JudgeIntegrityCommsProfile';

export function JudgeConsole({
  tab,
  activeHackathonId,
  hackathons,
  onSelectHackathon,
  onNavigate,
}: {
  tab: JudgeSection;
  activeHackathonId: string;
  hackathons: JudgeHackathonSummary[];
  onSelectHackathon: (id: string) => void;
  onNavigate: (tab: JudgeSection) => void;
}) {
  const [focusedTeamId, setFocusedTeamId] = useState<string>('');
  const scopedHk = activeHackathonId || undefined;

  const openProject = (teamId: string) => {
    setFocusedTeamId(teamId);
    onNavigate('projects');
  };

  const openPanel = (teamId: string) => {
    setFocusedTeamId(teamId);
    onNavigate('panel');
  };

  const openAI = (teamId: string) => {
    setFocusedTeamId(teamId);
    onNavigate('ai');
  };

  switch (tab) {
    case 'hackathons':
      return (
        <JudgeHackathonsPage
          hackathons={hackathons}
          activeHackathonId={activeHackathonId}
          onSelectHackathon={onSelectHackathon}
          onNavigate={onNavigate}
        />
      );
    case 'projects':
      return (
        <JudgeEvaluationCenter
          hackathonId={scopedHk}
          initialTeamId={focusedTeamId}
          onClearInitialTeam={() => setFocusedTeamId('')}
          onOpenPanel={openPanel}
          onOpenAI={openAI}
        />
      );
    case 'rooms':
      return <JudgeLiveRoomPage mode="rooms" hackathonId={scopedHk} onOpenProject={openProject} />;
    case 'queue':
      return <JudgeLiveRoomPage mode="queue" hackathonId={scopedHk} onOpenProject={openProject} />;
    case 'evaluations':
      return <JudgeMyEvaluationsPage hackathonId={scopedHk} onOpenProject={openProject} />;
    case 'panel':
      return <JudgePanelPage hackathonId={scopedHk} initialTeamId={focusedTeamId} />;
    case 'schedule':
      return <JudgeSchedulePage onNavigate={onNavigate} onOpenProject={openProject} />;
    case 'ai':
      return <JudgeAIIntelligencePage hackathonId={scopedHk} initialTeamId={focusedTeamId} />;
    case 'analytics':
      return <JudgeAnalyticsPage hackathonId={scopedHk} />;
    case 'integrity':
      return <JudgeIntegrityPage />;
    case 'communications':
      return <JudgeCommunicationsPage hackathonId={scopedHk} />;
    case 'profile':
      return <JudgeProfilePage />;
    case 'dashboard':
    default:
      return (
        <JudgeDashboardPage
          hackathonId={scopedHk}
          onNavigate={onNavigate}
          onOpenProject={openProject}
        />
      );
  }
}
