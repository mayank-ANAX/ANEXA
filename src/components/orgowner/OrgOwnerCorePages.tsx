import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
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
  SafeBanner,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import type { OrgOwnerSection, OwnerConfirmState } from './orgOwnerTypes';

export function OwnerConfirmModal({
  state,
  onClose,
}: {
  state: OwnerConfirmState | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!state) return null;
  return (
    <Modal open={Boolean(state)} onClose={onClose} title={state.title} maxWidth="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">{state.message}</p>
        <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={state.danger ? 'danger' : 'primary'}
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await state.onConfirm();
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Processing...' : state.confirmLabel || 'Confirm'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 1. ORGANIZATION OWNER DASHBOARD
// ---------------------------------------------------------------------------
interface OwnerDashboardData {
  range: string;
  organization: { id: string; name: string; verificationStatus: string; plan: string };
  kpis: {
    totalHackathons: number;
    activeHackathons: number;
    upcomingHackathons: number;
    completedHackathons: number;
    totalParticipants: number;
    totalMembers: number;
    staffCount: number;
    sponsorshipRevenueInr: number;
    sponsorshipPipelineInr: number;
    totalExpensesInr: number;
    pendingExpensesInr: number;
    totalBudgetInr: number;
    pendingApprovals: number;
    currentPlanName: string;
    subscriptionStatus: string;
    subscriptionRenewal: string | null;
  };
  registrationTrend: { label: string; registrations: number }[];
  hackathonPerf: { id: string; title: string; status: string; mode: string; startDate: string; registrations: number; teams: number; submissions: number; evaluations: number; maxParticipants: number }[];
  sponsorshipSummary: { confirmedCount: number; negotiatingCount: number; pendingApprovalCount: number; packagesActive: number };
  financialSummary: { name: string; amount: number }[];
  upcomingEvents: { id: string; title: string; status: string; mode: string; startDate: string }[];
  pendingDecisions: { id: string; title: string; category: string; requestedBy: string; amountInr?: number; createdAt: string }[];
  recentActivity: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
  staffActivity: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
  notifications: { id: string; title: string; body: string; createdAt: string }[];
}

export function OwnerDashboardPage({ onNavigate }: { onNavigate: (section: OrgOwnerSection) => void }) {
  const { notify } = useToast();
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [data, setData] = useState<OwnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<OwnerDashboardData>(`/owner/dashboard?range=${range}`);
      setData(res);
    } catch (err) {
      notify('Unable to load dashboard', err instanceof Error ? err.message : 'Please retry.', 'error');
    } finally {
      setLoading(false);
    }
  }, [range, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SkeletonRows count={7} />;
  if (!data) return <EmptyState title="Dashboard unavailable" description="Could not retrieve organization overview." />;

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            {data.organization.name}
          </h1>
          <MetaLine
            items={[
              'Organization Command Center',
              `Plan: ${kpis.currentPlanName}`,
              `Verification: ${data.organization.verificationStatus}`,
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onNavigate('hackathons')}>
          <Plus className="w-3.5 h-3.5" />
          Manage Hackathons
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onNavigate('roles')}>
          Custom Roles
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onNavigate('sponsors')}>
          Sponsor Packages
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onNavigate('approvals')}>
          Approvals ({kpis.pendingApprovals})
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onNavigate('ai')}>
          AI Assistant
        </Button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Total Hackathons" value={kpis.totalHackathons} note={`${kpis.activeHackathons} active · ${kpis.upcomingHackathons} upcoming · ${kpis.completedHackathons} completed`} />
        <MetricBlock label="Total Participants" value={kpis.totalParticipants.toLocaleString('en-IN')} note={`${kpis.totalMembers} org members`} />
        <MetricBlock label="Admins & Staff" value={kpis.staffCount} note="Active owners, admins & organizers" />
        <MetricBlock label="Pending Approvals" value={kpis.pendingApprovals} note="Awaiting Owner sign-off" />
        <MetricBlock label="Sponsorship Revenue" value={formatINR(kpis.sponsorshipRevenueInr)} note={`${formatINR(kpis.sponsorshipPipelineInr)} in pipeline`} />
        <MetricBlock label="Organization Expenses" value={formatINR(kpis.totalExpensesInr)} note={`${formatINR(kpis.pendingExpensesInr)} pending review`} />
        <MetricBlock label="Annual Budget (INR)" value={formatINR(kpis.totalBudgetInr)} note={`${formatINR(Math.max(0, kpis.totalBudgetInr - kpis.totalExpensesInr))} remaining`} />
        <MetricBlock label="Subscription" value={kpis.currentPlanName} note={kpis.subscriptionRenewal ? `Renews ${formatShortDate(kpis.subscriptionRenewal)}` : kpis.subscriptionStatus} />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Registration Trends</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mb-3">Participant registrations recorded across your organization (IST).</p>
          <div className="h-56">
            {data.registrationTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">No registrations in selected period.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.registrationTrend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }} />
                  <Area type="monotone" dataKey="registrations" name="Registrations" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.18} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Surface>

        <Surface className="p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Financial Overview (INR ₹)</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mb-3">Budget allocation vs confirmed sponsorship revenue and expenses.</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.financialSummary} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`} />
                <Tooltip
                  formatter={(v: unknown) => formatINR(Number(v))}
                  contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: 12, fontSize: 12, color: '#F8FAFC' }}
                />
                <Bar dataKey="amount" name="Amount" fill="#14B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      </div>

      {/* Hackathon Performance + Sponsorship Overview */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Surface className="lg:col-span-2 p-5 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Hackathon Performance</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('command-center')}>Command Center</Button>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Event</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium text-right">Regs</th>
                <th className="py-2 px-3 font-medium text-right">Teams</th>
                <th className="py-2 px-3 font-medium text-right">Subs</th>
                <th className="py-2 pl-3 font-medium text-right">Evals</th>
              </tr>
            </thead>
            <tbody className="divide-y glass-divider">
              {data.hackathonPerf.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 pr-3 font-medium text-[#0F172A] dark:text-[#F8FAFC]">{h.title}</td>
                  <td className="py-2.5 px-3"><StatusText status={h.status} /></td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{h.registrations} / {h.maxParticipants}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{h.teams}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{h.submissions}</td>
                  <td className="py-2.5 pl-3 text-right tabular-nums">{h.evaluations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>

        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Sponsorship Overview</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('sponsors')}>Manage</Button>
          </div>
          <div className="divide-y glass-divider text-xs">
            <div className="py-2 flex justify-between"><span className="text-[#475569] dark:text-[#94A3B8]">Confirmed Sponsors</span><span className="font-semibold tabular-nums">{data.sponsorshipSummary.confirmedCount}</span></div>
            <div className="py-2 flex justify-between"><span className="text-[#475569] dark:text-[#94A3B8]">Active Negotiations</span><span className="font-semibold tabular-nums">{data.sponsorshipSummary.negotiatingCount}</span></div>
            <div className="py-2 flex justify-between"><span className="text-[#475569] dark:text-[#94A3B8]">Pending Approvals</span><span className="font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">{data.sponsorshipSummary.pendingApprovalCount}</span></div>
            <div className="py-2 flex justify-between"><span className="text-[#475569] dark:text-[#94A3B8]">Active Packages</span><span className="font-semibold tabular-nums">{data.sponsorshipSummary.packagesActive}</span></div>
          </div>
          <div className="pt-2 border-t glass-divider">
            <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">Upcoming Events</p>
            {data.upcomingEvents.map((ev) => (
              <div key={ev.id} className="flex justify-between items-center py-1 text-xs">
                <span className="truncate pr-2">{ev.title}</span>
                <span className="text-[11px] text-[#64748B] shrink-0 tabular-nums">{formatShortDate(ev.startDate)}</span>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      {/* Pending Decisions + Staff Activity + Notifications */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Pending Decisions</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('approvals')}>View All</Button>
          </div>
          {data.pendingDecisions.length === 0 ? (
            <p className="text-xs text-[#64748B]">All organization decisions are up to date.</p>
          ) : (
            <div className="divide-y glass-divider text-xs">
              {data.pendingDecisions.map((p) => (
                <div key={p.id} className="py-2.5 space-y-0.5">
                  <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{p.title}</p>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    {p.requestedBy} · {p.category.replace(/_/g, ' ')}{p.amountInr ? ` · ${formatINR(p.amountInr)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Staff & Org Activity</h2>
          <div className="divide-y glass-divider text-xs">
            {(data.staffActivity.length ? data.staffActivity : data.recentActivity).slice(0, 6).map((a) => (
              <div key={a.id} className="py-2">
                <p className="text-[#0F172A] dark:text-[#F1F5F9]">{a.details}</p>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">{a.actorName} · {formatDateTime(a.createdAt)}</p>
              </div>
            ))}
          </div>
        </Surface>

        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Important Notifications</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('communications')}>Comms</Button>
          </div>
          {data.notifications.length === 0 ? (
            <p className="text-xs text-[#64748B]">No new notifications for your account.</p>
          ) : (
            <div className="divide-y glass-divider text-xs">
              {data.notifications.map((n) => (
                <div key={n.id} className="py-2.5">
                  <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{n.title}</p>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. ORGANIZATION PROFILE & BRANDING
// ---------------------------------------------------------------------------
interface FullOrg {
  id: string;
  name: string;
  type: string;
  domain: string;
  primaryColor: string;
  description: string;
  website: string;
  logoUrl?: string;
  bannerUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  socialLinks?: { linkedin?: string; twitter?: string; github?: string; instagram?: string; youtube?: string };
  address?: { line1?: string; city?: string; state?: string; pincode?: string; country?: string };
  visibility?: 'public' | 'unlisted' | 'private';
  publicProfileEnabled?: boolean;
  verificationStatus?: string;
  documents?: { id: string; name: string; type: string; status: string; uploadedAt: string }[];
}

export function OwnerProfilePage() {
  const { notify } = useToast();
  const [org, setOrg] = useState<FullOrg | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [docForm, setDocForm] = useState({ name: '', type: 'Institutional Registration' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ organization: FullOrg }>('/owner/profile');
      setOrg(res.organization);
    } catch (err) {
      notify('Load error', err instanceof Error ? err.message : 'Unable to load organization profile.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!org) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ organization: FullOrg }>('/owner/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: org.name,
          description: org.description,
          website: org.website,
          primaryColor: org.primaryColor,
          logoUrl: org.logoUrl || '',
          bannerUrl: org.bannerUrl || '',
          contactEmail: org.contactEmail || '',
          contactPhone: org.contactPhone || '',
          socialLinks: org.socialLinks || {},
          address: org.address || {},
          visibility: org.visibility || 'public',
          publicProfileEnabled: org.publicProfileEnabled ?? true,
        }),
      });
      setOrg(res.organization);
      notify('Profile updated', 'Organization identity and branding saved.', 'success');
    } catch (err) {
      notify('Save failed', err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function uploadVerificationDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docForm.name.trim()) return;
    try {
      await apiRequest('/owner/profile/documents', {
        method: 'POST',
        body: JSON.stringify(docForm),
      });
      setDocForm({ name: '', type: 'Institutional Registration' });
      notify('Verification document submitted', 'Recorded for platform verification review.', 'success');
      await load();
    } catch (err) {
      notify('Submission failed', err instanceof Error ? err.message : 'Unable to add document.', 'error');
    }
  }

  if (loading && !org) return <SkeletonRows count={6} />;
  if (!org) return <EmptyState title="Profile unavailable" description="Could not load organization details." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Organization Profile & Branding</h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Control public identity, branding, contact details, address, and verification documents.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#64748B]">Verification:</span>
          <StatusText status={org.verificationStatus || 'verified'} />
        </div>
      </div>

      <Surface className="overflow-hidden">
        <SafeBanner src={org.bannerUrl} alt={org.name} className="h-36 w-full" />
        <div className="p-5 flex flex-wrap items-center justify-between gap-4 border-t glass-divider">
          <div>
            <p className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">{org.name}</p>
            <MetaLine items={[org.type, org.domain, org.address?.city || 'India']} />
          </div>
          <span className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
            Visibility: <strong className="text-[#0F172A] dark:text-[#F8FAFC] capitalize">{org.visibility || 'public'}</strong>
          </span>
        </div>
      </Surface>

      <form onSubmit={saveProfile} className="grid lg:grid-cols-2 gap-5">
        <Surface className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Identity & Branding</h2>
          <Input label="Organization Name" required value={org.name} onChange={(e) => setOrg({ ...org, name: e.target.value })} />
          <Textarea label="Description" rows={3} value={org.description} onChange={(e) => setOrg({ ...org, description: e.target.value })} />
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Website URL" value={org.website} onChange={(e) => setOrg({ ...org, website: e.target.value })} />
            <Input label="Brand Color (Hex)" value={org.primaryColor} onChange={(e) => setOrg({ ...org, primaryColor: e.target.value })} />
          </div>
          <Input label="Logo URL" placeholder="https://..." value={org.logoUrl || ''} onChange={(e) => setOrg({ ...org, logoUrl: e.target.value })} />
          <Input label="Banner Image URL" placeholder="/src/assets/... or https://..." value={org.bannerUrl || ''} onChange={(e) => setOrg({ ...org, bannerUrl: e.target.value })} />
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <Select label="Organization Visibility" value={org.visibility || 'public'} onChange={(e) => setOrg({ ...org, visibility: e.target.value as FullOrg['visibility'] })}>
              <option value="public">Public (listed on Explore)</option>
              <option value="unlisted">Unlisted (link access)</option>
              <option value="private">Private (members only)</option>
            </Select>
            <label className="flex items-center gap-2 text-xs text-[#0F172A] dark:text-[#E2E8F0] pb-2">
              <input type="checkbox" checked={org.publicProfileEnabled ?? true} onChange={(e) => setOrg({ ...org, publicProfileEnabled: e.target.checked })} />
              Enable public organization profile
            </label>
          </div>
        </Surface>

        <Surface className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Contact, Address & Social Links</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Contact Email" value={org.contactEmail || ''} onChange={(e) => setOrg({ ...org, contactEmail: e.target.value })} />
            <Input label="Contact Phone" placeholder="+91 ..." value={org.contactPhone || ''} onChange={(e) => setOrg({ ...org, contactPhone: e.target.value })} />
          </div>
          <Input label="Address Line" value={org.address?.line1 || ''} onChange={(e) => setOrg({ ...org, address: { ...(org.address || {}), line1: e.target.value } })} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Input label="City" value={org.address?.city || ''} onChange={(e) => setOrg({ ...org, address: { ...(org.address || {}), city: e.target.value } })} />
            <Input label="State" value={org.address?.state || ''} onChange={(e) => setOrg({ ...org, address: { ...(org.address || {}), state: e.target.value } })} />
            <Input label="PIN Code" value={org.address?.pincode || ''} onChange={(e) => setOrg({ ...org, address: { ...(org.address || {}), pincode: e.target.value } })} />
            <Input label="Country" value={org.address?.country || 'India'} onChange={(e) => setOrg({ ...org, address: { ...(org.address || {}), country: e.target.value } })} />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="LinkedIn URL" value={org.socialLinks?.linkedin || ''} onChange={(e) => setOrg({ ...org, socialLinks: { ...(org.socialLinks || {}), linkedin: e.target.value } })} />
            <Input label="X / Twitter URL" value={org.socialLinks?.twitter || ''} onChange={(e) => setOrg({ ...org, socialLinks: { ...(org.socialLinks || {}), twitter: e.target.value } })} />
            <Input label="GitHub URL" value={org.socialLinks?.github || ''} onChange={(e) => setOrg({ ...org, socialLinks: { ...(org.socialLinks || {}), github: e.target.value } })} />
            <Input label="YouTube URL" value={org.socialLinks?.youtube || ''} onChange={(e) => setOrg({ ...org, socialLinks: { ...(org.socialLinks || {}), youtube: e.target.value } })} />
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Profile & Branding'}</Button>
          </div>
        </Surface>
      </form>

      <Surface className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Verification Documents</h2>
        <form onSubmit={uploadVerificationDoc} className="grid sm:grid-cols-3 gap-3 items-end">
          <Input label="Document File / Reference Name" placeholder="e.g. gst-certificate-2026.pdf" value={docForm.name} onChange={(e) => setDocForm({ ...docForm, name: e.target.value })} required />
          <Select label="Document Type" value={docForm.type} onChange={(e) => setDocForm({ ...docForm, type: e.target.value })}>
            <option value="Institutional Registration">Institutional Registration</option>
            <option value="AICTE / UGC Letter">AICTE / UGC Letter</option>
            <option value="GST Certificate">GST Certificate</option>
            <option value="Company Incorporation">Company Incorporation</option>
            <option value="Authorized Signatory ID">Authorized Signatory ID</option>
          </Select>
          <Button type="submit" variant="secondary">Submit Document</Button>
        </form>
        <div className="divide-y glass-divider text-xs">
          {(org.documents || []).map((d) => (
            <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{d.name}</p>
                <p className="text-[11px] text-[#64748B]">{d.type} · Submitted {formatShortDate(d.uploadedAt)}</p>
              </div>
              <StatusText status={d.status} />
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. ADMIN & STAFF MANAGEMENT
// ---------------------------------------------------------------------------
interface StaffMemberRow {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  avatarInitials: string;
  role: string;
  status: string;
  customRoleId: string | null;
  customRoleIds?: string[];
  customRoleName: string | null;
  scopedHackathonIds?: string[];
  permissions: string[];
  responsibilities: string;
  lastLoginAt: string | null;
  activityCount: number;
}

interface StaffInviteRow {
  id: string;
  name: string;
  email: string;
  role: string;
  customRoleId?: string;
  responsibilities: string;
  status: string;
  invitedBy: string;
  createdAt: string;
}

export function OwnerStaffPage() {
  const { notify } = useToast();
  const [staff, setStaff] = useState<StaffMemberRow[]>([]);
  const [invites, setInvites] = useState<StaffInviteRow[]>([]);
  const [roles, setRoles] = useState<{ id: string; name: string }[]>([]);
  const [hackathons, setHackathons] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMemberRow | null>(null);
  const [confirmState, setConfirmState] = useState<OwnerConfirmState | null>(null);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'org_admin', customRoleId: '', responsibilities: '' });
  const [editForm, setEditForm] = useState({
    role: 'org_admin',
    customRoleIds: [] as string[],
    scopedHackathonIds: [] as string[],
    responsibilities: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        staff: StaffMemberRow[];
        invites: StaffInviteRow[];
        roles: { id: string; name: string }[];
        hackathons?: { id: string; title: string }[];
      }>('/owner/staff');
      setStaff(res.staff);
      setInvites(res.invites);
      setRoles(res.roles);
      setHackathons(res.hackathons || []);
    } catch (err) {
      notify('Load error', err instanceof Error ? err.message : 'Unable to fetch staff.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/owner/staff/invite', { method: 'POST', body: JSON.stringify(inviteForm) });
      setInviteOpen(false);
      setInviteForm({ name: '', email: '', role: 'org_admin', customRoleId: '', responsibilities: '' });
      notify('Invitation recorded', 'Pending staff invitation added to your organization.', 'success');
      await load();
    } catch (err) {
      notify('Invite failed', err instanceof Error ? err.message : 'Unable to invite staff.', 'error');
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiRequest(`/owner/staff/${editing.membershipId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: editForm.role,
          customRoleIds: editForm.customRoleIds,
          scopedHackathonIds: editForm.scopedHackathonIds,
          responsibilities: editForm.responsibilities,
        }),
      });
      setEditing(null);
      notify('Permissions updated', 'Delegated roles and hackathon scope take effect immediately.', 'success');
      await load();
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Unable to update staff.', 'error');
    }
  }

  if (loading && !staff.length) return <SkeletonRows count={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Admin & Staff Management</h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Invite administrators, assign custom roles, suspend access, and monitor staff activity.</p>
        </div>
        <Button size="sm" onClick={() => setInviteOpen(true)}>
          <UserPlus className="w-3.5 h-3.5" />
          Invite Admin / Staff
        </Button>
      </div>

      <Surface className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
              <th className="py-3 px-4 font-medium">Staff Member</th>
              <th className="py-3 px-4 font-medium">Role</th>
              <th className="py-3 px-4 font-medium">Custom Role</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Actions Logged</th>
              <th className="py-3 px-4 font-medium text-right">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y glass-divider">
            {staff.map((m) => (
              <tr key={m.membershipId}>
                <td className="py-3 px-4">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.name}</p>
                  <p className="text-[11px] text-[#64748B]">{m.email}</p>
                </td>
                <td className="py-3 px-4">{roleLabel(m.role)}</td>
                <td className="py-3 px-4 text-[#0D9488] dark:text-[#2DD4BF] font-medium">{m.customRoleName || 'Default'}</td>
                <td className="py-3 px-4"><StatusText status={m.status} /></td>
                <td className="py-3 px-4 text-right tabular-nums">{m.activityCount}</td>
                <td className="py-3 px-4 text-right">
                  {m.role !== 'org_owner' ? (
                    <div className="inline-flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditing(m);
                          setEditForm({
                            role: m.role,
                            customRoleIds: m.customRoleIds?.length ? m.customRoleIds : m.customRoleId ? [m.customRoleId] : [],
                            scopedHackathonIds: m.scopedHackathonIds || [],
                            responsibilities: m.responsibilities || '',
                          });
                        }}
                      >
                        Edit Access
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setConfirmState({
                            title: m.status === 'suspended' ? 'Restore staff access' : 'Suspend staff access',
                            message: m.status === 'suspended' ? `Reactivate ${m.name}'s access to your organization?` : `Suspend ${m.name}'s administrative access immediately?`,
                            danger: m.status !== 'suspended',
                            onConfirm: async () => {
                              await apiRequest(`/owner/staff/${m.membershipId}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: m.status === 'suspended' ? 'active' : 'suspended' }),
                              });
                              notify('Access updated', `${m.name} status changed.`, 'success');
                              await load();
                            },
                          })
                        }
                      >
                        {m.status === 'suspended' ? 'Restore' : 'Suspend'}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          setConfirmState({
                            title: 'Remove administrator',
                            message: `Remove ${m.name} from this organization? This action is logged.`,
                            danger: true,
                            confirmLabel: 'Remove',
                            onConfirm: async () => {
                              await apiRequest(`/owner/staff/${m.membershipId}`, { method: 'DELETE' });
                              notify('Staff removed', `${m.name} removed from organization.`, 'success');
                              await load();
                            },
                          })
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#64748B]">Owner (protected)</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Pending Invitations ({invites.length})</h2>
        {invites.length === 0 ? (
          <p className="text-xs text-[#64748B]">No pending staff invitations.</p>
        ) : (
          <div className="divide-y glass-divider text-xs">
            {invites.map((inv) => (
              <div key={inv.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{inv.name} · {inv.email}</p>
                  <p className="text-[11px] text-[#64748B]">Role: {roleLabel(inv.role)} · Invited {formatShortDate(inv.createdAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={inv.status} />
                  {inv.status === 'pending' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await apiRequest(`/owner/invites/${inv.id}`, { method: 'DELETE' });
                        notify('Invitation revoked', inv.email, 'info');
                        await load();
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Surface>

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite Administrator or Staff">
        <form onSubmit={sendInvite} className="space-y-3">
          <Input label="Full Name" required value={inviteForm.name} onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })} />
          <Input label="Email Address" type="email" required value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
          <div className="grid sm:grid-cols-2 gap-3">
            <Select label="Base Role" value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}>
              <option value="org_admin">Organization Admin</option>
              <option value="organizer">Event Organizer</option>
              <option value="judge">Judge</option>
              <option value="mentor">Mentor</option>
            </Select>
            <Select label="Custom Permission Role" value={inviteForm.customRoleId} onChange={(e) => setInviteForm({ ...inviteForm, customRoleId: e.target.value })}>
              <option value="">None (base permissions)</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </Select>
          </div>
          <Textarea label="Responsibilities" rows={2} value={inviteForm.responsibilities} onChange={(e) => setInviteForm({ ...inviteForm, responsibilities: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="submit">Send Invite</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit Access: ${editing?.name || ''}`}>
        <form onSubmit={saveEdit} className="space-y-3">
          <Select label="Base Role" value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}>
            <option value="org_admin">Organization Admin</option>
            <option value="organizer">Event Organizer</option>
            <option value="judge">Judge</option>
            <option value="mentor">Mentor</option>
          </Select>
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">Assigned Custom Roles (Multi-Role)</p>
            <div className="grid sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto hs-scrollbar pr-1">
              {roles.map((r) => {
                const checked = editForm.customRoleIds.includes(r.id);
                return (
                  <label key={r.id} className="flex items-center gap-2 p-2 rounded-xl glass-subtle text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setEditForm((prev) => ({
                          ...prev,
                          customRoleIds: checked
                            ? prev.customRoleIds.filter((id) => id !== r.id)
                            : [...prev.customRoleIds, r.id],
                        }))
                      }
                    />
                    <span className="truncate">{r.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          {hackathons.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">Hackathon Scope (leave empty for org-wide)</p>
              <div className="space-y-1.5 max-h-32 overflow-y-auto hs-scrollbar pr-1">
                {hackathons.map((h) => {
                  const checked = editForm.scopedHackathonIds.includes(h.id);
                  return (
                    <label key={h.id} className="flex items-center gap-2 p-2 rounded-xl glass-subtle text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditForm((prev) => ({
                            ...prev,
                            scopedHackathonIds: checked
                              ? prev.scopedHackathonIds.filter((id) => id !== h.id)
                              : [...prev.scopedHackathonIds, h.id],
                          }))
                        }
                      />
                      <span className="truncate">{h.title}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <Textarea label="Delegated Responsibilities" rows={2} value={editForm.responsibilities} onChange={(e) => setEditForm({ ...editForm, responsibilities: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save Permissions</Button>
          </div>
        </form>
      </Modal>

      <OwnerConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. CUSTOM ROLES & PERMISSIONS BUILDER
// ---------------------------------------------------------------------------
interface CustomRoleRow {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  isTemplate: boolean;
  assignedUsers: { membershipId: string; userId: string; name: string; email: string; role: string }[];
}

interface PermCategory {
  id: string;
  name: string;
  permissions: { key: string; label: string; description: string }[];
}

export function OwnerRolesPage() {
  const { notify } = useToast();
  const [roles, setRoles] = useState<CustomRoleRow[]>([]);
  const [categories, setCategories] = useState<PermCategory[]>([]);
  const [templates, setTemplates] = useState<{ id: string; name: string; description: string; permissions: string[] }[]>([]);
  const [staff, setStaff] = useState<{ membershipId: string; name: string; email: string; role: string; customRoleId: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<CustomRoleRow | null>(null);
  const [form, setForm] = useState({ name: '', description: '', permissions: [] as string[] });
  const [assignRole, setAssignRole] = useState<CustomRoleRow | null>(null);
  const [assignMembershipId, setAssignMembershipId] = useState('');
  const [confirmState, setConfirmState] = useState<OwnerConfirmState | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        roles: CustomRoleRow[];
        categories: PermCategory[];
        templates: typeof templates;
        assignableStaff: typeof staff;
      }>('/owner/roles');
      setRoles(res.roles);
      setCategories(res.categories);
      setTemplates(res.templates);
      setStaff(res.assignableStaff);
    } catch (err) {
      notify('Owner permission required', err instanceof Error ? err.message : 'Unable to load roles.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  function togglePerm(key: string) {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(key)
        ? prev.permissions.filter((p) => p !== key)
        : [...prev.permissions, key],
    }));
  }

  function applyTemplate(tpl: { name: string; description: string; permissions: string[] }) {
    setEditingRole(null);
    setForm({ name: tpl.name, description: tpl.description, permissions: [...tpl.permissions] });
    setBuilderOpen(true);
  }

  async function saveRole(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingRole) {
        await apiRequest(`/owner/roles/${editingRole.id}`, { method: 'PATCH', body: JSON.stringify(form) });
        notify('Role updated', `${form.name} permissions saved.`, 'success');
      } else {
        await apiRequest('/owner/roles', { method: 'POST', body: JSON.stringify(form) });
        notify('Custom role created', `${form.name} added to your organization.`, 'success');
      }
      setBuilderOpen(false);
      await load();
    } catch (err) {
      notify('Save failed', err instanceof Error ? err.message : 'Unable to save role.', 'error');
    }
  }

  if (loading && !roles.length) return <SkeletonRows count={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Custom Roles & Permissions</h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Owner-only permission builder enforced on every backend route. Admins cannot elevate their own privileges.</p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditingRole(null);
            setForm({ name: '', description: '', permissions: [] });
            setBuilderOpen(true);
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          Create Custom Role
        </Button>
      </div>

      {/* Default Role Templates */}
      <Surface className="p-4 space-y-2.5">
        <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Start from a Default Administrative Template</p>
        <div className="flex flex-wrap gap-2">
          {templates.map((tpl) => (
            <Button key={tpl.id} size="sm" variant="secondary" onClick={() => applyTemplate(tpl)}>
              <ShieldCheck className="w-3.5 h-3.5 text-[#14B8A6]" />
              {tpl.name}
            </Button>
          ))}
        </div>
      </Surface>

      {/* Existing Roles */}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {roles.map((r) => (
          <Surface key={r.id} className="p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</h3>
                  <p className="text-[11px] text-[#64748B]">{r.isTemplate ? 'Template Role' : 'Custom Role'} · {r.permissions.length} permissions</p>
                </div>
              </div>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{r.description}</p>
              <div className="pt-2 border-t glass-divider text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">Assigned ({r.assignedUsers.length}): </span>
                {r.assignedUsers.length ? r.assignedUsers.map((u) => u.name).join(', ') : 'None yet'}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t glass-divider">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setEditingRole(r);
                  setForm({ name: r.name, description: r.description, permissions: [...r.permissions] });
                  setBuilderOpen(true);
                }}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setAssignRole(r);
                  setAssignMembershipId(staff[0]?.membershipId || '');
                }}
              >
                Assign Staff
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() =>
                  setConfirmState({
                    title: 'Revoke role',
                    message: `Revoke "${r.name}" and remove it from assigned staff members?`,
                    danger: true,
                    confirmLabel: 'Revoke',
                    onConfirm: async () => {
                      await apiRequest(`/owner/roles/${r.id}`, { method: 'DELETE' });
                      notify('Role revoked', r.name, 'info');
                      await load();
                    },
                  })
                }
              >
                Revoke
              </Button>
            </div>
          </Surface>
        ))}
      </div>

      {/* Role Builder Modal */}
      <Modal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title={editingRole ? `Edit Role: ${editingRole.name}` : 'Create Custom Administrative Role'}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={saveRole} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Role Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="text-xs text-[#475569] dark:text-[#94A3B8] flex items-end pb-2">
              <CheckCircle2 className="w-4 h-4 text-[#14B8A6] mr-1.5" />
              {form.permissions.length} permission(s) selected across 9 categories
            </div>
          </div>
          <Textarea label="Role Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="grid md:grid-cols-2 gap-3 max-h-[45vh] overflow-y-auto hs-scrollbar pr-1">
            {categories.map((cat) => (
              <div key={cat.id} className="p-3 rounded-xl glass-subtle space-y-2">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{cat.name}</p>
                <div className="space-y-1.5">
                  {cat.permissions.map((perm) => (
                    <label key={perm.key} className="flex items-start gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={form.permissions.includes(perm.key)}
                        onChange={() => togglePerm(perm.key)}
                      />
                      <span>
                        <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">{perm.label}</span>
                        <span className="block text-[11px] text-[#64748B]">{perm.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t glass-divider">
            <Button type="button" variant="secondary" onClick={() => setBuilderOpen(false)}>Cancel</Button>
            <Button type="submit">{editingRole ? 'Save Role Changes' : 'Save Custom Role'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(assignRole)} onClose={() => setAssignRole(null)} title={`Assign Role: ${assignRole?.name || ''}`} maxWidth="max-w-md">
        <div className="space-y-4">
          <Select label="Select Admin / Organizer" value={assignMembershipId} onChange={(e) => setAssignMembershipId(e.target.value)}>
            {staff.map((s) => (
              <option key={s.membershipId} value={s.membershipId}>
                {s.name} ({roleLabel(s.role)})
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAssignRole(null)}>Cancel</Button>
            <Button
              disabled={!assignMembershipId}
              onClick={async () => {
                if (!assignRole) return;
                await apiRequest(`/owner/roles/${assignRole.id}/assign`, {
                  method: 'POST',
                  body: JSON.stringify({ membershipId: assignMembershipId }),
                });
                notify('Role assigned', `${assignRole.name} assigned successfully.`, 'success');
                setAssignRole(null);
                await load();
              }}
            >
              Assign Role
            </Button>
          </div>
        </div>
      </Modal>

      <OwnerConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. MEMBER MANAGEMENT
// ---------------------------------------------------------------------------
interface MemberRow {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  customRoleName: string | null;
  status: string;
  registrationsCount: number;
  skills: string[];
  createdAt: string;
}

export function OwnerMembersPage() {
  const { notify } = useToast();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ members: MemberRow[] }>('/owner/members');
      setMembers(res.members);
    } catch (err) {
      notify('Load error', err instanceof Error ? err.message : 'Unable to fetch members.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = members.filter((m) =>
    `${m.name} ${m.email} ${m.role} ${m.customRoleName || ''}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  if (loading && !members.length) return <SkeletonRows count={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Member Management</h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Directory of all participants, team leaders, mentors, judges, sponsors, and staff in your organization.</p>
        </div>
        <div className="w-full sm:w-64">
          <Input placeholder="Search members..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      <Surface className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
              <th className="py-3 px-4 font-medium">Member</th>
              <th className="py-3 px-4 font-medium">Role</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Events Joined</th>
              <th className="py-3 px-4 font-medium">Joined</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y glass-divider">
            {filtered.map((m) => (
              <tr key={m.membershipId}>
                <td className="py-3 px-4">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.name}</p>
                  <p className="text-[11px] text-[#64748B]">{m.email}</p>
                </td>
                <td className="py-3 px-4">
                  <span>{roleLabel(m.role)}</span>
                  {m.customRoleName && <span className="block text-[11px] text-[#0D9488] dark:text-[#2DD4BF]">{m.customRoleName}</span>}
                </td>
                <td className="py-3 px-4"><StatusText status={m.status} /></td>
                <td className="py-3 px-4 text-right tabular-nums">{m.registrationsCount}</td>
                <td className="py-3 px-4 text-[#64748B] tabular-nums">{formatShortDate(m.createdAt)}</td>
                <td className="py-3 px-4 text-right">
                  {m.role !== 'org_owner' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const next = m.status === 'suspended' ? 'active' : 'suspended';
                        await apiRequest(`/owner/members/${m.membershipId}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
                        notify('Member updated', `${m.name} is now ${next}.`, 'success');
                        await load();
                      }}
                    >
                      {m.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                    </Button>
                  ) : (
                    <span className="text-[11px] text-[#64748B]">Owner</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </div>
  );
}
