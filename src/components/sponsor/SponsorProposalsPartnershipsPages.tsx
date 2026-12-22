import React, { useCallback, useEffect, useState } from 'react';
import { History, Plus, ShieldCheck } from 'lucide-react';
import { apiRequest, formatDateTime, formatINR, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, EmptyState, Input, MetaLine, Modal, Select, SkeletonRows, StatusText, Surface, Textarea } from '../ui';
import type { ProposalDraftSeed, SponsorExploreHackathon } from './sponsorTypes';

interface ProposalRow {
  id: string;
  organizationId: string;
  organizationName: string;
  hackathonId: string;
  hackathonTitle: string;
  packageName: string;
  isCustom: boolean;
  title: string;
  proposedAmountInr: number;
  counterOfferAmountInr?: number;
  counterOfferNote?: string;
  counterOfferStatus?: string;
  objectives: string;
  requestedBenefits: string[];
  specialRequirements: string;
  preferredTerms: string;
  status: string;
  orgResponse?: string;
  nextAction?: string;
  submittedAt?: string;
  updatedAt: string;
  history: Array<{ id: string; actor: string; actorSide: string; action: string; note: string; amountInr?: number; createdAt: string }>;
}

export function SponsorProposalsPage({
  draftSeed,
  onClearSeed,
}: {
  draftSeed: ProposalDraftSeed | null;
  onClearSeed: () => void;
}) {
  const { notify } = useToast();
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [hackathons, setHackathons] = useState<SponsorExploreHackathon[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [active, setActive] = useState<ProposalRow | null>(null);
  const [responseNote, setResponseNote] = useState('');
  const [revisedAmount, setRevisedAmount] = useState('');

  const [form, setForm] = useState({
    hackathonId: '',
    packageId: '',
    isCustom: false,
    title: '',
    proposedAmountInr: '300000',
    objectives: '',
    benefitsText: '',
    specialRequirements: '',
    preferredTerms: '',
    supportingDocName: '',
    supportingDocUrl: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, hRes] = await Promise.all([
        apiRequest<{ proposals: ProposalRow[] }>('/sponsor/proposals'),
        apiRequest<{ hackathons: SponsorExploreHackathon[] }>('/sponsor/explore').catch(() => ({ hackathons: [] })),
      ]);
      setProposals(pRes.proposals || []);
      setHackathons(hRes.hackathons || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (draftSeed) {
      setForm((prev) => ({
        ...prev,
        hackathonId: draftSeed.hackathonId || hackathons[0]?.id || '',
        packageId: draftSeed.packageId || '',
        isCustom: Boolean(draftSeed.isCustom),
        proposedAmountInr: draftSeed.amountInr ? String(draftSeed.amountInr) : prev.proposedAmountInr,
        title: draftSeed.title || prev.title,
      }));
      setCreateOpen(true);
      onClearSeed();
    }
  }, [draftSeed, hackathons, onClearSeed]);

  const submitProposal = async (submitNow: boolean) => {
    try {
      await apiRequest('/sponsor/proposals', {
        method: 'POST',
        body: JSON.stringify({
          hackathonId: form.hackathonId,
          packageId: form.isCustom ? undefined : form.packageId || undefined,
          isCustom: form.isCustom,
          title: form.title,
          proposedAmountInr: Number(form.proposedAmountInr),
          objectives: form.objectives,
          requestedBenefits: form.benefitsText.split('\n').map((s) => s.trim()).filter(Boolean),
          specialRequirements: form.specialRequirements,
          preferredTerms: form.preferredTerms,
          supportingDocName: form.supportingDocName || undefined,
          supportingDocUrl: form.supportingDocUrl || undefined,
          submitNow,
        }),
      });
      notify(submitNow ? 'Proposal submitted' : 'Draft saved', 'Your sponsorship proposal has been recorded.', 'success');
      setCreateOpen(false);
      await load();
    } catch (err) {
      notify('Could not save proposal', err instanceof Error ? err.message : 'Check form inputs.', 'error');
    }
  };

  const respond = async (
    proposal: ProposalRow,
    action: 'submit' | 'withdraw' | 'accept_counteroffer' | 'decline_counteroffer' | 'revise' | 'message'
  ) => {
    try {
      const note = responseNote.trim() || `Sponsor performed ${action.replace(/_/g, ' ')}.`;
      await apiRequest(`/sponsor/proposals/${proposal.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          note,
          revisedAmountInr: action === 'revise' && Number(revisedAmount) > 0 ? Number(revisedAmount) : undefined,
        }),
      });
      notify('Negotiation updated', `Action "${action.replace(/_/g, ' ')}" recorded.`, 'success');
      setResponseNote('');
      setRevisedAmount('');
      setActive(null);
      await load();
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Try again.', 'error');
    }
  };

  const selectedHk = hackathons.find((h) => h.id === form.hackathonId);

  if (loading) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">My Proposals</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
            Manage applications, counteroffers, and negotiations. Final approvals are performed solely by the Organization Owner.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="w-3.5 h-3.5" /> Create Proposal
        </Button>
      </div>

      {proposals.length === 0 ? (
        <EmptyState title="No proposals yet" description="Explore open hackathons or submit a custom sponsorship request to start collaborating." />
      ) : (
        <div className="space-y-3">
          {proposals.map((p) => (
            <Surface key={p.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <MetaLine items={[p.organizationName, p.hackathonTitle, p.packageName, p.isCustom ? 'Custom Terms' : 'Official Tier']} />
                  <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{p.title}</h3>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <StatusText status={p.status} />
                  <p className="text-sm font-mono font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    {formatINR(p.proposedAmountInr)}
                  </p>
                </div>
              </div>

              {p.counterOfferAmountInr !== undefined && p.counterOfferStatus === 'pending' && (
                <div className="p-3 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/8 text-xs space-y-1">
                  <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Pending Organization Counteroffer: <span className="font-mono">{formatINR(p.counterOfferAmountInr)}</span>
                  </p>
                  <p className="text-[#475569] dark:text-[#94A3B8]">{p.counterOfferNote}</p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t glass-divider text-xs">
                <MetaLine
                  items={[
                    p.submittedAt ? `Submitted ${formatShortDate(p.submittedAt)}` : 'Draft',
                    `Updated ${formatShortDate(p.updatedAt)}`,
                    p.nextAction || p.orgResponse || '',
                  ]}
                />
                <Button variant="secondary" size="sm" onClick={() => { setActive(p); setRevisedAmount(String(p.proposedAmountInr)); }}>
                  <History className="w-3.5 h-3.5" /> Open Workspace
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      )}

      {/* Create Proposal Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Sponsorship Proposal" maxWidth="max-w-2xl">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Hackathon</label>
              <Select
                value={form.hackathonId}
                onChange={(e) => setForm({ ...form, hackathonId: e.target.value, packageId: '' })}
              >
                <option value="">Select hackathon...</option>
                {hackathons.map((h) => (
                  <option key={h.id} value={h.id}>{h.title} ({h.organizationName})</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block font-medium mb-1">Package Type</label>
              <Select
                value={form.isCustom ? 'custom' : form.packageId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'custom') {
                    setForm({ ...form, isCustom: true, packageId: '' });
                  } else {
                    const pkg = selectedHk?.packages.find((x) => x.id === val);
                    setForm({
                      ...form,
                      isCustom: false,
                      packageId: val,
                      proposedAmountInr: pkg ? String(pkg.priceInr) : form.proposedAmountInr,
                    });
                  }
                }}
              >
                <option value="custom">Custom Sponsorship Package</option>
                {selectedHk?.packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>{pkg.name} ({formatINR(pkg.priceInr)})</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Proposal Title</label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Cloud Track Co-Sponsor Proposal" />
            </div>
            <div>
              <label className="block font-medium mb-1">Proposed Amount (INR)</label>
              <Input type="number" value={form.proposedAmountInr} onChange={(e) => setForm({ ...form, proposedAmountInr: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Sponsorship Objectives</label>
            <Textarea value={form.objectives} onChange={(e) => setForm({ ...form, objectives: e.target.value })} placeholder="Describe your business goals, target audience, and activation plan..." rows={3} />
          </div>
          <div>
            <label className="block font-medium mb-1">Requested Benefits (one per line)</label>
            <Textarea value={form.benefitsText} onChange={(e) => setForm({ ...form, benefitsText: e.target.value })} placeholder="Logo on event site&#10;Workshop slot&#10;Recruitment booth" rows={3} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Special Requirements</label>
              <Input value={form.specialRequirements} onChange={(e) => setForm({ ...form, specialRequirements: e.target.value })} placeholder="Optional booth/keynote timing" />
            </div>
            <div>
              <label className="block font-medium mb-1">Preferred Terms</label>
              <Input value={form.preferredTerms} onChange={(e) => setForm({ ...form, preferredTerms: e.target.value })} placeholder="e.g. Net 15 or 50/50 split" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input value={form.supportingDocName} onChange={(e) => setForm({ ...form, supportingDocName: e.target.value })} placeholder="Supporting doc label (optional)" />
            <Input value={form.supportingDocUrl} onChange={(e) => setForm({ ...form, supportingDocUrl: e.target.value })} placeholder="https://... supporting doc link" />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => void submitProposal(false)}>Save Draft</Button>
            <Button size="sm" onClick={() => void submitProposal(true)}>Submit Proposal</Button>
          </div>
        </div>
      </Modal>

      {/* Proposal Negotiation Detail Modal */}
      <Modal open={Boolean(active)} onClose={() => setActive(null)} title={active?.title || 'Proposal Workspace'} maxWidth="max-w-2xl">
        {active && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <MetaLine items={[active.organizationName, active.hackathonTitle, active.packageName]} />
              <StatusText status={active.status} />
            </div>
            <div className="p-3 rounded-xl glass-subtle space-y-1.5">
              <p><strong>Proposed Amount:</strong> <span className="font-mono">{formatINR(active.proposedAmountInr)}</span></p>
              <p><strong>Objectives:</strong> {active.objectives}</p>
              {active.preferredTerms && <p><strong>Preferred Terms:</strong> {active.preferredTerms}</p>}
              {active.orgResponse && <p><strong>Organization Response:</strong> {active.orgResponse}</p>}
            </div>

            {!['approved', 'rejected', 'withdrawn'].includes(active.status) && (
              <div className="p-3 rounded-xl glass-subtle space-y-3">
                <Textarea
                  value={responseNote}
                  onChange={(e) => setResponseNote(e.target.value)}
                  placeholder="Write a negotiation message, revision rationale, or counteroffer response..."
                  rows={2}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="number"
                    value={revisedAmount}
                    onChange={(e) => setRevisedAmount(e.target.value)}
                    placeholder="Revised INR"
                    className="w-36"
                  />
                  {active.counterOfferAmountInr !== undefined && active.counterOfferStatus === 'pending' && (
                    <>
                      <Button size="sm" onClick={() => void respond(active, 'accept_counteroffer')}>
                        Accept {formatINR(active.counterOfferAmountInr)}
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => void respond(active, 'decline_counteroffer')}>
                        Decline Counteroffer
                      </Button>
                    </>
                  )}
                  {active.status === 'draft' && (
                    <Button size="sm" onClick={() => void respond(active, 'submit')}>Submit Draft</Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => void respond(active, 'revise')}>Revise Amount</Button>
                  <Button variant="secondary" size="sm" onClick={() => void respond(active, 'message')}>Send Message</Button>
                  <Button variant="danger" size="sm" onClick={() => void respond(active, 'withdraw')}>Withdraw</Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Negotiation & Audit History</p>
              <div className="space-y-2 max-h-56 overflow-y-auto hs-scrollbar">
                {active.history.map((h) => (
                  <div key={h.id} className="p-2.5 rounded-xl border border-[#0F172A]/8 dark:border-white/10">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                        {h.actor} ({h.actorSide}) · {h.action.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[#64748B]">{formatDateTime(h.createdAt)}</span>
                    </div>
                    <p className="text-[#475569] dark:text-[#94A3B8] mt-0.5">{h.note}</p>
                    {h.amountInr !== undefined && <p className="text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA]">{formatINR(h.amountInr)}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

interface PartnershipRow {
  id: string;
  organizationId: string;
  organizationName: string;
  hackathonId: string | null;
  hackathonTitle: string;
  hackathonStatus: string;
  hackathonMode: string;
  packageName: string;
  approvedAmountInr: number | null;
  status: string;
  agreementStatus: string;
  agreementSignedAt: string | null;
  startDate: string;
  endDate: string | null;
  assignedOrgContactName: string;
  assignedOrgContactEmail: string;
  agreedBenefits: string[];
  deliverableStats: { total: number; completed: number; pending: number };
  paymentStats: { totalInvoicedInr: number; totalPaidInr: number; outstandingInr: number } | null;
  history: Array<{ id: string; actor: string; note: string; createdAt: string }>;
}

export function SponsorPartnershipsPage() {
  const [partnerships, setPartnerships] = useState<PartnershipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [orgFilter, setOrgFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (orgFilter) params.set('organizationId', orgFilter);
    if (statusFilter) params.set('status', statusFilter);
    apiRequest<{ partnerships: PartnershipRow[] }>(`/sponsor/partnerships?${params.toString()}`)
      .then((res) => setPartnerships(res.partnerships || []))
      .finally(() => setLoading(false));
  }, [orgFilter, statusFilter]);

  if (loading) return <SkeletonRows count={4} />;

  const orgs = Array.from(new Map(partnerships.map((p) => [p.organizationId, p.organizationName])).entries());

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            My Partnerships
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Multi-organization and multi-event sponsorship workspaces. Each partnership retains isolated agreements, deliverables, and payments.
          </p>
        </div>
        <div className="flex gap-2">
          <Select value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)} className="w-44">
            <option value="">All Organizations</option>
            {orgs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36">
            <option value="">All Statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="negotiating">Negotiating</option>
            <option value="pending_approval">Pending Approval</option>
          </Select>
        </div>
      </div>

      {partnerships.length === 0 ? (
        <EmptyState title="No partnerships found" description="Approved proposals with signed agreements will activate isolated partnership workspaces here." />
      ) : (
        <div className="space-y-4">
          {partnerships.map((p) => (
            <Surface key={p.id} className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <MetaLine items={[p.organizationName, p.packageName, `Agreement: ${p.agreementStatus}`]} />
                  <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                    {p.hackathonTitle}
                  </h3>
                  <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] mt-0.5">
                    Contact: {p.assignedOrgContactName} ({p.assignedOrgContactEmail})
                  </p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <StatusText status={p.status} />
                  {p.approvedAmountInr !== null && (
                    <p className="text-sm font-mono font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                      {formatINR(p.approvedAmountInr)}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl glass-subtle">
                  <p className="text-[10px] uppercase text-[#64748B]">Term</p>
                  <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                    {formatShortDate(p.startDate)} – {p.endDate ? formatShortDate(p.endDate) : 'Ongoing'}
                  </p>
                </div>
                <div className="p-3 rounded-xl glass-subtle">
                  <p className="text-[10px] uppercase text-[#64748B]">Deliverables</p>
                  <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                    {p.deliverableStats.completed} / {p.deliverableStats.total} completed
                  </p>
                </div>
                <div className="p-3 rounded-xl glass-subtle">
                  <p className="text-[10px] uppercase text-[#64748B]">Payment Status</p>
                  <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">
                    {p.paymentStats
                      ? `${formatINR(p.paymentStats.totalPaidInr)} paid · ${formatINR(p.paymentStats.outstandingInr)} due`
                      : 'Restricted (Finance role)'}
                  </p>
                </div>
              </div>

              <div className="text-xs">
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-1">Agreed Benefits</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#475569] dark:text-[#94A3B8]">
                  {p.agreedBenefits.map((b, i) => <span key={i}>• {b}</span>)}
                </div>
              </div>
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}
