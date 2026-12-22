import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Radio,
  RefreshCw,
  Send,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { apiRequest, formatDateTime, getAuthToken } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { ChatMessage } from '../../types';
import { Button, EmptyState, MetaLine, Select, SkeletonRows, StatusText, Surface } from '../ui';
import { safeHref, type ParticipantPresentationSnapshot } from './participantTypes';

function statusBannerCopy(p: ParticipantPresentationSnapshot) {
  switch (p.presentationStatus) {
    case 'invited':
      return {
        tone: 'border-[#14B8A6]/45 bg-[#14B8A6]/12 text-[#0F766E] dark:text-[#2DD4BF]',
        label: 'You are invited — enter the Live Presentation Room now.',
      };
    case 'presenting':
      return {
        tone: 'border-[#3B82F6]/45 bg-[#3B82F6]/12 text-[#1D4ED8] dark:text-[#60A5FA]',
        label: 'Live presentation session in progress.',
      };
    case 'completed':
      return {
        tone: 'border-[#10B981]/35 bg-[#10B981]/10 text-[#047857] dark:text-[#34D399]',
        label: 'Presentation completed. Evaluations remain private until results are published.',
      };
    case 'postponed':
    case 'cancelled':
    case 'no_show':
      return {
        tone: 'border-[#F97373]/40 bg-[#F97373]/10 text-[#B91C1C] dark:text-[#FCA5A5]',
        label: `Presentation marked ${p.presentationStatus.replace('_', ' ')}. Contact the Event Organizer for updates.`,
      };
    default:
      return {
        tone: 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#B45309] dark:text-[#FBBF24]',
        label: p.isTurnApproaching
          ? 'Your turn is next! Complete your device check and stay ready in the waiting room.'
          : 'Waiting in queue. Live room access unlocks only after the judge invites your team.',
      };
  }
}

export function LivePresentationPanel({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [presentation, setPresentation] = useState<ParticipantPresentationSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [inWaitingRoom, setInWaitingRoom] = useState(false);
  const [inLiveRoom, setInLiveRoom] = useState(false);
  const [liveSession, setLiveSession] = useState<{ meetingUrl: string; provider: string; roomLabel: string; chatEnabled: boolean } | null>(null);
  const [joining, setJoining] = useState(false);

  // Real browser media state (no fake simulation)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const screenRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const [camEnabled, setCamEnabled] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');

  // Live room isolated chat
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatEnabled, setChatEnabled] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const stopLocalMedia = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    if (screenRef.current) screenRef.current.srcObject = null;
    setCamEnabled(false);
    setMicEnabled(false);
    setScreenSharing(false);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ presentation: ParticipantPresentationSnapshot | null }>(
        `/participant/events/${hackathonId}/presentation`
      );
      setPresentation(res.presentation);
      if (
        res.presentation &&
        !['invited', 'presenting'].includes(res.presentation.presentationStatus) &&
        inLiveRoom
      ) {
        setInLiveRoom(false);
        setLiveSession(null);
        stopLocalMedia();
      }
    } catch (err) {
      notify('Presentation sync error', err instanceof Error ? err.message : 'Unable to load presentation details.', 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, inLiveRoom, notify, stopLocalMedia]);

  const loadChat = useCallback(async () => {
    try {
      const res = await apiRequest<{ messages: ChatMessage[]; chatEnabled: boolean }>(
        `/participant/events/${hackathonId}/presentation/chat`
      );
      setChatMessages(res.messages || []);
      setChatEnabled(Boolean(res.chatEnabled));
    } catch {
      setChatEnabled(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (presentation && ['invited', 'presenting'].includes(presentation.presentationStatus)) {
      void loadChat();
    }
  }, [presentation?.presentationStatus, loadChat]);

  useEffect(() => {
    return () => {
      stopLocalMedia();
    };
  }, [stopLocalMedia]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    const socket = io({ auth: { token }, transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    const joinChannels = () => {
      socket.emit('presentation:join-hackathon', hackathonId);
      if (presentation?.room?.id) {
        socket.emit('presentation:join-room', presentation.room.id);
      }
    };

    socket.on('connect', () => {
      setSocketConnected(true);
      joinChannels();
      void load();
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('presentation:updated', (evt: { teamId?: string; roomId?: string; type?: string }) => {
      if (evt.roomId && presentation?.room?.id && evt.roomId !== presentation.room.id) return;
      void load();
      if (evt.type === 'invite_team') {
        notify('Invited to Present!', 'Your team has been invited into the Live Presentation Room.', 'success');
      }
    });
    socket.on('presentation:chat', (msg: ChatMessage & { teamId?: string }) => {
      if (presentation?.teamId && msg.teamId && msg.teamId !== presentation.teamId) return;
      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });

    return () => {
      socket.emit('presentation:leave-hackathon', hackathonId);
      if (presentation?.room?.id) socket.emit('presentation:leave-room', presentation.room.id);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [hackathonId, presentation?.room?.id, presentation?.teamId, load, notify]);

  const startDeviceCheck = async (wantVideo: boolean, wantAudio: boolean, audioDeviceId?: string) => {
    setMediaError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Browser media devices are unavailable in this environment.');
      return;
    }
    try {
      const existing = mediaStreamRef.current;
      if (existing) existing.getTracks().forEach((t) => t.stop());

      const stream = await navigator.mediaDevices.getUserMedia({
        video: wantVideo,
        audio: wantAudio
          ? audioDeviceId
            ? { deviceId: { exact: audioDeviceId } }
            : true
          : false,
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCamEnabled(wantVideo);
      setMicEnabled(wantAudio);

      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      setAudioDevices(inputs);
      if (!selectedAudioId && inputs[0]?.deviceId) setSelectedAudioId(inputs[0].deviceId);
    } catch (err) {
      setMediaError(
        err instanceof Error
          ? `Device access unavailable: ${err.message}`
          : 'Camera or microphone permission was denied.'
      );
      setCamEnabled(false);
      setMicEnabled(false);
    }
  };

  const toggleScreenShare = async () => {
    setMediaError(null);
    if (screenSharing && screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      if (screenRef.current) screenRef.current.srcObject = null;
      setScreenSharing(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaError('Screen sharing is not supported by this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = stream;
      if (screenRef.current) screenRef.current.srcObject = stream;
      setScreenSharing(true);
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setScreenSharing(false);
        screenStreamRef.current = null;
        if (screenRef.current) screenRef.current.srcObject = null;
      });
    } catch (err) {
      setMediaError(err instanceof Error ? `Screen share stopped: ${err.message}` : 'Screen share was cancelled.');
    }
  };

  const enterWaitingRoom = async () => {
    setJoining(true);
    try {
      const res = await apiRequest<{ presentation: ParticipantPresentationSnapshot }>(
        `/participant/events/${hackathonId}/presentation/join-waiting-room`,
        { method: 'POST' }
      );
      setPresentation(res.presentation);
      setInWaitingRoom(true);
      notify('Waiting room joined', `Checked in for ${res.presentation.room?.label || 'judging room'}.`, 'success');
    } catch (err) {
      notify('Cannot enter waiting room', err instanceof Error ? err.message : 'Unable to enter.', 'error');
    } finally {
      setJoining(false);
    }
  };

  const enterLiveRoom = async () => {
    setJoining(true);
    try {
      const res = await apiRequest<{
        meetingUrl: string;
        provider: string;
        roomLabel: string;
        chatEnabled: boolean;
        presentation: ParticipantPresentationSnapshot;
      }>(`/participant/events/${hackathonId}/presentation/join-live`, { method: 'POST' });
      setPresentation(res.presentation);
      setLiveSession({
        meetingUrl: res.meetingUrl,
        provider: res.provider,
        roomLabel: res.roomLabel,
        chatEnabled: res.chatEnabled,
      });
      setChatEnabled(res.chatEnabled);
      setInLiveRoom(true);
      void loadChat();
      notify('Entered Live Presentation Room', res.roomLabel, 'success');
    } catch (err) {
      notify('Admission denied', err instanceof Error ? err.message : 'Wait until your team is invited.', 'error');
    } finally {
      setJoining(false);
    }
  };

  const leaveLiveRoom = () => {
    stopLocalMedia();
    setInLiveRoom(false);
    setLiveSession(null);
    notify('Left presentation room', 'Your camera, microphone, and screen share have been stopped.', 'info');
  };

  const sendPresentationChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    try {
      const res = await apiRequest<{ message: ChatMessage }>(
        `/participant/events/${hackathonId}/presentation/chat`,
        { method: 'POST', body: JSON.stringify({ content: text }) }
      );
      setChatMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err) {
      notify('Message blocked', err instanceof Error ? err.message : 'Unable to send message.', 'error');
    }
  };

  if (loading && !presentation) return <SkeletonRows count={3} />;

  if (!presentation || !presentation.room) {
    return (
      <Surface className="p-5">
        <EmptyState
          title="No Judging Presentation Scheduled Yet"
          description="Once an Event Organizer assigns your team to a judging room and queue, your schedule, waiting room, and live presentation access will appear here automatically."
        />
      </Surface>
    );
  }

  const banner = statusBannerCopy(presentation);
  const sub = presentation.officialSubmission;
  const liveHref = safeHref(liveSession?.meetingUrl || presentation.room.meetingUrl || undefined);

  return (
    <div className="space-y-4">
      <Surface className="p-5 space-y-4">
        {/* Header & Live Sync Indicator */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Radio className={`w-4 h-4 ${socketConnected ? 'text-[#14B8A6]' : 'text-[#F59E0B]'}`} />
              <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Live Project Presentation — {presentation.room.label}
              </h3>
              <StatusText status={presentation.presentationStatus} />
            </div>
            <MetaLine
              items={[
                presentation.teamName,
                presentation.track,
                socketConnected ? 'Live queue connected' : 'Reconnecting...',
                presentation.scheduledSlot ? `Slot: ${formatDateTime(presentation.scheduledSlot)}` : 'Slot TBD',
              ]}
            />
          </div>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
        </div>

        {/* Status Banner */}
        <div className={`p-3 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${banner.tone}`}>
          <span>{banner.label}</span>
          {presentation.room.roomOccupiedByOther && !['invited', 'presenting'].includes(presentation.presentationStatus) && (
            <span className="text-[11px] opacity-90">Room active with another team — one active team per room enforced</span>
          )}
        </div>

        {/* Queue Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl glass-subtle">
            <p className="text-[#64748B]">Queue Position</p>
            <p className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
              {['invited', 'presenting'].includes(presentation.presentationStatus)
                ? 'Active Now'
                : presentation.queuePosition
                ? `#${presentation.queuePosition}`
                : '—'}
            </p>
          </div>
          <div className="p-3 rounded-xl glass-subtle">
            <p className="text-[#64748B]">Teams Ahead</p>
            <p className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
              {presentation.teamsAhead}
            </p>
          </div>
          <div className="p-3 rounded-xl glass-subtle">
            <p className="text-[#64748B] flex items-center gap-1"><Clock className="w-3 h-3" /> Est. Wait</p>
            <p className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
              {presentation.estimatedWaitMinutes} min
            </p>
          </div>
          <div className="p-3 rounded-xl glass-subtle">
            <p className="text-[#64748B]">Slot Duration</p>
            <p className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
              {presentation.durationMinutes} min
            </p>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {!inLiveRoom && presentation.canEnterWaitingRoom && !inWaitingRoom && (
            <Button variant="secondary" size="sm" disabled={joining} onClick={() => void enterWaitingRoom()}>
              Enter Waiting Room
            </Button>
          )}
          {!inLiveRoom && (
            <Button
              variant="primary"
              size="sm"
              disabled={joining || !presentation.canJoinLiveMeeting}
              onClick={() => void enterLiveRoom()}
            >
              <Video className="w-3.5 h-3.5" />
              {presentation.canJoinLiveMeeting
                ? 'Enter Live Presentation Room'
                : presentation.room.configured
                ? 'Locked Until Judge Invites Team'
                : 'Meeting Provider Not Configured'}
            </Button>
          )}
          {inLiveRoom && (
            <Button variant="danger" size="sm" onClick={leaveLiveRoom}>
              <LogOut className="w-3.5 h-3.5" />
              Leave Room
            </Button>
          )}
          {!presentation.room.configured && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#B91C1C] dark:text-[#FCA5A5]">
              <AlertTriangle className="w-3.5 h-3.5" />
              Judging room meeting link is not configured yet. Contact your organizer.
            </span>
          )}
        </div>

        {/* Live Presentation Room (Reusing existing Jitsi/Google Meet provider + real WebRTC device controls) */}
        {inLiveRoom && liveSession && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t glass-divider">
            <div className="lg:col-span-7 space-y-3">
              <div className="p-4 rounded-xl glass-subtle space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {liveSession.roomLabel} ({liveSession.provider === 'google_meet' ? 'Google Meet' : 'Jitsi Meet'})
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Official meeting session shared with your assigned judges — zero duplicate rooms.
                    </p>
                  </div>
                  {liveHref ? (
                    <a
                      href={liveHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn-primary text-white text-xs font-semibold"
                    >
                      Open Meeting Room <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5]">Provider unavailable</span>
                  )}
                </div>

                {/* Local WebRTC Camera / Screen Preview */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative rounded-xl overflow-hidden bg-[#0F172A] aspect-video flex items-center justify-center">
                    <video ref={videoRef} autoPlay muted playsInline className={`w-full h-full object-cover ${camEnabled ? 'block' : 'hidden'}`} />
                    {!camEnabled && (
                      <div className="text-center text-[11px] text-white/70 space-y-1 p-3">
                        <VideoOff className="w-5 h-5 mx-auto opacity-70" />
                        <p>Camera preview off</p>
                      </div>
                    )}
                  </div>
                  <div className="relative rounded-xl overflow-hidden bg-[#0F172A] aspect-video flex items-center justify-center">
                    <video ref={screenRef} autoPlay muted playsInline className={`w-full h-full object-cover ${screenSharing ? 'block' : 'hidden'}`} />
                    {!screenSharing && (
                      <div className="text-center text-[11px] text-white/70 space-y-1 p-3">
                        <Monitor className="w-5 h-5 mx-auto opacity-70" />
                        <p>Optional live demo screen share</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void startDeviceCheck(!camEnabled, micEnabled, selectedAudioId || undefined)}>
                    {camEnabled ? <Video className="w-3.5 h-3.5 text-[#14B8A6]" /> : <VideoOff className="w-3.5 h-3.5" />}
                    {camEnabled ? 'Camera On' : 'Enable Camera'}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => void startDeviceCheck(camEnabled, !micEnabled, selectedAudioId || undefined)}>
                    {micEnabled ? <Mic className="w-3.5 h-3.5 text-[#14B8A6]" /> : <MicOff className="w-3.5 h-3.5" />}
                    {micEnabled ? 'Mic On' : 'Enable Mic'}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => void toggleScreenShare()}>
                    {screenSharing ? <MonitorOff className="w-3.5 h-3.5 text-[#F59E0B]" /> : <Monitor className="w-3.5 h-3.5" />}
                    {screenSharing ? 'Stop Share' : 'Share Screen'}
                  </Button>
                </div>

                {audioDevices.length > 0 && (
                  <Select
                    label="Audio Input Device"
                    value={selectedAudioId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedAudioId(id);
                      if (micEnabled || camEnabled) void startDeviceCheck(camEnabled, micEnabled, id);
                    }}
                    className="!text-xs"
                  >
                    {audioDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Microphone ${i + 1}`}
                      </option>
                    ))}
                  </Select>
                )}

                {mediaError && (
                  <p className="text-[11px] text-[#B45309] dark:text-[#FBBF24]">{mediaError}</p>
                )}
              </div>
            </div>

            {/* Isolated Judging Room Chat (Unlocked ONLY when invited/presenting & chatEnabled) */}
            <div className="lg:col-span-5 flex flex-col rounded-xl glass-subtle h-[320px]">
              <div className="px-4 py-2.5 border-b glass-divider flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5 text-[#0F172A] dark:text-[#F8FAFC]">
                  <MessageSquare className="w-3.5 h-3.5 text-[#2563EB]" />
                  Judging Room Q&A Chat
                </span>
                <span className="text-[10px] text-[#64748B]">{chatEnabled ? 'Isolated' : 'Disabled'}</span>
              </div>
              {chatEnabled ? (
                <>
                  <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs hs-scrollbar">
                    {chatMessages.length === 0 ? (
                      <p className="text-[#64748B]">Communicate with your assigned judge(s) during the live session.</p>
                    ) : (
                      chatMessages.map((m) => (
                        <div key={m.id} className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-[10px] text-[#64748B]">
                            <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.senderName}</span>
                            <span>{formatDateTime(m.createdAt)}</span>
                          </div>
                          <p className="px-2.5 py-1.5 rounded-lg glass-panel text-[#0F172A] dark:text-[#F1F5F9]">{m.content}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={sendPresentationChat} className="p-2.5 border-t glass-divider flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Message judge..."
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg glass-input"
                    />
                    <Button type="submit" size="sm"><Send className="w-3.5 h-3.5" /></Button>
                  </form>
                </>
              ) : (
                <div className="p-4 text-xs text-[#64748B]">Meeting chat is disabled for this judging room.</div>
              )}
            </div>
          </div>
        )}

        {/* Waiting Room Device Check (Shown before live admission) */}
        {!inLiveRoom && (inWaitingRoom || presentation.canEnterWaitingRoom) && (
          <div className="p-4 rounded-xl glass-subtle space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Pre-Presentation Device Check {inWaitingRoom && <span className="text-[#0D9488] dark:text-[#2DD4BF] ml-1">· Checked In</span>}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => void startDeviceCheck(!camEnabled, micEnabled, selectedAudioId || undefined)}>
                  {camEnabled ? <Video className="w-3.5 h-3.5 text-[#14B8A6]" /> : <VideoOff className="w-3.5 h-3.5" />}
                  {camEnabled ? 'Stop Cam' : 'Test Camera'}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void startDeviceCheck(camEnabled, !micEnabled, selectedAudioId || undefined)}>
                  {micEnabled ? <Mic className="w-3.5 h-3.5 text-[#14B8A6]" /> : <MicOff className="w-3.5 h-3.5" />}
                  {micEnabled ? 'Stop Mic' : 'Test Mic'}
                </Button>
              </div>
            </div>
            {camEnabled && (
              <video ref={videoRef} autoPlay muted playsInline className="w-60 aspect-video rounded-xl object-cover bg-[#0F172A]" />
            )}
            {mediaError && <p className="text-[11px] text-[#B45309] dark:text-[#FBBF24]">{mediaError}</p>}
          </div>
        )}

        {/* Details Grid: Instructions, Team, Judges & Official Submission */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
          <div className="p-3.5 rounded-xl glass-subtle space-y-1.5">
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Presentation Instructions</p>
            <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">{presentation.instructions}</p>
            <p className="text-[11px] text-[#64748B] pt-1">{presentation.attendanceRule}</p>
          </div>

          <div className="p-3.5 rounded-xl glass-subtle space-y-2">
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#2563EB]" /> Authorized Presenters & Judges
            </p>
            <div className="space-y-1">
              {presentation.authorizedMembers.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{m.name}</span>
                  {m.isLeader && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                      <Crown className="w-3 h-3" /> Leader
                    </span>
                  )}
                </div>
              ))}
            </div>
            {presentation.assignedJudges.length > 0 && (
              <div className="pt-2 border-t glass-divider space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">Assigned Judge(s)</p>
                {presentation.assignedJudges.map((j) => (
                  <p key={j.id} className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{j.name} · {j.title}</p>
                ))}
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl glass-subtle space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Official Submission</p>
              {presentation.readOnlyLock.locked && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                  <Lock className="w-3 h-3" /> Read-Only
                </span>
              )}
            </div>
            {sub ? (
              <div className="space-y-1.5">
                <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">{sub.title}</p>
                <MetaLine items={[`v${sub.version}`, sub.status.replace('_', ' ')]} />
                <div className="flex flex-wrap gap-2.5 text-[11px] pt-0.5">
                  {safeHref(sub.githubUrl) && (
                    <a href={safeHref(sub.githubUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">GitHub</a>
                  )}
                  {safeHref(sub.demoUrl) && (
                    <a href={safeHref(sub.demoUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Demo</a>
                  )}
                  {safeHref(sub.presentationUrl) && (
                    <a href={safeHref(sub.presentationUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#93C5FD] hover:underline">Slides</a>
                  )}
                </div>
                <p className="text-[10px] text-[#0D9488] dark:text-[#2DD4BF] flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Shared directly with judges — no re-upload needed.
                </p>
              </div>
            ) : (
              <p className="text-[#64748B]">No official submission recorded yet.</p>
            )}
          </div>
        </div>
      </Surface>
    </div>
  );
}
