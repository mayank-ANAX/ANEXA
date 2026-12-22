import React, { useCallback, useEffect, useState } from 'react';
import { Code2, ExternalLink, Plus, Send, Sparkles, Trash2 } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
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
import { LiveJudgingQueuePanel } from '../LiveJudgingQueuePanel';

// ---------------------------------------------------------------------------
// 12. COMMUNICATION CENTER (strictly event-scoped)
// ---------------------------------------------------------------------------
export function OrganizerCommsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    announcements: { id: string; title: string; body: string; status: string; recipientCount: number; createdBy: string; createdAt: string }[];
    templates: { id: string; name: string; title: string; body: string }[];
    capabilities: { canSend: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ title: '', body: '', audience: 'all_participants' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/communications`);
      setData(res);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Communication Center
        </h1>
        <MetaLine items={[`${data.announcements.length} event announcement(s)`, 'Scoped exclusively to this hackathon']} />
      </div>

      {data.capabilities.canSend && (
        <Surface className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Compose Event Announcement</h2>
            {data.templates.length > 0 && (
              <Select
                value=""
                onChange={(e) => {
                  const t = data.templates.find((x) => x.id === e.target.value);
                  if (t) setForm({ ...form, title: t.title, body: t.body });
                }}
                className="min-w-[180px]"
              >
                <option value="">Insert template...</option>
                {data.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            )}
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <Select label="Audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
              <option value="all_participants">All Participants</option>
              <option value="team_leaders">Team Leaders</option>
              <option value="judges">Judges</option>
              <option value="mentors">Mentors</option>
              <option value="staff">Event Staff</option>
            </Select>
          </div>
          <Textarea label="Message" rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={!form.title.trim() || !form.body.trim()}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/communications`, {
                  method: 'POST',
                  body: JSON.stringify(form),
                });
                notify('Sent', 'In-app event notifications dispatched.', 'success');
                setForm({ title: '', body: '', audience: 'all_participants' });
                await load();
              }}
            >
              <Send className="w-3.5 h-3.5" /> Send Announcement
            </Button>
          </div>
        </Surface>
      )}

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Announcement History</h2>
        {data.announcements.length === 0 ? (
          <EmptyState title="No announcements sent" description="Send updates, round alerts, or deadline reminders for this event." />
        ) : (
          <div className="divide-y glass-divider text-xs">
            {data.announcements.map((a) => (
              <div key={a.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</p>
                  <StatusText status={a.status} />
                </div>
                <p className="text-[#475569] dark:text-[#CBD5E1]">{a.body}</p>
                <MetaLine items={[`${a.recipientCount} recipient(s)`, a.createdBy, formatDateTime(a.createdAt)]} />
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 13. VIRTUAL HACKATHON ROOMS
// ---------------------------------------------------------------------------
export function OrganizerRoomsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    rooms: { id: string; title: string; provider: string; url: string; roomType?: string; accessScope?: string; scheduledAt: string; durationMinutes: number; status: string }[];
    capabilities: { canManage: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '', provider: 'jitsi', roomType: 'event', accessScope: 'all_event',
    scheduledAt: new Date(Date.now() + 3600000).toISOString().slice(0, 16), durationMinutes: 60, url: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/rooms`);
      setData(res);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Virtual Hackathon Rooms
          </h1>
          <MetaLine items={[`${data.rooms.length} room(s)`, 'Jitsi Meet & authorized Google Meet links']} />
        </div>
        {data.capabilities.canManage && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Create Room
          </Button>
        )}
      </div>

      <LiveJudgingQueuePanel mode="organizer" hackathonId={hackathonId} />

      {data.rooms.length === 0 ? (
        <EmptyState title="No virtual rooms yet" description="Create team, mentor, judge, or main stage collaboration rooms." />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {data.rooms.map((r) => (
            <Surface key={r.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">{r.title}</h3>
                  <MetaLine items={[r.roomType || 'event', r.accessScope?.replace('_', ' ') || 'all event', `${r.durationMinutes} min`]} />
                </div>
                <StatusText status={r.status} />
              </div>
              <p className="text-xs text-[#64748B]">{formatDateTime(r.scheduledAt)}</p>
              <div className="flex items-center justify-between pt-2 border-t glass-divider">
                <a href={r.url} target="_blank" rel="noreferrer" className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1">
                  Launch Room <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {data.capabilities.canManage && (
                  <select
                    aria-label={`Room status ${r.title}`}
                    value={r.status}
                    onChange={async (e) => {
                      await apiRequest(`/organizer/events/${hackathonId}/rooms/${r.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      await load();
                    }}
                    className="px-2 py-1 text-xs rounded-lg glass-input"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="live">Live</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                )}
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Virtual Room" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Room Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Room Type" value={form.roomType} onChange={(e) => setForm({ ...form, roomType: e.target.value })}>
              <option value="event">Event Stage</option>
              <option value="judging_room">Judging Presentation Room</option>
              <option value="team">Team Collaboration</option>
              <option value="mentor">Mentor Room</option>
              <option value="judge">Judge Deliberation</option>
              <option value="organizer">Organizer Sync</option>
            </Select>
            <Select label="Access Scope" value={form.accessScope} onChange={(e) => setForm({ ...form, accessScope: e.target.value })}>
              <option value="all_event">All Event Users</option>
              <option value="team_only">Teams Only</option>
              <option value="mentors">Mentors</option>
              <option value="judges">Judges</option>
              <option value="organizers">Organizers</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Scheduled Time" type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
            <Input label="Duration (min)" type="number" min={10} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} />
          </div>
          <Input label="Custom URL (optional; blank generates Jitsi)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.title.trim()}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/rooms`, {
                  method: 'POST',
                  body: JSON.stringify({ ...form, durationMinutes: Number(form.durationMinutes), url: form.url || undefined }),
                });
                notify('Room created', 'Virtual room link ready.', 'success');
                setModalOpen(false);
                await load();
              }}
            >
              Create Room
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 14. LIVE CODING ASSESSMENTS
// ---------------------------------------------------------------------------
export function OrganizerAssessmentsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    challenges: { id: string; title: string; difficulty: string; languageOptions: string[]; timeLimitMinutes: number; prompt: string }[];
    attempts: { id: string; challengeId: string; userName: string; language: string; status: string; submittedAt: string }[];
    sandboxNotice: string;
    capabilities: { canCreate: boolean; canDelete: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title: '', difficulty: 'medium', timeLimitMinutes: 45, prompt: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/assessments`);
      setData(res);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Live Coding Assessment
          </h1>
          <MetaLine items={[`${data.challenges.length} challenge(s)`, `${data.attempts.length} submission(s)`]} />
        </div>
        {data.capabilities.canCreate && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Add Challenge
          </Button>
        )}
      </div>

      <Surface className="p-4 text-xs text-[#475569] dark:text-[#CBD5E1]">{data.sandboxNotice}</Surface>

      {data.challenges.length === 0 ? (
        <EmptyState title="No coding assessments yet" description="Create timed technical screening challenges for this event." />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {data.challenges.map((c) => (
            <Surface key={c.id} className="p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold flex items-center gap-1.5"><Code2 className="w-4 h-4 text-[#2563EB]" />{c.title}</h3>
                  <MetaLine items={[c.difficulty, `${c.timeLimitMinutes} min`, c.languageOptions.join(', ')]} />
                </div>
                {data.capabilities.canDelete && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await apiRequest(`/organizer/events/${hackathonId}/assessments/${c.id}`, { method: 'DELETE' });
                      await load();
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                  </Button>
                )}
              </div>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{c.prompt}</p>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Coding Challenge" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Difficulty" value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </Select>
            <Input label="Time Limit (min)" type="number" min={5} value={form.timeLimitMinutes} onChange={(e) => setForm({ ...form, timeLimitMinutes: Number(e.target.value) })} />
          </div>
          <Textarea label="Problem Statement" rows={4} value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.title.trim() || form.prompt.trim().length < 10}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/assessments`, {
                  method: 'POST',
                  body: JSON.stringify({ ...form, timeLimitMinutes: Number(form.timeLimitMinutes), languageOptions: ['TypeScript', 'Python'] }),
                });
                notify('Created', 'Coding assessment added.', 'success');
                setModalOpen(false);
                await load();
              }}
            >
              Save Challenge
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 15. AI EVENT ASSISTANT (strictly active hackathon)
// ---------------------------------------------------------------------------
const EVENT_PROMPTS = [
  'Summarize registration progress and pending applications',
  'Highlight incomplete teams and submission bottlenecks',
  'Draft a concise deadline reminder announcement for participants',
  'Check upcoming schedule conflicts and open issues',
  'Suggest operational improvements for this event',
];

export function OrganizerAIAssistantPage({ hackathonId, hackathonTitle }: { hackathonId: string; hackathonTitle: string }) {
  const { notify } = useToast();
  const [status, setStatus] = useState<{ configured: boolean; notice: string } | null>(null);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setMessages([]);
    void apiRequest<{ configured: boolean; notice: string }>(`/organizer/events/${hackathonId}/ai/status`)
      .then(setStatus)
      .catch(() => setStatus({ configured: false, notice: 'Unable to check AI service status.' }));
  }, [hackathonId]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || sending) return;
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setInput('');
    setSending(true);
    try {
      const res = await apiRequest<{ answer: string }>(`/organizer/events/${hackathonId}/ai/assistant`, {
        method: 'POST',
        body: JSON.stringify({ question: q, history: messages.slice(-6) }),
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: res.answer }]);
    } catch (err) {
      const msg = (err as Error).message;
      setMessages((prev) => [...prev, { role: 'assistant', content: `Unable to complete request: ${msg}` }]);
      notify('Assistant error', msg, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          AI Event Assistant
        </h1>
        <MetaLine items={[`Isolated to: ${hackathonTitle}`, 'Advisory only — never executes approvals or prize changes']} />
      </div>
      {status && (
        <Surface className={`p-4 text-xs ${status.configured ? 'text-[#0D9488] dark:text-[#2DD4BF]' : 'text-[#B45309] dark:text-[#FBBF24]'}`}>
          {status.notice}
        </Surface>
      )}
      <div className="flex flex-wrap gap-2">
        {EVENT_PROMPTS.map((p) => (
          <Button key={p} variant="secondary" size="sm" onClick={() => void send(p)} disabled={sending}>
            <Sparkles className="w-3.5 h-3.5" /> {p}
          </Button>
        ))}
      </div>
      <Surface className="p-5 flex flex-col gap-4 min-h-[340px]">
        <div className="flex-1 space-y-3 overflow-y-auto hs-scrollbar max-h-[400px]">
          {messages.length === 0 ? (
            <EmptyState title="Ask about this hackathon" description="Grounded strictly in live registrations, teams, rounds, submissions, tasks, and schedule for this workspace only." />
          ) : (
            messages.map((m, i) => (
              <div
                key={i}
                className={`p-3.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user' ? 'ml-auto max-w-[85%] glass-btn-primary text-white' : 'mr-auto max-w-[90%] glass-subtle text-[#0F172A] dark:text-[#F1F5F9]'
                }`}
              >
                {m.content}
              </div>
            ))
          )}
        </div>
        <form className="flex gap-2 pt-3 border-t glass-divider" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${hackathonTitle}...`}
            className="flex-1 px-3.5 py-2 text-sm rounded-xl glass-input focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
          />
          <Button type="submit" size="sm" disabled={sending || !input.trim()}>
            <Send className="w-3.5 h-3.5" /> Ask
          </Button>
        </form>
      </Surface>
    </div>
  );
}
