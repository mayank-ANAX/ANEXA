import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CreditCard,
  Download,
  FileCheck2,
  Plus,
  Printer,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest, formatINR, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { SaHackathonRow } from './saTypes';
import {
  SaButton,
  SaCard,
  SaConfirmModal,
  SaEmpty,
  SaInput,
  SaLoading,
  SaMetric,
  SaModal,
  SaPageHeader,
  SaSelect,
  SaStatus,
  SaTabs,
  SaTextarea,
  downloadAdminCsv,
  printSectionReport,
} from './saUi';

// ---------------------------------------------------------------------------
// 5. SUBSCRIPTION & BILLING
// ---------------------------------------------------------------------------
interface PlanRow {
  id: string;
  name: string;
  tier: 'free' | 'pro' | 'enterprise' | 'custom';
  monthlyPriceInr: number;
  annualPriceInr: number;
  maxHackathons: number;
  maxParticipantsPerEvent: number;
  maxJudges: number;
  customBranding: boolean;
  aiFeatures: boolean;
  apiAccess: boolean;
  ssoEnabled: boolean;
  description: string;
  active: boolean;
}

interface SubRow {
  id: string;
  organizationId: string;
  organizationName: string;
  planId: string;
  planName: string;
  status: 'active' | 'trialing' | 'past_due' | 'cancelled';
  billingCycle: 'monthly' | 'annual';
  amountInr: number;
  currentPeriodEnd: string;
  trialEndsAt?: string;
  couponCode?: string;
  customLimits?: { maxHackathons?: number; maxParticipants?: number };
}

interface CouponRow {
  id: string;
  code: string;
  discountPct: number;
  durationMonths: number;
  maxRedemptions: number;
  redeemedCount: number;
  expiresAt: string;
  active: boolean;
}

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  organizationName: string;
  planName: string;
  amountInr: number;
  gstRatePct?: number;
  gstAmountInr?: number;
  status: string;
  issuedAt: string;
  dueAt: string;
}

interface BillingResponse {
  currency?: string;
  gstRatePct?: number;
  paymentProviderConfigured: boolean;
  paymentNotice: string;
  plans: PlanRow[];
  subscriptions: SubRow[];
  coupons: CouponRow[];
  invoices: InvoiceRow[];
  analytics: {
    mrrEstimateInr: number;
    arrEstimateInr: number;
    activeCount: number;
    trialCount: number;
    pastDueCount: number;
    planBreakdown: { name: string; subscribers: number }[];
  };
}

export function BillingPage({ focusId }: { focusId?: string }) {
  const { notify } = useToast();
  const [data, setData] = useState<BillingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'plans' | 'coupons' | 'invoices'>('overview');
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanRow | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    tier: 'pro' as 'free' | 'pro' | 'enterprise' | 'custom',
    monthlyPriceInr: 7999,
    annualPriceInr: 79990,
    maxHackathons: 10,
    maxParticipantsPerEvent: 500,
    maxJudges: 25,
    customBranding: true,
    aiFeatures: true,
    apiAccess: false,
    ssoEnabled: false,
    description: '',
  });
  const [editSub, setEditSub] = useState<SubRow | null>(null);
  const [subForm, setSubForm] = useState({
    planId: '',
    status: 'active',
    billingCycle: 'monthly',
    trialEndsAt: '',
    couponCode: '',
    maxHackathons: '',
    maxParticipants: '',
  });
  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [couponForm, setCouponForm] = useState({
    code: '',
    discountPct: 20,
    durationMonths: 3,
    maxRedemptions: 50,
    expiresAt: '2027-06-30',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<BillingResponse>('/superadmin/billing');
      setData(res);
      if (focusId) {
        const match = res.subscriptions.find((s) => s.id === focusId);
        if (match) openSubEditor(match);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load billing data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, focusId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openSubEditor(s: SubRow) {
    setEditSub(s);
    setSubForm({
      planId: s.planId,
      status: s.status,
      billingCycle: s.billingCycle,
      trialEndsAt: s.trialEndsAt ? s.trialEndsAt.slice(0, 10) : '',
      couponCode: s.couponCode || '',
      maxHackathons: s.customLimits?.maxHackathons ? String(s.customLimits.maxHackathons) : '',
      maxParticipants: s.customLimits?.maxParticipants ? String(s.customLimits.maxParticipants) : '',
    });
  }

  function openNewPlan() {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      tier: 'custom',
      monthlyPriceInr: 14999,
      annualPriceInr: 149990,
      maxHackathons: 25,
      maxParticipantsPerEvent: 1000,
      maxJudges: 40,
      customBranding: true,
      aiFeatures: true,
      apiAccess: true,
      ssoEnabled: false,
      description: '',
    });
    setPlanModalOpen(true);
  }

  function openEditPlan(p: PlanRow) {
    setEditingPlan(p);
    setPlanForm({
      name: p.name,
      tier: p.tier,
      monthlyPriceInr: p.monthlyPriceInr,
      annualPriceInr: p.annualPriceInr,
      maxHackathons: p.maxHackathons,
      maxParticipantsPerEvent: p.maxParticipantsPerEvent,
      maxJudges: p.maxJudges,
      customBranding: p.customBranding,
      aiFeatures: p.aiFeatures,
      apiAccess: p.apiAccess,
      ssoEnabled: p.ssoEnabled,
      description: p.description,
    });
    setPlanModalOpen(true);
  }

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingPlan) {
        const { tier: _t, ...updateBody } = planForm;
        await apiRequest(`/superadmin/billing/plans/${editingPlan.id}`, {
          method: 'PATCH',
          body: JSON.stringify(updateBody),
        });
        notify(`Updated plan "${planForm.name}".`, 'success');
      } else {
        await apiRequest('/superadmin/billing/plans', {
          method: 'POST',
          body: JSON.stringify(planForm),
        });
        notify(`Created plan "${planForm.name}".`, 'success');
      }
      setPlanModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save plan.', 'error');
    }
  }

  async function saveSubscription(e: React.FormEvent) {
    e.preventDefault();
    if (!editSub) return;
    try {
      await apiRequest(`/superadmin/billing/subscriptions/${editSub.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          planId: subForm.planId,
          status: subForm.status,
          billingCycle: subForm.billingCycle,
          trialEndsAt: subForm.trialEndsAt || undefined,
          couponCode: subForm.couponCode || undefined,
          maxHackathons: subForm.maxHackathons ? Number(subForm.maxHackathons) : undefined,
          maxParticipants: subForm.maxParticipants ? Number(subForm.maxParticipants) : undefined,
        }),
      });
      notify('Subscription updated.', 'success');
      setEditSub(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update subscription.', 'error');
    }
  }

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/superadmin/billing/coupons', {
        method: 'POST',
        body: JSON.stringify({
          ...couponForm,
          expiresAt: new Date(couponForm.expiresAt).toISOString(),
        }),
      });
      notify('Coupon created.', 'success');
      setCouponModalOpen(false);
      setCouponForm({ code: '', discountPct: 20, durationMonths: 3, maxRedemptions: 50, expiresAt: '2027-06-30' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create coupon.', 'error');
    }
  }

  async function toggleCoupon(id: string) {
    try {
      await apiRequest(`/superadmin/billing/coupons/${id}`, { method: 'PATCH' });
      notify('Coupon status toggled.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to toggle coupon.', 'error');
    }
  }

  if (loading && !data) return <SaLoading />;
  if (!data) return <SaEmpty title="Billing unavailable" description="Could not load subscription records." />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Subscription & Billing"
        description="Manage plans, organization entitlements, trials, coupons, and ledger invoices."
        actions={
          <>
            <SaButton size="sm" variant="secondary" onClick={openNewPlan}>
              <Plus className="w-3.5 h-3.5" />
              New Plan
            </SaButton>
            <SaButton size="sm" variant="primary" onClick={() => setCouponModalOpen(true)}>
              <CreditCard className="w-3.5 h-3.5" />
              New Coupon
            </SaButton>
          </>
        }
      />

      <div
        className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
          data.paymentProviderConfigured
            ? 'bg-[#10B981]/5 border-[#10B981]/30 text-[#065F46] dark:text-[#6EE7B7]'
            : 'bg-[#F59E0B]/5 border-[#F59E0B]/30 text-[#92400E] dark:text-[#FCD34D]'
        }`}
      >
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{data.paymentNotice}</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SaMetric label="Est. MRR" value={formatINR(data.analytics.mrrEstimateInr)} note="Active + trialing ledger (excl. GST)" />
        <SaMetric label="Est. ARR" value={formatINR(data.analytics.arrEstimateInr)} note="Annualized estimate (INR)" tone="blue" />
        <SaMetric label="Active Subscriptions" value={data.analytics.activeCount} note={`${data.analytics.trialCount} trialing`} tone="teal" />
        <SaMetric
          label="Past Due"
          value={data.analytics.pastDueCount}
          note={`${data.invoices.length} invoices recorded`}
          tone={data.analytics.pastDueCount > 0 ? 'coral' : 'teal'}
        />
      </div>

      <SaTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: 'Subscriptions' },
          { value: 'plans', label: `Plans (${data.plans.length})` },
          { value: 'coupons', label: `Coupons (${data.coupons.length})` },
          { value: 'invoices', label: `Invoices (${data.invoices.length})` },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid lg:grid-cols-3 gap-4">
          <SaCard className="lg:col-span-2 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
                  <th className="py-3 px-4 font-medium">Organization</th>
                  <th className="py-3 px-4 font-medium">Plan</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium">Renewal</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
                {data.subscriptions.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7F8FC] dark:hover:bg-[#17243B]/60">
                    <td className="py-3 px-4 font-medium text-[#101828] dark:text-[#F8FAFC]">{s.organizationName}</td>
                    <td className="py-3 px-4 text-[#475569] dark:text-[#CBD5E1]">{s.planName}</td>
                    <td className="py-3 px-4">
                      <SaStatus status={s.status} />
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                      {formatINR(s.amountInr)}
                      <span className="text-[#667085]">/{s.billingCycle === 'annual' ? 'yr' : 'mo'}</span>
                    </td>
                    <td className="py-3 px-4 text-[#667085] tabular-nums">{formatShortDate(s.currentPeriodEnd)}</td>
                    <td className="py-3 px-4 text-right">
                      <SaButton size="sm" variant="secondary" onClick={() => openSubEditor(s)}>
                        Manage
                      </SaButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SaCard>

          <SaCard className="p-4">
            <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] mb-1">Subscribers by Plan</h3>
            <p className="text-[11px] text-[#667085] mb-3">Excludes cancelled subscriptions</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.analytics.planBreakdown} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" strokeOpacity={0.5} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101828',
                      borderColor: '#26354B',
                      borderRadius: 6,
                      fontSize: 12,
                      color: '#F8FAFC',
                    }}
                  />
                  <Bar dataKey="subscribers" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SaCard>
        </div>
      )}

      {tab === 'plans' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.plans.map((p) => (
            <SaCard key={p.id} className="p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-display font-semibold text-[#101828] dark:text-[#F8FAFC]">{p.name}</h3>
                    <p className="text-[11px] uppercase tracking-wider text-[#667085]">{p.tier}</p>
                  </div>
                  <SaStatus status={p.active ? 'active' : 'draft'} />
                </div>
                <p className="text-2xl font-display font-semibold tabular-nums text-[#101828] dark:text-[#F8FAFC]">
                  {formatINR(p.monthlyPriceInr)}
                  <span className="text-xs font-normal text-[#667085]"> / mo ({formatINR(p.annualPriceInr)}/yr)</span>
                </p>
                <p className="text-[11px] text-[#667085]">Excl. {data.gstRatePct ?? 18}% GST</p>
                <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{p.description}</p>
                <ul className="text-xs text-[#475569] dark:text-[#CBD5E1] space-y-1 pt-2 border-t border-[#E5E7EB] dark:border-[#26354B] tabular-nums">
                  <li>Up to {p.maxHackathons} active hackathons</li>
                  <li>{p.maxParticipantsPerEvent.toLocaleString('en-IN')} participants / event</li>
                  <li>{p.maxJudges} judges per workspace</li>
                  <li>
                    Features:{' '}
                    {[
                      p.customBranding && 'Branding',
                      p.aiFeatures && 'AI',
                      p.apiAccess && 'API',
                      p.ssoEnabled && 'SSO',
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Core platform'}
                  </li>
                </ul>
              </div>
              <SaButton size="sm" variant="secondary" onClick={() => openEditPlan(p)}>
                Edit Plan & Limits
              </SaButton>
            </SaCard>
          ))}
        </div>
      )}

      {tab === 'coupons' && (
        <SaCard className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
                <th className="py-3 px-4 font-medium">Code</th>
                <th className="py-3 px-4 font-medium">Discount</th>
                <th className="py-3 px-4 font-medium">Duration</th>
                <th className="py-3 px-4 font-medium text-right">Redemptions</th>
                <th className="py-3 px-4 font-medium">Expires</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.coupons.map((c) => (
                <tr key={c.id}>
                  <td className="py-3 px-4 font-mono font-semibold text-[#101828] dark:text-[#F8FAFC]">{c.code}</td>
                  <td className="py-3 px-4 tabular-nums">{c.discountPct}% off</td>
                  <td className="py-3 px-4 tabular-nums">{c.durationMonths} mo</td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {c.redeemedCount} / {c.maxRedemptions}
                  </td>
                  <td className="py-3 px-4 tabular-nums text-[#667085]">{formatShortDate(c.expiresAt)}</td>
                  <td className="py-3 px-4">
                    <SaStatus status={c.active ? 'active' : 'cancelled'} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <SaButton size="sm" variant="ghost" onClick={() => void toggleCoupon(c.id)}>
                      {c.active ? 'Disable' : 'Activate'}
                    </SaButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SaCard>
      )}

      {tab === 'invoices' && (
        <SaCard className="overflow-x-auto">
          <div className="p-3 border-b border-[#E5E7EB] dark:border-[#26354B] flex justify-end">
            <SaButton
              size="sm"
              variant="secondary"
              onClick={() => void downloadAdminCsv('invoices').catch((e) => notify(e.message, 'error'))}
            >
              <Download className="w-3.5 h-3.5" />
              Export Invoices CSV
            </SaButton>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#26354B] text-[#667085]">
                <th className="py-3 px-4 font-medium">Invoice</th>
                <th className="py-3 px-4 font-medium">Organization</th>
                <th className="py-3 px-4 font-medium">Plan</th>
                <th className="py-3 px-4 font-medium text-right">Base (INR)</th>
                <th className="py-3 px-4 font-medium text-right">GST (18%)</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Issued</th>
                <th className="py-3 px-4 font-medium">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {data.invoices.map((i) => {
                const gstRate = i.gstRatePct ?? data.gstRatePct ?? 18;
                const gstAmt = i.gstAmountInr ?? Math.round((i.amountInr * gstRate) / 100);
                return (
                <tr key={i.id}>
                  <td className="py-3 px-4 font-mono text-[#101828] dark:text-[#F8FAFC]">{i.invoiceNumber}</td>
                  <td className="py-3 px-4">{i.organizationName}</td>
                  <td className="py-3 px-4 text-[#667085]">{i.planName}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{formatINR(i.amountInr)}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#667085]">{formatINR(gstAmt)}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium text-[#101828] dark:text-[#F8FAFC]">{formatINR(i.amountInr + gstAmt)}</td>
                  <td className="py-3 px-4">
                    <SaStatus status={i.status} />
                  </td>
                  <td className="py-3 px-4 tabular-nums text-[#667085]">{formatShortDate(i.issuedAt)}</td>
                  <td className="py-3 px-4 tabular-nums text-[#667085]">{formatShortDate(i.dueAt)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </SaCard>
      )}

      <SaModal
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Create Subscription Plan'}
      >
        <form onSubmit={savePlan} className="space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <SaInput label="Plan Name" required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
            <SaSelect
              label="Tier"
              disabled={Boolean(editingPlan)}
              value={planForm.tier}
              onChange={(e) => setPlanForm({ ...planForm, tier: e.target.value as PlanRow['tier'] })}
            >
              <option value="free">Free</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
              <option value="custom">Custom</option>
            </SaSelect>
            <SaInput
              label="Monthly Price (INR ₹)"
              type="number"
              min={0}
              value={planForm.monthlyPriceInr}
              onChange={(e) => setPlanForm({ ...planForm, monthlyPriceInr: Number(e.target.value) })}
            />
            <SaInput
              label="Annual Price (INR ₹)"
              type="number"
              min={0}
              value={planForm.annualPriceInr}
              onChange={(e) => setPlanForm({ ...planForm, annualPriceInr: Number(e.target.value) })}
            />
            <SaInput
              label="Max Hackathons"
              type="number"
              min={1}
              value={planForm.maxHackathons}
              onChange={(e) => setPlanForm({ ...planForm, maxHackathons: Number(e.target.value) })}
            />
            <SaInput
              label="Max Participants / Event"
              type="number"
              min={10}
              value={planForm.maxParticipantsPerEvent}
              onChange={(e) => setPlanForm({ ...planForm, maxParticipantsPerEvent: Number(e.target.value) })}
            />
          </div>
          <SaTextarea
            label="Description"
            rows={2}
            value={planForm.description}
            onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {(
              [
                ['customBranding', 'Custom Branding'],
                ['aiFeatures', 'AI Features'],
                ['apiAccess', 'API Access'],
                ['ssoEnabled', 'SSO'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 text-xs text-[#344054] dark:text-[#CBD5E1]">
                <input
                  type="checkbox"
                  checked={planForm[k]}
                  onChange={(e) => setPlanForm({ ...planForm, [k]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#26354B]">
            <SaButton type="button" variant="secondary" onClick={() => setPlanModalOpen(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              {editingPlan ? 'Save Plan' : 'Create Plan'}
            </SaButton>
          </div>
        </form>
      </SaModal>

      <SaModal
        open={Boolean(editSub)}
        onClose={() => setEditSub(null)}
        title={`Manage Subscription: ${editSub?.organizationName || ''}`}
      >
        <form onSubmit={saveSubscription} className="space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <SaSelect label="Plan" value={subForm.planId} onChange={(e) => setSubForm({ ...subForm, planId: e.target.value })}>
              {data.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatINR(p.monthlyPriceInr)}/mo)
                </option>
              ))}
            </SaSelect>
            <SaSelect label="Status" value={subForm.status} onChange={(e) => setSubForm({ ...subForm, status: e.target.value })}>
              <option value="active">Active</option>
              <option value="trialing">Trialing</option>
              <option value="past_due">Past Due</option>
              <option value="cancelled">Cancelled</option>
            </SaSelect>
            <SaSelect
              label="Billing Cycle"
              value={subForm.billingCycle}
              onChange={(e) => setSubForm({ ...subForm, billingCycle: e.target.value })}
            >
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
            </SaSelect>
            <SaInput
              label="Trial End Date"
              type="date"
              value={subForm.trialEndsAt}
              onChange={(e) => setSubForm({ ...subForm, trialEndsAt: e.target.value })}
            />
            <SaInput
              label="Coupon Code"
              value={subForm.couponCode}
              onChange={(e) => setSubForm({ ...subForm, couponCode: e.target.value })}
            />
            <SaInput
              label="Override Max Hackathons"
              type="number"
              min={1}
              value={subForm.maxHackathons}
              onChange={(e) => setSubForm({ ...subForm, maxHackathons: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#26354B]">
            <SaButton type="button" variant="secondary" onClick={() => setEditSub(null)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Save Changes
            </SaButton>
          </div>
        </form>
      </SaModal>

      <SaModal open={couponModalOpen} onClose={() => setCouponModalOpen(false)} title="Create Discount Coupon" maxWidth="max-w-md">
        <form onSubmit={createCoupon} className="space-y-3 text-xs">
          <SaInput label="Coupon Code" required placeholder="SPRING25" value={couponForm.code} onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <SaInput
              label="Discount (%)"
              type="number"
              min={1}
              max={100}
              value={couponForm.discountPct}
              onChange={(e) => setCouponForm({ ...couponForm, discountPct: Number(e.target.value) })}
            />
            <SaInput
              label="Duration (Months)"
              type="number"
              min={1}
              value={couponForm.durationMonths}
              onChange={(e) => setCouponForm({ ...couponForm, durationMonths: Number(e.target.value) })}
            />
            <SaInput
              label="Max Redemptions"
              type="number"
              min={1}
              value={couponForm.maxRedemptions}
              onChange={(e) => setCouponForm({ ...couponForm, maxRedemptions: Number(e.target.value) })}
            />
            <SaInput
              label="Expires At"
              type="date"
              value={couponForm.expiresAt}
              onChange={(e) => setCouponForm({ ...couponForm, expiresAt: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#26354B]">
            <SaButton type="button" variant="secondary" onClick={() => setCouponModalOpen(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Create Coupon
            </SaButton>
          </div>
        </form>
      </SaModal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. AI INTELLIGENCE CENTER
// ---------------------------------------------------------------------------
export function AIIntelligencePage() {
  const { notify } = useToast();
  const [status, setStatus] = useState<{ configured: boolean; notice: string } | null>(null);
  const [tab, setTab] = useState<'insights' | 'fraud' | 'support' | 'quality'>('insights');
  const [busy, setBusy] = useState(false);
  const [insights, setInsights] = useState<{
    executiveSummary: string;
    growthTrends: string[];
    bottlenecks: string[];
    recommendations: string[];
  } | null>(null);
  const [fraudResult, setFraudResult] = useState<{
    overview: string;
    flags: { entityType: string; entityLabel: string; severity: 'low' | 'medium' | 'high'; reason: string; recommendedAction: string }[];
  } | null>(null);
  const [tickets, setTickets] = useState<{ id: string; ticketNumber: string; subject: string }[]>([]);
  const [hackathons, setHackathons] = useState<SaHackathonRow[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [supportQuestion, setSupportQuestion] = useState('');
  const [supportResult, setSupportResult] = useState<{ summary: string; suggestedReply: string; policyReferences: string[] } | null>(null);
  const [selectedHackathonId, setSelectedHackathonId] = useState('');
  const [qualityResult, setQualityResult] = useState<{
    score: number;
    missingElements: string[];
    ruleIssues: string[];
    improvements: string[];
  } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const [st, tk, hk] = await Promise.all([
          apiRequest<{ configured: boolean; notice: string }>('/superadmin/ai/status'),
          apiRequest<{ tickets: { id: string; ticketNumber: string; subject: string }[] }>('/superadmin/support'),
          apiRequest<{ hackathons: SaHackathonRow[] }>('/superadmin/hackathons'),
        ]);
        setStatus(st);
        setTickets(tk.tickets);
        setHackathons(hk.hackathons);
        if (tk.tickets[0]) setSelectedTicketId(tk.tickets[0].id);
        if (hk.hackathons[0]) setSelectedHackathonId(hk.hackathons[0].id);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to check AI status.', 'error');
      }
    })();
  }, [notify]);

  async function runInsights() {
    setBusy(true);
    try {
      const res = await apiRequest<{ insights: NonNullable<typeof insights> }>('/superadmin/ai/insights', { method: 'POST' });
      setInsights(res.insights);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'AI Insights request failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function runFraud() {
    setBusy(true);
    try {
      const res = await apiRequest<NonNullable<typeof fraudResult>>('/superadmin/ai/fraud-scan', { method: 'POST' });
      setFraudResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Fraud scan failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function openTrustCaseFromFlag(flag: NonNullable<typeof fraudResult>['flags'][number]) {
    try {
      await apiRequest('/superadmin/trust/cases', {
        method: 'POST',
        body: JSON.stringify({
          type: 'ai_flagged',
          severity: flag.severity,
          entityType: flag.entityType,
          entityId: flag.entityLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40),
          entityLabel: flag.entityLabel,
          summary: flag.reason,
          evidence: `Recommended manual review: ${flag.recommendedAction}`,
          source: 'ai_advisory',
        }),
      });
      notify('Opened manual investigation case in Trust & Integrity Center.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to open case.', 'error');
    }
  }

  async function runSupport() {
    if (!supportQuestion.trim()) return;
    setBusy(true);
    try {
      const res = await apiRequest<NonNullable<typeof supportResult>>('/superadmin/ai/support-assist', {
        method: 'POST',
        body: JSON.stringify({ question: supportQuestion.trim(), ticketId: selectedTicketId || undefined }),
      });
      setSupportResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Support assistant failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function runQuality() {
    if (!selectedHackathonId) return;
    setBusy(true);
    try {
      const res = await apiRequest<NonNullable<typeof qualityResult>>('/superadmin/ai/event-quality', {
        method: 'POST',
        body: JSON.stringify({ hackathonId: selectedHackathonId }),
      });
      setQualityResult(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Event quality check failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="AI Intelligence Center"
        description="Advisory server-side intelligence for growth analysis, fraud signal review, support triage, and event quality auditing."
      />

      {status && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
            status.configured
              ? 'bg-[#10B981]/5 border-[#10B981]/30 text-[#065F46] dark:text-[#6EE7B7]'
              : 'bg-[#F59E0B]/5 border-[#F59E0B]/30 text-[#92400E] dark:text-[#FCD34D]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{status.notice}</span>
        </div>
      )}

      <SaTabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'insights', label: 'AI Platform Insights' },
          { value: 'fraud', label: 'AI Fraud Detection' },
          { value: 'support', label: 'AI Support Assistant' },
          { value: 'quality', label: 'AI Event Quality Checker' },
        ]}
      />

      {tab === 'insights' && (
        <SaCard className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#3B82F6]" /> Platform Growth & Operational Analysis
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Analyzes current persisted platform counts to highlight engagement trends, bottlenecks, and next actions.
              </p>
            </div>
            <SaButton variant="primary" size="sm" disabled={busy} onClick={() => void runInsights()}>
              {busy ? 'Analyzing...' : 'Run Live Analysis'}
            </SaButton>
          </div>
          {insights && (
            <div className="space-y-4 text-xs pt-2 border-t border-[#E5E7EB] dark:border-[#26354B]">
              <p className="text-[#101828] dark:text-[#F8FAFC] leading-relaxed">{insights.executiveSummary}</p>
              <div className="grid md:grid-cols-3 gap-4">
                <div>
                  <h4 className="font-semibold text-[#047857] dark:text-[#10B981] mb-1.5">Growth Trends</h4>
                  <ul className="list-disc pl-4 space-y-1 text-[#475569] dark:text-[#CBD5E1]">
                    {insights.growthTrends.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#B45309] dark:text-[#F59E0B] mb-1.5">Bottlenecks</h4>
                  <ul className="list-disc pl-4 space-y-1 text-[#475569] dark:text-[#CBD5E1]">
                    {insights.bottlenecks.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#2563EB] dark:text-[#60A5FA] mb-1.5">Recommendations</h4>
                  <ul className="list-disc pl-4 space-y-1 text-[#475569] dark:text-[#CBD5E1]">
                    {insights.recommendations.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </SaCard>
      )}

      {tab === 'fraud' && (
        <SaCard className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#F59E0B]" /> Fraud & Anomaly Review (Advisory Only)
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                No accounts or teams are ever automatically penalized. Convert any flag into a manual Trust & Integrity case.
              </p>
            </div>
            <SaButton variant="primary" size="sm" disabled={busy} onClick={() => void runFraud()}>
              {busy ? 'Scanning...' : 'Scan Signals'}
            </SaButton>
          </div>
          {fraudResult && (
            <div className="space-y-3 pt-2 border-t border-[#E5E7EB] dark:border-[#26354B] text-xs">
              <p className="text-[#475569] dark:text-[#CBD5E1]">{fraudResult.overview}</p>
              <div className="space-y-2">
                {fraudResult.flags.map((f, i) => (
                  <div key={i} className="p-3 rounded-md border border-[#E5E7EB] dark:border-[#26354B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#101828] dark:text-[#F8FAFC]">{f.entityLabel}</span>
                        <SaStatus status={f.severity} />
                      </div>
                      <p className="text-[#475569] dark:text-[#CBD5E1] mt-1">{f.reason}</p>
                      <p className="text-[11px] text-[#667085] mt-0.5">Suggested check: {f.recommendedAction}</p>
                    </div>
                    <SaButton size="sm" variant="secondary" onClick={() => void openTrustCaseFromFlag(f)}>
                      Open Manual Case
                    </SaButton>
                  </div>
                ))}
              </div>
            </div>
          )}
        </SaCard>
      )}

      {tab === 'support' && (
        <SaCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-[#14B8A6]" /> Support Ticket Triage & Policy Assistant
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <SaSelect label="Attach Ticket Context (optional)" value={selectedTicketId} onChange={(e) => setSelectedTicketId(e.target.value)}>
              <option value="">General platform query</option>
              {tickets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.ticketNumber} — {t.subject}
                </option>
              ))}
            </SaSelect>
          </div>
          <SaTextarea
            label="Question or Request"
            rows={3}
            placeholder="Summarize this ticket and draft a calm, policy-aligned response..."
            value={supportQuestion}
            onChange={(e) => setSupportQuestion(e.target.value)}
          />
          <SaButton variant="primary" size="sm" disabled={busy || !supportQuestion.trim()} onClick={() => void runSupport()}>
            {busy ? 'Drafting...' : 'Generate Advisory Response'}
          </SaButton>
          {supportResult && (
            <div className="space-y-3 pt-3 border-t border-[#E5E7EB] dark:border-[#26354B] text-xs">
              <div>
                <h4 className="font-semibold text-[#101828] dark:text-[#F8FAFC]">Ticket Summary</h4>
                <p className="text-[#475569] dark:text-[#CBD5E1] mt-1">{supportResult.summary}</p>
              </div>
              <div>
                <h4 className="font-semibold text-[#101828] dark:text-[#F8FAFC]">Suggested Reply (Review Before Sending)</h4>
                <p className="text-[#475569] dark:text-[#CBD5E1] mt-1 whitespace-pre-wrap p-3 rounded bg-[#F7F8FC] dark:bg-[#0B1120] border border-[#E5E7EB] dark:border-[#26354B]">
                  {supportResult.suggestedReply}
                </p>
              </div>
              {supportResult.policyReferences.length > 0 && (
                <p className="text-[11px] text-[#667085]">Policy references: {supportResult.policyReferences.join(' · ')}</p>
              )}
            </div>
          )}
        </SaCard>
      )}

      {tab === 'quality' && (
        <SaCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-1.5">
            <FileCheck2 className="w-4 h-4 text-[#3949AB]" /> Hackathon Event Quality Checker
          </h2>
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1 max-w-md">
              <SaSelect label="Select Hackathon" value={selectedHackathonId} onChange={(e) => setSelectedHackathonId(e.target.value)}>
                {hackathons.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title} ({h.status})
                  </option>
                ))}
              </SaSelect>
            </div>
            <SaButton variant="primary" size="sm" disabled={busy || !selectedHackathonId} onClick={() => void runQuality()}>
              {busy ? 'Auditing...' : 'Audit Event Page'}
            </SaButton>
          </div>
          {qualityResult && (
            <div className="space-y-4 pt-3 border-t border-[#E5E7EB] dark:border-[#26354B] text-xs">
              <p className="text-lg font-display font-semibold text-[#101828] dark:text-[#F8FAFC] tabular-nums">
                Readiness Score: {qualityResult.score} / 100
              </p>
              <div className="grid md:grid-cols-3 gap-4">
                <div>
                  <h4 className="font-semibold text-[#DC2626] dark:text-[#F97373] mb-1">Missing Information</h4>
                  <ul className="list-disc pl-4 space-y-1 text-[#475569] dark:text-[#CBD5E1]">
                    {qualityResult.missingElements.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#B45309] dark:text-[#F59E0B] mb-1">Rule / Eligibility Gaps</h4>
                  <ul className="list-disc pl-4 space-y-1 text-[#475569] dark:text-[#CBD5E1]">
                    {qualityResult.ruleIssues.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#047857] dark:text-[#10B981] mb-1">Suggested Improvements</h4>
                  <ul className="list-disc pl-4 space-y-1 text-[#475569] dark:text-[#CBD5E1]">
                    {qualityResult.improvements.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </SaCard>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. ANALYTICS & REPORTS
// ---------------------------------------------------------------------------
interface AnalyticsResponse {
  summary: {
    approvalRatePct: number;
    completedHackathons: number;
    activeOrgRetentionPct: number;
    avgTeamSize: number;
    totalSubmissions: number;
    totalCertificates: number;
  };
  orgActivity: { name: string; registrations: number; teams: number; submissions: number; evaluations: number }[];
  hackathonStatus: { status: string; count: number }[];
  revenueByMonth: { label: string; paid: number; open: number }[];
  scheduledReports: {
    id: string;
    name: string;
    reportType: string;
    frequency: string;
    recipients: string;
    format: string;
    active: boolean;
  }[];
}

export function AnalyticsReportsPage() {
  const { notify } = useToast();
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scheduleModal, setScheduleModal] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    reportType: 'platform_growth',
    frequency: 'weekly',
    recipients: '',
    format: 'csv',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AnalyticsResponse>('/superadmin/analytics');
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createSchedule(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/superadmin/reports/schedules', { method: 'POST', body: JSON.stringify(form) });
      notify('Scheduled report created.', 'success');
      setScheduleModal(false);
      setForm({ name: '', reportType: 'platform_growth', frequency: 'weekly', recipients: '', format: 'csv' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create schedule.', 'error');
    }
  }

  async function removeSchedule(id: string) {
    try {
      await apiRequest(`/superadmin/reports/schedules/${id}`, { method: 'DELETE' });
      notify('Schedule removed.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete schedule.', 'error');
    }
  }

  if (loading && !data) return <SaLoading />;
  if (!data) return <SaEmpty title="Analytics unavailable" description="Could not load platform analytics." />;

  return (
    <div className="space-y-5">
      <SaPageHeader
        title="Analytics & Reports"
        description="Cross-tenant engagement, retention, completion, and ledger analytics with CSV, printable PDF, and scheduled reporting."
        actions={
          <>
            <SaButton
              size="sm"
              variant="secondary"
              onClick={() =>
                printSectionReport('ANEXA Executive Platform Report', [
                  ['Registration Approval Rate', `${data.summary.approvalRatePct}%`],
                  ['Completed Hackathons', data.summary.completedHackathons],
                  ['Active Organization Retention', `${data.summary.activeOrgRetentionPct}%`],
                  ['Average Team Size', data.summary.avgTeamSize],
                  ['Total Submissions', data.summary.totalSubmissions],
                  ['Total Certificates Issued', data.summary.totalCertificates],
                ])
              }
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF Report
            </SaButton>
            <SaButton size="sm" variant="primary" onClick={() => setScheduleModal(true)}>
              <Plus className="w-3.5 h-3.5" />
              Schedule Report
            </SaButton>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <SaMetric label="Registration Approval Rate" value={`${data.summary.approvalRatePct}%`} tone="teal" />
        <SaMetric label="Organization Retention" value={`${data.summary.activeOrgRetentionPct}%`} tone="blue" />
        <SaMetric label="Completed Hackathons" value={data.summary.completedHackathons} />
        <SaMetric label="Average Team Size" value={data.summary.avgTeamSize} />
        <SaMetric label="Total Submissions" value={data.summary.totalSubmissions} />
        <SaMetric label="Issued Certificates" value={data.summary.totalCertificates} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <SaCard className="p-4">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] mb-3">Organization Activity Comparison</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.orgActivity} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" strokeOpacity={0.5} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#667085' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#101828', borderColor: '#26354B', borderRadius: 6, fontSize: 12, color: '#F8FAFC' }} />
                <Bar dataKey="registrations" name="Registrations" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="teams" name="Teams" fill="#14B8A6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="submissions" name="Submissions" fill="#3949AB" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SaCard>

        <SaCard className="p-4">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] mb-3">Hackathon Lifecycle Breakdown</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.hackathonStatus} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" strokeOpacity={0.5} />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#101828', borderColor: '#26354B', borderRadius: 6, fontSize: 12, color: '#F8FAFC' }} />
                <Bar dataKey="count" name="Events" fill="#172554" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SaCard>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <SaCard className="p-4">
          <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] mb-3">Invoice Ledger (Paid vs Open INR)</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.revenueByMonth} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" strokeOpacity={0.5} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} />
                <Tooltip
                  formatter={(value: unknown) => formatINR(Number(value))}
                  contentStyle={{ backgroundColor: '#101828', borderColor: '#26354B', borderRadius: 6, fontSize: 12, color: '#F8FAFC' }}
                />
                <Bar dataKey="paid" name="Paid (₹)" fill="#10B981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="open" name="Open (₹)" fill="#F59E0B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SaCard>

        <SaCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">CSV Data Exports</h3>
            <SaButton size="sm" variant="ghost" onClick={() => void load()}>
              <RefreshCw className="w-3.5 h-3.5" />
            </SaButton>
          </div>
          <p className="text-xs text-[#667085]">Downloads formula-injection-sanitized CSV snapshots directly from current DB state.</p>
          <div className="grid grid-cols-2 gap-2">
            {(['organizations', 'users', 'hackathons', 'invoices'] as const).map((type) => (
              <SaButton
                key={type}
                variant="secondary"
                size="sm"
                onClick={() => void downloadAdminCsv(type).catch((e) => notify(e.message, 'error'))}
              >
                <Download className="w-3.5 h-3.5" />
                Export {type.charAt(0).toUpperCase() + type.slice(1)}
              </SaButton>
            ))}
          </div>
        </SaCard>
      </div>

      <SaCard className="p-4 space-y-3">
        <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]">Scheduled Reports</h3>
        {data.scheduledReports.length === 0 ? (
          <p className="text-xs text-[#667085]">No scheduled reports configured.</p>
        ) : (
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#26354B] text-xs">
            {data.scheduledReports.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-[#101828] dark:text-[#F8FAFC]">{s.name}</p>
                  <p className="text-[11px] text-[#667085]">
                    {s.reportType.replace(/_/g, ' ')} · {s.frequency} · {s.format} · {s.recipients}
                  </p>
                </div>
                <SaButton size="sm" variant="ghost" onClick={() => setDeleteId(s.id)} aria-label="Delete schedule">
                  <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                </SaButton>
              </div>
            ))}
          </div>
        )}
      </SaCard>

      <SaModal open={scheduleModal} onClose={() => setScheduleModal(false)} title="Create Scheduled Report" maxWidth="max-w-md">
        <form onSubmit={createSchedule} className="space-y-3 text-xs">
          <SaInput label="Report Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <SaSelect label="Dataset" value={form.reportType} onChange={(e) => setForm({ ...form, reportType: e.target.value })}>
              <option value="platform_growth">Platform Growth</option>
              <option value="organizations">Organizations</option>
              <option value="hackathons">Hackathons</option>
              <option value="subscriptions">Subscriptions</option>
              <option value="security_audit">Security Audit</option>
            </SaSelect>
            <SaSelect label="Frequency" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </SaSelect>
          </div>
          <SaInput
            label="Recipients"
            required
            placeholder="ops@anexa.app"
            value={form.recipients}
            onChange={(e) => setForm({ ...form, recipients: e.target.value })}
          />
          <SaSelect label="Format" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}>
            <option value="csv">CSV</option>
            <option value="pdf_summary">PDF Summary</option>
          </SaSelect>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#26354B]">
            <SaButton type="button" variant="secondary" onClick={() => setScheduleModal(false)}>
              Cancel
            </SaButton>
            <SaButton type="submit" variant="primary">
              Save Schedule
            </SaButton>
          </div>
        </form>
      </SaModal>

      <SaConfirmModal
        open={Boolean(deleteId)}
        onClose={() => setDeleteId(null)}
        title="Delete Scheduled Report"
        message="Remove this scheduled report definition from ANEXA?"
        confirmLabel="Delete"
        onConfirm={() => (deleteId ? removeSchedule(deleteId) : Promise.resolve())}
      />
    </div>
  );
}
