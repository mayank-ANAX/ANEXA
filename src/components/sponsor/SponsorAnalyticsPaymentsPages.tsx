import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, Download, ShieldCheck } from 'lucide-react';
import { apiRequest, formatINR, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, EmptyState, MetaLine, MetricBlock, Modal, Select, SkeletonRows, StatusText, Surface, Textarea } from '../ui';

interface AnalyticsData {
  verifiedSummary: {
    activePartnerships: number;
    totalInvestmentInr: number | null;
    totalRegistrations: number;
    totalTeams: number;
    totalSubmissions: number;
    optInTalentProfiles: number;
    deliverablesCompleted: number;
    deliverablesTotal: number;
    publishedBrandAssets: number;
  };
  externalIntegrations: Array<{ metric: string; available: boolean; status: string; note: string }>;
  byHackathon: Array<{
    partnershipId: string;
    organizationId: string;
    organizationName: string;
    hackathonId: string;
    hackathonTitle: string;
    packageName: string;
    investmentInr: number | null;
    verifiedRegistrations: number;
    verifiedTeams: number;
    verifiedSubmissions: number;
    optInTalentCount: number;
    deliverablesCompleted: number;
    deliverablesTotal: number;
    publishedAssets: number;
  }>;
}

export function SponsorAnalyticsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<AnalyticsData>('/sponsor/analytics')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return <SkeletonRows count={5} />;

  const s = data.verifiedSummary;

  const exportCsv = () => {
    const header = ['Organization', 'Hackathon', 'Package', 'Registrations', 'Teams', 'Submissions', 'Opt-In Talent', 'Deliverables Done', 'Deliverables Total', 'Published Assets'];
    const rows = data.byHackathon.map((r) => [
      r.organizationName,
      r.hackathonTitle,
      r.packageName,
      r.verifiedRegistrations,
      r.verifiedTeams,
      r.verifiedSubmissions,
      r.optInTalentCount,
      r.deliverablesCompleted,
      r.deliverablesTotal,
      r.publishedAssets,
    ]);
    const csv = [header, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'anexa-sponsor-verified-report.csv';
    a.click();
    URL.revokeObjectURL(url);
    notify('Report exported', 'Downloaded verified sponsorship report CSV.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Performance Analytics & Sponsorship ROI
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
            Verified platform metrics only. Unavailable external reach or impression feeds are clearly marked.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={exportCsv}>
          <Download className="w-3.5 h-3.5" /> Export Verified CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricBlock label="Verified Registrations" value={s.totalRegistrations} note={`${s.totalTeams} teams`} />
        <MetricBlock label="Verified Submissions" value={s.totalSubmissions} note={`${s.optInTalentProfiles} opt-in talent`} />
        <MetricBlock label="Deliverable Completion" value={`${s.deliverablesCompleted}/${s.deliverablesTotal}`} note={`${s.publishedBrandAssets} published assets`} />
        {s.totalInvestmentInr !== null ? (
          <MetricBlock label="Confirmed Investment" value={formatINR(s.totalInvestmentInr)} note={`${s.activePartnerships} active partnerships`} />
        ) : (
          <MetricBlock label="Active Partnerships" value={s.activePartnerships} note="Financial metrics restricted" />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Verified Event Participation
          </h3>
          {data.byHackathon.length === 0 ? (
            <EmptyState title="No confirmed sponsorships yet" description="Metrics appear once a partnership is activated." />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byHackathon} margin={{ top: 8, right: 8, left: -20, bottom: 8 }}>
                  <XAxis dataKey="hackathonTitle" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: 'rgba(11,18,34,0.9)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 12, fontSize: 12, color: '#F1F5F9' }} />
                  <Bar dataKey="verifiedRegistrations" name="Registrations" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="verifiedTeams" name="Teams" fill="#14B8A6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F1F5F9] flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-[#F59E0B]" /> External Integrations Status
          </h3>
          <div className="space-y-2.5 text-xs">
            {data.externalIntegrations.map((ext) => (
              <div key={ext.metric} className="p-3 rounded-xl glass-subtle space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{ext.metric}</span>
                  <span className="text-[10px] font-medium uppercase tracking-wide text-[#F59E0B]">{ext.status}</span>
                </div>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{ext.note}</p>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}

interface PaymentsData {
  summary: {
    totalApprovedInr: number;
    totalBilledInr: number;
    totalPaidInr: number;
    totalOutstandingInr: number;
  };
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    organizationName: string;
    hackathonTitle: string;
    approvedAmountInr: number;
    gstPct: number;
    gstAmountInr: number;
    totalAmountInr: number;
    amountPaidInr: number;
    outstandingAmountInr: number;
    dueDate: string;
    status: string;
    transactionRef?: string;
    receiptNumber?: string;
    paymentMethod?: string;
    transactions: Array<{ id: string; amountInr: number; reference: string; method: string; status: string; recordedAt: string }>;
    disputes: Array<{ id: string; raisedBy: string; kind: string; message: string; status: string; createdAt: string }>;
    issuedAt: string;
  }>;
}

export function SponsorPaymentsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<PaymentsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [disputeInv, setDisputeInv] = useState<PaymentsData['invoices'][0] | null>(null);
  const [kind, setKind] = useState<'clarification' | 'correction' | 'dispute'>('clarification');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<PaymentsData>('/sponsor/payments');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitDispute = async () => {
    if (!disputeInv) return;
    try {
      await apiRequest(`/sponsor/payments/${disputeInv.id}/dispute`, {
        method: 'POST',
        body: JSON.stringify({ kind, message: msg }),
      });
      notify('Financial request sent', `Your ${kind} on ${disputeInv.invoiceNumber} has been logged.`, 'success');
      setDisputeInv(null);
      setMsg('');
      await load();
    } catch (err) {
      notify('Request failed', err instanceof Error ? err.message : 'Provide at least 6 characters.', 'error');
    }
  };

  const downloadReceipt = (inv: PaymentsData['invoices'][0]) => {
    const lines = [
      `ANEXA SPONSORSHIP INVOICE SUMMARY`,
      `Invoice: ${inv.invoiceNumber}`,
      `Organization: ${inv.organizationName}`,
      `Hackathon: ${inv.hackathonTitle}`,
      `Status: ${inv.status}`,
      `Approved Base Amount: ${formatINR(inv.approvedAmountInr)}`,
      `GST (${inv.gstPct}%): ${formatINR(inv.gstAmountInr)}`,
      `Total Billed: ${formatINR(inv.totalAmountInr)}`,
      `Paid: ${formatINR(inv.amountPaidInr)}`,
      `Outstanding: ${formatINR(inv.outstandingAmountInr)}`,
      `Due Date: ${formatShortDate(inv.dueDate)}`,
      `Receipt Ref: ${inv.receiptNumber || 'Pending'}`,
      `Transaction Ref: ${inv.transactionRef || 'Pending'}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoiceNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading || !data) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F1F5F9]">
          Payments & Invoices
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
          Official invoices and transaction confirmations are read-only. Refunds and corrections follow the organization&apos;s authorized finance workflow.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricBlock label="Total Approved" value={formatINR(data.summary.totalApprovedInr)} />
        <MetricBlock label="Total Billed (incl. GST)" value={formatINR(data.summary.totalBilledInr)} />
        <MetricBlock label="Amount Paid" value={formatINR(data.summary.totalPaidInr)} />
        <MetricBlock label="Outstanding Due" value={formatINR(data.summary.totalOutstandingInr)} />
      </div>

      {data.invoices.length === 0 ? (
        <EmptyState title="No invoices issued" description="Invoices will appear once a sponsorship agreement is finalized." />
      ) : (
        <div className="space-y-4">
          {data.invoices.map((inv) => (
            <Surface key={inv.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <MetaLine items={[inv.organizationName, inv.hackathonTitle, `Due ${formatShortDate(inv.dueDate)}`]} />
                  <h3 className="text-base font-mono font-bold text-[#0F172A] dark:text-[#F1F5F9] mt-0.5">{inv.invoiceNumber}</h3>
                </div>
                <div className="text-right space-y-1">
                  <StatusText status={inv.status} />
                  <p className="text-sm font-mono font-bold text-[#0F172A] dark:text-[#F1F5F9]">{formatINR(inv.totalAmountInr)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 rounded-xl glass-subtle">
                <div><p className="text-[10px] text-[#64748B]">Base + GST ({inv.gstPct}%)</p><p className="font-mono">{formatINR(inv.approvedAmountInr)} + {formatINR(inv.gstAmountInr)}</p></div>
                <div><p className="text-[10px] text-[#64748B]">Paid</p><p className="font-mono text-[#0D9488]">{formatINR(inv.amountPaidInr)}</p></div>
                <div><p className="text-[10px] text-[#64748B]">Outstanding</p><p className="font-mono text-[#F59E0B]">{formatINR(inv.outstandingAmountInr)}</p></div>
                <div><p className="text-[10px] text-[#64748B]">Latest Ref</p><p className="font-mono truncate">{inv.transactionRef || 'Pending'}</p></div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => downloadReceipt(inv)}>
                  <Download className="w-3.5 h-3.5" /> Download Summary
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setDisputeInv(inv)}>
                  Query / Dispute
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      )}

      <Modal open={Boolean(disputeInv)} onClose={() => setDisputeInv(null)} title={`Query: ${disputeInv?.invoiceNumber || ''}`} maxWidth="max-w-md">
        <div className="space-y-3 text-xs">
          <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="clarification">Request Clarification</option>
            <option value="correction">Request Invoice Correction</option>
            <option value="dispute">Raise Payment Dispute</option>
          </Select>
          <Textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Describe the issue or clarification needed..." rows={4} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDisputeInv(null)}>Cancel</Button>
            <Button size="sm" onClick={() => void submitDispute()}>Submit Request</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
