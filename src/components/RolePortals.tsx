import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate, roleLabel } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { Hackathon, Meeting, Organization } from '../types';
import { Button, MetaLine, MetricBlock, SafeBanner, SkeletonRows, StatusText, Surface } from './ui';

export type SuperAdminTab = 'overview' | 'organizations' | 'roles' | 'audit';
export type SponsorTab = 'overview' | 'showcase' | 'events' | 'talent';

export function SuperAdminPortal({ tab }: { tab: SuperAdminTab }) {
  const { switchOrganization } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState<{
    totals: Record<string, number>;
    organizations: Array<Organization & { memberCount: number; hackathonCount: number; submissionCount: number }>;
    roleCounts: Array<{ role: string; count: number }>;
    auditLogs: Array<{ id: string; organizationId: string; actorName: string; action: string; details: string; createdAt: string }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<NonNullable<typeof data>>('/admin/overview');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data) return <SkeletonRows count={6} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
          Platform Super Admin Portal
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
          Cross-organization governance, role distribution, and platform-wide audit activity
        </p>
      </div>

      {tab === 'overview' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <MetricBlock label="Organizations" value={data.totals.organizations} />
            <MetricBlock label="Total Accounts" value={data.totals.users} />
            <MetricBlock label="Active Hackathons" value={data.totals.hackathons} />
            <MetricBlock label="Teams Formed" value={data.totals.teams} />
            <MetricBlock label="Submissions" value={data.totals.submissions} />
            <MetricBlock label="Evaluations" value={data.totals.evaluations} />
          </div>

          <Surface className="p-5 space-y-4">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Active Memberships by Role
            </h3>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.roleCounts.map((r) => ({ ...r, label: roleLabel(r.role) }))}
                  margin={{ top: 8, right: 12, left: -20, bottom: 16 }}
                >
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} interval={0} angle={-15} textAnchor="end" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: 'rgba(11, 18, 34, 0.85)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 12, fontSize: 12, color: '#F1F5F9' }} />
                  <Bar dataKey="count" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Surface>
        </>
      )}

      {tab === 'organizations' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.organizations.map((org) => (
            <Surface key={org.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{org.name}</h3>
                  <MetaLine items={[org.type, org.domain, org.plan]} />
                </div>
                <StatusText status="active" />
              </div>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">{org.description}</p>
              <div className="pt-3 border-t glass-divider flex items-center justify-between text-xs">
                <MetaLine items={[`${org.memberCount} members`, `${org.hackathonCount} events`, `${org.submissionCount} submissions`]} />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await switchOrganization(org.id);
                    notify('Workspace switched', `Active context set to ${org.name}.`, 'info');
                    void load();
                  }}
                >
                  Inspect Tenant
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      )}

      {tab === 'roles' && (
        <Surface className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b glass-divider text-[#475569] dark:text-[#94A3B8]">
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Active Memberships</th>
                <th className="px-4 py-3 font-medium">Portal Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.roleCounts.map((r) => (
                <tr key={r.role}>
                  <td className="px-4 py-3 font-medium text-[#0F172A] dark:text-[#F1F5F9]">{roleLabel(r.role)}</td>
                  <td className="px-4 py-3 font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">{r.count}</td>
                  <td className="px-4 py-3 text-[#475569] dark:text-[#94A3B8]">
                    {r.role === 'super_admin'
                      ? 'Cross-tenant platform governance'
                      : r.role === 'sponsor'
                      ? 'Showcase, tracks, and opt-in talent directory'
                      : r.role === 'judge'
                      ? 'Weighted scorecards and editable AI briefs'
                      : r.role === 'mentor'
                      ? 'Office hours and team feedback'
                      : ['org_owner', 'org_admin', 'organizer'].includes(r.role)
                      ? 'Organization operations and Command Center'
                      : 'Team collaboration, virtual room, and passport'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      )}

      {tab === 'audit' && (
        <Surface className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
          {data.auditLogs.map((log) => (
            <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="text-[#0F172A] dark:text-[#F1F5F9]">{log.details}</p>
                <MetaLine items={[log.actorName, log.action, log.organizationId]} />
              </div>
              <span className="text-[#475569] dark:text-[#94A3B8] tabular-nums shrink-0">{formatDateTime(log.createdAt)}</span>
            </div>
          ))}
        </Surface>
      )}
    </div>
  );
}

export function SponsorPortal({ tab }: { tab: SponsorTab }) {
  const { activeOrganization, user } = useAuth();
  const [data, setData] = useState<{
    metrics: Record<string, number>;
    hackathons: Hackathon[];
    finalistShowcase: Array<{
      teamId: string;
      teamName: string;
      track: string;
      status: string;
      projectTitle: string;
      summary: string;
      techStack: string[];
      githubUrl: string;
      demoUrl: string;
      avgScore: number | null;
    }>;
    meetings: Meeting[];
    talentDirectory: Array<{
      id: string;
      name: string;
      headline: string;
      avatarInitials: string;
      skills: string[];
      desiredRoles: string[];
      experience: string;
      availability: string;
    }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<NonNullable<typeof data>>('/sponsor/overview')
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
          Sponsor & Partner Portal
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
          {user?.name} · {activeOrganization?.name} showcase, live demo rooms, and opt-in talent directory
        </p>
      </div>

      {tab === 'overview' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricBlock label="Sponsored Events" value={data.metrics.sponsoredEvents} />
            <MetricBlock label="Registered Builders" value={data.metrics.totalParticipants} />
            <MetricBlock label="Finalist / Qualified Teams" value={data.metrics.finalistTeams} />
            <MetricBlock label="Opt-In Talent Profiles" value={data.metrics.consentingProfiles} />
          </div>

          <Surface className="p-5 space-y-3">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Upcoming Finalist Demos & Sessions
            </h3>
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.meetings.map((m) => (
                <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{m.title}</p>
                    <MetaLine items={[m.hostName, formatDateTime(m.scheduledAt)]} />
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusText status={m.status} />
                    <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                      Join <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </Surface>
        </>
      )}

      {tab === 'showcase' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.finalistShowcase.map((team) => (
            <Surface key={team.teamId} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <MetaLine items={[team.track, team.status]} />
                  <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                    {team.projectTitle}
                  </h3>
                  <p className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA]">Team {team.teamName}</p>
                </div>
                {team.avgScore !== null && (
                  <div className="text-right shrink-0">
                    <p className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                      {team.avgScore}
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">Avg Score</p>
                  </div>
                )}
              </div>
              {team.summary && <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">{team.summary}</p>}
              <MetaLine items={team.techStack} />
              <div className="pt-2 border-t glass-divider flex items-center gap-4 text-xs">
                {team.githubUrl && (
                  <a href={team.githubUrl} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                    GitHub Repository
                  </a>
                )}
                {team.demoUrl && (
                  <a href={team.demoUrl} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                    Live Demo
                  </a>
                )}
              </div>
            </Surface>
          ))}
        </div>
      )}

      {tab === 'events' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.hackathons.map((hk) => (
            <Surface key={hk.id} className="overflow-hidden flex flex-col">
              <SafeBanner src={hk.bannerUrl} alt={hk.title} className="w-full h-36" />
              <div className="p-5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{hk.title}</h3>
                  <StatusText status={hk.status} />
                </div>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{hk.prizePool}</p>
                <MetaLine items={[`${hk.registrationCount || 0} registered`, `${hk.teamCount || 0} teams`, formatShortDate(hk.startDate)]} />
              </div>
            </Surface>
          ))}
        </div>
      )}

      {tab === 'talent' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-[#0D9488] dark:text-[#14B8A6]">
            <ShieldCheck className="w-4 h-4" />
            <span>Showing only participants who opted in to profile sharing consent.</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.talentDirectory.map((person) => (
              <Surface key={person.id} className="p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl glass-btn-primary text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {person.avatarInitials}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">{person.name}</h3>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">{person.headline}</p>
                  </div>
                </div>
                <MetaLine items={person.skills} />
                <MetaLine items={[`Roles: ${person.desiredRoles.join(', ') || 'Flexible'}`, person.experience]} />
              </Surface>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
