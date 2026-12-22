import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  MetricBlock,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import type { EventPermissionsProfile, OrganizerSection } from './organizerTypes';

// ---------------------------------------------------------------------------
// 2. MY HACKATHONS & UNIFIED MULTI-EVENT WORKLOAD
// ---------------------------------------------------------------------------
interface OverviewResponse {
  summary: {
    totalAssigned: number;
    activeHackathons: number;
    upcomingHackathons: number;
    completedHackathons: number;
    totalRegistrations: number;
    totalSubmissions: number;
    evaluationsCompleted: number;
    evaluationsAssigned: number;
    pendingTasks: number;
    openAlerts: number;
    pendingApprovals: number;
    scheduleConflicts: number;
  };
  events: {
    id: string;
    title: string;
    tagline: string;
    logoUrl: string;
    mode: string;
    status: string;
    startDate: string;
    endDate: string;
    presetName: string;
    responsibilities: string;
    permissionCount: number;
    stats: {
      registrations: number;
      approvedRegistrations: number;
      pendingRegistrations: number;
      teams: number;
      submissions: number;
      evaluationsCompleted: number;
      evaluationsTotal: number;
      pendingTasks: number;
      openIssues: number;
    };
    nextDeadline: { label: string; date: string };
  }[];
  tasks: {
    id: string;
    hackathonId: string;
    hackathonTitle: string;
    title: string;
    category: string;
    priority: string;
    status: string;
    dueDate?: string;
  }[];
  deadlines: { id: string; hackathonId: string; hackathonTitle: string; title: string; dueDate: string; kind: string }[];
  alerts: { id: string; hackathonId: string; hackathonTitle: string; title: string; priority: string; status: string; createdAt: string }[];
  pendingApprovals: { id: string; hackathonId: string; hackathonTitle: string; title: string; type: string; status: string }[];
  conflicts: { aId: string; aTitle: string; bId: string; bTitle: string; reason: string }[];
  allAssignedHackathons: { id: string; title: string; status: string; mode: string }[];
}

export function OrganizerMyHackathonsPage({
  activeHackathonId,
  onSelectHackathon,
  onNavigate,
}: {
  activeHackathonId: string;
  onSelectHackathon: (id: string) => void;
  onNavigate: (section: OrganizerSection) => void;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [hkFilter, setHkFilter] = useState('all');
  const [taskPriority, setTaskPriority] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<OverviewResponse>(
        `/organizer/overview?status=${encodeURIComponent(statusFilter)}&hackathonId=${encodeURIComponent(hkFilter)}`
      );
      setData(res);
    } catch (err) {
      notify('Could not load events', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, statusFilter, hkFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={6} />;

  const s = data.summary;
  const filteredTasks = data.tasks.filter((t) => (taskPriority === 'all' ? true : t.priority === taskPriority));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            My Hackathons &amp; Multi-Event Workload
          </h1>
          <MetaLine items={[`${s.totalAssigned} assigned event(s)`, 'Each hackathon has isolated data & separate permissions']} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-[140px]">
            <option value="all">All Statuses</option>
            <option value="live">Live</option>
            <option value="published">Published</option>
            <option value="judging">Judging</option>
            <option value="completed">Completed</option>
          </Select>
          <Select value={hkFilter} onChange={(e) => setHkFilter(e.target.value)} className="min-w-[190px]">
            <option value="all">All Assigned Events</option>
            {data.allAssignedHackathons.map((h) => (
              <option key={h.id} value={h.id}>{h.title}</option>
            ))}
          </Select>
        </div>
      </div>

      {/* Unified KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Assigned Hackathons" value={s.totalAssigned} note={`${s.activeHackathons} active · ${s.upcomingHackathons} upcoming`} />
        <MetricBlock label="Total Registrations" value={s.totalRegistrations} note={`${s.totalSubmissions} submissions`} />
        <MetricBlock label="Judging Progress" value={`${s.evaluationsCompleted}/${s.evaluationsAssigned}`} note="Completed evaluations" />
        <MetricBlock label="Pending Tasks & Alerts" value={s.pendingTasks} note={`${s.openAlerts} issue(s) · ${s.pendingApprovals} approval(s)`} />
      </div>

      {data.conflicts.length > 0 && (
        <Surface className="p-4 flex items-start gap-2.5 text-xs text-[#B45309] dark:text-[#FBBF24]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">{data.conflicts.length} schedule conflict warning(s) across assigned events</p>
            <p className="mt-0.5">{data.conflicts[0].aTitle} overlaps with {data.conflicts[0].bTitle} ({data.conflicts[0].reason}).</p>
          </div>
        </Surface>
      )}

      {/* Event Workspace Selector Cards */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Assigned Hackathon Workspaces</h2>
        {data.events.length === 0 ? (
          <EmptyState title="No matching hackathons" description="Adjust your filters or ask your Organization Owner to assign you to an event." />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {data.events.map((ev) => {
              const isCurrent = ev.id === activeHackathonId;
              return (
                <Surface key={ev.id} className={`p-5 flex flex-col gap-3 ${isCurrent ? 'ring-2 ring-[#3B82F6]/60' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">{ev.title}</h3>
                        <StatusText status={ev.status} />
                      </div>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">{ev.tagline}</p>
                    </div>
                  </div>
                  <MetaLine items={[ev.mode.replace('_', ' '), `${formatShortDate(ev.startDate)} – ${formatShortDate(ev.endDate)}`, ev.presetName]} />
                  <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{ev.responsibilities}</p>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t glass-divider text-xs">
                    <div>
                      <p className="text-[#64748B]">Registrations</p>
                      <p className="font-semibold tabular-nums">{ev.stats.registrations} ({ev.stats.pendingRegistrations} pending)</p>
                    </div>
                    <div>
                      <p className="text-[#64748B]">Teams / Subs</p>
                      <p className="font-semibold tabular-nums">{ev.stats.teams} / {ev.stats.submissions}</p>
                    </div>
                    <div>
                      <p className="text-[#64748B]">Tasks / Issues</p>
                      <p className="font-semibold tabular-nums">{ev.stats.pendingTasks} / {ev.stats.openIssues}</p>
                    </div>
                  </div>
                  <div className="mt-auto pt-2 flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                    <span><Calendar className="w-3 h-3 inline mr-1" />Next: {ev.nextDeadline.label} ({formatShortDate(ev.nextDeadline.date)})</span>
                    <Button
                      size="sm"
                      variant={isCurrent ? 'secondary' : 'primary'}
                      onClick={() => {
                        onSelectHackathon(ev.id);
                        onNavigate('dashboard');
                      }}
                    >
                      {isCurrent ? 'Open Current' : 'Enter Workspace'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </Surface>
              );
            })}
          </div>
        )}
      </div>

      {/* Combined Tasks & Deadlines */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Unified Task Workload</h2>
            <Select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)} className="w-32">
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>
          </div>
          {filteredTasks.length === 0 ? (
            <p className="text-xs text-[#64748B]">No pending tasks match this filter.</p>
          ) : (
            <div className="space-y-2">
              {filteredTasks.map((t) => (
                <div key={t.id} className="p-3 rounded-xl glass-subtle flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{t.title}</p>
                    <MetaLine items={[t.hackathonTitle, t.priority, t.dueDate ? `Due ${formatShortDate(t.dueDate)}` : undefined]} />
                  </div>
                  <StatusText status={t.status} />
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Upcoming Deadlines &amp; Pending Approvals</h2>
          <div className="space-y-2">
            {data.deadlines.slice(0, 6).map((d) => (
              <div key={d.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{d.title}</p>
                  <p className="text-[11px] text-[#64748B] truncate">{d.hackathonTitle}</p>
                </div>
                <span className="tabular-nums text-[11px] text-[#0D9488] dark:text-[#2DD4BF] shrink-0">{formatShortDate(d.dueDate)}</span>
              </div>
            ))}
            {data.pendingApprovals.map((a) => (
              <div key={a.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold truncate">Approval: {a.title}</p>
                  <p className="text-[11px] text-[#64748B] truncate">{a.hackathonTitle}</p>
                </div>
                <StatusText status={a.status} />
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. EVENT COMMAND CENTER (Active Hackathon Dashboard)
// ---------------------------------------------------------------------------
interface EventDashData {
  hackathon: {
    id: string;
    title: string;
    tagline: string;
    mode: string;
    status: string;
    startDate: string;
    endDate: string;
    registrationDeadline: string;
    minTeamSize: number;
    maxTeamSize: number;
    prizePool: string;
    tracks: string[];
    resultPublication: { status: string };
  };
  allowedModules: OrganizerSection[];
  stats: Record<string, number>;
  rounds: { id: string; name: string; type: string; status: string; endTime: string }[];
  upcomingSchedule: { id: string; title: string; type: string; startTime: string; location: string }[];
  pendingTasks: { id: string; title: string; priority: string; status: string; dueDate?: string }[];
  openIssues: { id: string; title: string; priority: string; status: string }[];
  recentActivity: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
}

export function OrganizerEventDashboardPage({
  hackathonId,
  profile,
  onNavigate,
  onSyncPermissions,
}: {
  hackathonId: string;
  profile: EventPermissionsProfile;
  onNavigate: (section: OrganizerSection) => void;
  onSyncPermissions: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<EventDashData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<EventDashData>(`/organizer/events/${hackathonId}/dashboard`);
      setData(res);
    } catch (err) {
      notify('Could not load event dashboard', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify]);

  useEffect(() => {
    void load();
  }, [load, profile.updatedAt]);

  if (loading || !data) return <SkeletonRows count={5} />;

  const st = data.stats;
  const h = data.hackathon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              {h.title}
            </h1>
            <StatusText status={h.status} />
          </div>
          <MetaLine
            items={[
              profile.presetName,
              h.mode.replace('_', ' '),
              `${formatShortDate(h.startDate)} – ${formatShortDate(h.endDate)}`,
              `Prize Pool: ${h.prizePool}`,
            ]}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => onNavigate('hackathons')}>
            Switch Event
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await onSyncPermissions();
              await load();
              notify('Synced', 'Refreshed event permissions and metrics.', 'info');
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync
          </Button>
        </div>
      </div>

      {/* Quick Actions strictly limited to authorized modules */}
      <div className="flex flex-wrap gap-2">
        {data.allowedModules.includes('registrations') && (
          <Button size="sm" onClick={() => onNavigate('registrations')}>Registrations ({st.pendingRegistrations})</Button>
        )}
        {data.allowedModules.includes('teams') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('teams')}>Teams ({st.totalTeams})</Button>
        )}
        {data.allowedModules.includes('rounds') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('rounds')}>Rounds ({st.activeRounds} live)</Button>
        )}
        {data.allowedModules.includes('submissions') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('submissions')}>Submissions ({st.totalSubmissions})</Button>
        )}
        {data.allowedModules.includes('judges') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('judges')}>Judges ({st.judgesAllocated})</Button>
        )}
        {data.allowedModules.includes('schedule') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('schedule')}>Schedule</Button>
        )}
        {data.allowedModules.includes('communications') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('communications')}>Announcements</Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => onNavigate('ai')}>AI Assistant</Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Registrations" value={st.totalRegistrations} note={`${st.approvedRegistrations} approved · ${st.pendingRegistrations} pending`} />
        <MetricBlock label="Teams" value={st.totalTeams} note={`${st.incompleteTeams} incomplete (min ${h.minTeamSize})`} />
        <MetricBlock label="Submissions" value={st.totalSubmissions} note={`${st.pendingSubmissions} pending teams`} />
        <MetricBlock label="Judging Progress" value={`${st.evaluationsCompleted}/${st.evaluationsTotal}`} note={`${st.judgesAllocated} judge(s) assigned`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Event Rounds Timeline</h2>
            {data.allowedModules.includes('rounds') && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('rounds')}>Manage</Button>
            )}
          </div>
          {data.rounds.length === 0 ? (
            <p className="text-xs text-[#64748B]">No rounds configured yet.</p>
          ) : (
            <div className="space-y-2">
              {data.rounds.map((r) => (
                <div key={r.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold">{r.name}</p>
                    <MetaLine items={[r.type, `Ends ${formatDateTime(r.endTime)}`]} />
                  </div>
                  <StatusText status={r.status} />
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Issues &amp; Open Tasks</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('issues')}>Support</Button>
          </div>
          <div className="space-y-2">
            {data.openIssues.map((i) => (
              <div key={i.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2 text-xs">
                <p className="font-semibold truncate">{i.title}</p>
                <StatusText status={i.status} />
              </div>
            ))}
            {data.pendingTasks.map((t) => (
              <div key={t.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2 text-xs">
                <p className="truncate">{t.title}</p>
                <StatusText status={t.status} />
              </div>
            ))}
            {data.openIssues.length === 0 && data.pendingTasks.length === 0 && (
              <p className="text-xs text-[#64748B] flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#10B981]" /> All tasks and issues are clear.</p>
            )}
          </div>
        </Surface>
      </div>

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Recent Event Activity Log</h2>
        <div className="divide-y glass-divider text-xs">
          {data.recentActivity.length === 0 ? (
            <p className="py-2 text-[#64748B]">No recent activity recorded for this event.</p>
          ) : (
            data.recentActivity.map((a) => (
              <div key={a.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <p>{a.details}</p>
                <span className="text-[11px] text-[#64748B] shrink-0">{a.actorName} · {formatDateTime(a.createdAt)}</span>
              </div>
            ))
          )}
        </div>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. HACKATHON SETUP & CONFIGURATION
// ---------------------------------------------------------------------------
export function OrganizerSetupPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [canEdit, setCanEdit] = useState(false);
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    title: '',
    tagline: '',
    description: '',
    mode: 'hybrid' as 'online' | 'hybrid' | 'in_person',
    eligibility: '',
    rules: '',
    tracksText: '',
    minTeamSize: 2,
    maxTeamSize: 4,
    maxParticipants: 200,
    prizePool: '',
    registrationDeadline: '',
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        hackathon: {
          title: string; tagline: string; description: string; mode: 'online' | 'hybrid' | 'in_person';
          eligibility: string; rules: string; tracks: string[]; minTeamSize: number; maxTeamSize: number;
          maxParticipants: number; prizePool: string; registrationDeadline: string;
        };
        canEdit: boolean;
        protectedNotice: string;
      }>(`/organizer/events/${hackathonId}/setup`);
      const h = res.hackathon;
      setCanEdit(res.canEdit);
      setNotice(res.protectedNotice);
      setForm({
        title: h.title,
        tagline: h.tagline,
        description: h.description,
        mode: h.mode,
        eligibility: h.eligibility,
        rules: h.rules,
        tracksText: (h.tracks || []).join(', '),
        minTeamSize: h.minTeamSize,
        maxTeamSize: h.maxTeamSize,
        maxParticipants: h.maxParticipants,
        prizePool: h.prizePool,
        registrationDeadline: h.registrationDeadline?.slice(0, 16) || '',
      });
    } catch (err) {
      notify('Access restricted', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Hackathon Setup &amp; Configuration
        </h1>
        <MetaLine items={[canEdit ? 'Edit permitted operational fields' : 'Read-only access']} />
      </div>
      <Surface className="p-4 text-xs text-[#475569] dark:text-[#CBD5E1]">{notice}</Surface>
      <Surface className="p-5 space-y-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Hackathon Name" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} disabled={!canEdit} />
          <Select label="Mode" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as 'online' | 'hybrid' | 'in_person' })} disabled={!canEdit}>
            <option value="online">Online</option>
            <option value="hybrid">Hybrid</option>
            <option value="in_person">In Person</option>
          </Select>
        </div>
        <Input label="Tagline" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} disabled={!canEdit} />
        <Textarea label="Description" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} disabled={!canEdit} />
        <Input label="Tracks (comma separated)" value={form.tracksText} onChange={(e) => setForm({ ...form, tracksText: e.target.value })} disabled={!canEdit} />
        <div className="grid sm:grid-cols-4 gap-3">
          <Input label="Min Team Size" type="number" min={1} max={10} value={form.minTeamSize} onChange={(e) => setForm({ ...form, minTeamSize: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="Max Team Size" type="number" min={1} max={12} value={form.maxTeamSize} onChange={(e) => setForm({ ...form, maxTeamSize: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="Max Participants" type="number" min={10} value={form.maxParticipants} onChange={(e) => setForm({ ...form, maxParticipants: Number(e.target.value) })} disabled={!canEdit} />
          <Input label="Approved Prize Pool (protected)" value={form.prizePool} disabled />
        </div>
        <Textarea label="Eligibility Criteria" rows={2} value={form.eligibility} onChange={(e) => setForm({ ...form, eligibility: e.target.value })} disabled={!canEdit} />
        <Textarea label="Rules & Guidelines" rows={3} value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} disabled={!canEdit} />
        {canEdit && (
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await apiRequest(`/organizer/events/${hackathonId}/setup`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      title: form.title,
                      tagline: form.tagline,
                      description: form.description,
                      mode: form.mode,
                      eligibility: form.eligibility,
                      rules: form.rules,
                      tracks: form.tracksText.split(',').map((s) => s.trim()).filter(Boolean),
                      minTeamSize: form.minTeamSize,
                      maxTeamSize: form.maxTeamSize,
                      maxParticipants: form.maxParticipants,
                    }),
                  });
                  notify('Setup saved', 'Permitted hackathon details updated.', 'success');
                  await load();
                } catch (err) {
                  notify('Update blocked', (err as Error).message, 'error');
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? 'Saving...' : 'Save Configuration'}
            </Button>
          </div>
        )}
      </Surface>
    </div>
  );
}
