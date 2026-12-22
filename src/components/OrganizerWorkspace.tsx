import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, ExternalLink, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import QRCode from 'qrcode';
import { apiRequest, formatDateTime, formatShortDate } from '../lib/api';
import { useToast } from '../context/ToastContext';
import type {
  Certificate,
  Hackathon,
  IntegrationStatus,
  JudgeAssignment,
  JudgeProfile,
  Meeting,
  MentorProfile,
  MentorSession,
  Organization,
  Registration,
  Round,
  Submission,
  Team,
} from '../types';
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
  Textarea,
} from './ui';
import { HackathonWizard } from './HackathonWizard';
import { CommandCenterView } from './CommandCenterView';

export type OrganizerTab =
  | 'overview'
  | 'hackathons'
  | 'registrations'
  | 'participants'
  | 'teams'
  | 'rounds'
  | 'meetings'
  | 'submissions'
  | 'judges'
  | 'mentors'
  | 'command-center'
  | 'analytics'
  | 'certificates'
  | 'settings';

export function OrganizerWorkspace({ tab }: { tab: OrganizerTab }) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [participants, setParticipants] = useState<Array<{ id: string; name: string; email: string; institution: string; trackPreference: string; teamName: string; skills: string[] }>>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [judges, setJudges] = useState<JudgeProfile[]>([]);
  const [assignments, setAssignments] = useState<JudgeAssignment[]>([]);
  const [mentors, setMentors] = useState<MentorProfile[]>([]);
  const [mentorSessions, setMentorSessions] = useState<MentorSession[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [org, setOrg] = useState<Organization | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actorName: string; action: string; details: string; createdAt: string }>>([]);
  const [analytics, setAnalytics] = useState<{
    metrics: Record<string, number>;
    registrationTrend: Array<{ date: string; registrations: number; cumulative: number }>;
    trackBreakdown: Array<{ track: string; teams: number }>;
    submissionProgress: Array<{ stage: string; count: number }>;
    scoreDistribution: Array<{ teamName: string; avgScore: number; evaluations: number }>;
    upcomingRounds: Round[];
    recentActivity: Array<{ id: string; actorName: string; action: string; details: string; createdAt: string }>;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [reviewSub, setReviewSub] = useState<Submission | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewStatus, setReviewStatus] = useState<'clear' | 'needs_review' | 'reviewed'>('reviewed');
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideForm, setOverrideForm] = useState({ judgeId: '', teamId: '', reason: '' });
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);
  const [meetingForm, setMeetingForm] = useState({ title: '', provider: 'jitsi' as 'jitsi' | 'google_meet', url: '', scheduledAt: new Date(Date.now() + 3600000).toISOString().slice(0, 16), durationMinutes: 30 });
  const [roundModalOpen, setRoundModalOpen] = useState(false);
  const [roundForm, setRoundForm] = useState({ name: '', type: 'prototype' as Round['type'], description: '', startTime: new Date().toISOString().slice(0, 16), endTime: new Date(Date.now() + 86400000).toISOString().slice(0, 16) });
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [certForm, setCertForm] = useState({ recipientName: '', userId: 'usr_participant_1', teamName: '', awardTitle: 'Winner — Best Technical Execution' });
  const [previewCert, setPreviewCert] = useState<{ cert: Certificate; qr: string } | null>(null);
  const [orgForm, setOrgForm] = useState({ name: '', description: '', website: '', primaryColor: '#3949AB' });
  const [busyAI, setBusyAI] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [hk, an, reg, par, tm, rnd, mtg, sub, jdg, mnt, crt, orgRes, aud] = await Promise.all([
        apiRequest<{ hackathons: Hackathon[] }>('/hackathons'),
        apiRequest<NonNullable<typeof analytics>>('/analytics/overview'),
        apiRequest<{ registrations: Registration[] }>('/registrations'),
        apiRequest<{ participants: typeof participants }>('/participants'),
        apiRequest<{ teams: Team[] }>('/teams'),
        apiRequest<{ rounds: Round[] }>('/rounds'),
        apiRequest<{ meetings: Meeting[] }>('/meetings'),
        apiRequest<{ submissions: Submission[] }>('/submissions'),
        apiRequest<{ judges: JudgeProfile[]; assignments: JudgeAssignment[] }>('/judges'),
        apiRequest<{ mentors: MentorProfile[]; sessions: MentorSession[] }>('/mentors'),
        apiRequest<{ certificates: Certificate[] }>('/certificates'),
        apiRequest<{ organization: Organization; integrations: IntegrationStatus[] }>('/organizations/current'),
        apiRequest<{ logs: typeof auditLogs }>('/audit-logs'),
      ]);
      setHackathons(hk.hackathons);
      setAnalytics(an);
      setRegistrations(reg.registrations);
      setParticipants(par.participants);
      setTeams(tm.teams);
      setRounds(rnd.rounds);
      setMeetings(mtg.meetings);
      setSubmissions(sub.submissions);
      setJudges(jdg.judges);
      setAssignments(jdg.assignments);
      setMentors(mnt.mentors);
      setMentorSessions(mnt.sessions);
      setCertificates(crt.certificates);
      setOrg(orgRes.organization);
      setOrgForm({
        name: orgRes.organization.name,
        description: orgRes.organization.description,
        website: orgRes.organization.website,
        primaryColor: orgRes.organization.primaryColor,
      });
      setIntegrations(orgRes.integrations);
      setAuditLogs(aud.logs);
    } catch (err) {
      notify('Load error', err instanceof Error ? err.message : 'Unable to fetch workspace data', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const primaryHk = hackathons.find((h) => h.status === 'live') || hackathons[0];

  if (tab === 'command-center') {
    return <CommandCenterView hackathonId={primaryHk?.id} />;
  }

  if (loading && !analytics) return <SkeletonRows count={7} />;

  const exportRegistrationsCsv = () => {
    const headers = ['Name', 'Email', 'Institution', 'Track', 'Status', 'Registered'];
    const rows = registrations.map((r) => [r.userName, r.userEmail, r.institution, r.trackPreference, r.status, formatShortDate(r.registeredAt)]);
    const csv = [headers, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'anexa-registrations.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAutoAllocate = async () => {
    if (!primaryHk) return;
    try {
      const res = await apiRequest<{ created: JudgeAssignment[]; skipped: Array<{ teamId: string; reason: string }> }>(
        '/judges/auto-allocate',
        { method: 'POST', body: JSON.stringify({ hackathonId: primaryHk.id, judgesPerTeam: 2 }) }
      );
      notify(
        'Smart allocation complete',
        `Assigned ${res.created.length} new judge-team pairs${res.skipped.length ? ` (${res.skipped.length} skipped due to capacity/conflicts)` : ''}.`,
        'success'
      );
      void loadAll();
    } catch (err) {
      notify('Allocation error', err instanceof Error ? err.message : 'Unable to allocate judges', 'error');
    }
  };

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryHk) return;
    try {
      await apiRequest('/judges/assignments/override', {
        method: 'POST',
        body: JSON.stringify({
          hackathonId: primaryHk.id,
          judgeId: overrideForm.judgeId,
          teamId: overrideForm.teamId,
          overrideReason: overrideForm.reason,
        }),
      });
      setOverrideOpen(false);
      setOverrideForm({ judgeId: '', teamId: '', reason: '' });
      notify('Assignment saved', 'Override recorded in audit history.', 'success');
      void loadAll();
    } catch (err) {
      notify('Conflict or error', err instanceof Error ? err.message : 'Could not assign judge', 'error');
    }
  };

  const handleGenerateAIBrief = async (subId: string) => {
    setBusyAI(subId);
    try {
      await apiRequest(`/ai/analyze-project/${subId}`, { method: 'POST' });
      notify('AI briefing generated', 'Saved as an editable suggestion for human judges.', 'success');
      void loadAll();
    } catch (err) {
      notify('AI service notice', err instanceof Error ? err.message : 'Unable to run analysis', 'error');
    } finally {
      setBusyAI(null);
    }
  };

  const handleOpenCertPreview = async (cert: Certificate) => {
    const verifyUrl = `${window.location.origin}/?verify=${encodeURIComponent(cert.certificateCode)}`;
    const qr = await QRCode.toDataURL(verifyUrl, { width: 160, margin: 1 });
    setPreviewCert({ cert, qr });
  };

  return (
    <div className="space-y-6">
      {/* OVERVIEW */}
      {tab === 'overview' && analytics && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">
                Organization Overview
              </h2>
              <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
                {org?.name} · Isolated workspace metrics and operational readiness
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={() => setWizardOpen(true)}>
              <Plus className="w-4 h-4" />
              New Hackathon
            </Button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricBlock label="Active Hackathons" value={analytics.metrics.activeHackathons} note={`${analytics.metrics.totalHackathons} total in workspace`} />
            <MetricBlock label="Total Registrations" value={analytics.metrics.totalRegistrations} />
            <MetricBlock label="Qualified Teams" value={analytics.metrics.qualifiedTeams} note={`${analytics.metrics.totalTeams} total teams`} />
            <MetricBlock label="Pending Evaluations" value={analytics.metrics.pendingEvaluations} note={`${analytics.metrics.completedEvaluations} submitted`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Surface className="lg:col-span-7 p-5 space-y-4">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Cumulative Registration Trend</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.registrationTrend} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#101828', border: 'none', borderRadius: 8, fontSize: 12, color: '#F8FAFC' }} />
                    <Area type="monotone" dataKey="cumulative" stroke="#3949AB" fill="#3949AB" fillOpacity={0.12} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Surface>

            <Surface className="lg:col-span-5 p-5 space-y-4">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Submission Pipeline</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.submissionProgress} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#101828', border: 'none', borderRadius: 8, fontSize: 12, color: '#F8FAFC' }} />
                    <Bar dataKey="count" fill="#14B8A6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Surface>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Upcoming Rounds</h3>
              {analytics.upcomingRounds.length === 0 ? (
                <p className="text-xs text-[#667085] dark:text-[#94A3B8]">No upcoming rounds scheduled.</p>
              ) : (
                <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                  {analytics.upcomingRounds.map((r) => (
                    <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{r.name}</p>
                        <p className="text-[#667085] dark:text-[#94A3B8] tabular-nums">{formatDateTime(r.endTime)}</p>
                      </div>
                      <StatusText status={r.status} />
                    </div>
                  ))}
                </div>
              )}
            </Surface>

            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Recent Audit Activity</h3>
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {analytics.recentActivity.slice(0, 5).map((log) => (
                  <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                    <p className="text-[#172033] dark:text-[#F8FAFC]">{log.details}</p>
                    <MetaLine items={[log.actorName, formatDateTime(log.createdAt)]} />
                  </div>
                ))}
              </div>
            </Surface>
          </div>
        </>
      )}

      {/* MY HACKATHONS */}
      {tab === 'hackathons' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">My Hackathons</h2>
            <Button variant="primary" size="sm" onClick={() => setWizardOpen(true)}>
              <Plus className="w-4 h-4" />
              Create Hackathon
            </Button>
          </div>
          {hackathons.length === 0 ? (
            <EmptyState title="No hackathons yet" description="Launch the 9-step wizard to configure your first event." action={<Button variant="primary" size="sm" onClick={() => setWizardOpen(true)}>Create Hackathon</Button>} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {hackathons.map((hk) => (
                <Surface key={hk.id} className="overflow-hidden flex flex-col">
                  <SafeBanner src={hk.bannerUrl} alt={hk.title} className="w-full h-36" />
                  <div className="p-5 space-y-3 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">{hk.title}</h3>
                      <StatusText status={hk.status} />
                    </div>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{hk.tagline}</p>
                    <MetaLine items={[hk.mode.replace('_', ' '), `${hk.registrationCount || 0} registered`, `${hk.teamCount || 0} teams`, `${hk.submissionCount || 0} submissions`]} />
                    <div className="mt-auto pt-3 border-t glass-divider flex items-center justify-between gap-2">
                      <span className="text-xs text-[#667085] dark:text-[#94A3B8] tabular-nums">{formatShortDate(hk.startDate)}</span>
                      <select
                        aria-label={`Status for ${hk.title}`}
                        value={hk.status}
                        onChange={async (e) => {
                          await apiRequest(`/hackathons/${hk.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                          notify('Status updated', `${hk.title} is now ${e.target.value}.`, 'success');
                          void loadAll();
                        }}
                        className="px-2 py-1 text-xs rounded-md bg-white dark:bg-[#0B1120] border glass-divider"
                      >
                        <option value="draft">Draft</option>
                        <option value="published">Published</option>
                        <option value="live">Live</option>
                        <option value="judging">Judging</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>
                  </div>
                </Surface>
              ))}
            </div>
          )}
        </div>
      )}

      {/* REGISTRATIONS */}
      {tab === 'registrations' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Registrations</h2>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, track..."
                className="px-3 py-1.5 text-xs rounded-lg glass-input"
              />
              <Button variant="secondary" size="sm" onClick={exportRegistrationsCsv}>
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            </div>
          </div>
          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b glass-divider text-[#667085] dark:text-[#94A3B8]">
                  <th className="px-4 py-3 font-medium">Participant</th>
                  <th className="px-4 py-3 font-medium">Institution</th>
                  <th className="px-4 py-3 font-medium">Track</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {registrations
                  .filter((r) => `${r.userName} ${r.userEmail} ${r.trackPreference}`.toLowerCase().includes(search.toLowerCase()))
                  .map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{r.userName}</p>
                        <p className="text-[#667085] dark:text-[#94A3B8]">{r.userEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-[#667085] dark:text-[#94A3B8]">{r.institution}</td>
                      <td className="px-4 py-3 text-[#172033] dark:text-[#F8FAFC]">{r.trackPreference}</td>
                      <td className="px-4 py-3"><StatusText status={r.status} /></td>
                      <td className="px-4 py-3 text-right">
                        <select
                          aria-label={`Registration status for ${r.userName}`}
                          value={r.status}
                          onChange={async (e) => {
                            await apiRequest(`/registrations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                            void loadAll();
                          }}
                          className="px-2 py-1 text-xs rounded bg-white dark:bg-[#0B1120] border glass-divider"
                        >
                          <option value="pending">Pending</option>
                          <option value="approved">Approved</option>
                          <option value="rejected">Rejected</option>
                        </select>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </Surface>
        </div>
      )}

      {/* PARTICIPANTS */}
      {tab === 'participants' && (
        <div className="space-y-4">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Participants</h2>
          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b glass-divider text-[#667085] dark:text-[#94A3B8]">
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Institution</th>
                  <th className="px-4 py-3 font-medium">Team</th>
                  <th className="px-4 py-3 font-medium">Skills</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {participants.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{p.name}</p>
                      <p className="text-[#667085] dark:text-[#94A3B8]">{p.email}</p>
                    </td>
                    <td className="px-4 py-3 text-[#667085] dark:text-[#94A3B8]">{p.institution}</td>
                    <td className="px-4 py-3 text-[#172033] dark:text-[#F8FAFC]">{p.teamName}</td>
                    <td className="px-4 py-3 text-[#667085] dark:text-[#94A3B8]">{(p.skills || []).join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Surface>
        </div>
      )}

      {/* TEAMS */}
      {tab === 'teams' && (
        <div className="space-y-4">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Teams</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((t) => (
              <Surface key={t.id} className="p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">{t.name}</h3>
                  <StatusText status={t.status} />
                </div>
                <MetaLine items={[t.track, `${t.memberIds.length} member(s)`, `Queue: ${t.presentationStatus.replace('_', ' ')}`]} />
                <p className="text-xs text-[#667085] dark:text-[#94A3B8] leading-relaxed">{t.announcement}</p>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* ROUNDS */}
      {tab === 'rounds' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Rounds</h2>
            <Button variant="primary" size="sm" onClick={() => setRoundModalOpen(true)}><Plus className="w-4 h-4" />Add Round</Button>
          </div>
          <div className="space-y-3">
            {rounds.map((r) => (
              <Surface key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <MetaLine items={[`Round ${r.order}`, r.type, `${formatDateTime(r.startTime)} → ${formatDateTime(r.endTime)}`]} />
                  <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{r.name}</h3>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{r.description}</p>
                </div>
                <select
                  aria-label={`Round status ${r.name}`}
                  value={r.status}
                  onChange={async (e) => {
                    await apiRequest(`/rounds/${r.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                    void loadAll();
                  }}
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#0B1120] border glass-divider"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                </select>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* MEETINGS */}
      {tab === 'meetings' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Meetings</h2>
            <Button variant="primary" size="sm" onClick={() => setMeetingModalOpen(true)}><Plus className="w-4 h-4" />Schedule Meeting</Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {meetings.map((m) => (
              <Surface key={m.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{m.title}</h3>
                  <StatusText status={m.status} />
                </div>
                <MetaLine items={[m.provider === 'jitsi' ? 'Jitsi Meet' : 'Google Meet', m.hostName, `${m.durationMinutes} min`, formatDateTime(m.scheduledAt)]} />
                <div className="flex items-center justify-between gap-2 pt-2 border-t glass-divider">
                  <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3B82F6] hover:underline">
                    Open Room <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <select
                    aria-label={`Meeting status ${m.title}`}
                    value={m.status}
                    onChange={async (e) => {
                      await apiRequest(`/meetings/${m.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                      void loadAll();
                    }}
                    className="px-2 py-1 text-xs rounded bg-white dark:bg-[#0B1120] border glass-divider"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="live">Live</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* SUBMISSIONS & INTEGRITY */}
      {tab === 'submissions' && (
        <div className="space-y-4">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">
            Submissions & Integrity Review
          </h2>
          <div className="space-y-4">
            {submissions.map((sub) => (
              <Surface key={sub.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <MetaLine items={[sub.teamName, `Version ${sub.version}`, `Similarity: ${sub.integrityFlags.similarityScore}%`]} />
                    <h3 className="text-base font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">{sub.title}</h3>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8] max-w-3xl leading-relaxed">{sub.summary}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusText status={sub.integrityFlags.status} />
                    <StatusText status={sub.status} />
                  </div>
                </div>
                <MetaLine items={sub.techStack} />
                {sub.integrityFlags.matchedTeamName && (
                  <p className="text-xs text-[#B45309] dark:text-[#F59E0B] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Text overlap indicator ({sub.integrityFlags.similarityScore}%) with {sub.integrityFlags.matchedTeamName} — requires human review, not an automatic finding.
                  </p>
                )}
                {sub.aiAnalysis && (
                  <div className="p-3.5 rounded-xl glass-subtle text-xs space-y-1">
                    <p className="font-semibold text-[#3949AB] dark:text-[#93C5FD]">
                      AI-generated briefing suggestion {sub.aiAnalysis.editedByJudge ? '(edited by reviewer)' : ''}
                    </p>
                    <p className="text-[#172033] dark:text-[#F8FAFC] leading-relaxed">{sub.aiAnalysis.summary}</p>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t glass-divider">
                  {sub.githubUrl && (
                    <a href={sub.githubUrl} target="_blank" rel="noreferrer" className="text-xs font-medium text-[#3B82F6] hover:underline mr-2">
                      GitHub Repo
                    </a>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setReviewSub(sub);
                      setReviewStatus(sub.integrityFlags.status);
                      setReviewNote(sub.integrityFlags.reviewerNote || '');
                    }}
                  >
                    Record Integrity Review
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyAI === sub.id}
                    onClick={() => void handleGenerateAIBrief(sub.id)}
                  >
                    {busyAI === sub.id ? 'Analyzing...' : 'Generate AI Summary'}
                  </Button>
                </div>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* JUDGES & SMART ALLOCATION */}
      {tab === 'judges' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Judges & Smart Allocation</h2>
              <p className="text-xs text-[#667085] dark:text-[#94A3B8]">Balances track expertise and workload while enforcing declared conflicts of interest.</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setOverrideOpen(true)}>Manual Override</Button>
              <Button variant="primary" size="sm" onClick={() => void handleAutoAllocate()}>
                <RefreshCw className="w-3.5 h-3.5" />
                Auto-Allocate
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {judges.map((j) => (
              <Surface key={j.id} className="p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{j.name}</h3>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{j.title}</p>
                  </div>
                  <StatusText status={j.availability} />
                </div>
                <MetaLine items={j.expertise} />
                <div className="pt-2 border-t glass-divider flex items-center justify-between text-xs text-[#667085] dark:text-[#94A3B8] tabular-nums">
                  <span>Load: {j.assignedCount || 0} / {j.maxAssignments}</span>
                  <span>{j.completedEvaluations || 0} scored</span>
                </div>
                {j.conflictTeamIds.length > 0 && (
                  <p className="text-xs text-[#B45309] dark:text-[#F59E0B]">
                    Declared conflict: {j.conflictTeamIds.map((id) => teams.find((t) => t.id === id)?.name || id).join(', ')}
                  </p>
                )}
              </Surface>
            ))}
          </div>

          <Surface className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b glass-divider text-[#667085] dark:text-[#94A3B8]">
                  <th className="px-4 py-3 font-medium">Judge</th>
                  <th className="px-4 py-3 font-medium">Assigned Team</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-medium text-[#172033] dark:text-[#F8FAFC]">{judges.find((j) => j.id === a.judgeId)?.name || a.judgeId}</td>
                    <td className="px-4 py-2.5 text-[#172033] dark:text-[#F8FAFC]">{teams.find((t) => t.id === a.teamId)?.name || a.teamId}</td>
                    <td className="px-4 py-2.5 text-[#667085] dark:text-[#94A3B8]">{a.assignedBy.replace('_', ' ')}</td>
                    <td className="px-4 py-2.5 text-[#667085] dark:text-[#94A3B8]">{a.overrideReason || 'Expertise & capacity match'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Surface>
        </div>
      )}

      {/* MENTORS */}
      {tab === 'mentors' && (
        <div className="space-y-5">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Mentor Management</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {mentors.map((m) => (
              <Surface key={m.id} className="p-5 space-y-2">
                <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{m.name}</h3>
                <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{m.title} · {m.organizationName}</p>
                <MetaLine items={m.expertise} />
                <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{m.bio}</p>
              </Surface>
            ))}
          </div>
          <Surface className="p-5 space-y-3">
            <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Session Requests</h3>
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {mentorSessions.map((s) => (
                <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{s.topic} — {s.teamName}</p>
                    <MetaLine items={[`Mentor: ${s.mentorName}`, s.preferredSlot]} />
                  </div>
                  <StatusText status={s.status} />
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}

      {/* ANALYTICS */}
      {tab === 'analytics' && analytics && (
        <div className="space-y-6">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Analytics & Leaderboard</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Teams by Track</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.trackBreakdown} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <XAxis dataKey="track" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#101828', border: 'none', borderRadius: 8, fontSize: 12, color: '#F8FAFC' }} />
                    <Bar dataKey="teams" fill="#3949AB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Surface>

            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Average Weighted Scores</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.scoreDistribution} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <XAxis dataKey="teamName" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#101828', border: 'none', borderRadius: 8, fontSize: 12, color: '#F8FAFC' }} />
                    <Bar dataKey="avgScore" fill="#14B8A6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Surface>
          </div>
        </div>
      )}

      {/* CERTIFICATES */}
      {tab === 'certificates' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Certificates</h2>
            <Button variant="primary" size="sm" onClick={() => setCertModalOpen(true)}><Plus className="w-4 h-4" />Issue Certificate</Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {certificates.map((cert) => (
              <Surface key={cert.id} className="p-5 flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="font-mono text-xs text-[#3949AB] dark:text-[#93C5FD] tabular-nums">{cert.certificateCode}</p>
                  <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC] truncate">{cert.recipientName}</h3>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{cert.awardTitle} · {cert.teamName}</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void handleOpenCertPreview(cert)}>
                  View QR
                </Button>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {tab === 'settings' && (
        <div className="space-y-6">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Workspace Settings & Integrations</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Surface className="p-6 space-y-4">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Organization Branding</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest('/organizations/current', { method: 'PATCH', body: JSON.stringify(orgForm) });
                  notify('Settings saved', 'Organization workspace branding updated.', 'success');
                  void loadAll();
                }}
                className="space-y-3"
              >
                <Input label="Organization Name" value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} />
                <Textarea label="Description" rows={3} value={orgForm.description} onChange={(e) => setOrgForm({ ...orgForm, description: e.target.value })} />
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Website" value={orgForm.website} onChange={(e) => setOrgForm({ ...orgForm, website: e.target.value })} />
                  <Input label="Brand Accent Hex" value={orgForm.primaryColor} onChange={(e) => setOrgForm({ ...orgForm, primaryColor: e.target.value })} />
                </div>
                <Button type="submit" variant="primary" size="sm">Save Changes</Button>
              </form>
            </Surface>

            <Surface className="p-6 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">External Integration Status</h3>
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {integrations.map((int) => (
                  <div key={int.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{int.name}</p>
                      <p className="text-[#667085] dark:text-[#94A3B8]">{int.mode}</p>
                    </div>
                    <span className={`font-semibold whitespace-nowrap ${int.configured ? 'text-[#0D9488] dark:text-[#14B8A6]' : 'text-[#B45309] dark:text-[#F59E0B]'}`}>
                      {int.configured ? 'Active' : 'Setup Needed'}
                    </span>
                  </div>
                ))}
              </div>
            </Surface>
          </div>

          <Surface className="p-5 space-y-3">
            <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Audit Log</h3>
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {auditLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="text-[#172033] dark:text-[#F8FAFC]">{log.details}</p>
                    <MetaLine items={[log.actorName, log.action]} />
                  </div>
                  <span className="text-[#667085] dark:text-[#94A3B8] tabular-nums shrink-0">{formatDateTime(log.createdAt)}</span>
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}

      {/* MODALS */}
      <Modal open={wizardOpen} onClose={() => setWizardOpen(false)} title="Create Hackathon" description="9-step guided setup with draft saving and validation" maxWidth="max-w-3xl">
        <HackathonWizard
          onCancel={() => setWizardOpen(false)}
          onCreated={() => {
            setWizardOpen(false);
            void loadAll();
          }}
        />
      </Modal>

      <Modal open={Boolean(reviewSub)} onClose={() => setReviewSub(null)} title="Record Human Integrity Review">
        {reviewSub && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest(`/integrity/${reviewSub.id}/review`, {
                method: 'PATCH',
                body: JSON.stringify({ status: reviewStatus, reviewerNote: reviewNote }),
              });
              notify('Review recorded', 'Saved with audit history.', 'success');
              setReviewSub(null);
              void loadAll();
            }}
            className="space-y-4"
          >
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
              Similarity score ({reviewSub.integrityFlags.similarityScore}%) is an indicator for human inspection only — never an automated finding.
            </p>
            <Select label="Review Decision" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value as 'clear' | 'needs_review' | 'reviewed')}>
              <option value="clear">Clear</option>
              <option value="needs_review">Needs Follow-Up</option>
              <option value="reviewed">Reviewed & Noted</option>
            </Select>
            <Textarea label="Reviewer Comment" rows={3} required value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setReviewSub(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Review</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={overrideOpen} onClose={() => setOverrideOpen(false)} title="Manual Judge Assignment Override">
        <form onSubmit={handleOverride} className="space-y-4">
          <Select label="Judge" required value={overrideForm.judgeId} onChange={(e) => setOverrideForm({ ...overrideForm, judgeId: e.target.value })}>
            <option value="">Select judge...</option>
            {judges.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </Select>
          <Select label="Team" required value={overrideForm.teamId} onChange={(e) => setOverrideForm({ ...overrideForm, teamId: e.target.value })}>
            <option value="">Select team...</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Textarea label="Override Reason (recorded in audit log)" required rows={2} value={overrideForm.reason} onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOverrideOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Assign Judge</Button>
          </div>
        </form>
      </Modal>

      <Modal open={meetingModalOpen} onClose={() => setMeetingModalOpen(false)} title="Schedule Meeting">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!primaryHk) return;
            await apiRequest('/meetings', {
              method: 'POST',
              body: JSON.stringify({
                hackathonId: primaryHk.id,
                ...meetingForm,
                scheduledAt: new Date(meetingForm.scheduledAt).toISOString(),
              }),
            });
            setMeetingModalOpen(false);
            notify('Meeting scheduled', 'Link is now accessible inside the workspace.', 'success');
            void loadAll();
          }}
          className="space-y-4"
        >
          <Input label="Meeting Title" required value={meetingForm.title} onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Provider" value={meetingForm.provider} onChange={(e) => setMeetingForm({ ...meetingForm, provider: e.target.value as 'jitsi' | 'google_meet' })}>
              <option value="jitsi">Jitsi Meet</option>
              <option value="google_meet">Google Meet</option>
            </Select>
            <Input label="Duration (min)" type="number" min={5} value={meetingForm.durationMinutes} onChange={(e) => setMeetingForm({ ...meetingForm, durationMinutes: Number(e.target.value) })} />
          </div>
          <Input label="Scheduled Time" type="datetime-local" value={meetingForm.scheduledAt} onChange={(e) => setMeetingForm({ ...meetingForm, scheduledAt: e.target.value })} />
          <Input label="Custom URL (optional)" placeholder="Auto-generated for Jitsi if blank" value={meetingForm.url} onChange={(e) => setMeetingForm({ ...meetingForm, url: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMeetingModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create Meeting</Button>
          </div>
        </form>
      </Modal>

      <Modal open={roundModalOpen} onClose={() => setRoundModalOpen(false)} title="Create Competition Round">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!primaryHk) return;
            await apiRequest('/rounds', {
              method: 'POST',
              body: JSON.stringify({
                hackathonId: primaryHk.id,
                ...roundForm,
                startTime: new Date(roundForm.startTime).toISOString(),
                endTime: new Date(roundForm.endTime).toISOString(),
              }),
            });
            setRoundModalOpen(false);
            notify('Round added', 'Schedule updated.', 'success');
            void loadAll();
          }}
          className="space-y-4"
        >
          <Input label="Round Name" required value={roundForm.name} onChange={(e) => setRoundForm({ ...roundForm, name: e.target.value })} />
          <Select label="Type" value={roundForm.type} onChange={(e) => setRoundForm({ ...roundForm, type: e.target.value as Round['type'] })}>
            <option value="ideation">Ideation</option>
            <option value="coding">Coding</option>
            <option value="prototype">Prototype</option>
            <option value="pitch">Pitch</option>
            <option value="final">Final</option>
          </Select>
          <Textarea label="Description" rows={2} value={roundForm.description} onChange={(e) => setRoundForm({ ...roundForm, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start" type="datetime-local" value={roundForm.startTime} onChange={(e) => setRoundForm({ ...roundForm, startTime: e.target.value })} />
            <Input label="End" type="datetime-local" value={roundForm.endTime} onChange={(e) => setRoundForm({ ...roundForm, endTime: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRoundModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save Round</Button>
          </div>
        </form>
      </Modal>

      <Modal open={certModalOpen} onClose={() => setCertModalOpen(false)} title="Issue Verifiable Certificate">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!primaryHk) return;
            await apiRequest('/certificates', { method: 'POST', body: JSON.stringify({ hackathonId: primaryHk.id, ...certForm }) });
            setCertModalOpen(false);
            notify('Certificate issued', 'Unique verification code generated.', 'success');
            void loadAll();
          }}
          className="space-y-4"
        >
          <Input label="Recipient Name" required value={certForm.recipientName} onChange={(e) => setCertForm({ ...certForm, recipientName: e.target.value })} />
          <Input label="Team Name" required value={certForm.teamName} onChange={(e) => setCertForm({ ...certForm, teamName: e.target.value })} />
          <Input label="Award Title" required value={certForm.awardTitle} onChange={(e) => setCertForm({ ...certForm, awardTitle: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCertModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Issue</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(previewCert)} onClose={() => setPreviewCert(null)} title="Certificate Verification QR">
        {previewCert && (
          <div className="flex flex-col items-center text-center space-y-4">
            <img src={previewCert.qr} alt={previewCert.cert.certificateCode} className="w-40 h-40 rounded border border-[#E5E7EB] p-2 bg-white" />
            <div>
              <p className="text-base font-display font-bold text-[#172033] dark:text-[#F8FAFC]">{previewCert.cert.recipientName}</p>
              <p className="text-xs text-[#3949AB] dark:text-[#93C5FD]">{previewCert.cert.awardTitle}</p>
              <p className="font-mono text-xs text-[#667085] dark:text-[#94A3B8] mt-1 tabular-nums">{previewCert.cert.certificateCode}</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
