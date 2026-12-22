import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Plus, ShieldCheck, Sparkles, UserMinus, UserPlus } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, EmptyState, Input, MetaLine, Modal, Select, SkeletonRows, StatusText, Surface, Textarea } from '../ui';
import { moduleLabel, repRoleLabel, type SponsorRepRole, type SponsorSection } from './sponsorTypes';

const AI_MODES = [
  { id: 'matchmaking', label: 'Hackathon Matchmaking', desc: 'Find best-fit events based on your industry, domains, and INR budget.' },
  { id: 'proposal_draft', label: 'Draft Proposal', desc: 'Structure objectives, benefits, and activation plans for a target hackathon.' },
  { id: 'package_compare', label: 'Compare Packages', desc: 'Highlight branding, promotion, and exclusivity differences across tiers.' },
  { id: 'custom_request', label: 'Custom Package Brief', desc: 'Outline tailored sponsorship terms for organization review.' },
  { id: 'message_draft', label: 'Draft Org Message', desc: 'Prepare a polite, editable message to partner contacts.' },
  { id: 'roi_summary', label: 'Verified ROI Summary', desc: 'Summarize confirmed spend, participation, and deliverable progress.' },
] as const;

export function SponsorAIAssistantPage() {
  const { notify } = useToast();
  const [mode, setMode] = useState<typeof AI_MODES[number]['id']>('matchmaking');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<{
    title: string;
    summary: string;
    recommendations: string[];
    caveats: string[];
    draftText?: string;
  } | null>(null);

  const run = async () => {
    setLoading(true);
    setErrorMsg('');
    setResult(null);
    try {
      const res = await apiRequest<{
        result: NonNullable<typeof result>;
      }>('/sponsor/ai/assist', {
        method: 'POST',
        body: JSON.stringify({ mode, userPrompt: prompt.trim() || undefined }),
      });
      setResult(res.result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI assistant.';
      setErrorMsg(msg);
      notify('AI Assistant unavailable', msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
          AI Sponsorship Assistant
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
          Advisory only. AI never approves proposals, alters prices, modifies signed agreements, makes payments, fabricates analytics, or confirms deliverables.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {AI_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`text-left p-4 rounded-2xl transition-all cursor-pointer border ${
              mode === m.id
                ? 'glass-panel border-[#3B82F6] ring-1 ring-[#3B82F6]/30'
                : 'glass-subtle border-transparent hover:border-[#3B82F6]/40'
            }`}
          >
            <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{m.label}</p>
            <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-1 leading-relaxed">{m.desc}</p>
          </button>
        ))}
      </div>

      <Surface className="p-5 space-y-3">
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Optional context (e.g. 'Focus on AI developer tools adoption in Bengaluru with ₹3–5L budget')..."
          rows={3}
        />
        <div className="flex justify-end">
          <Button size="sm" onClick={() => void run()} disabled={loading}>
            <Sparkles className="w-3.5 h-3.5" /> {loading ? 'Generating Advisory...' : 'Run Assistant'}
          </Button>
        </div>
      </Surface>

      {errorMsg && (
        <Surface className="p-4 border border-[#F59E0B]/40 text-xs text-[#92400E] dark:text-[#FCD34D]">
          {errorMsg}
        </Surface>
      )}

      {result && (
        <Surface className="p-5 space-y-4 text-xs">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#0D9488]">Advisory Output · Human Review Required</p>
            <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">{result.title}</h3>
            <p className="text-[#475569] dark:text-[#94A3B8] mt-1 leading-relaxed">{result.summary}</p>
          </div>
          {result.recommendations.length > 0 && (
            <div>
              <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-1">Key Recommendations</p>
              <ul className="space-y-1 text-[#0F172A] dark:text-[#E2E8F0]">
                {result.recommendations.map((r, i) => <li key={i} className="flex gap-1.5"><span className="text-[#2563EB]">•</span><span>{r}</span></li>)}
              </ul>
            </div>
          )}
          {result.draftText && (
            <div className="p-3 rounded-xl glass-subtle whitespace-pre-wrap leading-relaxed text-[#0F172A] dark:text-[#F1F5F9]">
              {result.draftText}
            </div>
          )}
          {result.caveats.length > 0 && (
            <div className="pt-2 border-t glass-divider text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              <strong>Caveats & Unavailable Data:</strong> {result.caveats.join(' · ')}
            </div>
          )}
        </Surface>
      )}
    </div>
  );
}

interface TeamData {
  representatives: Array<{
    id: string;
    name: string;
    email: string;
    title: string;
    role: SponsorRepRole;
    status: 'active' | 'invited' | 'revoked';
    permissions: SponsorSection[];
    invitedBy: string;
    createdAt: string;
  }>;
  roleDefaults: Record<SponsorRepRole, SponsorSection[]>;
  allModules: SponsorSection[];
}

export function SponsorTeamPage({ onAccessChanged }: { onAccessChanged: () => void }) {
  const { notify } = useToast();
  const [data, setData] = useState<TeamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [openInvite, setOpenInvite] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', title: '', role: 'marketing_manager' as SponsorRepRole });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<TeamData>('/sponsor/team');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const invite = async () => {
    try {
      await apiRequest('/sponsor/team', { method: 'POST', body: JSON.stringify(form) });
      notify('Representative invited', `${form.email} added with ${repRoleLabel(form.role)} permissions.`, 'success');
      setOpenInvite(false);
      setForm({ name: '', email: '', title: '', role: 'marketing_manager' });
      await load();
      onAccessChanged();
    } catch (err) {
      notify('Invite failed', err instanceof Error ? err.message : 'Check details.', 'error');
    }
  };

  const updateRep = async (repId: string, body: { role?: SponsorRepRole; status?: 'active' | 'revoked'; permissions?: SponsorSection[] }) => {
    try {
      await apiRequest(`/sponsor/team/${repId}`, { method: 'PATCH', body: JSON.stringify(body) });
      notify('Permissions updated', 'Access changes take effect immediately.', 'success');
      await load();
      onAccessChanged();
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Action denied.', 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Company Team Management
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Assign role-based permissions across authorized representatives. Revoked access takes effect immediately.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpenInvite(true)}>
          <UserPlus className="w-3.5 h-3.5" /> Invite Representative
        </Button>
      </div>

      <div className="space-y-3">
        {data.representatives.map((rep) => (
          <Surface key={rep.id} className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{rep.name}</h3>
                <MetaLine items={[rep.email, rep.title, repRoleLabel(rep.role)]} />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusText status={rep.status} />
                {rep.role !== 'company_owner' && rep.status !== 'revoked' && (
                  <>
                    <Select
                      value={rep.role}
                      onChange={(e) => void updateRep(rep.id, { role: e.target.value as SponsorRepRole })}
                      className="w-44 text-xs"
                    >
                      <option value="sponsorship_manager">Sponsorship Manager</option>
                      <option value="marketing_manager">Marketing Manager</option>
                      <option value="finance_rep">Finance Representative</option>
                    </Select>
                    <Button variant="danger" size="sm" onClick={() => void updateRep(rep.id, { status: 'revoked' })}>
                      <UserMinus className="w-3.5 h-3.5" /> Revoke
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {rep.permissions.map((perm) => (
                <span key={perm} className="px-2 py-0.5 rounded-lg glass-subtle text-[#475569] dark:text-[#CBD5E1]">
                  {moduleLabel(perm)}
                </span>
              ))}
            </div>
          </Surface>
        ))}
      </div>

      <Modal open={openInvite} onClose={() => setOpenInvite(false)} title="Invite Company Representative" maxWidth="max-w-md">
        <div className="space-y-3 text-xs">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full Name" />
          <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="work.email@company.com" type="email" />
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Job Title (e.g. Brand Manager)" />
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as SponsorRepRole })}>
            <option value="sponsorship_manager">Sponsorship Manager</option>
            <option value="marketing_manager">Marketing Manager</option>
            <option value="finance_rep">Finance Representative</option>
            <option value="company_owner">Company Owner</option>
          </Select>
          <p className="text-[11px] text-[#64748B]">
            Finance reps do not get proposal/brand permissions; Marketing reps do not get financial access.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setOpenInvite(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void invite()}><Plus className="w-3.5 h-3.5" /> Send Invite</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function SponsorNotificationsPage({ onNavigate }: { onNavigate: (tab: SponsorSection) => void }) {
  const { notify } = useToast();
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; body: string; category: string; read: boolean; relatedTab?: SponsorSection; createdAt: string }>>([]);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [activities, setActivities] = useState<Array<{ id: string; actorName: string; action: string; details: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        notifications: typeof notifications;
        preferences: Record<string, boolean | string>;
        activities: typeof activities;
      }>('/sponsor/notifications');
      setNotifications(res.notifications || []);
      const boolPrefs: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(res.preferences || {})) {
        if (typeof v === 'boolean') boolPrefs[k] = v;
      }
      setPrefs(boolPrefs);
      setActivities(res.activities || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markAllRead = async () => {
    await apiRequest('/sponsor/notifications/read', { method: 'POST', body: JSON.stringify({}) });
    await load();
  };

  const togglePref = async (key: string) => {
    const next = !prefs[key];
    setPrefs({ ...prefs, [key]: next });
    await apiRequest('/sponsor/notifications/preferences', { method: 'PATCH', body: JSON.stringify({ [key]: next }) });
    notify('Preference saved', `Updated ${key} notifications.`, 'success');
  };

  if (loading) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Notifications & Activity Center
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Track proposals, negotiations, deliverables, invoices, and team access changes.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void markAllRead()}>
          <Check className="w-3.5 h-3.5" /> Mark All Read
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Surface className="lg:col-span-2 p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-[#2563EB]" /> Notifications
          </h3>
          {notifications.length === 0 ? (
            <EmptyState title="No notifications yet" description="Updates from partner organizations will appear here." />
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => n.relatedTab && onNavigate(n.relatedTab)}
                  className="w-full text-left py-3 flex items-start justify-between gap-3 text-xs cursor-pointer"
                >
                  <div>
                    <p className={`font-semibold ${n.read ? 'text-[#475569] dark:text-[#94A3B8]' : 'text-[#0F172A] dark:text-[#F1F5F9]'}`}>
                      {!n.read && <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#2563EB] mr-1.5 align-middle" />}
                      {n.title}
                    </p>
                    <p className="text-[#475569] dark:text-[#94A3B8] mt-0.5">{n.body}</p>
                  </div>
                  <span className="text-[11px] text-[#64748B] shrink-0">{formatDateTime(n.createdAt)}</span>
                </button>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Preferences</h3>
          <div className="space-y-2 text-xs">
            {Object.entries(prefs).map(([key, val]) => (
              <label key={key} className="flex items-center justify-between p-2 rounded-xl glass-subtle cursor-pointer">
                <span className="capitalize text-[#0F172A] dark:text-[#F1F5F9]">{key}</span>
                <input type="checkbox" checked={val} onChange={() => void togglePref(key)} />
              </label>
            ))}
          </div>
        </Surface>
      </div>

      <Surface className="p-5 space-y-3">
        <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Recent Company Activity</h3>
        {activities.length === 0 ? (
          <p className="text-xs text-[#64748B]">No recent audit activity recorded.</p>
        ) : (
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8 text-xs">
            {activities.map((a) => (
              <div key={a.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <span>{a.details} <span className="text-[#64748B]">— {a.actorName}</span></span>
                <span className="text-[11px] text-[#64748B] shrink-0">{formatDateTime(a.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}

export function SponsorProfilePage() {
  const { notify } = useToast();
  const [company, setCompany] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    description: '',
    industry: '',
    website: '',
    contactPhone: '',
    address: '',
    city: '',
    state: '',
    budgetMinInr: '250000',
    budgetMaxInr: '1500000',
    preferredDomains: '',
    sponsorshipInterests: '',
    brandGuidelines: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ company: Record<string, unknown> }>('/sponsor/profile');
      const c = res.company;
      setCompany(c);
      setForm({
        description: String(c.description || ''),
        industry: String(c.industry || ''),
        website: String(c.website || ''),
        contactPhone: String(c.contactPhone || ''),
        address: String(c.address || ''),
        city: String(c.city || ''),
        state: String(c.state || ''),
        budgetMinInr: String(c.budgetMinInr ?? 0),
        budgetMaxInr: String(c.budgetMaxInr ?? 0),
        preferredDomains: Array.isArray(c.preferredDomains) ? (c.preferredDomains as string[]).join(', ') : '',
        sponsorshipInterests: Array.isArray(c.sponsorshipInterests) ? (c.sponsorshipInterests as string[]).join(', ') : '',
        brandGuidelines: String(c.brandGuidelines || ''),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    try {
      await apiRequest('/sponsor/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          description: form.description,
          industry: form.industry,
          website: form.website,
          contactPhone: form.contactPhone,
          address: form.address,
          city: form.city,
          state: form.state,
          budgetMinInr: Number(form.budgetMinInr),
          budgetMaxInr: Number(form.budgetMaxInr),
          preferredDomains: form.preferredDomains.split(',').map((s) => s.trim()).filter(Boolean),
          sponsorshipInterests: form.sponsorshipInterests.split(',').map((s) => s.trim()).filter(Boolean),
          brandGuidelines: form.brandGuidelines,
        }),
      });
      notify('Profile updated', 'Company preferences saved successfully.', 'success');
      await load();
    } catch (err) {
      notify('Save failed', err instanceof Error ? err.message : 'Check fields.', 'error');
    }
  };

  if (loading || !company) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
          Sponsor Company Profile & Settings
        </h2>
        <MetaLine
          items={[
            String(company.name),
            company.gstNumber ? `GST: ${String(company.gstNumber)}` : null,
            company.verified ? 'Verified Corporate Entity' : 'Verification Pending',
          ]}
        />
      </div>

      <Surface className="p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Industry</label>
            <Input value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} />
          </div>
          <div>
            <label className="block font-medium mb-1">Website</label>
            <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://company.com" />
          </div>
          <div>
            <label className="block font-medium mb-1">Contact Phone</label>
            <Input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
          </div>
          <div>
            <label className="block font-medium mb-1">City / State</label>
            <div className="flex gap-2">
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="City" />
              <Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} placeholder="State" />
            </div>
          </div>
        </div>
        <div>
          <label className="block font-medium mb-1">Company Description</label>
          <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
        </div>
        <div>
          <label className="block font-medium mb-1">Address</label>
          <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Preferred Domains (comma-separated)</label>
            <Input value={form.preferredDomains} onChange={(e) => setForm({ ...form, preferredDomains: e.target.value })} />
          </div>
          <div>
            <label className="block font-medium mb-1">Sponsorship Interests (comma-separated)</label>
            <Input value={form.sponsorshipInterests} onChange={(e) => setForm({ ...form, sponsorshipInterests: e.target.value })} />
          </div>
          <div>
            <label className="block font-medium mb-1">Preferred Budget Min (INR)</label>
            <Input type="number" value={form.budgetMinInr} onChange={(e) => setForm({ ...form, budgetMinInr: e.target.value })} />
          </div>
          <div>
            <label className="block font-medium mb-1">Preferred Budget Max (INR)</label>
            <Input type="number" value={form.budgetMaxInr} onChange={(e) => setForm({ ...form, budgetMaxInr: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="block font-medium mb-1">Brand Guidelines</label>
          <Textarea value={form.brandGuidelines} onChange={(e) => setForm({ ...form, brandGuidelines: e.target.value })} rows={2} />
        </div>
        <div className="pt-2 flex justify-between items-center border-t glass-divider">
          <span className="text-[11px] text-[#64748B]">Verified legal name & GST updates require partner operations review.</span>
          <Button size="sm" onClick={() => void save()}>Save Company Profile</Button>
        </div>
      </Surface>
    </div>
  );
}
