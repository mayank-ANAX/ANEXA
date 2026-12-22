import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Send,
  UserCheck,
  Video,
} from 'lucide-react';
import { apiRequest, formatDateTime, getAuthToken } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { ChatMessage } from '../../types';
import { Button, EmptyState, MetaLine, SkeletonRows, StatusText, Surface, Textarea } from '../ui';
import { LiveJudgingQueuePanel } from '../LiveJudgingQueuePanel';
import { formatDuration, safeExternalHref } from './judgeTypes';

interface JudgeRoomDTO {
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
  queuePaused: boolean;
  attendanceRule: string;
  notes: string;
  criteria: { id: string; name: string; weight: number; maxScore: number; description: string }[];
  timer: {
    running: boolean;
    currentStage: 'introduction' | 'presentation' | 'live_demo' | 'qa' | 'evaluation';
    stages: string[];
    totalElapsedSec: number;
    stageElapsedSec: number;
    stageSuggestedSec: number;
    stageWarning: 'ok' | 'approaching' | 'exceeded';
    stageSuggestedMinutes: Record<string, number>;
    stageElapsedByStage: Record<string, number>;
    history: { id: string; action: string; stage: string; actorName: string; timestamp: string }[];
  };
  activeTeam: {
    id: string;
    name: string;
    track: string;
    presentationStatus: string;
    instructions: string;
    memberCount: number;
  } | null;
  activeSubmission: {
    id: string;
    title: string;
    summary: string;
    problemStatement: string;
    solution: string;
    techStack: string[];
    githubUrl: string;
    demoUrl: string;
    presentationUrl: string;
    documentationUrl: string;
    documentName: string;
    documentText: string;
    version: number;
    status: string;
  } | null;
  queue: {
    teamId: string;
    teamName: string;
    track: string;
    status: string;
    queueOrder: number;
    slot: string | null;
    durationMinutes: number;
    estimatedWaitMinutes: number;
    submissionId: string | null;
    submissionTitle: string | null;
    evalStatus: string;
  }[];
}

const STAGE_LABELS: Record<string, string> = {
  introduction: '1. Introduction',
  presentation: '2. Project Presentation',
  live_demo: '3. Live Demo',
  qa: '4. Judge Q&A',
  evaluation: '5. Evaluation',
};

export function JudgeLiveRoomPage({
  mode,
  hackathonId,
  onOpenProject,
}: {
  mode: 'rooms' | 'queue';
  hackathonId?: string;
  onOpenProject: (teamId: string) => void;
}) {
  const { notify } = useToast();
  const [rooms, setRooms] = useState<JudgeRoomDTO[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);

  // Isolated Room Chat
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');

  // Quick embedded evaluation draft notes (never cleared on reconnect!)
  const [quickScores, setQuickScores] = useState<Record<string, number>>({});
  const [quickFeedback, setQuickFeedback] = useState('');
  const [quickPrivateNotes, setQuickPrivateNotes] = useState('');
  const [savingEval, setSavingEval] = useState(false);

  // Real browser WebRTC media device state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const screenRef = useRef<MediaStream | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState('');

  const stopAllMedia = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    screenRef.current?.getTracks().forEach((t) => t.stop());
    screenRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOn(false);
    setMicOn(false);
    setSharing(false);
  }, []);

  useEffect(() => () => stopAllMedia(), [stopAllMedia]);

  const load = useCallback(async () => {
    try {
      const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
      const res = await apiRequest<{ rooms: JudgeRoomDTO[] }>(`/judge/rooms${qs}`);
      setRooms(res.rooms);
      setSelectedRoomId((prev) =>
        prev && res.rooms.some((r) => r.id === prev) ? prev : res.rooms[0]?.id || ''
      );
      setTick(0);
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

  // Local display tick synced to server-authoritative running timer (never auto-advances stages!)
  useEffect(() => {
    if (!activeRoom?.timer.running) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeRoom?.timer.running, activeRoom?.id]);

  // Load room chat for active team
  const loadChat = useCallback(async () => {
    if (!activeRoom?.activeTeam?.id) {
      setMessages([]);
      return;
    }
    try {
      const res = await apiRequest<{ messages: ChatMessage[] }>(
        `/presentations/rooms/${activeRoom.id}/chat?teamId=${encodeURIComponent(activeRoom.activeTeam.id)}`
      );
      setMessages(res.messages || []);
    } catch {
      setMessages([]);
    }
  }, [activeRoom?.id, activeRoom?.activeTeam?.id]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  // Initialize quick eval defaults when active team changes
  useEffect(() => {
    if (!activeRoom?.activeSubmission) return;
    const defaults: Record<string, number> = {};
    for (const c of activeRoom.criteria) defaults[c.id] = Math.round(c.maxScore * 0.7);
    setQuickScores(defaults);
  }, [activeRoom?.activeSubmission?.id, activeRoom?.criteria]);

  // Socket.IO realtime sync
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    const socket = io({ auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      setSocketConnected(true);
      if (activeRoom?.id) socket.emit('presentation:join-room', activeRoom.id);
      void load();
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('presentation:updated', () => void load());
    socket.on('presentation:chat', (msg: ChatMessage & { teamId?: string }) => {
      if (activeRoom?.activeTeam?.id && msg.teamId && msg.teamId !== activeRoom.activeTeam.id) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });
    return () => {
      socket.disconnect();
    };
  }, [activeRoom?.id, activeRoom?.activeTeam?.id, load]);

  const toggleMedia = async (kind: 'cam' | 'mic') => {
    setMediaError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Camera/microphone API is unavailable in this browser environment.');
      return;
    }
    try {
      if (!streamRef.current) {
        const s = await navigator.mediaDevices.getUserMedia({
          video: kind === 'cam',
          audio: selectedMicId ? { deviceId: { exact: selectedMicId } } : true,
        });
        streamRef.current = s;
        if (videoRef.current && kind === 'cam') videoRef.current.srcObject = s;
        setCamOn(s.getVideoTracks().some((t) => t.enabled));
        setMicOn(s.getAudioTracks().some((t) => t.enabled));
        const devices = await navigator.mediaDevices.enumerateDevices();
        setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
        return;
      }
      if (kind === 'cam') {
        const tracks = streamRef.current.getVideoTracks();
        if (tracks.length === 0) {
          const v = await navigator.mediaDevices.getUserMedia({ video: true });
          v.getVideoTracks().forEach((t) => streamRef.current?.addTrack(t));
          if (videoRef.current) videoRef.current.srcObject = streamRef.current;
          setCamOn(true);
        } else {
          const next = !camOn;
          tracks.forEach((t) => (t.enabled = next));
          setCamOn(next);
        }
      } else {
        const tracks = streamRef.current.getAudioTracks();
        const next = !micOn;
        tracks.forEach((t) => (t.enabled = next));
        setMicOn(next);
      }
    } catch {
      setMediaError('Media permission denied or no camera/microphone hardware detected.');
    }
  };

  const toggleScreenShare = async () => {
    setMediaError('');
    if (sharing) {
      screenRef.current?.getTracks().forEach((t) => t.stop());
      screenRef.current = null;
      setSharing(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError('Screen sharing is unavailable in this browser.');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenRef.current = s;
      setSharing(true);
      s.getVideoTracks()[0]?.addEventListener('ended', () => setSharing(false));
    } catch {
      setMediaError('Screen share cancelled or blocked.');
    }
  };

  const runTimerAction = async (action: string, extra?: Record<string, unknown>) => {
    if (!activeRoom) return;
    setBusy(true);
    try {
      await apiRequest(`/judge/presentations/${activeRoom.id}/timer`, {
        method: 'POST',
        body: JSON.stringify({ action, ...(extra || {}) }),
      });
      await load();
    } catch (err) {
      notify('Control error', err instanceof Error ? err.message : 'Unable to update timer.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const runQueueAction = async (action: string, teamId?: string) => {
    if (!activeRoom) return;
    setBusy(true);
    try {
      await apiRequest(`/presentations/rooms/${activeRoom.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, teamId }),
      });
      await load();
      notify('Queue updated', action.replace(/_/g, ' '), 'success');
    } catch (err) {
      notify('Queue rule enforced', err instanceof Error ? err.message : 'Action rejected.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom?.activeTeam?.id || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    try {
      const res = await apiRequest<{ message: ChatMessage }>(
        `/presentations/rooms/${activeRoom.id}/chat`,
        {
          method: 'POST',
          body: JSON.stringify({ content: text, teamId: activeRoom.activeTeam.id }),
        }
      );
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err) {
      notify('Chat error', err instanceof Error ? err.message : 'Unable to send message.', 'error');
    }
  };

  const saveQuickDraft = async () => {
    if (!activeRoom?.activeTeam || !activeRoom.activeSubmission) return;
    setSavingEval(true);
    try {
      await apiRequest('/judge/evaluations', {
        method: 'POST',
        body: JSON.stringify({
          hackathonId: activeRoom.hackathonId,
          teamId: activeRoom.activeTeam.id,
          submissionId: activeRoom.activeSubmission.id,
          scores: quickScores,
          feedback: quickFeedback,
          privateNotes: quickPrivateNotes,
          status: 'draft',
        }),
      });
      notify('Draft saved', 'Presentation scores and private notes are preserved safely.', 'success');
    } catch (err) {
      notify('Save error', err instanceof Error ? err.message : 'Could not save draft.', 'error');
    } finally {
      setSavingEval(false);
    }
  };

  if (mode === 'queue') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Presentation Queue Management
            </h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              Strict one-active-team-per-room control with real-time notifications across all independent judging rooms.
            </p>
          </div>
          {activeRoom && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void runTimerAction(activeRoom.queuePaused ? 'resume_queue' : 'pause_queue')}
            >
              {activeRoom.queuePaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {activeRoom.queuePaused ? 'Resume Queue' : 'Pause Queue'}
            </Button>
          )}
        </div>
        <LiveJudgingQueuePanel
          mode="judge"
          hackathonId={hackathonId}
          onSelectSubmissionId={() => {
            if (activeRoom?.activeTeam) onOpenProject(activeRoom.activeTeam.id);
          }}
        />
      </div>
    );
  }

  if (loading) return <SkeletonRows count={5} />;
  if (rooms.length === 0) {
    return (
      <EmptyState
        title="No judging presentation rooms assigned"
        description="Once an Event Organizer assigns you to a judging room, your live room controls and queue will appear here."
      />
    );
  }

  const displayedTotal = (activeRoom?.timer.totalElapsedSec || 0) + (activeRoom?.timer.running ? tick : 0);
  const displayedStage = (activeRoom?.timer.stageElapsedSec || 0) + (activeRoom?.timer.running ? tick : 0);
  const suggestedSec = activeRoom?.timer.stageSuggestedSec || 180;
  const liveWarning: 'ok' | 'approaching' | 'exceeded' =
    displayedStage > suggestedSec ? 'exceeded' : displayedStage >= Math.floor(suggestedSec * 0.8) ? 'approaching' : 'ok';
  const roomUrl = safeExternalHref(activeRoom?.url);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Radio className={`w-4 h-4 ${socketConnected ? 'text-[#14B8A6]' : 'text-[#F59E0B]'}`} />
            Live Project Presentation Room
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Manual judge-controlled timer & stages, direct official submission viewer, and one active team per room.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRoomId(r.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                activeRoom?.id === r.id ? 'glass-btn-primary text-white' : 'glass-subtle text-[#475569] dark:text-[#94A3B8]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {activeRoom && (
        <>
          {/* Manual Server-Synchronized Stage & Timer Bar */}
          <Surface className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#2563EB] dark:text-[#93C5FD]">
                  Manual Presentation Stage & Timer (No Auto-Advance)
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    {STAGE_LABELS[activeRoom.timer.currentStage] || activeRoom.timer.currentStage}
                  </span>
                  <span
                    className={`font-mono text-lg font-bold tabular-nums flex items-center gap-1 ${
                      liveWarning === 'exceeded'
                        ? 'text-[#DC2626] dark:text-[#FCA5A5]'
                        : liveWarning === 'approaching'
                        ? 'text-[#B45309] dark:text-[#FBBF24]'
                        : 'text-[#0F172A] dark:text-[#F8FAFC]'
                    }`}
                  >
                    <Clock className="w-4 h-4" />
                    {formatDuration(displayedStage)} / {formatDuration(suggestedSec)}
                  </span>
                  <span className="text-[11px] text-[#64748B] font-mono tabular-nums">
                    Total: {formatDuration(displayedTotal)}
                  </span>
                  {liveWarning === 'exceeded' && (
                    <span className="text-[11px] font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                      Time exceeded
                    </span>
                  )}
                  {liveWarning === 'approaching' && (
                    <span className="text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                      Approaching limit
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={activeRoom.timer.running ? 'secondary' : 'primary'}
                  disabled={busy}
                  onClick={() => void runTimerAction(activeRoom.timer.running ? 'pause' : 'start')}
                >
                  {activeRoom.timer.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {activeRoom.timer.running ? 'Pause' : 'Start / Resume'}
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void runTimerAction('prev_stage')}>
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void runTimerAction('next_stage')}>
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void runTimerAction('extend', { extendMinutes: 2 })}>
                  <Plus className="w-3.5 h-3.5" /> +2 min
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void runTimerAction('reset_for_next_team')} title="Reset timer for next team">
                  <RotateCcw className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {activeRoom.timer.stages.map((st) => {
                const isCur = activeRoom.timer.currentStage === st;
                return (
                  <button
                    key={st}
                    type="button"
                    disabled={busy}
                    onClick={() => void runTimerAction('set_stage', { stage: st })}
                    className={`p-2 rounded-xl text-[11px] font-medium text-left cursor-pointer transition-all ${
                      isCur ? 'glass-btn-primary text-white' : 'glass-subtle text-[#475569] dark:text-[#94A3B8]'
                    }`}
                  >
                    <p className="truncate">{STAGE_LABELS[st] || st}</p>
                    <p className={`text-[10px] font-mono tabular-nums ${isCur ? 'text-white/80' : 'text-[#64748B]'}`}>
                      {activeRoom.timer.stageSuggestedMinutes[st] || 3}m suggested
                    </p>
                  </button>
                );
              })}
            </div>
          </Surface>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Meeting Controls + Direct Official Submission */}
            <div className="lg:col-span-7 space-y-5">
              <Surface className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
                      <Video className="w-4 h-4 text-[#2563EB]" /> {activeRoom.label}
                      <StatusText status={activeRoom.status} />
                    </h3>
                    <MetaLine
                      items={[
                        activeRoom.provider === 'google_meet' ? 'Google Meet' : 'Jitsi Meet',
                        activeRoom.activeTeam ? `Active: ${activeRoom.activeTeam.name} (${activeRoom.activeTeam.presentationStatus})` : 'Room free',
                      ]}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {roomUrl ? (
                      <a
                        href={roomUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn-primary text-white text-xs font-medium"
                      >
                        Launch Meeting <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <span className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">
                        Meeting provider URL not configured
                      </span>
                    )}
                    {activeRoom.activeTeam && ['invited', 'presenting'].includes(activeRoom.activeTeam.presentationStatus) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void runQueueAction('complete_presentation', activeRoom.activeTeam!.id)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> End Presentation
                      </Button>
                    )}
                  </div>
                </div>

                {/* Local WebRTC Check */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-2 border-t glass-divider">
                  <div className="sm:col-span-5 h-28 rounded-xl bg-slate-900/90 overflow-hidden flex items-center justify-center text-[11px] text-slate-300 relative">
                    <video ref={videoRef} autoPlay playsInline muted className={`w-full h-full object-cover ${camOn ? '' : 'hidden'}`} />
                    {!camOn && <span>Camera off</span>}
                  </div>
                  <div className="sm:col-span-7 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => void toggleMedia('cam')}>
                        {camOn ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
                        {camOn ? 'Stop Cam' : 'Camera'}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void toggleMedia('mic')}>
                        {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                        {micOn ? 'Mute' : 'Mic'}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void toggleScreenShare()}>
                        <MonitorUp className="w-3.5 h-3.5" />
                        {sharing ? 'Stop Share' : 'Share Screen'}
                      </Button>
                      {(camOn || micOn || sharing) && (
                        <Button size="sm" variant="danger" onClick={stopAllMedia}>Leave Media</Button>
                      )}
                    </div>
                    {audioDevices.length > 0 && (
                      <select
                        value={selectedMicId}
                        onChange={(e) => setSelectedMicId(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-[11px] rounded-lg glass-input"
                      >
                        {audioDevices.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>
                        ))}
                      </select>
                    )}
                    {mediaError && <p className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5]">{mediaError}</p>}
                  </div>
                </div>
              </Surface>

              {/* Direct Official Submission Viewer */}
              {activeRoom.activeSubmission ? (
                <Surface className="p-5 space-y-3 border border-[#14B8A6]/30">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0D9488] dark:text-[#2DD4BF]">
                        Official Submission (Read-Only · Zero Re-Upload)
                      </p>
                      <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {activeRoom.activeSubmission.title} — {activeRoom.activeTeam?.name}
                      </h3>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => onOpenProject(activeRoom.activeTeam!.id)}>
                      Full Workspace
                    </Button>
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                    {activeRoom.activeSubmission.solution}
                  </p>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {safeExternalHref(activeRoom.activeSubmission.githubUrl) && (
                      <a href={safeExternalHref(activeRoom.activeSubmission.githubUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">GitHub Repo</a>
                    )}
                    {safeExternalHref(activeRoom.activeSubmission.demoUrl) && (
                      <a href={safeExternalHref(activeRoom.activeSubmission.demoUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Live Demo</a>
                    )}
                    {safeExternalHref(activeRoom.activeSubmission.presentationUrl) && (
                      <a href={safeExternalHref(activeRoom.activeSubmission.presentationUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Presentation Slides</a>
                    )}
                    {safeExternalHref(activeRoom.activeSubmission.documentationUrl) && (
                      <a href={safeExternalHref(activeRoom.activeSubmission.documentationUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Docs</a>
                    )}
                  </div>
                </Surface>
              ) : (
                <Surface className="p-5 text-xs text-[#64748B] space-y-2">
                  <p>No active team is in this room yet. Invite the next eligible team from the queue:</p>
                  {activeRoom.queue
                    .filter((q) => ['waiting', 'in_queue'].includes(q.status))
                    .slice(0, 2)
                    .map((q) => (
                      <div key={q.teamId} className="flex items-center justify-between gap-2 p-2.5 rounded-xl glass-subtle">
                        <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">#{q.queueOrder} {q.teamName}</span>
                        <Button size="sm" variant="primary" disabled={busy || activeRoom.queuePaused} onClick={() => void runQueueAction('invite_team', q.teamId)}>
                          <UserCheck className="w-3 h-3" /> Invite Team
                        </Button>
                      </div>
                    ))}
                </Surface>
              )}
            </div>

            {/* Right: Integrated Draft Evaluation Panel + Team-Isolated Q&A Chat */}
            <div className="lg:col-span-5 space-y-5">
              {activeRoom.activeSubmission && (
                <Surface className="p-5 space-y-3">
                  <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Integrated Evaluation Draft
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    Presentation status and evaluation status remain separate. Drafts survive reconnects.
                  </p>
                  <div className="space-y-2">
                    {activeRoom.criteria.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate">{c.name} ({c.weight}%)</span>
                        <input
                          type="number"
                          min={0}
                          max={c.maxScore}
                          step={0.5}
                          value={quickScores[c.id] ?? 0}
                          onChange={(e) => setQuickScores({ ...quickScores, [c.id]: Number(e.target.value) })}
                          className="w-16 px-2 py-1 text-xs rounded-lg glass-input font-mono text-right"
                        />
                      </div>
                    ))}
                  </div>
                  <Textarea label="Private Notes" rows={2} value={quickPrivateNotes} onChange={(e) => setQuickPrivateNotes(e.target.value)} />
                  <Textarea label="Constructive Feedback Draft" rows={2} value={quickFeedback} onChange={(e) => setQuickFeedback(e.target.value)} />
                  <div className="flex gap-2">
                    <Button size="sm" variant="primary" disabled={savingEval} onClick={() => void saveQuickDraft()}>
                      {savingEval ? 'Saving...' : 'Save Draft'}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => onOpenProject(activeRoom.activeTeam!.id)}>
                      Submit Final
                    </Button>
                  </div>
                </Surface>
              )}

              <Surface className="flex flex-col h-[270px] overflow-hidden">
                <div className="px-4 py-2.5 border-b glass-divider flex items-center justify-between text-xs">
                  <span className="font-semibold flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                    {activeRoom.activeTeam ? `Q&A — ${activeRoom.activeTeam.name}` : 'Room Chat'}
                  </span>
                  <span className="text-[10px] text-[#64748B]">Isolated per team</span>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs hs-scrollbar">
                  {messages.length === 0 ? (
                    <p className="text-[#64748B]">Messages appear here when Q&A is active for the current team.</p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="space-y-0.5">
                        <div className="text-[10px] text-[#64748B]">
                          <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{m.senderName}</strong> · {formatDateTime(m.createdAt)}
                        </div>
                        <p className="px-2.5 py-1.5 rounded-lg glass-subtle">{m.content}</p>
                      </div>
                    ))
                  )}
                </div>
                {activeRoom.activeTeam && activeRoom.chatEnabled && (
                  <form onSubmit={sendChat} className="p-2.5 border-t glass-divider flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask a Q&A question..."
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg glass-input"
                    />
                    <Button size="sm" type="submit"><Send className="w-3.5 h-3.5" /></Button>
                  </form>
                )}
              </Surface>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
