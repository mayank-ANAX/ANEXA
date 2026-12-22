import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  Award,
  Check,
  ExternalLink,
  FileText,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  Send,
  ShieldCheck,
  Trophy,
  Video,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate, getAuthToken } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { ChatMessage } from '../../types';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  Modal,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import { EventRoleTag, ProgressBar, safeHref, type WorkspaceModuleId } from './participantTypes';
import { LivePresentationPanel } from './LivePresentationPanel';

// ==========================================
// A. EVENT OVERVIEW
// ==========================================
export function WorkspaceOverviewModule({
  hackathonId,
  onSelectModule,
}: {
  hackathonId: string;
  onSelectModule: (m: WorkspaceModuleId) => void;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    hackathon: {
      title: string; tagline: string; description: string; mode: string; status: string;
      startDate: string; endDate: string; registrationDeadline: string; prizePool: string;
      minTeamSize: number; maxTeamSize: number; tracks: string[];
    };
    organization: { name: string; contactEmail?: string } | null;
    registration: { status: string; trackPreference: string } | null;
    eventRole: 'team_leader' | 'participant';
    displayStatus: string;
    team: { name: string; track: string; status: string; memberCount: number; maxTeamSize: number; isLeader: boolean } | null;
    currentRound: { name: string; status: string; endTime: string } | null;
    nextDeadline: string;
    project: { title: string; progressPct: number } | null;
    submissionsCount: number;
    latestAnnouncements: { id: string; title: string; body: string; createdAt: string }[];
    upcomingSessions: { id: string; title: string; type: string; startTime: string; hostName: string; location: string }[];
    organizerContact: { name: string; email: string };
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<typeof data>(`/participant/events/${hackathonId}/overview`)
      .then((res) => setData(res))
      .catch((err) => notify('Overview error', err instanceof Error ? err.message : 'Error', 'error'))
      .finally(() => setLoading(false));
  }, [hackathonId, notify]);

  if (loading && !data) return <SkeletonRows count={4} />;
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Surface className="lg:col-span-8 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <MetaLine items={[data.organization?.name || '', data.hackathon.mode.replace('_', ' '), `${formatShortDate(data.hackathon.startDate)} – ${formatShortDate(data.hackathon.endDate)}`]} />
            <div className="flex items-center gap-2">
              <EventRoleTag role={data.eventRole} />
              <StatusText status={data.displayStatus} />
            </div>
          </div>
          <p className="text-xs text-[#0F172A] dark:text-[#E2E8F0] leading-relaxed">{data.hackathon.description}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl glass-subtle">
              <p className="text-[#64748B]">Registration</p>
              <p className="font-semibold capitalize text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">{data.registration?.status || 'Approved'}</p>
            </div>
            <div className="p-3 rounded-xl glass-subtle">
              <p className="text-[#64748B]">Current Stage</p>
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 truncate">{data.currentRound?.name || 'Event Open'}</p>
            </div>
            <div className="p-3 rounded-xl glass-subtle">
              <p className="text-[#64748B]">Next Deadline</p>
              <p className="font-semibold text-[#B45309] dark:text-[#FBBF24] mt-0.5 tabular-nums">{formatShortDate(data.nextDeadline)}</p>
            </div>
            <div className="p-3 rounded-xl glass-subtle">
              <p className="text-[#64748B]">Submissions</p>
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 tabular-nums">{data.submissionsCount}</p>
            </div>
          </div>
          {data.project && (
            <div className="space-y-1.5 pt-2">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Project: {data.project.title}</span>
                <span className="tabular-nums text-[#0D9488] dark:text-[#2DD4BF] font-semibold">{data.project.progressPct}%</span>
              </div>
              <ProgressBar value={data.project.progressPct} />
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="primary" size="sm" onClick={() => onSelectModule('submissions')}>Go to Submissions</Button>
            <Button variant="secondary" size="sm" onClick={() => onSelectModule('team')}>Team Workspace</Button>
            <Button variant="secondary" size="sm" onClick={() => onSelectModule('project')}>Project Workspace</Button>
            <Button variant="secondary" size="sm" onClick={() => onSelectModule('rooms')}>Virtual Rooms</Button>
          </div>
        </Surface>

        <div className="lg:col-span-4 space-y-4">
          <Surface className="p-5 space-y-2.5 text-xs">
            <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Team & Organizer</h4>
            <p><span className="text-[#64748B]">Your Team:</span> <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{data.team ? `${data.team.name} (${data.team.memberCount}/${data.team.maxTeamSize})` : 'Not in a team yet'}</strong></p>
            <p><span className="text-[#64748B]">Prize Pool:</span> <strong className="text-[#0D9488] dark:text-[#2DD4BF]">{data.hackathon.prizePool}</strong></p>
            <div className="pt-2 border-t glass-divider space-y-1">
              <p className="text-[#64748B]">Organizer Contact</p>
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{data.organizerContact.name}</p>
              {data.organizerContact.email && <p className="text-[#2563EB] dark:text-[#93C5FD]">{data.organizerContact.email}</p>}
            </div>
          </Surface>

          <Surface className="p-5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Latest Updates</h4>
              <button type="button" onClick={() => onSelectModule('announcements')} className="text-[#2563EB] dark:text-[#93C5FD] hover:underline cursor-pointer">All</button>
            </div>
            {data.latestAnnouncements.length === 0 ? (
              <p className="text-[#64748B]">No announcements yet.</p>
            ) : (
              data.latestAnnouncements.map((a) => (
                <div key={a.id} className="space-y-0.5 py-1.5 border-b glass-divider last:border-b-0">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</p>
                  <p className="text-[#475569] dark:text-[#94A3B8] line-clamp-2">{a.body}</p>
                </div>
              ))
            )}
          </Surface>
        </div>
      </div>

      {data.upcomingSessions.length > 0 && (
        <Surface className="p-5 space-y-3">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Upcoming Sessions</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {data.upcomingSessions.map((s) => (
              <div key={s.id} className="p-3 rounded-xl glass-subtle space-y-0.5">
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{s.title}</p>
                <MetaLine items={[s.hostName, s.location, formatDateTime(s.startTime)]} />
              </div>
            ))}
          </div>
        </Surface>
      )}
    </div>
  );
}

// ==========================================
// B. ANNOUNCEMENTS
// ==========================================
export function WorkspaceAnnouncementsModule({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [items, setItems] = useState<{ id: string; source: string; title: string; body: string; priority: string; pinned: boolean; createdBy: string; createdAt: string; read: boolean }[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ announcements: typeof items }>(`/participant/events/${hackathonId}/announcements`);
      setItems(res.announcements);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={3} />;
  if (items.length === 0) return <EmptyState title="No announcements yet" description="Official organizer updates for this hackathon will appear here." />;

  return (
    <div className="space-y-3">
      {items.map((a) => (
        <Surface key={a.id} className={`p-5 space-y-2 text-xs ${a.read ? 'opacity-80' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {a.pinned && <Pin className="w-3.5 h-3.5 text-[#F59E0B]" />}
              {!a.read && <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />}
              <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</h4>
              <StatusText status={a.priority === 'high' ? 'high' : a.source} />
            </div>
            {!a.read && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await apiRequest(`/participant/events/${hackathonId}/announcements/${a.id}/read`, { method: 'POST' });
                  notify('Marked as read', a.title, 'info');
                  void load();
                }}
              >
                <Check className="w-3.5 h-3.5" /> Mark Read
              </Button>
            )}
          </div>
          <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">{a.body}</p>
          <MetaLine items={[a.createdBy, formatDateTime(a.createdAt)]} />
        </Surface>
      ))}
    </div>
  );
}

// ==========================================
// C. ROUNDS & TIMELINE (Future-round material gating)
// ==========================================
export function WorkspaceRoundsModule({ hackathonId }: { hackathonId: string }) {
  const [rounds, setRounds] = useState<{
    id: string; name: string; order: number; type: string; status: string;
    startTime: string; endTime: string; description: string; materialsReleased: boolean;
    deliverables: string[]; eligibilityNote: string; submissionInstructions: string;
    evaluationCriteria: { id: string; name: string; weight: number; maxScore: number }[] | null;
    submitted: boolean; submissionStatus: string | null;
  }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ rounds: typeof rounds }>(`/participant/events/${hackathonId}/rounds`)
      .then((res) => setRounds(res.rounds))
      .finally(() => setLoading(false));
  }, [hackathonId]);

  if (loading) return <SkeletonRows count={3} />;
  if (rounds.length === 0) return <EmptyState title="No rounds published yet" description="The organizer has not published competition rounds yet." />;

  return (
    <div className="space-y-4">
      {rounds.map((r) => (
        <Surface key={r.id} className="p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <MetaLine items={[`Stage ${r.order}`, r.type, `${formatDateTime(r.startTime)} → ${formatDateTime(r.endTime)}`]} />
              <h4 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 flex items-center gap-2">
                {r.name}
                {!r.materialsReleased && <Lock className="w-3.5 h-3.5 text-[#64748B]" />}
              </h4>
            </div>
            <div className="flex items-center gap-2">
              {r.submitted && <StatusText status={r.submissionStatus || 'submitted'} />}
              <StatusText status={r.status} />
            </div>
          </div>
          <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">{r.description}</p>
          {r.materialsReleased && r.deliverables.length > 0 && (
            <div>
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1">Deliverables</p>
              <div className="flex flex-wrap gap-1.5">
                {r.deliverables.map((d) => (
                  <span key={d} className="px-2 py-0.5 rounded-lg glass-subtle text-[11px] text-[#0F172A] dark:text-[#E2E8F0]">{d}</span>
                ))}
              </div>
            </div>
          )}
          {r.materialsReleased && r.evaluationCriteria && (
            <div className="pt-2 border-t glass-divider">
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5">Released Evaluation Criteria</p>
              <div className="flex flex-wrap gap-2">
                {r.evaluationCriteria.map((c) => (
                  <span key={c.id} className="px-2.5 py-1 rounded-lg glass-subtle text-[11px]">
                    {c.name} <strong className="text-[#2563EB] dark:text-[#93C5FD]">{c.weight}%</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </Surface>
      ))}
    </div>
  );
}

// ==========================================
// G. MENTORSHIP
// ==========================================
export function WorkspaceMentorshipModule({
  hackathonId,
  onGoTeam,
  onOpenMentorshipHub,
}: {
  hackathonId: string;
  onGoTeam: () => void;
  onOpenMentorshipHub?: () => void;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    mentorshipEnabled: boolean;
    isMentorForEvent?: boolean;
    team: { id: string; name: string } | null;
    mentors: { id: string; name: string; title: string; organizationName: string; expertise: string[]; availabilitySlots: string[]; bio: string }[];
    sessions: { id: string; mentorName: string; topic: string; preferredSlot: string; status: string; meetingUrl?: string; feedback?: string }[];
    incomingRequests?: { id: string; teamName: string; topic: string; preferredSlot: string; status: string }[];
    resources: { id: string; title: string; urlOrRef: string; description?: string }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<{ id: string; name: string; availabilitySlots: string[] } | null>(null);
  const [form, setForm] = useState({ topic: '', question: '', preferredSlot: '' });

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<typeof data>(`/participant/events/${hackathonId}/mentorship`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonRows count={3} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      {data.isMentorForEvent && (
        <Surface className="p-5 space-y-3 border border-[#14B8A6]/30 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0F766E] dark:text-[#2DD4BF]">
                Authorized Event Mentor
              </p>
              <h4 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {data.incomingRequests?.length || 0} Mentorship Request(s) Assigned To You
              </h4>
            </div>
            {onOpenMentorshipHub && (
              <Button variant="primary" size="sm" onClick={onOpenMentorshipHub}>
                Manage in Mentorship Hub
              </Button>
            )}
          </div>
          {data.incomingRequests && data.incomingRequests.length > 0 && (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.incomingRequests.slice(0, 4).map((req) => (
                <div key={req.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{req.topic} — {req.teamName}</p>
                    <MetaLine items={[req.preferredSlot]} />
                  </div>
                  <StatusText status={req.status} />
                </div>
              ))}
            </div>
          )}
        </Surface>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.mentors.length === 0 ? (
          <EmptyState title="No mentors assigned yet" description="Mentors for this hackathon will appear here once assigned by the organizer." />
        ) : (
          data.mentors.map((m) => (
            <Surface key={m.id} className="p-5 space-y-3 text-xs">
              <div>
                <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.name}</h4>
                <p className="text-[#475569] dark:text-[#94A3B8]">{m.title} · {m.organizationName}</p>
              </div>
              <MetaLine items={m.expertise} />
              <p className="text-[#475569] dark:text-[#94A3B8]">{m.bio}</p>
              <p className="text-[11px] text-[#0D9488] dark:text-[#2DD4BF]">Slots: {m.availabilitySlots.join(' · ')}</p>
              {data.mentorshipEnabled && data.team ? (
                <Button variant="secondary" size="sm" onClick={() => { setTarget(m); setForm({ topic: '', question: '', preferredSlot: m.availabilitySlots[0] || '' }); }}>
                  Request Session
                </Button>
              ) : !data.team && !data.isMentorForEvent ? (
                <Button variant="ghost" size="sm" onClick={onGoTeam}>Join a team to book</Button>
              ) : null}
            </Surface>
          ))
        )}
      </div>

      {data.sessions.length > 0 && (
        <Surface className="p-5 space-y-3 text-xs">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Your Mentorship Sessions & Feedback</h4>
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {data.sessions.map((s) => (
              <div key={s.id} className="py-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{s.topic} — {s.mentorName}</p>
                    <MetaLine items={[s.preferredSlot]} />
                  </div>
                  <div className="flex items-center gap-2">
                    {safeHref(s.meetingUrl) && (
                      <a href={safeHref(s.meetingUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                        Join <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <StatusText status={s.status} />
                  </div>
                </div>
                {s.feedback && (
                  <p className="p-2.5 rounded-lg bg-[#14B8A6]/10 border border-[#14B8A6]/25 text-[#0F172A] dark:text-[#E2E8F0]">
                    <strong>Feedback:</strong> {s.feedback}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Surface>
      )}

      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title={`Request Mentor Session — ${target?.name || ''}`}>
        {target && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/participant/events/${hackathonId}/mentorship/requests`, {
                  method: 'POST',
                  body: JSON.stringify({ mentorId: target.id, ...form }),
                });
                setTarget(null);
                notify('Session requested', `Sent request to ${target.name}.`, 'success');
                void load();
              } catch (err) {
                notify('Request failed', err instanceof Error ? err.message : 'Unable to book session.', 'error');
              }
            }}
            className="space-y-4"
          >
            <Input label="Topic" required value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
            <Select label="Preferred Slot (IST)" value={form.preferredSlot} onChange={(e) => setForm({ ...form, preferredSlot: e.target.value })}>
              {target.availabilitySlots.map((sl) => <option key={sl} value={sl}>{sl}</option>)}
            </Select>
            <Textarea label="Your Question" required rows={3} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setTarget(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Send Request</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

// ==========================================
// H. VIRTUAL ROOMS & REAL-TIME TEAM CHAT
// ==========================================
export function WorkspaceRoomsModule({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    team: { id: string; name: string; sharedResources: { id: string; title: string; url: string; addedBy: string }[] } | null;
    defaultMeetingUrl: string;
    meetingProvider: string;
    meetings: { id: string; title: string; provider: string; url: string; hostName: string; scheduledAt: string; status: string; roomType?: string }[];
    workshopRooms: { id: string; title: string; type: string; hostName: string; startTime: string; meetingUrl?: string; location: string }[];
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [resForm, setResForm] = useState({ title: '', url: '' });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [rm, ch] = await Promise.all([
        apiRequest<typeof data>(`/participant/events/${hackathonId}/rooms`),
        apiRequest<{ messages: ChatMessage[] }>(`/participant/events/${hackathonId}/team-chat`),
      ]);
      setData(rm);
      setMessages(ch.messages);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const teamId = data?.team?.id;
    const token = getAuthToken();
    if (!teamId || !token) return;
    const socket = io({ auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => socket.emit('room:join-team', teamId));
    socket.on('chat:message', (msg: ChatMessage) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });
    socket.on('team:resource_added', () => void load());
    return () => {
      socket.emit('room:leave-team', teamId);
      socket.disconnect();
    };
  }, [data?.team?.id, load]);

  if (loading && !data) return <SkeletonRows count={4} />;
  if (!data) return null;

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    try {
      const res = await apiRequest<{ message: ChatMessage }>(`/participant/events/${hackathonId}/team-chat`, {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err) {
      notify('Send failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <LivePresentationPanel hackathonId={hackathonId} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <Surface className="lg:col-span-7 flex flex-col h-[460px]">
        <div className="px-5 py-3.5 border-b glass-divider flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#2563EB] dark:text-[#93C5FD]" />
            <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              {data.team ? `Team Room — ${data.team.name}` : 'Team Collaboration Room'}
            </h4>
          </div>
          {safeHref(data.defaultMeetingUrl) && (
            <a href={safeHref(data.defaultMeetingUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] dark:text-[#93C5FD] hover:underline">
              <Video className="w-3.5 h-3.5" /> Event Lobby
            </a>
          )}
        </div>
        {data.team ? (
          <>
            <div className="flex-1 overflow-y-auto p-5 space-y-3 hs-scrollbar">
              {messages.length === 0 ? (
                <p className="text-xs text-[#64748B]">Start collaborating with your teammates in real time.</p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="space-y-0.5">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.senderName}</span>
                      <span className="text-[#64748B] tabular-nums">{formatDateTime(m.createdAt)}</span>
                    </div>
                    <p className="text-xs text-[#0F172A] dark:text-[#F1F5F9] glass-subtle rounded-xl px-3 py-2 inline-block max-w-lg">{m.content}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={sendChat} className="p-4 border-t glass-divider flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Message your team..."
                className="flex-1 px-3 py-2 text-xs rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9]"
              />
              <Button type="submit" variant="primary" size="sm"><Send className="w-3.5 h-3.5" />Send</Button>
            </form>
          </>
        ) : (
          <div className="p-6">
            <EmptyState title="Join a team for private chat" description="Team collaboration rooms are isolated to team members only." />
          </div>
        )}
      </Surface>

      <div className="lg:col-span-5 space-y-4">
        <Surface className="p-5 space-y-3 text-xs">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Authorized Virtual Rooms</h4>
          {data.meetings.length === 0 && data.workshopRooms.length === 0 ? (
            <p className="text-[#64748B]">No rooms scheduled yet.</p>
          ) : (
            <div className="space-y-2">
              {data.meetings.map((m) => (
                <div key={m.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{m.title}</p>
                    <MetaLine items={[m.hostName, formatDateTime(m.scheduledAt)]} />
                  </div>
                  {safeHref(m.url) && (
                    <a href={safeHref(m.url)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] shrink-0">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
              {data.workshopRooms.map((w) => (
                <div key={w.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{w.title}</p>
                    <MetaLine items={[w.type, w.location]} />
                  </div>
                  {safeHref(w.meetingUrl) && (
                    <a href={safeHref(w.meetingUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] shrink-0">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </Surface>

        {data.team && (
          <Surface className="p-5 space-y-3 text-xs">
            <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Team Shared Links</h4>
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.team.sharedResources.map((r) => (
                safeHref(r.url) ? (
                  <a key={r.id} href={safeHref(r.url)!} target="_blank" rel="noreferrer" className="py-2 flex items-center justify-between text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                    <span className="truncate">{r.title}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ) : null
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest(`/participant/events/${hackathonId}/team/resources`, {
                  method: 'POST',
                  body: JSON.stringify(resForm),
                });
                setResForm({ title: '', url: '' });
                notify('Resource shared', 'Added to your team room.', 'success');
                void load();
              }}
              className="space-y-2 pt-2 border-t glass-divider"
            >
              <Input placeholder="Link label" required value={resForm.title} onChange={(e) => setResForm({ ...resForm, title: e.target.value })} />
              <Input placeholder="https://..." type="url" required value={resForm.url} onChange={(e) => setResForm({ ...resForm, url: e.target.value })} />
              <Button type="submit" variant="secondary" size="sm" className="w-full"><Plus className="w-3.5 h-3.5" />Add Link</Button>
            </form>
          </Surface>
        )}
      </div>
      </div>
    </div>
  );
}

// ==========================================
// I. RESOURCES
// ==========================================
export function WorkspaceResourcesModule({ hackathonId }: { hackathonId: string }) {
  const [data, setData] = useState<{
    problemStatements: { id: string; title: string; track: string; description: string }[];
    rules: string; eligibility: string; prizePool: string; tracks: string[];
    documents: { id: string; title: string; fileName: string; mimeNote: string; urlOrRef: string; description?: string; uploadedBy: string; version: number }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<typeof data>(`/participant/events/${hackathonId}/resources`)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [hackathonId]);

  if (loading && !data) return <SkeletonRows count={3} />;
  if (!data) return null;

  return (
    <div className="space-y-5 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-2">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Rules & Guidelines</h4>
          <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">{data.rules}</p>
        </Surface>
        <Surface className="p-5 space-y-2">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Eligibility & Rewards</h4>
          <p className="text-[#475569] dark:text-[#94A3B8]">{data.eligibility}</p>
          <p className="font-semibold text-[#0D9488] dark:text-[#2DD4BF] pt-1">Prize Pool: {data.prizePool}</p>
        </Surface>
      </div>

      {data.problemStatements.length > 0 && (
        <Surface className="p-5 space-y-3">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Problem Statements</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.problemStatements.map((ps) => (
              <div key={ps.id} className="p-3.5 rounded-xl glass-subtle space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{ps.title}</p>
                  <span className="text-[11px] text-[#2563EB] dark:text-[#93C5FD]">{ps.track}</span>
                </div>
                <p className="text-[#475569] dark:text-[#94A3B8]">{ps.description}</p>
              </div>
            ))}
          </div>
        </Surface>
      )}

      <Surface className="p-5 space-y-3">
        <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Published Documents & Learning Materials</h4>
        {data.documents.length === 0 ? (
          <p className="text-[#64748B]">No organizer documents published for this hackathon yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.documents.map((d) => (
              <div key={d.id} className="p-3.5 rounded-xl glass-subtle flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                    <span className="truncate">{d.title}</span>
                  </p>
                  {d.description && <p className="text-[#475569] dark:text-[#94A3B8]">{d.description}</p>}
                  <MetaLine items={[d.mimeNote, `v${d.version}`, d.uploadedBy]} />
                </div>
                {safeHref(d.urlOrRef) && (
                  <a href={safeHref(d.urlOrRef)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] shrink-0" aria-label="Open resource">
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}

// ==========================================
// J. LEADERBOARD
// ==========================================
export function WorkspaceLeaderboardModule({ hackathonId }: { hackathonId: string }) {
  const [data, setData] = useState<{
    visible: boolean; resultsPublished: boolean; message?: string;
    entries: { rank: number; teamId: string; teamName: string; track: string; status: string; projectTitle: string; score: number | null; isMyTeam: boolean }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<typeof data>(`/participant/events/${hackathonId}/leaderboard`)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [hackathonId]);

  if (loading && !data) return <SkeletonRows count={3} />;
  if (!data?.visible) {
    return <EmptyState title="Leaderboard Not Published Yet" description={data?.message || 'Scores and rankings remain hidden until released by the event organizer.'} />;
  }

  return (
    <Surface className="overflow-hidden">
      <div className="px-5 py-4 border-b glass-divider flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#F59E0B]" />
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            {data.resultsPublished ? 'Final Published Leaderboard' : 'Team Standings (Scores Hidden Until Results Published)'}
          </h4>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b glass-divider text-left text-[#475569] dark:text-[#94A3B8]">
              <th className="py-2.5 px-4">Rank</th>
              <th className="py-2.5 px-4">Team</th>
              <th className="py-2.5 px-4">Track</th>
              <th className="py-2.5 px-4">Project</th>
              <th className="py-2.5 px-4">Status</th>
              {data.resultsPublished && <th className="py-2.5 px-4 text-right">Score</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {data.entries.map((e) => (
              <tr key={e.teamId} className={e.isMyTeam ? 'bg-[#3B82F6]/10' : ''}>
                <td className="py-3 px-4 font-mono font-bold tabular-nums">#{e.rank}</td>
                <td className="py-3 px-4 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  {e.teamName} {e.isMyTeam && <span className="text-[10px] text-[#2563EB] dark:text-[#93C5FD] ml-1">(You)</span>}
                </td>
                <td className="py-3 px-4 text-[#475569] dark:text-[#94A3B8]">{e.track}</td>
                <td className="py-3 px-4 text-[#475569] dark:text-[#94A3B8]">{e.projectTitle}</td>
                <td className="py-3 px-4"><StatusText status={e.status} /></td>
                {data.resultsPublished && <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">{e.score ?? '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Surface>
  );
}

// ==========================================
// K. CERTIFICATES & REWARDS
// ==========================================
export function WorkspaceCertificatesModule({ hackathonId }: { hackathonId: string }) {
  const [data, setData] = useState<{
    prizePool: string; resultsPublished: boolean; eligibleForParticipation: boolean; teamStatus: string | null;
    certificates: { id: string; certificateCode: string; awardTitle: string; hackathonTitle: string; organizationName: string; issuedAt: string }[];
  } | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<typeof data>(`/participant/events/${hackathonId}/certificates`)
      .then(async (res) => {
        setData(res);
        const qrs: Record<string, string> = {};
        for (const c of res?.certificates || []) {
          const url = `${window.location.origin}/?verify=${encodeURIComponent(c.certificateCode)}`;
          qrs[c.id] = await QRCode.toDataURL(url, { width: 140, margin: 1 });
        }
        setQrMap(qrs);
      })
      .finally(() => setLoading(false));
  }, [hackathonId]);

  if (loading && !data) return <SkeletonRows count={3} />;
  if (!data) return null;

  return (
    <div className="space-y-5">
      <Surface className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 font-semibold text-[#0D9488] dark:text-[#2DD4BF]">
            <ShieldCheck className="w-4 h-4" />
            Eligibility & Rewards
          </div>
          <p className="text-[#475569] dark:text-[#94A3B8]">
            Participation certificate eligibility: <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{data.eligibleForParticipation ? 'Eligible' : 'Pending approval'}</strong> · Prize pool: {data.prizePool}
          </p>
        </div>
        {data.teamStatus && <StatusText status={data.teamStatus} />}
      </Surface>

      {data.certificates.length === 0 ? (
        <EmptyState title="No certificates issued yet" description="Certificates appear here once officially authorized and issued by the event organizer." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.certificates.map((c) => (
            <Surface key={c.id} className="p-5 flex items-start justify-between gap-4 text-xs">
              <div className="space-y-1.5">
                <p className="font-mono text-[#2563EB] dark:text-[#93C5FD]">{c.certificateCode}</p>
                <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[#F59E0B]" />
                  {c.awardTitle}
                </h4>
                <p className="text-[#475569] dark:text-[#94A3B8]">{c.hackathonTitle}</p>
                <MetaLine items={[c.organizationName, formatShortDate(c.issuedAt)]} />
              </div>
              {qrMap[c.id] && (
                <img src={qrMap[c.id]} alt={c.certificateCode} className="w-20 h-20 rounded-xl bg-white p-1 border border-[#E2E8F0] shrink-0" />
              )}
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}

// ==========================================
// L. HELP & SUPPORT
// ==========================================
export function WorkspaceSupportModule({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [tickets, setTickets] = useState<{
    id: string; title: string; description: string; category: string; priority: string; status: string;
    assignedTo: string; resolutionNote: string;
    responses: { id: string; author: string; text: string; createdAt: string }[];
    createdAt: string;
  }[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ title: '', description: '', category: 'technical', priority: 'medium' });

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ tickets: typeof tickets }>(`/participant/events/${hackathonId}/support`);
      setTickets(res.tickets);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={3} />;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <Surface className="lg:col-span-5 p-5">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiRequest(`/participant/events/${hackathonId}/support`, {
                method: 'POST',
                body: JSON.stringify(form),
              });
              setForm({ title: '', description: '', category: 'technical', priority: 'medium' });
              notify('Support ticket submitted', 'The event organizer will respond here.', 'success');
              void load();
            } catch (err) {
              notify('Submit failed', err instanceof Error ? err.message : 'Error', 'error');
            }
          }}
          className="space-y-3"
        >
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Submit Support Request</h4>
          <Input label="Subject" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Briefly summarize your issue" />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="registration">Registration</option>
              <option value="team">Team Issue</option>
              <option value="submission">Submission</option>
              <option value="technical">Technical</option>
              <option value="eligibility">Eligibility</option>
              <option value="other">Other</option>
            </Select>
            <Select label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </Select>
          </div>
          <Textarea label="Description" required rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <Button type="submit" variant="primary" size="sm" className="w-full">Submit Request</Button>
        </form>
      </Surface>

      <div className="lg:col-span-7 space-y-3">
        <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Your Event Tickets</h4>
        {tickets.length === 0 ? (
          <EmptyState title="No support requests" description="Ask questions about rules, submissions, teams, or technical issues." />
        ) : (
          tickets.map((t) => (
            <Surface key={t.id} className="p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{t.title}</p>
                  <MetaLine items={[t.category, t.priority, formatDateTime(t.createdAt)]} />
                </div>
                <StatusText status={t.status} />
              </div>
              <p className="text-[#475569] dark:text-[#94A3B8]">{t.description}</p>
              {t.responses.length > 0 && (
                <div className="pt-2 border-t glass-divider space-y-1.5">
                  {t.responses.map((r) => (
                    <div key={r.id} className="p-2.5 rounded-lg glass-subtle">
                      <p className="font-semibold text-[#2563EB] dark:text-[#93C5FD]">{r.author}</p>
                      <p className="text-[#0F172A] dark:text-[#E2E8F0]">{r.text}</p>
                    </div>
                  ))}
                </div>
              )}
              {t.resolutionNote && (
                <p className="p-2.5 rounded-lg bg-[#14B8A6]/10 border border-[#14B8A6]/30 text-[#0F172A] dark:text-[#E2E8F0]">
                  <strong>Resolution:</strong> {t.resolutionNote}
                </p>
              )}
            </Surface>
          ))
        )}
      </div>
    </div>
  );
}
