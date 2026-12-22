import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar as CalendarIcon,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Crown,
  ExternalLink,
  GraduationCap,
  Megaphone,
  Plus,
  Trash2,
  Video,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  MetricBlock,
  Modal,
  SafeBanner,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
} from '../ui';
import {
  EventRoleTag,
  PriorityDot,
  ProgressBar,
  safeHref,
  type EventCapabilities,
  type ParticipantPresentationSnapshot,
  type ParticipantSection,
  type WorkspaceModuleId,
} from './participantTypes';

interface DashboardData {
  presentations?: ParticipantPresentationSnapshot[];
  capabilities?: {
    hasParticipant: boolean;
    hasTeamLeader: boolean;
    hasMentor: boolean;
  };
  teamLeaderSummary?: {
    ledTeamsCount: number;
    pendingJoinRequestsCount: number;
    ledTeams: { id: string; name: string; hackathonId: string; hackathonTitle: string; memberCount: number; status: string }[];
  } | null;
  mentorSummary?: {
    assignedHackathonsCount: number;
    pendingRequestsCount: number;
    acceptedSessionsCount: number;
    completedSessionsCount: number;
    assignedHackathons: { id: string; title: string; status: string; organizationName: string }[];
  } | null;
  metrics: {
    totalRegistered: number;
    activeHackathons: number;
    upcomingDeadlinesCount: number;
    teamMemberships: number;
    teamInvitesCount: number;
    pendingTasksCount: number;
    submissionsCount: number;
    avgProjectProgress: number;
    unreadNotifications: number;
    certificatesCount: number;
  };
  smartPriorities: {
    id: string;
    priority: 'urgent' | 'high' | 'medium';
    category: string;
    title: string;
    description: string;
    hackathonId?: string;
    actionTab: ParticipantSection;
    workspaceModule?: WorkspaceModuleId;
    dueAt?: string;
  }[];
  continueWhereLeftOff: {
    hackathonId: string;
    title: string;
    organizationName: string;
    bannerUrl: string;
    status: string;
    eventRole: 'team_leader' | 'mentor' | 'participant';
    capabilities?: EventCapabilities;
    teamName: string | null;
    currentRound: string;
    projectProgressPct: number;
    nextDeadline: string;
  } | null;
  currentRounds: { id: string; hackathonId: string; hackathonTitle: string; name: string; endTime: string; status: string }[];
  upcomingDeadlines: { id: string; title: string; hackathonId: string; hackathonTitle: string; dueAt: string; type: string }[];
  recentAnnouncements: {
    id: string;
    hackathonId: string;
    hackathonTitle: string;
    title: string;
    body: string;
    priority: string;
    createdAt: string;
    read: boolean;
  }[];
  upcomingSessions: {
    id: string;
    hackathonId: string;
    hackathonTitle: string;
    title: string;
    type: string;
    startTime: string;
    location: string;
    meetingUrl: string;
    hostName: string;
  }[];
  recentActivity: { id: string; title: string; detail: string; category: string; createdAt: string }[];
  calendarEvents: {
    id: string;
    reminderId?: string;
    title: string;
    date: string;
    category: string;
    hackathonId?: string;
    completed: boolean;
  }[];
  recommendedHackathons: {
    id: string;
    title: string;
    tagline: string;
    bannerUrl: string;
    organizationName: string;
    mode: string;
    prizePool: string;
    registrationDeadline: string;
    matchScore: number;
    eligibility: { eligible: boolean; reasons: string[] };
  }[];
  activeWorkspaces: {
    id: string;
    title: string;
    status: string;
    organizationName: string;
    eventRole: 'team_leader' | 'mentor' | 'participant';
    capabilities?: EventCapabilities;
    teamName: string | null;
  }[];
}

export function ParticipantDashboardPage({
  onOpenWorkspace,
  onNavigate,
}: {
  onOpenWorkspace: (hackathonId: string, module?: WorkspaceModuleId) => void;
  onNavigate: (tab: ParticipantSection) => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [calFilter, setCalFilter] = useState<string>('all');
  const [remModal, setRemModal] = useState(false);
  const [remForm, setRemForm] = useState({ title: '', dueAt: '', category: 'task', hackathonId: '' });

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<DashboardData>('/participant/dashboard');
      setData(res);
    } catch (err) {
      notify('Dashboard error', err instanceof Error ? err.message : 'Unable to load dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonRows count={6} />;
  if (!data) return <EmptyState title="Unable to load dashboard" description="Please refresh and try again." />;

  const calItems = data.calendarEvents.filter((e) => calFilter === 'all' || e.category === calFilter);

  const toggleReminder = async (reminderId: string, completed: boolean) => {
    await apiRequest(`/participant/reminders/${reminderId}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed }),
    });
    void load();
  };

  const deleteReminder = async (reminderId: string) => {
    await apiRequest(`/participant/reminders/${reminderId}`, { method: 'DELETE' });
    notify('Reminder removed', 'Calendar updated.', 'info');
    void load();
  };

  const addReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/participant/reminders', {
        method: 'POST',
        body: JSON.stringify({
          title: remForm.title,
          dueAt: new Date(remForm.dueAt).toISOString(),
          category: remForm.category,
          hackathonId: remForm.hackathonId || undefined,
        }),
      });
      setRemModal(false);
      setRemForm({ title: '', dueAt: '', category: 'task', hackathonId: '' });
      notify('Reminder added', 'Added to your dashboard calendar.', 'success');
      void load();
    } catch (err) {
      notify('Could not add reminder', err instanceof Error ? err.message : 'Invalid reminder.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Welcome back, {user?.name.split(' ')[0]}
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Unified workspace across your active hackathons, deadlines, teams, leadership duties, and mentorship assignments.
          </p>
          {data.capabilities && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <EventRoleTag
                role="participant"
                capabilities={{
                  isParticipant: data.capabilities.hasParticipant || (!data.capabilities.hasMentor && !data.capabilities.hasTeamLeader),
                  isTeamLeader: data.capabilities.hasTeamLeader,
                  isMentor: data.capabilities.hasMentor,
                }}
              />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {data.capabilities?.hasMentor && (
            <Button variant="secondary" size="sm" onClick={() => onNavigate('mentorship')}>
              <GraduationCap className="w-3.5 h-3.5" />
              Mentorship Hub
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setRemModal(true)}>
            <Plus className="w-3.5 h-3.5" />
            Add Reminder
          </Button>
          <Button variant="primary" size="sm" onClick={() => onNavigate('discover')}>
            <Compass className="w-3.5 h-3.5" />
            Discover Events
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <MetricBlock
          label="Active Hackathons"
          value={data.metrics.activeHackathons}
          note={`${data.metrics.totalRegistered} total workspace(s)`}
        />
        <MetricBlock
          label="Upcoming Deadlines"
          value={data.metrics.upcomingDeadlinesCount}
          note={`${data.currentRounds.length} active round(s)`}
        />
        <MetricBlock
          label="Teams & Invites"
          value={data.metrics.teamMemberships}
          note={`${data.metrics.teamInvitesCount} pending invite(s)`}
        />
        <MetricBlock
          label="Project Progress"
          value={`${data.metrics.avgProjectProgress}%`}
          note={`${data.metrics.submissionsCount} submission(s) · ${data.metrics.pendingTasksCount} task(s)`}
        />
      </div>

      {/* Live Presentations Strip (shown when team has an assigned judging room) */}
      {data.presentations && data.presentations.length > 0 && (
        <Surface className="p-5 space-y-3 border border-[#3B82F6]/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
                <Video className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                Live Project Presentations
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Real-time judging room queue synced directly with Judge and Event Organizer portals.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.presentations.map((p) => (
              <div key={p.teamId} className="p-3.5 rounded-xl glass-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {p.teamName} — {p.room?.label || 'Judging Room'}
                    </p>
                    <StatusText status={p.presentationStatus} />
                  </div>
                  <MetaLine
                    items={[
                      p.hackathonTitle,
                      ['invited', 'presenting'].includes(p.presentationStatus)
                        ? 'Active now'
                        : p.queuePosition
                        ? `Queue #${p.queuePosition} (${p.teamsAhead} ahead · ~${p.estimatedWaitMinutes}m)`
                        : 'Scheduled',
                    ]}
                  />
                </div>
                <Button
                  variant={p.canJoinLiveMeeting ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => onOpenWorkspace(p.hackathonId, 'rooms')}
                >
                  {p.canJoinLiveMeeting ? 'Join Room' : 'Waiting Room'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </Surface>
      )}

      {/* Dynamic Capability Panels (shown ONLY when authorized) */}
      {(data.teamLeaderSummary || data.mentorSummary) && (
        <div className={`grid grid-cols-1 ${data.teamLeaderSummary && data.mentorSummary ? 'lg:grid-cols-2' : ''} gap-5`}>
          {data.teamLeaderSummary && (
            <Surface className="p-5 space-y-3 border border-[#F59E0B]/25">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24] flex items-center gap-1.5">
                    <Crown className="w-3.5 h-3.5" />
                    Team Leader Capabilities
                  </p>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                    Leading {data.teamLeaderSummary.ledTeamsCount} team(s) · {data.teamLeaderSummary.pendingJoinRequestsCount} pending join request(s)
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const first = data.teamLeaderSummary?.ledTeams[0];
                    if (first) onOpenWorkspace(first.hackathonId, 'team');
                  }}
                >
                  Manage Team
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.teamLeaderSummary.ledTeams.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onOpenWorkspace(t.hackathonId, 'team')}
                    className="p-3 rounded-xl glass-subtle glass-card-hover text-left text-xs cursor-pointer"
                  >
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{t.name}</p>
                    <MetaLine items={[t.hackathonTitle, `${t.memberCount} member(s)`]} />
                  </button>
                ))}
              </div>
            </Surface>
          )}

          {data.mentorSummary && (
            <Surface className="p-5 space-y-3 border border-[#14B8A6]/30">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0F766E] dark:text-[#2DD4BF] flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5" />
                    Mentorship Overview (Assigned)
                  </p>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                    {data.mentorSummary.assignedHackathonsCount} hackathon(s) · {data.mentorSummary.pendingRequestsCount} pending · {data.mentorSummary.acceptedSessionsCount} scheduled
                  </p>
                </div>
                <Button variant="primary" size="sm" onClick={() => onNavigate('mentorship')}>
                  Open Hub
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.mentorSummary.assignedHackathons.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => onOpenWorkspace(h.id, 'mentorship')}
                    className="p-3 rounded-xl glass-subtle glass-card-hover text-left text-xs cursor-pointer"
                  >
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{h.title}</p>
                    <MetaLine items={[h.organizationName, h.status]} />
                  </button>
                ))}
              </div>
            </Surface>
          )}
        </div>
      )}

      {/* Continue Where You Left Off + Smart Priority */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          {data.continueWhereLeftOff ? (
            <Surface className="overflow-hidden">
              <div className="relative h-32">
                <SafeBanner src={data.continueWhereLeftOff.bannerUrl} alt={data.continueWhereLeftOff.title} className="w-full h-32" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/85 via-[#0B1120]/30 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-white/80">Continue Where You Left Off</p>
                    <h3 className="text-sm font-display font-bold text-white leading-snug">{data.continueWhereLeftOff.title}</h3>
                  </div>
                  <EventRoleTag
                    role={data.continueWhereLeftOff.eventRole}
                    capabilities={data.continueWhereLeftOff.capabilities}
                  />
                </div>
              </div>
              <div className="p-5 space-y-3.5">
                <MetaLine items={[data.continueWhereLeftOff.organizationName, data.continueWhereLeftOff.teamName || 'No team yet']} />
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569] dark:text-[#94A3B8]">Current Stage</span>
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] text-right truncate max-w-[60%]">
                      {data.continueWhereLeftOff.currentRound}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#475569] dark:text-[#94A3B8]">Next Deadline</span>
                    <span className="font-medium text-[#B45309] dark:text-[#FBBF24] tabular-nums">
                      {formatDateTime(data.continueWhereLeftOff.nextDeadline)}
                    </span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    <span>Project progress</span>
                    <span className="tabular-nums font-semibold">{data.continueWhereLeftOff.projectProgressPct}%</span>
                  </div>
                  <ProgressBar value={data.continueWhereLeftOff.projectProgressPct} />
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={() => onOpenWorkspace(data.continueWhereLeftOff!.hackathonId, 'overview')}
                >
                  Open Event Workspace
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </Surface>
          ) : (
            <EmptyState
              title="No active hackathon yet"
              description="Discover upcoming hackathons and register to unlock your personal event workspace."
              action={<Button variant="primary" size="sm" onClick={() => onNavigate('discover')}>Browse Hackathons</Button>}
            />
          )}

          {/* Quick Access Workspaces */}
          {data.activeWorkspaces.length > 0 && (
            <Surface className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Active Workspaces</h3>
                <button type="button" onClick={() => onNavigate('hackathons')} className="text-xs text-[#2563EB] dark:text-[#93C5FD] hover:underline cursor-pointer">
                  View all
                </button>
              </div>
              <div className="space-y-2">
                {data.activeWorkspaces.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => onOpenWorkspace(ws.id, 'overview')}
                    className="w-full p-3 rounded-xl glass-subtle glass-card-hover text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{ws.title}</p>
                      <MetaLine items={[ws.organizationName, ws.teamName || 'Solo / Forming']} />
                    </div>
                    <EventRoleTag role={ws.eventRole} capabilities={ws.capabilities} />
                  </button>
                ))}
              </div>
            </Surface>
          )}
        </div>

        {/* Smart Priority Section */}
        <Surface className="lg:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Smart Priority Actions</h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Ranked live from your registrations, invitations, deadlines, and milestones.</p>
            </div>
            <span className="text-xs font-semibold text-[#2563EB] dark:text-[#93C5FD] tabular-nums">
              {data.smartPriorities.length} item(s)
            </span>
          </div>
          {data.smartPriorities.length === 0 ? (
            <EmptyState title="You're all caught up" description="No urgent invites, missed submissions, or pending tasks right now." />
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.smartPriorities.map((item) => (
                <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityDot level={item.priority} />
                      <span className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{item.category}</span>
                      {item.dueAt && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#475569] dark:text-[#94A3B8] tabular-nums">
                          <Clock className="w-3 h-3" />
                          {formatShortDate(item.dueAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{item.title}</p>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-1">{item.description}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      item.hackathonId
                        ? onOpenWorkspace(item.hackathonId, item.workspaceModule || 'overview')
                        : onNavigate(item.actionTab)
                    }
                  >
                    Take Action
                    <ArrowRight className="w-3 h-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Calendar + Sessions + Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Dashboard Calendar */}
        <Surface className="lg:col-span-7 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-[#2563EB] dark:text-[#93C5FD]" />
              <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Schedule & Reminders Calendar</h3>
            </div>
            <div className="flex items-center gap-2">
              <Select value={calFilter} onChange={(e) => setCalFilter(e.target.value)} className="!py-1.5 !text-xs w-36">
                <option value="all">All events</option>
                <option value="deadline">Deadlines</option>
                <option value="round">Rounds</option>
                <option value="workshop">Workshops</option>
                <option value="mentor">Mentor sessions</option>
                <option value="task">Personal tasks</option>
              </Select>
              <Button variant="secondary" size="sm" onClick={() => setRemModal(true)}>
                <Plus className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
          {calItems.length === 0 ? (
            <EmptyState title="No upcoming calendar items" description="Add a personal reminder or register for an event." />
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8 max-h-80 overflow-y-auto hs-scrollbar">
              {calItems.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {ev.reminderId ? (
                      <button
                        type="button"
                        onClick={() => void toggleReminder(ev.reminderId!, !ev.completed)}
                        aria-label="Toggle reminder"
                        className="mt-0.5 text-[#2563EB] cursor-pointer"
                      >
                        {ev.completed ? <CheckCircle2 className="w-4 h-4 text-[#14B8A6]" /> : <Circle className="w-4 h-4" />}
                      </button>
                    ) : (
                      <span className="mt-1.5 w-2 h-2 rounded-full bg-[#3B82F6] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className={`font-medium truncate ${ev.completed ? 'line-through opacity-60' : 'text-[#0F172A] dark:text-[#F8FAFC]'}`}>
                        {ev.title}
                      </p>
                      <MetaLine items={[ev.category.toUpperCase(), formatDateTime(ev.date)]} />
                    </div>
                  </div>
                  {ev.reminderId ? (
                    <button
                      type="button"
                      onClick={() => void deleteReminder(ev.reminderId!)}
                      aria-label="Delete reminder"
                      className="p-1 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : ev.hackathonId ? (
                    <button
                      type="button"
                      onClick={() => onOpenWorkspace(ev.hackathonId!, ev.category === 'mentor' ? 'mentorship' : 'rounds')}
                      className="text-[11px] font-medium text-[#2563EB] dark:text-[#93C5FD] hover:underline shrink-0 cursor-pointer"
                    >
                      Open
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Surface>

        {/* Announcements & Sessions */}
        <div className="lg:col-span-5 space-y-5">
          <Surface className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
              <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Recent Announcements</h3>
            </div>
            {data.recentAnnouncements.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">No announcements yet.</p>
            ) : (
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {data.recentAnnouncements.slice(0, 4).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onOpenWorkspace(a.hackathonId, 'announcements')}
                    className="w-full text-left py-2.5 space-y-0.5 hover:opacity-80 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {!a.read && <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#3B82F6] mr-1.5" />}
                        {a.title}
                      </p>
                      <span className="text-[10px] text-[#64748B] shrink-0">{formatShortDate(a.createdAt)}</span>
                    </div>
                    <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">{a.hackathonTitle}</p>
                  </button>
                ))}
              </div>
            )}
          </Surface>

          <Surface className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-[#2563EB] dark:text-[#93C5FD]" />
              <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Upcoming Sessions & Workshops</h3>
            </div>
            {data.upcomingSessions.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">No sessions scheduled yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.upcomingSessions.slice(0, 4).map((s) => {
                  const url = safeHref(s.meetingUrl);
                  return (
                    <div key={s.id} className="p-3 rounded-xl glass-subtle text-xs flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{s.title}</p>
                        <MetaLine items={[s.hostName, s.location]} />
                      </div>
                      {url && (
                        <a href={url} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] shrink-0" aria-label="Join session">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Surface>
        </div>
      </div>

      {/* Recommended Hackathons + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Surface className="lg:col-span-7 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Recommended For You</h3>
            <button type="button" onClick={() => onNavigate('discover')} className="text-xs text-[#2563EB] dark:text-[#93C5FD] hover:underline cursor-pointer">
              Explore all
            </button>
          </div>
          {data.recommendedHackathons.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">You have registered for all currently open hackathons matching your profile.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {data.recommendedHackathons.map((hk) => (
                <div key={hk.id} className="p-3.5 rounded-xl glass-subtle space-y-2 flex flex-col">
                  <MetaLine items={[hk.organizationName, hk.mode.replace('_', ' ')]} />
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{hk.title}</p>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] line-clamp-2">{hk.tagline}</p>
                  <div className="mt-auto pt-2 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#0D9488] dark:text-[#2DD4BF]">{hk.prizePool.split(' ')[0]}</span>
                    <Button variant="secondary" size="sm" onClick={() => onNavigate('discover')}>View Details</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#475569] dark:text-[#94A3B8]" />
              <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Recent Activity</h3>
            </div>
            <button type="button" onClick={() => onNavigate('notifications')} className="text-xs text-[#2563EB] dark:text-[#93C5FD] hover:underline cursor-pointer">
              Inbox
            </button>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">No recent activity recorded.</p>
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.recentActivity.slice(0, 5).map((act) => (
                <div key={act.id} className="py-2 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">{act.title}</p>
                    <StatusText status={act.category} />
                  </div>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">{act.detail}</p>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      <Modal open={remModal} onClose={() => setRemModal(false)} title="Add Calendar Reminder">
        <form onSubmit={addReminder} className="space-y-4">
          <Input label="Reminder Title" required placeholder="e.g., Freeze demo branch and record pitch" value={remForm.title} onChange={(e) => setRemForm({ ...remForm, title: e.target.value })} />
          <Input label="Date & Time (IST)" required type="datetime-local" value={remForm.dueAt} onChange={(e) => setRemForm({ ...remForm, dueAt: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={remForm.category} onChange={(e) => setRemForm({ ...remForm, category: e.target.value })}>
              <option value="task">Personal Task</option>
              <option value="deadline">Deadline</option>
              <option value="round">Round</option>
              <option value="workshop">Workshop</option>
              <option value="mentor">Mentor Session</option>
            </Select>
            <Select label="Hackathon (Optional)" value={remForm.hackathonId} onChange={(e) => setRemForm({ ...remForm, hackathonId: e.target.value })}>
              <option value="">General</option>
              {data.activeWorkspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>{ws.title}</option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRemModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save Reminder</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
