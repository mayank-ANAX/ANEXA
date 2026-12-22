import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatINR, formatShortDate, roleLabel } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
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
import { OwnerConfirmModal } from './OrgOwnerCorePages';
import type { OwnerConfirmState } from './orgOwnerTypes';

// ---------------------------------------------------------------------------
// 13. COMMUNICATION CENTER
// ---------------------------------------------------------------------------
interface CommsData {
  announcements: {
    id: string;
    title: string;
    body: string;
    audience: string;
    channel: string;
    status: 'sent' | 'scheduled' | 'draft';
    scheduledFor?: string;
    sentAt?: string;
    recipientCount: number;
    createdBy: string;
    createdAt: string;
  }[];
  hackathons: { id: string; title: string }[];
  emailConfigured: boolean;
}

export function OwnerCommsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<CommsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [form, setForm] = useState({
    title: '',
    body: '',
    audience: 'all_org',
    hackathonId: '',
    channel: 'in_app',
    mode: 'send_now',
    scheduledFor: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<CommsData>('/owner/communications');
      setData(res);
    } catch (err) {
      notify('Could not load communications', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    setSending(true);
    try {
      await apiRequest('/owner/communications', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          body: form.body,
          audience: form.audience,
          hackathonId: form.audience === 'hackathon' ? form.hackathonId || undefined : undefined,
          channel: form.channel,
          mode: form.mode,
          scheduledFor: form.mode === 'schedule' ? form.scheduledFor || undefined : undefined,
        }),
      });
      notify(
        form.mode === 'send_now' ? 'Announcement sent' : 'Announcement saved',
        'In-app notifications updated for targeted members.',
        'success'
      );
      setForm({ title: '', body: '', audience: 'all_org', hackathonId: '', channel: 'in_app', mode: 'send_now', scheduledFor: '' });
      await load();
    } catch (err) {
      notify('Could not send announcement', (err as Error).message, 'error');
    } finally {
      setSending(false);
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Communication Center
        </h1>
        <MetaLine
          items={[
            `${data.announcements.length} messages`,
            data.emailConfigured ? 'SMTP email configured' : 'In-app delivery active (SMTP not configured)',
          ]}
        />
      </div>

      <Surface className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Compose Announcement</h2>
        <div className="grid md:grid-cols-2 gap-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Grand Finale venue briefing (IST)" />
          <Select label="Audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
            <option value="all_org">Entire Organization</option>
            <option value="staff_admins">Staff &amp; Admins</option>
            <option value="organizers">Event Organizers</option>
            <option value="participants">Participants &amp; Team Leaders</option>
            <option value="hackathon">Specific Hackathon Participants</option>
          </Select>
        </div>
        {form.audience === 'hackathon' && (
          <Select label="Target Hackathon" value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
            <option value="">Choose hackathon...</option>
            {data.hackathons.map((h) => (
              <option key={h.id} value={h.id}>{h.title}</option>
            ))}
          </Select>
        )}
        <Textarea label="Message" rows={3} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <div className="grid sm:grid-cols-3 gap-3 items-end">
          <Select label="Delivery Mode" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
            <option value="send_now">Send Now</option>
            <option value="schedule">Schedule</option>
            <option value="draft">Save Draft</option>
          </Select>
          <Select label="Channel" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
            <option value="in_app">In-App Notification</option>
            <option value="email_note">In-App + Email Copy Note</option>
          </Select>
          {form.mode === 'schedule' ? (
            <Input label="Schedule (IST)" type="datetime-local" value={form.scheduledFor} onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })} />
          ) : (
            <div />
          )}
        </div>
        <div className="flex justify-end">
          <Button size="sm" disabled={sending || !form.title.trim() || !form.body.trim()} onClick={() => void submit()}>
            <Send className="w-3.5 h-3.5" />
            {form.mode === 'send_now' ? 'Send Announcement' : form.mode === 'schedule' ? 'Schedule' : 'Save Draft'}
          </Button>
        </div>
      </Surface>

      <Surface className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">History</h2>
        {data.announcements.length === 0 ? (
          <EmptyState title="No announcements yet" description="Broadcast important dates, room links, or policy updates." />
        ) : (
          <div className="space-y-3">
            {data.announcements.map((a) => (
              <div key={a.id} className="p-4 rounded-xl glass-subtle space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</p>
                  <StatusText status={a.status === 'sent' ? 'completed' : a.status} />
                </div>
                <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{a.body}</p>
                <MetaLine
                  items={[
                    `Audience: ${a.audience.replace(/_/g, ' ')}`,
                    `${a.recipientCount} recipient(s)`,
                    `By ${a.createdBy}`,
                    formatDateTime(a.sentAt || a.createdAt),
                  ]}
                />
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 14. DOCUMENT MANAGEMENT
// ---------------------------------------------------------------------------
interface DocsData {
  documents: {
    id: string;
    title: string;
    category: 'verification' | 'sponsorship' | 'financial' | 'hackathon' | 'policy' | 'other';
    fileName: string;
    urlOrRef: string;
    visibility: 'owner_only' | 'admins' | 'organizers' | 'public';
    sizeLabel: string;
    uploadedBy: string;
    version: number;
    updatedAt: string;
  }[];
  hackathons: { id: string; title: string }[];
}

export function OwnerDocumentsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<DocsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DocsData['documents'][0] | null>(null);
  const [confirm, setConfirm] = useState<OwnerConfirmState | null>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'policy' as DocsData['documents'][0]['category'],
    fileName: '',
    urlOrRef: '',
    visibility: 'admins' as DocsData['documents'][0]['visibility'],
    hackathonId: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DocsData>('/owner/documents');
      setData(res);
    } catch (err) {
      notify('Could not load documents', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveDoc = async () => {
    try {
      if (editing) {
        await apiRequest(`/owner/documents/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: form.title, category: form.category, visibility: form.visibility }),
        });
        notify('Document updated', 'Version incremented and permissions saved.', 'success');
      } else {
        await apiRequest('/owner/documents', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            hackathonId: form.hackathonId || undefined,
          }),
        });
        notify('Document added', `${form.title} stored in vault metadata.`, 'success');
      }
      setModalOpen(false);
      setEditing(null);
      await load();
    } catch (err) {
      notify('Could not save document', (err as Error).message, 'error');
    }
  };

  const deleteDoc = async (id: string) => {
    try {
      await apiRequest(`/owner/documents/${id}`, { method: 'DELETE' });
      notify('Document removed', 'Removed from organization vault.', 'info');
      await load();
    } catch (err) {
      notify('Delete failed', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  const filtered = data.documents.filter((d) => {
    if (catFilter !== 'all' && d.category !== catFilter) return false;
    if (search && !`${d.title} ${d.fileName}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Document Management
          </h1>
          <MetaLine items={[`${data.documents.length} vault records`, 'Role-based visibility controls']} />
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setForm({ title: '', category: 'policy', fileName: '', urlOrRef: '', visibility: 'admins', hackathonId: '' });
            setModalOpen(true);
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          Add Document
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or file name..." className="min-w-[240px]" />
        <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="min-w-[180px]">
          <option value="all">All Categories</option>
          <option value="verification">Verification</option>
          <option value="sponsorship">Sponsorship</option>
          <option value="financial">Financial</option>
          <option value="hackathon">Hackathon</option>
          <option value="policy">Policy</option>
          <option value="other">Other</option>
        </Select>
      </div>

      <Surface className="p-5 overflow-x-auto">
        {filtered.length === 0 ? (
          <EmptyState title="No matching documents" description="Add MoUs, GST certificates, verification docs, or policies." />
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Document</th>
                <th className="py-2 px-3 font-medium">Category</th>
                <th className="py-2 px-3 font-medium">Visibility</th>
                <th className="py-2 px-3 font-medium">Version</th>
                <th className="py-2 px-3 font-medium">Updated</th>
                <th className="py-2 pl-3 font-medium text-right">Actions</th>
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
                        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{d.fileName} · {d.urlOrRef}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 capitalize text-[#475569] dark:text-[#CBD5E1]">{d.category}</td>
                  <td className="py-3 px-3"><StatusText status={d.visibility === 'owner_only' ? 'pending' : 'verified'} /></td>
                  <td className="py-3 px-3 tabular-nums text-[#475569] dark:text-[#CBD5E1]">v{d.version}</td>
                  <td className="py-3 px-3 text-[#64748B] dark:text-[#94A3B8]">{formatShortDate(d.updatedAt)}</td>
                  <td className="py-3 pl-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditing(d);
                          setForm({
                            title: d.title,
                            category: d.category,
                            fileName: d.fileName,
                            urlOrRef: d.urlOrRef,
                            visibility: d.visibility,
                            hackathonId: '',
                          });
                          setModalOpen(true);
                        }}
                      >
                        Edit Access
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() =>
                          setConfirm({
                            title: `Delete ${d.title}?`,
                            message: 'This removes the document metadata record from the vault.',
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: () => deleteDoc(d.id),
                          })
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Surface>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Update Document Access' : 'Add Document Metadata'} maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as DocsData['documents'][0]['category'] })}>
              <option value="verification">Verification</option>
              <option value="sponsorship">Sponsorship</option>
              <option value="financial">Financial</option>
              <option value="hackathon">Hackathon</option>
              <option value="policy">Policy</option>
              <option value="other">Other</option>
            </Select>
            <Select label="Visibility" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value as DocsData['documents'][0]['visibility'] })}>
              <option value="owner_only">Owner Only</option>
              <option value="admins">Admins</option>
              <option value="organizers">Organizers</option>
              <option value="public">Public</option>
            </Select>
          </div>
          {!editing && (
            <>
              <Input label="File Name" value={form.fileName} onChange={(e) => setForm({ ...form, fileName: e.target.value })} placeholder="gst-certificate-2026.pdf" />
              <Input label="Vault Path / Reference URL" value={form.urlOrRef} onChange={(e) => setForm({ ...form, urlOrRef: e.target.value })} placeholder="vault://org/compliance/..." />
              <Select label="Hackathon (optional)" value={form.hackathonId} onChange={(e) => setForm({ ...form, hackathonId: e.target.value })}>
                <option value="">Organization-wide</option>
                {data.hackathons.map((h) => (
                  <option key={h.id} value={h.id}>{h.title}</option>
                ))}
              </Select>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void saveDoc()}>{editing ? 'Save (Bump Version)' : 'Save Document'}</Button>
          </div>
        </div>
      </Modal>

      <OwnerConfirmModal state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 15. ORGANIZATION APPROVAL CENTER
// ---------------------------------------------------------------------------
interface ApprovalItem {
  id: string;
  title: string;
  category: string;
  requestedBy: string;
  requestedByRole: string;
  description: string;
  amountInr?: number;
  documentRefs: string[];
  status: 'pending' | 'approved' | 'rejected';
  decisionComment?: string;
  decidedBy?: string;
  decidedAt?: string;
  history: { id: string; actor: string; action: string; note: string; createdAt: string }[];
  createdAt: string;
}

export function OwnerApprovalsPage() {
  const { notify } = useToast();
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [submitModal, setSubmitModal] = useState(false);
  const [deciding, setDeciding] = useState<{ item: ApprovalItem; decision: 'approved' | 'rejected' } | null>(null);
  const [comment, setComment] = useState('');

  const [form, setForm] = useState({
    title: '',
    category: 'financial',
    description: '',
    amountInr: 0,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ approvals: ApprovalItem[]; isOwner: boolean }>('/owner/approvals');
      setApprovals(res.approvals);
      setIsOwner(res.isOwner);
    } catch (err) {
      notify('Could not load approvals', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitRequest = async () => {
    try {
      await apiRequest('/owner/approvals', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          category: form.category,
          description: form.description,
          amountInr: form.amountInr > 0 ? Number(form.amountInr) : undefined,
        }),
      });
      notify('Request submitted', 'Added to Organization Approval Center.', 'success');
      setSubmitModal(false);
      setForm({ title: '', category: 'financial', description: '', amountInr: 0 });
      await load();
    } catch (err) {
      notify('Could not submit request', (err as Error).message, 'error');
    }
  };

  const confirmDecision = async () => {
    if (!deciding) return;
    try {
      await apiRequest(`/owner/approvals/${deciding.item.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision: deciding.decision, comment }),
      });
      notify(`Request ${deciding.decision}`, `${deciding.item.title} updated and synced.`, 'success');
      setDeciding(null);
      setComment('');
      await load();
    } catch (err) {
      notify('Decision failed', (err as Error).message, 'error');
    }
  };

  if (loading) return <SkeletonRows count={4} />;

  const visible = approvals.filter((a) => filter === 'all' || a.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Organization Approval Center
          </h1>
          <MetaLine items={[`${approvals.filter((a) => a.status === 'pending').length} pending decisions`, 'Auto-syncs linked sponsors & expenses']} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'pending', label: `Pending (${approvals.filter((a) => a.status === 'pending').length})` },
              { value: 'all', label: `All (${approvals.length})` },
            ]}
          />
          <Button size="sm" onClick={() => setSubmitModal(true)}>
            <Plus className="w-3.5 h-3.5" />
            Submit Request
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No approvals waiting" description="Special sponsorship discounts, expense requests, and event changes will appear here." />
      ) : (
        <div className="space-y-4">
          {visible.map((a) => (
            <Surface key={a.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{a.title}</h2>
                    <StatusText status={a.status} />
                  </div>
                  <MetaLine
                    items={[
                      a.category.replace(/_/g, ' '),
                      `Requested by ${a.requestedBy} (${roleLabel(a.requestedByRole)})`,
                      a.amountInr ? formatINR(a.amountInr) : undefined,
                      formatDateTime(a.createdAt),
                    ]}
                  />
                </div>
                {isOwner && a.status === 'pending' && (
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" onClick={() => { setDeciding({ item: a, decision: 'approved' }); setComment(''); }}>
                      Approve
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => { setDeciding({ item: a, decision: 'rejected' }); setComment(''); }}>
                      Reject
                    </Button>
                  </div>
                )}
              </div>
              <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{a.description}</p>
              {a.decisionComment && (
                <p className="text-xs text-[#0D9488] dark:text-[#2DD4BF]">
                  Decision note ({a.decidedBy}): {a.decisionComment}
                </p>
              )}
              {a.history.length > 0 && (
                <div className="pt-2 border-t glass-divider space-y-1">
                  {a.history.map((h) => (
                    <p key={h.id} className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">{h.actor}</span> ({h.action}) · {h.note} · {formatDateTime(h.createdAt)}
                    </p>
                  ))}
                </div>
              )}
            </Surface>
          ))}
        </div>
      )}

      <Modal open={submitModal} onClose={() => setSubmitModal(false)} title="Submit Approval Request" maxWidth="max-w-md">
        <div className="space-y-3">
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option value="financial">Financial</option>
            <option value="sponsorship_discount">Sponsorship Discount</option>
            <option value="sponsorship_terms">Sponsorship Special Terms</option>
            <option value="permission_request">Permission Request</option>
            <option value="event_change">Event Change</option>
            <option value="partnership">Partnership</option>
            <option value="other">Other</option>
          </Select>
          <Input label="Amount (₹, optional)" type="number" min={0} value={form.amountInr} onChange={(e) => setForm({ ...form, amountInr: Number(e.target.value) })} />
          <Textarea label="Description & Justification" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" onClick={() => setSubmitModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void submitRequest()}>Submit</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deciding)}
        onClose={() => setDeciding(null)}
        title={deciding ? `${deciding.decision === 'approved' ? 'Approve' : 'Reject'} Request` : 'Decision'}
        maxWidth="max-w-md"
      >
        {deciding && (
          <div className="space-y-4">
            <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">{deciding.item.title}</p>
            <Textarea label="Decision Comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Record your rationale for the audit trail..." />
            <div className="flex justify-end gap-2 pt-2 border-t glass-divider">
              <Button variant="secondary" size="sm" onClick={() => setDeciding(null)}>Cancel</Button>
              <Button variant={deciding.decision === 'rejected' ? 'danger' : 'primary'} size="sm" onClick={() => void confirmDecision()}>
                Confirm {deciding.decision === 'approved' ? 'Approval' : 'Rejection'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 16. SUBSCRIPTION & BILLING (INR + 18% GST + RAZORPAY STATUS)
// ---------------------------------------------------------------------------
interface BillingData {
  currentPlan: {
    id: string;
    name: string;
    monthlyPriceInr: number;
    annualPriceInr: number;
    features: string[];
  } | null;
  subscription: {
    status: string;
    billingCycle: string;
    renewalDate?: string;
  } | null;
  availablePlans: {
    id: string;
    name: string;
    monthlyPriceInr: number;
    annualPriceInr: number;
    maxHackathons: number;
    maxParticipantsPerEvent: number;
    maxJudges: number;
    features: string[];
  }[];
  invoices: {
    id: string;
    invoiceNumber: string;
    planName: string;
    amountInr: number;
    gstAmountInr?: number;
    totalInr?: number;
    status: string;
    issuedAt: string;
  }[];
  usage: {
    hackathonsUsed: number;
    maxHackathons: number;
    judgesUsed: number;
    maxJudges: number;
    participantsMaxPerEvent: number;
  };
  gstRatePct: number;
  paymentProviderConfigured: boolean;
  paymentNotice: string;
}

export function OwnerBillingPage() {
  const { notify } = useToast();
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('annual');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<BillingData>('/owner/billing');
      setData(res);
    } catch (err) {
      notify('Could not load billing', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const requestChange = async (planId: string) => {
    try {
      const res = await apiRequest<{ message: string }>('/owner/billing/request-change', {
        method: 'POST',
        body: JSON.stringify({ planId, billingCycle: cycle }),
      });
      notify('Request submitted', res.message, 'success');
    } catch (err) {
      notify('Request failed', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Subscription &amp; Billing
          </h1>
          <MetaLine items={[`GST ${data.gstRatePct}% applicable`, 'INR (₹) plan configuration']} />
        </div>
        <SegmentedTabs
          value={cycle}
          onChange={setCycle}
          options={[
            { value: 'annual', label: 'Annual' },
            { value: 'monthly', label: 'Monthly' },
          ]}
        />
      </div>

      <Surface className={`p-4 text-xs ${data.paymentProviderConfigured ? 'text-[#0D9488] dark:text-[#2DD4BF]' : 'text-[#B45309] dark:text-[#FBBF24]'}`}>
        {data.paymentNotice}
      </Surface>

      <div className="grid sm:grid-cols-3 gap-4">
        <MetricBlock
          label="Current Plan"
          value={data.currentPlan?.name || 'Starter'}
          note={data.subscription?.renewalDate ? `Renews ${formatShortDate(data.subscription.renewalDate)}` : data.subscription?.status || 'active'}
        />
        <MetricBlock
          label="Hackathons Usage"
          value={`${data.usage.hackathonsUsed} / ${data.usage.maxHackathons}`}
          note="Active non-archived events"
        />
        <MetricBlock
          label="Judges Usage"
          value={`${data.usage.judgesUsed} / ${data.usage.maxJudges}`}
          note={`Max ${data.usage.participantsMaxPerEvent} participants/event`}
        />
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        {data.availablePlans.map((p) => {
          const isCurrent = p.id === data.currentPlan?.id;
          const price = cycle === 'annual' ? p.annualPriceInr : p.monthlyPriceInr;
          return (
            <Surface key={p.id} className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{p.name}</h3>
                  {isCurrent && <StatusText status="active" />}
                </div>
                <p className="text-2xl font-display font-bold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                  {formatINR(price)}
                  <span className="text-xs font-normal text-[#64748B]">/{cycle === 'annual' ? 'yr' : 'mo'} + GST</span>
                </p>
                <MetaLine items={[`${p.maxHackathons} events`, `${p.maxJudges} judges`, `${p.maxParticipantsPerEvent}/event`]} />
                <ul className="space-y-1 text-xs text-[#475569] dark:text-[#CBD5E1] pt-1">
                  {p.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488] dark:text-[#2DD4BF] mt-0.5 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button
                variant={isCurrent ? 'secondary' : 'primary'}
                size="sm"
                disabled={isCurrent}
                onClick={() => void requestChange(p.id)}
              >
                {isCurrent ? 'Current Plan' : 'Request Plan Change'}
              </Button>
            </Surface>
          );
        })}
      </div>

      <Surface className="p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">GST Invoice Ledger</h2>
        {data.invoices.length === 0 ? (
          <EmptyState title="No invoices yet" description="Issued GST invoices for your organization will appear here." />
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Invoice #</th>
                <th className="py-2 px-3 font-medium">Plan</th>
                <th className="py-2 px-3 font-medium text-right">Base (₹)</th>
                <th className="py-2 px-3 font-medium text-right">GST ({data.gstRatePct}%)</th>
                <th className="py-2 px-3 font-medium text-right">Total (₹)</th>
                <th className="py-2 px-3 font-medium">Issued</th>
                <th className="py-2 pl-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((inv) => {
                const gst = inv.gstAmountInr ?? Math.round((inv.amountInr * data.gstRatePct) / 100);
                const total = inv.totalInr ?? inv.amountInr + gst;
                return (
                  <tr key={inv.id} className="border-b glass-divider last:border-b-0">
                    <td className="py-3 pr-3 font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{inv.invoiceNumber}</td>
                    <td className="py-3 px-3 text-[#475569] dark:text-[#CBD5E1]">{inv.planName}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">{formatINR(inv.amountInr)}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#64748B] dark:text-[#94A3B8]">{formatINR(gst)}</td>
                    <td className="py-3 px-3 text-right font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">{formatINR(total)}</td>
                    <td className="py-3 px-3 text-[#64748B] dark:text-[#94A3B8]">{formatShortDate(inv.issuedAt)}</td>
                    <td className="py-3 pl-3"><StatusText status={inv.status === 'paid' ? 'completed' : inv.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Surface>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 17. ORGANIZATION SETTINGS & SECURITY
// ---------------------------------------------------------------------------
interface SettingsData {
  organization: {
    id: string;
    name: string;
    visibility: 'public' | 'unlisted' | 'private';
    publicProfileEnabled: boolean;
    settings: {
      requireOrganizerReview?: boolean;
      requireFinancialApproval?: boolean;
      notifyOnApprovals?: boolean;
      notifyOnSponsorship?: boolean;
      digestEnabled?: boolean;
      mfaRecommended?: boolean;
      allowSelfSignup?: boolean;
      dataRetentionDays?: number;
    };
  };
  sessions: { id: string; userEmail: string; role: string; device: string; status: string; lastActiveAt: string }[];
  staffAccess: { membershipId: string; name: string; email: string; role: string; customRoleName: string | null; status: string; mfaEnabled: boolean; lastLoginAt: string | null }[];
  auditLogs: { id: string; actorName: string; action: string; details: string; createdAt: string }[];
}

export function OwnerSettingsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [visibility, setVisibility] = useState<'public' | 'unlisted' | 'private'>('public');
  const [publicProfileEnabled, setPublicProfileEnabled] = useState(true);
  const [settings, setSettings] = useState<SettingsData['organization']['settings']>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SettingsData>('/owner/settings');
      setData(res);
      setVisibility(res.organization.visibility);
      setPublicProfileEnabled(res.organization.publicProfileEnabled);
      setSettings(res.organization.settings || {});
    } catch (err) {
      notify('Could not load settings', (err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      await apiRequest('/owner/settings', {
        method: 'PATCH',
        body: JSON.stringify({ visibility, publicProfileEnabled, settings }),
      });
      notify('Settings saved', 'Governance and security preferences updated.', 'success');
      await load();
    } catch (err) {
      notify('Save failed', (err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const revokeSession = async (sid: string) => {
    try {
      await apiRequest(`/owner/settings/sessions/${sid}/revoke`, { method: 'POST' });
      notify('Session revoked', 'Active access token invalidated.', 'info');
      await load();
    } catch (err) {
      notify('Could not revoke session', (err as Error).message, 'error');
    }
  };

  if (loading || !data) return <SkeletonRows count={5} />;

  const toggle = (key: keyof SettingsData['organization']['settings']) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Organization Settings &amp; Security
          </h1>
          <MetaLine items={[data.organization.name, 'Governance, sessions & immutable audit logs']} />
        </div>
        <Button size="sm" disabled={saving} onClick={() => void saveSettings()}>
          {saving ? 'Saving...' : 'Save Preferences'}
        </Button>
      </div>

      <Surface className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Visibility &amp; Governance</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label="Organization Visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)}>
            <option value="public">Public Directory</option>
            <option value="unlisted">Unlisted (Link Only)</option>
            <option value="private">Private Workspace</option>
          </Select>
          <Input
            label="Data Retention (Days)"
            type="number"
            min={30}
            max={3650}
            value={settings.dataRetentionDays ?? 365}
            onChange={(e) => setSettings((prev) => ({ ...prev, dataRetentionDays: Number(e.target.value) }))}
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-3 pt-2">
          <label className="flex items-center gap-2.5 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={publicProfileEnabled} onChange={(e) => setPublicProfileEnabled(e.target.checked)} />
            <span>Enable public organization profile</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={Boolean(settings.requireOrganizerReview)} onChange={() => toggle('requireOrganizerReview')} />
            <span>Require organizer review before publishing events</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={Boolean(settings.requireFinancialApproval)} onChange={() => toggle('requireFinancialApproval')} />
            <span>Require Owner approval for expenses</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={Boolean(settings.notifyOnApprovals)} onChange={() => toggle('notifyOnApprovals')} />
            <span>Notify Owner on new approval requests</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={Boolean(settings.notifyOnSponsorship)} onChange={() => toggle('notifyOnSponsorship')} />
            <span>Notify Owner on sponsorship updates</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[#0F172A] dark:text-[#E2E8F0] cursor-pointer">
            <input type="checkbox" checked={Boolean(settings.mfaRecommended)} onChange={() => toggle('mfaRecommended')} />
            <span>Recommend MFA for all staff accounts</span>
          </label>
        </div>
      </Surface>

      <div className="grid lg:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Active Sessions</h2>
          {data.sessions.length === 0 ? (
            <p className="text-xs text-[#64748B]">No active organization sessions logged.</p>
          ) : (
            <div className="space-y-2.5">
              {data.sessions.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 p-3 rounded-xl glass-subtle">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{s.userEmail}</p>
                    <MetaLine items={[roleLabel(s.role), s.device, formatDateTime(s.lastActiveAt)]} />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusText status={s.status === 'revoked' ? 'cancelled' : 'active'} />
                    {s.status !== 'revoked' && (
                      <Button variant="danger" size="sm" onClick={() => void revokeSession(s.id)}>
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Staff Access Overview</h2>
          <div className="space-y-2.5">
            {data.staffAccess.map((m) => (
              <div key={m.membershipId} className="flex items-center justify-between gap-3 p-3 rounded-xl glass-subtle">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{m.name}</p>
                  <MetaLine
                    items={[
                      roleLabel(m.role),
                      m.customRoleName || undefined,
                      m.mfaEnabled ? 'MFA on' : 'MFA off',
                      m.lastLoginAt ? `Last: ${formatShortDate(m.lastLoginAt)}` : 'No login yet',
                    ]}
                  />
                </div>
                <StatusText status={m.status} />
              </div>
            ))}
          </div>
        </Surface>
      </div>

      <Surface className="p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Organization Audit Logs</h2>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b glass-divider text-[#64748B] dark:text-[#94A3B8]">
              <th className="py-2 pr-3 font-medium">Actor</th>
              <th className="py-2 px-3 font-medium">Action</th>
              <th className="py-2 px-3 font-medium">Details</th>
              <th className="py-2 pl-3 font-medium text-right">Time (IST)</th>
            </tr>
          </thead>
          <tbody>
            {data.auditLogs.map((l) => (
              <tr key={l.id} className="border-b glass-divider last:border-b-0">
                <td className="py-2.5 pr-3 font-medium text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">{l.actorName}</td>
                <td className="py-2.5 px-3 text-[#2563EB] dark:text-[#93C5FD] whitespace-nowrap">{l.action}</td>
                <td className="py-2.5 px-3 text-[#475569] dark:text-[#CBD5E1]">{l.details}</td>
                <td className="py-2.5 pl-3 text-right text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </div>
  );
}
