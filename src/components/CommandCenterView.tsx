import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { ExternalLink, Plus, Radio } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { apiRequest, formatDateTime, getAuthToken } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { JudgeProfile, Meeting, Round, Team, TechnicalIssue } from '../types';
import { Button, Input, MetaLine, MetricBlock, Modal, Select, SkeletonRows, StatusText, Surface } from './ui';

interface CommandSnapshot {
  totalRegistered: number;
  activeTeams: number;
  activeRounds: number;
  ongoingMeetings: number;
  awaitingPresentation: number;
  judgesAvailable: number;
  totalJudges: number;
  pendingSubmissions: number;
  evaluationCompletionPct: number;
}

export function CommandCenterView({ hackathonId }: { hackathonId?: string }) {
  const { activeRole } = useAuth();
  const { notify } = useToast();
  const [snapshot, setSnapshot] = useState<CommandSnapshot | null>(null);
  const [queue, setQueue] = useState<Team[]>([]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [judges, setJudges] = useState<JudgeProfile[]>([]);
  const [issues, setIssues] = useState<TechnicalIssue[]>([]);
  const [activeHkId, setActiveHkId] = useState(hackathonId || '');
  const [socketConnected, setSocketConnected] = useState(false);
  const [liveFeed, setLiveFeed] = useState<{ id: string; text: string; time: string }[]>([]);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [newIssue, setNewIssue] = useState({ title: '', severity: 'medium' as 'low' | 'medium' | 'high' });

  const isStaff = activeRole && ['super_admin', 'org_owner', 'org_admin', 'organizer', 'judge'].includes(activeRole);

  const load = useCallback(async () => {
    const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
    const res = await apiRequest<{
      hackathonId: string;
      snapshot: CommandSnapshot;
      presentationQueue: Team[];
      rounds: Round[];
      meetings: Meeting[];
      judges: JudgeProfile[];
      issues: TechnicalIssue[];
    }>(`/command-center${qs}`);
    setActiveHkId(res.hackathonId);
    setSnapshot(res.snapshot);
    setQueue(res.presentationQueue);
    setRounds(res.rounds);
    setMeetings(res.meetings);
    setJudges(res.judges);
    setIssues(res.issues);
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    const socket = io({ auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    const pushFeed = (text: string) => {
      setLiveFeed((prev) => [
        { id: `${Date.now()}-${Math.random()}`, text, time: `${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST` },
        ...prev.slice(0, 9),
      ]);
      void load();
    };

    socket.on('queue:updated', (d: { teamName: string; presentationStatus: string }) =>
      pushFeed(`${d.teamName} moved to ${d.presentationStatus.replace('_', ' ')}`)
    );
    socket.on('judge:updated', (d: { name: string; availability: string }) =>
      pushFeed(`${d.name} availability set to ${d.availability.replace('_', ' ')}`)
    );
    socket.on('meeting:updated', (d: { title: string; status: string }) =>
      pushFeed(`Meeting "${d.title}" is now ${d.status}`)
    );
    socket.on('evaluation:submitted', (d: { teamName: string; judgeName: string }) =>
      pushFeed(`${d.judgeName} submitted evaluation for ${d.teamName}`)
    );
    socket.on('issue:created', (d: { title: string }) => pushFeed(`Issue reported: ${d.title}`));
    socket.on('issue:updated', (d: { title: string; status: string }) =>
      pushFeed(`Issue "${d.title}" marked ${d.status}`)
    );
    socket.on('submission:created', (d: { teamName: string }) => pushFeed(`New submission from ${d.teamName}`));

    return () => {
      socket.disconnect();
    };
  }, [load]);

  const updateQueue = async (teamId: string, presentationStatus: Team['presentationStatus']) => {
    try {
      await apiRequest(`/command-center/queue/${teamId}`, {
        method: 'PATCH',
        body: JSON.stringify({ presentationStatus }),
      });
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Unable to update queue', 'error');
    }
  };

  const updateJudgeStatus = async (judgeId: string, availability: JudgeProfile['availability']) => {
    try {
      await apiRequest(`/judges/${judgeId}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ availability }),
      });
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Unable to update status', 'error');
    }
  };

  const reportIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/command-center/issues', {
        method: 'POST',
        body: JSON.stringify({ hackathonId: activeHkId, ...newIssue }),
      });
      setNewIssue({ title: '', severity: 'medium' });
      setIssueModalOpen(false);
      notify('Issue logged', 'Broadcasted to Command Center.', 'success');
    } catch (err) {
      notify('Could not report issue', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const resolveIssue = async (issueId: string, status: TechnicalIssue['status']) => {
    try {
      await apiRequest(`/command-center/issues/${issueId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  if (!snapshot) return <SkeletonRows count={6} />;

  const chartData = [
    { name: 'Registered', value: snapshot.totalRegistered, color: '#172554' },
    { name: 'Teams', value: snapshot.activeTeams, color: '#3949AB' },
    { name: 'Awaiting Pitch', value: snapshot.awaitingPresentation, color: '#F59E0B' },
    { name: 'Judges Ready', value: snapshot.judgesAvailable, color: '#14B8A6' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">
            Hackathon Command Center
          </h2>
          <div className="flex items-center gap-2 text-xs text-[#667085] dark:text-[#94A3B8] mt-1">
            <Radio className={`w-3.5 h-3.5 ${socketConnected ? 'text-[#14B8A6]' : 'text-[#F59E0B]'}`} />
            <span>{socketConnected ? 'Live WebSocket stream connected' : 'Reconnecting to live stream...'}</span>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setIssueModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          Report Technical Issue
        </Button>
      </div>

      {/* Live Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricBlock label="Registered Participants" value={snapshot.totalRegistered} />
        <MetricBlock label="Active Teams" value={snapshot.activeTeams} note={`${snapshot.awaitingPresentation} awaiting presentation`} />
        <MetricBlock label="Judges Available" value={`${snapshot.judgesAvailable} / ${snapshot.totalJudges}`} note={`${snapshot.ongoingMeetings} live meetings`} />
        <MetricBlock label="Evaluation Completion" value={`${snapshot.evaluationCompletionPct}%`} note={`${snapshot.activeRounds} active rounds`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Presentation Queue */}
        <Surface className="lg:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">
              Presentation Queue
            </h3>
            <MetaLine items={[`${queue.length} teams`]} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b glass-divider text-[#475569] dark:text-[#94A3B8]">
                  <th className="py-2 pr-3 font-medium">Team</th>
                  <th className="py-2 px-3 font-medium">Track</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  {isStaff && <th className="py-2 pl-3 font-medium text-right">Queue Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {queue.map((t) => (
                  <tr key={t.id} className="hover:bg-white/35 dark:hover:bg-white/5 transition-colors">
                    <td className="py-3 pr-3 font-medium text-[#0F172A] dark:text-[#F8FAFC]">{t.name}</td>
                    <td className="py-3 px-3 text-[#475569] dark:text-[#94A3B8]">{t.track}</td>
                    <td className="py-3 px-3"><StatusText status={t.presentationStatus} /></td>
                    {isStaff && (
                      <td className="py-3 pl-3 text-right">
                        <select
                          aria-label={`Queue status for ${t.name}`}
                          value={t.presentationStatus}
                          onChange={(e) => void updateQueue(t.id, e.target.value as Team['presentationStatus'])}
                          className="px-2.5 py-1 text-xs rounded-lg glass-input text-[#0F172A] dark:text-[#F8FAFC]"
                        >
                          <option value="waiting">Waiting</option>
                          <option value="in_queue">In Queue</option>
                          <option value="presenting">Presenting</option>
                          <option value="completed">Completed</option>
                        </select>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>

        {/* Operational Breakdown Chart */}
        <Surface className="lg:col-span-5 p-5 space-y-4">
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">
            Operations Snapshot
          </h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: 'rgba(11, 18, 34, 0.85)',
                    backdropFilter: 'blur(12px)',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Judges Status */}
        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Judge Availability</h3>
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {judges.map((j) => (
              <div key={j.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">{j.name}</p>
                  <p className="text-[#475569] dark:text-[#94A3B8] truncate">{j.expertise.join(', ')}</p>
                </div>
                {isStaff ? (
                  <select
                    aria-label={`Availability for ${j.name}`}
                    value={j.availability}
                    onChange={(e) => void updateJudgeStatus(j.id, e.target.value as JudgeProfile['availability'])}
                    className="px-2 py-1 text-xs rounded-lg glass-input text-[#0F172A] dark:text-[#F8FAFC]"
                  >
                    <option value="available">Available</option>
                    <option value="in_session">In Session</option>
                    <option value="offline">Offline</option>
                  </select>
                ) : (
                  <StatusText status={j.availability} />
                )}
              </div>
            ))}
          </div>
        </Surface>

        {/* Active Meetings */}
        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Meeting Rooms</h3>
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {meetings.map((m) => (
              <div key={m.id} className="py-2.5 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-[#172033] dark:text-[#F8FAFC] truncate">{m.title}</p>
                  <StatusText status={m.status} />
                </div>
                <div className="flex items-center justify-between text-[#667085] dark:text-[#94A3B8]">
                  <span>{formatDateTime(m.scheduledAt)}</span>
                  <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#3B82F6] hover:underline">
                    Join <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </Surface>

        {/* Issues & Live Stream Log */}
        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Technical Issues</h3>
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {issues.map((iss) => (
              <div key={iss.id} className="py-2.5 space-y-1 text-xs">
                <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{iss.title}</p>
                <div className="flex items-center justify-between gap-2">
                  <MetaLine items={[iss.reportedBy, iss.severity]} />
                  {isStaff && activeRole !== 'judge' ? (
                    <select
                      aria-label={`Issue status ${iss.title}`}
                      value={iss.status}
                      onChange={(e) => void resolveIssue(iss.id, e.target.value as TechnicalIssue['status'])}
                      className="px-2 py-0.5 text-xs rounded-lg glass-input text-[#0F172A] dark:text-[#F8FAFC]"
                    >
                      <option value="open">Open</option>
                      <option value="investigating">Investigating</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  ) : (
                    <StatusText status={iss.status} />
                  )}
                </div>
              </div>
            ))}
          </div>
          {liveFeed.length > 0 && (
            <div className="pt-3 border-t glass-divider space-y-1">
              <p className="text-xs font-semibold text-[#667085] dark:text-[#94A3B8]">Recent Socket Events</p>
              {liveFeed.slice(0, 3).map((ev) => (
                <p key={ev.id} className="text-xs text-[#667085] dark:text-[#94A3B8] tabular-nums">
                  {ev.time} — {ev.text}
                </p>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Upcoming Schedule */}
      <Surface className="p-5 space-y-3">
        <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Round Schedule</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {rounds.map((r) => (
            <div key={r.id} className="p-3.5 rounded-xl glass-subtle space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] truncate">{r.name}</p>
                <StatusText status={r.status} />
              </div>
              <p className="text-xs text-[#667085] dark:text-[#94A3B8] tabular-nums">{formatDateTime(r.endTime)}</p>
            </div>
          ))}
        </div>
      </Surface>

      <Modal open={issueModalOpen} onClose={() => setIssueModalOpen(false)} title="Report Technical Issue">
        <form onSubmit={reportIssue} className="space-y-4">
          <Input
            label="Issue Summary"
            required
            value={newIssue.title}
            onChange={(e) => setNewIssue({ ...newIssue, title: e.target.value })}
            placeholder="e.g., Audio drop in Jitsi Demo Room 2"
          />
          <Select
            label="Severity"
            value={newIssue.severity}
            onChange={(e) => setNewIssue({ ...newIssue, severity: e.target.value as 'low' | 'medium' | 'high' })}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setIssueModalOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Log Issue</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
