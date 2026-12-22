import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bell, Download, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import QRCode from 'qrcode';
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
// 16. EVENT RESOURCES & OPERATIONS
// ---------------------------------------------------------------------------
export function OrganizerResourcesPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    resources: { id: string; type: string; name: string; details: string; quantity: number; location?: string; availability: string }[];
    requests: { id: string; title: string; status: string; createdAt: string }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/resources`);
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
        <h1 className="text-2xl font-display font-bold tracking-tight">Event Resources &amp; Operations</h1>
        <MetaLine items={[`${data.resources.length} available/assigned resource(s)`, 'Additional budget/resources route to Owner Approval']} />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {data.resources.map((r) => (
          <Surface key={r.id} className="p-4 space-y-1.5">
            <div className="flex justify-between gap-2">
              <p className="text-sm font-semibold">{r.name}</p>
              <StatusText status={r.availability} />
            </div>
            <MetaLine items={[r.type, `Qty: ${r.quantity}`, r.location]} />
            <p className="text-xs text-[#64748B]">{r.details}</p>
          </Surface>
        ))}
      </div>
      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Request Additional Organizational Resource</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Resource Needed" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input label="Details / Justification" value={desc} onChange={(e) => setDesc(e.target.value)} />
        </div>
        <Button
          size="sm"
          disabled={!title.trim()}
          onClick={async () => {
            await apiRequest(`/organizer/events/${hackathonId}/resources/request`, {
              method: 'POST',
              body: JSON.stringify({ title, description: desc }),
            });
            notify('Requested', 'Sent to Event Approval Center.', 'success');
            setTitle('');
            setDesc('');
            await load();
          }}
        >
          Submit Resource Request
        </Button>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 17. CERTIFICATES & REWARDS
// ---------------------------------------------------------------------------
export function OrganizerCertificatesPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    certificates: { id: string; certificateCode: string; recipientName: string; teamName: string; awardTitle: string; issuedAt: string }[];
    participants: { userId: string; name: string; email: string }[];
    prizePool: string;
    capabilities: { canCreate: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [qrView, setQrView] = useState<{ code: string; name: string; url: string } | null>(null);
  const [form, setForm] = useState({ userId: '', recipientName: '', teamName: '', awardTitle: 'Certificate of Participation' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/certificates`);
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
          <h1 className="text-2xl font-display font-bold tracking-tight">Certificates &amp; Rewards</h1>
          <MetaLine items={[`${data.certificates.length} issued`, `Approved Prize Pool: ${data.prizePool}`]} />
        </div>
        {data.capabilities.canCreate && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Issue Certificate
          </Button>
        )}
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {data.certificates.length === 0 ? (
          <EmptyState title="No certificates issued yet" description="Generate verifiable participation, finalist, and winner certificates." />
        ) : (
          data.certificates.map((c) => (
            <Surface key={c.id} className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-[#2563EB]">{c.certificateCode}</p>
                <p className="text-sm font-semibold">{c.recipientName}</p>
                <p className="text-xs text-[#64748B]">{c.awardTitle} · {c.teamName}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const qr = await QRCode.toDataURL(`${window.location.origin}/?verify=${encodeURIComponent(c.certificateCode)}`, { width: 180, margin: 1 });
                  setQrView({ code: c.certificateCode, name: c.recipientName, url: qr });
                }}
              >
                QR Code
              </Button>
            </Surface>
          ))
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Issue Certificate" maxWidth="max-w-md">
        <div className="space-y-3">
          <Select
            label="Approved Participant"
            value={form.userId}
            onChange={(e) => {
              const p = data.participants.find((x) => x.userId === e.target.value);
              setForm({ ...form, userId: e.target.value, recipientName: p?.name || '' });
            }}
          >
            <option value="">Choose participant...</option>
            {data.participants.map((p) => <option key={p.userId} value={p.userId}>{p.name} ({p.email})</option>)}
          </Select>
          <Input label="Team Name" value={form.teamName} onChange={(e) => setForm({ ...form, teamName: e.target.value })} />
          <Input label="Award Title" value={form.awardTitle} onChange={(e) => setForm({ ...form, awardTitle: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.userId || !form.recipientName}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/certificates`, { method: 'POST', body: JSON.stringify(form) });
                notify('Issued', 'Certificate ready for QR verification.', 'success');
                setModalOpen(false);
                await load();
              }}
            >
              Issue
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(qrView)} onClose={() => setQrView(null)} title="Certificate Verification QR" maxWidth="max-w-xs">
        {qrView && (
          <div className="flex flex-col items-center gap-3">
            <img src={qrView.url} alt={qrView.code} className="w-44 h-44 rounded-xl" />
            <p className="text-xs font-semibold">{qrView.name}</p>
            <p className="font-mono text-xs text-[#64748B]">{qrView.code}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 18. EVENT ANALYTICS & REPORTS
// ---------------------------------------------------------------------------
export function OrganizerAnalyticsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    metrics: Record<string, number>;
    trackBreakdown: { track: string; registrations: number; teams: number }[];
    statusBreakdown: { status: string; count: number }[];
    canExport: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/analytics`)
      .then(setData)
      .catch((e) => notify('Access denied', (e as Error).message, 'error'))
      .finally(() => setLoading(false));
  }, [hackathonId, notify]);

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Event Analytics &amp; Reports</h1>
          <MetaLine items={['Calculated strictly from live hackathon records']} />
        </div>
        {data.canExport && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void downloadEventCsv(`/organizer/events/${hackathonId}/analytics/export`, `analytics-${hackathonId}.csv`).then(() => notify('Exported', 'Downloaded analytics CSV.', 'success')).catch((e) => notify('Export failed', (e as Error).message, 'error'))}
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Registrations" value={data.metrics.registrations} note={`${data.metrics.approved} approved`} />
        <MetricBlock label="Teams" value={data.metrics.teams} />
        <MetricBlock label="Submissions" value={data.metrics.submissions} />
        <MetricBlock label="Judging Completion" value={`${data.metrics.completionRate}%`} note={`${data.metrics.evaluationsCompleted}/${data.metrics.evaluationsAssigned}`} />
      </div>
      <Surface className="p-5">
        <h2 className="text-sm font-semibold mb-3">Registrations &amp; Teams by Track</h2>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.trackBreakdown} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
              <XAxis dataKey="track" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }} />
              <Bar dataKey="registrations" name="Registrations" fill="#3B82F6" radius={[5, 5, 0, 0]} />
              <Bar dataKey="teams" name="Teams" fill="#14B8A6" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 19. ISSUES & SUPPORT
// ---------------------------------------------------------------------------
export function OrganizerIssuesPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [issues, setIssues] = useState<{ id: string; title: string; description: string; category: string; priority: string; status: string; reportedBy: string; createdAt: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', category: 'technical', priority: 'medium' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ issues: typeof issues }>(`/organizer/events/${hackathonId}/issues`);
      setIssues(res.issues);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Issues &amp; Support</h1>
          <MetaLine items={[`${issues.filter((i) => i.status !== 'resolved' && i.status !== 'closed').length} active issue(s)`]} />
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}><Plus className="w-3.5 h-3.5" /> Log Issue</Button>
      </div>
      <div className="space-y-3">
        {issues.length === 0 ? (
          <EmptyState title="No issues logged" description="Participant complaints, technical bugs, and escalations appear here." />
        ) : (
          issues.map((i) => (
            <Surface key={i.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <MetaLine items={[i.category, i.priority, `By ${i.reportedBy}`, formatShortDate(i.createdAt)]} />
                <p className="text-sm font-semibold">{i.title}</p>
                <p className="text-xs text-[#64748B]">{i.description}</p>
              </div>
              <select
                aria-label={`Issue status ${i.title}`}
                value={i.status}
                onChange={async (e) => {
                  await apiRequest(`/organizer/events/${hackathonId}/issues/${i.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: e.target.value }),
                  });
                  notify('Issue updated', `Marked as ${e.target.value}.`, 'success');
                  await load();
                }}
                className="px-2.5 py-1.5 text-xs rounded-lg glass-input shrink-0"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="escalated">Escalate to Owner/Admin</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </Surface>
          ))
        )}
      </div>
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Log Event Issue" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Issue Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="registration">Registration</option>
              <option value="team">Team</option>
              <option value="submission">Submission</option>
              <option value="technical">Technical</option>
              <option value="complaint">Complaint</option>
              <option value="eligibility">Eligibility</option>
            </Select>
            <Select label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
          <Textarea label="Description" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.title.trim()}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/issues`, { method: 'POST', body: JSON.stringify(form) });
                notify('Logged', 'Issue recorded for this hackathon.', 'success');
                setModalOpen(false);
                await load();
              }}
            >
              Submit
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 20. EVENT APPROVAL CENTER (Level 3)
// ---------------------------------------------------------------------------
export function OrganizerApprovalsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [approvals, setApprovals] = useState<{ id: string; type: string; title: string; description: string; status: string; approverComment?: string; createdAt: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ type: 'date_change', title: '', description: '', reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ approvals: typeof approvals }>(`/organizer/events/${hackathonId}/approvals`);
      setApprovals(res.approvals);
    } finally {
      setLoading(false);
    }
  }, [hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Event Approval Center</h1>
          <MetaLine items={['Level 3 actions require Organization Owner or authorized Admin approval']} />
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}><Plus className="w-3.5 h-3.5" /> New Request</Button>
      </div>
      <div className="space-y-3">
        {approvals.length === 0 ? (
          <EmptyState title="No approval requests" description="Submit major date, prize, rule, cancellation, or result publication requests here." />
        ) : (
          approvals.map((a) => (
            <Surface key={a.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <MetaLine items={[a.type.replace(/_/g, ' '), formatDateTime(a.createdAt)]} />
                  <p className="text-sm font-semibold">{a.title}</p>
                  <p className="text-xs text-[#64748B]">{a.description}</p>
                </div>
                <StatusText status={a.status} />
              </div>
              {a.approverComment && <p className="text-xs text-[#0D9488]">Owner/Admin feedback: {a.approverComment}</p>}
              {a.status === 'draft' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await apiRequest(`/organizer/events/${hackathonId}/approvals/${a.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ action: 'submit' }),
                    });
                    notify('Submitted', 'Sent for Owner review.', 'success');
                    await load();
                  }}
                >
                  Submit Request
                </Button>
              )}
            </Surface>
          ))
        )}
      </div>
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Submit Level 3 Approval Request" maxWidth="max-w-md">
        <div className="space-y-3">
          <Select label="Request Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="date_change">Major Date Change</option>
            <option value="prize_change">Prize Pool Change</option>
            <option value="rule_change">Major Rule Change</option>
            <option value="eligibility_exception">Eligibility Exception</option>
            <option value="budget_request">Additional Budget</option>
            <option value="sponsorship_change">Sponsorship Change</option>
            <option value="result_publication">Result Publication</option>
            <option value="event_cancellation">Event Cancellation</option>
          </Select>
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Textarea label="Description" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <Textarea label="Reason / Justification" rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!form.title.trim()}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/approvals`, { method: 'POST', body: JSON.stringify({ ...form, asDraft: true }) });
                setModalOpen(false);
                await load();
              }}
            >
              Save Draft
            </Button>
            <Button
              size="sm"
              disabled={!form.title.trim() || form.description.trim().length < 5}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/approvals`, { method: 'POST', body: JSON.stringify({ ...form, asDraft: false }) });
                notify('Submitted', 'Routed to Organization Owner/Admin.', 'success');
                setModalOpen(false);
                await load();
              }}
            >
              Submit for Approval
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 21. EVENT STAFF & TASKS MANAGEMENT
// ---------------------------------------------------------------------------
export function OrganizerStaffPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    staff: { id: string; name: string; email: string; roleLabel: string; assignedArea: string; shift: string; status: string }[];
    tasks: { id: string; title: string; priority: string; status: string; assigneeName: string; dueDate?: string }[];
    capabilities: { canManage: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [staffOpen, setStaffOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [form, setForm] = useState({ name: '', email: '', roleLabel: 'Volunteer', assignedArea: 'Check-In Desk', shift: '09:00 – 18:00 IST' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/staff`);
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
          <h1 className="text-2xl font-display font-bold tracking-tight">Event Staff &amp; Tasks</h1>
          <MetaLine items={[`${data.staff.length} event staff/volunteers`, `${data.tasks.length} operational task(s)`]} />
        </div>
        {data.capabilities.canManage && (
          <Button size="sm" onClick={() => setStaffOpen(true)}><Plus className="w-3.5 h-3.5" /> Add Volunteer</Button>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {data.staff.map((s) => (
          <Surface key={s.id} className="p-4 flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">{s.name}</p>
              <MetaLine items={[s.roleLabel, s.assignedArea, s.shift]} />
              <p className="text-[11px] text-[#64748B]">{s.email}</p>
            </div>
            {data.capabilities.canManage && (
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  await apiRequest(`/organizer/events/${hackathonId}/staff/${s.id}`, { method: 'DELETE' });
                  await load();
                }}
              >
                <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
              </Button>
            )}
          </Surface>
        ))}
      </div>

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Event Operational Tasks</h2>
        <div className="flex gap-2">
          <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add new event-day task..." className="flex-1" />
          <Button
            size="sm"
            disabled={!taskTitle.trim()}
            onClick={async () => {
              await apiRequest(`/organizer/events/${hackathonId}/tasks`, {
                method: 'POST',
                body: JSON.stringify({ title: taskTitle, category: 'logistics', priority: 'medium' }),
              });
              setTaskTitle('');
              await load();
            }}
          >
            Add
          </Button>
        </div>
        <div className="space-y-2">
          {data.tasks.map((t) => (
            <div key={t.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold">{t.title}</p>
                <MetaLine items={[t.assigneeName, t.priority, t.dueDate ? formatShortDate(t.dueDate) : undefined]} />
              </div>
              <select
                aria-label={`Task status ${t.title}`}
                value={t.status}
                onChange={async (e) => {
                  await apiRequest(`/organizer/events/${hackathonId}/tasks/${t.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: e.target.value }),
                  });
                  await load();
                }}
                className="px-2 py-1 rounded-lg glass-input"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="blocked">Blocked</option>
              </select>
            </div>
          ))}
        </div>
      </Surface>

      <Modal open={staffOpen} onClose={() => setStaffOpen(false)} title="Add Event Staff / Volunteer" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="Role Label" value={form.roleLabel} onChange={(e) => setForm({ ...form, roleLabel: e.target.value })} />
          <Input label="Assigned Area" value={form.assignedArea} onChange={(e) => setForm({ ...form, assignedArea: e.target.value })} />
          <Input label="Shift (IST)" value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setStaffOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!form.name.trim() || !form.email.trim()}
              onClick={async () => {
                await apiRequest(`/organizer/events/${hackathonId}/staff`, { method: 'POST', body: JSON.stringify(form) });
                notify('Added', 'Event staff member added.', 'success');
                setStaffOpen(false);
                await load();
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

// ---------------------------------------------------------------------------
// 22. EVENT SETTINGS & AUDIT LOGS
// ---------------------------------------------------------------------------
export function OrganizerSettingsPage({ hackathonId }: { hackathonId: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    settings: { waitlistEnabled: boolean; allowTeamJoins: boolean; visibility: 'public' | 'unlisted' | 'private'; notifyOnRegistration: boolean; notifyOnSubmission: boolean };
    presetName: string;
    permissions: string[];
    requireResultApproval: boolean;
    canEdit: boolean;
    auditLogs: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(`/organizer/events/${hackathonId}/settings`);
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

  const toggle = async (key: keyof typeof data.settings) => {
    if (!data.canEdit) return;
    const next = { ...data.settings, [key]: !data.settings[key] };
    await apiRequest(`/organizer/events/${hackathonId}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({ [key]: next[key] }),
    });
    setData({ ...data, settings: next });
    notify('Saved', 'Event preference updated.', 'success');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Event Settings &amp; Audit Log</h1>
        <MetaLine items={[`Preset: ${data.presetName}`, data.requireResultApproval ? 'Final results require approval' : 'Direct publish allowed']} />
      </div>
      <Surface className="p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Operational Preferences</h2>
        {(['waitlistEnabled', 'allowTeamJoins', 'notifyOnRegistration', 'notifyOnSubmission'] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={Boolean(data.settings[k])} disabled={!data.canEdit} onChange={() => void toggle(k)} />
            <span>{k.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase())}</span>
          </label>
        ))}
      </Surface>
      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#0D9488]" />Assigned Event Permissions (Read-Only)</h2>
        <div className="flex flex-wrap gap-1.5">
          {data.permissions.map((p) => (
            <span key={p} className="px-2 py-0.5 text-[11px] rounded-lg glass-subtle text-[#475569] dark:text-[#CBD5E1]">{p}</span>
          ))}
        </div>
      </Surface>
      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Event Audit Log (Protected)</h2>
        <div className="divide-y glass-divider text-xs">
          {data.auditLogs.map((l) => (
            <div key={l.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <p>{l.details}</p>
              <span className="text-[11px] text-[#64748B] shrink-0">{l.actorName} · {formatDateTime(l.createdAt)}</span>
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 23 & 24. NOTIFICATIONS & PROFILE
// ---------------------------------------------------------------------------
export function OrganizerNotificationsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<{
    notifications: { id: string; title: string; body: string; read: boolean; createdAt: string }[];
    activity: { id: string; actorName: string; details: string; createdAt: string }[];
  } | null>(null);

  const load = useCallback(async () => {
    const res = await apiRequest<NonNullable<typeof data>>('/organizer/notifications');
    setData(res);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-display font-bold tracking-tight">Notifications</h1>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            await apiRequest('/organizer/notifications/read-all', { method: 'POST' });
            notify('Marked read', 'All notifications marked read.', 'info');
            await load();
          }}
        >
          Mark All Read
        </Button>
      </div>
      <Surface className="p-5 space-y-2">
        {data.notifications.length === 0 ? (
          <EmptyState title="No notifications" description="Event updates and approval decisions appear here." />
        ) : (
          data.notifications.map((n) => (
            <div key={n.id} className="p-3 rounded-xl glass-subtle flex items-start justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold"><Bell className="w-3 h-3 inline mr-1.5" />{n.title}</p>
                <p className="text-[#64748B] mt-0.5">{n.body}</p>
              </div>
              {!n.read && (
                <Button variant="ghost" size="sm" onClick={async () => { await apiRequest(`/organizer/notifications/${n.id}/read`, { method: 'POST' }); await load(); }}>
                  Read
                </Button>
              )}
            </div>
          ))
        )}
      </Surface>
    </div>
  );
}

export function OrganizerProfilePage({ onSyncPermissions }: { onSyncPermissions: () => Promise<void> }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    profile: { name: string; email: string; headline: string } | null;
    organization: { name: string } | null;
    assignedEvents: { hackathonId: string; hackathonTitle: string; status: string; presetName: string; permissionCount: number }[];
  } | null>(null);
  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');

  useEffect(() => {
    void apiRequest<NonNullable<typeof data>>('/organizer/profile').then((res) => {
      setData(res);
      setName(res.profile?.name || '');
      setHeadline(res.profile?.headline || '');
    });
  }, []);

  if (!data || !data.profile) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">Organizer Profile &amp; Settings</h1>
          <MetaLine items={[data.profile.email, data.organization?.name || 'Organization']} />
        </div>
        <Button variant="secondary" size="sm" onClick={() => void onSyncPermissions()}>Refresh Access</Button>
      </div>
      <Surface className="p-5 space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Full Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Title / Headline" value={headline} onChange={(e) => setHeadline(e.target.value)} />
        </div>
        <Button
          size="sm"
          onClick={async () => {
            await apiRequest('/organizer/profile', { method: 'PATCH', body: JSON.stringify({ name, headline }) });
            notify('Saved', 'Profile updated.', 'success');
          }}
        >
          Save Profile
        </Button>
      </Surface>
      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Assigned Hackathon Permissions Overview</h2>
        <div className="space-y-2 text-xs">
          {data.assignedEvents.map((e) => (
            <div key={e.hackathonId} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{e.hackathonTitle}</p>
                <p className="text-[#64748B]">{e.presetName} · {e.permissionCount} permission(s)</p>
              </div>
              <StatusText status={e.status} />
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
}
