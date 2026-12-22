import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Crown,
  ExternalLink,
  History,
  Lock,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
  Video,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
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
import { EventRoleTag, ProgressBar, safeHref, type ParticipantPresentationSnapshot } from './participantTypes';

// ==========================================
// D. TEAM WORKSPACE (Auto Team Leader & Leadership Transfer)
// ==========================================
interface TeamWorkspaceData {
  hackathonRules: {
    minTeamSize: number;
    maxTeamSize: number;
    allowTeamCreation: boolean;
    allowTeamJoins: boolean;
    tracks: string[];
    problemStatements: { id: string; title: string; track: string }[];
  };
  eventRole: 'team_leader' | 'participant';
  myTeam: {
    id: string;
    name: string;
    tagline?: string;
    track: string;
    status: string;
    leaderId: string;
    isLeader: boolean;
    isOpenToJoin?: boolean;
    problemStatementId?: string;
    announcement: string;
    logoUrl?: string;
    memberIds: string[];
    members: { id: string; name: string; avatarInitials: string; headline: string; skills: string[]; desiredRoles: string[]; institution: string }[];
  } | null;
  invitations: { id: string; teamName: string; inviteeEmail: string; message: string; status: string; canRespond: boolean; createdAt: string }[];
  myJoinRequests: { id: string; teamId: string; teamName: string; status: string; message: string; createdAt: string }[];
  incomingJoinRequests: { id: string; userName: string; userEmail: string; message: string; skills: string[]; status: string; createdAt: string }[];
  openTeams: { id: string; name: string; tagline: string; track: string; status: string; leaderName: string; memberCount: number; maxTeamSize: number; isOpenToJoin: boolean; hasPendingRequest: boolean }[];
  presentation?: ParticipantPresentationSnapshot | null;
}

export function WorkspaceTeamModule({
  hackathonId,
  onRoleChanged,
  onOpenPresentations,
}: {
  hackathonId: string;
  onRoleChanged?: () => void;
  onOpenPresentations?: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState<TeamWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [joinTarget, setJoinTarget] = useState<{ id: string; name: string } | null>(null);

  const [newTeam, setNewTeam] = useState({ name: '', tagline: '', track: '', problemStatementId: '', isOpenToJoin: true });
  const [editForm, setEditForm] = useState({ name: '', tagline: '', track: '', announcement: '', isOpenToJoin: true });
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMsg, setInviteMsg] = useState('');
  const [joinMessage, setJoinMessage] = useState('');
  const [nextLeaderId, setNextLeaderId] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<TeamWorkspaceData>(`/participant/events/${hackathonId}/team`);
      setData(res);
      if (!newTeam.track && res.hackathonRules.tracks[0]) {
        setNewTeam((prev) => ({ ...prev, track: res.hackathonRules.tracks[0] }));
      }
      if (res.myTeam) {
        setEditForm({
          name: res.myTeam.name,
          tagline: res.myTeam.tagline || '',
          track: res.myTeam.track,
          announcement: res.myTeam.announcement || '',
          isOpenToJoin: Boolean(res.myTeam.isOpenToJoin),
        });
      }
    } catch (err) {
      notify('Team workspace error', err instanceof Error ? err.message : 'Unable to load team.', 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify, newTeam.track]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonRows count={4} />;
  if (!data) return null;

  const myTeam = data.myTeam;
  const otherMembers = myTeam ? myTeam.members.filter((m) => m.id !== user?.id) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Team Workspace</h3>
          <EventRoleTag role={data.eventRole} />
          <span className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Size rule: {data.hackathonRules.minTeamSize}–{data.hackathonRules.maxTeamSize} members
          </span>
        </div>
        {!myTeam && data.hackathonRules.allowTeamCreation && (
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Create Team (Become Team Leader)
          </Button>
        )}
      </div>

      {/* Pending Invitations */}
      {data.invitations.length > 0 && (
        <Surface className="p-5 space-y-3">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Team Invitations</h4>
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {data.invitations.map((inv) => (
              <div key={inv.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{inv.teamName}</p>
                  <p className="text-[#475569] dark:text-[#94A3B8]">{inv.message || inv.inviteeEmail} · {formatShortDate(inv.createdAt)}</p>
                </div>
                {inv.canRespond ? (
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        try {
                          await apiRequest(`/participant/events/${hackathonId}/team/invitations/${inv.id}/respond`, {
                            method: 'POST',
                            body: JSON.stringify({ decision: 'accepted' }),
                          });
                          notify('Joined team', `Welcome to ${inv.teamName}.`, 'success');
                          void load();
                          onRoleChanged?.();
                        } catch (err) {
                          notify('Could not join', err instanceof Error ? err.message : 'Error accepting invite.', 'error');
                        }
                      }}
                    >
                      Accept
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        await apiRequest(`/participant/events/${hackathonId}/team/invitations/${inv.id}/respond`, {
                          method: 'POST',
                          body: JSON.stringify({ decision: 'declined' }),
                        });
                        void load();
                      }}
                    >
                      Decline
                    </Button>
                  </div>
                ) : (
                  <StatusText status={inv.status} />
                )}
              </div>
            ))}
          </div>
        </Surface>
      )}

      {/* My Team */}
      {myTeam ? (
        <Surface className="p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">{myTeam.name}</h4>
                <StatusText status={myTeam.status} />
              </div>
              {myTeam.tagline && <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{myTeam.tagline}</p>}
              <MetaLine items={[myTeam.track, `${myTeam.members.length}/${data.hackathonRules.maxTeamSize} members`, myTeam.isOpenToJoin ? 'Open to join requests' : 'Invite only']} />
            </div>
            <div className="flex flex-wrap gap-2">
              {myTeam.isLeader ? (
                <>
                  <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>Edit Team</Button>
                  {otherMembers.length > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setNextLeaderId(otherMembers[0]?.id || '');
                        setTransferOpen(true);
                      }}
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      Transfer Leadership
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={async () => {
                    if (!user) return;
                    try {
                      await apiRequest(`/participant/events/${hackathonId}/team/${myTeam.id}/members/${user.id}`, { method: 'DELETE' });
                      notify('Left team', `You left ${myTeam.name}.`, 'info');
                      void load();
                      onRoleChanged?.();
                    } catch (err) {
                      notify('Unable to leave', err instanceof Error ? err.message : 'Error', 'error');
                    }
                  }}
                >
                  Leave Team
                </Button>
              )}
            </div>
          </div>

          {myTeam.announcement && (
            <div className="p-3.5 rounded-xl glass-subtle text-xs text-[#0F172A] dark:text-[#E2E8F0]">
              <span className="font-semibold text-[#2563EB] dark:text-[#93C5FD]">Team Notice: </span>
              {myTeam.announcement}
            </div>
          )}

          {data.presentation?.room && (
            <div className="p-3.5 rounded-xl glass-subtle border border-[#3B82F6]/25 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Video className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    Live Presentation: {data.presentation.room.label}
                  </span>
                  <StatusText status={data.presentation.presentationStatus} />
                </div>
                <MetaLine
                  items={[
                    ['invited', 'presenting'].includes(data.presentation.presentationStatus)
                      ? 'Ready to join live room'
                      : data.presentation.queuePosition
                      ? `Queue #${data.presentation.queuePosition} (${data.presentation.teamsAhead} ahead · ~${data.presentation.estimatedWaitMinutes}m wait)`
                      : 'Scheduled',
                    data.presentation.scheduledSlot ? formatDateTime(data.presentation.scheduledSlot) : 'Slot TBD',
                  ]}
                />
              </div>
              {onOpenPresentations && (
                <Button variant={data.presentation.canJoinLiveMeeting ? 'primary' : 'secondary'} size="sm" onClick={onOpenPresentations}>
                  {data.presentation.canJoinLiveMeeting ? 'Join Presentation' : 'Open Waiting Room'}
                </Button>
              )}
            </div>
          )}

          {/* Member Roster */}
          <div className="space-y-2.5">
            <h5 className="text-xs font-semibold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8]">Members</h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myTeam.members.map((m) => {
                const isMemberLeader = m.id === myTeam.leaderId;
                return (
                  <div key={m.id} className="p-3.5 rounded-xl glass-subtle flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl glass-btn-primary text-white text-xs font-semibold flex items-center justify-center shrink-0">
                        {m.avatarInitials}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{m.name}</p>
                          {isMemberLeader && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                              <Crown className="w-3 h-3" /> Leader
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">{m.headline}</p>
                        <MetaLine items={m.skills.slice(0, 3)} />
                      </div>
                    </div>
                    {myTeam.isLeader && !isMemberLeader && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiRequest(`/participant/events/${hackathonId}/team/${myTeam.id}/members/${m.id}`, { method: 'DELETE' });
                            notify('Member removed', `${m.name} was removed from ${myTeam.name}.`, 'info');
                            void load();
                          } catch (err) {
                            notify('Error', err instanceof Error ? err.message : 'Unable to remove member.', 'error');
                          }
                        }}
                        aria-label={`Remove ${m.name}`}
                        className="p-1.5 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#F97373]/10 cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Leader-only Invite Form */}
          {myTeam.isLeader && myTeam.members.length < data.hackathonRules.maxTeamSize && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiRequest(`/participant/events/${hackathonId}/team/${myTeam.id}/invite`, {
                    method: 'POST',
                    body: JSON.stringify({ inviteeEmail: inviteEmail, message: inviteMsg }),
                  });
                  setInviteEmail('');
                  setInviteMsg('');
                  notify('Invitation sent', 'Teammate notified inside ANEXA.', 'success');
                  void load();
                } catch (err) {
                  notify('Invite failed', err instanceof Error ? err.message : 'Could not send invite.', 'error');
                }
              }}
              className="pt-4 border-t glass-divider grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-5">
                <Input label="Invite Teammate by Email (Team Leader)" type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="teammate@college.edu" />
              </div>
              <div className="sm:col-span-5">
                <Input label="Short Note" value={inviteMsg} onChange={(e) => setInviteMsg(e.target.value)} placeholder="Looking for ML or backend help" />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" variant="primary" size="sm" className="w-full min-h-[38px]">
                  <UserPlus className="w-3.5 h-3.5" /> Invite
                </Button>
              </div>
            </form>
          )}

          {/* Leader-only Incoming Join Requests */}
          {myTeam.isLeader && data.incomingJoinRequests.length > 0 && (
            <div className="pt-4 border-t glass-divider space-y-2.5">
              <h5 className="text-xs font-semibold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8]">
                Incoming Join Requests ({data.incomingJoinRequests.filter((r) => r.status === 'pending').length} pending)
              </h5>
              <div className="space-y-2">
                {data.incomingJoinRequests.map((jr) => (
                  <div key={jr.id} className="p-3.5 rounded-xl glass-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{jr.userName} <span className="font-normal text-[#64748B]">({jr.userEmail})</span></p>
                      <p className="text-[#475569] dark:text-[#94A3B8]">{jr.message}</p>
                      <MetaLine items={jr.skills.slice(0, 4)} />
                    </div>
                    {jr.status === 'pending' ? (
                      <div className="flex gap-2 shrink-0">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={async () => {
                            try {
                              await apiRequest(`/participant/events/${hackathonId}/team/${myTeam.id}/join-requests/${jr.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ decision: 'approved' }),
                              });
                              notify('Approved', `${jr.userName} joined ${myTeam.name}.`, 'success');
                              void load();
                            } catch (err) {
                              notify('Cannot approve', err instanceof Error ? err.message : 'Error', 'error');
                            }
                          }}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={async () => {
                            await apiRequest(`/participant/events/${hackathonId}/team/${myTeam.id}/join-requests/${jr.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ decision: 'rejected' }),
                            });
                            void load();
                          }}
                        >
                          Decline
                        </Button>
                      </div>
                    ) : (
                      <StatusText status={jr.status} />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Surface>
      ) : (
        <EmptyState
          title="You're not in a team for this hackathon yet"
          description={data.hackathonRules.allowTeamCreation
            ? 'Create a team to automatically become Team Leader for this hackathon, or request to join an open team below.'
            : 'Ask a Team Leader to invite you or submit a join request to an open team below.'}
          action={data.hackathonRules.allowTeamCreation ? (
            <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}><Plus className="w-3.5 h-3.5" />Create Team</Button>
          ) : undefined}
        />
      )}

      {/* My Outgoing Join Requests */}
      {data.myJoinRequests.length > 0 && (
        <Surface className="p-5 space-y-2.5">
          <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">My Join Requests</h4>
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {data.myJoinRequests.map((jr) => (
              <div key={jr.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{jr.teamName}</p>
                  <p className="text-[#475569] dark:text-[#94A3B8]">{jr.message}</p>
                </div>
                <StatusText status={jr.status} />
              </div>
            ))}
          </div>
        </Surface>
      )}

      {/* Browse Open Teams */}
      {data.openTeams.length > 0 && (
        <Surface className="p-5 space-y-3">
          <div>
            <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Teams in This Hackathon</h4>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">Public roster only — private team chats and submissions are strictly isolated.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.openTeams.map((t) => (
              <div key={t.id} className="p-4 rounded-xl glass-subtle space-y-2 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{t.name}</p>
                    <MetaLine items={[t.track, `Leader: ${t.leaderName}`, `${t.memberCount}/${t.maxTeamSize}`]} />
                  </div>
                  <StatusText status={t.status} />
                </div>
                {t.tagline && <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{t.tagline}</p>}
                {!myTeam && t.isOpenToJoin && data.hackathonRules.allowTeamJoins && (
                  <div className="mt-auto pt-2">
                    {t.hasPendingRequest ? (
                      <span className="text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24]">Join request pending</span>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => { setJoinTarget({ id: t.id, name: t.name }); setJoinMessage(''); }}>
                        Request to Join
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Surface>
      )}

      {/* Create Team Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Team" description="You will automatically be assigned as Team Leader for this hackathon only.">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiRequest(`/participant/events/${hackathonId}/team`, {
                method: 'POST',
                body: JSON.stringify(newTeam),
              });
              setCreateOpen(false);
              setNewTeam({ name: '', tagline: '', track: data.hackathonRules.tracks[0] || '', problemStatementId: '', isOpenToJoin: true });
              notify('Team created', 'You are now the Team Leader for this hackathon.', 'success');
              void load();
              onRoleChanged?.();
            } catch (err) {
              notify('Create team failed', err instanceof Error ? err.message : 'Unable to create team.', 'error');
            }
          }}
          className="space-y-4"
        >
          <Input label="Team Name" required value={newTeam.name} onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })} placeholder="e.g., GridPulse Builders" />
          <Input label="Tagline" value={newTeam.tagline} onChange={(e) => setNewTeam({ ...newTeam, tagline: e.target.value })} placeholder="Short mission summary" />
          <Select label="Track" value={newTeam.track} onChange={(e) => setNewTeam({ ...newTeam, track: e.target.value })}>
            {data.hackathonRules.tracks.map((tr) => <option key={tr} value={tr}>{tr}</option>)}
          </Select>
          {data.hackathonRules.problemStatements.length > 0 && (
            <Select label="Problem Statement (optional)" value={newTeam.problemStatementId} onChange={(e) => setNewTeam({ ...newTeam, problemStatementId: e.target.value })}>
              <option value="">Decide later</option>
              {data.hackathonRules.problemStatements.map((ps) => <option key={ps.id} value={ps.id}>{ps.title}</option>)}
            </Select>
          )}
          <label className="flex items-center gap-2 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={newTeam.isOpenToJoin} onChange={(e) => setNewTeam({ ...newTeam, isOpenToJoin: e.target.checked })} />
            Allow participants to submit join requests to my team
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create Team</Button>
          </div>
        </form>
      </Modal>

      {/* Edit Team Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Team Details">
        {myTeam && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest(`/participant/events/${hackathonId}/team/${myTeam.id}`, {
                method: 'PATCH',
                body: JSON.stringify(editForm),
              });
              setEditOpen(false);
              notify('Team updated', 'Changes saved to your team workspace.', 'success');
              void load();
            }}
            className="space-y-4"
          >
            <Input label="Team Name" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
            <Input label="Tagline" value={editForm.tagline} onChange={(e) => setEditForm({ ...editForm, tagline: e.target.value })} />
            <Select label="Track" value={editForm.track} onChange={(e) => setEditForm({ ...editForm, track: e.target.value })}>
              {data.hackathonRules.tracks.map((tr) => <option key={tr} value={tr}>{tr}</option>)}
            </Select>
            <Textarea label="Team Room Notice" rows={2} value={editForm.announcement} onChange={(e) => setEditForm({ ...editForm, announcement: e.target.value })} />
            <label className="flex items-center gap-2 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
              <input type="checkbox" checked={editForm.isOpenToJoin} onChange={(e) => setEditForm({ ...editForm, isOpenToJoin: e.target.checked })} />
              Open to join requests
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Changes</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Transfer Leadership Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Team Leadership"
        description="Permissions update immediately for this hackathon only. Your roles in other hackathons stay unchanged."
      >
        {myTeam && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await apiRequest<{ newLeaderName: string }>(`/participant/events/${hackathonId}/team/${myTeam.id}/transfer-leadership`, {
                  method: 'POST',
                  body: JSON.stringify({ newLeaderId: nextLeaderId }),
                });
                setTransferOpen(false);
                notify('Leadership transferred', `${res.newLeaderName} is now the Team Leader.`, 'success');
                void load();
                onRoleChanged?.();
              } catch (err) {
                notify('Transfer failed', err instanceof Error ? err.message : 'Unable to transfer leadership.', 'error');
              }
            }}
            className="space-y-4"
          >
            <Select label="Select New Team Leader" value={nextLeaderId} onChange={(e) => setNextLeaderId(e.target.value)}>
              {otherMembers.map((m) => (
                <option key={m.id} value={m.id}>{m.name} — {m.headline}</option>
              ))}
            </Select>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setTransferOpen(false)}>Cancel</Button>
              <Button type="submit" variant="danger">Confirm Transfer</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Join Request Modal */}
      <Modal open={Boolean(joinTarget)} onClose={() => setJoinTarget(null)} title={`Request to Join — ${joinTarget?.name || ''}`}>
        {joinTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiRequest(`/participant/events/${hackathonId}/team/${joinTarget.id}/join-requests`, {
                  method: 'POST',
                  body: JSON.stringify({ message: joinMessage }),
                });
                setJoinTarget(null);
                notify('Request sent', `Notified the Team Leader of ${joinTarget.name}.`, 'success');
                void load();
              } catch (err) {
                notify('Request failed', err instanceof Error ? err.message : 'Unable to send request.', 'error');
              }
            }}
            className="space-y-4"
          >
            <Textarea label="Introduce yourself & how you can help" required rows={3} value={joinMessage} onChange={(e) => setJoinMessage(e.target.value)} placeholder="Share your stack, experience, and availability..." />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setJoinTarget(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Send Request</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

// ==========================================
// E. PROJECT WORKSPACE & MILESTONES
// ==========================================
interface ProjectWorkspaceData {
  team: { id: string; name: string; track: string; isLeader: boolean } | null;
  project: {
    id: string;
    title: string;
    description: string;
    domain: string;
    techStack: string[];
    githubUrl: string;
    demoUrl: string;
    docsUrl: string;
    presentationUrl: string;
    imageUrls: string[];
    progressPct: number;
    history: { id: string; actor: string; summary: string; createdAt: string }[];
    updatedBy: string;
    updatedAt: string;
  } | null;
  milestones: { id: string; title: string; description: string; assigneeName: string; dueDate?: string; status: 'todo' | 'in_progress' | 'done' }[];
}

export function WorkspaceProjectModule({ hackathonId, onGoTeam }: { hackathonId: string; onGoTeam: () => void }) {
  const { notify } = useToast();
  const [data, setData] = useState<ProjectWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    title: '', description: '', domain: '', techStack: '', githubUrl: '', demoUrl: '', docsUrl: '', presentationUrl: '', imageUrls: '', progressPct: 0, updateSummary: '',
  });
  const [msForm, setMsForm] = useState({ title: '', description: '', assigneeName: '', dueDate: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<ProjectWorkspaceData>(`/participant/events/${hackathonId}/project`);
      setData(res);
      if (res.project) {
        setForm({
          title: res.project.title,
          description: res.project.description,
          domain: res.project.domain,
          techStack: res.project.techStack.join(', '),
          githubUrl: res.project.githubUrl,
          demoUrl: res.project.demoUrl,
          docsUrl: res.project.docsUrl,
          presentationUrl: res.project.presentationUrl,
          imageUrls: res.project.imageUrls.join(', '),
          progressPct: res.project.progressPct,
          updateSummary: '',
        });
      }
    } catch (err) {
      notify('Project workspace error', err instanceof Error ? err.message : 'Unable to load project.', 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonRows count={4} />;
  if (!data?.team || !data.project) {
    return (
      <EmptyState
        title="Join or create a team to start your project workspace"
        description="Project details, links, attachments, and milestones are shared securely inside your team."
        action={<Button variant="primary" size="sm" onClick={onGoTeam}>Go to Team Workspace</Button>}
      />
    );
  }

  const saveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/participant/events/${hackathonId}/project`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          domain: form.domain,
          techStack: form.techStack.split(',').map((t) => t.trim()).filter(Boolean),
          githubUrl: form.githubUrl,
          demoUrl: form.demoUrl,
          docsUrl: form.docsUrl,
          presentationUrl: form.presentationUrl,
          imageUrls: form.imageUrls.split(',').map((u) => u.trim()).filter(Boolean),
          progressPct: Number(form.progressPct),
          updateSummary: form.updateSummary || 'Updated project workspace details.',
        }),
      });
      notify('Project saved', 'Shared with all members of your team.', 'success');
      void load();
    } catch (err) {
      notify('Save failed', err instanceof Error ? err.message : 'Unable to save project.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Project Workspace — {data.team.name}</h3>
          <MetaLine items={[data.team.track, `Last updated by ${data.project.updatedBy}`, formatDateTime(data.project.updatedAt)]} />
        </div>
        <div className="w-48 space-y-1">
          <div className="flex justify-between text-[11px] text-[#475569] dark:text-[#94A3B8]">
            <span>Completion</span>
            <span className="font-semibold tabular-nums">{form.progressPct}%</span>
          </div>
          <ProgressBar value={form.progressPct} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-7 p-5">
          <form onSubmit={saveProject} className="space-y-3.5">
            <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Project Details & Links</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Project Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <Input label="Domain / Track" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} />
            </div>
            <Textarea label="Description" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <Input label="Technology Stack (comma separated)" value={form.techStack} onChange={(e) => setForm({ ...form, techStack: e.target.value })} placeholder="React, TypeScript, Python, PostgreSQL" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="GitHub Repository URL" type="url" value={form.githubUrl} onChange={(e) => setForm({ ...form, githubUrl: e.target.value })} placeholder="https://github.com/..." />
              <Input label="Live Demo URL" type="url" value={form.demoUrl} onChange={(e) => setForm({ ...form, demoUrl: e.target.value })} placeholder="https://..." />
              <Input label="Documentation URL" type="url" value={form.docsUrl} onChange={(e) => setForm({ ...form, docsUrl: e.target.value })} placeholder="https://..." />
              <Input label="Presentation / Slides URL" type="url" value={form.presentationUrl} onChange={(e) => setForm({ ...form, presentationUrl: e.target.value })} placeholder="https://..." />
            </div>
            <Input label="Project Image URLs (comma separated)" value={form.imageUrls} onChange={(e) => setForm({ ...form, imageUrls: e.target.value })} placeholder="https://..." />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">Overall Progress ({form.progressPct}%)</label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={form.progressPct}
                  onChange={(e) => setForm({ ...form, progressPct: Number(e.target.value) })}
                  className="w-full accent-[#2563EB]"
                />
              </div>
              <Input label="Update Note" value={form.updateSummary} onChange={(e) => setForm({ ...form, updateSummary: e.target.value })} placeholder="What changed?" />
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save Project Workspace'}
            </Button>
          </form>
        </Surface>

        <div className="lg:col-span-5 space-y-5">
          {/* Milestones */}
          <Surface className="p-5 space-y-3">
            <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Development Milestones</h4>
            <div className="space-y-2">
              {data.milestones.length === 0 ? (
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">No milestones yet. Add one below.</p>
              ) : (
                data.milestones.map((m) => (
                  <div key={m.id} className="p-3 rounded-xl glass-subtle text-xs space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className={`font-semibold ${m.status === 'done' ? 'line-through opacity-60' : 'text-[#0F172A] dark:text-[#F8FAFC]'}`}>{m.title}</p>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/participant/events/${hackathonId}/project/milestones/${m.id}`, { method: 'DELETE' });
                          void load();
                        }}
                        aria-label="Delete milestone"
                        className="text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <MetaLine items={[m.assigneeName, m.dueDate ? formatShortDate(m.dueDate) : 'No due date']} />
                    <Select
                      value={m.status}
                      onChange={async (e) => {
                        await apiRequest(`/participant/events/${hackathonId}/project/milestones/${m.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        void load();
                      }}
                      className="!py-1 !text-[11px]"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="done">Done</option>
                    </Select>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest(`/participant/events/${hackathonId}/project/milestones`, {
                  method: 'POST',
                  body: JSON.stringify({
                    title: msForm.title,
                    assigneeName: msForm.assigneeName,
                    dueDate: msForm.dueDate ? new Date(msForm.dueDate).toISOString() : undefined,
                  }),
                });
                setMsForm({ title: '', description: '', assigneeName: '', dueDate: '' });
                notify('Milestone added', 'Visible to your team.', 'success');
                void load();
              }}
              className="pt-3 border-t glass-divider space-y-2"
            >
              <Input placeholder="New milestone title..." required value={msForm.title} onChange={(e) => setMsForm({ ...msForm, title: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Owner name" value={msForm.assigneeName} onChange={(e) => setMsForm({ ...msForm, assigneeName: e.target.value })} />
                <Input type="date" value={msForm.dueDate} onChange={(e) => setMsForm({ ...msForm, dueDate: e.target.value })} />
              </div>
              <Button type="submit" variant="secondary" size="sm" className="w-full"><Plus className="w-3.5 h-3.5" />Add Milestone</Button>
            </form>
          </Surface>

          {/* Update History */}
          <Surface className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#475569] dark:text-[#94A3B8]" />
              <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Project Update History</h4>
            </div>
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8 max-h-56 overflow-y-auto hs-scrollbar">
              {data.project.history.map((h) => (
                <div key={h.id} className="py-2 text-xs space-y-0.5">
                  <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{h.summary}</p>
                  <MetaLine items={[h.actor, formatDateTime(h.createdAt)]} />
                </div>
              ))}
            </div>
          </Surface>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// F. SUBMISSION MANAGEMENT (Backend-Enforced Deadlines)
// ==========================================
interface SubmissionModuleData {
  team: { id: string; name: string } | null;
  config: { requiredFields: string[]; allowResubmission: boolean; allowLateSubmissions: boolean; maxFileSizeMb: number };
  rounds: { id: string; name: string; status: string; endTime: string; submissionInstructions?: string; deliverables?: string[] }[];
  submissions: {
    id: string;
    roundId: string;
    title: string;
    summary: string;
    problemStatement: string;
    solution: string;
    techStack: string[];
    githubUrl: string;
    demoUrl: string;
    documentationUrl: string;
    presentationUrl: string;
    documentName: string;
    isLate: boolean;
    version: number;
    status: string;
    submittedAt: string;
    feedbackReleased: boolean;
    releasedFeedback: string;
    versions: { id: string; version: number; title: string; note: string; createdBy: string; createdAt: string }[];
  }[];
  readOnlyLock?: { locked: boolean; reason: string };
  presentation?: ParticipantPresentationSnapshot | null;
}

export function WorkspaceSubmissionsModule({
  hackathonId,
  onGoTeam,
  onOpenPresentations,
}: {
  hackathonId: string;
  onGoTeam: () => void;
  onOpenPresentations?: () => void;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<SubmissionModuleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [roundId, setRoundId] = useState('');
  const [receipt, setReceipt] = useState<{ submissionId: string; version: number; submittedAt: string; isLate: boolean; roundName: string } | null>(null);
  const [form, setForm] = useState({
    title: '', summary: '', problemStatement: '', solution: '', techStack: 'React, TypeScript, Node.js', githubUrl: '', demoUrl: '', documentationUrl: '', presentationUrl: '', documentName: 'project-brief.pdf', documentText: '', note: '',
  });

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<SubmissionModuleData>(`/participant/events/${hackathonId}/submissions`);
      setData(res);
      const preferred = res.rounds.find((r) => r.status === 'active') || res.rounds[0];
      if (!roundId && preferred) setRoundId(preferred.id);
    } catch (err) {
      notify('Submissions error', err instanceof Error ? err.message : 'Unable to load submissions.', 'error');
    } finally {
      setLoading(false);
    }
  }, [hackathonId, notify, roundId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonRows count={4} />;
  if (!data?.team) {
    return (
      <EmptyState
        title="Team required for submissions"
        description="Join or create a team before submitting deliverables for this hackathon."
        action={<Button variant="primary" size="sm" onClick={onGoTeam}>Go to Team Workspace</Button>}
      />
    );
  }

  const activeRound = data.rounds.find((r) => r.id === roundId) || data.rounds[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Submissions — {data.team.name}</h3>
          <MetaLine items={[
            data.config.allowResubmission ? 'Resubmission allowed' : 'Single submission only',
            data.config.allowLateSubmissions ? 'Late submissions flagged' : 'Strict deadline enforcement',
          ]} />
        </div>
        {data.presentation?.room && onOpenPresentations && (
          <Button variant="secondary" size="sm" onClick={onOpenPresentations}>
            <Video className="w-3.5 h-3.5" />
            {data.presentation.canJoinLiveMeeting ? 'Join Live Presentation' : 'View Presentation Queue'}
          </Button>
        )}
      </div>

      {data.readOnlyLock?.locked && (
        <Surface className="p-4 border border-[#F59E0B]/40 bg-[#F59E0B]/10 flex items-start gap-3 text-xs">
          <Lock className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Official Submission Locked (Read-Only During Judging)</p>
            <p className="text-[#475569] dark:text-[#94A3B8]">{data.readOnlyLock.reason}</p>
          </div>
        </Surface>
      )}

      {receipt && (
        <Surface className="p-4 border border-[#14B8A6]/40 bg-[#14B8A6]/10 flex items-start gap-3 text-xs">
          <CheckCircle2 className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Submission Confirmed — Version {receipt.version} ({receipt.roundName})</p>
            <p className="text-[#475569] dark:text-[#94A3B8]">
              Receipt ID: <span className="font-mono">{receipt.submissionId}</span> · {formatDateTime(receipt.submittedAt)}
              {receipt.isLate ? ' · Marked as late submission.' : ''}
            </p>
          </div>
        </Surface>
      )}

      <Surface className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="w-full sm:max-w-sm">
            <Select label="Competition Round" value={roundId} onChange={(e) => setRoundId(e.target.value)}>
              {data.rounds.map((r) => (
                <option key={r.id} value={r.id}>{r.name} ({r.status})</option>
              ))}
            </Select>
          </div>
          {activeRound && (
            <p className="text-xs text-[#B45309] dark:text-[#FBBF24] tabular-nums">
              Deadline: {formatDateTime(activeRound.endTime)}
            </p>
          )}
        </div>

        {activeRound?.submissionInstructions && (
          <div className="p-3 rounded-xl glass-subtle text-xs text-[#475569] dark:text-[#94A3B8]">
            <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Instructions: </strong>
            {activeRound.submissionInstructions}
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const res = await apiRequest<{ receipt: typeof receipt }>(`/participant/events/${hackathonId}/submissions`, {
                method: 'POST',
                body: JSON.stringify({
                  roundId: activeRound?.id || roundId,
                  ...form,
                  techStack: form.techStack.split(',').map((t) => t.trim()).filter(Boolean),
                }),
              });
              setReceipt(res.receipt);
              notify('Submission saved', 'Recorded with timestamp and version history.', 'success');
              void load();
            } catch (err) {
              notify('Submission rejected', err instanceof Error ? err.message : 'Check required fields and deadline.', 'error');
            }
          }}
          className="space-y-3"
        >
          <Input label="Project Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Textarea label="Executive Summary" required rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Textarea label="Problem Statement" required rows={2} value={form.problemStatement} onChange={(e) => setForm({ ...form, problemStatement: e.target.value })} />
            <Textarea label="Proposed Solution" required rows={2} value={form.solution} onChange={(e) => setForm({ ...form, solution: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Tech Stack (comma separated)" required value={form.techStack} onChange={(e) => setForm({ ...form, techStack: e.target.value })} />
            <Input label="GitHub Repository URL" type="url" value={form.githubUrl} onChange={(e) => setForm({ ...form, githubUrl: e.target.value })} />
            <Input label="Live Demo URL" type="url" value={form.demoUrl} onChange={(e) => setForm({ ...form, demoUrl: e.target.value })} />
            <Input label="Presentation / Deck URL" type="url" value={form.presentationUrl} onChange={(e) => setForm({ ...form, presentationUrl: e.target.value })} />
            <Input label="Documentation URL" type="url" value={form.documentationUrl} onChange={(e) => setForm({ ...form, documentationUrl: e.target.value })} />
            <Input label="Version Note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g., Added final demo walkthrough" />
          </div>
          <Button type="submit" variant="primary" size="sm" disabled={Boolean(data.readOnlyLock?.locked)}>
            {data.readOnlyLock?.locked ? 'Locked During Judging' : 'Submit Project Version'}
          </Button>
        </form>
      </Surface>

      {/* Previous Submissions & Released Feedback */}
      <div className="space-y-3">
        <h4 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Your Submissions History</h4>
        {data.submissions.length === 0 ? (
          <EmptyState title="No submissions yet" description="Complete the form above to record your first submission." />
        ) : (
          data.submissions.map((s) => (
            <Surface key={s.id} className="p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <MetaLine items={[`v${s.version}`, formatDateTime(s.submittedAt), s.isLate ? 'Late' : 'On time']} />
                  <h5 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">{s.title}</h5>
                </div>
                <StatusText status={s.status} />
              </div>
              <p className="text-[#475569] dark:text-[#94A3B8]">{s.summary}</p>
              <div className="flex flex-wrap gap-3">
                {safeHref(s.githubUrl) && (
                  <a href={safeHref(s.githubUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                    GitHub <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {safeHref(s.demoUrl) && (
                  <a href={safeHref(s.demoUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                    Live Demo <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {safeHref(s.presentationUrl) && (
                  <a href={safeHref(s.presentationUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                    Slides <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              {s.feedbackReleased && s.releasedFeedback && (
                <div className="p-3 rounded-xl bg-[#14B8A6]/10 border border-[#14B8A6]/30 space-y-0.5">
                  <p className="font-semibold text-[#0D9488] dark:text-[#2DD4BF]">Released Organizer / Judge Feedback</p>
                  <p className="text-[#0F172A] dark:text-[#E2E8F0]">{s.releasedFeedback}</p>
                </div>
              )}
              {s.versions.length > 0 && (
                <div className="pt-2 border-t glass-divider space-y-1">
                  <p className="text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8]">Version Log</p>
                  {s.versions.map((v) => (
                    <p key={v.id} className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                      v{v.version} · {v.createdBy} · {formatDateTime(v.createdAt)} — {v.note}
                    </p>
                  ))}
                </div>
              )}
            </Surface>
          ))
        )}
      </div>
    </div>
  );
}
