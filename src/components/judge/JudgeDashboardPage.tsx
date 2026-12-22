import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bell, Calendar, Clock, Gavel, Megaphone, Radio } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { Button, EmptyState, MetaLine, MetricBlock, SkeletonRows, StatusText, Surface } from '../ui';
import type { JudgeSection } from './judgeTypes';

interface DashboardData {
  judge: { id: string; name: string; title: string; availability: string; maxAssignments: number };
  metrics: {
    totalAssignedHackathons: number;
    activeHackathons: number;
    assignedProjects: number;
    pendingEvaluations: number;
    completedEvaluations: number;
    upcomingPresentations: number;
    activePresentations: number;
    waitingTeams: number;
    individualAssignments: number;
    panelAssignments: number;
    pendingPanelDiscussions: number;
    workloadCapacity: number;
  };
  deadlines: { id: string; teamId: string; teamName: string; hackathonTitle: string; deadline: string; completed: boolean }[];
  schedule: {
    teamId: string;
    teamName: string;
    projectTitle: string;
    hackathonId: string;
    hackathonTitle: string;
    roomId: string | null;
    roomLabel: string;
    slot: string | null;
    status: string;
    evalStatus: string;
    judgingMode: 'individual' | 'panel';
  }[];
  pendingActions: {
    id: string;
    title: string;
    subtitle: string;
    priority: 'urgent' | 'high' | 'normal';
    targetTab: string;
    teamId?: string;
    hackathonId?: string;
  }[];
  continueJudging: {
    teamId: string;
    hackathonId: string;
    teamName: string;
    projectTitle: string;
    reason: string;
  } | null;
  progressByHackathon: {
    hackathonId: string;
    title: string;
    status: string;
    assigned: number;
    completed: number;
    pct: number;
    rounds: { id: string; name: string; status: string; assigned: number; completed: number; pct: number }[];
  }[];
  announcements: { id: string; title: string; body: string; createdAt: string }[];
  notifications: { id: string; title: string; body: string; category: string; createdAt: string }[];
  recentActivities: { id: string; action: string; details: string; createdAt: string }[];
  aiConfigured: boolean;
}

export function JudgeDashboardPage({
  hackathonId,
  onNavigate,
  onOpenProject,
}: {
  hackathonId?: string;
  onNavigate: (tab: JudgeSection) => void;
  onOpenProject: (teamId: string) => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
      const res = await apiRequest<DashboardData>(`/judge/dashboard${qs}`);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={6} />;
  if (!data) {
    return (
      <EmptyState
        title="Unable to load judging command center"
        description="Verify your judge account has an active organization assignment."
      />
    );
  }

  const m = data.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Judging Command Center
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            {data.judge.name} · {data.judge.title} · Workload {m.assignedProjects}/{m.workloadCapacity}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => onNavigate('queue')}>
            <Radio className="w-3.5 h-3.5" /> Presentation Queue
          </Button>
          <Button size="sm" variant="primary" onClick={() => onNavigate('rooms')}>
            Open Live Room
          </Button>
        </div>
      </div>

      {/* Continue Judging Banner */}
      {data.continueJudging && (
        <Surface className="p-4 border border-[#3B82F6]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#2563EB] dark:text-[#93C5FD]">
              Continue Judging
            </p>
            <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              {data.continueJudging.projectTitle} — {data.continueJudging.teamName}
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{data.continueJudging.reason}</p>
          </div>
          <Button
            size="sm"
            variant="primary"
            onClick={() => onOpenProject(data.continueJudging!.teamId)}
          >
            Resume Evaluation <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </Surface>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricBlock
          label="Assigned Hackathons"
          value={m.totalAssignedHackathons}
          note={`${m.activeHackathons} active workspaces`}
        />
        <MetricBlock
          label="Assigned Projects"
          value={m.assignedProjects}
          note={`${m.individualAssignments} individual · ${m.panelAssignments} panel`}
        />
        <MetricBlock
          label="Evaluations"
          value={`${m.completedEvaluations}/${m.assignedProjects}`}
          note={`${m.pendingEvaluations} pending · ${m.pendingPanelDiscussions} panel reviews`}
        />
        <MetricBlock
          label="Live Presentations"
          value={m.activePresentations}
          note={`${m.waitingTeams} waiting · ${m.upcomingPresentations} upcoming`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Today's Judging Schedule */}
        <Surface className="lg:col-span-7 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#2563EB]" /> Today&apos;s Judging Schedule
            </h3>
            <Button size="sm" variant="ghost" onClick={() => onNavigate('schedule')}>
              Full schedule
            </Button>
          </div>
          {data.schedule.length === 0 ? (
            <p className="text-xs text-[#64748B]">No presentation sessions are queued in your assigned rooms yet.</p>
          ) : (
            <div className="divide-y glass-divider text-xs">
              {data.schedule.map((s) => (
                <div key={s.teamId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{s.teamName}</span>
                      <StatusText status={s.status} />
                      <span className="text-[10px] font-medium text-[#64748B] capitalize">{s.judgingMode}</span>
                    </div>
                    <p className="text-[#475569] dark:text-[#94A3B8] truncate">{s.projectTitle}</p>
                    <MetaLine items={[s.roomLabel, s.slot ? formatDateTime(s.slot) : 'Unscheduled', `Eval: ${s.evalStatus}`]} />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {['invited', 'presenting'].includes(s.status) ? (
                      <Button size="sm" variant="primary" onClick={() => onNavigate('rooms')}>
                        Join Room
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => onOpenProject(s.teamId)}>
                        Review
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>

        {/* Pending Actions */}
        <Surface className="lg:col-span-5 p-5 space-y-3">
          <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Gavel className="w-4 h-4 text-[#14B8A6]" /> Pending Actions
          </h3>
          {data.pendingActions.length === 0 ? (
            <p className="text-xs text-[#64748B]">All assigned evaluations and reviews are up to date.</p>
          ) : (
            <div className="space-y-2">
              {data.pendingActions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() =>
                    act.teamId && act.targetTab === 'projects'
                      ? onOpenProject(act.teamId)
                      : onNavigate(act.targetTab as JudgeSection)
                  }
                  className="w-full text-left p-3 rounded-xl glass-subtle hover:bg-white/75 dark:hover:bg-white/10 transition-all cursor-pointer flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{act.title}</p>
                    <p className="text-[11px] text-[#64748B] truncate">{act.subtitle}</p>
                  </div>
                  <StatusText status={act.priority === 'urgent' ? 'live' : act.priority === 'high' ? 'pending' : 'scheduled'} />
                </button>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Judging Progress & Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Surface className="lg:col-span-7 p-5 space-y-4">
          <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Judging Progress by Hackathon & Round
          </h3>
          {data.progressByHackathon.map((hk) => (
            <div key={hk.hackathonId} className="space-y-2 pb-3 border-b last:border-b-0 glass-divider">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{hk.title}</span>
                <span className="font-mono tabular-nums text-[#2563EB] dark:text-[#93C5FD]">
                  {hk.completed}/{hk.assigned} ({hk.pct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200/70 dark:bg-white/10 overflow-hidden">
                <div className="h-full bg-[#2563EB] transition-all" style={{ width: `${hk.pct}%` }} />
              </div>
              {hk.rounds.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {hk.rounds.map((r) => (
                    <div key={r.id} className="p-2.5 rounded-xl glass-subtle text-[11px] flex items-center justify-between">
                      <span className="truncate font-medium">{r.name}</span>
                      <span className="font-mono tabular-nums text-[#64748B] shrink-0 ml-2">
                        {r.completed}/{r.assigned}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </Surface>

        <Surface className="lg:col-span-5 p-5 space-y-3">
          <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#F59E0B]" /> Evaluation Deadlines
          </h3>
          {data.deadlines.length === 0 ? (
            <p className="text-xs text-[#64748B]">No deadlines set yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.deadlines.slice(0, 5).map((d) => (
                <div key={d.id} className="p-2.5 rounded-xl glass-subtle flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{d.teamName}</p>
                    <p className="text-[11px] text-[#64748B] truncate">{formatDateTime(d.deadline)}</p>
                  </div>
                  <StatusText status={d.completed ? 'completed' : 'pending'} />
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Announcements, Notifications & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Surface className="p-5 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8] flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5 text-[#2563EB]" /> Judge Announcements
          </h3>
          {data.announcements.length === 0 ? (
            <p className="text-xs text-[#64748B]">No new organizer announcements.</p>
          ) : (
            data.announcements.map((a) => (
              <div key={a.id} className="p-2.5 rounded-xl glass-subtle text-xs space-y-0.5">
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</p>
                <p className="text-[#475569] dark:text-[#94A3B8] line-clamp-2">{a.body}</p>
              </div>
            ))
          )}
        </Surface>

        <Surface className="p-5 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8] flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-[#14B8A6]" /> Notifications
          </h3>
          {data.notifications.length === 0 ? (
            <p className="text-xs text-[#64748B]">You have no unread alerts.</p>
          ) : (
            data.notifications.slice(0, 4).map((n) => (
              <div key={n.id} className="p-2.5 rounded-xl glass-subtle text-xs space-y-0.5">
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{n.title}</p>
                <p className="text-[11px] text-[#64748B] line-clamp-2">{n.body}</p>
              </div>
            ))
          )}
        </Surface>

        <Surface className="p-5 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8]">
            Recent Activities
          </h3>
          {data.recentActivities.length === 0 ? (
            <p className="text-xs text-[#64748B]">Activity history will record here as you review projects.</p>
          ) : (
            data.recentActivities.slice(0, 4).map((act) => (
              <div key={act.id} className="text-xs border-b last:border-b-0 glass-divider pb-2 last:pb-0">
                <p className="text-[#0F172A] dark:text-[#F8FAFC] line-clamp-2">{act.details}</p>
                <p className="text-[10px] text-[#64748B] mt-0.5">{formatDateTime(act.createdAt)}</p>
              </div>
            ))
          )}
        </Surface>
      </div>
    </div>
  );
}
