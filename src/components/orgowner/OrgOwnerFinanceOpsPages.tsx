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
  Download,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiRequest, formatINR, formatShortDate, getAuthToken } from '../../lib/api';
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
import { OwnerConfirmModal } from './OrgOwnerCorePages';
import type { OwnerConfirmState } from './orgOwnerTypes';

// ---------------------------------------------------------------------------
// 9. BUDGET & EXPENSE MANAGEMENT
// ---------------------------------------------------------------------------
interface FinanceData {
  budget: {
    id: string;
    fiscalYear: string;
    totalBudgetInr: number;
    allocations: { hackathonId: string; amountInr: number; note?: string }[];
  };
  expenses: {
    id: string;
    title: string;
    category: string;
    vendor: string;
    amountInr: number;
    gstPct: number;
    status: 'pending' | 'approved' | 'rejected' | 'paid';
    hackathonId?: string;
    requestedBy: string;
    incurredAt: string;
    receiptNote?: string;
  }[];
  hackathons: { id: string; title: string }[];
  summary: {
    totalBudgetInr: number;
    allocatedInr: number;
    unallocatedInr: number;
    confirmedSponsorInr: number;
    spentInr: number;
    pendingInr: number;
    remainingInr: number;
  };
  byCategory: { category: string; amount: number }[];
  isOwner: boolean;
}

export function OwnerFinancePage() {
  const { notify } = useToast();
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [budgetModal, setBudgetModal] = useState(false);
  const [expenseModal, setExpenseModal] = useState(false);

  const [budgetForm, setBudgetForm] = useState({
    fiscalYear: 'FY 2026-27',
    totalBudgetInr: 0,
    allocations: [] as { hackathonId: string; amountInr: number; note?: string }[],
  });

  const [expForm, setExpForm] = useState({
    title: '',
    category: 'venue',
    vendor: '',
    amountInr: 0,
    gstPct: 18,
    hackathonId: '',
    receiptNote: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<FinanceData>('/owner/finance');
      setData(res);
    } catch (err) {
      notify('Could not load finance data', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openBudgetModal = () => {
    if (!data) return;
    setBudgetForm({
      fiscalYear: data.budget.fiscalYear,
      totalBudgetInr: data.budget.totalBudgetInr,
      allocations: data.hackathons.map((h) => {
        const existing = data.budget.allocations.find((a) => a.hackathonId === h.id);
        return { hackathonId: h.id, amountInr: existing?.amountInr || 0, note: existing?.note || '' };
      }),
    });
    setBudgetModal(true);
  };

  const saveBudget = async () => {
    try {
      await apiRequest('/owner/finance/budget', {
        method: 'PATCH',
        body: JSON.stringify({
          fiscalYear: budgetForm.fiscalYear,
          totalBudgetInr: Number(budgetForm.totalBudgetInr),
          allocations: budgetForm.allocations.map((a) => ({
            hackathonId: a.hackathonId,
            amountInr: Number(a.amountInr),
            note: a.note,
          })),
        }),
      });
      notify('Budget updated', 'Annual INR budget and allocations saved.', 'success');
      setBudgetModal(false);
      await load();
    } catch (err) {
      notify('Could not save budget', (err as Error).message, 'error');
    }
  };

  const recordExpense = async () => {
    try {
      await apiRequest('/owner/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({
          title: expForm.title,
          category: expForm.category,
          vendor: expForm.vendor,
          amountInr: Number(expForm.amountInr),
          gstPct: Number(expForm.gstPct),
          hackathonId: expForm.hackathonId || undefined,
          receiptNote: expForm.receiptNote || undefined,
        }),
      });
      notify('Expense recorded', 'Financial ledger updated.', 'success');
      setExpenseModal(false);
      setExpForm({ title: '', category: 'venue', vendor: '', amountInr: 0, gstPct: 18, hackathonId: '', receiptNote: '' });
      await load();
    } catch (err) {
      notify('Could not record expense', (err as Error).message, 'error');
    }
  };

  const decideExpense = async (id: string, status: 'approved' | 'rejected' | 'paid') => {
    try {
      await apiRequest(`/owner/finance/expenses/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify('Expense updated', `Status changed to ${status}.`, 'success');
      await load();
    } catch (err) {
      notify('Action failed', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Budget &amp; Expenses
          </h1>
          <MetaLine items={[data.budget.fiscalYear, 'INR (₹) accounting with GST tracking']} />
        </div>
        <div className="flex flex-wrap gap-2">
          {data.isOwner && (
            <Button variant="secondary" size="sm" onClick={openBudgetModal}>
              Edit Budget &amp; Allocations
            </Button>
          )}
          <Button size="sm" onClick={() => setExpenseModal(true)}>
            <Plus className="w-3.5 h-3.5" />
            Record Expense
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <MetricBlock label="Total Budget" value={formatINR(data.summary.totalBudgetInr)} note={data.budget.fiscalYear} />
        <MetricBlock label="Allocated" value={formatINR(data.summary.allocatedInr)} note={`${formatINR(data.summary.unallocatedInr)} unallocated`} />
        <MetricBlock label="Spent (Approved/Paid)" value={formatINR(data.summary.spentInr)} note={`${formatINR(data.summary.remainingInr)} remaining`} />
        <MetricBlock label="Pending Review" value={formatINR(data.summary.pendingInr)} note="Awaiting Owner sign-off" />
        <MetricBlock label="Confirmed Sponsors" value={formatINR(data.summary.confirmedSponsorInr)} note="Sponsorship inflow" />
      </div>

      <Surface className="p-5">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Expense Breakdown by Category (₹)</h2>
        <div className="h-56 mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.byCategory} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
              <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`} />
              <Tooltip
                formatter={(v: unknown) => formatINR(Number(v))}
                contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }}
              />
              <Bar dataKey="amount" name="Amount" fill="#6366F1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Surface>

      <Surface className="p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Expense Ledger</h2>
        {data.expenses.length === 0 ? (
          <EmptyState title="No expenses recorded" description="Log vendor invoices, venue costs, or prize disbursements in INR." />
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
                <th className="py-2 px-3 font-medium">Status</th>
                {data.isOwner && <th className="py-2 pl-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {data.expenses.map((e) => (
                <tr key={e.id} className="border-b glass-divider last:border-b-0">
                  <td className="py-3 pr-3">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{e.title}</p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">By {e.requestedBy}</p>
                  </td>
                  <td className="py-3 px-3 capitalize text-[#475569] dark:text-[#CBD5E1]">{e.category}</td>
                  <td className="py-3 px-3 text-[#475569] dark:text-[#CBD5E1]">{e.vendor}</td>
                  <td className="py-3 px-3 text-right font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                    {formatINR(e.amountInr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-[#64748B] dark:text-[#94A3B8]">{e.gstPct}%</td>
                  <td className="py-3 px-3 text-[#64748B] dark:text-[#94A3B8]">{formatShortDate(e.incurredAt)}</td>
                  <td className="py-3 px-3"><StatusText status={e.status === 'paid' ? 'completed' : e.status} /></td>
                  {data.isOwner && (
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {e.status === 'pending' && (
                          <>
                            <Button size="sm" onClick={() => void decideExpense(e.id, 'approved')}>Approve</Button>
                            <Button variant="danger" size="sm" onClick={() => void decideExpense(e.id, 'rejected')}>Reject</Button>
                          </>
                        )}
                        {e.status === 'approved' && (
                          <Button variant="secondary" size="sm" onClick={() => void decideExpense(e.id, 'paid')}>Mark Paid</Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Surface>

      <Modal open={budgetModal} onClose={() => setBudgetModal(false)} title="Edit Organization Budget" maxWidth="max-w-lg">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Fiscal Year" value={budgetForm.fiscalYear} onChange={(e) => setBudgetForm({ ...budgetForm, fiscalYear: e.target.value })} />
            <Input
              label="Total Budget (₹)"
              type="number"
              min={0}
              value={budgetForm.totalBudgetInr}
              onChange={(e) => setBudgetForm({ ...budgetForm, totalBudgetInr: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-2 pt-2 border-t glass-divider">
            <p className="text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">Per-Hackathon Allocations (₹)</p>
            {budgetForm.allocations.map((a, idx) => {
              const title = data.hackathons.find((h) => h.id === a.hackathonId)?.title || a.hackathonId;
              return (
                <div key={a.hackathonId} className="grid grid-cols-2 gap-3 items-center">
                  <span className="text-xs text-[#475569] dark:text-[#CBD5E1] truncate">{title}</span>
                  <Input
                    type="number"
                    min={0}
                    value={a.amountInr}
                    onChange={(e) => {
                      const next = [...budgetForm.allocations];
                      next[idx] = { ...next[idx], amountInr: Number(e.target.value) };
                      setBudgetForm({ ...budgetForm, allocations: next });
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setBudgetModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void saveBudget()}>Save Budget</Button>
          </div>
        </div>
      </Modal>

      <Modal open={expenseModal} onClose={() => setExpenseModal(false)} title="Record Expense" maxWidth="max-w-lg">
        <div className="space-y-3">
          <Input label="Expense Title" value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}>
              <option value="venue">Venue</option>
              <option value="prizes">Prizes</option>
              <option value="catering">Catering</option>
              <option value="marketing">Marketing</option>
              <option value="software">Software</option>
              <option value="travel">Travel</option>
              <option value="swag">Swag</option>
              <option value="other">Other</option>
            </Select>
            <Input label="Vendor" value={expForm.vendor} onChange={(e) => setExpForm({ ...expForm, vendor: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Amount (₹)" type="number" min={1} value={expForm.amountInr} onChange={(e) => setExpForm({ ...expForm, amountInr: Number(e.target.value) })} />
            <Input label="GST (%)" type="number" min={0} max={28} value={expForm.gstPct} onChange={(e) => setExpForm({ ...expForm, gstPct: Number(e.target.value) })} />
          </div>
          <Select label="Hackathon (optional)" value={expForm.hackathonId} onChange={(e) => setExpForm({ ...expForm, hackathonId: e.target.value })}>
            <option value="">Organization-wide</option>
            {data.hackathons.map((h) => (
              <option key={h.id} value={h.id}>{h.title}</option>
            ))}
          </Select>
          <Input label="Receipt Reference Note" value={expForm.receiptNote} onChange={(e) => setExpForm({ ...expForm, receiptNote: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setExpenseModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void recordExpense()}>Save Expense</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10. RESOURCE MANAGEMENT
// ---------------------------------------------------------------------------
interface ResourcesData {
  resources: {
    id: string;
    type: 'venue' | 'equipment' | 'volunteer' | 'staff';
    name: string;
    details: string;
    quantity: number;
    location?: string;
    contact?: string;
    availability: 'available' | 'allocated' | 'maintenance';
    assignedHackathonId?: string;
  }[];
  mentors: { id: string; name: string; title: string; company: string; expertise: string[]; availability: string }[];
  judges: { id: string; name: string; title: string; organization: string; expertise: string[] }[];
  hackathons: { id: string; title: string }[];
}

export function OwnerResourcesPage() {
  const { notify } = useToast();
  const [data, setData] = useState<ResourcesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'assets' | 'mentors' | 'judges'>('assets');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirm, setConfirm] = useState<OwnerConfirmState | null>(null);

  const [form, setForm] = useState({
    type: 'venue' as 'venue' | 'equipment' | 'volunteer' | 'staff',
    name: '',
    details: '',
    quantity: 1,
    location: '',
    contact: '',
    assignedHackathonId: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<ResourcesData>('/owner/resources');
      setData(res);
    } catch (err) {
      notify('Could not load resources', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const addResource = async () => {
    try {
      await apiRequest('/owner/resources', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          quantity: Number(form.quantity),
          assignedHackathonId: form.assignedHackathonId || undefined,
        }),
      });
      notify('Resource added', `${form.name} added to inventory.`, 'success');
      setModalOpen(false);
      setForm({ type: 'venue', name: '', details: '', quantity: 1, location: '', contact: '', assignedHackathonId: '' });
      await load();
    } catch (err) {
      notify('Could not add resource', (err as Error).message, 'error');
    }
  };

  const assignHackathon = async (id: string, hackathonId: string) => {
    try {
      await apiRequest(`/owner/resources/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ assignedHackathonId: hackathonId || null }),
      });
      notify('Allocation updated', hackathonId ? 'Resource allocated to event.' : 'Resource marked available.', 'info');
      await load();
    } catch (err) {
      notify('Update failed', (err as Error).message, 'error');
    }
  };

  const deleteResource = async (id: string) => {
    try {
      await apiRequest(`/owner/resources/${id}`, { method: 'DELETE' });
      notify('Resource deleted', 'Removed from inventory.', 'info');
      await load();
    } catch (err) {
      notify('Delete failed', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Resource Management
          </h1>
          <MetaLine items={[`${data.resources.length} venues/assets`, `${data.mentors.length} mentors`, `${data.judges.length} judges`]} />
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          Add Resource
        </Button>
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'assets', label: `Venues & Equipment (${data.resources.length})` },
          { value: 'mentors', label: `Mentors (${data.mentors.length})` },
          { value: 'judges', label: `Judges (${data.judges.length})` },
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
              <MetaLine items={[`Qty: ${r.quantity}`, r.location, r.contact]} />
              <div className="flex items-end gap-2 pt-2 border-t glass-divider">
                <div className="flex-1">
                  <Select
                    label="Assigned Hackathon"
                    value={r.assignedHackathonId || ''}
                    onChange={(e) => void assignHackathon(r.id, e.target.value)}
                  >
                    <option value="">Unassigned (Available)</option>
                    {data.hackathons.map((h) => (
                      <option key={h.id} value={h.id}>{h.title}</option>
                    ))}
                  </Select>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() =>
                    setConfirm({
                      title: `Remove ${r.name}?`,
                      message: 'This deletes the resource from your organization inventory.',
                      confirmLabel: 'Remove',
                      danger: true,
                      onConfirm: () => deleteResource(r.id),
                    })
                  }
                  aria-label={`Delete ${r.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      )}

      {tab === 'mentors' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.mentors.map((m) => (
            <Surface key={m.id} className="p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.name}</h3>
                <StatusText status={m.availability} />
              </div>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{m.title} · {m.company}</p>
              <MetaLine items={m.expertise} />
            </Surface>
          ))}
        </div>
      )}

      {tab === 'judges' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.judges.map((j) => (
            <Surface key={j.id} className="p-5 space-y-2">
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{j.name}</h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{j.title} · {j.organization}</p>
              <MetaLine items={j.expertise} />
            </Surface>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Resource" maxWidth="max-w-md">
        <div className="space-y-3">
          <Select label="Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as typeof form.type })}>
            <option value="venue">Venue</option>
            <option value="equipment">Equipment</option>
            <option value="volunteer">Volunteer Group</option>
            <option value="staff">Support Staff</option>
          </Select>
          <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Textarea label="Details" rows={2} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Quantity" type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
            <Input label="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          </div>
          <Input label="Contact Person / Phone" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
          <Select label="Assign Hackathon (optional)" value={form.assignedHackathonId} onChange={(e) => setForm({ ...form, assignedHackathonId: e.target.value })}>
            <option value="">Unassigned</option>
            {data.hackathons.map((h) => (
              <option key={h.id} value={h.id}>{h.title}</option>
            ))}
          </Select>
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void addResource()}>Save Resource</Button>
          </div>
        </div>
      </Modal>

      <OwnerConfirmModal state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 11. ANALYTICS & REPORTS
// ---------------------------------------------------------------------------
interface AnalyticsData {
  hackathons: { id: string; title: string }[];
  summary: {
    totalHackathons: number;
    completionRatePct: number;
    totalRegistrations: number;
    totalTeams: number;
    totalSubmissions: number;
    totalEvaluations: number;
    sponsorRevenueInr: number;
    expensesInr: number;
    netBalanceInr: number;
  };
  eventComparison: { name: string; registrations: number; teams: number; submissions: number; evaluations: number }[];
  financialComparison: { label: string; amount: number }[];
  staffActivityChart: { name: string; actions: number }[];
}

export function OwnerAnalyticsPage() {
  const { notify } = useToast();
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('all');
  const [hackathonId, setHackathonId] = useState('all');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AnalyticsData>(`/owner/analytics?range=${range}&hackathonId=${hackathonId}`);
      setData(res);
    } catch (err) {
      notify('Could not load analytics', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, range, hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async (type: 'hackathons' | 'finance' | 'sponsors') => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/v1/owner/analytics/export?type=${type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `anexa-org-${type}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('CSV exported', `Downloaded anexa-org-${type}.csv.`, 'success');
    } catch (err) {
      notify('Export failed', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Analytics &amp; Reports
          </h1>
          <MetaLine items={['INR financial comparison', 'Formula-safe CSV exports']} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={hackathonId} onChange={(e) => setHackathonId(e.target.value)} className="min-w-[180px]">
            <option value="all">All Hackathons</option>
            {data.hackathons.map((h) => (
              <option key={h.id} value={h.id}>{h.title}</option>
            ))}
          </Select>
          <SegmentedTabs
            value={range}
            onChange={setRange}
            options={[
              { value: '7d', label: '7D' },
              { value: '30d', label: '30D' },
              { value: '90d', label: '90D' },
              { value: 'all', label: 'All' },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => void exportCsv('hackathons')}>
          <Download className="w-3.5 h-3.5" />
          Export Hackathons CSV
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void exportCsv('finance')}>
          <Download className="w-3.5 h-3.5" />
          Export Finance CSV
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void exportCsv('sponsors')}>
          <Download className="w-3.5 h-3.5" />
          Export Sponsors CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <MetricBlock label="Completion Rate" value={`${data.summary.completionRatePct}%`} note={`${data.summary.totalHackathons} event(s)`} />
        <MetricBlock label="Registrations" value={data.summary.totalRegistrations} note={`${data.summary.totalTeams} teams`} />
        <MetricBlock label="Sponsor Revenue" value={formatINR(data.summary.sponsorRevenueInr)} note="Confirmed" />
        <MetricBlock label="Expenses" value={formatINR(data.summary.expensesInr)} note="Approved & paid" />
        <MetricBlock label="Net Balance" value={formatINR(data.summary.netBalanceInr)} note="Sponsors minus expenses" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Event Comparison</h2>
          <div className="h-60 mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.eventComparison} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="registrations" name="Registrations" fill="#3B82F6" radius={[5, 5, 0, 0]} />
                <Bar dataKey="submissions" name="Submissions" fill="#14B8A6" radius={[5, 5, 0, 0]} />
                <Bar dataKey="evaluations" name="Evaluations" fill="#6366F1" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface className="p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Sponsorship vs Expenses (INR)</h2>
          <div className="h-60 mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.financialComparison} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`} />
                <Tooltip formatter={(v: unknown) => formatINR(Number(v))} contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }} />
                <Bar dataKey="amount" name="INR" fill="#14B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      </div>

      <Surface className="p-5">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Staff Activity Count</h2>
        <div className="h-52 mt-3">
          {data.staffActivityChart.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#64748B]">No staff actions recorded in this period.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.staffActivityChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }} />
                <Bar dataKey="actions" name="Actions" fill="#3B82F6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 12. AI ORGANIZATION ASSISTANT
// ---------------------------------------------------------------------------
const QUICK_PROMPTS = [
  'Summarize our organization performance in INR',
  'Identify operational bottlenecks across active events',
  'Review our sponsorship pipeline and pending discounts',
  'List my most urgent pending approvals and tasks',
  'Draft an executive summary report for our leadership team',
];

export function OwnerAIAssistantPage() {
  const { notify } = useToast();
  const [status, setStatus] = useState<{ configured: boolean; notice: string } | null>(null);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void apiRequest<{ configured: boolean; notice: string }>('/owner/ai/status')
      .then(setStatus)
      .catch(() => setStatus({ configured: false, notice: 'Unable to check AI service status.' }));
  }, []);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || sending) return;
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setInput('');
    setSending(true);
    try {
      const res = await apiRequest<{ answer: string; advisoryOnly: boolean }>('/owner/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: q, history: messages.slice(-6) }),
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: res.answer }]);
    } catch (err) {
      const msg = (err as Error).message;
      setMessages((prev) => [...prev, { role: 'assistant', content: `Unable to complete request: ${msg}` }]);
      notify('Assistant error', msg, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          AI Organization Assistant
        </h1>
        <MetaLine items={['Advisory only', 'Grounded strictly in your organization’s INR/IST records']} />
      </div>

      {status && (
        <Surface className={`p-4 text-xs ${status.configured ? 'text-[#0D9488] dark:text-[#2DD4BF]' : 'text-[#B45309] dark:text-[#FBBF24]'}`}>
          {status.notice}
        </Surface>
      )}

      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <Button key={p} variant="secondary" size="sm" onClick={() => void send(p)} disabled={sending}>
            <Sparkles className="w-3.5 h-3.5" />
            {p}
          </Button>
        ))}
      </div>

      <Surface className="p-5 flex flex-col gap-4 min-h-[380px]">
        <div className="flex-1 space-y-3 overflow-y-auto hs-scrollbar max-h-[460px]">
          {messages.length === 0 ? (
            <EmptyState
              title="Ask about your organization"
              description="Query live hackathons, sponsor pipelines, expenses in INR, or pending approvals. AI outputs are advisory and never execute changes automatically."
            />
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-auto max-w-[85%] glass-btn-primary text-white'
                    : 'mr-auto max-w-[90%] glass-subtle text-[#0F172A] dark:text-[#F1F5F9]'
                }`}
              >
                {m.content}
              </div>
            ))
          )}
          {sending && (
            <div className="p-3 rounded-2xl glass-subtle max-w-[200px] text-xs text-[#64748B]">
              Analyzing organization snapshot...
            </div>
          )}
        </div>

        <form
          className="flex gap-2 pt-3 border-t glass-divider"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about events, sponsors, expenses, or approvals..."
            className="flex-1 px-3.5 py-2 text-sm rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
          />
          <Button type="submit" size="sm" disabled={sending || !input.trim()}>
            <Send className="w-3.5 h-3.5" />
            Ask
          </Button>
        </form>
      </Surface>
    </div>
  );
}
