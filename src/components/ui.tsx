import React from 'react';
import { resolveAssetImageUrl } from '../lib/images';
import { X } from 'lucide-react';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'indigo';
  size?: 'sm' | 'md' | 'lg';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-1 focus-visible:ring-offset-transparent disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const variants = {
    primary: 'glass-btn-primary text-white',
    indigo:
      'bg-[#1E293B]/90 dark:bg-[#4F46E5]/75 hover:bg-[#0F172A] dark:hover:bg-[#4338CA]/85 border border-white/20 backdrop-blur-md text-white shadow-sm',
    secondary:
      'glass-subtle text-[#0F172A] dark:text-[#F1F5F9] hover:bg-white/75 dark:hover:bg-white/12',
    ghost:
      'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] hover:bg-white/45 dark:hover:bg-white/8',
    danger:
      'bg-[#F97373]/14 hover:bg-[#F97373]/24 text-[#DC2626] dark:text-[#FCA5A5] border border-[#F97373]/35 backdrop-blur-md',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs min-h-[32px]',
    md: 'px-4 py-2 text-sm min-h-[40px]',
    lg: 'px-5 py-2.5 text-sm min-h-[44px]',
  };
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function Input({
  label,
  error,
  hint,
  className = '',
  id,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  hint?: string;
}) {
  const inputId = id || (label ? label.toLowerCase().replace(/[^a-z0-9]+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full px-3.5 py-2 text-sm rounded-xl glass-input ${
          error ? '!border-[#F87171]' : ''
        } text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#64748B]/75 dark:placeholder:text-[#94A3B8]/60 focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35 focus:border-[#3B82F6]/70 transition-colors ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{error}</p>}
      {!error && hint && <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{hint}</p>}
    </div>
  );
}

export function Textarea({
  label,
  error,
  className = '',
  id,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  error?: string;
}) {
  const inputId = id || (label ? label.toLowerCase().replace(/[^a-z0-9]+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        className={`w-full px-3.5 py-2 text-sm rounded-xl glass-input ${
          error ? '!border-[#F87171]' : ''
        } text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#64748B]/75 dark:placeholder:text-[#94A3B8]/60 focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35 focus:border-[#3B82F6]/70 transition-colors ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{error}</p>}
    </div>
  );
}

export function Select({
  label,
  children,
  className = '',
  id,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  const selectId = id || (label ? label.toLowerCase().replace(/[^a-z0-9]+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full px-3.5 py-2 text-sm rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35 focus:border-[#3B82F6]/70 transition-colors ${className}`}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

export function Surface({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`glass-panel rounded-2xl ${className}`}>{children}</div>;
}

export function MetaLine({ items }: { items: (string | number | undefined | null)[] }) {
  const clean = items.filter((i) => i !== undefined && i !== null && String(i).trim() !== '');
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#475569] dark:text-[#94A3B8]">
      {clean.map((item, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 && <span aria-hidden="true">·</span>}
          <span className="tabular-nums">{item}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  let color = 'text-[#475569] dark:text-[#94A3B8]';
  if (
    [
      'live',
      'active',
      'approved',
      'available',
      'accepted',
      'clear',
      'evaluated',
      'completed',
      'verified',
      'finalist',
    ].includes(normalized)
  ) {
    color = 'text-[#0D9488] dark:text-[#2DD4BF]';
  } else if (
    ['published', 'qualified', 'submitted', 'under_review', 'presenting', 'in_queue', 'scheduled'].includes(
      normalized
    )
  ) {
    color = 'text-[#2563EB] dark:text-[#93C5FD]';
  } else if (['pending', 'needs_review', 'investigating', 'in_session', 'medium', 'upcoming', 'forming'].includes(normalized)) {
    color = 'text-[#B45309] dark:text-[#FBBF24]';
  } else if (['rejected', 'declined', 'cancelled', 'eliminated', 'high', 'open', 'offline'].includes(normalized)) {
    color = 'text-[#DC2626] dark:text-[#FCA5A5]';
  }
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return <span className={`text-xs font-semibold whitespace-nowrap ${color}`}>{label}</span>;
}

export function MetricBlock({
  label,
  value,
  note,
}: {
  label: string;
  value: string | number;
  note?: string;
}) {
  return (
    <div className="p-4 sm:p-5 glass-panel rounded-2xl">
      <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8]">{label}</p>
      <p className="text-2xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] mt-1.5 tabular-nums">
        {value}
      </p>
      {note && <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1">{note}</p>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const titleId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#060A14]/45 dark:bg-[#020617]/65 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col glass-panel-strong rounded-2xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b glass-divider">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              {title}
            </h3>
            {description && (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-xl text-[#475569] dark:text-[#94A3B8] hover:bg-white/50 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto hs-scrollbar">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={busy ? () => {} : onCancel} title={title} maxWidth="max-w-md">
      <div className="space-y-5">
        <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">{description}</p>
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t glass-divider">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Please wait...' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function UnsavedChangesBanner({
  dirty,
  saving = false,
  onSave,
  onDiscard,
  message = 'You have unsaved changes.',
}: {
  dirty: boolean;
  saving?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  message?: string;
}) {
  if (!dirty) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#B45309]/30 bg-[#FEF3C7]/85 dark:bg-[#78350F]/35 text-[#92400E] dark:text-[#FDE68A]"
    >
      <p className="text-xs font-medium">{message}</p>
      <div className="flex items-center gap-2 shrink-0">
        <Button variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
          Discard
        </Button>
        <Button variant="primary" size="sm" onClick={onSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center glass-panel border-dashed rounded-2xl">
      <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{title}</h4>
      <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-2.5 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-11 rounded-xl glass-subtle" />
      ))}
    </div>
  );
}

export function SegmentedTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-subtle overflow-x-auto max-w-full">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
            value === opt.value
              ? 'bg-white/85 dark:bg-white/15 text-[#0F172A] dark:text-[#F8FAFC] shadow-sm'
              : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function SafeBanner({
  src,
  alt,
  className = 'h-44 w-full',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const resolvedSrc = resolveAssetImageUrl(src);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`${className} bg-[#172554]/80 flex items-center justify-center text-white/85 text-xs font-medium px-4 text-center`}
      >
        {alt}
      </div>
    );
  }
  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
    />
  );
}
