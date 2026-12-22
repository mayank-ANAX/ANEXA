import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Search, Trophy, Users } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  Modal,
  SafeBanner,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import { EventRoleTag } from './participantTypes';

interface DiscoverHackathon {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationType: string;
  organizerContactName: string;
  organizerContactEmail: string;
  title: string;
  tagline: string;
  description: string;
  bannerUrl: string;
  mode: 'online' | 'hybrid' | 'in_person';
  status: string;
  tracks: string[];
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  eligibility: string;
  rules: string;
  prizePool: string;
  maxParticipants: number;
  minTeamSize: number;
  maxTeamSize: number;
  problemStatements: { id: string; title: string; track: string; description: string }[];
  rounds: { id: string; name: string; type: string; status: string; startTime: string; endTime: string }[];
  registrationStatus: string | null;
  selectionStatus: string | null;
  eventRole: 'team_leader' | 'participant' | null;
  eligibilityCheck: {
    eligible: boolean;
    alreadyRegistered: boolean;
    deadlinePassed: boolean;
    isFull: boolean;
    canWaitlist: boolean;
    reasons: string[];
    regCount: number;
  };
}

export function ParticipantDiscoverPage({
  onOpenWorkspace,
}: {
  onOpenWorkspace: (hackathonId: string) => void;
}) {
  const { user, refreshProfile } = useAuth();
  const { notify } = useToast();
  const [list, setList] = useState<DiscoverHackathon[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('all');
  const [status, setStatus] = useState('all');
  const [domain, setDomain] = useState('');
  const [tech, setTech] = useState('');
  const [eligibleOnly, setEligibleOnly] = useState(false);

  const [selected, setSelected] = useState<DiscoverHackathon | null>(null);
  const [regTarget, setRegTarget] = useState<DiscoverHackathon | null>(null);
  const [regForm, setRegForm] = useState({
    institution: user?.institution || '',
    trackPreference: '',
    skills: (user?.skills || []).join(', '),
    eligibilityNote: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (mode !== 'all') params.set('mode', mode);
      if (status !== 'all') params.set('status', status);
      if (domain.trim()) params.set('domain', domain.trim());
      if (tech.trim()) params.set('tech', tech.trim());
      if (eligibleOnly) params.set('eligibleOnly', 'true');
      const res = await apiRequest<{ hackathons: DiscoverHackathon[] }>(`/participant/hackathons/discover?${params.toString()}`);
      setList(res.hackathons);
    } catch (err) {
      notify('Discovery error', err instanceof Error ? err.message : 'Unable to fetch hackathons.', 'error');
    } finally {
      setLoading(false);
    }
  }, [q, mode, status, domain, tech, eligibleOnly, notify]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  const submitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regTarget) return;
    setSubmitting(true);
    try {
      await apiRequest(`/participant/hackathons/${regTarget.id}/register`, {
        method: 'POST',
        body: JSON.stringify({
          institution: regForm.institution,
          trackPreference: regForm.trackPreference,
          skills: regForm.skills.split(',').map((s) => s.trim()).filter(Boolean),
          eligibilityNote: regForm.eligibilityNote,
        }),
      });
      await refreshProfile();
      notify('Registration submitted', `You are now registered for ${regTarget.title}.`, 'success');
      setRegTarget(null);
      setSelected(null);
      void load();
    } catch (err) {
      notify('Registration blocked', err instanceof Error ? err.message : 'Unable to register.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Discover Hackathons</h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
          Search across organizations, filter by domain, tech, mode, or eligibility, and register directly.
        </p>
      </div>

      {/* Filters */}
      <Surface className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <div className="lg:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-[33px]" />
          <Input
            label="Search"
            placeholder="Name, keyword, or organization..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="!pl-8"
          />
        </div>
        <Input label="Domain / Track" placeholder="e.g., Healthcare" value={domain} onChange={(e) => setDomain(e.target.value)} />
        <Input label="Technology" placeholder="e.g., AI, FinTech" value={tech} onChange={(e) => setTech(e.target.value)} />
        <Select label="Mode" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="all">All modes</option>
          <option value="online">Online</option>
          <option value="hybrid">Hybrid</option>
          <option value="in_person">In person</option>
        </Select>
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="published">Open / Upcoming</option>
          <option value="live">Live</option>
          <option value="judging">Judging</option>
          <option value="completed">Completed</option>
        </Select>
        <div className="lg:col-span-6 flex items-center justify-between pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={eligibleOnly} onChange={(e) => setEligibleOnly(e.target.checked)} />
            Show only hackathons I am eligible to register for
          </label>
          <span className="text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">{list.length} event(s)</span>
        </div>
      </Surface>

      {loading ? (
        <SkeletonRows count={4} />
      ) : list.length === 0 ? (
        <EmptyState title="No matching hackathons" description="Try broadening your search keywords or clearing filters." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {list.map((hk) => {
            const isReg = Boolean(hk.registrationStatus);
            return (
              <Surface key={hk.id} className="overflow-hidden flex flex-col">
                <SafeBanner src={hk.bannerUrl} alt={hk.title} className="w-full h-36" />
                <div className="p-5 space-y-3 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <MetaLine items={[hk.organizationName, hk.mode.replace('_', ' ')]} />
                    <StatusText status={hk.registrationStatus || hk.status} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC] leading-snug">{hk.title}</h3>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-2">{hk.tagline}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {hk.tracks.slice(0, 3).map((t) => (
                      <span key={t} className="px-2 py-0.5 rounded-lg glass-subtle text-[11px] text-[#0F172A] dark:text-[#E2E8F0]">
                        {t}
                      </span>
                    ))}
                  </div>
                  <div className="space-y-1 text-[11px] text-[#475569] dark:text-[#94A3B8] pt-1">
                    <p className="flex items-center gap-1.5"><Trophy className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" /><span className="truncate">{hk.prizePool}</span></p>
                    <p className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />Team size: {hk.minTeamSize}–{hk.maxTeamSize} · {hk.eligibilityCheck.regCount}/{hk.maxParticipants} registered</p>
                    <p className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-[#14B8A6] shrink-0" />Reg deadline: {formatShortDate(hk.registrationDeadline)}</p>
                  </div>

                  {isReg && hk.eventRole && (
                    <div className="flex items-center gap-2">
                      <EventRoleTag role={hk.eventRole} />
                      {hk.selectionStatus && <StatusText status={hk.selectionStatus} />}
                    </div>
                  )}

                  <div className="mt-auto pt-3 border-t glass-divider flex items-center justify-between gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setSelected(hk)}>Details</Button>
                    {isReg ? (
                      <Button variant="secondary" size="sm" onClick={() => onOpenWorkspace(hk.id)}>Open Workspace</Button>
                    ) : hk.eligibilityCheck.eligible ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setRegTarget(hk);
                          setRegForm({
                            institution: user?.institution || '',
                            trackPreference: hk.tracks[0] || '',
                            skills: (user?.skills || []).join(', '),
                            eligibilityNote: '',
                          });
                        }}
                      >
                        {hk.eligibilityCheck.canWaitlist ? 'Join Waitlist' : 'Register'}
                      </Button>
                    ) : (
                      <span className="text-[11px] font-medium text-[#DC2626] dark:text-[#FCA5A5] truncate max-w-[140px]" title={hk.eligibilityCheck.reasons[0]}>
                        {hk.eligibilityCheck.reasons[0]}
                      </span>
                    )}
                  </div>
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        description={selected ? `${selected.organizationName} · ${selected.mode.replace('_', ' ')}` : undefined}
        maxWidth="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <SafeBanner src={selected.bannerUrl} alt={selected.title} className="w-full h-40 rounded-xl" />
            <p className="text-[#0F172A] dark:text-[#E2E8F0] leading-relaxed">{selected.description}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl glass-subtle">
                <p className="text-[#64748B]">Dates</p>
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">{formatShortDate(selected.startDate)} – {formatShortDate(selected.endDate)}</p>
              </div>
              <div className="p-3 rounded-xl glass-subtle">
                <p className="text-[#64748B]">Team Size</p>
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">{selected.minTeamSize}–{selected.maxTeamSize} members</p>
              </div>
              <div className="p-3 rounded-xl glass-subtle">
                <p className="text-[#64748B]">Reg Deadline</p>
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">{formatShortDate(selected.registrationDeadline)}</p>
              </div>
              <div className="p-3 rounded-xl glass-subtle">
                <p className="text-[#64748B]">Organizer</p>
                <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 truncate">{selected.organizerContactName}</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Prizes & Rewards</h4>
              <p className="text-[#475569] dark:text-[#94A3B8]">{selected.prizePool}</p>
            </div>
            <div className="space-y-1.5">
              <h4 className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Eligibility Criteria</h4>
              <p className="text-[#475569] dark:text-[#94A3B8]">{selected.eligibility}</p>
            </div>
            <div className="space-y-1.5">
              <h4 className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Rules</h4>
              <p className="text-[#475569] dark:text-[#94A3B8]">{selected.rules}</p>
            </div>

            {selected.problemStatements.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Problem Statements & Tracks</h4>
                <div className="space-y-2">
                  {selected.problemStatements.map((ps) => (
                    <div key={ps.id} className="p-3 rounded-xl glass-subtle space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{ps.title}</p>
                        <span className="text-[11px] text-[#2563EB] dark:text-[#93C5FD]">{ps.track}</span>
                      </div>
                      <p className="text-[#475569] dark:text-[#94A3B8]">{ps.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selected.rounds.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Published Schedule</h4>
                <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                  {selected.rounds.map((r) => (
                    <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</p>
                        <p className="text-[#64748B] tabular-nums">{formatDateTime(r.startTime)} → {formatDateTime(r.endTime)}</p>
                      </div>
                      <StatusText status={r.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t glass-divider flex items-center justify-between gap-3">
              <span className="text-[#475569] dark:text-[#94A3B8]">
                Contact: {selected.organizerContactEmail || 'Via Event Help & Support'}
              </span>
              {selected.registrationStatus ? (
                <Button variant="primary" size="sm" onClick={() => { setSelected(null); onOpenWorkspace(selected.id); }}>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Open Workspace
                </Button>
              ) : selected.eligibilityCheck.eligible ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setRegTarget(selected);
                    setRegForm({
                      institution: user?.institution || '',
                      trackPreference: selected.tracks[0] || '',
                      skills: (user?.skills || []).join(', '),
                      eligibilityNote: '',
                    });
                  }}
                >
                  {selected.eligibilityCheck.canWaitlist ? 'Join Waitlist' : 'Register Now'}
                </Button>
              ) : (
                <span className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{selected.eligibilityCheck.reasons.join(' · ')}</span>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Registration Modal */}
      <Modal
        open={Boolean(regTarget)}
        onClose={() => setRegTarget(null)}
        title={`Register — ${regTarget?.title || ''}`}
        description={regTarget?.eligibilityCheck.canWaitlist ? 'Event is currently full; submitting will place you on the waitlist.' : 'Confirm your eligibility details to join.'}
      >
        {regTarget && (
          <form onSubmit={submitRegistration} className="space-y-4">
            <Input
              label="Institution / Organization"
              required
              placeholder="e.g., IIT Madras / Horizon Tech"
              value={regForm.institution}
              onChange={(e) => setRegForm({ ...regForm, institution: e.target.value })}
            />
            <Select
              label="Preferred Track"
              value={regForm.trackPreference}
              onChange={(e) => setRegForm({ ...regForm, trackPreference: e.target.value })}
            >
              {regTarget.tracks.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
            <Input
              label="Key Skills (comma separated)"
              value={regForm.skills}
              onChange={(e) => setRegForm({ ...regForm, skills: e.target.value })}
            />
            <Textarea
              label="Eligibility Note (optional)"
              rows={2}
              placeholder="Confirm year of study, department, or relevant experience..."
              value={regForm.eligibilityNote}
              onChange={(e) => setRegForm({ ...regForm, eligibilityNote: e.target.value })}
            />
            <div className="p-3 rounded-xl glass-subtle text-[11px] text-[#475569] dark:text-[#94A3B8]">
              <strong>Eligibility Check:</strong> {regTarget.eligibility}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRegTarget(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Submitting...' : regTarget.eligibilityCheck.canWaitlist ? 'Join Waitlist' : 'Confirm Registration'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
