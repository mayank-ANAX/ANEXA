import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { getAuthToken } from '../../lib/api';

/** Matte enterprise surface card — explicitly zero glassmorphism. */
export function SaCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`bg-white dark:bg-[#111C30] border border-[#E5E7EB] dark:border-[#26354B] rounded-lg ${className}`}
    >
      {children}
    </div>
  );
}

export function SaPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB] dark:border-[#26354B]">
      <div>
        <h1 className="text-xl font-display font-semibold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
          {title}
        </h1>
        <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-1">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function SaMetric({
  label,
  value,
  note,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  note?: string;
  tone?: 'default' | 'teal' | 'amber' | 'coral' | 'blue';
}) {
  const toneClass =
    tone === 'teal'
      ? 'text-[#0D9488] dark:text-[#14B8A6]'
      : tone === 'amber'
      ? 'text-[#B45309] dark:text-[#F59E0B]'
      : tone === 'coral'
      ? 'text-[#DC2626] dark:text-[#F97373]'
      : tone === 'blue'
      ? 'text-[#2563EB] dark:text-[#60A5FA]'
      : 'text-[#101828] dark:text-[#F8FAFC]';

  return (
    <div className="p-4 bg-white dark:bg-[#111C30] border border-[#E5E7EB] dark:border-[#26354B] rounded-lg">
      <p className="text-xs font-medium text-[#667085] dark:text-[#94A3B8]">{label}</p>
      <p className={`text-2xl font-display font-semibold tracking-tight mt-1.5 tabular-nums ${toneClass}`}>
        {value}
      </p>
      {note && <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] mt-1 tabular-nums">{note}</p>}
    </div>
  );
}

export function SaButton({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'navy' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const variants = {
    primary: 'bg-[#3B82F6] hover:bg-[#2563EB] text-white',
    navy: 'bg-[#172554] hover:bg-[#101828] dark:bg-[#3949AB] dark:hover:bg-[#303F9F] text-white',
    secondary:
      'bg-white dark:bg-[#17243B] border border-[#D0D5DD] dark:border-[#2E3F59] text-[#101828] dark:text-[#F8FAFC] hover:bg-[#F7F8FC] dark:hover:bg-[#1E2E47]',
    ghost:
      'text-[#667085] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-[#F8FAFC] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B]',
    danger:
      'bg-[#F97373]/10 hover:bg-[#F97373]/20 border border-[#F97373]/35 text-[#DC2626] dark:text-[#F97373]',
  };
  const sizes = {
    sm: 'px-2.5 py-1.5 text-xs min-h-[30px]',
    md: 'px-3.5 py-2 text-xs min-h-[36px]',
  };
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function SaInput({
  label,
  className = '',
  id,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const inputId = id || (label ? `sa-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#344054] dark:text-[#CBD5E1]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full px-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#0B1120] border border-[#D0D5DD] dark:border-[#26354B] text-[#101828] dark:text-[#F8FAFC] placeholder:text-[#98A2B3] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/30 focus:border-[#3B82F6] ${className}`}
        {...props}
      />
    </div>
  );
}

export function SaTextarea({
  label,
  className = '',
  id,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  const inputId = id || (label ? `sa-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#344054] dark:text-[#CBD5E1]">
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        className={`w-full px-3 py-2 text-xs rounded-md bg-white dark:bg-[#0B1120] border border-[#D0D5DD] dark:border-[#26354B] text-[#101828] dark:text-[#F8FAFC] placeholder:text-[#98A2B3] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/30 focus:border-[#3B82F6] ${className}`}
        {...props}
      />
    </div>
  );
}

export function SaSelect({
  label,
  className = '',
  id,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  const selectId = id || (label ? `sa-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-[#344054] dark:text-[#CBD5E1]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#0B1120] border border-[#D0D5DD] dark:border-[#26354B] text-[#101828] dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/30 focus:border-[#3B82F6] ${className}`}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

/** Unboxed zero-pill status text for crisp enterprise scannability. */
export function SaStatus({ status }: { status: string }) {
  const n = status.toLowerCase();
  let color = 'text-[#667085] dark:text-[#94A3B8]';
  if (['verified', 'active', 'live', 'paid', 'ok', 'resolved', 'completed', 'operational', 'sent', 'success', 'clear', 'low'].includes(n)) {
    color = 'text-[#047857] dark:text-[#10B981]';
  } else if (['published', 'judging', 'scheduled', 'in_progress', 'trialing', 'processing', 'investigating', 'info', 'blue'].includes(n)) {
    color = 'text-[#2563EB] dark:text-[#60A5FA]';
  } else if (['pending', 'waiting', 'medium', 'past_due', 'open', 'draft', 'warning', 'targeted'].includes(n)) {
    color = 'text-[#B45309] dark:text-[#F59E0B]';
  } else if (['rejected', 'suspended', 'revoked', 'failed', 'high', 'urgent', 'cancelled', 'emergency', 'dismissed'].includes(n)) {
    color = 'text-[#DC2626] dark:text-[#F97373]';
  }
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return <span className={`text-xs font-semibold whitespace-nowrap ${color}`}>{label}</span>;
}

export function SaTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#F0F2F8] dark:bg-[#17243B] border border-[#E5E7EB] dark:border-[#26354B] overflow-x-auto max-w-full">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`px-3 py-1.5 text-xs font-medium rounded-[5px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            value === opt.value
              ? 'bg-white dark:bg-[#111C30] text-[#101828] dark:text-[#F8FAFC] shadow-xs'
              : 'text-[#667085] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-[#F8FAFC]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function SaModal({
  open,
  onClose,
  title,
  description,
  maxWidth = 'max-w-xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/60">
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${maxWidth} max-h-[88vh] flex flex-col bg-white dark:bg-[#111C30] border border-[#E5E7EB] dark:border-[#26354B] rounded-lg shadow-xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-3.5 border-b border-[#E5E7EB] dark:border-[#26354B]">
          <div>
            <h3 className="text-sm font-display font-semibold text-[#101828] dark:text-[#F8FAFC]">{title}</h3>
            {description && <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 rounded text-[#667085] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto hs-scrollbar">{children}</div>
      </div>
    </div>
  );
}

export function SaConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  return (
    <SaModal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          {danger && <AlertTriangle className="w-4 h-4 text-[#DC2626] dark:text-[#F97373] shrink-0 mt-0.5" />}
          <p className="text-xs text-[#475569] dark:text-[#CBD5E1] leading-relaxed">{message}</p>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#26354B]">
          <SaButton variant="secondary" onClick={onClose}>
            Cancel
          </SaButton>
          <SaButton
            variant={danger ? 'danger' : 'primary'}
            onClick={async () => {
              await onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </SaButton>
        </div>
      </div>
    </SaModal>
  );
}

export function SaDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#101828]/50">
      <div className="w-full max-w-2xl bg-white dark:bg-[#111C30] border-l border-[#E5E7EB] dark:border-[#26354B] h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#26354B] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-display font-semibold text-[#101828] dark:text-[#F8FAFC] truncate">{title}</h3>
            {subtitle && <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-1.5 rounded text-[#667085] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 hs-scrollbar">{children}</div>
      </div>
    </div>
  );
}

export function SaLoading() {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-lg bg-[#E5E7EB]/60 dark:bg-[#17243B]" />
        ))}
      </div>
      <div className="h-56 rounded-lg bg-[#E5E7EB]/60 dark:bg-[#17243B]" />
    </div>
  );
}

export function SaEmpty({ title, description }: { title: string; description: string }) {
  return (
    <div className="py-10 px-6 text-center bg-white dark:bg-[#111C30] border border-dashed border-[#D0D5DD] dark:border-[#26354B] rounded-lg">
      <p className="text-sm font-medium text-[#101828] dark:text-[#F8FAFC]">{title}</p>
      <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-1">{description}</p>
    </div>
  );
}

export async function downloadAdminCsv(type: 'organizations' | 'users' | 'hackathons' | 'invoices'): Promise<void> {
  const token = getAuthToken();
  const res = await fetch(`/api/v1/superadmin/reports/export?type=${encodeURIComponent(type)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Unable to export CSV report.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `anexa-${type}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function printSectionReport(title: string, rows: [string, string | number][]): void {
  const esc = (s: string | number) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.srcdoc = `<!doctype html><html><head><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#101828}h1{font-size:20px;margin:0 0 6px}p{font-size:12px;color:#667085;margin:0 0 24px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:10px 12px;border-bottom:1px solid #E5E7EB}</style></head><body><h1>${esc(title)}</h1><p>Generated from ANEXA Super Admin (India · INR) · ${esc(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }))} IST</p><table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>${rows
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`)
    .join('')}</tbody></table></body></html>`;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 1200);
    }
  };
  document.body.appendChild(iframe);
}
