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
  Bell,
  Download,
  FileText,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatINR, formatShortDate, getAuthToken } from '../../lib/api';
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
// 10. DOCUMENTS & FILES
// ---------------------------------------------------------------------------
interface AdminDocsData {
  documents: { id: string; title: string; category: string; fileName: string; urlOrRef: string; visibility: string; version: number; uploadedBy: string; updatedAt: string }[];
  hackathons: { id: string; title: string }[];
  capabilities: { canUpload: boolean; canManage: boolean };
}

export function AdminDocumentsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<AdminDocsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title: '', category: 'sponsorship', fileName: '', urlOrRef: '', visibility: 'admins', hackathonId: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminDocsData>('/admin/documents');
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

  const filtered = data.documents.filter((d) => {
    if (cat !== 'all' && d.category !== cat) return false;
    if (search && !`${d.title} ${d.fileName}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Documents &amp; Files
          </h1>
          <MetaLine items={[`${data.documents.length} authorized records`, 'Sensitive categories filtered by role permissions']} />
        </div>
        {data.capabilities.canUpload && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Upload Metadata
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or filename..." className="min-w-[220px]" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="min-w-[160px]">
          <option value="all">All Permitted Categories</option>
          <option value="sponsorship">Sponsorship</option>
          <option value="financial">Financial</option>
          <option value="hackathon">Hackathon</option>
          <option value="policy">Policy</option>
          <option value="verification">Verification</option>
          <option value="other">Other</option>
        </Select>
      </div>

      <Surface className="p-5 overflow-x-auto">
        {filtered.length === 0 ? (
          <EmptyState title="No matching documents" description="Only documents within your authorized categories and scope are visible." />
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Document</th>
                <th className="py-2 px-3 font-medium">Category</th>
                <th className="py-2 px-3 font-medium">Visibility</th>
                <th className="py-2 px-3 font-medium">Version</th>
                <th className="py-2 pl-3 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => (
                <tr key={d.id} className="border-b glass-divider last:border-b-0">
                  <td className="py-3 pr-3">
                    <div className="flex items-start gap-2">
                      <FileText className="w-4 h-4 text-[#2563EB] dark:text-[#93C5FD] mt-0.5 shrink-0" />
                      <div>
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{d.title}</p>
                        <p className="text-[11px] text-[#64748B]">{d.fileName} · {d.urlOrRef}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 capitalize">{d.category}</td>
                  <td className="py-3 px-3"><StatusText status="verified" /></td>
                  <td className="py-3 px-3 tabular-nums">v{d.version}</td>
                  <td className="py-3 pl-3 text-[#64748B]">{formatShortDate(d.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Surface>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Document Metadata" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="sponsorship">Sponsorship</option>
              <option value="financial">Financial</option>
              <option value="hackathon">Hackathon</option>
              <option value="policy">Policy</option>
              <option value="other">Other</option>
            </Select>
            <Select label="Visibility" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}>
              <option value="admins">Admins</option>
              <option value="organizers">Organizers</option>
              <option value="public">Public</option>
            </Select>
          </div>
          <Input label="File Name" value={form.fileName} onChange={(e) => setForm({ ...form, fileName: e.target.value })} />
          <Input label="Path / Reference URL" value={form.urlOrRef} onChange={(e) => setForm({ ...form, urlOrRef: e.target.value })} />
          <Select label="Hackathon (optional)" value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
            <option value="">Organization-wide</option>
            {data.hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                await apiRequest('/admin/documents', { method: 'POST', body: JSON.stringify({ ...form, hackathonId: form.hackathonId || undefined }) });
                notify('Uploaded', 'Document added to organization vault.', 'success');
                setModalOpen(false);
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
// 11. ANALYTICS & REPORTS (permission-filtered)
// ---------------------------------------------------------------------------
interface AdminAnalyticsData {
  hackathons: { id: string; title: string }[];
  canExport: boolean;
  authorizedSections: { canFinance: boolean; canSponsors: boolean; canHackathons: boolean; canMembers: boolean };
  tasksSummary: { total: number; completed: number; inProgress: number; blocked: number };
  eventComparison?: { name: string; registrations: number; teams: number; submissions: number }[];
  totalRegistrations?: number;
  totalTeams?: number;
  sponsorshipStats?: { confirmedInr: number; pipelineInr: number; totalRecords: number };
  financeStats?: { approvedSpentInr: number; pendingInr: number };
  memberStats?: { total: number; active: number; pendingRequests: number };
}

export function AdminAnalyticsPage() {
  const { notify } = useToast();
  const [hackathonId, setHackathonId] = useState('all');
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminAnalyticsData>(`/admin/analytics?hackathonId=${hackathonId}`);
      setData(res);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, hackathonId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async (type: 'tasks' | 'hackathons' | 'sponsors' | 'finance') => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/v1/admin/analytics/export?type=${type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Export blocked.' }));
        throw new Error(err.error || 'Export blocked.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `anexa-admin-${type}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('Report exported', `Downloaded anexa-admin-${type}.csv.`, 'success');
    } catch (err) {
      notify('Export blocked', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Analytics &amp; Reports
          </h1>
          <MetaLine items={['Filtered strictly to your authorized modules and scope']} />
        </div>
        <Select value={hackathonId} onChange={(e) => setHackathonId(e.target.value)} className="min-w-[180px]">
          <option value="all">All Permitted Events</option>
          {data.hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
        </Select>
      </div>

      {data.canExport && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void exportCsv('tasks')}>
            <Download className="w-3.5 h-3.5" /> Export Tasks CSV
          </Button>
          {data.authorizedSections.canHackathons && (
            <Button variant="secondary" size="sm" onClick={() => void exportCsv('hackathons')}>
              <Download className="w-3.5 h-3.5" /> Export Hackathons CSV
            </Button>
          )}
          {data.authorizedSections.canSponsors && (
            <Button variant="secondary" size="sm" onClick={() => void exportCsv('sponsors')}>
              <Download className="w-3.5 h-3.5" /> Export Sponsors CSV
            </Button>
          )}
          {data.authorizedSections.canFinance && (
            <Button variant="secondary" size="sm" onClick={() => void exportCsv('finance')}>
              <Download className="w-3.5 h-3.5" /> Export Finance CSV
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Assigned Tasks" value={data.tasksSummary.total} note={`${data.tasksSummary.completed} completed · ${data.tasksSummary.blocked} blocked`} />
        {data.totalRegistrations !== undefined && (
          <MetricBlock label="Registrations" value={data.totalRegistrations} note={`${data.totalTeams || 0} teams`} />
        )}
        {data.sponsorshipStats && (
          <MetricBlock label="Sponsor Confirmed" value={formatINR(data.sponsorshipStats.confirmedInr)} note={`${formatINR(data.sponsorshipStats.pipelineInr)} pipeline`} />
        )}
        {data.financeStats && (
          <MetricBlock label="Approved Expenses" value={formatINR(data.financeStats.approvedSpentInr)} note={`${formatINR(data.financeStats.pendingInr)} pending`} />
        )}
        {data.memberStats && (
          <MetricBlock label="Org Members" value={data.memberStats.total} note={`${data.memberStats.active} active`} />
        )}
      </div>

      {data.eventComparison && data.eventComparison.length > 0 && (
        <Surface className="p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Authorized Event Performance</h2>
          <div className="h-60 mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.eventComparison} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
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
          </div>
        </Surface>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 12. AI ADMIN ASSISTANT (bounded strictly to permissions)
// ---------------------------------------------------------------------------
const ADMIN_PROMPTS = [
  'Summarize my assigned tasks and upcoming deadlines',
  'Suggest priorities for my open responsibilities',
  'Summarize my authorized sponsor enquiries & follow-ups',
  'Draft a sponsorship follow-up email using approved packages',
  'Summarize hackathon progress within my scope',
];

export function AdminAIAssistantPage() {
  const { notify } = useToast();
  const [status, setStatus] = useState<{ configured: boolean; notice: string } | null>(null);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void apiRequest<{ configured: boolean; notice: string }>('/admin/ai/status')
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
      const res = await apiRequest<{ answer: string }>('/admin/ai/assistant', {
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
          AI Admin Assistant
        </h1>
        <MetaLine items={['Advisory only', 'Cannot see or disclose data outside your assigned permissions']} />
      </div>
      {status && (
        <Surface className={`p-4 text-xs ${status.configured ? 'text-[#0D9488] dark:text-[#2DD4BF]' : 'text-[#B45309] dark:text-[#FBBF24]'}`}>
          {status.notice}
        </Surface>
      )}
      <div className="flex flex-wrap gap-2">
        {ADMIN_PROMPTS.map((p) => (
          <Button key={p} variant="secondary" size="sm" onClick={() => void send(p)} disabled={sending}>
            <Sparkles className="w-3.5 h-3.5" /> {p}
          </Button>
        ))}
      </div>
      <Surface className="p-5 flex flex-col gap-4 min-h-[360px]">
        <div className="flex-1 space-y-3 overflow-y-auto hs-scrollbar max-h-[420px]">
          {messages.length === 0 ? (
            <EmptyState title="Ask about your delegated work" description="Draft sponsorship outreach from approved packages, review upcoming task deadlines, or summarize authorized event progress." />
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user' ? 'ml-auto max-w-[85%] glass-btn-primary text-white' : 'mr-auto max-w-[90%] glass-subtle text-[#0F172A] dark:text-[#F1F5F9]'
                }`}
              >
                {m.content}
              </div>
            ))
          )}
        </div>
        <form className="flex gap-2 pt-3 border-t glass-divider" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about tasks, deadlines, sponsors, or events..."
            className="flex-1 px-3.5 py-2 text-sm rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
          />
          <Button type="submit" size="sm" disabled={sending || !input.trim()}>
            <Send className="w-3.5 h-3.5" /> Ask
          </Button>
        </form>
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 13. NOTIFICATIONS & ACTIVITY CENTER
// ---------------------------------------------------------------------------
export function AdminNotificationsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<{
    notifications: { id: string; title: string; body: string; read: boolean; createdAt: string }[];
    activity: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
    prefs: Record<string, boolean>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>('/admin/notifications');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Notifications &amp; Activity
          </h1>
          <MetaLine items={[`${data.notifications.filter((n) => !n.read).length} unread alert(s)`]} />
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            await apiRequest('/admin/notifications/read-all', { method: 'POST' });
            notify('Marked read', 'All notifications marked as read.', 'info');
            await load();
          }}
        >
          Mark All Read
        </Button>
      </div>

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Alert Preferences</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          {(['tasks', 'approvals', 'sponsorship', 'finance', 'announcements', 'deadlines'] as const).map((k) => (
            <label key={k} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(data.prefs[k])}
                onChange={async () => {
                  const next = { ...data.prefs, [k]: !data.prefs[k] };
                  await apiRequest('/admin/notifications/prefs', { method: 'PATCH', body: JSON.stringify({ [k]: !data.prefs[k] }) });
                  setData({ ...data, prefs: next });
                }}
              />
              <span className="capitalize">{k}</span>
            </label>
          ))}
        </div>
      </Surface>

      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Alerts</h2>
          {data.notifications.length === 0 ? (
            <EmptyState title="No alerts" description="Task assignments, approval updates, and permission changes will appear here." />
          ) : (
            <div className="space-y-2">
              {data.notifications.map((n) => (
                <div key={n.id} className="p-3 rounded-xl glass-subtle flex items-start justify-between gap-2">
                  <div>
                    <p className={`text-xs font-semibold ${n.read ? 'text-[#64748B]' : 'text-[#0F172A] dark:text-[#F8FAFC]'}`}>
                      <Bell className="w-3 h-3 inline mr-1.5" />{n.title}
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">{n.body}</p>
                    <p className="text-[10px] text-[#64748B] mt-1">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {!n.read && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await apiRequest(`/admin/notifications/${n.id}/read`, { method: 'POST' });
                        await load();
                      }}
                    >
                      Read
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Relevant Activity Log</h2>
          <div className="divide-y glass-divider text-xs">
            {data.activity.map((a) => (
              <div key={a.id} className="py-2.5">
                <p className="font-medium">{a.details}</p>
                <p className="text-[11px] text-[#64748B]">{a.actorName} · {a.action} · {formatDateTime(a.createdAt)}</p>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 14. ADMIN PROFILE & SETTINGS (Read-Only Permission Overview)
// ---------------------------------------------------------------------------
export function AdminProfilePage({ onSyncPermissions }: { onSyncPermissions: () => Promise<void> }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    profile: { id: string; name: string; email: string; headline: string; avatarInitials: string; mfaEnabled: boolean } | null;
    assignedRoles: { id: string; name: string; description: string; permissions: string[] }[];
    permissions: string[];
    scopedHackathons: { id: string; title: string }[] | null;
    sessions: { id: string; device: string; status: string; lastActiveAt: string }[];
  } | null>(null);
  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await apiRequest<NonNullable<typeof data>>('/admin/profile');
    setData(res);
    setName(res.profile?.name || '');
    setHeadline(res.profile?.headline || '');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data || !data.profile) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Admin Profile &amp; Settings
          </h1>
          <MetaLine items={[data.profile.email, 'Assigned permissions are read-only (managed by Organization Owner)']} />
        </div>
        <Button variant="secondary" size="sm" onClick={() => void onSyncPermissions().then(load)}>
          Refresh Access
        </Button>
      </div>

      <Surface className="p-5 space-y-4">
        <h2 className="text-sm font-semibold">Account Details</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="Full Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Headline / Title" value={headline} onChange={(e) => setHeadline(e.target.value)} />
        </div>
        <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t glass-divider">
          <Input label="Current Password (for password change)" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          <Input label="New Password (optional)" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </div>
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await apiRequest('/admin/profile', {
                  method: 'PATCH',
                  body: JSON.stringify({
                    name,
                    headline,
                    ...(newPassword ? { currentPassword, newPassword } : {}),
                  }),
                });
                notify('Profile saved', 'Your account preferences were updated.', 'success');
                setCurrentPassword('');
                setNewPassword('');
                await load();
              } catch (err) {
                notify('Update failed', (err as Error).message, 'error');
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </Button>
        </div>
      </Surface>

      <Surface className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
          <h2 className="text-sm font-semibold">Assigned Roles &amp; Permissions (Read-Only)</h2>
        </div>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Scope: {data.scopedHackathons ? data.scopedHackathons.map((h) => h.title).join(', ') : 'Organization-wide for permitted modules'}
        </p>
        <div className="grid md:grid-cols-2 gap-3">
          {data.assignedRoles.length === 0 ? (
            <p className="text-xs text-[#64748B]">No custom roles currently assigned.</p>
          ) : (
            data.assignedRoles.map((r) => (
              <div key={r.id} className="p-3.5 rounded-xl glass-subtle space-y-1.5">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</p>
                <p className="text-[11px] text-[#64748B]">{r.description}</p>
                <p className="text-[11px] text-[#0D9488] dark:text-[#2DD4BF]">{r.permissions.length} permission(s)</p>
              </div>
            ))
          )}
        </div>
        <div className="pt-2 border-t glass-divider flex flex-wrap gap-1.5">
          {data.permissions.map((p) => (
            <span key={p} className="px-2 py-0.5 text-[11px] rounded-lg glass-subtle text-[#475569] dark:text-[#CBD5E1]">
              {p}
            </span>
          ))}
        </div>
      </Surface>
    </div>
  );
}
