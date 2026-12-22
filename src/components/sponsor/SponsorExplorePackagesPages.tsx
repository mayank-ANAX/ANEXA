import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Scale, Search, ShieldCheck } from 'lucide-react';
import { apiRequest, formatINR, formatShortDate } from '../../lib/api';
import { Button, EmptyState, Input, MetaLine, Modal, SafeBanner, Select, SkeletonRows, StatusText, Surface } from '../ui';
import {
  safeExternalHref,
  type ProposalDraftSeed,
  type SponsorExploreHackathon,
  type SponsorPackageRow,
} from './sponsorTypes';

export function SponsorExplorePage({
  onStartProposal,
}: {
  onStartProposal: (seed: ProposalDraftSeed) => void;
}) {
  const [hackathons, setHackathons] = useState<SponsorExploreHackathon[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('');
  const [domain, setDomain] = useState('');
  const [industry, setIndustry] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [selected, setSelected] = useState<SponsorExploreHackathon | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (mode) params.set('mode', mode);
      if (domain.trim()) params.set('domain', domain.trim());
      if (industry.trim()) params.set('industry', industry.trim());
      if (maxBudget) params.set('maxBudget', maxBudget);
      const res = await apiRequest<{ hackathons: SponsorExploreHackathon[] }>(`/sponsor/explore?${params.toString()}`);
      setHackathons(res.hackathons || []);
    } finally {
      setLoading(false);
    }
  }, [q, mode, domain, industry, maxBudget]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
          Explore Hackathons
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
          Discover hackathons open for corporate sponsorship. Only public, discovery-enabled events are shown.
        </p>
      </div>

      <Surface className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search event, organization, or domain..."
            className="pl-8"
          />
        </div>
        <Select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="">All Modes</option>
          <option value="online">Online</option>
          <option value="hybrid">Hybrid</option>
          <option value="in_person">In-Person</option>
        </Select>
        <Input
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="Domain / Track (e.g. AI)"
        />
        <div className="flex gap-2">
          <Input
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            placeholder="Industry"
          />
          <Select value={maxBudget} onChange={(e) => setMaxBudget(e.target.value)} aria-label="Max sponsorship budget">
            <option value="">Any Budget</option>
            <option value="200000">≤ ₹2L</option>
            <option value="500000">≤ ₹5L</option>
            <option value="1000000">≤ ₹10L</option>
          </Select>
        </div>
      </Surface>

      {loading ? (
        <SkeletonRows count={4} />
      ) : hackathons.length === 0 ? (
        <EmptyState
          title="No matching sponsorship opportunities"
          description="Try widening your search filters or check back as more organizations enable sponsorship discovery."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hackathons.map((hk) => (
            <Surface key={hk.id} className="overflow-hidden flex flex-col">
              <SafeBanner src={hk.bannerUrl} alt={hk.title} className="w-full h-36" />
              <div className="p-5 flex-1 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <MetaLine items={[hk.organizationName, hk.domain, hk.mode]} />
                    <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                      {hk.title}
                    </h3>
                  </div>
                  <StatusText status={hk.status} />
                </div>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-2 leading-relaxed">
                  {hk.description}
                </p>
                <MetaLine
                  items={[
                    `Audience: ${hk.expectedAudience}`,
                    hk.location,
                    `Deadline: ${formatShortDate(hk.sponsorshipDeadline)}`,
                  ]}
                />
                {hk.targetIndustries.length > 0 && (
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    Industries: {hk.targetIndustries.join(' · ')}
                  </p>
                )}
                <div className="mt-auto pt-3 border-t glass-divider flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-[#475569] dark:text-[#94A3B8]">
                      {hk.packagesCount} packages
                    </span>
                    {hk.lowestPackagePriceInr !== null && (
                      <span className="ml-2 font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                        from {formatINR(hk.lowestPackagePriceInr)}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setSelected(hk)}>
                      Details
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        onStartProposal({
                          hackathonId: hk.id,
                          packageId: hk.packages[0]?.id,
                          amountInr: hk.packages[0]?.priceInr,
                          title: `${hk.title} Sponsorship Proposal`,
                        })
                      }
                    >
                      Propose
                    </Button>
                  </div>
                </div>
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || 'Hackathon Details'}
        maxWidth="max-w-2xl"
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <SafeBanner src={selected.bannerUrl} alt={selected.title} className="w-full h-40 rounded-xl" />
            <div className="space-y-1">
              <MetaLine items={[selected.organizationName, selected.category, selected.mode, selected.location]} />
              <p className="text-[#0F172A] dark:text-[#F1F5F9] leading-relaxed">{selected.description}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-xl glass-subtle">
              <div>
                <p className="text-[10px] uppercase text-[#64748B]">Event Dates</p>
                <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  {formatShortDate(selected.startDate)} – {formatShortDate(selected.endDate)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-[#64748B]">Expected Reach</p>
                <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  {selected.expectedReach || `${selected.expectedAudience} capacity`}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-[#64748B]">Prize Pool</p>
                <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{selected.prizePool}</p>
              </div>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Available Sponsorship Packages</p>
              {selected.packages.map((pkg) => (
                <div key={pkg.id} className="p-3 rounded-xl glass-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {pkg.name} · <span className="font-mono">{formatINR(pkg.priceInr)}</span>
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                      {pkg.availableSlots} of {pkg.totalSlots} slots open · {pkg.benefits.slice(0, 2).join(', ')}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      const id = selected.id;
                      const t = selected.title;
                      setSelected(null);
                      onStartProposal({ hackathonId: id, packageId: pkg.id, amountInr: pkg.priceInr, title: `${pkg.name} — ${t}` });
                    }}
                  >
                    Apply
                  </Button>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t glass-divider flex items-center justify-between">
              <span className="text-[#475569] dark:text-[#94A3B8]">
                Contact: {selected.organizationContactEmail || 'Via ANEXA Communication Center'}
              </span>
              {safeExternalHref(selected.organizationWebsite) && (
                <a
                  href={safeExternalHref(selected.organizationWebsite)!}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                >
                  Organization Site <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function SponsorPackagesPage({
  onStartProposal,
}: {
  onStartProposal: (seed: ProposalDraftSeed) => void;
}) {
  const [packages, setPackages] = useState<SponsorPackageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [orgFilter, setOrgFilter] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ packages: SponsorPackageRow[] }>('/sponsor/packages')
      .then((res) => setPackages(res.packages || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <SkeletonRows count={5} />;

  const orgs = Array.from(new Map(packages.map((p) => [p.organizationId, p.organizationName])).entries());
  const visible = packages.filter((p) => !orgFilter || p.organizationId === orgFilter);
  const compared = packages.filter((p) => compareIds.includes(p.id));

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Sponsorship Packages
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
            Official packages are controlled by Organization Owners (read-only). Submit custom requests for approval.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)} className="w-48">
            <option value="">All Organizations</option>
            {orgs.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </Select>
          <Button
            variant="secondary"
            size="sm"
            disabled={compareIds.length < 2}
            onClick={() => setShowCompare(true)}
          >
            <Scale className="w-3.5 h-3.5" /> Compare ({compareIds.length}/3)
          </Button>
          <Button
            size="sm"
            onClick={() => onStartProposal({ isCustom: true, title: 'Custom Sponsorship Package Request' })}
          >
            Request Custom Package
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No official packages listed" description="Organizations have not published active sponsorship tiers yet." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((pkg) => {
            const isSelected = compareIds.includes(pkg.id);
            return (
              <Surface key={pkg.id} className="p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <MetaLine items={[pkg.organizationName, pkg.tier.toUpperCase()]} />
                    <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                      {pkg.name}
                    </h3>
                  </div>
                  <p className="text-base font-mono font-bold text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                    {formatINR(pkg.priceInr)}
                  </p>
                </div>
                <div className="text-[11px] flex items-center justify-between text-[#475569] dark:text-[#94A3B8]">
                  <span>{pkg.availableSlots} of {pkg.totalSlots} slots available</span>
                  <span>{pkg.exclusivity}</span>
                </div>
                <ul className="space-y-1 text-xs text-[#0F172A] dark:text-[#E2E8F0]">
                  {pkg.benefits.map((b, i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className="text-[#0D9488]">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                <div className="text-[11px] text-[#475569] dark:text-[#94A3B8] space-y-1 pt-2 border-t glass-divider">
                  <p><strong className="text-[#0F172A] dark:text-[#F1F5F9]">Logo Placement:</strong> {pkg.logoPlacement}</p>
                  <p><strong className="text-[#0F172A] dark:text-[#F1F5F9]">Promotions:</strong> {pkg.promotionalOps}</p>
                  <p><strong className="text-[#0F172A] dark:text-[#F1F5F9]">Privileges:</strong> {pkg.eventPrivileges}</p>
                </div>
                <div className="mt-auto pt-3 flex items-center justify-between gap-2">
                  <Button
                    variant={isSelected ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => toggleCompare(pkg.id)}
                  >
                    {isSelected ? 'Selected' : 'Compare'}
                  </Button>
                  <Button
                    size="sm"
                    disabled={pkg.availableSlots === 0}
                    onClick={() =>
                      onStartProposal({
                        hackathonId: pkg.hackathons[0]?.id,
                        packageId: pkg.id,
                        amountInr: pkg.priceInr,
                        title: `${pkg.name} — ${pkg.hackathons[0]?.title || pkg.organizationName}`,
                      })
                    }
                  >
                    {pkg.availableSlots === 0 ? 'Sold Out' : 'Apply'}
                  </Button>
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      <Modal open={showCompare} onClose={() => setShowCompare(false)} title="Package Comparison" maxWidth="max-w-4xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b glass-divider text-[#475569] dark:text-[#94A3B8]">
                <th className="py-2 pr-4 font-medium">Attribute</th>
                {compared.map((c) => (
                  <th key={c.id} className="py-2 px-3 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    {c.name}
                    <div className="text-[10px] font-normal text-[#64748B]">{c.organizationName}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#475569] dark:text-[#94A3B8]">Price (INR)</td>
                {compared.map((c) => <td key={c.id} className="py-2.5 px-3 font-mono font-semibold">{formatINR(c.priceInr)}</td>)}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#475569] dark:text-[#94A3B8]">Open Slots</td>
                {compared.map((c) => <td key={c.id} className="py-2.5 px-3">{c.availableSlots} / {c.totalSlots}</td>)}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#475569] dark:text-[#94A3B8]">Branding</td>
                {compared.map((c) => <td key={c.id} className="py-2.5 px-3">{c.brandingVisibility}</td>)}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#475569] dark:text-[#94A3B8]">Logo Placement</td>
                {compared.map((c) => <td key={c.id} className="py-2.5 px-3">{c.logoPlacement}</td>)}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#475569] dark:text-[#94A3B8]">Promotions</td>
                {compared.map((c) => <td key={c.id} className="py-2.5 px-3">{c.promotionalOps}</td>)}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#475569] dark:text-[#94A3B8]">Exclusivity</td>
                {compared.map((c) => <td key={c.id} className="py-2.5 px-3">{c.exclusivity}</td>)}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-[#475569] dark:text-[#94A3B8]">Privileges</td>
                {compared.map((c) => <td key={c.id} className="py-2.5 px-3">{c.eventPrivileges}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}
