import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiRequest, formatINR, formatShortDate, roleLabel } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { HackathonWizard } from '../HackathonWizard';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  MetricBlock,
  Modal,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import { OwnerConfirmModal } from './OrgOwnerCorePages';
import type { OrgOwnerSection, OwnerConfirmState } from './orgOwnerTypes';

// ---------------------------------------------------------------------------
// 6. HACKATHON MANAGEMENT
// ---------------------------------------------------------------------------
interface OrganizerAssignment {
  userId: string;
  userName: string;
  userEmail: string;
  preset?: string;
  responsibilities: string;
  permissions: string[];
  requireResultApproval?: boolean;
  assignedAt: string;
}

interface EventPermPreset {
  id: 'full_event_manager' | 'registration_team_manager' | 'judge_eval_manager' | 'comms_schedule_manager' | 'custom';
  name: string;
  description: string;
  permissions: string[];
}

interface EventPermCategory {
  id: string;
  label: string;
  levels: string[];
  description: string;
}

interface OwnerHackathon {
  id: string;
  title: string;
  tagline: string;
  description: string;
  mode: 'online' | 'hybrid' | 'in_person';
  status: string;
  prizePool: string;
  maxParticipants: number;
  startDate: string;
  endDate: string;
  publishMode?: 'direct' | 'organizer_review';
  reviewStatus?: string;
  archived?: boolean;
  paused?: boolean;
  pauseReason?: string;
  cancelReason?: string;
  allocatedBudgetInr?: number;
  organizerAssignments?: OrganizerAssignment[];
  registrationCount: number;
  teamCount: number;
  submissionCount: number;
  evaluationCount: number;
  roundsCount: number;
  openIssuesCount: number;
  complaintsCount: number;
}

interface AvailableOrganizer {
  userId: string;
  name: string;
  email: string;
  role: string;
}

export function OwnerHackathonsPage() {
  const { notify } = useToast();
  const [hackathons, setHackathons] = useState<OwnerHackathon[]>([]);
  const [availableOrganizers, setAvailableOrganizers] = useState<AvailableOrganizer[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'active' | 'archived' | 'all'>('active');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editing, setEditing] = useState<OwnerHackathon | null>(null);
  const [assigning, setAssigning] = useState<OwnerHackathon | null>(null);
  const [confirm, setConfirm] = useState<OwnerConfirmState | null>(null);

  const [editForm, setEditForm] = useState({
    title: '',
    mode: 'hybrid' as 'online' | 'hybrid' | 'in_person',
    prizePool: '',
    maxParticipants: 200,
    publishMode: 'direct' as 'direct' | 'organizer_review',
    allocatedBudgetInr: 0,
  });

  const [permPresets, setPermPresets] = useState<EventPermPreset[]>([]);
  const [permCategories, setPermCategories] = useState<EventPermCategory[]>([]);

  const [assignForm, setAssignForm] = useState({
    userId: '',
    preset: 'full_event_manager' as EventPermPreset['id'],
    responsibilities: 'Manage day-to-day rounds, virtual rooms, and submissions.',
    permissions: [] as string[],
    requireResultApproval: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, schema] = await Promise.all([
        apiRequest<{ hackathons: OwnerHackathon[]; availableOrganizers: AvailableOrganizer[] }>('/owner/hackathons'),
        apiRequest<{ categories: EventPermCategory[]; presets: EventPermPreset[] }>('/owner/hackathons/organizer-permission-schema').catch(() => ({ categories: [], presets: [] })),
      ]);
      setHackathons(res.hackathons);
      setAvailableOrganizers(res.availableOrganizers);
      setPermCategories(schema.categories);
      setPermPresets(schema.presets);
    } catch (err) {
      notify('Could not load hackathons', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = hackathons.filter((h) => {
    if (view === 'active') return !h.archived;
    if (view === 'archived') return Boolean(h.archived);
    return true;
  });

  const runAction = async (h: OwnerHackathon, action: string, reason?: string) => {
    try {
      await apiRequest(`/owner/hackathons/${h.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      });
      notify('Event updated', `${action.replace(/_/g, ' ')} applied to ${h.title}.`, 'success');
      await load();
    } catch (err) {
      notify('Action failed', (err as Error).message, 'error');
    }
  };

  const openEdit = (h: OwnerHackathon) => {
    setEditing(h);
    setEditForm({
      title: h.title,
      mode: h.mode,
      prizePool: h.prizePool,
      maxParticipants: h.maxParticipants,
      publishMode: h.publishMode || 'direct',
      allocatedBudgetInr: h.allocatedBudgetInr || 0,
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    try {
      await apiRequest(`/owner/hackathons/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editForm.title,
          mode: editForm.mode,
          prizePool: editForm.prizePool,
          maxParticipants: Number(editForm.maxParticipants),
          publishMode: editForm.publishMode,
          allocatedBudgetInr: Number(editForm.allocatedBudgetInr),
        }),
      });
      notify('Hackathon saved', `${editForm.title} configuration updated.`, 'success');
      setEditing(null);
      await load();
    } catch (err) {
      notify('Update failed', (err as Error).message, 'error');
    }
  };

  const addOrganizer = async () => {
    if (!assigning || !assignForm.userId) return;
    try {
      await apiRequest(`/owner/hackathons/${assigning.id}/organizers`, {
        method: 'POST',
        body: JSON.stringify({
          userId: assignForm.userId,
          preset: assignForm.preset,
          responsibilities: assignForm.responsibilities,
          permissions: assignForm.preset === 'custom' ? assignForm.permissions : [],
          requireResultApproval: assignForm.requireResultApproval,
        }),
      });
      notify('Organizer assigned', 'Per-event permissions updated immediately.', 'success');
      const res = await apiRequest<{ hackathons: OwnerHackathon[]; availableOrganizers: AvailableOrganizer[] }>('/owner/hackathons');
      setHackathons(res.hackathons);
      setAvailableOrganizers(res.availableOrganizers);
      const updated = res.hackathons.find((x) => x.id === assigning.id) || null;
      setAssigning(updated);
      setAssignForm({
        userId: '',
        preset: 'full_event_manager',
        responsibilities: 'Manage day-to-day rounds, virtual rooms, and submissions.',
        permissions: [],
        requireResultApproval: true,
      });
    } catch (err) {
      notify('Assignment failed', (err as Error).message, 'error');
    }
  };

  const removeOrganizer = async (h: OwnerHackathon, userId: string, name: string) => {
    try {
      await apiRequest(`/owner/hackathons/${h.id}/organizers/${userId}`, { method: 'DELETE' });
      notify('Organizer removed', `${name} removed from ${h.title}.`, 'info');
      const res = await apiRequest<{ hackathons: OwnerHackathon[]; availableOrganizers: AvailableOrganizer[] }>('/owner/hackathons');
      setHackathons(res.hackathons);
      setAssigning(res.hackathons.find((x) => x.id === h.id) || null);
    } catch (err) {
      notify('Removal failed', (err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Hackathon Management
          </h1>
          <MetaLine items={[`${hackathons.length} total events`, 'Direct publish or organizer review workflow']} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            value={view}
            onChange={setView}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'archived', label: 'Archived' },
              { value: 'all', label: 'All' },
            ]}
          />
          <Button size="sm" onClick={() => setWizardOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Create Hackathon
          </Button>
        </div>
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No hackathons in this view"
          description="Create a new hackathon to launch registrations, assign organizers, and allocate budgets in INR."
          action={
            <Button size="sm" onClick={() => setWizardOpen(true)}>
              Create Hackathon
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((h) => (
            <Surface key={h.id} className="p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {h.title}
                    </h2>
                    <StatusText status={h.paused ? 'pending' : h.archived ? 'offline' : h.status} />
                    {h.paused && (
                      <span className="text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">Paused</span>
                    )}
                    {h.reviewStatus === 'pending_review' && (
                      <span className="text-xs font-medium text-[#2563EB] dark:text-[#93C5FD]">Review Required</span>
                    )}
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{h.tagline}</p>
                  <MetaLine
                    items={[
                      h.mode.replace('_', ' '),
                      h.prizePool,
                      `${formatShortDate(h.startDate)} – ${formatShortDate(h.endDate)}`,
                      `Mode: ${h.publishMode === 'organizer_review' ? 'Organizer Review' : 'Direct Publish'}`,
                      h.allocatedBudgetInr ? `Budget: ${formatINR(h.allocatedBudgetInr)}` : undefined,
                    ]}
                  />
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => openEdit(h)}>
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAssigning(h);
                      setAssignForm({
                        userId: availableOrganizers[0]?.userId || '',
                        preset: 'full_event_manager',
                        responsibilities: 'Manage day-to-day rounds, virtual rooms, and submissions.',
                        permissions: [],
                        requireResultApproval: true,
                      });
                    }}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Organizers ({h.organizerAssignments?.length || 0})
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-3 border-t glass-divider text-xs">
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Registrations</span>
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                    {h.registrationCount} / {h.maxParticipants}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Teams</span>
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">{h.teamCount}</span>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Submissions</span>
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">{h.submissionCount}</span>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Evaluations</span>
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">{h.evaluationCount}</span>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Rounds</span>
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">{h.roundsCount}</span>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Open Alerts</span>
                  <span className={`font-semibold tabular-nums ${h.openIssuesCount > 0 ? 'text-[#DC2626] dark:text-[#FCA5A5]' : 'text-[#0D9488] dark:text-[#2DD4BF]'}`}>
                    {h.openIssuesCount + h.complaintsCount}
                  </span>
                </div>
              </div>

              {(h.organizerAssignments?.length || 0) > 0 && (
                <div className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">Assigned organizers: </span>
                  {h.organizerAssignments!.map((a) => a.userName).join(', ')}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-3 border-t glass-divider">
                {h.status === 'draft' && !h.archived && (
                  <>
                    <Button size="sm" onClick={() => void runAction(h, 'publish')}>
                      Publish Directly
                    </Button>
                    {h.reviewStatus !== 'pending_review' ? (
                      <Button variant="secondary" size="sm" onClick={() => void runAction(h, 'request_review')}>
                        Send to Organizer Review
                      </Button>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => void runAction(h, 'approve_review')}>
                        Approve &amp; Publish
                      </Button>
                    )}
                  </>
                )}
                {!h.paused && !h.archived && h.status !== 'completed' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setConfirm({
                        title: `Pause ${h.title}?`,
                        message: 'Paused hackathons stay visible to staff while registrations and new changes are temporarily held.',
                        confirmLabel: 'Pause Event',
                        onConfirm: () => runAction(h, 'pause', 'Paused by Organization Owner.'),
                      })
                    }
                  >
                    Pause
                  </Button>
                )}
                {h.paused && (
                  <Button variant="secondary" size="sm" onClick={() => void runAction(h, 'resume')}>
                    Resume
                  </Button>
                )}
                {h.status !== 'completed' && !h.archived && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setConfirm({
                        title: `Mark ${h.title} completed?`,
                        message: 'This transitions the event into completed status for reporting and archival.',
                        confirmLabel: 'Mark Completed',
                        onConfirm: () => runAction(h, 'complete'),
                      })
                    }
                  >
                    Complete
                  </Button>
                )}
                {!h.archived ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setConfirm({
                        title: `Archive ${h.title}?`,
                        message: 'Archived events leave the active command center but remain preserved in analytics.',
                        confirmLabel: 'Archive',
                        onConfirm: () => runAction(h, 'archive'),
                      })
                    }
                  >
                    Archive
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => void runAction(h, 'unarchive')}>
                    Restore
                  </Button>
                )}
                {!h.archived && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() =>
                      setConfirm({
                        title: `Cancel ${h.title}?`,
                        message: 'Cancelling returns the event to draft and pauses activity. Audit logs will record this decision.',
                        confirmLabel: 'Cancel Event',
                        danger: true,
                        onConfirm: () => runAction(h, 'cancel', 'Cancelled by Organization Owner.'),
                      })
                    }
                  >
                    Cancel Event
                  </Button>
                )}
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={wizardOpen} onClose={() => setWizardOpen(false)} title="Create New Hackathon" maxWidth="max-w-3xl">
        <HackathonWizard
          onCreated={() => {
            setWizardOpen(false);
            void load();
          }}
          onCancel={() => setWizardOpen(false)}
        />
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit Hackathon Configuration" maxWidth="max-w-lg">
        <div className="space-y-4">
          <Input label="Title" value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Event Mode"
              value={editForm.mode}
              onChange={(e) => setEditForm({ ...editForm, mode: e.target.value as 'online' | 'hybrid' | 'in_person' })}
            >
              <option value="hybrid">Hybrid</option>
              <option value="online">Online</option>
              <option value="in_person">In-Person</option>
            </Select>
            <Select
              label="Publish Workflow"
              value={editForm.publishMode}
              onChange={(e) => setEditForm({ ...editForm, publishMode: e.target.value as 'direct' | 'organizer_review' })}
            >
              <option value="direct">Direct Publish</option>
              <option value="organizer_review">Organizer Review</option>
            </Select>
          </div>
          <Input label="Prize Pool (INR)" value={editForm.prizePool} onChange={(e) => setEditForm({ ...editForm, prizePool: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Max Participants"
              type="number"
              min={4}
              value={editForm.maxParticipants}
              onChange={(e) => setEditForm({ ...editForm, maxParticipants: Number(e.target.value) })}
            />
            <Input
              label="Allocated Budget (₹)"
              type="number"
              min={0}
              value={editForm.allocatedBudgetInr}
              onChange={(e) => setEditForm({ ...editForm, allocatedBudgetInr: Number(e.target.value) })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
            <Button size="sm" onClick={() => void saveEdit()}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        title={assigning ? `Organizers — ${assigning.title}` : 'Assign Organizers'}
        maxWidth="max-w-lg"
      >
        {assigning && (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">Currently Assigned</p>
              {(assigning.organizerAssignments?.length || 0) === 0 ? (
                <p className="text-xs text-[#64748B]">No organizers assigned yet.</p>
              ) : (
                assigning.organizerAssignments!.map((a) => (
                  <div key={a.userId} className="flex items-start justify-between gap-3 p-3 rounded-xl glass-subtle">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.userName}</p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{a.userEmail} · Preset: {a.preset ? a.preset.replace(/_/g, ' ') : 'custom'}</p>
                      <p className="text-[11px] text-[#475569] dark:text-[#CBD5E1] mt-1">{a.responsibilities}</p>
                      <p className="text-[10px] text-[#0D9488] dark:text-[#2DD4BF] mt-0.5">
                        {a.permissions.length} permission(s) · {a.requireResultApproval !== false ? 'Results require approval' : 'Direct result publish'}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void removeOrganizer(assigning, a.userId, a.userName)}
                      aria-label={`Remove ${a.userName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[#DC2626] dark:text-[#FCA5A5]" />
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t glass-divider space-y-3">
              <p className="text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">Assign / Update Event Permissions</p>
              <Select
                label="Select Organizer / Admin"
                value={assignForm.userId}
                onChange={(e) => setAssignForm({ ...assignForm, userId: e.target.value })}
              >
                <option value="">Choose staff member...</option>
                {availableOrganizers.map((o) => (
                  <option key={o.userId} value={o.userId}>
                    {o.name} ({roleLabel(o.role)})
                  </option>
                ))}
              </Select>
              <Select
                label="Event Permission Preset"
                value={assignForm.preset}
                onChange={(e) => {
                  const next = e.target.value as EventPermPreset['id'];
                  const def = permPresets.find((p) => p.id === next);
                  setAssignForm({
                    ...assignForm,
                    preset: next,
                    permissions: def ? [...def.permissions] : [],
                  });
                }}
              >
                {permPresets.length > 0 ? (
                  permPresets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="full_event_manager">Full Event Manager</option>
                    <option value="registration_team_manager">Registration &amp; Team Manager</option>
                    <option value="judge_eval_manager">Judge &amp; Evaluation Manager</option>
                    <option value="comms_schedule_manager">Schedule, Rooms &amp; Comms Lead</option>
                    <option value="custom">Custom Permissions</option>
                  </>
                )}
              </Select>
              {assignForm.preset === 'custom' && permCategories.length > 0 && (
                <div className="max-h-44 overflow-y-auto hs-scrollbar p-3 rounded-xl glass-subtle space-y-2.5 text-[11px]">
                  {permCategories.map((cat) => (
                    <div key={cat.id} className="space-y-1">
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{cat.label}</p>
                      <div className="flex flex-wrap gap-2">
                        {cat.levels.map((lvl) => {
                          const key = `${cat.id}.${lvl}`;
                          const checked = assignForm.permissions.includes(key);
                          return (
                            <label key={key} className="inline-flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setAssignForm({
                                    ...assignForm,
                                    permissions: checked
                                      ? assignForm.permissions.filter((k) => k !== key)
                                      : [...assignForm.permissions, key],
                                  })
                                }
                              />
                              <span className="capitalize">{lvl}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignForm.requireResultApproval}
                  onChange={(e) => setAssignForm({ ...assignForm, requireResultApproval: e.target.checked })}
                />
                Require Owner approval before publishing final results
              </label>
              <Textarea
                label="Responsibilities"
                rows={2}
                value={assignForm.responsibilities}
                onChange={(e) => setAssignForm({ ...assignForm, responsibilities: e.target.value })}
              />
              <div className="flex justify-end">
                <Button size="sm" disabled={!assignForm.userId} onClick={() => void addOrganizer()}>
                  Save Event Assignment
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <OwnerConfirmModal state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. MULTI-EVENT COMMAND CENTER
// ---------------------------------------------------------------------------
interface CommandCenterData {
  events: {
    id: string;
    title: string;
    status: string;
    mode: string;
    paused: boolean;
    registrations: number;
    maxParticipants: number;
    regProgressPct: number;
    teams: number;
    submissions: number;
    evaluatedPct: number;
    rounds: { id: string; name: string; status: string; type: string }[];
    organizers: OrganizerAssignment[];
    alertsCount: number;
  }[];
  conflicts: { id: string; hostName: string; detail: string }[];
  issues: { id: string; title: string; severity: string; status: string; hackathonId: string }[];
  pendingApprovals: { id: string; title: string; category: string; requestedBy: string; amountInr?: number }[];
  comparisons: { name: string; registrations: number; teams: number; submissions: number }[];
}

export function OwnerCommandCenterPage({ onNavigate }: { onNavigate: (section: OrgOwnerSection) => void }) {
  const { notify } = useToast();
  const [data, setData] = useState<CommandCenterData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<CommandCenterData>('/owner/command-center');
      setData(res);
    } catch (err) {
      notify('Could not load command center', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Multi-Event Command Center
          </h1>
          <MetaLine
            items={[
              `${data.events.length} active events monitored`,
              `${data.conflicts.length} schedule conflict(s)`,
              `${data.issues.length} open alert(s)`,
              `${data.pendingApprovals.length} pending approval(s)`,
            ]}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Live View
          </Button>
          <Button size="sm" onClick={() => onNavigate('approvals')}>
            Approvals ({data.pendingApprovals.length})
          </Button>
        </div>
      </div>

      {data.conflicts.length > 0 && (
        <Surface className="p-4 border border-[#F59E0B]/40">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24] mt-0.5 shrink-0" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Schedule Conflicts Detected</p>
              {data.conflicts.map((c) => (
                <p key={c.id} className="text-xs text-[#475569] dark:text-[#94A3B8]">
                  <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">{c.hostName}:</span> {c.detail}
                </p>
              ))}
            </div>
          </div>
        </Surface>
      )}

      {data.events.length === 0 ? (
        <EmptyState
          title="No active hackathons"
          description="Publish or unarchive a hackathon to monitor live registrations, judging progress, and alerts here."
        />
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {data.events.map((ev) => (
            <Surface key={ev.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{ev.title}</h2>
                  <MetaLine items={[ev.mode.replace('_', ' '), `${ev.teams} teams`, `${ev.submissions} submissions`]} />
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={ev.paused ? 'pending' : ev.status} />
                  {ev.alertsCount > 0 && (
                    <span className="text-xs font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
                      {ev.alertsCount} alert{ev.alertsCount > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#475569] dark:text-[#94A3B8]">Registration Capacity</span>
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                      {ev.registrations} / {ev.maxParticipants} ({ev.regProgressPct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#0F172A]/10 dark:bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full bg-[#3B82F6]" style={{ width: `${ev.regProgressPct}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#475569] dark:text-[#94A3B8]">Judging Evaluation Progress</span>
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">{ev.evaluatedPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#0F172A]/10 dark:bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full bg-[#14B8A6]" style={{ width: `${ev.evaluatedPct}%` }} />
                  </div>
                </div>
              </div>

              {ev.rounds.length > 0 && (
                <div className="pt-2 border-t glass-divider space-y-1.5">
                  <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">Rounds</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {ev.rounds.map((r) => (
                      <div key={r.id} className="text-xs flex items-center gap-1.5">
                        <span className="text-[#0F172A] dark:text-[#E2E8F0]">{r.name}</span>
                        <StatusText status={r.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t glass-divider text-xs text-[#475569] dark:text-[#94A3B8]">
                <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">Organizers: </span>
                {ev.organizers.length ? ev.organizers.map((o) => o.userName).join(', ') : 'Unassigned'}
              </div>
            </Surface>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <Surface className="lg:col-span-2 p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Cross-Event Comparison</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mb-3">Registrations, teams, and submissions side-by-side.</p>
          <div className="h-60">
            {data.comparisons.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">No events to compare yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.comparisons} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="registrations" name="Registrations" fill="#3B82F6" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="teams" name="Teams" fill="#6366F1" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="submissions" name="Submissions" fill="#14B8A6" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Open Issues &amp; Escalations</h2>
          {data.issues.length === 0 && data.pendingApprovals.length === 0 ? (
            <p className="text-xs text-[#0D9488] dark:text-[#2DD4BF]">All live events are operating without active blockers.</p>
          ) : (
            <div className="space-y-2.5">
              {data.issues.map((issue) => (
                <div key={issue.id} className="p-3 rounded-xl glass-subtle space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{issue.title}</span>
                    <StatusText status={issue.severity} />
                  </div>
                  <StatusText status={issue.status} />
                </div>
              ))}
              {data.pendingApprovals.slice(0, 4).map((ap) => (
                <button
                  key={ap.id}
                  type="button"
                  onClick={() => onNavigate('approvals')}
                  className="w-full text-left p-3 rounded-xl glass-subtle hover:bg-white/65 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{ap.title}</p>
                  <MetaLine items={[ap.requestedBy, ap.amountInr ? formatINR(ap.amountInr) : undefined]} />
                </button>
              ))}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. SPONSOR MANAGEMENT
// ---------------------------------------------------------------------------
interface SponsorPackage {
  id: string;
  tier: 'title' | 'platinum' | 'gold' | 'silver' | 'bronze' | 'custom';
  name: string;
  priceInr: number;
  targetContributionInr: number;
  totalSlots: number;
  filledSlots: number;
  benefits: string[];
  brandingVisibility: string;
  logoPlacement: string;
  promotionalOps: string;
  eventPrivileges: string;
  exclusivity: string;
  active: boolean;
}

interface SponsorDeliverable {
  id: string;
  title: string;
  done: boolean;
}

interface SponsorRecord {
  id: string;
  companyName: string;
  contactName: string;
  contactEmail: string;
  packageId?: string;
  packageName: string;
  hackathonId?: string;
  status: 'prospect' | 'contacted' | 'negotiating' | 'pending_approval' | 'confirmed' | 'declined';
  proposedAmountInr: number;
  discountRequestedPct?: number;
  specialTerms?: string;
  followUpDate?: string;
  deliverables: SponsorDeliverable[];
  ownerApproved: boolean;
  notes: string;
  updatedAt: string;
}

interface SponsorshipData {
  packages: SponsorPackage[];
  records: SponsorRecord[];
  hackathons: { id: string; title: string }[];
  summary: {
    confirmedRevenueInr: number;
    targetRevenueInr: number;
    activePackages: number;
    pendingApprovals: number;
    confirmedSponsors: number;
  };
  isOwner: boolean;
}

export function OwnerSponsorsPage({ onNavigate }: { onNavigate: (section: OrgOwnerSection) => void }) {
  const { notify } = useToast();
  const [data, setData] = useState<SponsorshipData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'pipeline' | 'packages' | 'deliverables'>('pipeline');
  const [pkgModal, setPkgModal] = useState(false);
  const [editingPkg, setEditingPkg] = useState<SponsorPackage | null>(null);
  const [recModal, setRecModal] = useState(false);
  const [confirm, setConfirm] = useState<OwnerConfirmState | null>(null);

  const [pkgForm, setPkgForm] = useState({
    tier: 'gold' as SponsorPackage['tier'],
    name: '',
    priceInr: 250000,
    targetContributionInr: 250000,
    totalSlots: 3,
    benefitsText: 'Keynote mention, Stall space, Opt-in resume book',
    brandingVisibility: '',
    logoPlacement: '',
    promotionalOps: '',
    eventPrivileges: '',
    exclusivity: 'Non-exclusive',
  });

  const [recForm, setRecForm] = useState({
    companyName: '',
    contactName: '',
    contactEmail: '',
    packageId: '',
    hackathonId: '',
    proposedAmountInr: 250000,
    discountRequestedPct: 0,
    specialTerms: '',
    followUpDate: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SponsorshipData>('/owner/sponsorship');
      setData(res);
    } catch (err) {
      notify('Could not load sponsorship data', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openNewPkg = () => {
    setEditingPkg(null);
    setPkgForm({
      tier: 'gold',
      name: '',
      priceInr: 250000,
      targetContributionInr: 250000,
      totalSlots: 3,
      benefitsText: 'Keynote mention, Stall space, Opt-in resume book',
      brandingVisibility: 'Stage backdrop and portal header',
      logoPlacement: 'Website footer and event passes',
      promotionalOps: '2 social spotlight posts',
      eventPrivileges: '2 jury observer seats',
      exclusivity: 'Non-exclusive',
    });
    setPkgModal(true);
  };

  const openEditPkg = (p: SponsorPackage) => {
    setEditingPkg(p);
    setPkgForm({
      tier: p.tier,
      name: p.name,
      priceInr: p.priceInr,
      targetContributionInr: p.targetContributionInr,
      totalSlots: p.totalSlots,
      benefitsText: p.benefits.join(', '),
      brandingVisibility: p.brandingVisibility,
      logoPlacement: p.logoPlacement,
      promotionalOps: p.promotionalOps,
      eventPrivileges: p.eventPrivileges,
      exclusivity: p.exclusivity,
    });
    setPkgModal(true);
  };

  const savePkg = async () => {
    try {
      const payload = {
        tier: pkgForm.tier,
        name: pkgForm.name,
        priceInr: Number(pkgForm.priceInr),
        targetContributionInr: Number(pkgForm.targetContributionInr),
        totalSlots: Number(pkgForm.totalSlots),
        benefits: pkgForm.benefitsText.split(',').map((s) => s.trim()).filter(Boolean),
        brandingVisibility: pkgForm.brandingVisibility,
        logoPlacement: pkgForm.logoPlacement,
        promotionalOps: pkgForm.promotionalOps,
        eventPrivileges: pkgForm.eventPrivileges,
        exclusivity: pkgForm.exclusivity,
      };
      if (editingPkg) {
        await apiRequest(`/owner/sponsorship/packages/${editingPkg.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('Package updated', `${payload.name} saved.`, 'success');
      } else {
        await apiRequest('/owner/sponsorship/packages', { method: 'POST', body: JSON.stringify(payload) });
        notify('Package created', `${payload.name} added to catalog.`, 'success');
      }
      setPkgModal(false);
      await load();
    } catch (err) {
      notify('Could not save package', (err as Error).message, 'error');
    }
  };

  const togglePkgActive = async (p: SponsorPackage) => {
    try {
      await apiRequest(`/owner/sponsorship/packages/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !p.active }),
      });
      notify('Package status updated', `${p.name} is now ${!p.active ? 'active' : 'paused'}.`, 'info');
      await load();
    } catch (err) {
      notify('Update failed', (err as Error).message, 'error');
    }
  };

  const deletePkg = async (p: SponsorPackage) => {
    try {
      await apiRequest(`/owner/sponsorship/packages/${p.id}`, { method: 'DELETE' });
      notify('Package removed', `${p.name} deleted.`, 'info');
      await load();
    } catch (err) {
      notify('Delete failed', (err as Error).message, 'error');
    }
  };

  const createRecord = async () => {
    try {
      await apiRequest('/owner/sponsorship/records', {
        method: 'POST',
        body: JSON.stringify({
          companyName: recForm.companyName,
          contactName: recForm.contactName,
          contactEmail: recForm.contactEmail,
          packageId: recForm.packageId || undefined,
          hackathonId: recForm.hackathonId || undefined,
          proposedAmountInr: Number(recForm.proposedAmountInr),
          discountRequestedPct: Number(recForm.discountRequestedPct) || undefined,
          specialTerms: recForm.specialTerms || undefined,
          followUpDate: recForm.followUpDate || undefined,
          notes: recForm.notes,
        }),
      });
      notify('Sponsor record saved', 'Pipeline updated.', 'success');
      setRecModal(false);
      setRecForm({
        companyName: '',
        contactName: '',
        contactEmail: '',
        packageId: '',
        hackathonId: '',
        proposedAmountInr: 250000,
        discountRequestedPct: 0,
        specialTerms: '',
        followUpDate: '',
        notes: '',
      });
      await load();
    } catch (err) {
      notify('Could not add sponsor', (err as Error).message, 'error');
    }
  };

  const updateRecordStatus = async (r: SponsorRecord, status: SponsorRecord['status'], ownerApproved?: boolean) => {
    try {
      await apiRequest(`/owner/sponsorship/records/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(ownerApproved !== undefined ? { ownerApproved } : {}) }),
      });
      notify('Sponsor updated', `${r.companyName} moved to ${status.replace(/_/g, ' ')}.`, 'success');
      await load();
    } catch (err) {
      notify('Update failed', (err as Error).message, 'error');
    }
  };

  const toggleDeliverable = async (r: SponsorRecord, delId: string) => {
    const next = r.deliverables.map((d) => (d.id === delId ? { ...d, done: !d.done } : d));
    try {
      await apiRequest(`/owner/sponsorship/records/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ deliverables: next }),
      });
      await load();
    } catch (err) {
      notify('Could not update deliverable', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Sponsor Management
          </h1>
          <MetaLine items={['Owner defines packages & pricing in INR', 'Special discounts route to Approval Center']} />
        </div>
        <div className="flex flex-wrap gap-2">
          {data.isOwner && (
            <Button variant="secondary" size="sm" onClick={openNewPkg}>
              <Plus className="w-3.5 h-3.5" />
              New Package
            </Button>
          )}
          <Button size="sm" onClick={() => setRecModal(true)}>
            <Plus className="w-3.5 h-3.5" />
            Add Sponsor
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Confirmed Revenue" value={formatINR(data.summary.confirmedRevenueInr)} note={`${data.summary.confirmedSponsors} confirmed`} />
        <MetricBlock label="Target Revenue" value={formatINR(data.summary.targetRevenueInr)} note="Across active packages" />
        <MetricBlock label="Active Packages" value={data.summary.activePackages} note={`${data.packages.length} total defined`} />
        <MetricBlock label="Pending Approvals" value={data.summary.pendingApprovals} note="Special discounts / terms" />
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pipeline', label: `Pipeline & Operations (${data.records.length})` },
          { value: 'packages', label: `Packages — Owner (${data.packages.length})` },
          { value: 'deliverables', label: 'Deliverables' },
        ]}
      />

      {tab === 'pipeline' && (
        <Surface className="p-5 overflow-x-auto">
          {data.records.length === 0 ? (
            <EmptyState title="No sponsors yet" description="Add a sponsor enquiry or proposal to track negotiations." />
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2 pr-3 font-medium">Company</th>
                  <th className="py-2 px-3 font-medium">Package</th>
                  <th className="py-2 px-3 font-medium text-right">Amount (INR)</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium">Terms</th>
                  <th className="py-2 pl-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((r) => (
                  <tr key={r.id} className="border-b glass-divider last:border-b-0">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.companyName}</p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{r.contactName} · {r.contactEmail}</p>
                    </td>
                    <td className="py-3 px-3 text-[#475569] dark:text-[#CBD5E1]">{r.packageName}</td>
                    <td className="py-3 px-3 text-right font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                      {formatINR(r.proposedAmountInr)}
                      {r.discountRequestedPct ? (
                        <span className="block text-[11px] text-[#B45309] dark:text-[#FBBF24]">
                          {r.discountRequestedPct}% disc.
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-3">
                      <StatusText status={r.status === 'pending_approval' ? 'pending' : r.status === 'confirmed' ? 'approved' : r.status} />
                    </td>
                    <td className="py-3 px-3 max-w-[200px] text-[#475569] dark:text-[#94A3B8]">
                      {r.specialTerms || r.notes || 'Standard terms'}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {r.status === 'pending_approval' && (
                          <Button variant="secondary" size="sm" onClick={() => onNavigate('approvals')}>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Review
                          </Button>
                        )}
                        {data.isOwner && r.status !== 'confirmed' && r.status !== 'declined' && (
                          <Button size="sm" onClick={() => void updateRecordStatus(r, 'confirmed', true)}>
                            Confirm
                          </Button>
                        )}
                        {r.status !== 'declined' && (
                          <Button variant="ghost" size="sm" onClick={() => void updateRecordStatus(r, 'declined')}>
                            Decline
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Surface>
      )}

      {tab === 'packages' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.packages.map((p) => (
            <Surface key={p.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#93C5FD]">
                      {p.tier}
                    </p>
                    <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{p.name}</h3>
                  </div>
                  <StatusText status={p.active ? 'active' : 'offline'} />
                </div>
                <p className="text-2xl font-display font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                  {formatINR(p.priceInr)}
                </p>
                <MetaLine items={[`${p.filledSlots}/${p.totalSlots} slots filled`, p.exclusivity]} />
                <ul className="space-y-1 text-xs text-[#475569] dark:text-[#CBD5E1]">
                  {p.benefits.map((b, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488] dark:text-[#2DD4BF] mt-0.5 shrink-0" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                {(p.brandingVisibility || p.logoPlacement) && (
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    {[p.brandingVisibility, p.logoPlacement].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              {data.isOwner && (
                <div className="flex flex-wrap gap-2 pt-3 border-t glass-divider">
                  <Button variant="secondary" size="sm" onClick={() => openEditPkg(p)}>Edit</Button>
                  <Button variant="ghost" size="sm" onClick={() => void togglePkgActive(p)}>
                    {p.active ? 'Pause' : 'Activate'}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() =>
                      setConfirm({
                        title: `Delete ${p.name}?`,
                        message: 'Removing this package stops new proposals from referencing it.',
                        confirmLabel: 'Delete',
                        danger: true,
                        onConfirm: () => deletePkg(p),
                      })
                    }
                  >
                    Delete
                  </Button>
                </div>
              )}
            </Surface>
          ))}
        </div>
      )}

      {tab === 'deliverables' && (
        <div className="grid md:grid-cols-2 gap-4">
          {data.records.map((r) => {
            const doneCount = r.deliverables.filter((d) => d.done).length;
            return (
              <Surface key={r.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.companyName}</h3>
                    <MetaLine items={[r.packageName, `${doneCount}/${r.deliverables.length} completed`]} />
                  </div>
                  <StatusText status={r.status === 'confirmed' ? 'approved' : r.status} />
                </div>
                <div className="space-y-2">
                  {r.deliverables.map((d) => (
                    <label key={d.id} className="flex items-center gap-2.5 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={d.done}
                        onChange={() => void toggleDeliverable(r, d.id)}
                        className="rounded border-[#94A3B8]"
                      />
                      <span className={d.done ? 'line-through text-[#64748B]' : ''}>{d.title}</span>
                    </label>
                  ))}
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      <Modal open={pkgModal} onClose={() => setPkgModal(false)} title={editingPkg ? 'Edit Sponsor Package' : 'Create Sponsor Package'} maxWidth="max-w-lg">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Tier"
              value={pkgForm.tier}
              onChange={(e) => setPkgForm({ ...pkgForm, tier: e.target.value as SponsorPackage['tier'] })}
            >
              <option value="title">Title</option>
              <option value="platinum">Platinum</option>
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
              <option value="bronze">Bronze</option>
              <option value="custom">Custom</option>
            </Select>
            <Input label="Package Name" value={pkgForm.name} onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })} placeholder="Gold Partner" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input label="Price (₹)" type="number" min={0} value={pkgForm.priceInr} onChange={(e) => setPkgForm({ ...pkgForm, priceInr: Number(e.target.value) })} />
            <Input label="Target (₹)" type="number" min={0} value={pkgForm.targetContributionInr} onChange={(e) => setPkgForm({ ...pkgForm, targetContributionInr: Number(e.target.value) })} />
            <Input label="Total Slots" type="number" min={1} value={pkgForm.totalSlots} onChange={(e) => setPkgForm({ ...pkgForm, totalSlots: Number(e.target.value) })} />
          </div>
          <Textarea label="Benefits (comma-separated)" rows={2} value={pkgForm.benefitsText} onChange={(e) => setPkgForm({ ...pkgForm, benefitsText: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Branding Visibility" value={pkgForm.brandingVisibility} onChange={(e) => setPkgForm({ ...pkgForm, brandingVisibility: e.target.value })} />
            <Input label="Logo Placement" value={pkgForm.logoPlacement} onChange={(e) => setPkgForm({ ...pkgForm, logoPlacement: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Promotional Opportunities" value={pkgForm.promotionalOps} onChange={(e) => setPkgForm({ ...pkgForm, promotionalOps: e.target.value })} />
            <Input label="Exclusivity" value={pkgForm.exclusivity} onChange={(e) => setPkgForm({ ...pkgForm, exclusivity: e.target.value })} />
          </div>
          <Input label="Event Privileges" value={pkgForm.eventPrivileges} onChange={(e) => setPkgForm({ ...pkgForm, eventPrivileges: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setPkgModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void savePkg()}>{editingPkg ? 'Save Package' : 'Create Package'}</Button>
          </div>
        </div>
      </Modal>

      <Modal open={recModal} onClose={() => setRecModal(false)} title="Add Sponsor Enquiry / Proposal" maxWidth="max-w-lg">
        <div className="space-y-3">
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            For non-Owner staff, any requested discount or special terms automatically creates an approval item in the Organization Approval Center.
          </p>
          <Input label="Company Name" value={recForm.companyName} onChange={(e) => setRecForm({ ...recForm, companyName: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Contact Name" value={recForm.contactName} onChange={(e) => setRecForm({ ...recForm, contactName: e.target.value })} />
            <Input label="Contact Email" type="email" value={recForm.contactEmail} onChange={(e) => setRecForm({ ...recForm, contactEmail: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Package"
              value={recForm.packageId}
              onChange={(e) => {
                const pkg = data.packages.find((p) => p.id === e.target.value);
                setRecForm({
                  ...recForm,
                  packageId: e.target.value,
                  proposedAmountInr: pkg ? pkg.priceInr : recForm.proposedAmountInr,
                });
              }}
            >
              <option value="">Custom Proposal</option>
              {data.packages.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({formatINR(p.priceInr)})</option>
              ))}
            </Select>
            <Select
              label="Hackathon"
              value={recForm.hackathonId}
              onChange={(e) => setRecForm({ ...recForm, hackathonId: e.target.value })}
            >
              <option value="">Organization-wide</option>
              {data.hackathons.map((h) => (
                <option key={h.id} value={h.id}>{h.title}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Proposed Amount (₹)" type="number" min={0} value={recForm.proposedAmountInr} onChange={(e) => setRecForm({ ...recForm, proposedAmountInr: Number(e.target.value) })} />
            <Input label="Discount Requested (%)" type="number" min={0} max={100} value={recForm.discountRequestedPct} onChange={(e) => setRecForm({ ...recForm, discountRequestedPct: Number(e.target.value) })} />
          </div>
          <Input label="Special Terms (optional)" value={recForm.specialTerms} onChange={(e) => setRecForm({ ...recForm, specialTerms: e.target.value })} />
          <Textarea label="Notes" rows={2} value={recForm.notes} onChange={(e) => setRecForm({ ...recForm, notes: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setRecModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void createRecord()}>Save Sponsor Record</Button>
          </div>
        </div>
      </Modal>

      <OwnerConfirmModal state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
