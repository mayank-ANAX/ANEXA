import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  KeyRound,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Webhook,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  SaButton,
  SaCard,
  SaConfirmModal,
  SaDrawer,
  SaEmpty,
  SaInput,
  SaLoading,
  SaMetric,
  SaModal,
  SaPageHeader,
  SaSelect,
  SaStatus,
  SaTabs,
  SaTextarea,
} from './saUi';

// ---------------------------------------------------------------------------
// 8. COMMUNICATION CENTER
// ---------------------------------------------------------------------------
interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  type: 'global' | 'targeted' | 'emergency';
  audience: string;
  channels: string[];
  status: string;
  recipientCount: number;
  emailNote: string;
  createdBy: string;
  createdAt: string;
}

export function CommunicationCenterPage() {
  const { notify } = useToast();
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [orgs, setOrgs] = useState<{ id: string; name: string }[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    title: '',
    body: '',
    type: 'global' as 'global' | 'targeted' | 'emergency',
    audience: 'all',
    targetOrgId: '',
    inApp: true,
    email: false,
    scheduledFor: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        announcements: AnnouncementRow[];
        emailConfigured: boolean;
        organizations: { id: string; name: string }[];
      }>('/superadmin/communications');
      setAnnouncements(res.announcements);
      setEmailConfigured(res.emailConfigured);
      setOrgs(res.organizations);
      if (!form.targetOrgId && res.organizations[0]) {
        setForm((prev) => ({ ...prev, targetOrgId: res.organizations[0].id }));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load communications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function dispatch(mode: 'send_now' | 'schedule' | 'draft') {
    const channels: ('in_app' | 'email')[] = [];
    if (form.inApp) channels.push('in_app');
    if (form.email) channels.push('email');
    if (channels.length === 0) {
      notify('Select at least one delivery channel.', 'error');
      return;
    }
    try {
      await apiRequest('/superadmin/communications', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          body: form.body.trim(),
          type: form.type,
          audience: form.audience,
          targetOrgId: form.audience === 'specific_org' ? form.targetOrgId : undefined,
          channels,
          mode,
          scheduledFor: mode === 'schedule' && form.scheduledFor ? new Date(form.scheduledFor).toISOString() : undefined,
        }),
      });
      notify(mode === 'send_now' ? 'Announcement dispatched.' : `Announcement saved as ${mode}.`, 'success');
      setForm((p) => ({ ...p, title: '', body: '', scheduledFor: '' }));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Dispatch failed.', 'error');
    }
  }

  if (loading && announcements.length === 0) return <SaLoading />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Communication Center"
        description="Broadcast global, organization-scoped, or emergency notices with live audience preview and delivery history."
      />

      {!emailConfigured && (
        <div className="p-3 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/5 text-xs text-[#92400E] dark:text-[#FCD34D]">
          SMTP_HOST is not configured. In-app notifications dispatch immediately into user notification feeds; email delivery is skipped until SMTP credentials are provided.
        </div>
      )}

      <div className="grid lg:grid-cols-5 gap-4">
        <SaCard className="lg:col-span-3 p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-1.5">
            <Megaphone className="w-4 h-4 text-[#3B82F6]" /> Compose Announcement
          </h2>
          <SaInput
            label="Headline"
            placeholder="Scheduled platform maintenance window..."
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <SaTextarea
            label="Message Body"
            rows={4}
            placeholder="Write a clear message for organizers, judges, or participants..."
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <SaSelect
              label="Type"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as 'global' | 'targeted' | 'emergency' })}
            >
              <option value="global">Global Announcement</option>
              <option value="targeted">Targeted Update</option>
              <option value="emergency">Emergency Platform Notice</option>
            </SaSelect>
            <SaSelect label="Audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
              <option value="all">All Users</option>
              <option value="org_owners">Organization Owners & Admins</option>
              <option value="participants">Participants & Team Leaders</option>
              <option value="judges">Judges</option>
              <option value="mentors">Mentors</option>
              <option value="sponsors">Sponsors</option>
              <option value="specific_org">Specific Organization</option>
            </SaSelect>
          </div>
          {form.audience === 'specific_org' && (
            <SaSelect label="Target Organization" value={form.targetOrgId} onChange={(e) => setForm({ ...form, targetOrgId: e.target.value })}>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </SaSelect>
          )}
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <div className="flex items-center gap-4 py-1.5">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.inApp} onChange={(e) => setForm({ ...form, inApp: e.target.checked })} />
                In-App Feed
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.email} onChange={(e) => setForm({ ...form, email: e.target.checked })} />
                Email Workflow
              </label>
            </div>
            <SaInput
              label="Schedule Time (optional)"
              type="datetime-local"
              value={form.scheduledFor}
              onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#26354B]">
            <SaButton variant="primary" size="sm" onClick={() => void dispatch('send_now')}>
              <Send className="w-3.5 h-3.5" />
              Send Now
            </SaButton>
            <SaButton variant="secondary" size="sm" onClick={() => void dispatch('schedule')}>
              Schedule
            </SaButton>
            <SaButton variant="ghost" size="sm" onClick={() => void dispatch('draft')}>
              Save Draft
            </SaButton>
          </div>
        </SaCard>

        <SaCard className="lg:col-span-2 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Live Audience Preview</h3>
          <div
            className={`p-4 rounded-md border ${
              form.type === 'emergency'
                ? 'border-[#F97373]/50 bg-[#F97373]/5'
                : 'border-[#E5E7EB] dark:border-[#26354B] bg-[#F7F8FC] dark:bg-[#0B1120]'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <SaStatus status={form.type} />
              <span className="text-[11px] text-[#667085]">{form.audience.replace(/_/g, ' ')}</span>
            </div>
            <p className="font-semibold text-[#101828] dark:text-[#F8FAFC]">
              {form.type === 'emergency' && '[Emergency] '}
              {form.title || 'Announcement headline preview'}
            </p>
            <p className="text-[#475569] dark:text-[#CBD5E1] mt-1.5 whitespace-pre-wrap">
              {form.body || 'Message body preview appears here as you draft.'}
            </p>
          </div>
        </SaCard>
      </div>

      <SaCard className="p-4 space-y-3">
        <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Delivery History ({announcements.length})</h3>
        <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B] text-xs">
          {announcements.map((a) => (
            <div key={a.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#101828] dark:text-[#F8FAFC]">{a.title}</span>
                  <SaStatus status={a.type} />
                  <SaStatus status={a.status} />
                </div>
                <p className="text-[#475569] dark:text-[#CBD5E1]">{a.body}</p>
                <p className="text-[11px] text-[#667085]">
                  Audience: {a.audience} · {a.recipientCount} recipient(s) · {a.emailNote}
                </p>
              </div>
              <span className="text-[11px] text-[#667085] whitespace-nowrap tabular-nums">{formatDateTime(a.createdAt)}</span>
            </div>
          ))}
        </div>
      </SaCard>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. SECURITY CENTER
// ---------------------------------------------------------------------------
interface SecurityResponse {
  loginEvents: { id: string; email: string; status: string; ipAddress: string; userAgent: string; reason?: string; createdAt: string }[];
  sessions: { id: string; userEmail: string; userName: string; role: string; ipAddress: string; status: string; lastSeenAt: string }[];
  auditLogs: { id: string; actorName: string; action: string; entityType: string; details: string; createdAt: string }[];
  dataRequests: { id: string; type: string; userEmail: string; status: string; note: string; createdAt: string }[];
  policies: { enforce2FAForAdmins: boolean; sessionTimeoutHours: number; maxFailedLoginAlerts: number; allowPublicRegistration: boolean };
  backupStatus: { storageEngine: string; lastSavedAt: string; recoveryMode: string; externalBackupConfigured: boolean };
}

export function SecurityCenterPage() {
  const { notify } = useToast();
  const [data, setData] = useState<SecurityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'sessions' | 'logins' | 'policies' | 'requests' | 'audit'>('sessions');
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [auditQuery, setAuditQuery] = useState('');
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [policies, setPolicies] = useState<SecurityResponse['policies']>({
    enforce2FAForAdmins: true,
    sessionTimeoutHours: 24,
    maxFailedLoginAlerts: 5,
    allowPublicRegistration: true,
  });
  const [reqModal, setReqModal] = useState(false);
  const [reqForm, setReqForm] = useState({ type: 'export', userEmail: '', note: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SecurityResponse>('/superadmin/security');
      setData(res);
      setPolicies(res.policies);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load security center.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function revokeSession(id: string) {
    try {
      await apiRequest(`/superadmin/security/sessions/${id}/revoke`, { method: 'POST' });
      notify('Session revoked immediately.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to revoke session.', 'error');
    }
  }

  async function savePolicies() {
    try {
      await apiRequest('/superadmin/security/policies', { method: 'PATCH', body: JSON.stringify(policies) });
      notify('Security policies saved.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save policies.', 'error');
    }
  }

  async function createDataRequest(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/superadmin/security/data-requests', { method: 'POST', body: JSON.stringify(reqForm) });
      notify('Data request logged.', 'success');
      setReqModal(false);
      setReqForm({ type: 'export', userEmail: '', note: '' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to log request.', 'error');
    }
  }

  async function updateRequestStatus(id: string, status: string) {
    try {
      await apiRequest(`/superadmin/security/data-requests/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify('Request status updated.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  if (loading && !data) return <SaLoading />;
  if (!data) return <SaEmpty title="Security Center unavailable" description="Could not load security records." />;

  const logins = data.loginEvents.filter((l) => !onlyFailed || l.status === 'failed');
  const audits = data.auditLogs.filter(
    (a) => !auditQuery.trim() || `${a.actorName} ${a.action} ${a.details}`.toLowerCase().includes(auditQuery.trim().toLowerCase())
  );

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Security Center"
        description="Monitor logins, revoke active sessions, configure access policies, track backups, and govern data export/deletion requests."
        actions={
          <SaButton size="sm" variant="secondary" onClick={() => void load()}>
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </SaButton>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SaMetric label="Active Sessions" value={data.sessions.filter((s) => s.status === 'active').length} tone="blue" />
        <SaMetric
          label="Failed Logins"
          value={data.loginEvents.filter((l) => l.status === 'failed').length}
          tone={data.loginEvents.some((l) => l.status === 'failed') ? 'coral' : 'teal'}
        />
        <SaMetric label="Open Data Requests" value={data.dataRequests.filter((r) => r.status === 'pending').length} />
        <SaMetric
          label="External Backup"
          value={data.backupStatus.externalBackupConfigured ? 'Connected' : 'Local Only'}
          note={data.backupStatus.recoveryMode}
        />
      </div>

      <SaTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'sessions', label: 'Active Sessions' },
          { value: 'logins', label: 'Login Events' },
          { value: 'policies', label: 'Policies & Backups' },
          { value: 'requests', label: 'Data Requests' },
          { value: 'audit', label: 'Audit Logs' },
        ]}
      />

      {tab === 'sessions' && (
        <SaCard className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
                <th className="py-3 px-4 font-medium">User</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">IP</th>
                <th className="py-3 px-4 font-medium">Last Seen</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.sessions.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">{s.userName}</p>
                    <p className="text-[11px] text-[#667085]">{s.userEmail}</p>
                  </td>
                  <td className="py-3 px-4 text-[#475569] dark:text-[#CBD5E1]">{s.role}</td>
                  <td className="py-3 px-4 tabular-nums text-[#667085]">{s.ipAddress}</td>
                  <td className="py-3 px-4 tabular-nums text-[#667085]">{formatDateTime(s.lastSeenAt)}</td>
                  <td className="py-3 px-4">
                    <SaStatus status={s.status} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    {s.status === 'active' && (
                      <SaButton size="sm" variant="danger" onClick={() => setRevokeId(s.id)}>
                        Force Logout
                      </SaButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SaCard>
      )}

      {tab === 'logins' && (
        <SaCard className="p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-[#101828] dark:text-[#F8FAFC]">Login Activity</h3>
            <label className="flex items-center gap-2 text-[#475569] dark:text-[#CBD5E1]">
              <input type="checkbox" checked={onlyFailed} onChange={(e) => setOnlyFailed(e.target.checked)} />
              Failed alerts only
            </label>
          </div>
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {logins.map((l) => (
              <div key={l.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">
                    {l.email} <span className="ml-2 font-normal text-[#667085] tabular-nums">{l.ipAddress}</span>
                  </p>
                  {l.reason && <p className="text-[11px] text-[#667085]">{l.reason}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <SaStatus status={l.status} />
                  <span className="text-[11px] text-[#667085] tabular-nums">{formatDateTime(l.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </SaCard>
      )}

      {tab === 'policies' && (
        <div className="grid md:grid-cols-2 gap-4 text-xs">
          <SaCard className="p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[#3B82F6]" /> Access & 2FA Policies
            </h3>
            <label className="flex items-center justify-between gap-2">
              <span>Enforce 2FA for Admin Roles</span>
              <input
                type="checkbox"
                checked={policies.enforce2FAForAdmins}
                onChange={(e) => setPolicies({ ...policies, enforce2FAForAdmins: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>Allow Public User Registration</span>
              <input
                type="checkbox"
                checked={policies.allowPublicRegistration}
                onChange={(e) => setPolicies({ ...policies, allowPublicRegistration: e.target.checked })}
              />
            </label>
            <SaInput
              label="Session Timeout (hours)"
              type="number"
              min={1}
              max={720}
              value={policies.sessionTimeoutHours}
              onChange={(e) => setPolicies({ ...policies, sessionTimeoutHours: Number(e.target.value) })}
            />
            <SaInput
              label="Failed Login Alert Threshold"
              type="number"
              min={1}
              max={50}
              value={policies.maxFailedLoginAlerts}
              onChange={(e) => setPolicies({ ...policies, maxFailedLoginAlerts: Number(e.target.value) })}
            />
            <SaButton variant="primary" size="sm" onClick={() => void savePolicies()}>
              Save Security Policies
            </SaButton>
          </SaCard>

          <SaCard className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Backup & Recovery Posture</h3>
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              <div className="py-2 flex justify-between">
                <span className="text-[#667085]">Storage Engine</span>
                <span className="font-medium text-[#101828] dark:text-[#F8FAFC]">{data.backupStatus.storageEngine}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-[#667085]">Recovery Mode</span>
                <span className="font-medium text-[#101828] dark:text-[#F8FAFC]">{data.backupStatus.recoveryMode}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-[#667085]">External S3 Offsite Backup</span>
                <SaStatus status={data.backupStatus.externalBackupConfigured ? 'active' : 'pending'} />
              </div>
            </div>
          </SaCard>
        </div>
      )}

      {tab === 'requests' && (
        <SaCard className="p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-[#101828] dark:text-[#F8FAFC]">DPDP Act 2023 Data Export & Deletion Requests</h3>
            <SaButton size="sm" variant="primary" onClick={() => setReqModal(true)}>
              <Plus className="w-3.5 h-3.5" />
              Log Request
            </SaButton>
          </div>
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {data.dataRequests.map((r) => (
              <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">
                    {r.type.toUpperCase()} — {r.userEmail}
                  </p>
                  <p className="text-[11px] text-[#667085]">{r.note}</p>
                </div>
                <div className="w-36">
                  <SaSelect value={r.status} onChange={(e) => void updateRequestStatus(r.id, e.target.value)}>
                    <option value="pending">Pending</option>
                    <option value="processing">Processing</option>
                    <option value="completed">Completed</option>
                    <option value="rejected">Rejected</option>
                  </SaSelect>
                </div>
              </div>
            ))}
          </div>
        </SaCard>
      )}

      {tab === 'audit' && (
        <SaCard className="p-4 space-y-3 text-xs">
          <SaInput placeholder="Filter audit logs by actor, action, or details..." value={auditQuery} onChange={(e) => setAuditQuery(e.target.value)} />
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {audits.map((a) => (
              <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[#101828] dark:text-[#F8FAFC]">{a.details}</p>
                  <p className="text-[11px] text-[#667085]">
                    {a.actorName} · {a.action} · {a.entityType}
                  </p>
                </div>
                <span className="text-[11px] text-[#667085] whitespace-nowrap tabular-nums">{formatDateTime(a.createdAt)}</span>
              </div>
            ))}
          </div>
        </SaCard>
      )}

      <SaConfirmModal
        open={Boolean(revokeId)}
        onClose={() => setRevokeId(null)}
        title="Force Logout Session"
        message="Revoke this active session token immediately? The user will be prompted to sign in again."
        confirmLabel="Revoke Session"
        onConfirm={() => (revokeId ? revokeSession(revokeId) : Promise.resolve())}
      />

      <SaModal open={reqModal} onClose={() => setReqModal(false)} title="Log Data Export / Deletion Request" maxWidth="max-w-md">
        <form onSubmit={createDataRequest} className="space-y-3 text-xs">
          <SaSelect label="Request Type" value={reqForm.type} onChange={(e) => setReqForm({ ...reqForm, type: e.target.value })}>
            <option value="export">Data Export</option>
            <option value="deletion">Account Deletion</option>
          </SaSelect>
          <SaInput label="User Email" required type="email" value={reqForm.userEmail} onChange={(e) => setReqForm({ ...reqForm, userEmail: e.target.value })} />
          <SaTextarea label="Notes" rows={2} value={reqForm.note} onChange={(e) => setReqForm({ ...reqForm, note: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <SaButton type="button" variant="secondary" onClick={() => setReqModal(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Save Request
            </SaButton>
          </div>
        </form>
      </SaModal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10. DEVELOPER CENTER
// ---------------------------------------------------------------------------
interface DeveloperResponse {
  apiKeys: { id: string; name: string; prefix: string; scopes: string[]; status: string; requestCount: number; createdAt: string }[];
  webhooks: { id: string; name: string; url: string; events: string[]; active: boolean; signingHint: string; lastDeliveryStatus: string }[];
  integrations: { id: string; name: string; category: string; configured: boolean; envKey: string; description: string }[];
  logs: { id: string; method: string; path: string; statusCode: number; durationMs: number; createdAt: string }[];
  errorLogs: { id: string; method: string; path: string; statusCode: number; durationMs: number; createdAt: string }[];
  usageSummary: { totalRecorded: number; errorCount: number; avgDurationMs: number };
}

export function DeveloperCenterPage() {
  const { notify } = useToast();
  const [data, setData] = useState<DeveloperResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'keys' | 'webhooks' | 'integrations' | 'logs' | 'docs'>('keys');
  const [keyModal, setKeyModal] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState('read:hackathons, read:organizations');
  const [oneTimeSecret, setOneTimeSecret] = useState<string | null>(null);
  const [revokeKeyId, setRevokeKeyId] = useState<string | null>(null);
  const [whModal, setWhModal] = useState(false);
  const [whForm, setWhForm] = useState({ name: '', url: 'https://', events: 'hackathon.created, submission.received' });
  const [deleteWhId, setDeleteWhId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DeveloperResponse>('/superadmin/developer');
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load developer center.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    try {
      const scopes = keyScopes.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await apiRequest<{ oneTimeSecret: string }>('/superadmin/developer/api-keys', {
        method: 'POST',
        body: JSON.stringify({ name: keyName.trim(), scopes }),
      });
      setOneTimeSecret(res.oneTimeSecret);
      setKeyName('');
      setKeyModal(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create API key.', 'error');
    }
  }

  async function revokeKey(id: string) {
    try {
      await apiRequest(`/superadmin/developer/api-keys/${id}/revoke`, { method: 'POST' });
      notify('API key revoked.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Revoke failed.', 'error');
    }
  }

  async function createWebhook(e: React.FormEvent) {
    e.preventDefault();
    try {
      const events = whForm.events.split(',').map((s) => s.trim()).filter(Boolean);
      await apiRequest('/superadmin/developer/webhooks', {
        method: 'POST',
        body: JSON.stringify({ name: whForm.name.trim(), url: whForm.url.trim(), events }),
      });
      notify('Webhook endpoint registered.', 'success');
      setWhModal(false);
      setWhForm({ name: '', url: 'https://', events: 'hackathon.created, submission.received' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to register webhook.', 'error');
    }
  }

  async function toggleWebhook(id: string) {
    try {
      await apiRequest(`/superadmin/developer/webhooks/${id}`, { method: 'PATCH' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Toggle failed.', 'error');
    }
  }

  async function deleteWebhook(id: string) {
    try {
      await apiRequest(`/superadmin/developer/webhooks/${id}`, { method: 'DELETE' });
      notify('Webhook deleted.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  }

  if (loading && !data) return <SaLoading />;
  if (!data) return <SaEmpty title="Developer Center unavailable" description="Could not load developer settings." />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Developer Center"
        description="Manage hashed API keys, outbound webhooks, live integration status, API usage logs, and REST documentation."
        actions={
          <>
            <SaButton size="sm" variant="secondary" onClick={() => setWhModal(true)}>
              <Webhook className="w-3.5 h-3.5" />
              Add Webhook
            </SaButton>
            <SaButton size="sm" variant="primary" onClick={() => setKeyModal(true)}>
              <KeyRound className="w-3.5 h-3.5" />
              Generate API Key
            </SaButton>
          </>
        }
      />

      {oneTimeSecret && (
        <div className="p-4 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/5 text-xs space-y-2">
          <p className="font-semibold text-[#101828] dark:text-[#F8FAFC]">
            Copy your new API key now — it is hashed on the server and will never be displayed again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 rounded bg-white dark:bg-[#0B1120] border border-[#D0D5DD] dark:border-[#26354B] font-mono break-all">
              {oneTimeSecret}
            </code>
            <SaButton
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(oneTimeSecret);
                notify('Copied API key.', 'success');
              }}
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </SaButton>
            <SaButton size="sm" variant="ghost" onClick={() => setOneTimeSecret(null)}>
              Dismiss
            </SaButton>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <SaMetric label="Recorded Requests" value={data.usageSummary.totalRecorded} />
        <SaMetric
          label="API Error Logs"
          value={data.usageSummary.errorCount}
          tone={data.usageSummary.errorCount > 0 ? 'amber' : 'teal'}
        />
        <SaMetric label="Avg Latency" value={`${data.usageSummary.avgDurationMs} ms`} />
      </div>

      <SaTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'keys', label: 'API Keys' },
          { value: 'webhooks', label: 'Webhooks' },
          { value: 'integrations', label: 'Integrations' },
          { value: 'logs', label: 'Usage & Error Logs' },
          { value: 'docs', label: 'Docs' },
        ]}
      />

      {tab === 'keys' && (
        <SaCard className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Prefix</th>
                <th className="py-3 px-4 font-medium">Scopes</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.apiKeys.map((k) => (
                <tr key={k.id}>
                  <td className="py-3 px-4 font-medium text-[#101828] dark:text-[#F8FAFC]">{k.name}</td>
                  <td className="py-3 px-4 font-mono text-[#667085]">{k.prefix}</td>
                  <td className="py-3 px-4 text-[#475569] dark:text-[#CBD5E1]">{k.scopes.join(', ')}</td>
                  <td className="py-3 px-4">
                    <SaStatus status={k.status} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    {k.status === 'active' && (
                      <SaButton size="sm" variant="danger" onClick={() => setRevokeKeyId(k.id)}>
                        Revoke
                      </SaButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SaCard>
      )}

      {tab === 'webhooks' && (
        <SaCard className="divide-y divide-[#E5E7EB] dark:divide-[#26354B] text-xs">
          {data.webhooks.map((w) => (
            <div key={w.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-[#101828] dark:text-[#F8FAFC]">{w.name}</p>
                <p className="font-mono text-[11px] text-[#667085]">{w.url}</p>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  Events: {w.events.join(', ')} · Secret: {w.signingHint}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <SaStatus status={w.active ? 'active' : 'draft'} />
                <SaButton size="sm" variant="secondary" onClick={() => void toggleWebhook(w.id)}>
                  {w.active ? 'Pause' : 'Enable'}
                </SaButton>
                <SaButton size="sm" variant="ghost" onClick={() => setDeleteWhId(w.id)} aria-label="Delete webhook">
                  <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                </SaButton>
              </div>
            </div>
          ))}
        </SaCard>
      )}

      {tab === 'integrations' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {data.integrations.map((intg) => (
            <SaCard key={intg.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-[#101828] dark:text-[#F8FAFC]">{intg.name}</h4>
                  <p className="text-[11px] text-[#667085]">{intg.category}</p>
                </div>
                <SaStatus status={intg.configured ? 'active' : 'pending'} />
              </div>
              <p className="text-[#475569] dark:text-[#CBD5E1]">{intg.description}</p>
              <p className="font-mono text-[11px] text-[#667085]">Env: {intg.envKey}</p>
            </SaCard>
          ))}
        </div>
      )}

      {tab === 'logs' && (
        <SaCard className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
                <th className="py-2.5 px-4 font-medium">Method</th>
                <th className="py-2.5 px-4 font-medium">Path</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                <th className="py-2.5 px-4 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 font-mono font-semibold">{l.method}</td>
                  <td className="py-2.5 px-4 font-mono text-[#475569] dark:text-[#CBD5E1]">{l.path}</td>
                  <td className="py-2.5 px-4 tabular-nums">
                    <span className={l.statusCode >= 400 ? 'font-semibold text-[#DC2626]' : 'text-[#047857]'}>{l.statusCode}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-[#667085]">{l.durationMs}ms</td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-[#667085]">{formatDateTime(l.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SaCard>
      )}

      {tab === 'docs' && (
        <SaCard className="p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Super Admin REST API Reference</h3>
          <p className="text-[#475569] dark:text-[#CBD5E1]">
            All endpoints require <code className="font-mono">Authorization: Bearer &lt;token&gt;</code> with platform{' '}
            <code className="font-mono">super_admin</code> role.
          </p>
          <div className="space-y-1.5 font-mono text-[11px] text-[#344054] dark:text-[#CBD5E1] bg-[#F7F8FC] dark:bg-[#0B1120] p-4 rounded-md border border-[#E5E7EB] dark:border-[#26354B]">
            <p>GET /api/v1/superadmin/dashboard?range=30d</p>
            <p>GET /api/v1/superadmin/search?q=term&amp;category=all</p>
            <p>GET|PATCH /api/v1/superadmin/organizations/:orgId</p>
            <p>GET|PATCH /api/v1/superadmin/users/:userId</p>
            <p>GET|PATCH /api/v1/superadmin/hackathons/:id</p>
            <p>GET|POST|PATCH /api/v1/superadmin/billing/plans</p>
            <p>POST /api/v1/superadmin/ai/(insights|fraud-scan|support-assist|event-quality)</p>
            <p>GET /api/v1/superadmin/reports/export?type=organizations|users|hackathons|invoices</p>
            <p>GET|POST /api/v1/superadmin/communications</p>
            <p>GET|POST /api/v1/superadmin/security/sessions/:id/revoke</p>
            <p>GET|POST /api/v1/superadmin/developer/(api-keys|webhooks)</p>
            <p>GET|POST|PATCH /api/v1/superadmin/support</p>
            <p>GET /api/v1/superadmin/command-center</p>
            <p>GET|POST|PATCH /api/v1/superadmin/trust/cases</p>
            <p>GET|PATCH /api/v1/superadmin/settings</p>
          </div>
        </SaCard>
      )}

      <SaModal open={keyModal} onClose={() => setKeyModal(false)} title="Generate New API Key" maxWidth="max-w-md">
        <form onSubmit={createKey} className="space-y-3 text-xs">
          <SaInput label="Key Name" required placeholder="BI Warehouse Sync" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
          <SaInput label="Scopes (comma separated)" required value={keyScopes} onChange={(e) => setKeyScopes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-2">
            <SaButton type="button" variant="secondary" onClick={() => setKeyModal(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Generate Key
            </SaButton>
          </div>
        </form>
      </SaModal>

      <SaModal open={whModal} onClose={() => setWhModal(false)} title="Register Webhook Endpoint" maxWidth="max-w-md">
        <form onSubmit={createWebhook} className="space-y-3 text-xs">
          <SaInput label="Name" required value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} />
          <SaInput label="Endpoint URL (HTTPS)" required value={whForm.url} onChange={(e) => setWhForm({ ...whForm, url: e.target.value })} />
          <SaInput label="Events (comma separated)" required value={whForm.events} onChange={(e) => setWhForm({ ...whForm, events: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <SaButton type="button" variant="secondary" onClick={() => setWhModal(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Register
            </SaButton>
          </div>
        </form>
      </SaModal>

      <SaConfirmModal
        open={Boolean(revokeKeyId)}
        onClose={() => setRevokeKeyId(null)}
        title="Revoke API Key"
        message="This permanently invalidates the key. Integrations using it will stop authenticating."
        confirmLabel="Revoke"
        onConfirm={() => (revokeKeyId ? revokeKey(revokeKeyId) : Promise.resolve())}
      />
      <SaConfirmModal
        open={Boolean(deleteWhId)}
        onClose={() => setDeleteWhId(null)}
        title="Delete Webhook"
        message="Remove this webhook endpoint from ANEXA?"
        confirmLabel="Delete"
        onConfirm={() => (deleteWhId ? deleteWebhook(deleteWhId) : Promise.resolve())}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 11. SUPPORT CENTER
// ---------------------------------------------------------------------------
interface SupportTicketRow {
  id: string;
  ticketNumber: string;
  organizationName: string;
  requesterName: string;
  requesterEmail: string;
  category: string;
  priority: string;
  status: string;
  subject: string;
  description: string;
  assignedTo: string;
  resolutionNote?: string;
  internalNotes: { id: string; author: string; text: string; createdAt: string }[];
  createdAt: string;
}

export function SupportCenterPage({ focusId }: { focusId?: string }) {
  const { notify } = useToast();
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState('all');
  const [active, setActive] = useState<SupportTicketRow | null>(null);
  const [note, setNote] = useState('');
  const [resolution, setResolution] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    requesterName: '',
    requesterEmail: '',
    category: 'support',
    priority: 'medium',
    subject: '',
    description: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ tickets: SupportTicketRow[] }>('/superadmin/support');
      setTickets(res.tickets);
      if (focusId) {
        const hit = res.tickets.find((t) => t.id === focusId);
        if (hit) {
          setActive(hit);
          setResolution(hit.resolutionNote || '');
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load tickets.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, focusId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = tickets.filter((t) => catFilter === 'all' || t.category === catFilter);

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/superadmin/support', { method: 'POST', body: JSON.stringify(form) });
      notify('Ticket created.', 'success');
      setCreateOpen(false);
      setForm({ requesterName: '', requesterEmail: '', category: 'support', priority: 'medium', subject: '', description: '' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create ticket.', 'error');
    }
  }

  async function patchTicket(id: string, body: Record<string, unknown>, message: string) {
    try {
      const res = await apiRequest<{ ticket: SupportTicketRow }>(`/superadmin/support/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      notify(message, 'success');
      setActive((prev) => (prev ? { ...prev, ...res.ticket } : null));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  if (loading && tickets.length === 0) return <SaLoading />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Support Center"
        description="Unified desk for support tickets, user reports, organization disputes, hackathon complaints, and product feedback."
        actions={
          <SaButton size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Ticket
          </SaButton>
        }
      />

      <SaTabs
        value={catFilter}
        onChange={setCatFilter}
        options={[
          { value: 'all', label: `All (${tickets.length})` },
          { value: 'support', label: 'Support' },
          { value: 'user_report', label: 'User Reports' },
          { value: 'org_dispute', label: 'Org Disputes' },
          { value: 'event_complaint', label: 'Event Complaints' },
          { value: 'feedback', label: 'Feedback' },
        ]}
      />

      <SaCard className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
              <th className="py-3 px-4 font-medium">Ticket</th>
              <th className="py-3 px-4 font-medium">Category</th>
              <th className="py-3 px-4 font-medium">Priority</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Assignee</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {filtered.map((t) => (
              <tr key={t.id} className="hover:bg-[#F7F8FC] dark:hover:bg-[#17243B]/60">
                <td className="py-3 px-4">
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">{t.subject}</p>
                  <p className="text-[11px] text-[#667085]">
                    {t.ticketNumber} · {t.requesterName} · {t.organizationName}
                  </p>
                </td>
                <td className="py-3 px-4 text-[#475569] dark:text-[#CBD5E1]">{t.category.replace(/_/g, ' ')}</td>
                <td className="py-3 px-4">
                  <SaStatus status={t.priority} />
                </td>
                <td className="py-3 px-4">
                  <SaStatus status={t.status} />
                </td>
                <td className="py-3 px-4 text-[#667085]">{t.assignedTo}</td>
                <td className="py-3 px-4 text-right">
                  <SaButton
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setActive(t);
                      setResolution(t.resolutionNote || '');
                    }}
                  >
                    Open
                  </SaButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SaCard>

      <SaDrawer open={Boolean(active)} onClose={() => setActive(null)} title={active?.subject || 'Ticket'} subtitle={active?.ticketNumber}>
        {active && (
          <div className="space-y-5 text-xs">
            <p className="text-[#475569] dark:text-[#CBD5E1] leading-relaxed p-3 rounded bg-[#F7F8FC] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#26354B]">
              {active.description}
            </p>
            <div className="grid sm:grid-cols-3 gap-3">
              <SaSelect
                label="Status"
                value={active.status}
                onChange={(e) => void patchTicket(active.id, { status: e.target.value }, 'Status updated.')}
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="waiting">Waiting</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </SaSelect>
              <SaSelect
                label="Priority"
                value={active.priority}
                onChange={(e) => void patchTicket(active.id, { priority: e.target.value }, 'Priority updated.')}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </SaSelect>
              <SaInput
                label="Assigned To"
                defaultValue={active.assignedTo}
                onBlur={(e) => void patchTicket(active.id, { assignedTo: e.target.value }, 'Assignee updated.')}
              />
            </div>

            <div className="space-y-2">
              <SaTextarea label="Resolution Summary" rows={2} value={resolution} onChange={(e) => setResolution(e.target.value)} />
              <SaButton
                size="sm"
                variant="navy"
                onClick={() => void patchTicket(active.id, { resolutionNote: resolution }, 'Resolution saved.')}
              >
                Save Resolution
              </SaButton>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[#667085]">Internal Support Notes</h4>
              <div className="flex gap-2">
                <div className="flex-1">
                  <SaInput placeholder="Add internal note..." value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
                <SaButton
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    if (!note.trim()) return;
                    await patchTicket(active.id, { internalNote: note.trim() }, 'Note added.');
                    setNote('');
                  }}
                >
                  Add
                </SaButton>
              </div>
              {active.internalNotes.map((n) => (
                <div key={n.id} className="p-2.5 rounded border border-[#E5E7EB] dark:border-[#26354B]">
                  <p className="text-[#101828] dark:text-[#F8FAFC]">{n.text}</p>
                  <p className="text-[11px] text-[#667085] mt-0.5">
                    {n.author} · {formatDateTime(n.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </SaDrawer>

      <SaModal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Support Ticket">
        <form onSubmit={createTicket} className="space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <SaInput label="Requester Name" required value={form.requesterName} onChange={(e) => setForm({ ...form, requesterName: e.target.value })} />
            <SaInput label="Requester Email" required type="email" value={form.requesterEmail} onChange={(e) => setForm({ ...form, requesterEmail: e.target.value })} />
            <SaSelect label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="support">Support</option>
              <option value="user_report">User Report</option>
              <option value="org_dispute">Org Dispute</option>
              <option value="event_complaint">Event Complaint</option>
              <option value="feedback">Feedback</option>
            </SaSelect>
            <SaSelect label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </SaSelect>
          </div>
          <SaInput label="Subject" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          <SaTextarea label="Description" required rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <SaButton type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Create Ticket
            </SaButton>
          </div>
        </form>
      </SaModal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 13. TRUST & INTEGRITY CENTER
// ---------------------------------------------------------------------------
interface TrustCaseRow {
  id: string;
  caseNumber: string;
  type: string;
  severity: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  summary: string;
  evidence: string;
  source: string;
  status: string;
  resolutionNote?: string;
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  createdAt: string;
}

interface TrustResponse {
  cases: TrustCaseRow[];
  similarityAlerts: { submissionId: string; teamName: string; title: string; similarityScore: number; matchedTeamName?: string; status: string }[];
  verificationHistory: { id: string; organizationName: string; status: string; reviewer: string; note: string; createdAt: string }[];
  trustIndicators: { verifiedOrgPct: number; mfaAdminPct: number; humanReviewRequired: boolean };
}

export function TrustIntegrityPage() {
  const { notify } = useToast();
  const [data, setData] = useState<TrustResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [reviewCase, setReviewCase] = useState<TrustCaseRow | null>(null);
  const [reviewStatus, setReviewStatus] = useState('investigating');
  const [reviewNote, setReviewNote] = useState('');
  const [form, setForm] = useState({
    type: 'dispute',
    severity: 'medium',
    entityType: 'submission',
    entityId: '',
    entityLabel: '',
    summary: '',
    evidence: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<TrustResponse>('/superadmin/trust');
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load trust center.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openCase(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/superadmin/trust/cases', { method: 'POST', body: JSON.stringify(form) });
      notify('Investigation case opened for manual review.', 'success');
      setCreateOpen(false);
      setForm({ type: 'dispute', severity: 'medium', entityType: 'submission', entityId: '', entityLabel: '', summary: '', evidence: '' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to open case.', 'error');
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewCase) return;
    try {
      await apiRequest(`/superadmin/trust/cases/${reviewCase.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: reviewStatus, note: reviewNote.trim() }),
      });
      notify('Case review recorded.', 'success');
      setReviewCase(null);
      setReviewNote('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save review.', 'error');
    }
  }

  if (loading && !data) return <SaLoading />;
  if (!data) return <SaEmpty title="Trust Center unavailable" description="Could not load integrity cases." />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Trust & Integrity Center"
        description="Human-reviewed investigation cases, similarity signals, disputes, and transparent verification history."
        actions={
          <SaButton size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Open Case
          </SaButton>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <SaMetric label="Verified Organizations" value={`${data.trustIndicators.verifiedOrgPct}%`} tone="teal" />
        <SaMetric label="Admin MFA Coverage" value={`${data.trustIndicators.mfaAdminPct}%`} tone="blue" />
        <SaMetric label="Automated Punishment" value="Disabled" note="Human review required on every case" />
      </div>

      <SaCard className="p-4 space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Investigation Cases ({data.cases.length})</h3>
        <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
          {data.cases.map((c) => (
            <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[#667085]">{c.caseNumber}</span>
                  <span className="font-semibold text-[#101828] dark:text-[#F8FAFC]">{c.entityLabel}</span>
                  <SaStatus status={c.severity} />
                  <SaStatus status={c.status} />
                </div>
                <p className="text-[#475569] dark:text-[#CBD5E1] mt-1">{c.summary}</p>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  Source: {c.source.replace(/_/g, ' ')} · Evidence: {c.evidence}
                </p>
              </div>
              <SaButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  setReviewCase(c);
                  setReviewStatus(c.status);
                  setReviewNote('');
                }}
              >
                Review
              </SaButton>
            </div>
          ))}
        </div>
      </SaCard>

      <div className="grid lg:grid-cols-2 gap-4 text-xs">
        <SaCard className="p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Submission Similarity Alerts</h3>
          {data.similarityAlerts.length === 0 ? (
            <p className="text-[#667085]">No elevated similarity scores detected.</p>
          ) : (
            data.similarityAlerts.map((s) => (
              <div key={s.submissionId} className="p-2.5 rounded border border-[#E5E7EB] dark:border-[#26354B] flex justify-between gap-2">
                <div>
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">{s.title}</p>
                  <p className="text-[11px] text-[#667085]">
                    {s.teamName} {s.matchedTeamName ? `vs ${s.matchedTeamName}` : ''}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-semibold text-[#B45309] dark:text-[#F59E0B]">{s.similarityScore}%</p>
                  <SaStatus status={s.status} />
                </div>
              </div>
            ))
          )}
        </SaCard>

        <SaCard className="p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Organization Verification History</h3>
          {data.verificationHistory.map((v) => (
            <div key={v.id} className="p-2.5 rounded border border-[#E5E7EB] dark:border-[#26354B]">
              <div className="flex justify-between">
                <span className="font-medium text-[#101828] dark:text-[#F8FAFC]">{v.organizationName}</span>
                <SaStatus status={v.status} />
              </div>
              <p className="text-[11px] text-[#667085] mt-0.5">
                {v.reviewer} · {v.note} · {formatShortDate(v.createdAt)}
              </p>
            </div>
          ))}
        </SaCard>
      </div>

      <SaModal open={createOpen} onClose={() => setCreateOpen(false)} title="Open Manual Investigation Case">
        <form onSubmit={openCase} className="space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <SaSelect label="Case Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="dispute">Dispute</option>
              <option value="submission_similarity">Submission Similarity</option>
              <option value="evaluation_anomaly">Evaluation Anomaly</option>
              <option value="registration_anomaly">Registration Anomaly</option>
              <option value="org_verification">Org Verification</option>
            </SaSelect>
            <SaSelect label="Severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </SaSelect>
            <SaInput label="Entity ID" required value={form.entityId} onChange={(e) => setForm({ ...form, entityId: e.target.value })} />
            <SaInput label="Entity Label" required value={form.entityLabel} onChange={(e) => setForm({ ...form, entityLabel: e.target.value })} />
          </div>
          <SaTextarea label="Summary" required rows={2} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
          <SaTextarea label="Evidence / Context" rows={2} value={form.evidence} onChange={(e) => setForm({ ...form, evidence: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <SaButton type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Open Case
            </SaButton>
          </div>
        </form>
      </SaModal>

      <SaModal open={Boolean(reviewCase)} onClose={() => setReviewCase(null)} title={`Human Review: ${reviewCase?.caseNumber || ''}`}>
        {reviewCase && (
          <form onSubmit={submitReview} className="space-y-3 text-xs">
            <p className="text-[#475569] dark:text-[#CBD5E1]">{reviewCase.summary}</p>
            <SaSelect label="Decision Status" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </SaSelect>
            <SaTextarea
              label="Human Review Note (required)"
              required
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
            />
            <div className="space-y-1.5 pt-2 border-t border-[#E5E7EB] dark:border-[#26354B]">
              <p className="font-semibold text-[#667085]">Case History</p>
              {reviewCase.history.map((h) => (
                <p key={h.id} className="text-[11px] text-[#475569] dark:text-[#CBD5E1]">
                  {h.actor} ({h.action}): {h.note}
                </p>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <SaButton type="button" variant="secondary" onClick={() => setReviewCase(null)}>
                Cancel
              </SaButton>
              <SaButton type="submit" variant="primary">
                Record Review
              </SaButton>
            </div>
          </form>
        )}
      </SaModal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 14. PLATFORM SETTINGS
// ---------------------------------------------------------------------------
interface PlatformSettingsState {
  platformName: string;
  tagline: string;
  logoUrl: string;
  supportEmail: string;
  homepageBannerTitle: string;
  homepageBannerText: string;
  homepageBannerEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  enforce2FAForAdmins: boolean;
  sessionTimeoutHours: number;
  maxFailedLoginAlerts: number;
  allowPublicRegistration: boolean;
  allowNewOrganizations: boolean;
  emailSenderName: string;
  emailFromAddress: string;
  digestNotificationsEnabled: boolean;
  country: string;
  currency: 'INR';
  timezone: string;
  gstRatePct: number;
  featureFlags: {
    aiIntelligenceCenter: boolean;
    codingChallenges: boolean;
    publicCertificates: boolean;
    sponsorPortal: boolean;
    webhookDelivery: boolean;
    teamMatching: boolean;
  };
}

export function PlatformSettingsPage() {
  const { notify } = useToast();
  const [settings, setSettings] = useState<PlatformSettingsState | null>(null);
  const [featured, setFeatured] = useState<{ id: string; title: string; status: string; featured: boolean }[]>([]);
  const [integrations, setIntegrations] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [maintConfirm, setMaintConfirm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        settings: PlatformSettingsState;
        featuredHackathons: { id: string; title: string; status: string; featured: boolean }[];
        integrations: Record<string, boolean>;
      }>('/superadmin/settings');
      setSettings(res.settings);
      setFeatured(res.featuredHackathons);
      setIntegrations(res.integrations);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(patch?: Partial<PlatformSettingsState>) {
    if (!settings) return;
    try {
      const payload = patch || settings;
      const res = await apiRequest<{ settings: PlatformSettingsState }>('/superadmin/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setSettings(res.settings);
      notify('Platform settings saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    }
  }

  async function toggleFeatured(id: string, current: boolean) {
    try {
      await apiRequest(`/superadmin/hackathons/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ featured: !current }),
      });
      notify('Featured hackathon updated.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  }

  if (loading && !settings) return <SaLoading />;
  if (!settings) return <SaEmpty title="Settings unavailable" description="Could not load platform configuration." />;

  return (
    <div className="space-y-5 text-xs">
      <SaPageHeader
        title="Platform Settings"
        description="Global branding, homepage banners, featured hackathons, email configuration, maintenance mode, and feature flags."
        actions={
          <SaButton variant="primary" size="sm" onClick={() => void save()}>
            Save All Settings
          </SaButton>
        }
      />

      <div className="grid lg:grid-cols-2 gap-4">
        <SaCard className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Branding & Identity</h3>
          <SaInput label="Platform Name" value={settings.platformName} onChange={(e) => setSettings({ ...settings, platformName: e.target.value })} />
          <SaInput label="Tagline" value={settings.tagline} onChange={(e) => setSettings({ ...settings, tagline: e.target.value })} />
          <SaInput label="Logo URL (https://)" value={settings.logoUrl} onChange={(e) => setSettings({ ...settings, logoUrl: e.target.value })} />
          <SaInput label="Support Email" value={settings.supportEmail} onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })} />
        </SaCard>

        <SaCard className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Homepage Banner</h3>
          <label className="flex items-center justify-between">
            <span>Display announcement banner on public homepage</span>
            <input
              type="checkbox"
              checked={settings.homepageBannerEnabled}
              onChange={(e) => setSettings({ ...settings, homepageBannerEnabled: e.target.checked })}
            />
          </label>
          <SaInput
            label="Banner Title"
            value={settings.homepageBannerTitle}
            onChange={(e) => setSettings({ ...settings, homepageBannerTitle: e.target.value })}
          />
          <SaTextarea
            label="Banner Copy"
            rows={2}
            value={settings.homepageBannerText}
            onChange={(e) => setSettings({ ...settings, homepageBannerText: e.target.value })}
          />
        </SaCard>

        <SaCard className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Email & Notifications</h3>
          <SaInput
            label="Sender Name"
            value={settings.emailSenderName}
            onChange={(e) => setSettings({ ...settings, emailSenderName: e.target.value })}
          />
          <SaInput
            label="From Address"
            value={settings.emailFromAddress}
            onChange={(e) => setSettings({ ...settings, emailFromAddress: e.target.value })}
          />
          <label className="flex items-center justify-between pt-1">
            <span>Enable Digest Notifications</span>
            <input
              type="checkbox"
              checked={settings.digestNotificationsEnabled}
              onChange={(e) => setSettings({ ...settings, digestNotificationsEnabled: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between">
            <span>Allow New Organizations</span>
            <input
              type="checkbox"
              checked={settings.allowNewOrganizations}
              onChange={(e) => setSettings({ ...settings, allowNewOrganizations: e.target.checked })}
            />
          </label>
        </SaCard>

        <SaCard className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Maintenance Mode</h3>
          <p className="text-[#667085]">When enabled, displays a platform maintenance flag across health monitors.</p>
          <SaTextarea
            label="Maintenance Message"
            rows={2}
            value={settings.maintenanceMessage}
            onChange={(e) => setSettings({ ...settings, maintenanceMessage: e.target.value })}
          />
          <SaButton
            size="sm"
            variant={settings.maintenanceMode ? 'primary' : 'danger'}
            onClick={() => setMaintConfirm(true)}
          >
            {settings.maintenanceMode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
          </SaButton>
        </SaCard>

        <SaCard className="p-5 space-y-3 lg:col-span-2">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Region, Currency & Tax (India)</h3>
          <p className="text-[#667085]">Defaults applied to billing ledgers, invoices, dates, and printable reports across the platform.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <SaInput
              label="Operating Country"
              value={settings.country}
              onChange={(e) => setSettings({ ...settings, country: e.target.value })}
            />
            <SaSelect
              label="Base Currency"
              value={settings.currency}
              onChange={(e) => setSettings({ ...settings, currency: e.target.value as 'INR' })}
            >
              <option value="INR">INR (₹) — Indian Rupee</option>
            </SaSelect>
            <SaInput
              label="Default Timezone"
              value={settings.timezone}
              onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
            />
            <SaInput
              label="GST Rate (%)"
              type="number"
              min={0}
              max={28}
              value={settings.gstRatePct}
              onChange={(e) => setSettings({ ...settings, gstRatePct: Number(e.target.value) })}
            />
          </div>
        </SaCard>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <SaCard className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Platform Feature Flags</h3>
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {(
              [
                ['aiIntelligenceCenter', 'AI Intelligence Center'],
                ['codingChallenges', 'Coding Challenges'],
                ['publicCertificates', 'Public Certificate Verification'],
                ['sponsorPortal', 'Sponsor & Partner Portal'],
                ['webhookDelivery', 'Outbound Webhook Delivery'],
                ['teamMatching', 'Participant Team Matching'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="py-2.5 flex items-center justify-between">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={settings.featureFlags[k]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      featureFlags: { ...settings.featureFlags, [k]: e.target.checked },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </SaCard>

        <SaCard className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Featured Hackathons</h3>
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
            {featured.map((h) => (
              <div key={h.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC] truncate">{h.title}</p>
                  <SaStatus status={h.status} />
                </div>
                <SaButton size="sm" variant={h.featured ? 'primary' : 'secondary'} onClick={() => void toggleFeatured(h.id, h.featured)}>
                  {h.featured ? 'Featured' : 'Feature'}
                </SaButton>
              </div>
            ))}
          </div>
        </SaCard>
      </div>

      <SaCard className="p-5 space-y-2">
        <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Environment Integration Status</h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
          {Object.entries(integrations).map(([k, ok]) => (
            <div key={k} className="p-3 rounded border border-[#E5E7EB] dark:border-[#26354B] flex items-center justify-between">
              <span className="capitalize font-medium">{k}</span>
              <SaStatus status={ok ? 'active' : 'pending'} />
            </div>
          ))}
        </div>
      </SaCard>

      <SaConfirmModal
        open={maintConfirm}
        onClose={() => setMaintConfirm(false)}
        title={settings.maintenanceMode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
        message={
          settings.maintenanceMode
            ? 'Clear the maintenance mode flag and return platform status to operational?'
            : 'Enable platform maintenance mode? This is logged in the audit trail.'
        }
        confirmLabel={settings.maintenanceMode ? 'Disable' : 'Enable'}
        danger={!settings.maintenanceMode}
        onConfirm={() => save({ maintenanceMode: !settings.maintenanceMode })}
      />
    </div>
  );
}
