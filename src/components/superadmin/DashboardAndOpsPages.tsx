import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Check,
  FileText,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  UserCheck,
  Users,
} from 'lucide-react';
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
import { io } from 'socket.io-client';
import { apiRequest, formatDateTime, formatINR, formatShortDate, getAuthToken, roleLabel } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { SaHackathonRow, SaOrgRow, SaUserRow, SuperAdminSection } from './saTypes';
import {
  SaButton,
  SaCard,
  SaConfirmModal,
  SaDrawer,
  SaEmpty,
  SaInput,
  SaLoading,
  SaMetric,
  SaPageHeader,
  SaSelect,
  SaStatus,
  SaTabs,
  SaTextarea,
} from './saUi';

// 1. DASHBOARD
interface DashboardResponse {
  range: string;
  kpis: {
    totalUsers: number;
    newUsersInRange: number;
    totalOrganizations: number;
    verifiedOrganizations: number;
    pendingVerifications: number;
    totalHackathons: number;
    activeHackathons: number;
    upcomingHackathons: number;
    totalParticipants: number;
    activeSubscriptions: number;
    mrrEstimateInr: number;
    openSupportTickets: number;
    openSecurityAlerts: number;
  };
  growthSeries: { label: string; users: number; organizations: number; hackathons: number }[];
  planDistribution: { name: string; count: number }[];
  recentActivities: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
  pendingOrganizations: { id: string; name: string; type: string; domain: string; createdAt: string }[];
  openTickets: { id: string; ticketNumber: string; subject: string; priority: string; status: string }[];
  securityAlerts: { id: string; severity: string; title: string; detail: string; createdAt: string }[];
  systemHealth: {
    apiStatus: string;
    realtimeSocket: string;
    geminiConfigured: boolean;
    paymentProviderConfigured: boolean;
    emailProviderConfigured: boolean;
    maintenanceMode: boolean;
    uptimeSeconds: number;
    recentApiErrors: number;
  };
}

export function DashboardPage({ onNavigate }: { onNavigate: (section: SuperAdminSection) => void }) {
  const { notify } = useToast();
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardResponse>(`/superadmin/dashboard?range=${range}`);
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [range, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <SaLoading />;
  if (!data) return <SaEmpty title="Dashboard unavailable" description="Could not retrieve platform metrics." />;

  const { kpis, systemHealth } = data;
  const uptimeHours = (systemHealth.uptimeSeconds / 3600).toFixed(1);

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Platform Overview"
        description="Consolidated governance, growth, verification queues, and live operational health across all organizations."
        actions={
          <>
            <SaTabs
              value={range}
              onChange={setRange}
              options={[
                { value: '7d', label: '7D' },
                { value: '30d', label: '30D' },
                { value: '90d', label: '90D' },
                { value: 'all', label: 'All' },
              ]}
            />
            <SaButton variant="secondary" size="sm" onClick={() => void load()}>
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </SaButton>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SaMetric label="Total Users" value={kpis.totalUsers} note={`${kpis.newUsersInRange} in selected range`} />
        <SaMetric
          label="Organizations"
          value={kpis.totalOrganizations}
          note={`${kpis.verifiedOrganizations} verified · ${kpis.pendingVerifications} pending`}
          tone={kpis.pendingVerifications > 0 ? 'amber' : 'teal'}
        />
        <SaMetric label="Hackathons" value={kpis.totalHackathons} note={`${kpis.activeHackathons} active · ${kpis.upcomingHackathons} upcoming`} tone="blue" />
        <SaMetric label="Total Participants" value={kpis.totalParticipants} note={`${kpis.activeSubscriptions} active subscriptions`} />
        <SaMetric label="Est. MRR (Ledger)" value={formatINR(kpis.mrrEstimateInr)} note={systemHealth.paymentProviderConfigured ? 'Razorpay linked (INR)' : 'Demo ledger (INR)'} />
        <SaMetric label="Open Support Tickets" value={kpis.openSupportTickets} note="Across support & disputes" tone={kpis.openSupportTickets > 0 ? 'amber' : 'teal'} />
        <SaMetric label="Security & Trust Alerts" value={kpis.openSecurityAlerts} note="Failed logins & open cases" tone={kpis.openSecurityAlerts > 0 ? 'coral' : 'teal'} />
        <SaMetric label="Server Uptime" value={`${uptimeHours}h`} note={`${systemHealth.recentApiErrors} recent 4xx/5xx logs`} tone="teal" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <SaCard className="lg:col-span-2 p-4">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Platform Growth</h2>
          <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] mb-3">Cumulative accounts, organizations, and hackathons derived from stored timestamps.</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.growthSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" strokeOpacity={0.5} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#101828', borderColor: '#26354B', borderRadius: 6, fontSize: 12, color: '#F8FAFC' }} />
                <Area type="monotone" dataKey="users" name="Users" stroke="#3B82F6" fill="#3B82F6" fillOpacity={0.14} strokeWidth={2} />
                <Area type="monotone" dataKey="organizations" name="Orgs" stroke="#14B8A6" fill="#14B8A6" fillOpacity={0.12} strokeWidth={2} />
                <Area type="monotone" dataKey="hackathons" name="Events" stroke="#3949AB" fill="#3949AB" fillOpacity={0.08} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SaCard>

        <SaCard className="p-4">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Subscription Distribution</h2>
          <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] mb-3">Active non-cancelled org plans</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.planDistribution} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" strokeOpacity={0.5} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#101828', borderColor: '#26354B', borderRadius: 6, fontSize: 12, color: '#F8FAFC' }} />
                <Bar dataKey="count" name="Organizations" fill="#3949AB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SaCard>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <SaCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Pending Verifications</h2>
            <SaButton variant="ghost" size="sm" onClick={() => onNavigate('organizations')}>Review</SaButton>
          </div>
          {data.pendingOrganizations.length === 0 ? (
            <p className="text-xs text-[#667085]">No pending organization requests.</p>
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.pendingOrganizations.map((org) => (
                <div key={org.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#101828] dark:text-[#F8FAFC] truncate">{org.name}</p>
                    <p className="text-[11px] text-[#667085] truncate">{org.type} · {org.domain}</p>
                  </div>
                  <SaStatus status="pending" />
                </div>
              ))}
            </div>
          )}
        </SaCard>

        <SaCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Open Support Tickets</h2>
            <SaButton variant="ghost" size="sm" onClick={() => onNavigate('support')}>Open Desk</SaButton>
          </div>
          {data.openTickets.length === 0 ? (
            <p className="text-xs text-[#667085]">Support queue is clear.</p>
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.openTickets.map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#101828] dark:text-[#F8FAFC] truncate">{t.subject}</p>
                    <p className="text-[11px] text-[#667085] tabular-nums">{t.ticketNumber}</p>
                  </div>
                  <SaStatus status={t.priority} />
                </div>
              ))}
            </div>
          )}
        </SaCard>

        <SaCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">System Health</h2>
            <SaButton variant="ghost" size="sm" onClick={() => onNavigate('developer')}>Integrations</SaButton>
          </div>
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B] text-xs">
            {[
              ['Core API', systemHealth.apiStatus],
              ['Realtime Socket.IO', systemHealth.realtimeSocket],
              ['Gemini AI API', systemHealth.geminiConfigured ? 'active' : 'missing'],
              ['Razorpay Payments', systemHealth.paymentProviderConfigured ? 'active' : 'not configured'],
              ['SMTP Email Relay', systemHealth.emailProviderConfigured ? 'active' : 'not configured'],
              ['Maintenance Mode', systemHealth.maintenanceMode ? 'enabled' : 'clear'],
            ].map(([label, state]) => (
              <div key={label} className="py-2 flex items-center justify-between">
                <span className="text-[#475569] dark:text-[#CBD5E1]">{label}</span>
                <span className={`font-semibold ${['active', 'operational', 'clear'].includes(state) ? 'text-[#047857] dark:text-[#10B981]' : state === 'enabled' ? 'text-[#DC2626] dark:text-[#F97373]' : 'text-[#B45309] dark:text-[#F59E0B]'}`}>
                  {state.replace(/\b\w/g, (c) => c.toUpperCase())}
                </span>
              </div>
            ))}
          </div>
        </SaCard>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <SaCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Security & Trust Alerts</h2>
            <SaButton variant="ghost" size="sm" onClick={() => onNavigate('security')}>Security Center</SaButton>
          </div>
          {data.securityAlerts.length === 0 ? (
            <p className="text-xs text-[#667085]">No open security or integrity alerts.</p>
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.securityAlerts.map((a) => (
                <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#101828] dark:text-[#F8FAFC]">{a.title}</p>
                    <p className="text-[11px] text-[#667085] mt-0.5 line-clamp-2">{a.detail}</p>
                  </div>
                  <SaStatus status={a.severity} />
                </div>
              ))}
            </div>
          )}
        </SaCard>

        <SaCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Recent Platform Activity</h2>
            <SaButton variant="ghost" size="sm" onClick={() => onNavigate('security')}>Full Audit Log</SaButton>
          </div>
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {data.recentActivities.slice(0, 7).map((act) => (
              <div key={act.id} className="py-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#101828] dark:text-[#F8FAFC]">{act.details}</p>
                  <p className="text-[11px] text-[#667085]">{act.actorName} · {act.action}</p>
                </div>
                <span className="text-[11px] text-[#667085] whitespace-nowrap tabular-nums">{formatDateTime(act.createdAt)}</span>
              </div>
            ))}
          </div>
        </SaCard>
      </div>
    </div>
  );
}

// 2. ORGANIZATION MANAGEMENT
interface OrgDetailResponse {
  organization: SaOrgRow;
  members: { membershipId: string; userId: string; name: string; email: string; role: string; status: string }[];
  hackathons: { id: string; title: string; status: string; mode: string; prizePool: string }[];
  subscription: { id: string; planName: string; status: string; billingCycle: string; amountInr: number; currentPeriodEnd: string } | null;
  activity: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
  riskAlerts: { id: string; caseNumber: string; severity: string; summary: string; status: string }[];
}

export function OrganizationsPage({ focusId }: { focusId?: string }) {
  const { notify } = useToast();
  const [orgs, setOrgs] = useState<SaOrgRow[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [detail, setDetail] = useState<OrgDetailResponse | null>(null);
  const [noteText, setNoteText] = useState('');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [editDraft, setEditDraft] = useState({ name: '', domain: '', website: '', description: '', riskLevel: 'low', healthScore: 80 });
  const [suspendTarget, setSuspendTarget] = useState<SaOrgRow | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [orgRes, userRes] = await Promise.all([
        apiRequest<{ organizations: SaOrgRow[] }>('/superadmin/organizations'),
        apiRequest<{ users: SaUserRow[] }>('/superadmin/users'),
      ]);
      setOrgs(orgRes.organizations);
      setUsers(userRes.users.map((u) => ({ id: u.id, name: u.name, email: u.email })));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load organizations.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const openOrg = useCallback(async (orgId: string) => {
    try {
      const res = await apiRequest<OrgDetailResponse>(`/superadmin/organizations/${orgId}`);
      setDetail(res);
      setEditDraft({
        name: res.organization.name,
        domain: res.organization.domain,
        website: res.organization.website,
        description: res.organization.description,
        riskLevel: res.organization.riskLevel || 'low',
        healthScore: res.organization.healthScore ?? 85,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load organization details.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (focusId) void openOrg(focusId);
  }, [focusId, openOrg]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orgs.filter((o) => {
      if (statusFilter === 'pending' && o.verificationStatus !== 'pending') return false;
      if (statusFilter === 'verified' && o.verificationStatus !== 'verified') return false;
      if (statusFilter === 'suspended' && !o.suspended) return false;
      if (statusFilter === 'high_risk' && o.riskLevel !== 'high') return false;
      return !q || `${o.name} ${o.domain} ${o.type}`.toLowerCase().includes(q);
    });
  }, [orgs, query, statusFilter]);

  async function patchOrg(orgId: string, body: Record<string, unknown>, message: string) {
    try {
      await apiRequest(`/superadmin/organizations/${orgId}`, { method: 'PATCH', body: JSON.stringify(body) });
      notify(message, 'success');
      await loadList();
      if (detail?.organization.id === orgId) await openOrg(orgId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  async function addNote() {
    if (!detail || !noteText.trim()) return;
    try {
      await apiRequest(`/superadmin/organizations/${detail.organization.id}/notes`, { method: 'POST', body: JSON.stringify({ text: noteText.trim() }) });
      setNoteText('');
      notify('Internal note saved.', 'success');
      await openOrg(detail.organization.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save note.', 'error');
    }
  }

  async function reviewDocument(docId: string, status: 'verified' | 'rejected') {
    if (!detail) return;
    try {
      await apiRequest(`/superadmin/organizations/${detail.organization.id}/documents/${docId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Document marked ${status}.`, 'success');
      await openOrg(detail.organization.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Document review failed.', 'error');
    }
  }

  async function updateOwner(userId: string, action: 'assign' | 'remove') {
    if (!detail || !userId) return;
    try {
      await apiRequest(`/superadmin/organizations/${detail.organization.id}/owners`, { method: 'POST', body: JSON.stringify({ userId, action }) });
      notify(action === 'assign' ? 'Owner assigned.' : 'Owner role removed.', 'success');
      setOwnerUserId('');
      await Promise.all([loadList(), openOrg(detail.organization.id)]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Owner update failed.', 'error');
    }
  }

  if (loading && orgs.length === 0) return <SaLoading />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Organization Management"
        description="Verify tenants, review uploaded documents, assign owners, monitor health and risk levels, and manage suspensions."
        actions={<SaButton variant="secondary" size="sm" onClick={() => void loadList()}><RefreshCw className="w-3.5 h-3.5" />Refresh</SaButton>}
      />

      <SaCard className="p-3 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, domain, or type..." className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#0B1120] border border-[#D0D5DD] dark:border-[#26354B] text-[#101828] dark:text-[#F8FAFC]" />
        </div>
        <SaTabs
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: `All (${orgs.length})` },
            { value: 'pending', label: 'Pending' },
            { value: 'verified', label: 'Verified' },
            { value: 'suspended', label: 'Suspended' },
            { value: 'high_risk', label: 'High Risk' },
          ]}
        />
      </SaCard>

      <SaCard className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
              <th className="py-3 px-4 font-medium">Organization</th>
              <th className="py-3 px-4 font-medium">Verification</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Health / Risk</th>
              <th className="py-3 px-4 font-medium">Plan</th>
              <th className="py-3 px-4 font-medium text-right">Members</th>
              <th className="py-3 px-4 font-medium text-right">Events</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {filtered.map((org) => (
              <tr key={org.id} className="hover:bg-[#F7F8FC] dark:hover:bg-[#17243B]/60">
                <td className="py-3 px-4">
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">{org.name}</p>
                  <p className="text-[11px] text-[#667085]">{org.type} · {org.domain}</p>
                </td>
                <td className="py-3 px-4"><SaStatus status={org.verificationStatus || 'verified'} /></td>
                <td className="py-3 px-4"><SaStatus status={org.suspended ? 'suspended' : 'active'} /></td>
                <td className="py-3 px-4 tabular-nums">
                  <span className="font-medium">{org.healthScore ?? 85}</span><span className="text-[#667085]">/100 · </span>
                  <SaStatus status={org.riskLevel || 'low'} />
                </td>
                <td className="py-3 px-4 text-[#475569] dark:text-[#CBD5E1]">{org.subscription?.planName || org.plan}</td>
                <td className="py-3 px-4 text-right tabular-nums">{org.memberCount}</td>
                <td className="py-3 px-4 text-right tabular-nums">{org.hackathonCount}</td>
                <td className="py-3 px-4 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <SaButton size="sm" variant="secondary" onClick={() => void openOrg(org.id)}>Inspect</SaButton>
                    {org.verificationStatus === 'pending' && (
                      <SaButton size="sm" variant="primary" onClick={() => void patchOrg(org.id, { verificationStatus: 'verified' }, `${org.name} verified.`)}>Approve</SaButton>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SaCard>

      <SaDrawer open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.organization.name || 'Organization'} subtitle={detail ? `${detail.organization.type} · ${detail.organization.domain}` : undefined}>
        {detail && (
          <div className="space-y-6 text-xs">
            <div className="flex flex-wrap gap-2">
              <SaButton size="sm" variant="primary" onClick={() => void patchOrg(detail.organization.id, { verificationStatus: 'verified', verificationNote: 'Approved by Super Admin' }, 'Organization approved.')}><Check className="w-3.5 h-3.5" />Approve Verification</SaButton>
              <SaButton size="sm" variant="secondary" onClick={() => void patchOrg(detail.organization.id, { verificationStatus: 'rejected', verificationNote: 'Pending documentation.' }, 'Organization rejected.')}>Reject</SaButton>
              <SaButton size="sm" variant={detail.organization.suspended ? 'secondary' : 'danger'} onClick={() => setSuspendTarget(detail.organization)}>{detail.organization.suspended ? 'Reactivate Tenant' : 'Suspend Tenant'}</SaButton>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 p-4 rounded-lg bg-[#F7F8FC] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#26354B]">
              <SaInput label="Name" value={editDraft.name} onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })} />
              <SaInput label="Domain" value={editDraft.domain} onChange={(e) => setEditDraft({ ...editDraft, domain: e.target.value })} />
              <SaInput label="Website" value={editDraft.website} onChange={(e) => setEditDraft({ ...editDraft, website: e.target.value })} />
              <SaSelect label="Risk Level" value={editDraft.riskLevel} onChange={(e) => setEditDraft({ ...editDraft, riskLevel: e.target.value })}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </SaSelect>
              <SaInput label="Health Score (0-100)" type="number" min={0} max={100} value={editDraft.healthScore} onChange={(e) => setEditDraft({ ...editDraft, healthScore: Number(e.target.value) })} />
              <div className="sm:col-span-2"><SaTextarea label="Description" rows={2} value={editDraft.description} onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })} /></div>
              <div className="sm:col-span-2 flex justify-end"><SaButton size="sm" variant="navy" onClick={() => void patchOrg(detail.organization.id, editDraft, 'Organization profile updated.')}>Save Profile Changes</SaButton></div>
            </div>

            <section className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[#667085] flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Verification Documents</h4>
              {(detail.organization.documents || []).map((doc) => (
                <div key={doc.id} className="p-3 rounded border border-[#E5E7EB] dark:border-[#26354B] flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">{doc.name}</p>
                    <p className="text-[11px] text-[#667085]">{doc.type} · {formatShortDate(doc.uploadedAt)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <SaStatus status={doc.status} />
                    {doc.status !== 'verified' && <SaButton size="sm" variant="secondary" onClick={() => void reviewDocument(doc.id, 'verified')}>Verify</SaButton>}
                    {doc.status !== 'rejected' && <SaButton size="sm" variant="ghost" onClick={() => void reviewDocument(doc.id, 'rejected')}>Reject</SaButton>}
                  </div>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[#667085] flex items-center gap-1.5"><UserCheck className="w-3.5 h-3.5" /> Owners & Members ({detail.members.length})</h4>
              <div className="flex gap-2">
                <div className="flex-1">
                  <SaSelect value={ownerUserId} onChange={(e) => setOwnerUserId(e.target.value)}>
                    <option value="">Select user to assign as owner...</option>
                    {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
                  </SaSelect>
                </div>
                <SaButton size="sm" variant="primary" disabled={!ownerUserId} onClick={() => void updateOwner(ownerUserId, 'assign')}>Assign Owner</SaButton>
              </div>
              <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B] border border-[#E5E7EB] dark:border-[#26354B] rounded-md">
                {detail.members.slice(0, 12).map((m) => (
                  <div key={m.membershipId} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{m.name}</p>
                      <p className="text-[11px] text-[#667085] truncate">{m.email}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span>{roleLabel(m.role)}</span>
                      {m.role === 'org_owner' && <SaButton size="sm" variant="ghost" onClick={() => void updateOwner(m.userId, 'remove')}>Demote</SaButton>}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[#667085]">Internal Admin Notes</h4>
              <div className="flex gap-2">
                <div className="flex-1"><SaInput placeholder="Add internal review note..." value={noteText} onChange={(e) => setNoteText(e.target.value)} /></div>
                <SaButton size="sm" variant="secondary" onClick={() => void addNote()}>Add Note</SaButton>
              </div>
              {(detail.organization.adminNotes || []).map((n) => (
                <div key={n.id} className="p-2.5 rounded bg-[#F7F8FC] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#26354B]">
                  <p>{n.text}</p>
                  <p className="text-[11px] text-[#667085] mt-1">{n.author} · {formatDateTime(n.createdAt)}</p>
                </div>
              ))}
            </section>
          </div>
        )}
      </SaDrawer>

      <SaConfirmModal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={suspendTarget?.suspended ? 'Reactivate Organization' : 'Suspend Organization'}
        message={suspendTarget?.suspended ? `Restore workspace access for ${suspendTarget.name}?` : `Suspend ${suspendTarget?.name}? This action is logged in the audit trail.`}
        confirmLabel={suspendTarget?.suspended ? 'Reactivate' : 'Suspend'}
        danger={!suspendTarget?.suspended}
        onConfirm={() => suspendTarget ? patchOrg(suspendTarget.id, { suspended: !suspendTarget.suspended }, suspendTarget.suspended ? 'Organization reactivated.' : 'Organization suspended.') : Promise.resolve()}
      />
    </div>
  );
}

// 3. USER MANAGEMENT
interface UserDetailResponse {
  user: SaUserRow;
  memberships: { id: string; organizationId: string; organizationName: string; role: string; status: string }[];
  loginHistory: { id: string; status: string; ipAddress: string; reason?: string; createdAt: string }[];
  activity: { id: string; action: string; details: string; createdAt: string }[];
  reports: { id: string; ticketNumber: string; subject: string; status: string }[];
}

export function UsersPage({ focusId }: { focusId?: string }) {
  const { user: currentUser } = useAuth();
  const { notify } = useToast();
  const [users, setUsers] = useState<SaUserRow[]>([]);
  const [orgs, setOrgs] = useState<SaOrgRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [detail, setDetail] = useState<UserDetailResponse | null>(null);
  const [bulkAction, setBulkAction] = useState<'verify' | 'suspend' | 'reactivate' | null>(null);
  const [roleOrgId, setRoleOrgId] = useState('');
  const [roleValue, setRoleValue] = useState('org_admin');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, oRes] = await Promise.all([
        apiRequest<{ users: SaUserRow[] }>('/superadmin/users'),
        apiRequest<{ organizations: SaOrgRow[] }>('/superadmin/organizations'),
      ]);
      setUsers(uRes.users);
      setOrgs(oRes.organizations);
      if (!roleOrgId && oRes.organizations[0]) setRoleOrgId(oRes.organizations[0].id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load users.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, roleOrgId]);

  const openUser = useCallback(async (userId: string) => {
    try {
      setDetail(await apiRequest<UserDetailResponse>(`/superadmin/users/${userId}`));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load user profile.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (focusId) void openUser(focusId);
  }, [focusId, openUser]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'verified' && !u.verified) return false;
      if (filter === 'suspended' && !u.suspended) return false;
      if (filter === 'mfa' && !u.mfaEnabled) return false;
      return !q || `${u.name} ${u.email} ${u.headline}`.toLowerCase().includes(q);
    });
  }, [users, query, filter]);

  async function patchUser(userId: string, body: Record<string, unknown>, message: string) {
    try {
      await apiRequest(`/superadmin/users/${userId}`, { method: 'PATCH', body: JSON.stringify(body) });
      notify(message, 'success');
      await load();
      if (detail?.user.id === userId) await openUser(userId);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  async function runBulk(action: 'verify' | 'suspend' | 'reactivate') {
    try {
      const res = await apiRequest<{ affected: number }>('/superadmin/users/bulk', { method: 'POST', body: JSON.stringify({ userIds: selected, action }) });
      notify(`Updated ${res.affected} account(s).`, 'success');
      setSelected([]);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk action failed.', 'error');
    }
  }

  if (loading && users.length === 0) return <SaLoading />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="User Management"
        description="Inspect accounts, memberships, MFA posture, login history, and apply governed permissions. Self-escalation is blocked."
        actions={
          selected.length > 0 ? (
            <>
              <span className="text-xs text-[#667085] tabular-nums">{selected.length} selected</span>
              <SaButton size="sm" variant="secondary" onClick={() => setBulkAction('verify')}>Verify</SaButton>
              <SaButton size="sm" variant="secondary" onClick={() => setBulkAction('reactivate')}>Reactivate</SaButton>
              <SaButton size="sm" variant="danger" onClick={() => setBulkAction('suspend')}>Suspend</SaButton>
            </>
          ) : (
            <SaButton size="sm" variant="secondary" onClick={() => void load()}><RefreshCw className="w-3.5 h-3.5" />Refresh</SaButton>
          )
        }
      />

      <SaCard className="p-3 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search users by name or email..." className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#0B1120] border border-[#D0D5DD] dark:border-[#26354B] text-[#101828] dark:text-[#F8FAFC]" />
        </div>
        <SaTabs
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All (${users.length})` },
            { value: 'verified', label: 'Verified' },
            { value: 'mfa', label: 'MFA On' },
            { value: 'suspended', label: 'Suspended' },
          ]}
        />
      </SaCard>

      <SaCard className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
              <th className="py-3 px-4 w-8"><input type="checkbox" aria-label="Select all users" checked={filtered.length > 0 && selected.length === filtered.length} onChange={(e) => setSelected(e.target.checked ? filtered.map((u) => u.id) : [])} /></th>
              <th className="py-3 px-4 font-medium">User</th>
              <th className="py-3 px-4 font-medium">Roles</th>
              <th className="py-3 px-4 font-medium">Account</th>
              <th className="py-3 px-4 font-medium">MFA</th>
              <th className="py-3 px-4 font-medium text-right">Reports</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {filtered.map((u) => (
              <tr key={u.id} className="hover:bg-[#F7F8FC] dark:hover:bg-[#17243B]/60">
                <td className="py-3 px-4"><input type="checkbox" aria-label={`Select ${u.name}`} checked={selected.includes(u.id)} onChange={() => setSelected((prev) => (prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]))} /></td>
                <td className="py-3 px-4">
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">{u.name} {u.isDemo && <span className="text-[11px] font-normal text-[#667085]">(demo)</span>}</p>
                  <p className="text-[11px] text-[#667085]">{u.email}</p>
                </td>
                <td className="py-3 px-4 text-[#475569] dark:text-[#CBD5E1]">{u.memberships.map((m) => roleLabel(m.role)).slice(0, 2).join(', ') || 'No memberships'}</td>
                <td className="py-3 px-4"><SaStatus status={u.suspended ? 'suspended' : u.verified ? 'verified' : 'pending'} /></td>
                <td className="py-3 px-4">{u.mfaEnabled ? 'Enabled' : 'Off'}</td>
                <td className="py-3 px-4 text-right tabular-nums">{u.reportsCount}</td>
                <td className="py-3 px-4 text-right"><SaButton size="sm" variant="secondary" onClick={() => void openUser(u.id)}>Profile</SaButton></td>
              </tr>
            ))}
          </tbody>
        </table>
      </SaCard>

      <SaDrawer open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.user.name || 'User'} subtitle={detail?.user.email}>
        {detail && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap gap-2">
              <SaButton size="sm" variant="secondary" onClick={() => void patchUser(detail.user.id, { verified: !detail.user.verified }, 'Verification updated.')}>{detail.user.verified ? 'Mark Unverified' : 'Verify Account'}</SaButton>
              <SaButton size="sm" variant="secondary" onClick={() => void patchUser(detail.user.id, { mfaEnabled: !detail.user.mfaEnabled }, 'MFA updated.')}>{detail.user.mfaEnabled ? 'Disable MFA Flag' : 'Enable MFA Flag'}</SaButton>
              {detail.user.id !== currentUser?.id && (
                <SaButton size="sm" variant={detail.user.suspended ? 'primary' : 'danger'} onClick={() => void patchUser(detail.user.id, { suspended: !detail.user.suspended }, detail.user.suspended ? 'User reactivated.' : 'User suspended.')}>
                  {detail.user.suspended ? 'Reactivate Account' : 'Suspend Account'}
                </SaButton>
              )}
            </div>

            <section className="space-y-2 p-4 rounded-lg bg-[#F7F8FC] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#26354B]">
              <h4 className="font-semibold">Memberships & Role Assignment</h4>
              <p className="text-[11px] text-[#667085]">Super Admin privileges cannot be self-assigned or granted from this editor.</p>
              <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
                {detail.memberships.map((m) => (
                  <div key={m.id} className="py-2 flex justify-between"><span>{m.organizationName}</span><span className="font-medium text-[#3949AB] dark:text-[#60A5FA]">{roleLabel(m.role)}</span></div>
                ))}
              </div>
              {detail.user.id !== currentUser?.id && (
                <div className="grid sm:grid-cols-3 gap-2 pt-2">
                  <SaSelect value={roleOrgId} onChange={(e) => setRoleOrgId(e.target.value)}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</SaSelect>
                  <SaSelect value={roleValue} onChange={(e) => setRoleValue(e.target.value)}>
                    <option value="org_owner">Organization Owner</option>
                    <option value="org_admin">Organization Admin</option>
                    <option value="organizer">Event Organizer</option>
                    <option value="judge">Judge</option>
                    <option value="mentor">Mentor</option>
                    <option value="sponsor">Sponsor</option>
                    <option value="team_leader">Team Leader</option>
                    <option value="participant">Participant</option>
                  </SaSelect>
                  <SaButton size="sm" variant="navy" onClick={() => void patchUser(detail.user.id, { organizationId: roleOrgId, role: roleValue }, 'Role saved.')}>Assign Role</SaButton>
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[#667085]">Login History</h4>
              {detail.loginHistory.map((l) => (
                <div key={l.id} className="p-2.5 rounded border border-[#E5E7EB] dark:border-[#26354B] flex justify-between gap-2">
                  <div><SaStatus status={l.status} /><span className="text-[#667085] ml-2 tabular-nums">{l.ipAddress}</span></div>
                  <span className="text-[11px] text-[#667085] tabular-nums">{formatDateTime(l.createdAt)}</span>
                </div>
              ))}
            </section>
          </div>
        )}
      </SaDrawer>

      <SaConfirmModal
        open={Boolean(bulkAction)}
        onClose={() => setBulkAction(null)}
        title={`Bulk ${bulkAction || ''} accounts`}
        message={`Apply "${bulkAction}" to ${selected.length} selected account(s)? Your active admin account will be skipped for suspension.`}
        confirmLabel="Apply"
        danger={bulkAction === 'suspend'}
        onConfirm={() => (bulkAction ? runBulk(bulkAction) : Promise.resolve())}
      />
    </div>
  );
}

// 4. HACKATHON MANAGEMENT
interface HackathonDetailResponse {
  hackathon: SaHackathonRow;
  organization?: { name: string };
  rounds: { id: string; title: string; status: string; startsAt: string }[];
  teams: { id: string; name: string; track: string; memberIds: string[] }[];
  submissions: { id: string; title: string; teamName: string; status: string; integrityFlags: { similarityScore: number } }[];
  judges: { id: string; name: string; expertise: string; availability: string }[];
  complaints: { id: string; ticketNumber: string; subject: string; status: string; priority: string }[];
}

export function HackathonsPage({ focusId }: { focusId?: string }) {
  const { notify } = useToast();
  const [rows, setRows] = useState<SaHackathonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<HackathonDetailResponse | null>(null);
  const [qualityNote, setQualityNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ hackathons: SaHackathonRow[] }>('/superadmin/hackathons');
      setRows(res.hackathons);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load hackathons.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const openHackathon = useCallback(async (id: string) => {
    try {
      const res = await apiRequest<HackathonDetailResponse>(`/superadmin/hackathons/${id}`);
      setDetail(res);
      setQualityNote(res.hackathon.qualityNote || '');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load hackathon details.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (focusId) void openHackathon(focusId);
  }, [focusId, openHackathon]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((h) => {
      if (tab === 'live' && h.status !== 'live' && h.status !== 'judging') return false;
      if (tab === 'upcoming' && h.status !== 'published') return false;
      if (tab === 'completed' && h.status !== 'completed') return false;
      if (tab === 'draft' && h.status !== 'draft') return false;
      if (tab === 'featured' && !h.featured) return false;
      if (tab === 'reported' && h.complaintsCount === 0) return false;
      return !q || `${h.title} ${h.organizationName} ${h.tracks.join(' ')}`.toLowerCase().includes(q);
    });
  }, [rows, tab, query]);

  async function patchHackathon(id: string, body: Record<string, unknown>, message: string) {
    try {
      await apiRequest(`/superadmin/hackathons/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      notify(message, 'success');
      await load();
      if (detail?.hackathon.id === id) await openHackathon(id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  if (loading && rows.length === 0) return <SaLoading />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Hackathon Management"
        description="Oversee live, upcoming, completed, draft, featured, and reported hackathons across every tenant."
        actions={<SaButton size="sm" variant="secondary" onClick={() => void load()}><RefreshCw className="w-3.5 h-3.5" />Refresh</SaButton>}
      />

      <SaCard className="p-3 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <SaTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: 'All' },
            { value: 'live', label: 'Live' },
            { value: 'upcoming', label: 'Upcoming' },
            { value: 'completed', label: 'Completed' },
            { value: 'draft', label: 'Draft' },
            { value: 'featured', label: 'Featured' },
            { value: 'reported', label: 'Reported' },
          ]}
        />
        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter events..." className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#0B1120] border border-[#D0D5DD] dark:border-[#26354B]" />
        </div>
      </SaCard>

      <SaCard className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
              <th className="py-3 px-4 font-medium">Hackathon</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Teams</th>
              <th className="py-3 px-4 font-medium text-right">Judges</th>
              <th className="py-3 px-4 font-medium text-right">Submissions</th>
              <th className="py-3 px-4 font-medium text-right">Complaints</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {filtered.map((h) => (
              <tr key={h.id} className="hover:bg-[#F7F8FC] dark:hover:bg-[#17243B]/60">
                <td className="py-3 px-4">
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC] flex items-center gap-1.5">
                    {h.featured && <Star className="w-3.5 h-3.5 text-[#F59E0B] fill-[#F59E0B]" />}
                    {h.title}
                  </p>
                  <p className="text-[11px] text-[#667085]">{h.organizationName} · {h.mode} · {h.prizePool}</p>
                </td>
                <td className="py-3 px-4"><SaStatus status={h.status} /></td>
                <td className="py-3 px-4 text-right tabular-nums">{h.teamCount}</td>
                <td className="py-3 px-4 text-right tabular-nums">{h.judgeCount}</td>
                <td className="py-3 px-4 text-right tabular-nums">{h.submissionCount}</td>
                <td className="py-3 px-4 text-right tabular-nums"><span className={h.complaintsCount > 0 ? 'font-semibold text-[#DC2626]' : 'text-[#667085]'}>{h.complaintsCount}</span></td>
                <td className="py-3 px-4 text-right">
                  <div className="inline-flex gap-1.5">
                    <SaButton size="sm" variant="ghost" onClick={() => void patchHackathon(h.id, { featured: !h.featured }, h.featured ? 'Removed from featured.' : 'Added to featured.')}>{h.featured ? 'Unfeature' : 'Feature'}</SaButton>
                    <SaButton size="sm" variant="secondary" onClick={() => void openHackathon(h.id)}>Inspect</SaButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SaCard>

      <SaDrawer open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.hackathon.title || 'Hackathon'} subtitle={detail?.organization?.name}>
        {detail && (
          <div className="space-y-5 text-xs">
            <div className="grid sm:grid-cols-2 gap-3 p-4 rounded-lg bg-[#F7F8FC] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#26354B]">
              <SaSelect label="Event Status" value={detail.hackathon.status} onChange={(e) => void patchHackathon(detail.hackathon.id, { status: e.target.value }, 'Hackathon status updated.')}>
                <option value="draft">Draft</option>
                <option value="published">Published / Upcoming</option>
                <option value="live">Live</option>
                <option value="judging">Judging</option>
                <option value="completed">Completed</option>
              </SaSelect>
              <div className="flex items-end">
                <SaButton variant={detail.hackathon.featured ? 'secondary' : 'primary'} onClick={() => void patchHackathon(detail.hackathon.id, { featured: !detail.hackathon.featured }, 'Featured flag updated.')}>
                  <Star className="w-3.5 h-3.5" />{detail.hackathon.featured ? 'Unfeature Event' : 'Feature on Homepage'}
                </SaButton>
              </div>
              <div className="sm:col-span-2 space-y-2">
                <SaTextarea label="Admin Quality Note" rows={2} value={qualityNote} onChange={(e) => setQualityNote(e.target.value)} />
                <SaButton size="sm" variant="navy" onClick={() => void patchHackathon(detail.hackathon.id, { qualityNote }, 'Quality note saved.')}>Save Note</SaButton>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <SaMetric label="Teams" value={detail.teams.length} />
              <SaMetric label="Submissions" value={detail.submissions.length} />
              <SaMetric label="Judges" value={detail.judges.length} />
              <SaMetric label="Rounds" value={detail.rounds.length} />
            </div>

            <section className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[#667085]">Event Complaints ({detail.complaints.length})</h4>
              {detail.complaints.map((c) => (
                <div key={c.id} className="p-2.5 rounded border border-[#E5E7EB] dark:border-[#26354B] flex justify-between gap-2">
                  <span>{c.ticketNumber} — {c.subject}</span><SaStatus status={c.status} />
                </div>
              ))}
            </section>
          </div>
        )}
      </SaDrawer>
    </div>
  );
}

// 12. GLOBAL HACKATHON COMMAND CENTER
interface CommandCenterResponse {
  metrics: {
    ongoingHackathons: number;
    activeRounds: number;
    pendingSubmissions: number;
    judgesAvailable: number;
    totalJudges: number;
    liveMeetings: number;
    evaluationProgressPct: number;
    openIssues: number;
    scheduleConflicts: number;
  };
  ongoingHackathons: { id: string; title: string; organizationName: string; status: string; teamCount: number; submissionCount: number }[];
  activeRounds: { id: string; title: string; hackathonTitle: string; organizationName: string; status: string; startsAt: string }[];
  judges: { id: string; name: string; expertise: string; availability: string }[];
  issues: { id: string; title: string; severity: string; status: string; description: string; createdAt: string }[];
  conflicts: { id: string; hostName: string; detail: string }[];
}

export function GlobalCommandCenterPage() {
  const { notify } = useToast();
  const [data, setData] = useState<CommandCenterResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [stream, setStream] = useState<{ id: string; text: string; time: string }[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiRequest<CommandCenterResponse>('/superadmin/command-center'));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load command center.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
    const socket = io({ auth: { token: getAuthToken() }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('issue:updated', (payload: { title?: string; status?: string }) => {
      setStream((prev) => [{ id: `${Date.now()}`, text: `Issue "${payload.title}" → ${payload.status}`, time: `${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` }, ...prev].slice(0, 12));
      void load();
    });
    socket.on('announcement:created', (payload: { title?: string }) => {
      setStream((prev) => [{ id: `${Date.now()}`, text: `Announcement dispatched: ${payload.title}`, time: `${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` }, ...prev].slice(0, 12));
    });
    return () => {
      socket.disconnect();
    };
  }, [load]);

  async function setIssueStatus(issueId: string, status: 'open' | 'investigating' | 'resolved') {
    try {
      await apiRequest(`/superadmin/command-center/issues/${issueId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`Issue marked ${status}.`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update issue.', 'error');
    }
  }

  if (loading && !data) return <SaLoading />;
  if (!data) return <SaEmpty title="Command Center unavailable" description="Could not retrieve live monitoring data." />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Global Hackathon Command Center"
        description="Cross-organization live monitor tracking active rounds, judge availability, schedule conflicts, and operational incidents."
        actions={
          <>
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${connected ? 'text-[#047857] dark:text-[#10B981]' : 'text-[#667085]'}`}>
              <Radio className="w-3.5 h-3.5" />{connected ? 'Socket Connected' : 'Polling Mode'}
            </span>
            <SaButton size="sm" variant="secondary" onClick={() => void load()}><RefreshCw className="w-3.5 h-3.5" />Refresh</SaButton>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SaMetric label="Ongoing Events" value={data.metrics.ongoingHackathons} note={`${data.metrics.activeRounds} active rounds`} tone="blue" />
        <SaMetric label="Pending Submissions" value={data.metrics.pendingSubmissions} note={`${data.metrics.evaluationProgressPct}% evaluated`} />
        <SaMetric label="Judges Available" value={`${data.metrics.judgesAvailable}/${data.metrics.totalJudges}`} note={`${data.metrics.liveMeetings} live meetings`} tone="teal" />
        <SaMetric label="Open Issues / Conflicts" value={data.metrics.openIssues + data.metrics.scheduleConflicts} note={`${data.metrics.scheduleConflicts} schedule overlap(s)`} tone={data.metrics.openIssues > 0 ? 'coral' : 'teal'} />
      </div>

      {data.conflicts.length > 0 && (
        <SaCard className="p-4 border-[#F59E0B]/40 bg-[#F59E0B]/5">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Detected Schedule Conflicts</p>
              {data.conflicts.map((c) => <p key={c.id} className="text-[#475569] dark:text-[#CBD5E1]">{c.hostName}: {c.detail}</p>)}
            </div>
          </div>
        </SaCard>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <SaCard className="lg:col-span-2 p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><Building2 className="w-4 h-4 text-[#3B82F6]" /> Ongoing Hackathons</h2>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
                <th className="py-2 font-medium">Event</th>
                <th className="py-2 font-medium">Organization</th>
                <th className="py-2 font-medium">Status</th>
                <th className="py-2 font-medium text-right">Teams</th>
                <th className="py-2 font-medium text-right">Submissions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.ongoingHackathons.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 font-medium">{h.title}</td>
                  <td className="py-2.5 text-[#667085]">{h.organizationName}</td>
                  <td className="py-2.5"><SaStatus status={h.status} /></td>
                  <td className="py-2.5 text-right tabular-nums">{h.teamCount}</td>
                  <td className="py-2.5 text-right tabular-nums">{h.submissionCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SaCard>

        <SaCard className="p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><Activity className="w-4 h-4 text-[#14B8A6]" /> Live Event Stream</h2>
          {stream.length === 0 ? (
            <p className="text-xs text-[#667085]">Waiting for live updates from platform rooms.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {stream.map((s) => (
                <div key={s.id} className="p-2 rounded bg-[#F7F8FC] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#26354B]">
                  <p>{s.text}</p><p className="text-[11px] text-[#667085] tabular-nums">{s.time}</p>
                </div>
              ))}
            </div>
          )}
        </SaCard>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <SaCard className="p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><ShieldAlert className="w-4 h-4 text-[#F97373]" /> Technical Issues</h2>
          <div className="space-y-2.5 text-xs">
            {data.issues.map((iss) => (
              <div key={iss.id} className="p-3 rounded-md border border-[#E5E7EB] dark:border-[#26354B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><span className="font-medium">{iss.title}</span><SaStatus status={iss.severity} /></div>
                  <p className="text-[11px] text-[#667085] mt-0.5">{iss.description}</p>
                </div>
                <div className="w-36 shrink-0">
                  <SaSelect value={iss.status} onChange={(e) => void setIssueStatus(iss.id, e.target.value as 'open' | 'investigating' | 'resolved')}>
                    <option value="open">Open</option>
                    <option value="investigating">Investigating</option>
                    <option value="resolved">Resolved</option>
                  </SaSelect>
                </div>
              </div>
            ))}
          </div>
        </SaCard>

        <SaCard className="p-4 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><Users className="w-4 h-4 text-[#3949AB]" /> Judge Availability</h2>
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B] text-xs">
            {data.judges.map((j) => (
              <div key={j.id} className="py-2 flex items-center justify-between">
                <div><p className="font-medium">{j.name}</p><p className="text-[11px] text-[#667085]">{j.expertise}</p></div>
                <SaStatus status={j.availability === 'available' ? 'active' : 'waiting'} />
              </div>
            ))}
          </div>
        </SaCard>
      </div>
    </div>
  );
}
