import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  MessageSquare,
  Play,
  Radio,
  Send,
  Unlock,
  UserCheck,
  Video,
} from 'lucide-react';
import { apiRequest, formatDateTime, getAuthToken } from '../lib/api';
import { useToast } from '../context/ToastContext';
import type { ChatMessage } from '../types';
import { Button, EmptyState, MetaLine, SkeletonRows, StatusText, Surface } from './ui';

export interface JudgingRoomDTO {
  id: string;
  hackathonId: string;
  hackathonTitle: string;
  title: string;
  label: string;
  provider: 'jitsi' | 'google_meet';
  url: string | null;
  configured: boolean;
  status: string;
  chatEnabled: boolean;
  scheduledAt: string;
  notes: string;
  attendanceRule: string;
  assignedJudges: { id: string; name: string; title: string }[];
  canControl: boolean;
  activeTeamId: string | null;
  activeTeamName: string | null;
  activeTeamStatus: string | null;
  activeSubmission: {
    id: string;
    title: string;
    summary: string;
    status: string;
    version: number;
    githubUrl: string;
    demoUrl: string;
    documentationUrl: string;
    presentationUrl: string;
    documentName: string;
  } | null;
  queue: {
    teamId: string;
    teamName: string;
    track: string;
    status: string;
    queueOrder: number;
    slot: string | null;
    durationMinutes: number;
    instructions: string;
    memberCount: number;
    submissionId: string | null;
    submissionTitle: string | null;
    submissionStatus: string | null;
    submissionReadOnly: boolean;
    submissionReadOnlyOverride: boolean | null;
  }[];
}

function safeUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const p = new URL(url);
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.toString() : null;
  } catch {
    return null;
  }
}

export function LiveJudgingQueuePanel({
  mode,
  hackathonId,
  onSelectSubmissionId,
}: {
  mode: 'judge' | 'organizer';
  hackathonId?: string;
  onSelectSubmissionId?: (submissionId: string) => void;
}) {
  const { notify } = useToast();
  const [rooms, setRooms] = useState<JudgingRoomDTO[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
      const res = await apiRequest<{ rooms: JudgingRoomDTO[] }>(`/presentations/rooms${qs}`);
      setRooms(res.rooms);
      setSelectedRoomId((prev) =>
        prev && res.rooms.some((r) => r.id === prev) ? prev : res.rooms[0]?.id || ''
      );
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeRoom = rooms.find((r) => r.id === selectedRoomId) || rooms[0];

  const loadChat = useCallback(async () => {
    if (!activeRoom?.activeTeamId) {
      setMessages([]);
      return;
    }
    try {
      const res = await apiRequest<{ messages: ChatMessage[] }>(
        `/presentations/rooms/${activeRoom.id}/chat?teamId=${encodeURIComponent(activeRoom.activeTeamId)}`
      );
      setMessages(res.messages || []);
    } catch {
      setMessages([]);
    }
  }, [activeRoom?.id, activeRoom?.activeTeamId]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    const socket = io({ auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      setSocketConnected(true);
      if (hackathonId) socket.emit('presentation:join-hackathon', hackathonId);
      if (activeRoom?.id) socket.emit('presentation:join-room', activeRoom.id);
      void load();
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('presentation:updated', () => void load());
    socket.on('presentation:chat', (msg: ChatMessage & { teamId?: string }) => {
      if (activeRoom?.activeTeamId && msg.teamId && msg.teamId !== activeRoom.activeTeamId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });
    return () => {
      socket.disconnect();
    };
  }, [hackathonId, activeRoom?.id, activeRoom?.activeTeamId, load]);

  const runAction = async (
    roomId: string,
    action: string,
    teamId?: string,
    extra?: Record<string, unknown>
  ) => {
    setBusyAction(true);
    try {
      await apiRequest(`/presentations/rooms/${roomId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, teamId, ...(extra || {}) }),
      });
      await load();
      notify('Presentation queue updated', action.replace(/_/g, ' '), 'success');
    } catch (err) {
      notify('Action rejected', err instanceof Error ? err.message : 'Unable to update queue.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom?.activeTeamId || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    try {
      const res = await apiRequest<{ message: ChatMessage }>(
        `/presentations/rooms/${activeRoom.id}/chat`,
        {
          method: 'POST',
          body: JSON.stringify({ content: text, teamId: activeRoom.activeTeamId }),
        }
      );
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err) {
      notify('Chat error', err instanceof Error ? err.message : 'Unable to send message.', 'error');
    }
  };

  if (loading) return <SkeletonRows count={3} />;
  if (rooms.length === 0) {
    return (
      <EmptyState
        title="No judging presentation rooms configured"
        description="Event Organizers can configure judging rooms under Virtual Rooms to activate live presentation queues."
      />
    );
  }

  const roomHref = safeUrl(activeRoom?.url);

  return (
    <Surface className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Radio className={`w-4 h-4 ${socketConnected ? 'text-[#14B8A6]' : 'text-[#F59E0B]'}`} />
            <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Live Judging Rooms & Presentation Queue
            </h3>
          </div>
          <p className="text-[11px] text-[#64748B]">
            Shared queue powering Participant, Judge, and Organizer portals — one active team per room enforced.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRoomId(r.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                activeRoom?.id === r.id
                  ? 'glass-btn-primary text-white'
                  : 'glass-subtle text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              {r.label} ({r.queue.length})
            </button>
          ))}
        </div>
      </div>

      {activeRoom && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t glass-divider">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
                  <Video className="w-3.5 h-3.5 text-[#2563EB]" />
                  {activeRoom.label}
                  <StatusText status={activeRoom.status} />
                </p>
                <MetaLine
                  items={[
                    activeRoom.activeTeamName
                      ? `Active: ${activeRoom.activeTeamName} (${activeRoom.activeTeamStatus})`
                      : 'Room free',
                    activeRoom.assignedJudges.map((j) => j.name).join(', ') || 'No judge assigned',
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeRoom.canControl && activeRoom.status !== 'live' && (
                  <Button size="sm" variant="secondary" disabled={busyAction} onClick={() => void runAction(activeRoom.id, 'set_room_ready')}>
                    Mark Room Ready
                  </Button>
                )}
                {roomHref ? (
                  <a
                    href={roomHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl glass-subtle text-xs font-medium text-[#2563EB] dark:text-[#93C5FD] hover:underline"
                  >
                    Open Meeting <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5]">Meeting URL not configured</span>
                )}
              </div>
            </div>

            {/* Active Team Official Submission Preview (Direct — Zero Re-Upload) */}
            {activeRoom.activeSubmission && (
              <div className="p-3.5 rounded-xl bg-[#14B8A6]/10 border border-[#14B8A6]/30 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    Active Official Submission: {activeRoom.activeSubmission.title} (v{activeRoom.activeSubmission.version})
                  </p>
                  {onSelectSubmissionId && (
                    <Button size="sm" variant="primary" onClick={() => onSelectSubmissionId(activeRoom.activeSubmission!.id)}>
                      Open Scorecard
                    </Button>
                  )}
                </div>
                <p className="text-[#475569] dark:text-[#CBD5E1] line-clamp-2">{activeRoom.activeSubmission.summary}</p>
                <div className="flex flex-wrap gap-3 text-[11px]">
                  {safeUrl(activeRoom.activeSubmission.githubUrl) && (
                    <a href={safeUrl(activeRoom.activeSubmission.githubUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">GitHub</a>
                  )}
                  {safeUrl(activeRoom.activeSubmission.demoUrl) && (
                    <a href={safeUrl(activeRoom.activeSubmission.demoUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Live Demo</a>
                  )}
                  {safeUrl(activeRoom.activeSubmission.presentationUrl) && (
                    <a href={safeUrl(activeRoom.activeSubmission.presentationUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Slides</a>
                  )}
                  {safeUrl(activeRoom.activeSubmission.documentationUrl) && (
                    <a href={safeUrl(activeRoom.activeSubmission.documentationUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Docs</a>
                  )}
                </div>
              </div>
            )}

            {/* Queue List */}
            <div className="divide-y glass-divider text-xs">
              {activeRoom.queue.length === 0 ? (
                <p className="py-3 text-[#64748B]">No teams assigned to this judging room yet.</p>
              ) : (
                activeRoom.queue.map((q) => (
                  <div key={q.teamId} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[#64748B]">#{q.queueOrder}</span>
                        <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{q.teamName}</span>
                        <StatusText status={q.status} />
                        {q.submissionReadOnly && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-[#B45309] dark:text-[#FBBF24]">
                            <Lock className="w-3 h-3" /> Locked
                          </span>
                        )}
                      </div>
                      <MetaLine
                        items={[
                          q.track,
                          `${q.durationMinutes} min`,
                          q.slot ? formatDateTime(q.slot) : 'No slot',
                          q.submissionTitle ? `Project: ${q.submissionTitle}` : 'No submission yet',
                        ]}
                      />
                    </div>
                    {activeRoom.canControl && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {['waiting', 'in_queue'].includes(q.status) && (
                          <Button size="sm" variant="primary" disabled={busyAction} onClick={() => void runAction(activeRoom.id, 'invite_team', q.teamId)}>
                            <UserCheck className="w-3 h-3" /> Invite
                          </Button>
                        )}
                        {q.status === 'invited' && (
                          <Button size="sm" variant="primary" disabled={busyAction} onClick={() => void runAction(activeRoom.id, 'start_presentation', q.teamId)}>
                            <Play className="w-3 h-3" /> Start
                          </Button>
                        )}
                        {['invited', 'presenting'].includes(q.status) && (
                          <Button size="sm" variant="secondary" disabled={busyAction} onClick={() => void runAction(activeRoom.id, 'complete_presentation', q.teamId)}>
                            <CheckCircle2 className="w-3 h-3" /> Complete
                          </Button>
                        )}
                        {mode === 'organizer' && ['waiting', 'in_queue', 'invited'].includes(q.status) && (
                          <>
                            <Button size="sm" variant="secondary" disabled={busyAction} onClick={() => void runAction(activeRoom.id, 'mark_no_show', q.teamId)}>
                              No-Show
                            </Button>
                            <Button size="sm" variant="secondary" disabled={busyAction} onClick={() => void runAction(activeRoom.id, 'postpone', q.teamId)}>
                              Postpone
                            </Button>
                          </>
                        )}
                        {mode === 'organizer' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyAction}
                            title={q.submissionReadOnly ? 'Allow submission updates' : 'Lock submission read-only'}
                            onClick={() =>
                              void runAction(activeRoom.id, 'toggle_submission_lock', q.teamId, {
                                locked: !q.submissionReadOnly,
                              })
                            }
                          >
                            {q.submissionReadOnly ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Isolated Room Q&A Chat with Active/Invited Team */}
          <div className="lg:col-span-5 flex flex-col rounded-xl glass-subtle h-[280px]">
            <div className="px-3.5 py-2.5 border-b glass-divider flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                <MessageSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                {activeRoom.activeTeamName ? `Chat — ${activeRoom.activeTeamName}` : 'Room Chat'}
              </span>
              <span className="text-[10px] text-[#64748B]">Team-isolated</span>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs hs-scrollbar">
              {!activeRoom.activeTeamId ? (
                <p className="text-[#64748B]">Invite a team to start private session chat.</p>
              ) : messages.length === 0 ? (
                <p className="text-[#64748B]">Send instructions or Q&A messages to {activeRoom.activeTeamName}.</p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="space-y-0.5">
                    <div className="text-[10px] text-[#64748B]">
                      <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{m.senderName}</strong> · {formatDateTime(m.createdAt)}
                    </div>
                    <p className="px-2.5 py-1.5 rounded-lg glass-panel">{m.content}</p>
                  </div>
                ))
              )}
            </div>
            {activeRoom.activeTeamId && activeRoom.chatEnabled && (
              <form onSubmit={sendChat} className="p-2 border-t glass-divider flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message active team..."
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg glass-input"
                />
                <Button type="submit" size="sm"><Send className="w-3.5 h-3.5" /></Button>
              </form>
            )}
          </div>
        </div>
      )}
    </Surface>
  );
}
