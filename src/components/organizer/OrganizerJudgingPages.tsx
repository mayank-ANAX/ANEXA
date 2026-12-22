import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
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

// ---------------------------------------------------------------------------
// 8. JUDGE MANAGEMENT & SMART ALLOCATION
// ---------------------------------------------------------------------------
export function OrganizerJudgesPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    judges: { id: string; name: string; title: string; expertise: string[]; availability: string; assignedCount: number; maxAssignments: number; completedEvaluations: number; conflictTeamIds: string[] }[];
    assignments: { id: string; judgeId: string; teamId: string; assignedBy: string; overrideReason?: string }[];
    teams: { id: string; name: string; track: string }[];
    capabilities: { canManage: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [assignOpen, setAssignOpen] = useState(false);
  const [form, setForm] = useState({ judgeId: '', teamId: '', reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/judges`);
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Judge Management &amp; Smart Allocation
          </h1>
          <MetaLine items={[`${data.judges.length} judge(s)`, `${data.assignments.length} allocation(s)`, 'Conflict-of-interest enforced']} />
        </div>
        {data.capabilities.canManage && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setAssignOpen(true)}>Manual Assign</Button>
            <Button
              size="sm"
              onClick={async () => {
                const res = await apiRequest<{ created: unknown[]; skipped: unknown[] }>(`/organizer/events/${hackathonId}/judges/auto-allocate`, {
                  method: 'POST',
                  body: JSON.stringify({ judgesPerTeam: 2 }),
                });
                notify('Smart Allocation Complete', `Created ${res.created.length} pair(s), ${res.skipped.length} partial.`, 'success');
                await load();
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Auto-Allocate
            </Button>
          </div>
        )}
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        {data.judges.map((j) => (
          <Surface key={j.id} className="p-5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">{j.name}</h3>
                <p className="text-xs text-[#64748B]">{j.title}</p>
              </div>
              <StatusText status={j.availability} />
            </div>
            <MetaLine items={j.expertise} />
            <div className="pt-2 border-t glass-divider flex justify-between text-xs text-[#64748B] tabular-nums">
              <span>Load: {j.assignedCount}/{j.maxAssignments}</span>
              <span>{j.completedEvaluations} scored</span>
            </div>
          </Surface>
        ))}
      </div>

      <Surface className="p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold mb-3">Active Project Allocations</h2>
        {data.assignments.length === 0 ? (
          <EmptyState title="No assignments yet" description="Run Smart Allocation or manually pair judges with teams." />
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B]">
                <th className="py-2 pr-3 font-medium">Judge</th>
                <th className="py-2 px-3 font-medium">Team</th>
                <th className="py-2 px-3 font-medium">Source</th>
                <th className="py-2 px-3 font-medium">Note</th>
                {data.capabilities.canManage && <th className="py-2 pl-3 font-medium text-right">Remove</th>}
              </tr>
            </thead>
            <tbody>
              {data.assignments.map((a) => (
                <tr key={a.id} className="border-b glass-divider last:border-b-0">
                  <td className="py-2.5 pr-3 font-semibold">{data.judges.find((j) => j.id === a.judgeId)?.name || a.judgeId}</td>
                  <td className="py-2.5 px-3">{data.teams.find((t) => t.id === a.teamId)?.name || a.teamId}</td>
                  <td className="py-2.5 px-3 capitalize">{a.assignedBy.replace('_', ' ')}</td>
                  <td className="py-2.5 px-3 text-[#64748B]">{a.overrideReason || '—'}</td>
                  {data.capabilities.canManage && (
                    <td className="py-2.5 pl-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          await apiRequest(`/organizer/events/${hackathonId}/judges/assignments/${a.id}`, { method: 'DELETE' });
                          await load();
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Surface>

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Manual Judge Assignment" maxWidth="max-w-md">
        <div className="space-y-3">
          <Select label="Judge" value={form.judgeId} onChange={(e) => setForm({ ...form, judgeId: e.target.value })}>
            <option value="">Select judge...</option>
            {data.judges.map((j) => <option key={j.id} value={j.id}>{j.name} ({j.assignedCount}/{j.maxAssignments})</option>)}
          </Select>
          <Select label="Team" value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}>
            <option value="">Select team...</option>
            {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.track})</option>)}
          </Select>
          <Input label="Reason / Note" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.judgeId || !form.teamId}
              onClick={async () => {
                try {
                  await apiRequest(`/organizer/events/${hackathonId}/judges/assignments`, {
                    method: 'POST',
                    body: JSON.stringify(form),
                  });
                  notify('Assigned', 'Judge assigned to team.', 'success');
                  setAssignOpen(false);
                  await load();
                } catch (err) {
                  notify('Conflict or error', (err as Error).message, 'error');
                }
              }}
            >
              Assign
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. EVALUATION & RESULTS
// ---------------------------------------------------------------------------
export function OrganizerEvaluationsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    criteria: { id: string; name: string; weight: number; maxScore: number; description: string }[];
    leaderboard: { teamId: string; teamName: string; track: string; evaluationCount: number; avgScore: number; discrepancySpread: number; flaggedDiscrepancy: boolean }[];
    progress: { assigned: number; submitted: number };
    resultPublication: { status: string; publishedAt?: string };
    requireResultApproval: boolean;
    canDirectPublish: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/evaluations`);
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Evaluation &amp; Results
          </h1>
          <MetaLine items={[`Result status: ${data.resultPublication.status.replace(/_/g, ' ')}`, data.requireResultApproval ? 'Owner approval required to publish' : 'Direct publish authorized']} />
        </div>
        <Button
          size="sm"
          onClick={async () => {
            try {
              const res = await apiRequest<{ mode: string }>(`/organizer/events/${hackathonId}/evaluations/results/publish`, {
                method: 'POST',
                body: JSON.stringify({ note: 'Prepared from organizer evaluation workspace.' }),
              });
              notify(
                res.mode === 'published' ? 'Results published' : 'Submitted for approval',
                res.mode === 'published' ? 'Final leaderboard is now published.' : 'Routed to Event Approval Center for Owner sign-off.',
                'success'
              );
              await load();
            } catch (err) {
              notify('Action blocked', (err as Error).message, 'error');
            }
          }}
        >
          {data.canDirectPublish ? 'Publish Final Results' : 'Submit Results for Approval'}
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <MetricBlock label="Evaluations Completed" value={`${data.progress.submitted}/${data.progress.assigned}`} />
        <MetricBlock label="Scoring Criteria" value={data.criteria.length} />
        <MetricBlock label="Discrepancies Flagged" value={data.leaderboard.filter((l) => l.flaggedDiscrepancy).length} note="Spread >= 18 pts" />
      </div>

      <Surface className="p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold mb-3">Preliminary Leaderboard</h2>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b glass-divider text-[#64748B]">
              <th className="py-2 pr-3 font-medium">Team</th>
              <th className="py-2 px-3 font-medium">Track</th>
              <th className="py-2 px-3 font-medium">Evaluations</th>
              <th className="py-2 px-3 font-medium text-right">Avg Weighted Score</th>
              <th className="py-2 pl-3 font-medium text-right">Spread</th>
            </tr>
          </thead>
          <tbody>
            {data.leaderboard.map((row) => (
              <tr key={row.teamId} className="border-b glass-divider last:border-b-0">
                <td className="py-2.5 pr-3 font-semibold">{row.teamName}</td>
                <td className="py-2.5 px-3">{row.track}</td>
                <td className="py-2.5 px-3 tabular-nums">{row.evaluationCount}</td>
                <td className="py-2.5 px-3 text-right font-bold tabular-nums">{row.avgScore}</td>
                <td className={`py-2.5 pl-3 text-right tabular-nums ${row.flaggedDiscrepancy ? 'text-[#DC2626] font-semibold' : 'text-[#64748B]'}`}>
                  {row.discrepancySpread} {row.flaggedDiscrepancy ? '⚠' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Evaluation Rubric</h2>
        <div className="grid md:grid-cols-2 gap-3 text-xs">
          {data.criteria.map((c) => (
            <div key={c.id} className="p-3 rounded-xl glass-subtle">
              <p className="font-semibold">{c.name} — {c.weight}% (max {c.maxScore})</p>
              <p className="text-[#64748B] mt-0.5">{c.description}</p>
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10. MENTOR MANAGEMENT
// ---------------------------------------------------------------------------
export function OrganizerMentorsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    mentors: {
      id: string;
      name: string;
      title: string;
      organizationName: string;
      expertise: string[];
      bio: string;
      assignedToThisEvent?: boolean;
      assignedTeamIdsForEvent?: string[];
    }[];
    sessions: { id: string; mentorName: string; teamName: string; topic: string; preferredSlot: string; status: string }[];
    teams: { id: string; name: string }[];
    assignableUsers?: { id: string; name: string; email: string; headline?: string }[];
    capabilities: { canManage: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const [form, setForm] = useState({ mentorId: '', teamId: '', topic: '', preferredSlot: 'Tomorrow 15:00 IST' });
  const [assignForm, setAssignForm] = useState({
    userId: '',
    email: '',
    title: '',
    expertiseText: '',
    assignedTeamIds: [] as string[],
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/mentors`);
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

  const assignedCount = data.mentors.filter((m) => m.assignedToThisEvent).length;
  const toggleTeam = (tid: string) => {
    setAssignForm((prev) => ({
      ...prev,
      assignedTeamIds: prev.assignedTeamIds.includes(tid)
        ? prev.assignedTeamIds.filter((x) => x !== tid)
        : [...prev.assignedTeamIds, tid],
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Mentor Management
          </h1>
          <MetaLine items={[`${assignedCount} assigned to this event`, `${data.mentors.length} org mentor(s)`, `${data.sessions.length} session(s)`]} />
        </div>
        {data.capabilities.canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setAssignOpen(true)}>
              <UserPlus className="w-3.5 h-3.5" /> Assign Mentor
            </Button>
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Schedule Session
            </Button>
          </div>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {data.mentors.map((m) => {
          const teamNames = (m.assignedTeamIdsForEvent || [])
            .map((tid) => data.teams.find((t) => t.id === tid)?.name)
            .filter(Boolean) as string[];
          return (
            <Surface key={m.id} className="p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.name}</h3>
                    {m.assignedToThisEvent ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#2DD4BF] border border-[#14B8A6]/30">
                        Assigned to this event
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-medium glass-subtle text-[#64748B]">
                        Not assigned
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#64748B]">{m.title} · {m.organizationName}</p>
                </div>
                {data.capabilities.canManage && m.assignedToThisEvent && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      try {
                        await apiRequest(`/organizer/events/${hackathonId}/mentors/${m.id}`, {
                          method: 'DELETE',
                        });
                        notify('Mentor removed', `${m.name} no longer has mentor access for this event.`, 'info');
                        await load();
                      } catch (err) {
                        notify('Could not remove mentor', (err as Error).message, 'error');
                      }
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </Button>
                )}
              </div>
              {m.expertise.length > 0 && <MetaLine items={m.expertise} />}
              {teamNames.length > 0 && (
                <p className="text-[11px] font-medium text-[#0D9488] dark:text-[#2DD4BF]">
                  Teams: {teamNames.join(', ')}
                </p>
              )}
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{m.bio}</p>
            </Surface>
          );
        })}
      </div>

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Mentoring Sessions</h2>
        {data.sessions.length === 0 ? (
          <EmptyState title="No sessions scheduled" description="Coordinate mentoring slots between approved mentors and teams." />
        ) : (
          <div className="divide-y glass-divider text-xs">
            {data.sessions.map((s) => (
              <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{s.topic} — {s.teamName}</p>
                  <MetaLine items={[`Mentor: ${s.mentorName}`, s.preferredSlot]} />
                </div>
                {data.capabilities.canManage ? (
                  <select
                    aria-label={`Session status ${s.topic}`}
                    value={s.status}
                    onChange={async (e) => {
                      await apiRequest(`/organizer/events/${hackathonId}/mentors/sessions/${s.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: e.target.value }),
                      });
                      await load();
                    }}
                    className="px-2 py-1 text-xs rounded-lg glass-input"
                  >
                    <option value="pending">Pending</option>
                    <option value="accepted">Accepted</option>
                    <option value="completed">Completed</option>
                    <option value="declined">Declined</option>
                  </select>
                ) : (
                  <StatusText status={s.status} />
                )}
              </div>
            ))}
          </div>
        )}
      </Surface>

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign Mentor to This Hackathon" maxWidth="max-w-lg">
        <div className="space-y-3.5">
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Authorizing a user grants them the Mentorship Hub capability inside their unified Participant Portal for this hackathon only.
          </p>
          <Select
            label="Select Organization Member"
            value={assignForm.userId}
            onChange={(e) => setAssignForm({ ...assignForm, userId: e.target.value, email: '' })}
          >
            <option value="">Choose a member...</option>
            {(data.assignableUsers || []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </Select>
          <Input
            label="Or Assign by Existing Account Email"
            type="email"
            placeholder="mentor@organization.edu"
            value={assignForm.email}
            onChange={(e) => setAssignForm({ ...assignForm, email: e.target.value, userId: '' })}
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Mentor Title (Optional)"
              placeholder="e.g. Cloud Architecture Mentor"
              value={assignForm.title}
              onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })}
            />
            <Input
              label="Expertise Tags (comma-separated)"
              placeholder="React, AI/ML, Systems"
              value={assignForm.expertiseText}
              onChange={(e) => setAssignForm({ ...assignForm, expertiseText: e.target.value })}
            />
          </div>
          {data.teams.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                Assign Specific Teams (Optional)
              </p>
              <div className="max-h-36 overflow-y-auto rounded-xl glass-subtle p-2.5 space-y-1.5">
                {data.teams.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={assignForm.assignedTeamIds.includes(t.id)}
                      onChange={() => toggleTeam(t.id)}
                      className="rounded border-[#CBD5E1]"
                    />
                    <span>{t.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={assignBusy || (!assignForm.userId && !assignForm.email.trim())}
              onClick={async () => {
                setAssignBusy(true);
                try {
                  const expertise = assignForm.expertiseText
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .slice(0, 10);
                  await apiRequest(`/organizer/events/${hackathonId}/mentors/assign`, {
                    method: 'POST',
                    body: JSON.stringify({
                      userId: assignForm.userId || undefined,
                      email: assignForm.email.trim() || undefined,
                      title: assignForm.title.trim() || undefined,
                      expertise: expertise.length ? expertise : undefined,
                      assignedTeamIds: assignForm.assignedTeamIds,
                    }),
                  });
                  notify('Mentor assigned', 'Mentorship Hub access has been granted for this hackathon.', 'success');
                  setAssignOpen(false);
                  setAssignForm({ userId: '', email: '', title: '', expertiseText: '', assignedTeamIds: [] });
                  await load();
                } catch (err) {
                  notify('Assignment failed', (err as Error).message, 'error');
                } finally {
                  setAssignBusy(false);
                }
              }}
            >
              {assignBusy ? 'Assigning...' : 'Authorize Mentor'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Schedule Mentoring Session" maxWidth="max-w-md">
        <div className="space-y-3">
          <Select label="Mentor" value={form.mentorId} onChange={(e) => setForm({ ...form, mentorId: e.target.value })}>
            <option value="">Choose mentor...</option>
            {data.mentors.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
          <Select label="Team" value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })}>
            <option value="">Choose team...</option>
            {data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Input label="Topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
          <Input label="Preferred Slot (IST)" value={form.preferredSlot} onChange={(e) => setForm({ ...form, preferredSlot: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.mentorId || !form.teamId || !form.topic.trim()}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/mentors/sessions`, {
                  method: 'POST',
                  body: JSON.stringify(form),
                });
                notify('Scheduled', 'Mentoring session created.', 'success');
                setModalOpen(false);
                await load();
              }}
            >
              Schedule
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 11. SCHEDULE & TIMELINE (with conflict warnings)
// ---------------------------------------------------------------------------
export function OrganizerSchedulePage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    items: { id: string; title: string; type: string; description: string; startTime: string; endTime: string; location: string; hostName: string; meetingUrl?: string; status: string }[];
    conflicts: { aId: string; aTitle: string; bId: string; bTitle: string; reason: string }[];
    capabilities: { canCreate: boolean; canDelete: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '', type: 'workshop', description: '', startTime: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    endTime: new Date(Date.now() + 90000000).toISOString().slice(0, 16), location: 'Online', hostName: '', meetingUrl: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/schedule`);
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
            Schedule &amp; Timeline
          </h1>
          <MetaLine items={[`${data.items.length} event activity item(s)`, `${data.conflicts.length} conflict warning(s)`]} />
        </div>
        {data.capabilities.canCreate && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Add Activity
          </Button>
        )}
      </div>

      {data.conflicts.length > 0 && (
        <Surface className="p-4 text-xs text-[#B45309] dark:text-[#FBBF24] space-y-1">
          <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Scheduling Conflicts Detected</p>
          {data.conflicts.map((c, idx) => (
            <p key={idx}>{c.aTitle} &amp; {c.bTitle} — {c.reason}</p>
          ))}
        </Surface>
      )}

      <div className="space-y-3">
        {data.items.length === 0 ? (
          <EmptyState title="No schedule items yet" description="Add workshops, speaker sessions, mentor blocks, and deadlines." />
        ) : (
          data.items.map((item) => (
            <Surface key={item.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <MetaLine items={[item.type, item.location, `${formatDateTime(item.startTime)} → ${formatDateTime(item.endTime)}`]} />
                <h3 className="text-sm font-semibold">{item.title}</h3>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{item.description}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.meetingUrl && <a href={item.meetingUrl} target="_blank" rel="noreferrer" className="text-xs text-[#2563EB] hover:underline">Link</a>}
                {data.capabilities.canDelete && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await apiRequest(`/organizer/events/${hackathonId}/schedule/${item.id}`, { method: 'DELETE' });
                      await load();
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                  </Button>
                )}
              </div>
            </Surface>
          ))
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Event Schedule Activity" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select label="Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="session">Session</option>
            <option value="workshop">Workshop</option>
            <option value="mentor">Mentor Block</option>
            <option value="judge">Judge Meeting</option>
            <option value="speaker">Speaker Keynote</option>
            <option value="deadline">Deadline</option>
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start" type="datetime-local" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            <Input label="End" type="datetime-local" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
          </div>
          <Input label="Location / Room" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          <Input label="Meeting URL (optional https://)" value={form.meetingUrl} onChange={(e) => setForm({ ...form, meetingUrl: e.target.value })} />
          <Textarea label="Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.title.trim()}
              onClick={async () => {
                try {
                  await apiRequest(`/organizer/events/${hackathonId}/schedule`, {
                    method: 'POST',
                    body: JSON.stringify({ ...form, meetingUrl: form.meetingUrl || undefined }),
                  });
                  notify('Added', 'Schedule updated.', 'success');
                  setModalOpen(false);
                  await load();
                } catch (err) {
                  notify('Error', (err as Error).message, 'error');
                }
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
