import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Plus,
  Send,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatINR, formatShortDate, roleLabel } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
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

// ---------------------------------------------------------------------------
// 5. FINANCE & EXPENSES (delegated; no self-approval)
// ---------------------------------------------------------------------------
interface AdminFinanceData {
  fiscalYear: string;
  allocations: { hackathonId: string; amountInr: number; note?: string }[];
  expenses: {
    id: string;
    title: string;
    category: string;
    vendor: string;
    amountInr: number;
    gstPct: number;
    status: string;
    requestedBy: string;
    incurredAt: string;
    receiptNote?: string;
  }[];
  invoices: { id: string; invoiceNumber: string; planName: string; amountInr: number; gstAmountInr?: number; status: string; issuedAt: string }[];
  hackathons: { id: string; title: string }[];
  summary: { totalBudgetInr: number; spentInr: number; pendingInr: number; remainingInr: number; sponsorIncomeInr: number | null };
  byCategory: { category: string; amount: number }[];
  capabilities: { canManageExpenses: boolean; canViewInvoices: boolean; canPrepareReports: boolean };
}

export function AdminFinancePage() {
  const { notify } = useToast();
  const [data, setData] = useState<AdminFinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title: '', category: 'venue', vendor: '', amountInr: 0, gstPct: 18, hackathonId: '', receiptNote: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminFinanceData>('/admin/finance');
      setData(res);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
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
            Finance &amp; Expenses
          </h1>
          <MetaLine items={[data.fiscalYear, 'INR (₹) accounting', 'Expenses require Organization Owner approval']} />
        </div>
        {data.capabilities.canManageExpenses && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Submit Expense
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Allocated Budget" value={formatINR(data.summary.totalBudgetInr)} note={data.fiscalYear} />
        <MetricBlock label="Approved / Paid" value={formatINR(data.summary.spentInr)} note={`${formatINR(data.summary.remainingInr)} remaining`} />
        <MetricBlock label="Pending Owner Approval" value={formatINR(data.summary.pendingInr)} note="Submitted requests" />
        {data.summary.sponsorIncomeInr !== null && (
          <MetricBlock label="Sponsor Income" value={formatINR(data.summary.sponsorIncomeInr)} note="Confirmed deals" />
        )}
      </div>

      <Surface className="p-5">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Expenses by Category (₹)</h2>
        <div className="h-52 mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.byCategory} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
              <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`} />
              <Tooltip formatter={(v: unknown) => formatINR(Number(v))} contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }} />
              <Bar dataKey="amount" name="Amount" fill="#6366F1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Surface>

      <Surface className="p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Expense History</h2>
        {data.expenses.length === 0 ? (
          <EmptyState title="No expenses recorded" description="Submit vendor bills or receipts for Owner approval." />
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Expense</th>
                <th className="py-2 px-3 font-medium">Category</th>
                <th className="py-2 px-3 font-medium">Vendor</th>
                <th className="py-2 px-3 font-medium text-right">Amount</th>
                <th className="py-2 px-3 font-medium text-right">GST</th>
                <th className="py-2 px-3 font-medium">Date</th>
                <th className="py-2 pl-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.expenses.map((e) => (
                <tr key={e.id} className="border-b glass-divider last:border-b-0">
                  <td className="py-3 pr-3">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{e.title}</p>
                    <p className="text-[11px] text-[#64748B]">{e.receiptNote || `By ${e.requestedBy}`}</p>
                  </td>
                  <td className="py-3 px-3 capitalize">{e.category}</td>
                  <td className="py-3 px-3">{e.vendor}</td>
                  <td className="py-3 px-3 text-right font-semibold tabular-nums">{formatINR(e.amountInr)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-[#64748B]">{e.gstPct}%</td>
                  <td className="py-3 px-3 text-[#64748B]">{formatShortDate(e.incurredAt)}</td>
                  <td className="py-3 pl-3"><StatusText status={e.status === 'paid' ? 'completed' : e.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Surface>

      {data.capabilities.canViewInvoices && data.invoices.length > 0 && (
        <Surface className="p-5 overflow-x-auto">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Authorized Invoices</h2>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Invoice #</th>
                <th className="py-2 px-3 font-medium">Plan</th>
                <th className="py-2 px-3 font-medium text-right">Amount</th>
                <th className="py-2 px-3 font-medium">Issued</th>
                <th className="py-2 pl-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((inv) => (
                <tr key={inv.id} className="border-b glass-divider last:border-b-0">
                  <td className="py-2.5 pr-3 font-semibold">{inv.invoiceNumber}</td>
                  <td className="py-2.5 px-3">{inv.planName}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{formatINR(inv.amountInr)}</td>
                  <td className="py-2.5 px-3 text-[#64748B]">{formatShortDate(inv.issuedAt)}</td>
                  <td className="py-2.5 pl-3"><StatusText status={inv.status === 'paid' ? 'completed' : inv.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Submit Expense for Owner Approval" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Expense Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="venue">Venue</option>
              <option value="prizes">Prizes</option>
              <option value="catering">Catering</option>
              <option value="marketing">Marketing</option>
              <option value="software">Software</option>
              <option value="travel">Travel</option>
              <option value="swag">Swag</option>
              <option value="other">Other</option>
            </Select>
            <Input label="Vendor" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Amount (₹)" type="number" min={1} value={form.amountInr} onChange={(e) => setForm({ ...form, amountInr: Number(e.target.value) })} />
            <Input label="GST (%)" type="number" min={0} max={28} value={form.gstPct} onChange={(e) => setForm({ ...form, gstPct: Number(e.target.value) })} />
          </div>
          <Select label="Hackathon (optional)" value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
            <option value="">Organization-wide</option>
            {data.hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
          </Select>
          <Input label="Receipt Reference / Invoice No." value={form.receiptNote} onChange={(e) => setForm({ ...form, receiptNote: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  await apiRequest('/admin/finance/expenses', {
                    method: 'POST',
                    body: JSON.stringify({
                      ...form,
                      amountInr: Number(form.amountInr),
                      gstPct: Number(form.gstPct),
                      hackathonId: form.hackathonId || undefined,
                    }),
                  });
                  notify('Submitted', 'Expense sent to Owner Approval Center.', 'success');
                  setModalOpen(false);
                  setForm({ title: '', category: 'venue', vendor: '', amountInr: 0, gstPct: 18, hackathonId: '', receiptNote: '' });
                  await load();
                } catch (err) {
                  notify('Submit failed', (err as Error).message, 'error');
                }
              }}
            >
              Submit Request
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. COMMUNICATION CENTER (with templates)
// ---------------------------------------------------------------------------
interface AdminCommsData {
  announcements: { id: string; title: string; body: string; audience: string; status: string; recipientCount: number; createdBy: string; createdAt: string }[];
  templates: { id: string; name: string; title: string; body: string; audience: string }[];
  hackathons: { id: string; title: string }[];
  emailConfigured: boolean;
  capabilities: { canAnnounce: boolean; canNotifyStaff: boolean };
}

export function AdminCommsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<AdminCommsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ title: '', body: '', audience: 'staff_admins', hackathonId: '', mode: 'send_now', scheduledFor: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminCommsData>('/admin/communications');
      setData(res);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Communication Center
        </h1>
        <MetaLine items={[`${data.announcements.length} messages`, data.emailConfigured ? 'SMTP active' : 'In-app notifications active (SMTP not configured)']} />
      </div>

      {data.templates.length > 0 && (
        <Surface className="p-4 space-y-2">
          <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Reusable Templates</p>
          <div className="flex flex-wrap gap-2">
            {data.templates.map((t) => (
              <Button
                key={t.id}
                variant="secondary"
                size="sm"
                onClick={() => setForm({ ...form, title: t.title, body: t.body, audience: t.audience })}
              >
                {t.name}
              </Button>
            ))}
          </div>
        </Surface>
      )}

      {(data.capabilities.canAnnounce || data.capabilities.canNotifyStaff) && (
        <Surface className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Send Announcement</h2>
          <div className="grid md:grid-cols-2 gap-3">
            <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <Select label="Audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
              <option value="staff_admins">Staff &amp; Admins</option>
              <option value="organizers">Event Organizers</option>
              {data.capabilities.canAnnounce && (
                <>
                  <option value="all_org">Entire Organization</option>
                  <option value="participants">Participants &amp; Team Leaders</option>
                  <option value="hackathon">Specific Hackathon</option>
                </>
              )}
            </Select>
          </div>
          {form.audience === 'hackathon' && (
            <Select label="Hackathon" value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
              <option value="">Choose hackathon...</option>
              {data.hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
            </Select>
          )}
          <Textarea label="Message" rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <Select label="Delivery Mode" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
              <option value="send_now">Send Now</option>
              <option value="schedule">Schedule</option>
              <option value="draft">Save Draft</option>
            </Select>
            {form.mode === 'schedule' ? (
              <Input label="Schedule (IST)" type="datetime-local" value={form.scheduledFor} onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })} />
            ) : <div />}
          </div>
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={!form.title.trim() || !form.body.trim()}
              onClick={async () => {
                try {
                  await apiRequest('/admin/communications', {
                    method: 'POST',
                    body: JSON.stringify({
                      ...form,
                      hackathonId: form.audience === 'hackathon' ? form.hackathonId || undefined : undefined,
                      scheduledFor: form.mode === 'schedule' ? form.scheduledFor || undefined : undefined,
                    }),
                  });
                  notify('Saved', 'Announcement processed.', 'success');
                  setForm({ title: '', body: '', audience: 'staff_admins', hackathonId: '', mode: 'send_now', scheduledFor: '' });
                  await load();
                } catch (err) {
                  notify('Blocked', (err as Error).message, 'error');
                }
              }}
            >
              <Send className="w-3.5 h-3.5" />
              Send / Save
            </Button>
          </div>
        </Surface>
      )}

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Communication History</h2>
        {data.announcements.length === 0 ? (
          <EmptyState title="No announcements yet" description="Messages sent within your scope will be listed here." />
        ) : (
          <div className="space-y-2.5">
            {data.announcements.map((a) => (
              <div key={a.id} className="p-3.5 rounded-xl glass-subtle space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</p>
                  <StatusText status={a.status === 'sent' ? 'completed' : a.status} />
                </div>
                <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{a.body}</p>
                <MetaLine items={[a.audience.replace(/_/g, ' '), `${a.recipientCount} recipient(s)`, formatDateTime(a.createdAt)]} />
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. TASKS & WORKFLOW MANAGEMENT
// ---------------------------------------------------------------------------
interface AdminTaskRow {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  assigneeName: string;
  createdByName: string;
  dueDate?: string;
  escalated?: boolean;
  escalationNote?: string;
  comments: { id: string; author: string; text: string; createdAt: string }[];
}

export function AdminTasksPage() {
  const { notify } = useToast();
  const [tasks, setTasks] = useState<AdminTaskRow[]>([]);
  const [staff, setStaff] = useState<{ userId: string; name: string; role: string }[]>([]);
  const [hackathons, setHackathons] = useState<{ id: string; title: string }[]>([]);
  const [caps, setCaps] = useState({ canCreate: false, canAssign: false });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [commentTask, setCommentTask] = useState<AdminTaskRow | null>(null);
  const [commentText, setCommentText] = useState('');
  const [form, setForm] = useState({ title: '', description: '', category: 'general', priority: 'medium', assigneeUserId: '', hackathonId: '', dueDate: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ tasks: AdminTaskRow[]; assignableStaff: typeof staff; hackathons: typeof hackathons; capabilities: typeof caps }>('/admin/tasks');
      setTasks(res.tasks);
      setStaff(res.assignableStaff);
      setHackathons(res.hackathons);
      setCaps(res.capabilities);
    } catch (err) {
      notify('Could not load tasks', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={4} />;

  const visible = tasks.filter((t) => statusFilter === 'all' || t.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Tasks &amp; Workflows
          </h1>
          <MetaLine items={[`${tasks.filter((t) => t.status !== 'completed').length} open`, `${tasks.filter((t) => t.status === 'blocked').length} blocked`]} />
        </div>
        {caps.canCreate && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Task
          </Button>
        )}
      </div>

      <SegmentedTabs
        value={statusFilter}
        onChange={setStatusFilter}
        options={[
          { value: 'all', label: `All (${tasks.length})` },
          { value: 'pending', label: 'Pending' },
          { value: 'in_progress', label: 'In Progress' },
          { value: 'under_review', label: 'Under Review' },
          { value: 'blocked', label: 'Blocked' },
          { value: 'completed', label: 'Completed' },
        ]}
      />

      {visible.length === 0 ? (
        <EmptyState title="No tasks in this status" description="Tasks delegated by the Organization Owner will appear here." />
      ) : (
        <div className="space-y-3">
          {visible.map((t) => (
            <Surface key={t.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{t.title}</h2>
                    <StatusText status={t.status} />
                    <StatusText status={t.priority} />
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{t.description}</p>
                  <MetaLine
                    items={[
                      t.category,
                      `Assignee: ${t.assigneeName}`,
                      `From: ${t.createdByName}`,
                      t.dueDate ? `Due ${formatShortDate(t.dueDate)}` : undefined,
                    ]}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Select
                    value={t.status}
                    className="w-36"
                    onChange={async (e) => {
                      await apiRequest(`/admin/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                      notify('Task updated', `Status changed to ${e.target.value.replace(/_/g, ' ')}.`, 'success');
                      await load();
                    }}
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="under_review">Under Review</option>
                    <option value="blocked">Blocked</option>
                    <option value="completed">Completed</option>
                  </Select>
                  <Button variant="secondary" size="sm" onClick={() => { setCommentTask(t); setCommentText(''); }}>
                    Comment ({t.comments.length})
                  </Button>
                  {!t.escalated && t.status !== 'completed' && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={async () => {
                        await apiRequest(`/admin/tasks/${t.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ escalate: true, escalationNote: 'Escalated by Admin for Owner review.' }),
                        });
                        notify('Escalated', 'Task marked blocked and flagged for Owner.', 'info');
                        await load();
                      }}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Escalate
                    </Button>
                  )}
                </div>
              </div>
              {t.comments.length > 0 && (
                <div className="pt-2 border-t glass-divider space-y-1 text-[11px] text-[#64748B]">
                  {t.comments.map((c) => (
                    <p key={c.id}><strong className="text-[#0F172A] dark:text-[#E2E8F0]">{c.author}:</strong> {c.text} · {formatDateTime(c.createdAt)}</p>
                  ))}
                </div>
              )}
            </Surface>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Operational Task" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Textarea label="Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="general">General</option>
              <option value="sponsorship">Sponsorship</option>
              <option value="finance">Finance</option>
              <option value="events">Events</option>
              <option value="members">Members</option>
              <option value="comms">Comms</option>
              <option value="resources">Resources</option>
              <option value="documents">Documents</option>
            </Select>
            <Select label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
          {caps.canAssign && (
            <Select label="Assign To" value={form.assigneeUserId} onChange={(e) => setForm({ ...form, assigneeUserId: e.target.value })}>
              <option value="">Myself</option>
              {staff.map((s) => <option key={s.userId} value={s.userId}>{s.name} ({roleLabel(s.role)})</option>)}
            </Select>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Select label="Hackathon" value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
              <option value="">Org-wide</option>
              {hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
            </Select>
            <Input label="Due Date" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                await apiRequest('/admin/tasks', { method: 'POST', body: JSON.stringify({ ...form, assigneeUserId: form.assigneeUserId || undefined, hackathonId: form.hackathonId || undefined, dueDate: form.dueDate || undefined }) });
                notify('Task created', form.title, 'success');
                setCreateOpen(false);
                await load();
              }}
            >
              Create Task
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(commentTask)} onClose={() => setCommentTask(null)} title={`Add Comment — ${commentTask?.title || ''}`} maxWidth="max-w-md">
        <div className="space-y-3">
          <Textarea label="Comment" rows={3} value={commentText} onChange={(e) => setCommentText(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCommentTask(null)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!commentText.trim()}
              onClick={async () => {
                if (!commentTask) return;
                await apiRequest(`/admin/tasks/${commentTask.id}`, { method: 'PATCH', body: JSON.stringify({ comment: commentText }) });
                notify('Comment added', 'Task history updated.', 'success');
                setCommentTask(null);
                await load();
              }}
            >
              Post Comment
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. APPROVAL REQUESTS (Submit & Resubmit; NEVER Self-Approve)
// ---------------------------------------------------------------------------
interface AdminApprovalRow {
  id: string;
  title: string;
  category: string;
  description: string;
  amountInr?: number;
  status: string;
  requestedBy: string;
  decisionComment?: string;
  decidedBy?: string;
  createdAt: string;
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
}

export function AdminApprovalsPage() {
  const { notify } = useToast();
  const [approvals, setApprovals] = useState<AdminApprovalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [resubmitItem, setResubmitItem] = useState<AdminApprovalRow | null>(null);
  const [responseText, setResponseText] = useState('');
  const [form, setForm] = useState({ title: '', category: 'sponsorship_discount', description: '', amountInr: 0, asDraft: false });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ approvals: AdminApprovalRow[] }>('/admin/approvals');
      setApprovals(res.approvals);
    } catch (err) {
      notify('Could not load approvals', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Approval Requests
          </h1>
          <MetaLine items={[`${approvals.length} request(s)`, 'Final approvals are executed solely by the Organization Owner']} />
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          New Request
        </Button>
      </div>

      {approvals.length === 0 ? (
        <EmptyState title="No requests submitted" description="Submit sponsorship discounts, expenses, budget requests, or event changes for Owner approval." />
      ) : (
        <div className="space-y-3">
          {approvals.map((a) => (
            <Surface key={a.id} className="p-5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</h2>
                    <StatusText status={a.status} />
                  </div>
                  <MetaLine items={[a.category.replace(/_/g, ' '), a.amountInr ? formatINR(a.amountInr) : undefined, formatDateTime(a.createdAt)]} />
                </div>
                {['draft', 'changes_requested', 'rejected'].includes(a.status) && (
                  <Button variant="secondary" size="sm" onClick={() => { setResubmitItem(a); setResponseText(''); }}>
                    Respond &amp; Resubmit
                  </Button>
                )}
              </div>
              <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{a.description}</p>
              {a.decisionComment && (
                <p className="text-xs text-[#0D9488] dark:text-[#2DD4BF]">Owner Feedback ({a.decidedBy}): {a.decisionComment}</p>
              )}
            </Surface>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Submit Request to Organization Owner" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select label="Request Type" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option value="sponsorship_discount">Sponsorship Discount</option>
            <option value="sponsorship_proposal">Custom Sponsorship Proposal</option>
            <option value="sponsorship_terms">Sponsorship Term Change</option>
            <option value="financial">Expense Approval</option>
            <option value="budget_request">Budget Request</option>
            <option value="event_change">Major Hackathon Change</option>
            <option value="resource_request">Resource Allocation Request</option>
            <option value="permission_request">Permission Request</option>
            <option value="other">Other</option>
          </Select>
          <Input label="Amount (₹, optional)" type="number" min={0} value={form.amountInr} onChange={(e) => setForm({ ...form, amountInr: Number(e.target.value) })} />
          <Textarea label="Description & Justification" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await apiRequest('/admin/approvals', { method: 'POST', body: JSON.stringify({ ...form, amountInr: form.amountInr > 0 ? Number(form.amountInr) : undefined, asDraft: true }) });
                notify('Draft saved', 'You can submit it when ready.', 'info');
                setCreateOpen(false);
                await load();
              }}
            >
              Save Draft
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                await apiRequest('/admin/approvals', { method: 'POST', body: JSON.stringify({ ...form, amountInr: form.amountInr > 0 ? Number(form.amountInr) : undefined, asDraft: false }) });
                notify('Submitted', 'Sent to Organization Owner Approval Center.', 'success');
                setCreateOpen(false);
                await load();
              }}
            >
              Submit to Owner
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(resubmitItem)} onClose={() => setResubmitItem(null)} title="Respond & Resubmit" maxWidth="max-w-md">
        <div className="space-y-3">
          <Textarea label="Response to Owner Feedback" rows={3} value={responseText} onChange={(e) => setResponseText(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setResubmitItem(null)}>Cancel</Button>
            <Button
              size="sm"
              disabled={responseText.trim().length < 3}
              onClick={async () => {
                if (!resubmitItem) return;
                await apiRequest(`/admin/approvals/${resubmitItem.id}/resubmit`, { method: 'POST', body: JSON.stringify({ adminResponse: responseText }) });
                notify('Resubmitted', 'Returned to Owner queue.', 'success');
                setResubmitItem(null);
                await load();
              }}
            >
              Resubmit
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. RESOURCE MANAGEMENT
// ---------------------------------------------------------------------------
interface AdminResourcesData {
  resources: { id: string; type: string; name: string; details: string; quantity: number; location?: string; availability: string; assignedHackathonId?: string }[];
  mentors: { id: string; name: string; title: string; company: string; expertise: string[]; availability: string }[];
  judges: { id: string; name: string; title: string; organization: string; expertise: string[] }[];
  staff: { id: string; name: string; role: string; responsibilities: string }[];
  hackathons: { id: string; title: string }[];
  capabilities: { canManage: boolean; canAllocate: boolean };
}

export function AdminResourcesPage() {
  const { notify } = useToast();
  const [data, setData] = useState<AdminResourcesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'assets' | 'mentors' | 'judges' | 'staff'>('assets');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminResourcesData>('/admin/resources');
      setData(res);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Resource Management
        </h1>
        <MetaLine items={[`${data.resources.length} assets`, `${data.mentors.length} mentors`, `${data.judges.length} judges`]} />
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'assets', label: `Venues & Assets (${data.resources.length})` },
          { value: 'mentors', label: `Mentors (${data.mentors.length})` },
          { value: 'judges', label: `Judges (${data.judges.length})` },
          { value: 'staff', label: `Staff (${data.staff.length})` },
        ]}
      />

      {tab === 'assets' && (
        <div className="grid md:grid-cols-2 gap-4">
          {data.resources.map((r) => (
            <Surface key={r.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#93C5FD]">{r.type}</p>
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</h3>
                </div>
                <StatusText status={r.availability === 'allocated' ? 'scheduled' : r.availability} />
              </div>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{r.details}</p>
              <MetaLine items={[`Qty: ${r.quantity}`, r.location]} />
              {data.capabilities.canAllocate && (
                <Select
                  label="Allocate to Hackathon"
                  value={r.assignedHackathonId || ''}
                  onChange={async (e) => {
                    try {
                      await apiRequest(`/admin/resources/${r.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ assignedHackathonId: e.target.value || null }),
                      });
                      notify('Updated', 'Resource allocation saved.', 'success');
                      await load();
                    } catch (err) {
                      notify('Blocked', (err as Error).message, 'error');
                    }
                  }}
                >
                  <option value="">Unassigned (Available)</option>
                  {data.hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
                </Select>
              )}
            </Surface>
          ))}
        </div>
      )}

      {tab === 'mentors' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.mentors.map((m) => (
            <Surface key={m.id} className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{m.name}</h3>
                <StatusText status={m.availability} />
              </div>
              <p className="text-xs text-[#64748B]">{m.title} · {m.company}</p>
              <MetaLine items={m.expertise} />
            </Surface>
          ))}
        </div>
      )}

      {tab === 'judges' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.judges.map((j) => (
            <Surface key={j.id} className="p-4 space-y-1.5">
              <h3 className="text-sm font-semibold">{j.name}</h3>
              <p className="text-xs text-[#64748B]">{j.title} · {j.organization}</p>
              <MetaLine items={j.expertise} />
            </Surface>
          ))}
        </div>
      )}

      {tab === 'staff' && (
        <div className="grid md:grid-cols-2 gap-4">
          {data.staff.map((s) => (
            <Surface key={s.id} className="p-4 space-y-1">
              <h3 className="text-sm font-semibold">{s.name}</h3>
              <p className="text-xs text-[#0D9488] dark:text-[#2DD4BF]">{roleLabel(s.role)}</p>
              <p className="text-xs text-[#64748B]">{s.responsibilities || 'No description assigned.'}</p>
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}
