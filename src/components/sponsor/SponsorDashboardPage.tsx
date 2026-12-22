import React, { useEffect, useState } from 'react';
import { ArrowRight, Bell, Calendar, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import { apiRequest, formatDateTime, formatINR, formatShortDate } from '../../lib/api';
import { Button, EmptyState, MetaLine, MetricBlock, SafeBanner, SkeletonRows, StatusText, Surface } from '../ui';
import { repRoleLabel, type SponsorSection } from './sponsorTypes';

interface SponsorDashboardData {
  company: { id: string; name: string; industry: string; verified: boolean };
  representative: { name: string; role: string; permissions: SponsorSection[] };
  metrics: {
    activeSponsorships: number;
    sponsoredHackathons: number;
    pendingProposals: number;
    approvedProposals: number;
    negotiationProposals: number;
    totalInvestmentInr: number | null;
    pendingPaymentsInr: number | null;
    upcomingEvents: number;
    pendingBrandMaterials: number;
    publishedBrandAssets: number;
    benefitsAwaitingDelivery: number;
    completedDeliverables: number;
    unreadNotifications: number;
  };
  activePartnerships: Array<{
    id: string;
    organizationName: string;
    hackathonTitle: string;
    hackathonId?: string;
    packageName: string;
    amountInr: number | null;
    status: string;
    agreementStatus: string;
    startDate: string;
    endDate: string | null;
  }>;
  pendingActions: Array<{ id: string; category: string; title: string; dueAt?: string; tab: SponsorSection }>;
  upcomingEvents: Array<{
    id: string;
    title: string;
    organizationName: string;
    mode: string;
    status: string;
    startDate: string;
    endDate: string;
    bannerUrl: string;
    registrationCount: number;
    teamCount: number;
  }>;
  performance: {
    verifiedRegistrations: number;
    verifiedTeams: number;
    deliverableCompletionPct: number;
    publishedPlacements: number;
    externalReachAvailable: boolean;
  };
  recentCommunications: Array<{
    id: string;
    subject: string;
    senderName: string;
    threadType: string;
    createdAt: string;
  }>;
  deadlines: Array<{ id: string; label: string; type: string; date: string; tab: SponsorSection }>;
  alerts: Array<{ id: string; title: string; body: string; category: string; relatedTab?: SponsorSection; createdAt: string }>;
  aiConfigured: boolean;
}

export function SponsorDashboardPage({
  onNavigate,
}: {
  onNavigate: (section: SponsorSection) => void;
}) {
  const [data, setData] = useState<SponsorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<SponsorDashboardData>('/sponsor/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return <SkeletonRows count={6} />;

  const perms = data.representative.permissions;
  const can = (m: SponsorSection) => perms.includes(m);
  const m = data.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            {data.company.name}
          </h2>
          <MetaLine
            items={[
              data.company.industry,
              data.company.verified ? 'Verified Partner' : 'Pending Verification',
              repRoleLabel(data.representative.role),
              `${m.unreadNotifications} unread alerts`,
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {can('explore') && (
            <Button variant="secondary" size="sm" onClick={() => onNavigate('explore')}>
              Explore Hackathons
            </Button>
          )}
          {can('proposals') && (
            <Button size="sm" onClick={() => onNavigate('proposals')}>
              New Proposal
            </Button>
          )}
          {can('ai') && (
            <Button variant="secondary" size="sm" onClick={() => onNavigate('ai')}>
              <Sparkles className="w-3.5 h-3.5" />
              AI Assistant
            </Button>
          )}
        </div>
      </div>

      {/* Top KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricBlock
          label="Active Sponsorships"
          value={m.activeSponsorships}
          note={`${m.sponsoredHackathons} sponsored hackathons`}
        />
        <MetricBlock
          label="Proposal Pipeline"
          value={m.pendingProposals + m.negotiationProposals}
          note={`${m.approvedProposals} approved · ${m.negotiationProposals} negotiating`}
        />
        {m.totalInvestmentInr !== null ? (
          <MetricBlock
            label="Sponsorship Investment"
            value={formatINR(m.totalInvestmentInr)}
            note={`${formatINR(m.pendingPaymentsInr || 0)} pending due`}
          />
        ) : (
          <MetricBlock
            label="Brand Materials"
            value={m.publishedBrandAssets}
            note={`${m.pendingBrandMaterials} in review / draft`}
          />
        )}
        <MetricBlock
          label="Deliverables Completed"
          value={m.completedDeliverables}
          note={`${m.benefitsAwaitingDelivery} awaiting delivery`}
        />
      </div>

      {/* Active Partnerships + Pending Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Surface className="lg:col-span-2 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Active Partnerships
            </h3>
            {can('partnerships') && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('partnerships')}>
                View all <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
          {data.activePartnerships.length === 0 ? (
            <EmptyState
              title="No active partnerships yet"
              description="Approved sponsorship proposals with completed agreements will appear here."
            />
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.activePartnerships.map((p) => (
                <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                      {p.hackathonTitle}
                    </p>
                    <MetaLine
                      items={[
                        p.organizationName,
                        p.packageName,
                        `Agreement: ${p.agreementStatus}`,
                        p.endDate ? `Ends ${formatShortDate(p.endDate)}` : null,
                      ]}
                    />
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {p.amountInr !== null && (
                      <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                        {formatINR(p.amountInr)}
                      </span>
                    )}
                    <StatusText status={p.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Pending Actions
            </h3>
            <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
              {data.pendingActions.length} open
            </span>
          </div>
          {data.pendingActions.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8] space-y-1">
              <CheckCircle2 className="w-5 h-5 mx-auto text-[#0D9488]" />
              <p>All caught up on pending actions.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.pendingActions.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => can(a.tab) && onNavigate(a.tab)}
                  className="w-full text-left p-3 rounded-xl glass-subtle hover:border-[#3B82F6]/40 transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-[#2563EB] dark:text-[#60A5FA]">
                    <span>{a.category}</span>
                    {a.dueAt && <span className="text-[#64748B] dark:text-[#94A3B8]">{formatShortDate(a.dueAt)}</span>}
                  </div>
                  <p className="text-xs text-[#0F172A] dark:text-[#F1F5F9] mt-1 leading-snug">{a.title}</p>
                </button>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Upcoming Events + Verified Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Surface className="lg:col-span-2 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Upcoming Sponsored Events
            </h3>
            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{m.upcomingEvents} scheduled</span>
          </div>
          {data.upcomingEvents.length === 0 ? (
            <EmptyState title="No upcoming sponsored events" description="Confirmed partnerships for live or upcoming hackathons will appear here." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {data.upcomingEvents.map((ev) => (
                <div key={ev.id} className="rounded-xl overflow-hidden border border-[#0F172A]/8 dark:border-white/10">
                  <SafeBanner src={ev.bannerUrl} alt={ev.title} className="w-full h-24" />
                  <div className="p-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] line-clamp-1">{ev.title}</p>
                      <StatusText status={ev.status} />
                    </div>
                    <MetaLine
                      items={[
                        ev.organizationName,
                        ev.mode,
                        formatShortDate(ev.startDate),
                        `${ev.registrationCount} registered`,
                      ]}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Sponsorship Performance
            </h3>
            {can('analytics') && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('analytics')}>
                Reports
              </Button>
            )}
          </div>
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl glass-subtle flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Verified Registrations</span>
              <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{data.performance.verifiedRegistrations}</span>
            </div>
            <div className="p-3 rounded-xl glass-subtle flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Active Teams</span>
              <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{data.performance.verifiedTeams}</span>
            </div>
            <div className="p-3 rounded-xl glass-subtle flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Deliverables Completed</span>
              <span className="font-mono font-semibold text-[#0D9488] dark:text-[#14B8A6]">{data.performance.deliverableCompletionPct}%</span>
            </div>
            <div className="p-3 rounded-xl glass-subtle flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">Published Brand Placements</span>
              <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{data.performance.publishedPlacements}</span>
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              Showing verified platform records only. External social impressions and link clicks require an analytics integration.
            </p>
          </div>
        </Surface>
      </div>

      {/* Recent Communications + Deadlines + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Surface className="lg:col-span-2 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Recent Organization Communications
            </h3>
            {can('comms') && (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('comms')}>
                Open Inbox
              </Button>
            )}
          </div>
          {data.recentCommunications.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] py-4">No messages yet.</p>
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.recentCommunications.map((msg) => (
                <div key={msg.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">{msg.subject}</p>
                    <MetaLine items={[msg.senderName, msg.threadType.replace(/_/g, ' ')]} />
                  </div>
                  <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] shrink-0">
                    {formatDateTime(msg.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-4">
          <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#2563EB]" /> Deadlines & Alerts
          </h3>
          {data.deadlines.length === 0 && data.alerts.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">No upcoming deadlines or unread alerts.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.deadlines.map((dl) => (
                <button
                  key={dl.id}
                  type="button"
                  onClick={() => can(dl.tab) && onNavigate(dl.tab)}
                  className="w-full text-left flex items-center justify-between gap-2 p-2.5 rounded-xl glass-subtle cursor-pointer hover:border-[#3B82F6]/40"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">{dl.label}</p>
                    <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {dl.type}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                    {formatShortDate(dl.date)}
                  </span>
                </button>
              ))}
              {data.alerts.slice(0, 2).map((al) => (
                <div key={al.id} className="p-2.5 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/8 text-[11px]">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1">
                    <Bell className="w-3 h-3 text-[#F59E0B]" /> {al.title}
                  </p>
                  <p className="text-[#475569] dark:text-[#94A3B8] mt-0.5 line-clamp-2">{al.body}</p>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}
