import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  MetricBlock,
  Modal,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import { downloadEventCsv } from './organizerTypes';

// ---------------------------------------------------------------------------
// 4. REGISTRATION MANAGEMENT
// ---------------------------------------------------------------------------
interface RegRow {
  id: string;
  userName: string;
  userEmail: string;
  institution: string;
  trackPreference: string;
  status: string;
  skills: string[];
  decisionNote?: string;
  registeredAt: string;
}

export function OrganizerRegistrationsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    registrations: RegRow[];
    summary: { total: number; approved: number; pending: number; waitlisted: number; rejected: number };
    tracks: string[];
    capabilities: { canEdit: boolean; canApprove: boolean; canExport: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/registrations`);
      setData(res);
      setSelected([]);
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

  const filtered = data.registrations.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (search && !`${r.userName} ${r.userEmail} ${r.institution} ${r.trackPreference} ${r.skills.join(' ')}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const bulkUpdate = async (status: 'approved' | 'rejected' | 'waitlisted') => {
    if (!selected.length) return;
    try {
      await apiRequest(`/organizer/events/${hackathonId}/registrations/bulk`, {
        method: 'POST',
        body: JSON.stringify({ ids: selected, status }),
      });
      notify('Updated', `Updated ${selected.length} registration(s) to ${status}.`, 'success');
      await load();
    } catch (err) {
      notify('Bulk update failed', (err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Registration Management
          </h1>
          <MetaLine items={[`${data.summary.total} applications`, `${data.summary.pending} pending review`]} />
        </div>
        {data.capabilities.canExport && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void downloadEventCsv(`/organizer/events/${hackathonId}/registrations/export`, `registrations-${hackathonId}.csv`).then(() => notify('Exported', 'Downloaded participant CSV.', 'success')).catch((e) => notify('Export failed', (e as Error).message, 'error'))}
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Total" value={data.summary.total} />
        <MetricBlock label="Approved" value={data.summary.approved} />
        <MetricBlock label="Pending" value={data.summary.pending} />
        <MetricBlock label="Waitlisted" value={data.summary.waitlisted} note={`${data.summary.rejected} rejected`} />
      </div>

      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, college, skill..." className="min-w-[220px]" />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-[140px]">
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="waitlisted">Waitlisted</option>
            <option value="rejected">Rejected</option>
          </Select>
        </div>
        {data.capabilities.canApprove && selected.length > 0 && (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void bulkUpdate('approved')}>Approve ({selected.length})</Button>
            <Button variant="secondary" size="sm" onClick={() => void bulkUpdate('waitlisted')}>Waitlist</Button>
            <Button variant="ghost" size="sm" onClick={() => void bulkUpdate('rejected')}>Reject</Button>
          </div>
        )}
      </div>

      <Surface className="p-5 overflow-x-auto">
        {filtered.length === 0 ? (
          <EmptyState title="No matching registrations" description="Try clearing filters or wait for participant sign-ups." />
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                {data.capabilities.canApprove && <th className="py-2 pr-2 w-8"></th>}
                <th className="py-2 px-3 font-medium">Participant</th>
                <th className="py-2 px-3 font-medium">Institution</th>
                <th className="py-2 px-3 font-medium">Track</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 pl-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b glass-divider last:border-b-0">
                  {data.capabilities.canApprove && (
                    <td className="py-3 pr-2">
                      <input
                        type="checkbox"
                        checked={selected.includes(r.id)}
                        onChange={() => setSelected((prev) => prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id])}
                      />
                    </td>
                  )}
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.userName}</p>
                    <p className="text-[11px] text-[#64748B]">{r.userEmail} · {formatShortDate(r.registeredAt)}</p>
                  </td>
                  <td className="py-3 px-3">{r.institution}</td>
                  <td className="py-3 px-3">{r.trackPreference}</td>
                  <td className="py-3 px-3"><StatusText status={r.status} /></td>
                  <td className="py-3 pl-3 text-right">
                    {data.capabilities.canApprove && (
                      <select
                        aria-label={`Status for ${r.userName}`}
                        value={r.status}
                        onChange={async (e) => {
                          await apiRequest(`/organizer/events/${hackathonId}/registrations/${r.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: e.target.value }),
                          });
                          notify('Decision saved', `${r.userName} marked ${e.target.value}.`, 'success');
                          await load();
                        }}
                        className="px-2 py-1 text-xs rounded-lg glass-input"
                      >
                        <option value="pending">Pending</option>
                        <option value="approved">Approved</option>
                        <option value="waitlisted">Waitlisted</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. TEAM MANAGEMENT
// ---------------------------------------------------------------------------
export function OrganizerTeamsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    teams: {
      id: string; name: string; track: string; status: string; leaderName: string; leaderEmail: string;
      members: { id: string; name: string; email: string }[]; incomplete: boolean; announcement: string;
    }[];
    minTeamSize: number;
    maxTeamSize: number;
    capabilities: { canEdit: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [msgTeam, setMsgTeam] = useState<{ id: string; name: string } | null>(null);
  const [msgText, setMsgText] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/teams`);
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
          Team Management
        </h1>
        <MetaLine items={[`${data.teams.length} team(s)`, `Allowed size: ${data.minTeamSize}–${data.maxTeamSize} members`, `${data.teams.filter((t) => t.incomplete).length} incomplete`]} />
      </div>

      {data.teams.length === 0 ? (
        <EmptyState title="No teams registered yet" description="Teams registered for this hackathon will appear here." />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {data.teams.map((t) => (
            <Surface key={t.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">{t.name}</h3>
                  <MetaLine items={[t.track, `Leader: ${t.leaderName}`, `${t.members.length}/${data.maxTeamSize} members`]} />
                </div>
                <StatusText status={t.status} />
              </div>
              {t.incomplete && (
                <p className="text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24]">
                  Below minimum team size ({data.minTeamSize})
                </p>
              )}
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                Members: {t.members.map((m) => m.name).join(', ')}
              </p>
              <div className="flex items-center justify-between gap-2 pt-2 border-t glass-divider">
                {data.capabilities.canEdit && (
                  <select
                    aria-label={`Team status ${t.name}`}
                    value={t.status}
                    onChange={async (e) => {
                      await apiRequest(`/organizer/events/${hackathonId}/teams/${t.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      notify('Team updated', `${t.name} is now ${e.target.value}.`, 'success');
                      await load();
                    }}
                    className="px-2 py-1 text-xs rounded-lg glass-input"
                  >
                    <option value="forming">Forming</option>
                    <option value="active">Active</option>
                    <option value="qualified">Qualified</option>
                    <option value="finalist">Finalist</option>
                    <option value="eliminated">Eliminated</option>
                  </select>
                )}
                <Button variant="secondary" size="sm" onClick={() => { setMsgTeam({ id: t.id, name: t.name }); setMsgText(''); }}>
                  Message Leader
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={Boolean(msgTeam)} onClose={() => setMsgTeam(null)} title={msgTeam ? `Message Leader — ${msgTeam.name}` : 'Message Leader'} maxWidth="max-w-md">
        <div className="space-y-3">
          <Textarea label="Message" rows={3} value={msgText} onChange={(e) => setMsgText(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setMsgTeam(null)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!msgText.trim()}
              onClick={async () => {
                if (!msgTeam) return;
                await apiRequest(`/organizer/events/${hackathonId}/teams/${msgTeam.id}/message`, {
                  method: 'POST',
                  body: JSON.stringify({ message: msgText }),
                });
                notify('Sent', 'Notification delivered to team leader.', 'success');
                setMsgTeam(null);
              }}
            >
              Send Message
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. ROUND MANAGEMENT
// ---------------------------------------------------------------------------
export function OrganizerRoundsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    rounds: { id: string; name: string; order: number; type: string; description: string; startTime: string; endTime: string; status: string }[];
    capabilities: { canCreate: boolean; canEdit: boolean; canDelete: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'prototype', description: '', startTime: new Date().toISOString().slice(0, 16), endTime: new Date(Date.now() + 86400000).toISOString().slice(0, 16) });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/rounds`);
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
            Round Management
          </h1>
          <MetaLine items={[`${data.rounds.length} round(s)`, 'Timeline & progression control']} />
        </div>
        {data.capabilities.canCreate && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Add Round
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {data.rounds.length === 0 ? (
          <EmptyState title="No rounds created yet" description="Add rounds like ideation, prototype, pitch, and final evaluation." />
        ) : (
          data.rounds.map((r) => (
            <Surface key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <MetaLine items={[`Round ${r.order}`, r.type, `${formatDateTime(r.startTime)} → ${formatDateTime(r.endTime)}`]} />
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</h3>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{r.description}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {data.capabilities.canEdit ? (
                  <select
                    aria-label={`Status for ${r.name}`}
                    value={r.status}
                    onChange={async (e) => {
                      await apiRequest(`/organizer/events/${hackathonId}/rounds/${r.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      notify('Round updated', `${r.name} is now ${e.target.value}.`, 'success');
                      await load();
                    }}
                    className="px-2.5 py-1.5 text-xs rounded-lg glass-input"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                  </select>
                ) : (
                  <StatusText status={r.status} />
                )}
                {data.capabilities.canDelete && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await apiRequest(`/organizer/events/${hackathonId}/rounds/${r.id}`, { method: 'DELETE' });
                      notify('Deleted', `Removed ${r.name}.`, 'info');
                      await load();
                    }}
                    aria-label={`Delete ${r.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                  </Button>
                )}
              </div>
            </Surface>
          ))
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Hackathon Round" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Round Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Select label="Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="ideation">Ideation / Screening</option>
            <option value="coding">Coding Round</option>
            <option value="prototype">Prototype Development</option>
            <option value="pitch">Final Presentation</option>
            <option value="final">Final Evaluation</option>
          </Select>
          <Textarea label="Instructions / Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start Time" type="datetime-local" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            <Input label="End Time" type="datetime-local" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.name.trim()}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/rounds`, {
                  method: 'POST',
                  body: JSON.stringify(form),
                });
                notify('Round created', `${form.name} added to timeline.`, 'success');
                setModalOpen(false);
                setForm({ ...form, name: '', description: '' });
                await load();
              }}
            >
              Create Round
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. SUBMISSION MANAGEMENT
// ---------------------------------------------------------------------------
export function OrganizerSubmissionsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    submissions: {
      id: string; teamName: string; roundId: string; title: string; summary: string; techStack: string[];
      githubUrl: string; demoUrl: string; version: number; status: string; submittedAt: string;
      integrityFlags: { similarityScore: number; status: 'clear' | 'needs_review' | 'reviewed'; reviewerNote?: string; matchedTeamName?: string };
    }[];
    rounds: { id: string; name: string }[];
    submissionConfig: { requiredFields: string[]; allowResubmission: boolean; allowLateSubmissions: boolean; maxFileSizeMb: number };
    capabilities: { canEdit: boolean; canExport: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewSub, setReviewSub] = useState<{ id: string; title: string; status: 'clear' | 'needs_review' | 'reviewed'; note: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/submissions`);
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
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Submission Management
          </h1>
          <MetaLine items={[`${data.submissions.length} submitted project(s)`, `Max file size: ${data.submissionConfig.maxFileSizeMb} MB`]} />
        </div>
        {data.capabilities.canExport && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void downloadEventCsv(`/organizer/events/${hackathonId}/submissions/export`, `submissions-${hackathonId}.csv`).then(() => notify('Exported', 'Downloaded submissions CSV.', 'success')).catch((e) => notify('Export failed', (e as Error).message, 'error'))}
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
        )}
      </div>

      {data.capabilities.canEdit && (
        <Surface className="p-4 flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={data.submissionConfig.allowResubmission}
              onChange={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/submissions/config`, {
                  method: 'PATCH',
                  body: JSON.stringify({ allowResubmission: !data.submissionConfig.allowResubmission }),
                });
                await load();
              }}
            />
            Allow resubmissions before deadline
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={data.submissionConfig.allowLateSubmissions}
              onChange={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/submissions/config`, {
                  method: 'PATCH',
                  body: JSON.stringify({ allowLateSubmissions: !data.submissionConfig.allowLateSubmissions }),
                });
                await load();
              }}
            />
            Accept late submissions
          </label>
        </Surface>
      )}

      {data.submissions.length === 0 ? (
        <EmptyState title="No submissions yet" description="Projects submitted for this hackathon will appear here." />
      ) : (
        <div className="space-y-4">
          {data.submissions.map((s) => (
            <Surface key={s.id} className="p-5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <MetaLine items={[s.teamName, `v${s.version}`, `Similarity: ${s.integrityFlags.similarityScore}%`, formatShortDate(s.submittedAt)]} />
                  <h3 className="text-base font-display font-bold">{s.title}</h3>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">{s.summary}</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <StatusText status={s.integrityFlags.status} />
                  <StatusText status={s.status} />
                </div>
              </div>
              {s.integrityFlags.matchedTeamName && (
                <p className="text-xs text-[#B45309] dark:text-[#FBBF24] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" /> Overlap indicator with {s.integrityFlags.matchedTeamName} — requires human review.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t glass-divider text-xs">
                {s.githubUrl && <a href={s.githubUrl} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">GitHub</a>}
                {s.demoUrl && <a href={s.demoUrl} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">Demo</a>}
                {data.capabilities.canEdit && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setReviewSub({ id: s.id, title: s.title, status: s.integrityFlags.status, note: s.integrityFlags.reviewerNote || '' })}
                  >
                    Record Integrity Review
                  </Button>
                )}
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={Boolean(reviewSub)} onClose={() => setReviewSub(null)} title={reviewSub ? `Review — ${reviewSub.title}` : 'Review'} maxWidth="max-w-md">
        {reviewSub && (
          <div className="space-y-3">
            <Select label="Integrity Status" value={reviewSub.status} onChange={(e) => setReviewSub({ ...reviewSub, status: e.target.value as 'clear' | 'needs_review' | 'reviewed' })}>
              <option value="clear">Clear</option>
              <option value="needs_review">Needs Review</option>
              <option value="reviewed">Reviewed &amp; Noted</option>
            </Select>
            <Textarea label="Reviewer Note" rows={3} value={reviewSub.note} onChange={(e) => setReviewSub({ ...reviewSub, note: e.target.value })} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setReviewSub(null)}>Cancel</Button>
              <Button
                size="sm"
                onClick={async () => {
                  await apiRequest(`/organizer/events/${hackathonId}/submissions/${reviewSub.id}/review`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: reviewSub.status, reviewerNote: reviewSub.note }),
                  });
                  notify('Review recorded', 'Saved to event audit log.', 'success');
                  setReviewSub(null);
                  await load();
                }}
              >
                Save Review
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
