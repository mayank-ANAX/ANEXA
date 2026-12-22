import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Calendar, Clock } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { Button, EmptyState, MetaLine, MetricBlock, SegmentedTabs, SkeletonRows, StatusText, Surface } from '../ui';
import type { JudgeSection } from './judgeTypes';

interface ScheduleRow {
  id: string;
  teamId: string;
  teamName: string;
  projectTitle: string;
  hackathonId: string;
  hackathonTitle: string;
  roundName: string;
  roomId: string | null;
  roomLabel: string;
  sessionTime: string | null;
  deadline: string | null;
  status: string;
  evalStatus: string;
  panelMembers: string[];
}

export function JudgeSchedulePage({
  onNavigate,
  onOpenProject,
}: {
  onNavigate: (tab: JudgeSection) => void;
  onOpenProject: (teamId: string) => void;
}) {
  const [items, setItems] = useState<ScheduleRow[]>([]);
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await apiRequest<{ schedule: ScheduleRow[] }>('/judge/schedule');
        setItems(res.schedule);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  if (loading) return <SkeletonRows count={4} />;

  const byDay: Record<string, ScheduleRow[]> = {};
  for (const row of items) {
    const dayKey = row.sessionTime
      ? new Date(row.sessionTime).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
      : 'Unscheduled';
    if (!byDay[dayKey]) byDay[dayKey] = [];
    byDay[dayKey].push(row);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Judging Schedule</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Assigned presentation slots, room assignments, panel members, and evaluation deadlines (IST).
          </p>
        </div>
        <SegmentedTabs
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: 'List View' },
            { value: 'calendar', label: 'Day Grid' },
          ]}
        />
      </div>

      {items.length === 0 ? (
        <EmptyState title="No sessions scheduled" description="Your assigned presentation slots and deadlines will appear here." />
      ) : view === 'list' ? (
        <Surface className="divide-y glass-divider">
          {items.map((row) => (
            <div key={row.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {row.projectTitle} — {row.teamName}
                  </span>
                  <StatusText status={row.status} />
                </div>
                <MetaLine
                  items={[
                    row.hackathonTitle,
                    row.roundName,
                    row.roomLabel,
                    row.panelMembers.length > 1 ? `Panel (${row.panelMembers.join(', ')})` : 'Individual',
                  ]}
                />
                <div className="flex flex-wrap gap-3 text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Slot: {row.sessionTime ? formatDateTime(row.sessionTime) : 'TBD'}
                  </span>
                  {row.deadline && <span>Eval deadline: {formatDateTime(row.deadline)}</span>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {['invited', 'presenting'].includes(row.status) ? (
                  <Button size="sm" variant="primary" onClick={() => onNavigate('rooms')}>Join Room</Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => onOpenProject(row.teamId)}>Open Project</Button>
                )}
              </div>
            </div>
          ))}
        </Surface>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Object.entries(byDay).map(([day, rows]) => (
            <Surface key={day} className="p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#2563EB] dark:text-[#93C5FD]">{day}</h3>
              <div className="space-y-2">
                {rows.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onOpenProject(r.teamId)}
                    className="w-full text-left p-2.5 rounded-xl glass-subtle hover:bg-white/75 dark:hover:bg-white/10 transition-all cursor-pointer space-y-0.5"
                  >
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{r.teamName}</p>
                    <p className="text-[11px] text-[#64748B] truncate">{r.roomLabel}</p>
                    <StatusText status={r.status} />
                  </button>
                ))}
              </div>
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}

interface AnalyticsDTO {
  summary: {
    assignedProjects: number;
    completedEvaluations: number;
    pendingEvaluations: number;
    completionRatePct: number;
    averageScoreGiven: number;
    individualCount: number;
    panelCount: number;
    presentationAttended: number;
    workloadCapacity: number;
    upcomingDeadlines: number;
  };
  byTrack: { track: string; assigned: number; completed: number }[];
  history: {
    id: string;
    teamName: string;
    hackathonTitle: string;
    judgingMode: string;
    weightedTotal: number;
    locked: boolean;
    submittedAt: string;
  }[];
}

export function JudgeAnalyticsPage({ hackathonId }: { hackathonId?: string }) {
  const [data, setData] = useState<AnalyticsDTO | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
        const res = await apiRequest<AnalyticsDTO>(`/judge/analytics${qs}`);
        setData(res);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [hackathonId]);

  if (loading) return <SkeletonRows count={5} />;
  if (!data) return <EmptyState title="Analytics unavailable" description="No judge assignment metrics found." />;

  const s = data.summary;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Analytics & Judging History
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Private personal judging metrics — kept strictly separate from organization-wide analytics and unpublished rankings.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricBlock label="Completion Rate" value={`${s.completionRatePct}%`} note={`${s.completedEvaluations}/${s.assignedProjects} projects`} />
        <MetricBlock label="Avg Weighted Score" value={s.averageScoreGiven} note="Across submitted reviews" />
        <MetricBlock label="Workload Split" value={`${s.individualCount} / ${s.panelCount}`} note="Individual vs panel" />
        <MetricBlock label="Presentations Attended" value={s.presentationAttended} note={`${s.upcomingDeadlines} upcoming deadlines`} />
      </div>

      {data.byTrack.length > 0 && (
        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Assigned vs Completed by Track
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byTrack}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                <XAxis dataKey="track" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="assigned" name="Assigned" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#14B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      )}

      <Surface className="p-5 space-y-3">
        <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Submitted Evaluation History</h3>
        {data.history.length === 0 ? (
          <p className="text-xs text-[#64748B]">Submitted evaluations will appear here with timestamps.</p>
        ) : (
          <div className="divide-y glass-divider text-xs">
            {data.history.map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{h.teamName}</p>
                  <MetaLine items={[h.hackathonTitle, h.judgingMode, formatDateTime(h.submittedAt)]} />
                </div>
                <span className="font-mono font-bold text-sm tabular-nums">{h.weightedTotal} / 100</span>
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
