import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bell, LifeBuoy, Megaphone, Shield, UserCheck } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, Input, MetaLine, Select, SkeletonRows, StatusText, Surface, Textarea } from '../ui';

export function JudgeIntegrityPage() {
  const { notify } = useToast();
  const [data, setData] = useState<{
    blindJudgingOnly: boolean;
    conflictTeamIds: string[];
    conflictDeclarations: { id: string; teamName: string; reason: string; status: string; createdAt: string }[];
    reassignmentRequests: { id: string; teamName: string; reason: string; status: string; createdAt: string }[];
    assignedTeams: { id: string; name: string; track: string }[];
    reviewSignals: { teamId: string; teamName: string; spread: number; note: string }[];
    auditLogs: { id: string; action: string; details: string; createdAt: string }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [teamId, setTeamId] = useState('');
  const [reason, setReason] = useState('');
  const [kind, setKind] = useState<'conflict' | 'reassignment'>('conflict');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<typeof data>('/judge/integrity');
      setData(res);
      if (!teamId && res?.assignedTeams[0]) setTeamId(res.assignedTeams[0].id);
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/judge/integrity/${kind}`, {
        method: 'POST',
        body: JSON.stringify({ teamId, reason }),
      });
      setReason('');
      notify(
        kind === 'conflict' ? 'Conflict declared' : 'Reassignment requested',
        'Recorded in the audit log and sent to Event Organizers.',
        'success'
      );
      await load();
    } catch (err) {
      notify('Error', err instanceof Error ? err.message : 'Unable to submit request.', 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Integrity, Conflicts & Audit Log
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Declare conflicts of interest, request recusal/reassignment, and review personal judging audit entries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Surface className="lg:col-span-6 p-5 space-y-4">
          <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B]" /> Declare Conflict or Request Reassignment
          </h3>
          <form onSubmit={submitForm} className="space-y-3">
            <Select label="Action Type" value={kind} onChange={(e) => setKind(e.target.value as 'conflict' | 'reassignment')}>
              <option value="conflict">Declare Conflict of Interest (blocks scoring immediately)</option>
              <option value="reassignment">Request Reassignment / Recusal</option>
            </Select>
            <Select label="Assigned Team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              {data.assignedTeams.map((t) => (
                <option key={t.id} value={t.id}>{t.name} ({t.track})</option>
              ))}
            </Select>
            <Textarea
              label="Reason"
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain the relationship, overlap, or scheduling conflict..."
            />
            <Button size="sm" type="submit" variant={kind === 'conflict' ? 'danger' : 'primary'}>
              {kind === 'conflict' ? 'Submit COI Declaration' : 'Submit Reassignment Request'}
            </Button>
          </form>

          {data.reviewSignals.length > 0 && (
            <div className="p-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs space-y-1">
              <p className="font-semibold">Discrepancy Review Signals</p>
              {data.reviewSignals.map((s) => (
                <p key={s.teamId} className="text-[11px]">
                  <strong>{s.teamName}</strong> ({s.spread} pt spread): {s.note}
                </p>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="lg:col-span-6 p-5 space-y-4">
          <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#14B8A6]" /> Declarations & Requests
          </h3>
          {data.conflictDeclarations.length === 0 && data.reassignmentRequests.length === 0 ? (
            <p className="text-xs text-[#64748B]">No conflicts or reassignment requests recorded.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.conflictDeclarations.map((c) => (
                <div key={c.id} className="p-3 rounded-xl glass-subtle space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">COI — {c.teamName}</span>
                    <StatusText status={c.status} />
                  </div>
                  <p className="text-[#475569] dark:text-[#94A3B8]">{c.reason}</p>
                </div>
              ))}
              {data.reassignmentRequests.map((r) => (
                <div key={r.id} className="p-3 rounded-xl glass-subtle space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Reassignment — {r.teamName}</span>
                    <StatusText status={r.status} />
                  </div>
                  <p className="text-[#475569] dark:text-[#94A3B8]">{r.reason}</p>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t glass-divider space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#64748B]">Your Recent Audit Log</h4>
            <div className="max-h-52 overflow-y-auto hs-scrollbar space-y-2 text-[11px]">
              {data.auditLogs.map((l) => (
                <div key={l.id} className="border-b last:border-b-0 glass-divider pb-1.5">
                  <p className="text-[#0F172A] dark:text-[#F8FAFC]">{l.details}</p>
                  <p className="text-[#64748B]">{l.action} · {formatDateTime(l.createdAt)}</p>
                </div>
              ))}
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
}

export function JudgeCommunicationsPage({ hackathonId }: { hackathonId?: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<{
    announcements: { id: string; title: string; body: string; createdAt: string }[];
    tickets: { id: string; category: string; subject: string; message: string; status: string; createdAt: string }[];
    notifications: { id: string; title: string; body: string; category: string; createdAt: string }[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<'technical' | 'room_audio' | 'queue_issue' | 'assignment' | 'policy' | 'other'>('technical');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<typeof data>('/judge/communications');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/judge/communications/support', {
        method: 'POST',
        body: JSON.stringify({ hackathonId, category, subject, message }),
      });
      setSubject('');
      setMessage('');
      notify('Support request sent', 'Event Organizers have been alerted.', 'success');
      await load();
    } catch (err) {
      notify('Error', err instanceof Error ? err.message : 'Unable to send request.', 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Communication & Support
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Judge announcements, event updates, and direct support reporting to authorized Event Organizers.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Surface className="lg:col-span-6 p-5 space-y-3">
          <h3 className="text-sm font-display font-bold flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-[#2563EB]" /> Report Technical or Judging Issue
          </h3>
          <form onSubmit={submitSupport} className="space-y-3">
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="technical">Technical Issue</option>
              <option value="room_audio">Room Video / Audio Issue</option>
              <option value="queue_issue">Presentation Queue Issue</option>
              <option value="assignment">Assignment / COI Question</option>
              <option value="policy">Policy / Rubric Clarification</option>
              <option value="other">Other</option>
            </Select>
            <Input label="Subject" required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Brief summary..." />
            <Textarea label="Details" rows={3} required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Describe the issue clearly..." />
            <Button size="sm" type="submit">Send to Organizer</Button>
          </form>

          {data.tickets.length > 0 && (
            <div className="pt-3 border-t glass-divider space-y-2 text-xs">
              <p className="font-semibold text-[#64748B]">Your Support Requests</p>
              {data.tickets.map((t) => (
                <div key={t.id} className="p-2.5 rounded-xl glass-subtle space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{t.subject}</span>
                    <StatusText status={t.status} />
                  </div>
                  <p className="text-[11px] text-[#64748B]">{t.category.replace(/_/g, ' ')} · {formatDateTime(t.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <div className="lg:col-span-6 space-y-5">
          <Surface className="p-5 space-y-2.5">
            <h3 className="text-sm font-display font-bold flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#14B8A6]" /> Organizer Announcements
            </h3>
            {data.announcements.length === 0 ? (
              <p className="text-xs text-[#64748B]">No judge announcements yet.</p>
            ) : (
              data.announcements.map((a) => (
                <div key={a.id} className="p-3 rounded-xl glass-subtle text-xs space-y-0.5">
                  <p className="font-semibold">{a.title}</p>
                  <p className="text-[#475569] dark:text-[#94A3B8]">{a.body}</p>
                </div>
              ))
            )}
          </Surface>

          <Surface className="p-5 space-y-2.5">
            <h3 className="text-sm font-display font-bold flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#F59E0B]" /> Recent Notifications
            </h3>
            {data.notifications.slice(0, 6).map((n) => (
              <div key={n.id} className="text-xs border-b last:border-b-0 glass-divider pb-2 last:pb-0">
                <p className="font-semibold">{n.title}</p>
                <p className="text-[11px] text-[#64748B]">{n.body}</p>
              </div>
            ))}
          </Surface>
        </div>
      </div>
    </div>
  );
}

export function JudgeProfilePage() {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [orgName, setOrgName] = useState('');
  const [bio, setBio] = useState('');
  const [expertise, setExpertise] = useState('');
  const [availability, setAvailability] = useState<'available' | 'in_session' | 'offline'>('available');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [sessions, setSessions] = useState<{ id: string; role: string; createdAt: string; lastSeenAt: string }[]>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await apiRequest<{
          profile: {
            name: string;
            email: string;
            title: string;
            organizationName: string;
            bio: string;
            expertise: string[];
            availability: 'available' | 'in_session' | 'offline';
            linkedinUrl: string;
            githubUrl: string;
          };
          mfaEnabled: boolean;
          activeSessions: { id: string; role: string; createdAt: string; lastSeenAt: string }[];
        }>('/judge/profile');
        setName(res.profile.name);
        setEmail(res.profile.email);
        setTitle(res.profile.title);
        setOrgName(res.profile.organizationName);
        setBio(res.profile.bio);
        setExpertise(res.profile.expertise.join(', '));
        setAvailability(res.profile.availability);
        setLinkedinUrl(res.profile.linkedinUrl);
        setGithubUrl(res.profile.githubUrl);
        setMfaEnabled(res.mfaEnabled);
        setSessions(res.activeSessions);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/judge/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          organizationName: orgName,
          bio,
          expertise: expertise.split(',').map((x) => x.trim()).filter(Boolean),
          availability,
          linkedinUrl,
          githubUrl,
        }),
      });
      notify('Profile updated', 'Availability and bio saved without altering assignments or permissions.', 'success');
    } catch (err) {
      notify('Error', err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Judge Profile & Settings
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Manage expertise and availability. Profile updates never change your project assignments or permissions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Surface className="lg:col-span-8 p-6">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b glass-divider">
              <div>
                <h3 className="text-base font-display font-bold flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#2563EB]" /> {name}
                </h3>
                <p className="text-xs text-[#64748B]">{email}</p>
              </div>
              <StatusText status={availability} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Title / Role" value={title} onChange={(e) => setTitle(e.target.value)} />
              <Input label="Institution / Company" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
            </div>
            <Textarea label="Professional Bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Expertise (comma-separated)" value={expertise} onChange={(e) => setExpertise(e.target.value)} />
              <Select label="Current Availability" value={availability} onChange={(e) => setAvailability(e.target.value as typeof availability)}>
                <option value="available">Available</option>
                <option value="in_session">In Session</option>
                <option value="offline">Offline</option>
              </Select>
              <Input label="LinkedIn URL" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} />
              <Input label="GitHub URL" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} />
            </div>
            <Button size="sm" type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile & Availability'}
            </Button>
          </form>
        </Surface>

        <Surface className="lg:col-span-4 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-display font-bold">Security & Active Sessions</h3>
          <MetaLine items={[mfaEnabled ? 'MFA Enabled' : 'MFA Recommended', `${sessions.length} active session(s)`]} />
          <div className="space-y-2">
            {sessions.map((s) => (
              <div key={s.id} className="p-2.5 rounded-xl glass-subtle space-y-0.5">
                <p className="font-semibold capitalize">{s.role.replace(/_/g, ' ')}</p>
                <p className="text-[10px] text-[#64748B]">Last active: {formatDateTime(s.lastSeenAt)}</p>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}
