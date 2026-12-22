import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, EmptyState, Input, MetaLine, Modal, Select, SkeletonRows, StatusText, Surface, Textarea } from '../ui';
import { safeExternalHref } from './sponsorTypes';

interface BrandData {
  brandProfile: {
    name: string;
    logoUrl: string;
    description: string;
    brandGuidelines: string;
    website: string;
    socialLinks: Record<string, string | undefined>;
    brandColors: string[];
    contactName: string;
    contactEmail: string;
  };
  assets: Array<{
    id: string;
    organizationId: string;
    organizationName: string;
    hackathonId: string;
    hackathonTitle: string;
    title: string;
    assetType: string;
    urlOrRef: string;
    formatNote: string;
    targetPlacement: string;
    publishedPlacement?: string;
    status: string;
    reviewNote?: string;
    reviewedBy?: string;
    version: number;
    uploadedBy: string;
    updatedAt: string;
    history: Array<{ id: string; actor: string; action: string; note: string; createdAt: string }>;
  }>;
}

export function SponsorBrandPage() {
  const { notify } = useToast();
  const [data, setData] = useState<BrandData | null>(null);
  const [hackathons, setHackathons] = useState<Array<{ id: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [openAdd, setOpenAdd] = useState(false);
  const [resubmitAsset, setResubmitAsset] = useState<BrandData['assets'][0] | null>(null);
  const [resubmitUrl, setResubmitUrl] = useState('');
  const [resubmitNote, setResubmitNote] = useState('');
  const [form, setForm] = useState({
    hackathonId: '',
    title: '',
    assetType: 'banner',
    urlOrRef: '',
    formatNote: '',
    targetPlacement: '',
    submitNow: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, pRes] = await Promise.all([
        apiRequest<BrandData>('/sponsor/brand'),
        apiRequest<{ partnerships: Array<{ hackathonId: string | null; hackathonTitle: string }> }>('/sponsor/partnerships').catch(() => ({ partnerships: [] })),
      ]);
      setData(bRes);
      const uniqueHks = Array.from(
        new Map(
          (pRes.partnerships || [])
            .filter((p) => Boolean(p.hackathonId))
            .map((p) => [p.hackathonId!, { id: p.hackathonId!, title: p.hackathonTitle }])
        ).values()
      );
      setHackathons(uniqueHks);
      setForm((prev) => ({ ...prev, hackathonId: prev.hackathonId || uniqueHks[0]?.id || 'hk_horizon_ai' }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitAsset = async (submitNow: boolean) => {
    try {
      await apiRequest('/sponsor/brand/assets', {
        method: 'POST',
        body: JSON.stringify({ ...form, submitNow }),
      });
      notify(submitNow ? 'Asset submitted' : 'Draft saved', 'Your brand material is now tracked for approval.', 'success');
      setOpenAdd(false);
      setForm({ ...form, title: '', urlOrRef: '', formatNote: '', targetPlacement: '' });
      await load();
    } catch (err) {
      notify('Upload failed', err instanceof Error ? err.message : 'Check URL and fields.', 'error');
    }
  };

  const handleResubmit = async () => {
    if (!resubmitAsset) return;
    try {
      await apiRequest(`/sponsor/brand/assets/${resubmitAsset.id}/resubmit`, {
        method: 'POST',
        body: JSON.stringify({ urlOrRef: resubmitUrl, note: resubmitNote }),
      });
      notify('Asset resubmitted', 'Updated version submitted for organization review.', 'success');
      setResubmitAsset(null);
      setResubmitUrl('');
      setResubmitNote('');
      await load();
    } catch (err) {
      notify('Resubmission failed', err instanceof Error ? err.message : 'Try again.', 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Brand & Promotions
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
            All promotional materials require authorized organization approval before publication.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpenAdd(true)}>
          <Plus className="w-3.5 h-3.5" /> Submit Asset
        </Button>
      </div>

      {/* Brand Identity Summary */}
      <Surface className="p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {data.brandProfile.name}
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
              {data.brandProfile.description}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {data.brandProfile.brandColors.map((c) => (
              <span
                key={c}
                title={c}
                className="w-6 h-6 rounded-lg border border-white/40 shadow-sm"
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div className="text-xs p-3 rounded-xl glass-subtle text-[#475569] dark:text-[#94A3B8]">
          <strong className="text-[#0F172A] dark:text-[#F1F5F9]">Brand Guidelines:</strong> {data.brandProfile.brandGuidelines || 'Not provided yet.'}
        </div>
      </Surface>

      {/* Promotional Materials & Placement Tracker */}
      {data.assets.length === 0 ? (
        <EmptyState title="No promotional assets submitted" description="Upload logos, banners, videos, or campaign documents for organization review." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.assets.map((asset) => {
            const href = safeExternalHref(asset.urlOrRef);
            return (
              <Surface key={asset.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <MetaLine items={[asset.organizationName, asset.hackathonTitle, asset.assetType.replace(/_/g, ' '), `v${asset.version}`]} />
                    <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">{asset.title}</h4>
                  </div>
                  <StatusText status={asset.status} />
                </div>
                <div className="text-xs space-y-1 text-[#475569] dark:text-[#94A3B8]">
                  <p><strong className="text-[#0F172A] dark:text-[#F1F5F9]">Expected Placement:</strong> {asset.targetPlacement}</p>
                  {asset.publishedPlacement && (
                    <p className="text-[#0D9488] dark:text-[#14B8A6]">
                      <strong>Published At:</strong> {asset.publishedPlacement}
                    </p>
                  )}
                  {asset.reviewNote && <p><strong>Reviewer Note:</strong> {asset.reviewNote}</p>}
                </div>
                <div className="pt-2 border-t glass-divider flex items-center justify-between text-xs">
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                      Open Asset <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-[#64748B] truncate max-w-[180px]">{asset.urlOrRef}</span>
                  )}
                  {asset.status !== 'published' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setResubmitAsset(asset);
                        setResubmitUrl(asset.urlOrRef);
                        setResubmitNote('');
                      }}
                    >
                      <RefreshCw className="w-3 h-3" /> Revise
                    </Button>
                  )}
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      <Modal open={openAdd} onClose={() => setOpenAdd(false)} title="Submit Brand Material" maxWidth="max-w-lg">
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Hackathon</label>
            <Select value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
              {hackathons.length === 0 && <option value="hk_horizon_ai">Horizon Applied AI Sprint</option>}
              {hackathons.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Asset Title</label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Keynote Promo Banner" />
            </div>
            <div>
              <label className="block font-medium mb-1">Asset Type</label>
              <Select value={form.assetType} onChange={(e) => setForm({ ...form, assetType: e.target.value })}>
                <option value="logo">Logo</option>
                <option value="banner">Promotional Banner</option>
                <option value="marketing_image">Marketing Image</option>
                <option value="video">Promotional Video</option>
                <option value="intro_doc">Company Intro Doc</option>
                <option value="campaign_material">Campaign Material</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Asset URL or Storage Reference</label>
            <Input value={form.urlOrRef} onChange={(e) => setForm({ ...form, urlOrRef: e.target.value })} placeholder="https://..." />
          </div>
          <div>
            <label className="block font-medium mb-1">Target Placement</label>
            <Input value={form.targetPlacement} onChange={(e) => setForm({ ...form, targetPlacement: e.target.value })} placeholder="Hackathon hero page, social post, stage LED..." />
          </div>
          <div>
            <label className="block font-medium mb-1">Format / Usage Note</label>
            <Input value={form.formatNote} onChange={(e) => setForm({ ...form, formatNote: e.target.value })} placeholder="e.g. 1920x1080 PNG, light background" />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => void submitAsset(false)}>Save Draft</Button>
            <Button size="sm" onClick={() => void submitAsset(true)}>Submit for Approval</Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(resubmitAsset)} onClose={() => setResubmitAsset(null)} title={`Revise: ${resubmitAsset?.title || ''}`} maxWidth="max-w-md">
        <div className="space-y-3 text-xs">
          <Input value={resubmitUrl} onChange={(e) => setResubmitUrl(e.target.value)} placeholder="Updated https:// or vault:// URL" />
          <Textarea value={resubmitNote} onChange={(e) => setResubmitNote(e.target.value)} placeholder="Describe changes made for reviewer..." rows={3} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setResubmitAsset(null)}>Cancel</Button>
            <Button size="sm" onClick={() => void handleResubmit()}>Resubmit for Review</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

interface DeliverableRow {
  id: string;
  organizationName: string;
  hackathonTitle: string;
  partnershipId: string;
  title: string;
  description: string;
  category: string;
  dueDate: string;
  responsibleContactName: string;
  responsibleContactEmail: string;
  status: string;
  evidence: Array<{ id: string; label: string; urlOrRef: string; uploadedBy: string; uploadedAt: string }>;
  completionDate?: string;
  sponsorConfirmationStatus: string;
  issues: Array<{ id: string; raisedBy: string; kind: string; message: string; status: string; createdAt: string }>;
  history: Array<{ id: string; actor: string; action: string; note: string; createdAt: string }>;
}

export function SponsorDeliverablesPage() {
  const { notify } = useToast();
  const [deliverables, setDeliverables] = useState<DeliverableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<DeliverableRow | null>(null);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ deliverables: DeliverableRow[] }>('/sponsor/deliverables');
      setDeliverables(res.deliverables || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (del: DeliverableRow, action: 'confirm' | 'request_correction' | 'raise_dispute') => {
    try {
      await apiRequest(`/sponsor/deliverables/${del.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, message }),
      });
      notify('Deliverable updated', `Action "${action.replace(/_/g, ' ')}" recorded in audit history.`, 'success');
      setMessage('');
      setSelected(null);
      await load();
    } catch (err) {
      notify('Action failed', err instanceof Error ? err.message : 'Check input.', 'error');
    }
  };

  if (loading) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
          Benefits & Deliverables
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
          Verify promised sponsorship benefits, review evidence, confirm delivery, or raise formal issues linked to your partnership.
        </p>
      </div>

      {deliverables.length === 0 ? (
        <EmptyState title="No deliverables tracked yet" description="Deliverables from confirmed sponsorship agreements will appear here automatically." />
      ) : (
        <div className="space-y-3">
          {deliverables.map((d) => (
            <Surface key={d.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <MetaLine items={[d.organizationName, d.hackathonTitle, d.category, `Due ${formatShortDate(d.dueDate)}`]} />
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">{d.title}</h3>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">{d.description}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <StatusText status={d.status} />
                  <p className="text-[10px] text-[#64748B]">Confirmation: {d.sponsorConfirmationStatus.replace(/_/g, ' ')}</p>
                </div>
              </div>

              {d.evidence.length > 0 && (
                <div className="flex flex-wrap gap-3 text-xs pt-2 border-t glass-divider">
                  {d.evidence.map((ev) => {
                    const href = safeExternalHref(ev.urlOrRef);
                    return href ? (
                      <a key={ev.id} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                        Evidence: {ev.label} <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span key={ev.id} className="text-[#475569]">{ev.label}</span>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs pt-1">
                <span className="text-[#64748B]">Owner contact: {d.responsibleContactName} ({d.responsibleContactEmail})</span>
                <div className="flex gap-2">
                  {d.status !== 'completed' && d.status !== 'cancelled' && (
                    <Button size="sm" onClick={() => void act(d, 'confirm')}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Delivered
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => setSelected(d)}>
                    Review / Raise Issue
                  </Button>
                </div>
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title || 'Deliverable Detail'} maxWidth="max-w-xl">
        {selected && (
          <div className="space-y-4 text-xs">
            <p className="text-[#475569] dark:text-[#94A3B8]">{selected.description}</p>
            <div className="p-3 rounded-xl glass-subtle space-y-2">
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Add confirmation note, requested correction, or formal dispute reason..."
                rows={3}
              />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void act(selected, 'confirm')}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Completed
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void act(selected, 'request_correction')}>
                  Request Correction
                </Button>
                <Button variant="danger" size="sm" onClick={() => void act(selected, 'raise_dispute')}>
                  <AlertTriangle className="w-3.5 h-3.5" /> Raise Formal Issue
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">Audit History</p>
              {selected.history.map((h) => (
                <div key={h.id} className="p-2 rounded-lg border border-[#0F172A]/8 dark:border-white/10">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-medium">{h.actor} · {h.action.replace(/_/g, ' ')}</span>
                    <span className="text-[#64748B]">{formatDateTime(h.createdAt)}</span>
                  </div>
                  <p className="text-[#475569] dark:text-[#94A3B8]">{h.note}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
