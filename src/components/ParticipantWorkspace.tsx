import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import QRCode from 'qrcode';
import { Check, ExternalLink, Plus, Send, ShieldCheck } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate, getAuthToken } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type {
  Certificate,
  ChatMessage,
  CodingChallenge,
  Hackathon,
  Meeting,
  MentorProfile,
  MentorSession,
  NotificationItem,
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

export type ParticipantTab =
  | 'overview'
  | 'discover'
  | 'events'
  | 'team'
  | 'matching'
  | 'room'
  | 'submissions'
  | 'coding'
  | 'mentors'
  | 'notifications'
  | 'passport'
  | 'profile';

interface MatchResult {
  candidateId: string;
  name: string;
  compatibilityScore: number;
  explanation: string;
  skillOverlap: string[];
  missingSkillsFilled: string[];
  suggestedRole: string;
  profile: { email: string; headline: string; skills: string[]; availability: string } | null;
}

export function ParticipantWorkspace({ tab, onNavigate }: { tab: ParticipantTab; onNavigate: (t: ParticipantTab) => void }) {
  const { user, refreshProfile } = useAuth();
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [publicEvents, setPublicEvents] = useState<Hackathon[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [invitations, setInvitations] = useState<Array<{ id: string; teamName: string; message: string; status: string; inviteeEmail: string }>>([]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [challenges, setChallenges] = useState<CodingChallenge[]>([]);
  const [sandboxConfigured, setSandboxConfigured] = useState(false);
  const [mentors, setMentors] = useState<MentorProfile[]>([]);
  const [mentorSessions, setMentorSessions] = useState<MentorSession[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [passportData, setPassportData] = useState<{
    passport: { verifiedEvents: number; bio: string; badges: string[]; publicSlug: string };
    certificates: Certificate[];
    projects: Submission[];
  } | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  // Interactive forms
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [newTeam, setNewTeam] = useState({ name: '', track: 'Applied AI' });
  const [inviteEmail, setInviteEmail] = useState('');
  const [resourceForm, setResourceForm] = useState({ title: '', url: '' });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [subForm, setSubForm] = useState({ title: '', summary: '', problemStatement: '', solution: '', techStack: 'React, TypeScript, Node.js', githubUrl: '', demoUrl: '', note: '' });
  const [matchTrack, setMatchTrack] = useState('Applied AI');
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [selectedChallenge, setSelectedChallenge] = useState<CodingChallenge | null>(null);
  const [codeDraft, setCodeDraft] = useState('');
  const [codeLang, setCodeLang] = useState('TypeScript');
  const [mentorReq, setMentorReq] = useState<MentorProfile | null>(null);
  const [sessionForm, setSessionForm] = useState({ topic: '', question: '', preferredSlot: '' });
  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    headline: user?.headline || '',
    skills: (user?.skills || []).join(', '),
    preferredTech: (user?.preferredTech || []).join(', '),
    desiredRoles: (user?.desiredRoles || []).join(', '),
    availability: user?.availability || '',
    openToTeamMatch: Boolean(user?.openToTeamMatch),
    consentProfileShare: Boolean(user?.consentProfileShare),
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pub, reg, tm, inv, rnd, mtg, sub, ch, mnt, ntf, psp] = await Promise.all([
        apiRequest<{ hackathons: Hackathon[] }>('/public/hackathons'),
        apiRequest<{ registrations: Registration[] }>('/registrations'),
        apiRequest<{ teams: Team[] }>('/teams'),
        apiRequest<{ invitations: typeof invitations }>('/team-invitations'),
        apiRequest<{ rounds: Round[] }>('/rounds'),
        apiRequest<{ meetings: Meeting[] }>('/meetings'),
        apiRequest<{ submissions: Submission[] }>('/submissions'),
        apiRequest<{ sandboxConfigured: boolean; challenges: CodingChallenge[] }>('/coding/challenges'),
        apiRequest<{ mentors: MentorProfile[]; sessions: MentorSession[] }>('/mentors'),
        apiRequest<{ notifications: NotificationItem[] }>('/notifications'),
        apiRequest<{ passport: { verifiedEvents: number; bio: string; badges: string[]; publicSlug: string }; certificates: Certificate[]; projects: Submission[] }>('/passport/me'),
      ]);
      setPublicEvents(pub.hackathons);
      setRegistrations(reg.registrations);
      setTeams(tm.teams);
      setInvitations(inv.invitations);
      setRounds(rnd.rounds);
      setMeetings(mtg.meetings);
      setSubmissions(sub.submissions);
      setSandboxConfigured(ch.sandboxConfigured);
      setChallenges(ch.challenges);
      if (!selectedChallenge && ch.challenges.length > 0) {
        setSelectedChallenge(ch.challenges[0]);
        setCodeDraft(ch.challenges[0].starterCode);
      }
      setMentors(mnt.mentors);
      setMentorSessions(mnt.sessions);
      setNotifications(ntf.notifications);
      setPassportData(psp);

      const qrs: Record<string, string> = {};
      for (const cert of psp.certificates) {
        const url = `${window.location.origin}/?verify=${encodeURIComponent(cert.certificateCode)}`;
        qrs[cert.id] = await QRCode.toDataURL(url, { width: 140, margin: 1 });
      }
      setQrMap(qrs);
    } finally {
      setLoading(false);
    }
  }, [selectedChallenge]);

  useEffect(() => {
    void load();
  }, [load]);

  const myTeam = teams.find((t) => user && t.memberIds.includes(user.id)) || teams[0];
  const activeRound = rounds.find((r) => r.status === 'active') || rounds[0];
  const primaryHk = publicEvents.find((h) => h.status === 'live') || publicEvents[0];

  // Real-time Socket.IO room chat
  useEffect(() => {
    if (tab !== 'room' || !myTeam) return;
    apiRequest<{ messages: ChatMessage[] }>(`/chat/${myTeam.id}`)
      .then((res) => setChatMessages(res.messages))
      .catch(() => {});

    const token = getAuthToken();
    if (!token) return;
    const socket = io({ auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      socket.emit('room:join-team', myTeam.id);
    });
    socket.on('chat:message', (msg: ChatMessage) => {
      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });
    socket.on('team:resource_added', () => void load());
    return () => {
      socket.emit('room:leave-team', myTeam.id);
      socket.disconnect();
    };
  }, [tab, myTeam?.id, load]);

  if (loading && publicEvents.length === 0) return <SkeletonRows count={5} />;

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myTeam || !chatInput.trim()) return;
    const content = chatInput.trim();
    setChatInput('');
    try {
      const res = await apiRequest<{ message: ChatMessage }>(`/chat/${myTeam.id}`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      setChatMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    } catch (err) {
      notify('Send failed', err instanceof Error ? err.message : 'Unable to send message', 'error');
    }
  };

  const runAIMatch = async () => {
    setMatchingBusy(true);
    try {
      const res = await apiRequest<{ matches: MatchResult[] }>('/ai/team-match', {
        method: 'POST',
        body: JSON.stringify({ desiredTrack: matchTrack }),
      });
      setMatches(res.matches);
      notify('Team matches generated', `Found ${res.matches.length} complementary profiles.`, 'success');
    } catch (err) {
      notify('Team matching notice', err instanceof Error ? err.message : 'Unable to run matching', 'error');
    } finally {
      setMatchingBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* OVERVIEW */}
      {tab === 'overview' && (
        <>
          <div>
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">
              Welcome back, {user?.name.split(' ')[0]}
            </h2>
            <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
              Your registered events, team progress, submissions, and upcoming sessions.
            </p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricBlock label="Registered Events" value={registrations.length} />
            <MetricBlock label="My Team" value={myTeam ? myTeam.status : 'Unassigned'} note={myTeam?.name || 'Create or join a team'} />
            <MetricBlock label="Submissions" value={submissions.length} />
            <MetricBlock label="Unread Alerts" value={notifications.filter((n) => !n.read).length} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Current Round Schedule</h3>
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {rounds.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                    <div>
                      <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{r.name}</p>
                      <p className="text-[#667085] dark:text-[#94A3B8] tabular-nums">{formatDateTime(r.endTime)}</p>
                    </div>
                    <StatusText status={r.status} />
                  </div>
                ))}
              </div>
            </Surface>

            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Quick Actions</h3>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" size="sm" onClick={() => onNavigate('room')}>Open Virtual Room</Button>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('submissions')}>Update Submission</Button>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('matching')}>AI Team Matching</Button>
                <Button variant="secondary" size="sm" onClick={() => onNavigate('passport')}>Digital Passport</Button>
              </div>
            </Surface>
          </div>
        </>
      )}

      {/* DISCOVER */}
      {tab === 'discover' && (
        <div className="space-y-4">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Discover Hackathons</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {publicEvents.map((hk) => {
              const isReg = registrations.some((r) => r.hackathonId === hk.id);
              return (
                <Surface key={hk.id} className="overflow-hidden flex flex-col">
                  <SafeBanner src={hk.bannerUrl} alt={hk.title} className="w-full h-36" />
                  <div className="p-5 space-y-2.5 flex-1 flex flex-col">
                    <MetaLine items={[hk.organizationName, hk.mode.replace('_', ' ')]} />
                    <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">{hk.title}</h3>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{hk.tagline}</p>
                    <div className="mt-auto pt-3 border-t glass-divider flex items-center justify-between">
                      <StatusText status={isReg ? 'approved' : hk.status} />
                      {!isReg && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={async () => {
                            await apiRequest('/registrations', {
                              method: 'POST',
                              body: JSON.stringify({ hackathonId: hk.id, institution: 'ANEXA Member', trackPreference: hk.tracks[0] }),
                            });
                            notify('Registered', `Confirmed for ${hk.title}.`, 'success');
                            void load();
                          }}
                        >
                          Register
                        </Button>
                      )}
                    </div>
                  </div>
                </Surface>
              );
            })}
          </div>
        </div>
      )}

      {/* MY EVENTS */}
      {tab === 'events' && (
        <div className="space-y-4">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">My Events</h2>
          {registrations.length === 0 ? (
            <EmptyState title="No registrations yet" description="Discover open hackathons to register." action={<Button variant="primary" size="sm" onClick={() => onNavigate('discover')}>Browse Events</Button>} />
          ) : (
            <div className="space-y-3">
              {registrations.map((r) => {
                const hk = publicEvents.find((h) => h.id === r.hackathonId);
                return (
                  <Surface key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{hk?.title || r.hackathonId}</h3>
                      <MetaLine items={[`Track: ${r.trackPreference}`, `Registered ${formatShortDate(r.registeredAt)}`]} />
                    </div>
                    <StatusText status={r.status} />
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MY TEAM */}
      {tab === 'team' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">My Team</h2>
            <Button variant="primary" size="sm" onClick={() => setTeamModalOpen(true)}><Plus className="w-4 h-4" />Create Team</Button>
          </div>

          {myTeam && (
            <Surface className="p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-display font-bold text-[#101828] dark:text-[#F8FAFC]">{myTeam.name}</h3>
                  <MetaLine items={[myTeam.track, `${myTeam.memberIds.length} member(s)`, `Queue: ${myTeam.presentationStatus.replace('_', ' ')}`]} />
                </div>
                <StatusText status={myTeam.status} />
              </div>
              <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{myTeam.announcement}</p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest('/team-invitations', {
                    method: 'POST',
                    body: JSON.stringify({ teamId: myTeam.id, inviteeEmail: inviteEmail }),
                  });
                  setInviteEmail('');
                  notify('Invitation sent', 'Teammate notified inside ANEXA.', 'success');
                  void load();
                }}
                className="flex flex-col sm:flex-row gap-2 pt-3 border-t glass-divider"
              >
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite teammate by email..."
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0B1120] border glass-divider"
                />
                <Button type="submit" variant="secondary" size="sm">Send Invite</Button>
              </form>
            </Surface>
          )}

          {invitations.length > 0 && (
            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Team Invitations</h3>
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {invitations.map((inv) => (
                  <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{inv.teamName}</p>
                      <p className="text-[#667085] dark:text-[#94A3B8]">{inv.message || inv.inviteeEmail}</p>
                    </div>
                    {inv.status === 'pending' && inv.inviteeEmail.toLowerCase() === user?.email.toLowerCase() ? (
                      <div className="flex gap-2">
                        <Button variant="primary" size="sm" onClick={async () => { await apiRequest(`/team-invitations/${inv.id}/respond`, { method: 'POST', body: JSON.stringify({ decision: 'accepted' }) }); notify('Joined team', `Accepted invite to ${inv.teamName}.`, 'success'); void load(); }}>Accept</Button>
                        <Button variant="secondary" size="sm" onClick={async () => { await apiRequest(`/team-invitations/${inv.id}/respond`, { method: 'POST', body: JSON.stringify({ decision: 'declined' }) }); void load(); }}>Decline</Button>
                      </div>
                    ) : (
                      <StatusText status={inv.status} />
                    )}
                  </div>
                ))}
              </div>
            </Surface>
          )}
        </div>
      )}

      {/* AI TEAM MATCHING */}
      {tab === 'matching' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">AI Team Matching</h2>
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">Recommends consenting teammates based on complementary skills and desired roles.</p>
          </div>
          <Surface className="p-5 flex flex-col sm:flex-row gap-3 sm:items-end justify-between">
            <div className="w-full sm:max-w-xs">
              <Select label="Preferred Track" value={matchTrack} onChange={(e) => setMatchTrack(e.target.value)}>
                <option value="Applied AI">Applied AI</option>
                <option value="Healthcare Access">Healthcare Access</option>
                <option value="Civic Infrastructure">Civic Infrastructure</option>
              </Select>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#667085] dark:text-[#94A3B8]">
                Profile sharing consent: <strong className={user?.consentProfileShare ? 'text-[#0D9488] dark:text-[#14B8A6]' : 'text-[#DC2626] dark:text-[#F97373]'}>{user?.consentProfileShare ? 'Enabled' : 'Disabled'}</strong>
              </span>
              <Button variant="primary" size="sm" disabled={matchingBusy} onClick={() => void runAIMatch()}>
                {matchingBusy ? 'Matching...' : 'Find Complementary Teammates'}
              </Button>
            </div>
          </Surface>

          {matches.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {matches.map((m) => (
                <Surface key={m.candidateId} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{m.name}</h3>
                      <p className="text-xs text-[#3949AB] dark:text-[#93C5FD]">Suggested role: {m.suggestedRole}</p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                      {m.compatibilityScore}% fit
                    </span>
                  </div>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8] leading-relaxed">{m.explanation}</p>
                  <MetaLine items={[`Adds: ${m.missingSkillsFilled.join(', ') || 'Complementary focus'}`]} />
                  {myTeam && m.profile?.email && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        await apiRequest('/team-invitations', {
                          method: 'POST',
                          body: JSON.stringify({ teamId: myTeam.id, inviteeEmail: m.profile!.email, message: `Matched for ${matchTrack}: ${m.suggestedRole}` }),
                        });
                        notify('Invitation sent', `Invited ${m.name} to ${myTeam.name}.`, 'success');
                      }}
                    >
                      Invite to {myTeam.name}
                    </Button>
                  )}
                </Surface>
              ))}
            </div>
          )}
        </div>
      )}

      {/* UNIFIED VIRTUAL HACKATHON ROOM */}
      {tab === 'room' && myTeam && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">
                Virtual Room — {myTeam.name}
              </h2>
              <MetaLine items={[myTeam.track, activeRound ? `Active: ${activeRound.name}` : 'Between rounds', activeRound ? `Ends ${formatDateTime(activeRound.endTime)}` : '']} />
            </div>
            {meetings[0] && /^https?:\/\//i.test(meetings[0].url || '') && (
              <a
                href={meetings[0].url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white"
              >
                Join {meetings[0].provider === 'jitsi' ? 'Jitsi' : 'Google Meet'}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Team Chat (Socket.IO) */}
            <Surface className="lg:col-span-7 flex flex-col h-[460px]">
              <div className="px-5 py-3.5 border-b glass-divider">
                <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Team Chat (Real-Time)</h3>
              </div>
              <div className="flex-1 overflow-y-auto p-5 space-y-3 hs-scrollbar">
                {chatMessages.map((msg) => (
                  <div key={msg.id} className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">{msg.senderName}</span>
                      <span className="text-[#667085] dark:text-[#94A3B8] tabular-nums">{formatDateTime(msg.createdAt)}</span>
                    </div>
                    <p className="text-xs text-[#172033] dark:text-[#F8FAFC] glass-subtle rounded-lg px-3 py-2 inline-block max-w-lg">
                      {msg.content}
                    </p>
                  </div>
                ))}
              </div>
              <form onSubmit={sendChat} className="p-4 border-t glass-divider flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message teammates..."
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0B1120] border glass-divider"
                />
                <Button type="submit" variant="primary" size="sm"><Send className="w-3.5 h-3.5" />Send</Button>
              </form>
            </Surface>

            {/* Shared Resources & Announcements */}
            <div className="lg:col-span-5 space-y-4">
              <Surface className="p-5 space-y-2">
                <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Announcements</h3>
                <p className="text-xs text-[#667085] dark:text-[#94A3B8] leading-relaxed">{myTeam.announcement}</p>
              </Surface>

              <Surface className="p-5 space-y-3">
                <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Shared Resources</h3>
                <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                  {myTeam.sharedResources
                    .filter((res) => /^https?:\/\//i.test(res.url || ''))
                    .map((res) => (
                      <a key={res.id} href={res.url} target="_blank" rel="noopener noreferrer" className="py-2 flex items-center justify-between text-xs text-[#3B82F6] hover:underline">
                        <span className="truncate">{res.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await apiRequest(`/teams/${myTeam.id}/resources`, { method: 'POST', body: JSON.stringify(resourceForm) });
                    setResourceForm({ title: '', url: '' });
                    notify('Resource added', 'Visible to your team room.', 'success');
                    void load();
                  }}
                  className="space-y-2 pt-2 border-t glass-divider"
                >
                  <Input placeholder="Resource label" required value={resourceForm.title} onChange={(e) => setResourceForm({ ...resourceForm, title: e.target.value })} />
                  <Input placeholder="https://github.com/..." required type="url" value={resourceForm.url} onChange={(e) => setResourceForm({ ...resourceForm, url: e.target.value })} />
                  <Button type="submit" variant="secondary" size="sm">Add Link</Button>
                </form>
              </Surface>
            </div>
          </div>
        </div>
      )}

      {/* SUBMISSIONS */}
      {tab === 'submissions' && (
        <div className="space-y-6">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Project Submissions</h2>
          {myTeam && activeRound && (
            <Surface className="p-6 space-y-4">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">
                Submit or Update Project ({myTeam.name} · {activeRound.name})
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiRequest('/submissions', {
                    method: 'POST',
                    body: JSON.stringify({
                      hackathonId: myTeam.hackathonId,
                      roundId: activeRound.id,
                      teamId: myTeam.id,
                      title: subForm.title,
                      summary: subForm.summary,
                      problemStatement: subForm.problemStatement,
                      solution: subForm.solution,
                      techStack: subForm.techStack.split(',').map((t) => t.trim()).filter(Boolean),
                      githubUrl: subForm.githubUrl,
                      demoUrl: subForm.demoUrl,
                      note: subForm.note || 'Updated project brief',
                    }),
                  });
                  notify('Submission saved', 'Version recorded and checked for text overlap indicators.', 'success');
                  void load();
                }}
                className="space-y-3"
              >
                <Input label="Project Title" required value={subForm.title} onChange={(e) => setSubForm({ ...subForm, title: e.target.value })} />
                <Textarea label="Executive Summary" rows={2} required value={subForm.summary} onChange={(e) => setSubForm({ ...subForm, summary: e.target.value })} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Textarea label="Problem Statement" rows={2} required value={subForm.problemStatement} onChange={(e) => setSubForm({ ...subForm, problemStatement: e.target.value })} />
                  <Textarea label="Proposed Solution" rows={2} required value={subForm.solution} onChange={(e) => setSubForm({ ...subForm, solution: e.target.value })} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input label="Tech Stack (comma separated)" required value={subForm.techStack} onChange={(e) => setSubForm({ ...subForm, techStack: e.target.value })} />
                  <Input label="GitHub URL" type="url" value={subForm.githubUrl} onChange={(e) => setSubForm({ ...subForm, githubUrl: e.target.value })} />
                  <Input label="Live Demo URL" type="url" value={subForm.demoUrl} onChange={(e) => setSubForm({ ...subForm, demoUrl: e.target.value })} />
                </div>
                <Input label="Version Note" placeholder="e.g., Added final demo link and FHIR spec" value={subForm.note} onChange={(e) => setSubForm({ ...subForm, note: e.target.value })} />
                <Button type="submit" variant="primary" size="sm">Save Submission Version</Button>
              </form>
            </Surface>
          )}
          <div className="space-y-3">
            {submissions.map((s) => (
              <Surface key={s.id} className="p-5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <MetaLine items={[s.teamName, `Version ${s.version}`, formatDateTime(s.submittedAt)]} />
                    <h4 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{s.title}</h4>
                  </div>
                  <StatusText status={s.status} />
                </div>
                <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{s.summary}</p>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* CODING CHALLENGES */}
      {tab === 'coding' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Coding Challenges</h2>
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
              {sandboxConfigured
                ? 'Isolated sandbox execution service connected.'
                : 'Draft mode active: untrusted code is never executed on the main API server. Configure CODE_EXECUTOR_URL to enable sandbox test runs.'}
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 space-y-2">
              {challenges.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setSelectedChallenge(ch);
                    setCodeDraft(ch.starterCode);
                    setCodeLang(ch.languageOptions[0] || 'TypeScript');
                  }}
                  className={`w-full text-left p-4 rounded-2xl glass-card-hover cursor-pointer ${
                    selectedChallenge?.id === ch.id
                      ? 'glass-card-selected'
                      : 'glass-panel'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{ch.title}</p>
                  <MetaLine items={[ch.difficulty, `${ch.timeLimitMinutes} min`]} />
                </button>
              ))}
            </div>
            {selectedChallenge && (
              <Surface className="lg:col-span-8 p-5 space-y-4">
                <div className="space-y-1">
                  <MetaLine items={[selectedChallenge.difficulty, `${selectedChallenge.timeLimitMinutes} min limit`]} />
                  <h3 className="text-base font-display font-bold text-[#172033] dark:text-[#F8FAFC]">{selectedChallenge.title}</h3>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8] leading-relaxed">{selectedChallenge.prompt}</p>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Select value={codeLang} onChange={(e) => setCodeLang(e.target.value)} className="w-40">
                    {selectedChallenge.languageOptions.map((l) => <option key={l} value={l}>{l}</option>)}
                  </Select>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      const res = await apiRequest<{ attempt: { executionNote: string } }>('/coding/attempts', {
                        method: 'POST',
                        body: JSON.stringify({ challengeId: selectedChallenge.id, language: codeLang, code: codeDraft }),
                      });
                      notify('Attempt recorded', res.attempt.executionNote, 'info');
                      void load();
                    }}
                  >
                    Save Attempt
                  </Button>
                </div>
                <textarea
                  value={codeDraft}
                  onChange={(e) => setCodeDraft(e.target.value)}
                  rows={12}
                  spellCheck={false}
                  className="w-full p-4 rounded-lg bg-[#0B1120] text-[#F8FAFC] font-mono text-xs leading-relaxed border border-[#26354B] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/40"
                />
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-[#172033] dark:text-[#F8FAFC]">Sample Test Cases</p>
                  {selectedChallenge.testCases.map((tc) => (
                    <div key={tc.id} className="p-2.5 rounded glass-subtle font-mono text-[11px] text-[#667085] dark:text-[#94A3B8]">
                      Input: {tc.input} → Expected: {tc.expectedOutput}
                    </div>
                  ))}
                </div>
              </Surface>
            )}
          </div>
        </div>
      )}

      {/* MENTORS */}
      {tab === 'mentors' && (
        <div className="space-y-5">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Mentor Connect</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {mentors.map((m) => (
              <Surface key={m.id} className="p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{m.name}</h3>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{m.title} · {m.organizationName}</p>
                </div>
                <MetaLine items={m.expertise} />
                <p className="text-xs text-[#667085] dark:text-[#94A3B8] leading-relaxed">{m.bio}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setMentorReq(m);
                    setSessionForm({ topic: '', question: '', preferredSlot: m.availabilitySlots[0] || 'Next available' });
                  }}
                >
                  Request Session
                </Button>
              </Surface>
            ))}
          </div>
          {mentorSessions.length > 0 && (
            <Surface className="p-5 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Your Requested Sessions</h3>
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {mentorSessions.map((s) => (
                  <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{s.topic} — {s.mentorName}</p>
                      <MetaLine items={[s.preferredSlot]} />
                    </div>
                    <StatusText status={s.status} />
                  </div>
                ))}
              </div>
            </Surface>
          )}
        </div>
      )}

      {/* NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Notifications</h2>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await apiRequest('/notifications/mark-all-read', { method: 'POST' });
                void load();
              }}
            >
              <Check className="w-3.5 h-3.5" />
              Mark All Read
            </Button>
          </div>
          <Surface className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {notifications.map((n) => (
              <div key={n.id} className={`p-4 space-y-1 text-xs ${n.read ? 'opacity-70' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-[#172033] dark:text-[#F8FAFC]">{n.title}</p>
                  <span className="text-[#667085] dark:text-[#94A3B8] tabular-nums">{formatDateTime(n.createdAt)}</span>
                </div>
                <p className="text-[#667085] dark:text-[#94A3B8]">{n.body}</p>
              </div>
            ))}
          </Surface>
        </div>
      )}

      {/* DIGITAL PASSPORT */}
      {tab === 'passport' && passportData && (
        <div className="space-y-6">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Digital Hackathon Passport</h2>
          <Surface className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D9488] dark:text-[#14B8A6]">
                <ShieldCheck className="w-4 h-4" />
                Verified Builder Record
              </div>
              <h3 className="text-2xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">{user?.name}</h3>
              <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{passportData.passport.bio || user?.headline}</p>
              <MetaLine items={passportData.passport.badges} />
            </div>
            <div className="text-left sm:text-right">
              <p className="text-3xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] tabular-nums">{passportData.certificates.length}</p>
              <p className="text-xs text-[#667085] dark:text-[#94A3B8]">Verified Certificates</p>
            </div>
          </Surface>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {passportData.certificates.map((cert) => (
              <Surface key={cert.id} className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <p className="font-mono text-xs text-[#3949AB] dark:text-[#93C5FD] tabular-nums">{cert.certificateCode}</p>
                  <h4 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{cert.awardTitle}</h4>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{cert.hackathonTitle}</p>
                  <MetaLine items={[cert.organizationName, formatShortDate(cert.issuedAt)]} />
                </div>
                {qrMap[cert.id] && (
                  <img src={qrMap[cert.id]} alt={cert.certificateCode} className="w-20 h-20 rounded border border-[#E5E7EB] p-1 bg-white shrink-0" />
                )}
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* PROFILE */}
      {tab === 'profile' && (
        <div className="max-w-2xl space-y-5">
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Profile & Matching Preferences</h2>
          <Surface className="p-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest('/auth/profile', {
                  method: 'PATCH',
                  body: JSON.stringify({
                    name: profileForm.name,
                    headline: profileForm.headline,
                    skills: profileForm.skills.split(',').map((s) => s.trim()).filter(Boolean),
                    preferredTech: profileForm.preferredTech.split(',').map((s) => s.trim()).filter(Boolean),
                    desiredRoles: profileForm.desiredRoles.split(',').map((s) => s.trim()).filter(Boolean),
                    availability: profileForm.availability,
                    openToTeamMatch: profileForm.openToTeamMatch,
                    consentProfileShare: profileForm.consentProfileShare,
                  }),
                });
                await refreshProfile();
                notify('Profile saved', 'Your matching preferences were updated.', 'success');
              }}
              className="space-y-4"
            >
              <Input label="Display Name" value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} />
              <Input label="Headline" value={profileForm.headline} onChange={(e) => setProfileForm({ ...profileForm, headline: e.target.value })} />
              <Input label="Skills (comma separated)" value={profileForm.skills} onChange={(e) => setProfileForm({ ...profileForm, skills: e.target.value })} />
              <Input label="Preferred Tech Stack" value={profileForm.preferredTech} onChange={(e) => setProfileForm({ ...profileForm, preferredTech: e.target.value })} />
              <Input label="Desired Team Roles" value={profileForm.desiredRoles} onChange={(e) => setProfileForm({ ...profileForm, desiredRoles: e.target.value })} />
              <Input label="Availability" value={profileForm.availability} onChange={(e) => setProfileForm({ ...profileForm, availability: e.target.value })} />
              <div className="space-y-2 pt-2 text-xs text-[#172033] dark:text-[#F8FAFC]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={profileForm.openToTeamMatch} onChange={(e) => setProfileForm({ ...profileForm, openToTeamMatch: e.target.checked })} />
                  Open to receiving teammate matches
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={profileForm.consentProfileShare} onChange={(e) => setProfileForm({ ...profileForm, consentProfileShare: e.target.checked })} />
                  Consent to sharing my skills and availability for AI team matching
                </label>
              </div>
              <Button type="submit" variant="primary" size="sm">Save Profile</Button>
            </form>
          </Surface>
        </div>
      )}

      {/* Modals */}
      <Modal open={teamModalOpen} onClose={() => setTeamModalOpen(false)} title="Create Team">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!primaryHk) return;
            await apiRequest('/teams', { method: 'POST', body: JSON.stringify({ hackathonId: primaryHk.id, ...newTeam }) });
            setTeamModalOpen(false);
            setNewTeam({ name: '', track: 'Applied AI' });
            notify('Team created', 'Your Virtual Room is now ready.', 'success');
            void load();
          }}
          className="space-y-4"
        >
          <Input label="Team Name" required value={newTeam.name} onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })} />
          <Select label="Track" value={newTeam.track} onChange={(e) => setNewTeam({ ...newTeam, track: e.target.value })}>
            {(primaryHk?.tracks || ['Applied AI', 'Civic Infrastructure']).map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTeamModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create Team</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(mentorReq)} onClose={() => setMentorReq(null)} title={`Request Session — ${mentorReq?.name || ''}`}>
        {mentorReq && myTeam && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/mentors/sessions', {
                method: 'POST',
                body: JSON.stringify({
                  hackathonId: myTeam.hackathonId,
                  mentorId: mentorReq.id,
                  teamId: myTeam.id,
                  ...sessionForm,
                }),
              });
              setMentorReq(null);
              notify('Request sent', `${mentorReq.name} will review your request.`, 'success');
              void load();
            }}
            className="space-y-4"
          >
            <Input label="Topic" required value={sessionForm.topic} onChange={(e) => setSessionForm({ ...sessionForm, topic: e.target.value })} />
            <Textarea label="Question for Mentor" required rows={3} value={sessionForm.question} onChange={(e) => setSessionForm({ ...sessionForm, question: e.target.value })} />
            <Select label="Preferred Slot" value={sessionForm.preferredSlot} onChange={(e) => setSessionForm({ ...sessionForm, preferredSlot: e.target.value })}>
              {mentorReq.availabilitySlots.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
            </Select>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setMentorReq(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Submit Request</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
