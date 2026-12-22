import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Lock, Plus, Send } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, EmptyState, Input, MetaLine, Modal, Select, SkeletonRows, StatusText, Surface, Textarea } from '../ui';
import { safeExternalHref } from './sponsorTypes';

interface MessageRow {
  id: string;
  organizationId: string;
  organizationName: string;
  hackathonTitle?: string;
  threadType: string;
  senderSide: 'sponsor' | 'organization';
  senderName: string;
  subject: string;
  content: string;
  attachments: Array<{ name: string; urlOrRef: string }>;
  createdAt: string;
}

export function SponsorCommsPage() {
  const { notify } = useToast();
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [filterType, setFilterType] = useState('');
  const [loading, setLoading] = useState(true);
  const [composeOpen, setComposeOpen] = useState(false);
  const [form, setForm] = useState({
    organizationId: 'org_horizon',
    threadType: 'partnership',
    subject: '',
    content: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ messages: MessageRow[] }>('/sponsor/comms');
      setMessages(res.messages || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    try {
      await apiRequest('/sponsor/comms', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      notify('Message sent', 'Your message has been delivered to the organization partner desk.', 'success');
      setComposeOpen(false);
      setForm({ ...form, subject: '', content: '' });
      await load();
    } catch (err) {
      notify('Send failed', err instanceof Error ? err.message : 'Check fields.', 'error');
    }
  };

  if (loading) return <SkeletonRows count={5} />;

  const visible = messages.filter((m) => !filterType || m.threadType === filterType);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Communication Center
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Direct, company-isolated threads with authorized organization representatives.
          </p>
        </div>
        <div className="flex gap-2">
          <Select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="w-44">
            <option value="">All Threads</option>
            <option value="proposal">Proposals</option>
            <option value="negotiation">Negotiations</option>
            <option value="partnership">Partnerships</option>
            <option value="brand">Brand Materials</option>
            <option value="deliverable">Deliverables</option>
            <option value="payment">Payments</option>
            <option value="event_update">Event Updates</option>
            <option value="support">Support</option>
          </Select>
          <Button size="sm" onClick={() => setComposeOpen(true)}>
            <Send className="w-3.5 h-3.5" /> New Message
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No messages in this thread" description="Start a conversation with an organization representative." />
      ) : (
        <div className="space-y-3">
          {visible.map((m) => (
            <Surface key={m.id} className="p-5 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <MetaLine items={[m.organizationName, m.hackathonTitle, m.threadType.replace(/_/g, ' '), m.senderSide]} />
                <span className="text-[11px] text-[#64748B]">{formatDateTime(m.createdAt)}</span>
              </div>
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{m.subject}</h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">{m.content}</p>
              <p className="text-[11px] text-[#64748B]">From: {m.senderName}</p>
              {m.attachments.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-2 border-t glass-divider text-xs">
                  {m.attachments.map((att, i) => {
                    const href = safeExternalHref(att.urlOrRef);
                    return href ? (
                      <a key={i} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                        {att.name} <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span key={i}>{att.name}</span>
                    );
                  })}
                </div>
              )}
            </Surface>
          ))}
        </div>
      )}

      <Modal open={composeOpen} onClose={() => setComposeOpen(false)} title="Message Organization" maxWidth="max-w-lg">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <Select value={form.organizationId} onChange={(e) => setForm({ ...form, organizationId: e.target.value })}>
              <option value="org_horizon">Horizon Institute of Technology</option>
              <option value="org_apex">Apex Systems Labs</option>
            </Select>
            <Select value={form.threadType} onChange={(e) => setForm({ ...form, threadType: e.target.value })}>
              <option value="partnership">Partnership</option>
              <option value="proposal">Proposal</option>
              <option value="negotiation">Negotiation</option>
              <option value="brand">Brand Material</option>
              <option value="deliverable">Deliverable</option>
              <option value="payment">Payment</option>
              <option value="support">Support</option>
            </Select>
          </div>
          <Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Subject" />
          <Textarea value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="Write your message..." rows={4} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setComposeOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void send()}>Send</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

interface DocRow {
  id: string;
  organizationName: string;
  hackathonTitle?: string;
  title: string;
  category: string;
  fileName: string;
  urlOrRef: string;
  version: number;
  signatureStatus: string;
  approvalStatus: string;
  expiresAt?: string;
  lockedLegalRecord: boolean;
  uploadedBy: string;
  updatedAt: string;
  versions: Array<{ version: number; fileName: string; uploadedBy: string; note: string; uploadedAt: string }>;
}

export function SponsorDocumentsPage() {
  const { notify } = useToast();
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [openUpload, setOpenUpload] = useState(false);
  const [form, setForm] = useState({
    organizationId: 'org_horizon',
    title: '',
    category: 'supporting',
    fileName: '',
    urlOrRef: '',
    note: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ documents: DocRow[] }>(`/sponsor/documents${category ? `?category=${category}` : ''}`);
      setDocs(res.documents || []);
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async () => {
    try {
      await apiRequest('/sponsor/documents', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      notify('Document added', 'Stored in your company document vault.', 'success');
      setOpenUpload(false);
      setForm({ ...form, title: '', fileName: '', urlOrRef: '', note: '' });
      await load();
    } catch (err) {
      notify('Upload failed', err instanceof Error ? err.message : 'Check fields.', 'error');
    }
  };

  if (loading) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Documents & Agreements
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Signed contracts and official financial records are locked against overwrites to preserve legal history.
          </p>
        </div>
        <div className="flex gap-2">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-44">
            <option value="">All Categories</option>
            <option value="signed_contract">Signed Contracts</option>
            <option value="agreement">Agreements</option>
            <option value="invoice">Invoices</option>
            <option value="brand_guideline">Brand Guidelines</option>
            <option value="supporting">Supporting Docs</option>
          </Select>
          <Button size="sm" onClick={() => setOpenUpload(true)}>
            <Plus className="w-3.5 h-3.5" /> Add Document
          </Button>
        </div>
      </div>

      {docs.length === 0 ? (
        <EmptyState title="No documents found" description="Upload brand guidelines or supporting documents, or review signed agreements here." />
      ) : (
        <div className="space-y-3">
          {docs.map((d) => {
            const href = safeExternalHref(d.urlOrRef);
            return (
              <Surface key={d.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <MetaLine items={[d.organizationName, d.category.replace(/_/g, ' '), `v${d.version}`, d.expiresAt ? `Expires ${formatShortDate(d.expiresAt)}` : null]} />
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1.5">
                    {d.lockedLegalRecord && <Lock className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />}
                    <span className="truncate">{d.title}</span>
                  </h3>
                  <p className="text-[11px] text-[#64748B] truncate">{d.fileName} · Signature: {d.signatureStatus.replace(/_/g, ' ')}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-xs">
                  <StatusText status={d.approvalStatus} />
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                      Open <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-[#64748B] font-mono text-[11px]">Vault Ref</span>
                  )}
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      <Modal open={openUpload} onClose={() => setOpenUpload(false)} title="Upload Document Reference" maxWidth="max-w-lg">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <Select value={form.organizationId} onChange={(e) => setForm({ ...form, organizationId: e.target.value })}>
              <option value="org_horizon">Horizon Institute of Technology</option>
              <option value="org_apex">Apex Systems Labs</option>
            </Select>
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="supporting">Supporting Document</option>
              <option value="brand_guideline">Brand Guideline</option>
              <option value="proposal">Proposal Attachment</option>
              <option value="other">Other</option>
            </Select>
          </div>
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Document Title" />
          <Input value={form.fileName} onChange={(e) => setForm({ ...form, fileName: e.target.value })} placeholder="file-name.pdf" />
          <Input value={form.urlOrRef} onChange={(e) => setForm({ ...form, urlOrRef: e.target.value })} placeholder="https:// or vault:// reference" />
          <Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Version note..." rows={2} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setOpenUpload(false)}>Cancel</Button>
            <Button size="sm" onClick={() => void upload()}>Save Document</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
