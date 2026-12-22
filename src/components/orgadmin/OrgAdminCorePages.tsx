import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatINR, formatShortDate, roleLabel } from '../../lib/api';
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
import type { AdminPermissionsProfile, OrgAdminSection } from './orgAdminTypes';

// ---------------------------------------------------------------------------
// 1. PERMISSION-DRIVEN ADMIN DASHBOARD
// ---------------------------------------------------------------------------
interface AdminDashboardData {
  assignedRoles: string[];
  allowedModules: OrgAdminSection[];
  scopedHackathonIds: string[] | null;
  widgets: {
    tasks: {
      total: number;
      pending: number;
      completed: number;
      overdue: number;
      completionPct: number;
      items: { id: string; title: string; priority: string; status: string; dueDate?: string; category: string }[];
    };
    approvals: {
      pending: number;
      items: { id: string; title: string; category: string; status: string; amountInr?: number; createdAt: string }[];
    };
    members?: { total: number; active: number; pendingRequests: number; pendingInvites: number };
    hackathons?: {
      total: number;
      live: number;
      upcoming: number;
      items: { id: string; title: string; status: string; mode: string; registrations: number; maxParticipants: number; organizers: string[] }[];
    };
    sponsorship?: {
      totalRecords: number;
      pendingApproval: number;
      confirmed: number;
      pipelineInr: number;
      followUps: { id: string; companyName: string; packageName: string; status: string; followUpDate?: string }[];
    };
    finance?: {
      totalBudgetInr: number;
      pendingExpensesCount: number;
      pendingExpensesInr: number;
      approvedSpentInr: number;
    };
  };
  upcomingDeadlines: { id: string; title: string; dueDate: string; priority: string; status: string }[];
  notifications: { id: string; title: string; body: string; read: boolean; createdAt: string }[];
  recentActivity: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
}

export function AdminDashboardPage({
  profile,
  onNavigate,
  onSyncPermissions,
}: {
  profile: AdminPermissionsProfile;
  onNavigate: (section: OrgAdminSection) => void;
  onSyncPermissions: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminDashboardData>('/admin/dashboard');
      setData(res);
    } catch (err) {
      notify('Could not load dashboard', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load, profile.updatedAt]);

  if (loading || !data) return <SkeletonRows count={5} />;

  const w = data.widgets;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Operations Dashboard
          </h1>
          <MetaLine
            items={[
              profile.organization?.name || 'Organization',
              `Assigned roles: ${data.assignedRoles.length ? data.assignedRoles.join(', ') : 'Base access only'}`,
              profile.scopedHackathons
                ? `Scoped to ${profile.scopedHackathons.length} hackathon(s)`
                : 'Org-wide permitted scope',
            ]}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            await onSyncPermissions();
            await load();
            notify('Permissions synced', 'Loaded latest delegated roles and widgets.', 'info');
          }}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Sync Permissions
        </Button>
      </div>

      {/* Quick Actions ONLY for authorized modules */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onNavigate('tasks')}>
          My Tasks ({w.tasks.pending})
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onNavigate('approvals')}>
          Approval Requests ({w.approvals.pending})
        </Button>
        {data.allowedModules.includes('sponsors') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('sponsors')}>
            Sponsorship Ops
          </Button>
        )}
        {data.allowedModules.includes('hackathons') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('hackathons')}>
            Hackathon Admin
          </Button>
        )}
        {data.allowedModules.includes('finance') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('finance')}>
            Record Expense
          </Button>
        )}
        {data.allowedModules.includes('members') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('members')}>
            Member Directory
          </Button>
        )}
        {data.allowedModules.includes('communications') && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('communications')}>
            Send Update
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => onNavigate('ai')}>
          AI Assistant
        </Button>
      </div>

      {/* Dynamic Permission-Driven KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock
          label="Pending Tasks"
          value={w.tasks.pending}
          note={`${w.tasks.completed}/${w.tasks.total} done (${w.tasks.completionPct}%)`}
        />
        <MetricBlock
          label="Approval Queue"
          value={w.approvals.pending}
          note="Submitted / awaiting Owner"
        />
        {w.members && (
          <MetricBlock
            label="Organization Members"
            value={w.members.total}
            note={`${w.members.pendingRequests} request(s) · ${w.members.pendingInvites} invite(s)`}
          />
        )}
        {w.hackathons && (
          <MetricBlock
            label="Authorized Hackathons"
            value={w.hackathons.total}
            note={`${w.hackathons.live} live · ${w.hackathons.upcoming} upcoming`}
          />
        )}
        {w.sponsorship && (
          <MetricBlock
            label="Sponsor Pipeline"
            value={formatINR(w.sponsorship.pipelineInr)}
            note={`${w.sponsorship.pendingApproval} pending Owner · ${w.sponsorship.confirmed} confirmed`}
          />
        )}
        {w.finance && (
          <MetricBlock
            label="Permitted Budget (INR)"
            value={formatINR(w.finance.totalBudgetInr)}
            note={`${w.finance.pendingExpensesCount} expense(s) pending (${formatINR(w.finance.pendingExpensesInr)})`}
          />
        )}
      </div>

      {/* Assigned Operational Widgets */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Assigned Tasks &amp; Deadlines</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('tasks')}>Open Tasks</Button>
          </div>
          {w.tasks.items.length === 0 ? (
            <p className="text-xs text-[#64748B]">All assigned administrative tasks are complete.</p>
          ) : (
            <div className="space-y-2">
              {w.tasks.items.map((t) => (
                <div key={t.id} className="p-3 rounded-xl glass-subtle flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{t.title}</p>
                    <MetaLine items={[t.category, t.priority, t.dueDate ? `Due ${formatShortDate(t.dueDate)}` : 'No deadline']} />
                  </div>
                  <StatusText status={t.status} />
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">My Approval Requests</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('approvals')}>View Queue</Button>
          </div>
          {w.approvals.items.length === 0 ? (
            <p className="text-xs text-[#64748B]">No approval requests submitted yet.</p>
          ) : (
            <div className="space-y-2">
              {w.approvals.items.map((a) => (
                <div key={a.id} className="p-3 rounded-xl glass-subtle flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{a.title}</p>
                    <MetaLine items={[a.category.replace(/_/g, ' '), a.amountInr ? formatINR(a.amountInr) : undefined, formatShortDate(a.createdAt)]} />
                  </div>
                  <StatusText status={a.status} />
                </div>
              ))}
            </div>
          )}
        </Surface>

        {w.hackathons && (
          <Surface className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Authorized Hackathons</h2>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('hackathons')}>Manage</Button>
            </div>
            <div className="space-y-2.5">
              {w.hackathons.items.map((h) => {
                const pct = h.maxParticipants ? Math.min(100, Math.round((h.registrations / h.maxParticipants) * 100)) : 0;
                return (
                  <div key={h.id} className="p-3 rounded-xl glass-subtle space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{h.title}</p>
                      <StatusText status={h.status} />
                    </div>
                    <div className="h-1.5 rounded-full bg-[#0F172A]/10 dark:bg-white/10 overflow-hidden">
                      <div className="h-full rounded-full bg-[#3B82F6]" style={{ width: `${pct}%` }} />
                    </div>
                    <MetaLine items={[`${h.registrations}/${h.maxParticipants} registered`, h.organizers.length ? `Org: ${h.organizers.join(', ')}` : 'No organizer']} />
                  </div>
                );
              })}
            </div>
          </Surface>
        )}

        {w.sponsorship && (
          <Surface className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Sponsor Follow-Ups</h2>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('sponsors')}>Open Pipeline</Button>
            </div>
            {w.sponsorship.followUps.length === 0 ? (
              <p className="text-xs text-[#64748B]">No sponsor follow-ups scheduled.</p>
            ) : (
              <div className="space-y-2">
                {w.sponsorship.followUps.map((f) => (
                  <div key={f.id} className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{f.companyName}</p>
                      <MetaLine items={[f.packageName, f.followUpDate ? `Follow-up ${formatShortDate(f.followUpDate)}` : 'Pending']} />
                    </div>
                    <StatusText status={f.status} />
                  </div>
                ))}
              </div>
            )}
          </Surface>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Recent Notifications</h2>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('notifications')}>All Alerts</Button>
          </div>
          {data.notifications.length === 0 ? (
            <p className="text-xs text-[#64748B]">No notifications yet.</p>
          ) : (
            <div className="space-y-2">
              {data.notifications.map((n) => (
                <div key={n.id} className="p-3 rounded-xl glass-subtle">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{n.title}</p>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Recent Activity</h2>
          {data.recentActivity.length === 0 ? (
            <p className="text-xs text-[#64748B]">No recent actions recorded.</p>
          ) : (
            <div className="divide-y glass-divider text-xs">
              {data.recentActivity.map((a) => (
                <div key={a.id} className="py-2">
                  <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{a.details}</p>
                  <p className="text-[11px] text-[#64748B]">{a.actorName} · {formatDateTime(a.createdAt)}</p>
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
// 2. MEMBER MANAGEMENT
// ---------------------------------------------------------------------------
interface AdminMembersData {
  members: {
    membershipId: string;
    userId: string;
    name: string;
    email: string;
    role: string;
    customRoleNames: string[];
    status: string;
    activityCount: number;
    isSelf: boolean;
  }[];
  invites: { id: string; name: string; email: string; role: string; status: string; createdAt: string }[];
  requests: { id: string; name: string; email: string; requestedRole: string; reason: string; status: string; createdAt: string }[];
  capabilities: { canInvite: boolean; canApproveRequests: boolean; canManage: boolean };
}

export function AdminMembersPage() {
  const { notify } = useToast();
  const [data, setData] = useState<AdminMembersData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'directory' | 'requests' | 'invites'>('directory');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'participant', responsibilities: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminMembersData>('/admin/members');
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

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/members/invite', { method: 'POST', body: JSON.stringify(inviteForm) });
      notify('Invitation sent', `${inviteForm.email} added to pending invitations.`, 'success');
      setInviteOpen(false);
      setInviteForm({ name: '', email: '', role: 'participant', responsibilities: '' });
      await load();
    } catch (err) {
      notify('Invite failed', (err as Error).message, 'error');
    }
  };

  const decideRequest = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      await apiRequest(`/admin/members/requests/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) });
      notify(`Request ${decision}`, decision === 'approved' ? 'Pending invitation generated.' : 'Request closed.', 'success');
      await load();
    } catch (err) {
      notify('Action failed', (err as Error).message, 'error');
    }
  };

  const toggleStatus = async (membershipId: string, current: string) => {
    try {
      await apiRequest(`/admin/members/${membershipId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: current === 'active' ? 'suspended' : 'active' }),
      });
      notify('Status updated', 'Member access changed.', 'success');
      await load();
    } catch (err) {
      notify('Update blocked', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={5} />;

  const filteredMembers = data.members.filter((m) => {
    if (roleFilter !== 'all' && m.role !== roleFilter) return false;
    if (search && !`${m.name} ${m.email}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Member Management
          </h1>
          <MetaLine items={[`${data.members.length} members`, `${data.requests.filter((r) => r.status === 'pending').length} pending request(s)`, 'Protected Owner/Admin roles cannot be modified']} />
        </div>
        {data.capabilities.canInvite && (
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <UserPlus className="w-3.5 h-3.5" />
            Invite Member
          </Button>
        )}
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'directory', label: `Directory (${data.members.length})` },
          { value: 'requests', label: `Requests (${data.requests.filter((r) => r.status === 'pending').length})` },
          { value: 'invites', label: `Invitations (${data.invites.length})` },
        ]}
      />

      {tab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search members..." className="min-w-[220px]" />
            <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="min-w-[160px]">
              <option value="all">All Roles</option>
              <option value="organizer">Event Organizer</option>
              <option value="participant">Participant</option>
              <option value="team_leader">Team Leader</option>
              <option value="judge">Judge</option>
              <option value="mentor">Mentor</option>
              <option value="sponsor">Sponsor</option>
            </Select>
          </div>
          <Surface className="p-5 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2 pr-3 font-medium">Member</th>
                  <th className="py-2 px-3 font-medium">Role</th>
                  <th className="py-2 px-3 font-medium">Delegated Roles</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium text-right">Activity</th>
                  {data.capabilities.canManage && <th className="py-2 pl-3 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((m) => {
                  const isProtected = m.isSelf || ['org_owner', 'org_admin', 'super_admin'].includes(m.role);
                  return (
                    <tr key={m.membershipId} className="border-b glass-divider last:border-b-0">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.name}{m.isSelf ? ' (You)' : ''}</p>
                        <p className="text-[11px] text-[#64748B]">{m.email}</p>
                      </td>
                      <td className="py-3 px-3">{roleLabel(m.role)}</td>
                      <td className="py-3 px-3 text-[#0D9488] dark:text-[#2DD4BF]">{m.customRoleNames.join(', ') || '—'}</td>
                      <td className="py-3 px-3"><StatusText status={m.status} /></td>
                      <td className="py-3 px-3 text-right tabular-nums">{m.activityCount}</td>
                      {data.capabilities.canManage && (
                        <td className="py-3 pl-3 text-right">
                          {isProtected ? (
                            <span className="text-[11px] text-[#64748B]">Protected</span>
                          ) : (
                            <Button variant="ghost" size="sm" onClick={() => void toggleStatus(m.membershipId, m.status)}>
                              {m.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Surface>
        </div>
      )}

      {tab === 'requests' && (
        <div className="space-y-3">
          {data.requests.length === 0 ? (
            <EmptyState title="No membership requests" description="Incoming join requests will appear here for review." />
          ) : (
            data.requests.map((r) => (
              <Surface key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</p>
                    <StatusText status={r.status} />
                  </div>
                  <MetaLine items={[r.email, `Requested: ${roleLabel(r.requestedRole)}`, formatShortDate(r.createdAt)]} />
                  <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{r.reason}</p>
                </div>
                {data.capabilities.canApproveRequests && r.status === 'pending' && (
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" onClick={() => void decideRequest(r.id, 'approved')}>Approve</Button>
                    <Button variant="danger" size="sm" onClick={() => void decideRequest(r.id, 'rejected')}>Reject</Button>
                  </div>
                )}
              </Surface>
            ))
          )}
        </div>
      )}

      {tab === 'invites' && (
        <Surface className="p-5 divide-y glass-divider text-xs">
          {data.invites.length === 0 ? (
            <p className="text-[#64748B] py-4">No invitations recorded.</p>
          ) : (
            data.invites.map((inv) => (
              <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{inv.name} · {inv.email}</p>
                  <MetaLine items={[roleLabel(inv.role), `Sent ${formatShortDate(inv.createdAt)}`]} />
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={inv.status} />
                  {data.capabilities.canInvite && inv.status === 'pending' && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={async () => {
                          await apiRequest(`/admin/members/invites/${inv.id}/resend`, { method: 'POST' });
                          notify('Invite resent', inv.email, 'info');
                          await load();
                        }}
                      >
                        Resend
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          await apiRequest(`/admin/members/invites/${inv.id}`, { method: 'DELETE' });
                          notify('Invite revoked', inv.email, 'info');
                          await load();
                        }}
                      >
                        Revoke
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </Surface>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite Organization Member" maxWidth="max-w-md">
        <form onSubmit={sendInvite} className="space-y-3">
          <Input label="Full Name" required value={inviteForm.name} onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })} />
          <Input label="Email Address" type="email" required value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
          <Select label="Role" value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}>
            <option value="participant">Participant</option>
            <option value="organizer">Event Organizer</option>
            <option value="judge">Judge</option>
            <option value="mentor">Mentor</option>
            <option value="sponsor">Sponsor</option>
          </Select>
          <Textarea label="Responsibilities / Note" rows={2} value={inviteForm.responsibilities} onChange={(e) => setInviteForm({ ...inviteForm, responsibilities: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="submit">Send Invitation</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. HACKATHON ADMINISTRATION (scoped + Organizer handoff)
// ---------------------------------------------------------------------------
interface AdminHackathon {
  id: string;
  title: string;
  tagline: string;
  mode: 'online' | 'hybrid' | 'in_person';
  status: string;
  prizePool: string;
  maxParticipants: number;
  startDate: string;
  endDate: string;
  registrationCount: number;
  teamCount: number;
  submissionCount: number;
  evaluationCount: number;
  organizerAssignments?: { userId: string; userName: string; responsibilities: string }[];
  rounds: { id: string; name: string; status: string }[];
}

export function AdminHackathonsPage() {
  const { notify } = useToast();
  const [hackathons, setHackathons] = useState<AdminHackathon[]>([]);
  const [organizers, setOrganizers] = useState<{ userId: string; name: string; email: string }[]>([]);
  const [caps, setCaps] = useState({ canCreate: false, canEdit: false, canPublish: false, canAssignOrganizer: false, canMonitor: false });
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editing, setEditing] = useState<AdminHackathon | null>(null);
  const [assigning, setAssigning] = useState<AdminHackathon | null>(null);
  const [changeModal, setChangeModal] = useState<AdminHackathon | null>(null);
  const [editForm, setEditForm] = useState({ title: '', mode: 'hybrid' as AdminHackathon['mode'], prizePool: '', maxParticipants: 200 });
  const [assignForm, setAssignForm] = useState({ userId: '', responsibilities: 'Run rounds, virtual rooms, and judging coordination.' });
  const [changeForm, setChangeForm] = useState({ title: '', description: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ hackathons: AdminHackathon[]; availableOrganizers: typeof organizers; capabilities: typeof caps }>('/admin/hackathons');
      setHackathons(res.hackathons);
      setOrganizers(res.availableOrganizers);
      setCaps(res.capabilities);
    } catch (err) {
      notify('Access denied', (err as Error).message, 'error');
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
            Hackathon Administration
          </h1>
          <MetaLine items={[`${hackathons.length} authorized event(s)`, 'Daily event execution remains with Event Organizers']} />
        </div>
        {caps.canCreate && (
          <Button size="sm" onClick={() => setWizardOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Create Hackathon
          </Button>
        )}
      </div>

      {hackathons.length === 0 ? (
        <EmptyState title="No hackathons in scope" description="The Organization Owner has not assigned any hackathons to your scope yet." />
      ) : (
        <div className="space-y-4">
          {hackathons.map((h) => (
            <Surface key={h.id} className="p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{h.title}</h2>
                    <StatusText status={h.status} />
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{h.tagline}</p>
                  <MetaLine items={[h.mode.replace('_', ' '), h.prizePool, `${formatShortDate(h.startDate)} – ${formatShortDate(h.endDate)}`]} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {caps.canEdit && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditing(h);
                        setEditForm({ title: h.title, mode: h.mode, prizePool: h.prizePool, maxParticipants: h.maxParticipants });
                      }}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </Button>
                  )}
                  {caps.canAssignOrganizer && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setAssigning(h);
                        setAssignForm({ userId: organizers[0]?.userId || '', responsibilities: 'Run rounds, virtual rooms, and judging coordination.' });
                      }}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Assign Organizer
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setChangeModal(h);
                      setChangeForm({ title: '', description: '' });
                    }}
                  >
                    Submit Change Request
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t glass-divider text-xs">
                <div><span className="text-[#64748B] block">Registrations</span><span className="font-semibold tabular-nums">{h.registrationCount} / {h.maxParticipants}</span></div>
                <div><span className="text-[#64748B] block">Teams</span><span className="font-semibold tabular-nums">{h.teamCount}</span></div>
                <div><span className="text-[#64748B] block">Submissions</span><span className="font-semibold tabular-nums">{h.submissionCount}</span></div>
                <div><span className="text-[#64748B] block">Evaluations</span><span className="font-semibold tabular-nums">{h.evaluationCount}</span></div>
              </div>

              <div className="text-xs text-[#475569] dark:text-[#94A3B8]">
                <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">Event Organizers: </span>
                {h.organizerAssignments?.length ? h.organizerAssignments.map((o) => o.userName).join(', ') : 'None assigned'}
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={wizardOpen} onClose={() => setWizardOpen(false)} title="Create Hackathon" maxWidth="max-w-3xl">
        <HackathonWizard onCreated={() => { setWizardOpen(false); void load(); }} onCancel={() => setWizardOpen(false)} />
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit Permitted Details" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} />
          <Select label="Mode" value={editForm.mode} onChange={(e) => setEditForm({ ...editForm, mode: e.target.value as AdminHackathon['mode'] })}>
            <option value="hybrid">Hybrid</option>
            <option value="online">Online</option>
            <option value="in_person">In-Person</option>
          </Select>
          <Input label="Prize Pool (INR)" value={editForm.prizePool} onChange={(e) => setEditForm({ ...editForm, prizePool: e.target.value })} />
          <Input label="Max Participants" type="number" min={4} value={editForm.maxParticipants} onChange={(e) => setEditForm({ ...editForm, maxParticipants: Number(e.target.value) })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!editing) return;
                await apiRequest(`/admin/hackathons/${editing.id}`, { method: 'PATCH', body: JSON.stringify(editForm) });
                notify('Saved', 'Hackathon details updated.', 'success');
                setEditing(null);
                await load();
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(assigning)} onClose={() => setAssigning(null)} title="Assign Event Organizer" maxWidth="max-w-md">
        <div className="space-y-3">
          <Select label="Event Organizer" value={assignForm.userId} onChange={(e) => setAssignForm({ ...assignForm, responsibilities: assignForm.responsibilities, userId: e.target.value })}>
            <option value="">Choose organizer...</option>
            {organizers.map((o) => <option key={o.userId} value={o.userId}>{o.name} ({o.email})</option>)}
          </Select>
          <Textarea label="Responsibilities" rows={2} value={assignForm.responsibilities} onChange={(e) => setAssignForm({ ...assignForm, responsibilities: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setAssigning(null)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!assignForm.userId}
              onClick={async () => {
                if (!assigning) return;
                await apiRequest(`/admin/hackathons/${assigning.id}/organizers`, { method: 'POST', body: JSON.stringify(assignForm) });
                notify('Organizer assigned', 'Delegated event-day execution.', 'success');
                setAssigning(null);
                await load();
              }}
            >
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(changeModal)} onClose={() => setChangeModal(null)} title="Request Owner Approval for Major Change" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Change Summary" value={changeForm.title} onChange={(e) => setChangeForm({ ...changeForm, title: e.target.value })} placeholder="Extend registration deadline by 48 hours" />
          <Textarea label="Details & Justification" rows={3} value={changeForm.description} onChange={(e) => setChangeForm({ ...changeForm, description: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setChangeModal(null)}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!changeModal) return;
                await apiRequest(`/admin/hackathons/${changeModal.id}/request-change`, { method: 'POST', body: JSON.stringify(changeForm) });
                notify('Submitted', 'Major change sent to Owner Approval Center.', 'success');
                setChangeModal(null);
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
// 4. SPONSORSHIP MANAGEMENT (Operational — Approved Packages Read-Only)
// ---------------------------------------------------------------------------
interface AdminSponsorsData {
  packages: {
    id: string;
    tier: string;
    name: string;
    priceInr: number;
    totalSlots: number;
    filledSlots: number;
    benefits: string[];
    exclusivity: string;
  }[];
  records: {
    id: string;
    companyName: string;
    contactName: string;
    contactEmail: string;
    packageName: string;
    status: string;
    proposedAmountInr: number;
    discountRequestedPct?: number;
    specialTerms?: string;
    followUpDate?: string;
    deliverables: { id: string; title: string; done: boolean }[];
    communicationLog?: { id: string; actor: string; channel: string; summary: string; createdAt: string }[];
  }[];
  hackathons: { id: string; title: string }[];
  summary: { confirmedInr: number; pipelineInr: number; totalSponsors: number; pendingApprovals: number; followUpsDue: number };
  capabilities: { canEnquiries: boolean; canProposals: boolean; canDeliverables: boolean; isOwner: boolean };
}

export function AdminSponsorsPage({ onNavigate }: { onNavigate: (section: OrgAdminSection) => void }) {
  const { notify } = useToast();
  const [data, setData] = useState<AdminSponsorsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'pipeline' | 'packages' | 'deliverables'>('pipeline');
  const [addOpen, setAddOpen] = useState(false);
  const [logRec, setLogRec] = useState<AdminSponsorsData['records'][0] | null>(null);
  const [logForm, setLogForm] = useState({ channel: 'email', summary: '', followUpDate: '' });
  const [form, setForm] = useState({
    companyName: '',
    contactName: '',
    contactEmail: '',
    packageId: '',
    hackathonId: '',
    proposedAmountInr: 350000,
    discountRequestedPct: 0,
    specialTerms: '',
    followUpDate: '',
    notes: '',
    sendProposal: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminSponsorsData>('/admin/sponsorship');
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

  const selectedPkg = data.packages.find((p) => p.id === form.packageId);
  const triggersApproval =
    !data.capabilities.isOwner &&
    (form.discountRequestedPct > 0 ||
      Boolean(form.specialTerms.trim()) ||
      !form.packageId ||
      Boolean(selectedPkg && form.proposedAmountInr < selectedPkg.priceInr));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Sponsorship Operations
          </h1>
          <MetaLine items={['Owner-approved packages only', 'Discounts & custom terms auto-submit for Owner approval']} />
        </div>
        {(data.capabilities.canEnquiries || data.capabilities.canProposals) && (
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Sponsor / Proposal
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricBlock label="Confirmed Value" value={formatINR(data.summary.confirmedInr)} note="Approved partnerships" />
        <MetricBlock label="Active Pipeline" value={formatINR(data.summary.pipelineInr)} note={`${data.summary.totalSponsors} total records`} />
        <MetricBlock label="Pending Owner Approval" value={data.summary.pendingApprovals} note="Discounts / custom terms" />
        <MetricBlock label="Follow-Ups Scheduled" value={data.summary.followUpsDue} note="Active outreach" />
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pipeline', label: `Pipeline (${data.records.length})` },
          { value: 'packages', label: `Approved Packages (${data.packages.length})` },
          { value: 'deliverables', label: 'Deliverables' },
        ]}
      />

      {tab === 'pipeline' && (
        <Surface className="p-5 overflow-x-auto">
          {data.records.length === 0 ? (
            <EmptyState title="No sponsor records" description="Log enquiries or share Owner-approved packages." />
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2 pr-3 font-medium">Sponsor</th>
                  <th className="py-2 px-3 font-medium">Package</th>
                  <th className="py-2 px-3 font-medium text-right">Value (INR)</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium">Follow-Up</th>
                  <th className="py-2 pl-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((r) => (
                  <tr key={r.id} className="border-b glass-divider last:border-b-0">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.companyName}</p>
                      <p className="text-[11px] text-[#64748B]">{r.contactName} · {r.contactEmail}</p>
                    </td>
                    <td className="py-3 px-3">{r.packageName}</td>
                    <td className="py-3 px-3 text-right font-semibold tabular-nums">
                      {formatINR(r.proposedAmountInr)}
                      {r.discountRequestedPct ? <span className="block text-[11px] text-[#B45309] dark:text-[#FBBF24]">{r.discountRequestedPct}% disc.</span> : null}
                    </td>
                    <td className="py-3 px-3"><StatusText status={r.status === 'pending_approval' ? 'pending' : r.status} /></td>
                    <td className="py-3 px-3 text-[#64748B]">{r.followUpDate ? formatShortDate(r.followUpDate) : '—'}</td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {r.status === 'pending_approval' && (
                          <Button variant="secondary" size="sm" onClick={() => onNavigate('approvals')}>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Track
                          </Button>
                        )}
                        {(data.capabilities.canEnquiries || data.capabilities.canProposals) && (
                          <Button variant="ghost" size="sm" onClick={() => { setLogRec(r); setLogForm({ channel: 'email', summary: '', followUpDate: '' }); }}>
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            Log Call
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
            <Surface key={p.id} className="p-5 space-y-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB] dark:text-[#93C5FD]">{p.tier} (Approved)</p>
                <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{p.name}</h3>
              </div>
              <p className="text-2xl font-display font-bold tabular-nums">{formatINR(p.priceInr)}</p>
              <MetaLine items={[`${p.filledSlots}/${p.totalSlots} slots filled`, p.exclusivity]} />
              <ul className="space-y-1 text-xs text-[#475569] dark:text-[#CBD5E1]">
                {p.benefits.map((b, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488] dark:text-[#2DD4BF] mt-0.5 shrink-0" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-[#64748B] pt-2 border-t glass-divider">Read-only package set by Organization Owner.</p>
            </Surface>
          ))}
        </div>
      )}

      {tab === 'deliverables' && (
        <div className="grid md:grid-cols-2 gap-4">
          {data.records.map((r) => (
            <Surface key={r.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.companyName}</h3>
                <StatusText status={r.status} />
              </div>
              <div className="space-y-2">
                {r.deliverables.map((d) => (
                  <label key={d.id} className="flex items-center gap-2.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={d.done}
                      disabled={!data.capabilities.canDeliverables}
                      onChange={async () => {
                        const next = r.deliverables.map((x) => (x.id === d.id ? { ...x, done: !x.done } : x));
                        await apiRequest(`/admin/sponsorship/records/${r.id}`, { method: 'PATCH', body: JSON.stringify({ deliverables: next }) });
                        await load();
                      }}
                    />
                    <span className={d.done ? 'line-through text-[#64748B]' : ''}>{d.title}</span>
                  </label>
                ))}
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Create Sponsor Record / Proposal" maxWidth="max-w-lg">
        <div className="space-y-3">
          {triggersApproval && (
            <div className="p-3 rounded-xl glass-subtle text-xs text-[#B45309] dark:text-[#FBBF24]">
              Because this proposal includes a discount, lower price, custom package, or special terms, it will automatically route to the Organization Owner Approval Center.
            </div>
          )}
          <Input label="Company Name" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Contact Name" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
            <Input label="Contact Email" type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Approved Package"
              value={form.packageId}
              onChange={(e) => {
                const pkg = data.packages.find((p) => p.id === e.target.value);
                setForm({ ...form, packageId: e.target.value, proposedAmountInr: pkg ? pkg.priceInr : form.proposedAmountInr });
              }}
            >
              <option value="">Custom Terms (Owner Approval)</option>
              {data.packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatINR(p.priceInr)})</option>)}
            </Select>
            <Select label="Hackathon" value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
              <option value="">Organization-wide</option>
              {data.hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Proposed Amount (₹)" type="number" min={0} value={form.proposedAmountInr} onChange={(e) => setForm({ ...form, proposedAmountInr: Number(e.target.value) })} />
            <Input label="Discount Requested (%)" type="number" min={0} max={100} value={form.discountRequestedPct} onChange={(e) => setForm({ ...form, discountRequestedPct: Number(e.target.value) })} />
          </div>
          <Input label="Special Terms (triggers approval)" value={form.specialTerms} onChange={(e) => setForm({ ...form, specialTerms: e.target.value })} />
          <Input label="Follow-Up Date" type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  const res = await apiRequest<{ approvalSubmitted: boolean }>('/admin/sponsorship/records', { method: 'POST', body: JSON.stringify(form) });
                  notify(
                    res.approvalSubmitted ? 'Submitted for Owner Approval' : 'Proposal recorded',
                    res.approvalSubmitted ? 'Routed to Approval Center.' : 'Added to sponsorship pipeline.',
                    'success'
                  );
                  setAddOpen(false);
                  await load();
                } catch (err) {
                  notify('Save failed', (err as Error).message, 'error');
                }
              }}
            >
              {triggersApproval ? 'Submit to Owner' : 'Save Proposal'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(logRec)} onClose={() => setLogRec(null)} title={`Log Communication — ${logRec?.companyName || ''}`} maxWidth="max-w-md">
        <div className="space-y-3">
          <Select label="Channel" value={logForm.channel} onChange={(e) => setLogForm({ ...logForm, channel: e.target.value })}>
            <option value="email">Email</option>
            <option value="call">Phone Call</option>
            <option value="meeting">Meeting</option>
            <option value="proposal">Proposal Sent</option>
            <option value="whatsapp_note">WhatsApp Note</option>
          </Select>
          <Textarea label="Summary" rows={3} value={logForm.summary} onChange={(e) => setLogForm({ ...logForm, summary: e.target.value })} />
          <Input label="Next Follow-Up Date" type="date" value={logForm.followUpDate} onChange={(e) => setLogForm({ ...logForm, followUpDate: e.target.value })} />
          {(logRec?.communicationLog?.length || 0) > 0 && (
            <div className="pt-2 border-t glass-divider space-y-1.5 text-[11px] text-[#64748B]">
              {logRec!.communicationLog!.map((l) => (
                <p key={l.id}><strong className="text-[#0F172A] dark:text-[#E2E8F0]">{l.channel}:</strong> {l.summary} ({formatShortDate(l.createdAt)})</p>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setLogRec(null)}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!logRec) return;
                await apiRequest(`/admin/sponsorship/records/${logRec.id}/log`, { method: 'POST', body: JSON.stringify(logForm) });
                notify('Logged', 'Communication entry saved.', 'success');
                setLogRec(null);
                await load();
              }}
            >
              Save Log
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
