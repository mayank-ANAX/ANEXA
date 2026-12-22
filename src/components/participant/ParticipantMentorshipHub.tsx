import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderGit2,
  GraduationCap,
  MessageSquare,
  Save,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  MetricBlock,
  Modal,
  SafeBanner,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import { ProgressBar, safeHref } from './participantTypes';

interface MentorProfileRow {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  title: string;
  organizationName: string;
  expertise: string[];
  availabilitySlots: string[];
  bio: string;
  assignedHackathonIds?: string[];
  assignedBy?: string;
}

interface MentorSessionRow {
  id: string;
  hackathonId: string;
  hackathonTitle: string;
  mentorId: string;
  mentorName: string;
  teamId: string;
  teamName: string;
  requestedBy: string;
  topic: string;
  question: string;
  preferredSlot: string;
  scheduledSlot?: string;
  status: 'pending' | 'accepted' | 'completed' | 'declined';
  meetingUrl?: string;
  feedback?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

interface AssignedTeamRow {
  id: string;
  name: string;
  tagline: string;
  track: string;
  status: string;
  hackathonId: string;
  hackathonTitle: string;
  memberCount: number;
  members: { id: string; name: string; avatarInitials: string; skills: string[]; isLeader: boolean }[];
  project: {
    title: string;
    description: string;
    techStack: string[];
    githubUrl: string;
    demoUrl: string;
    docsUrl: string;
    progressPct: number;
    updatedAt: string;
  } | null;
  milestones: { id: string; title: string; status: string; assigneeName: string; dueDate?: string }[];
  sessionsCount: number;
}

interface MentorshipOverviewData {
  profiles: MentorProfileRow[];
  metrics: {
    assignedHackathons: number;
    pendingRequests: number;
    acceptedSessions: number;
    completedSessions: number;
    assignedTeams: number;
    feedbackCount: number;
  };
  assignedHackathons: {
    id: string;
    title: string;
    status: string;
    mode: string;
    bannerUrl: string;
    organizationName: string;
    startDate: string;
    endDate: string;
    assignedBy: string;
    pendingCount: number;
    acceptedCount: number;
    completedCount: number;
  }[];
  sessions: MentorSessionRow[];
  assignedTeams: AssignedTeamRow[];
  activity: { id: string; title: string; detail: string; status: string; createdAt: string }[];
}

export function ParticipantMentorshipHub({
  onOpenWorkspace,
  initialHackathonId,
}: {
  onOpenWorkspace: (hackathonId: string) => void;
  initialHackathonId?: string;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<MentorshipOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [deniedMsg, setDeniedMsg] = useState('');
  const [subTab, setSubTab] = useState<'requests' | 'teams' | 'profile' | 'activity'>('requests');
  const [hkFilter, setHkFilter] = useState<string>(initialHackathonId || 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'accepted' | 'completed' | 'declined'>('all');

  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string>('');

  const [scheduleTarget, setScheduleTarget] = useState<MentorSessionRow | null>(null);
  const [scheduleForm, setScheduleForm] = useState({ scheduledSlot: '', meetingUrl: '' });

  const [selectedTeam, setSelectedTeam] = useState<AssignedTeamRow | null>(null);

  const [profileForm, setProfileForm] = useState({
    profileId: '',
    title: '',
    organizationName: '',
    expertise: '',
    availabilitySlots: '',
    bio: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setDeniedMsg('');
    try {
      const res = await apiRequest<MentorshipOverviewData>('/participant/mentorship/overview');
      setData(res);
      if (res.profiles[0]) {
        const p = res.profiles[0];
        setProfileForm({
          profileId: p.id,
          title: p.title || '',
          organizationName: p.organizationName || '',
          expertise: (p.expertise || []).join(', '),
          availabilitySlots: (p.availabilitySlots || []).join(', '),
          bio: p.bio || '',
        });
      }
    } catch (err) {
      setDeniedMsg(err instanceof Error ? err.message : 'Mentor access requires authorized assignment.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonRows count={5} />;

  if (deniedMsg || !data) {
    return (
      <Surface className="p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-2xl glass-subtle flex items-center justify-center mx-auto text-[#0D9488] dark:text-[#2DD4BF]">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Organizer Assignment Required
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto leading-relaxed">
          {deniedMsg || 'Mentor capabilities are granted only through authorized invitation or assignment by an Event Organizer.'}
        </p>
      </Surface>
    );
  }

  const updateSession = async (
    sessionId: string,
    payload: {
      status?: 'pending' | 'accepted' | 'declined' | 'completed';
      scheduledSlot?: string;
      meetingUrl?: string;
      feedback?: string;
      notes?: string;
    },
    successTitle: string
  ) => {
    setBusyId(sessionId);
    try {
      await apiRequest(`/participant/mentorship/sessions/${sessionId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      notify(successTitle, 'Team members have been notified.', 'success');
      await load();
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Unable to update session.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const filteredSessions = data.sessions.filter((s) => {
    if (hkFilter !== 'all' && s.hackathonId !== hkFilter) return false;
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    return true;
  });

  const filteredTeams = data.assignedTeams.filter((t) => hkFilter === 'all' || t.hackathonId === hkFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F766E] dark:text-[#2DD4BF] mb-1">
            <GraduationCap className="w-3.5 h-3.5" />
            Authorized Mentor Capabilities
          </div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Mentorship Hub
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Review assigned hackathon requests, schedule sessions, view permitted team projects, and share guidance.
          </p>
        </div>
        {data.assignedHackathons.length > 0 && (
          <div className="w-full sm:w-64">
            <Select
              label="Filter by Hackathon"
              value={hkFilter}
              onChange={(e) => setHkFilter(e.target.value)}
            >
              <option value="all">All Assigned Hackathons ({data.assignedHackathons.length})</option>
              {data.assignedHackathons.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.title}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <MetricBlock
          label="Assigned Events"
          value={data.metrics.assignedHackathons}
          note={`${data.metrics.assignedTeams} assigned team(s)`}
        />
        <MetricBlock
          label="Pending Requests"
          value={data.metrics.pendingRequests}
          note="Awaiting your review"
        />
        <MetricBlock
          label="Scheduled Sessions"
          value={data.metrics.acceptedSessions}
          note="Confirmed office hours"
        />
        <MetricBlock
          label="Completed & Feedback"
          value={data.metrics.completedSessions}
          note={`${data.metrics.feedbackCount} with written notes`}
        />
      </div>

      {/* Assigned Hackathons Strip */}
      {data.assignedHackathons.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.assignedHackathons.map((hk) => (
            <Surface key={hk.id} className="overflow-hidden flex flex-col">
              <div className="relative h-24">
                <SafeBanner src={hk.bannerUrl} alt={hk.title} className="w-full h-24" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/85 via-[#0B1120]/30 to-transparent" />
                <div className="absolute bottom-2.5 left-3.5 right-3.5">
                  <p className="text-[10px] text-white/80">{hk.organizationName} · Assigned by {hk.assignedBy}</p>
                  <h3 className="text-sm font-display font-bold text-white truncate">{hk.title}</h3>
                </div>
              </div>
              <div className="p-4 flex items-center justify-between gap-2 text-xs">
                <MetaLine items={[`${hk.pendingCount} pending`, `${hk.acceptedCount} upcoming`, `${hk.completedCount} done`]} />
                <Button variant="secondary" size="sm" onClick={() => onOpenWorkspace(hk.id)}>
                  Workspace
                  <ArrowRight className="w-3 h-3" />
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      )}

      {/* Sub-navigation */}
      <SegmentedTabs
        value={subTab}
        onChange={setSubTab}
        options={[
          { value: 'requests', label: `Requests & Sessions (${filteredSessions.length})` },
          { value: 'teams', label: `Assigned Teams (${filteredTeams.length})` },
          { value: 'profile', label: 'Availability & Expertise' },
          { value: 'activity', label: `Activity (${data.activity.length})` },
        ]}
      />

      {/* REQUESTS & SESSIONS */}
      {subTab === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['all', 'pending', 'accepted', 'completed', 'declined'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-xl text-xs font-medium capitalize cursor-pointer transition-all ${
                  statusFilter === st
                    ? 'glass-btn-primary text-white'
                    : 'glass-subtle text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {filteredSessions.length === 0 ? (
            <EmptyState
              title="No mentorship requests in this view"
              description="Requests submitted by teams in your assigned hackathons will appear here."
            />
          ) : (
            <div className="space-y-4">
              {filteredSessions.map((s) => {
                const meetHref = safeHref(s.meetingUrl);
                return (
                  <Surface key={s.id} className="p-5 space-y-4 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                            {s.topic}
                          </h4>
                          <StatusText status={s.status} />
                        </div>
                        <MetaLine
                          items={[
                            s.hackathonTitle,
                            `Team: ${s.teamName}`,
                            `Requested by ${s.requestedBy}`,
                            s.scheduledSlot || s.preferredSlot,
                          ]}
                        />
                      </div>
                      {meetHref && s.status === 'accepted' && (
                        <a
                          href={meetHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium shrink-0"
                        >
                          Join Session
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    <div className="p-3 rounded-xl glass-subtle text-[#0F172A] dark:text-[#E2E8F0] leading-relaxed">
                      <span className="font-semibold text-[#475569] dark:text-[#94A3B8] block mb-0.5">
                        Team Question:
                      </span>
                      {s.question}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <Textarea
                        label="Guidance & Feedback (visible to team)"
                        rows={2}
                        value={feedbackMap[s.id] ?? s.feedback ?? ''}
                        onChange={(e) => setFeedbackMap({ ...feedbackMap, [s.id]: e.target.value })}
                        placeholder="Share actionable technical guidance or architecture suggestions..."
                      />
                      <Textarea
                        label="Mentor Session Notes"
                        rows={2}
                        value={notesMap[s.id] ?? s.notes ?? ''}
                        onChange={(e) => setNotesMap({ ...notesMap, [s.id]: e.target.value })}
                        placeholder="Track follow-up checkpoints or resources shared..."
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t glass-divider">
                      <div className="flex flex-wrap items-center gap-2">
                        {s.status === 'pending' && (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={busyId === s.id}
                              onClick={() => {
                                setScheduleTarget(s);
                                setScheduleForm({
                                  scheduledSlot: s.scheduledSlot || s.preferredSlot,
                                  meetingUrl: s.meetingUrl || `https://meet.jit.si/ANEXA-Mentor-${s.id}`,
                                });
                              }}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Accept & Schedule
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={busyId === s.id}
                              onClick={() =>
                                void updateSession(
                                  s.id,
                                  {
                                    status: 'declined',
                                    feedback: feedbackMap[s.id] ?? s.feedback,
                                    notes: notesMap[s.id] ?? s.notes,
                                  },
                                  'Session declined'
                                )
                              }
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Decline
                            </Button>
                          </>
                        )}
                        {s.status === 'accepted' && (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={busyId === s.id}
                              onClick={() =>
                                void updateSession(
                                  s.id,
                                  {
                                    status: 'completed',
                                    feedback: feedbackMap[s.id] ?? s.feedback,
                                    notes: notesMap[s.id] ?? s.notes,
                                  },
                                  'Session completed'
                                )
                              }
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Mark Completed
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busyId === s.id}
                              onClick={() => {
                                setScheduleTarget(s);
                                setScheduleForm({
                                  scheduledSlot: s.scheduledSlot || s.preferredSlot,
                                  meetingUrl: s.meetingUrl || '',
                                });
                              }}
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              Reschedule
                            </Button>
                          </>
                        )}
                      </div>

                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === s.id}
                        onClick={() =>
                          void updateSession(
                            s.id,
                            {
                              feedback: feedbackMap[s.id] ?? s.feedback,
                              notes: notesMap[s.id] ?? s.notes,
                            },
                            'Guidance saved'
                          )
                        }
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Feedback
                      </Button>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ASSIGNED TEAMS */}
      {subTab === 'teams' && (
        filteredTeams.length === 0 ? (
          <EmptyState
            title="No assigned teams yet"
            description="Teams assigned to you or requesting mentorship in your assigned hackathons will appear here."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredTeams.map((t) => {
              const gh = safeHref(t.project?.githubUrl);
              const demo = safeHref(t.project?.demoUrl);
              return (
                <Surface key={t.id} className="p-5 space-y-3 text-xs flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <MetaLine items={[t.hackathonTitle, t.track]} />
                      <h4 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 truncate">
                        {t.name}
                      </h4>
                    </div>
                    <StatusText status={t.status} />
                  </div>

                  {t.project ? (
                    <div className="p-3 rounded-xl glass-subtle space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                          <FolderGit2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                          {t.project.title}
                        </p>
                        <span className="tabular-nums font-medium text-[#475569] dark:text-[#94A3B8]">
                          {t.project.progressPct}%
                        </span>
                      </div>
                      <p className="text-[#475569] dark:text-[#94A3B8] line-clamp-2">{t.project.description}</p>
                      <ProgressBar value={t.project.progressPct} />
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#64748B] truncate">
                          {t.project.techStack.join(' · ') || 'Stack pending'}
                        </span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          {gh && (
                            <a href={gh} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-0.5">
                              Repo <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {demo && (
                            <a href={demo} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-0.5">
                              Demo <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[#64748B] italic">Project workspace not started yet.</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 mt-auto pt-2 border-t glass-divider">
                    <span className="text-[#475569] dark:text-[#94A3B8] inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {t.memberCount} member(s) · {t.sessionsCount} session(s)
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => setSelectedTeam(t)}>
                      View Details
                    </Button>
                  </div>
                </Surface>
              );
            })}
          </div>
        )
      )}

      {/* AVAILABILITY & EXPERTISE PROFILE */}
      {subTab === 'profile' && (
        <Surface className="p-6 max-w-2xl space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Mentor Availability & Expertise Profile
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              Visible to participants inside hackathons where you are authorized by an Event Organizer.
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingProfile(true);
              try {
                await apiRequest('/participant/mentorship/profile', {
                  method: 'PATCH',
                  body: JSON.stringify({
                    profileId: profileForm.profileId || undefined,
                    title: profileForm.title,
                    organizationName: profileForm.organizationName,
                    expertise: profileForm.expertise.split(',').map((x) => x.trim()).filter(Boolean),
                    availabilitySlots: profileForm.availabilitySlots.split(',').map((x) => x.trim()).filter(Boolean),
                    bio: profileForm.bio,
                  }),
                });
                notify('Mentor profile saved', 'Your office hours and expertise are updated.', 'success');
                await load();
              } catch (err) {
                notify('Save failed', err instanceof Error ? err.message : 'Unable to update mentor profile.', 'error');
              } finally {
                setSavingProfile(false);
              }
            }}
            className="space-y-3.5"
          >
            <Input
              label="Mentor Title / Role"
              required
              value={profileForm.title}
              onChange={(e) => setProfileForm({ ...profileForm, title: e.target.value })}
            />
            <Input
              label="Affiliation / Organization"
              required
              value={profileForm.organizationName}
              onChange={(e) => setProfileForm({ ...profileForm, organizationName: e.target.value })}
            />
            <Input
              label="Areas of Expertise (comma separated)"
              value={profileForm.expertise}
              onChange={(e) => setProfileForm({ ...profileForm, expertise: e.target.value })}
              placeholder="System Architecture, API Security, Cloud Deployment"
            />
            <Input
              label="Available Office Hour Slots in IST (comma separated)"
              value={profileForm.availabilitySlots}
              onChange={(e) => setProfileForm({ ...profileForm, availabilitySlots: e.target.value })}
              placeholder="Today 14:00 IST, Today 16:30 IST, Tomorrow 10:00 IST"
            />
            <Textarea
              label="Short Mentor Bio"
              rows={3}
              value={profileForm.bio}
              onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
            />
            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" size="sm" disabled={savingProfile}>
                {savingProfile ? 'Saving...' : 'Save Mentor Profile'}
              </Button>
            </div>
          </form>
        </Surface>
      )}

      {/* ACTIVITY */}
      {subTab === 'activity' && (
        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
            Mentorship Activity Log
          </h3>
          {data.activity.length === 0 ? (
            <p className="text-xs text-[#64748B]">No mentorship activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.activity.map((a) => (
                <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</p>
                    <p className="text-[#475569] dark:text-[#94A3B8]">{a.detail}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusText status={a.status} />
                    <span className="text-[11px] text-[#64748B] tabular-nums inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDateTime(a.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>
      )}

      {/* Schedule / Accept Modal */}
      <Modal
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title={scheduleTarget?.status === 'pending' ? 'Accept & Schedule Mentor Session' : 'Reschedule Session'}
      >
        {scheduleTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateSession(
                scheduleTarget.id,
                {
                  status: 'accepted',
                  scheduledSlot: scheduleForm.scheduledSlot,
                  meetingUrl: scheduleForm.meetingUrl,
                  feedback: feedbackMap[scheduleTarget.id] ?? scheduleTarget.feedback,
                  notes: notesMap[scheduleTarget.id] ?? scheduleTarget.notes,
                },
                'Session confirmed'
              );
              setScheduleTarget(null);
            }}
            className="space-y-3.5"
          >
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
              <strong>{scheduleTarget.teamName}</strong> — {scheduleTarget.topic}
            </p>
            <Input
              label="Confirmed Slot (IST)"
              required
              value={scheduleForm.scheduledSlot}
              onChange={(e) => setScheduleForm({ ...scheduleForm, scheduledSlot: e.target.value })}
              placeholder="Today 16:30 IST"
            />
            <Input
              label="Meeting URL (Jitsi or Google Meet)"
              type="url"
              value={scheduleForm.meetingUrl}
              onChange={(e) => setScheduleForm({ ...scheduleForm, meetingUrl: e.target.value })}
              placeholder="https://meet.jit.si/..."
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setScheduleTarget(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={busyId === scheduleTarget.id}>
                <MessageSquare className="w-3.5 h-3.5" />
                Confirm Session
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Team Details Modal (Permitted Project Info Only) */}
      <Modal
        open={Boolean(selectedTeam)}
        onClose={() => setSelectedTeam(null)}
        title={`Team Overview — ${selectedTeam?.name || ''}`}
      >
        {selectedTeam && (
          <div className="space-y-4 text-xs">
            <MetaLine items={[selectedTeam.hackathonTitle, selectedTeam.track, selectedTeam.status]} />
            {selectedTeam.project && (
              <div className="p-3.5 rounded-xl glass-subtle space-y-2">
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{selectedTeam.project.title}</p>
                <p className="text-[#475569] dark:text-[#94A3B8]">{selectedTeam.project.description}</p>
                <ProgressBar value={selectedTeam.project.progressPct} />
                <div className="flex flex-wrap gap-3 pt-1">
                  {safeHref(selectedTeam.project.githubUrl) && (
                    <a href={safeHref(selectedTeam.project.githubUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline inline-flex items-center gap-1">
                      GitHub <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {safeHref(selectedTeam.project.demoUrl) && (
                    <a href={safeHref(selectedTeam.project.demoUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline inline-flex items-center gap-1">
                      Live Demo <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {safeHref(selectedTeam.project.docsUrl) && (
                    <a href={safeHref(selectedTeam.project.docsUrl)!} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline inline-flex items-center gap-1">
                      Docs <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Team Members</p>
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {selectedTeam.members.map((m) => (
                  <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                      {m.name} {m.isLeader ? '(Team Leader)' : ''}
                    </span>
                    <span className="text-[11px] text-[#64748B] truncate max-w-[55%]">
                      {m.skills.join(', ') || 'Builder'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            {selectedTeam.milestones.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Project Milestones (Read-Only)</p>
                <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                  {selectedTeam.milestones.map((ms) => (
                    <div key={ms.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{ms.title}</p>
                        <MetaLine items={[ms.assigneeName, ms.dueDate ? formatShortDate(ms.dueDate) : 'No due date']} />
                      </div>
                      <StatusText status={ms.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
