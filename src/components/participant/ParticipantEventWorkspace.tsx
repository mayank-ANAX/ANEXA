import React, { useEffect } from 'react';
import {
  Award,
  Calendar,
  FileCode2,
  FileText,
  FolderGit2,
  HelpCircle,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { EmptyState, Button } from '../ui';
import {
  EventRoleTag,
  eventRoleSummaryLabel,
  type MyHackathonSummary,
  type WorkspaceModuleId,
} from './participantTypes';
import {
  WorkspaceProjectModule,
  WorkspaceSubmissionsModule,
  WorkspaceTeamModule,
} from './WorkspaceTeamAndProject';
import {
  WorkspaceAnnouncementsModule,
  WorkspaceCertificatesModule,
  WorkspaceLeaderboardModule,
  WorkspaceMentorshipModule,
  WorkspaceOverviewModule,
  WorkspaceResourcesModule,
  WorkspaceRoomsModule,
  WorkspaceRoundsModule,
  WorkspaceSupportModule,
} from './WorkspaceOpsModules';

const MODULE_TABS: { id: WorkspaceModuleId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'rounds', label: 'Rounds', icon: Calendar },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'project', label: 'Project', icon: FolderGit2 },
  { id: 'submissions', label: 'Submissions', icon: FileCode2 },
  { id: 'mentorship', label: 'Mentorship', icon: MessageSquare },
  { id: 'rooms', label: 'Rooms & Presentations', icon: Video },
  { id: 'resources', label: 'Resources', icon: FileText },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'certificates', label: 'Certificates', icon: Award },
  { id: 'support', label: 'Help & Support', icon: HelpCircle },
];

export function ParticipantEventWorkspace({
  hackathonId,
  hackathons,
  moduleId,
  onSelectModule,
  onSelectHackathon,
  onRefreshList,
  onGoDiscover,
  onOpenMentorshipHub,
}: {
  hackathonId: string;
  hackathons: MyHackathonSummary[];
  moduleId: WorkspaceModuleId;
  onSelectModule: (m: WorkspaceModuleId) => void;
  onSelectHackathon: (id: string) => void;
  onRefreshList: () => void;
  onGoDiscover: () => void;
  onOpenMentorshipHub?: () => void;
}) {
  const active = hackathons.find((h) => h.hackathonId === hackathonId) || hackathons[0];
  const isMentorOnly = Boolean(active?.capabilities?.isMentor && !active?.capabilities?.isParticipant);

  const visibleTabs = isMentorOnly
    ? MODULE_TABS.filter((t) =>
        ['overview', 'announcements', 'rounds', 'mentorship', 'rooms', 'resources', 'leaderboard', 'support'].includes(t.id)
      )
    : MODULE_TABS;

  const effectiveModuleId: WorkspaceModuleId = visibleTabs.some((t) => t.id === moduleId) ? moduleId : 'overview';

  useEffect(() => {
    if (!active) return;
    void apiRequest(`/participant/my-hackathons/${active.hackathonId}/touch`, { method: 'POST' }).catch(() => {});
  }, [active?.hackathonId]);

  if (!active) {
    return (
      <EmptyState
        title="No hackathon workspace selected"
        description="Register for a hackathon or accept a mentor assignment to unlock your event workspace."
        action={<Button variant="primary" size="sm" onClick={onGoDiscover}>Discover Hackathons</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">{active.title}</h2>
            <EventRoleTag role={active.eventRole} capabilities={active.capabilities} />
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            {active.organizationName} · Isolated workspace (
            {isMentorOnly
              ? 'Authorized Mentor Access'
              : active.team
              ? `Team: ${active.team.name}`
              : 'No team assigned yet'}
            )
          </p>
        </div>
        {hackathons.length > 1 && (
          <select
            aria-label="Switch active hackathon workspace"
            value={active.hackathonId}
            onChange={(e) => onSelectHackathon(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9] max-w-xs"
          >
            {hackathons.map((h) => (
              <option key={h.hackathonId} value={h.hackathonId}>
                {h.title} ({eventRoleSummaryLabel(h.eventRole, h.capabilities)})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Horizontal Module Navigation */}
      <div className="flex items-center gap-1 p-1 rounded-2xl glass-subtle overflow-x-auto hs-scrollbar">
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          const isActive = effectiveModuleId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectModule(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'glass-btn-primary text-white'
                  : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-white/50 dark:hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Isolated Module Body (keyed by hackathonId to prevent stale cross-event state) */}
      <div key={active.hackathonId}>
        {effectiveModuleId === 'overview' && (
          <WorkspaceOverviewModule hackathonId={active.hackathonId} onSelectModule={onSelectModule} />
        )}
        {effectiveModuleId === 'announcements' && <WorkspaceAnnouncementsModule hackathonId={active.hackathonId} />}
        {effectiveModuleId === 'rounds' && <WorkspaceRoundsModule hackathonId={active.hackathonId} />}
        {effectiveModuleId === 'team' && (
          <WorkspaceTeamModule
            hackathonId={active.hackathonId}
            onRoleChanged={onRefreshList}
            onOpenPresentations={() => onSelectModule('rooms')}
          />
        )}
        {effectiveModuleId === 'project' && (
          <WorkspaceProjectModule hackathonId={active.hackathonId} onGoTeam={() => onSelectModule('team')} />
        )}
        {effectiveModuleId === 'submissions' && (
          <WorkspaceSubmissionsModule
            hackathonId={active.hackathonId}
            onGoTeam={() => onSelectModule('team')}
            onOpenPresentations={() => onSelectModule('rooms')}
          />
        )}
        {effectiveModuleId === 'mentorship' && (
          <WorkspaceMentorshipModule
            hackathonId={active.hackathonId}
            onGoTeam={() => onSelectModule('team')}
            onOpenMentorshipHub={onOpenMentorshipHub}
          />
        )}
        {effectiveModuleId === 'rooms' && <WorkspaceRoomsModule hackathonId={active.hackathonId} />}
        {effectiveModuleId === 'resources' && <WorkspaceResourcesModule hackathonId={active.hackathonId} />}
        {effectiveModuleId === 'leaderboard' && <WorkspaceLeaderboardModule hackathonId={active.hackathonId} />}
        {effectiveModuleId === 'certificates' && <WorkspaceCertificatesModule hackathonId={active.hackathonId} />}
        {effectiveModuleId === 'support' && <WorkspaceSupportModule hackathonId={active.hackathonId} />}
      </div>
    </div>
  );
}
