import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Check, Copy, ShieldCheck, ShieldX } from 'lucide-react';
import { apiRequest, formatShortDate } from '../lib/api';
import { Button, Input, MetaLine, Surface } from './ui';

interface VerifiedCert {
  certificateCode: string;
  status?: 'verified' | 'revoked';
  certificateType?: string;
  organizationName: string;
  hackathonTitle: string;
  recipientName?: string;
  teamName?: string;
  awardTitle?: string;
  issuedAt: string;
  revokedAt?: string;
}

interface VerifyResponse {
  verified: boolean;
  revoked?: boolean;
  status?: 'verified' | 'revoked';
  message?: string;
  certificate?: VerifiedCert;
}

export function VerifyCertView({ initialCode = '' }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [result, setResult] = useState<VerifiedCert | null>(null);
  const [revokedMsg, setRevokedMsg] = useState('');
  const [qrUrl, setQrUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const verify = async (target: string) => {
    const cleaned = target.trim();
    if (!cleaned) {
      setError('Please enter a certificate ID to verify.');
      return;
    }
    setLoading(true);
    setError('');
    setRevokedMsg('');
    setResult(null);
    setQrUrl('');
    try {
      const res = await apiRequest<VerifyResponse>(
        `/public/verify/${encodeURIComponent(cleaned)}`
      );
      if (res.revoked || res.status === 'revoked') {
        setRevokedMsg(
          res.message || 'This certificate has been revoked by the issuing organization and is no longer valid.'
        );
        if (res.certificate) setResult({ ...res.certificate, status: 'revoked' });
        return;
      }
      if (!res.verified || !res.certificate) {
        setError('Certificate not found. Please check the certificate ID and try again.');
        return;
      }
      setResult({ ...res.certificate, status: 'verified' });
      const url = `${window.location.origin}/?verify=${encodeURIComponent(res.certificate.certificateCode)}`;
      const dataUrl = await QRCode.toDataURL(url, { width: 160, margin: 1 });
      setQrUrl(dataUrl);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Certificate not found. Please check the certificate ID and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode.trim()) {
      setCode(initialCode.trim());
      void verify(initialCode.trim());
    }
  }, [initialCode]);

  const copyShareUrl = async () => {
    if (!result) return;
    const shareUrl = `${window.location.origin}/?verify=${encodeURIComponent(result.certificateCode)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          Verify Your Achievement
        </h1>
        <p className="text-sm sm:text-base text-[#475569] dark:text-[#94A3B8] leading-relaxed">
          Verify the authenticity of a ANEXA certificate using its unique certificate ID.
        </p>
      </div>

      <Surface className="p-6 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify(code);
          }}
          className="flex flex-col sm:flex-row gap-3 sm:items-end"
        >
          <div className="flex-1 w-full">
            <Input
              label="Certificate ID"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g., HS-HOR-2026-8412"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? 'Verifying...' : 'Verify Certificate'}
          </Button>
        </form>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          Enter the exact certificate code shown on the credential or scan its QR code. Private participant emails and account IDs are never exposed publicly.
        </p>
      </Surface>

      {error && (
        <Surface className="p-5 flex items-start gap-3">
          <ShieldX className="w-5 h-5 text-[#DC2626] dark:text-[#FCA5A5] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#DC2626] dark:text-[#FCA5A5]">Verification Failed</p>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{error}</p>
          </div>
        </Surface>
      )}

      {revokedMsg && result && (
        <Surface className="p-6 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
            <AlertTriangle className="w-4 h-4" />
            <span>Certificate Revoked</span>
          </div>
          <p className="text-sm text-[#0F172A] dark:text-[#F8FAFC] leading-relaxed">{revokedMsg}</p>
          <div className="pt-3 border-t glass-divider space-y-1 text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
            <p>Issuing organization: {result.organizationName}</p>
            <p>Event: {result.hackathonTitle}</p>
            <p className="font-mono">
              Certificate ID: {result.certificateCode} · Issued {formatShortDate(result.issuedAt)}
              {result.revokedAt ? ` · Revoked ${formatShortDate(result.revokedAt)}` : ''}
            </p>
          </div>
        </Surface>
      )}

      {result && result.status === 'verified' && !revokedMsg && (
        <Surface className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row gap-6 items-start justify-between">
            <div className="space-y-3 min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0D9488] dark:text-[#2DD4BF]">
                <ShieldCheck className="w-4 h-4" />
                <span>Verified · Authentic ANEXA Certificate</span>
              </div>
              <h2 className="text-2xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {result.recipientName}
              </h2>
              <p className="text-sm font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                {result.awardTitle}
              </p>
              <MetaLine
                items={[
                  result.certificateType || 'Participation Certificate',
                  result.hackathonTitle,
                  result.teamName ? `Team ${result.teamName}` : undefined,
                ]}
              />
            </div>

            {qrUrl && (
              <div className="p-2.5 bg-white/95 rounded-xl border border-white/80 shadow-sm shrink-0">
                <img
                  src={qrUrl}
                  alt={`Verification QR code for ${result.certificateCode}`}
                  className="w-28 h-28 rounded-lg"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t glass-divider text-xs">
            <div className="space-y-1">
              <p className="text-[#64748B] dark:text-[#94A3B8]">Issuing Organization</p>
              <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{result.organizationName}</p>
            </div>
            <div className="space-y-1">
              <p className="text-[#64748B] dark:text-[#94A3B8]">Certificate Status</p>
              <p className="font-semibold text-[#0D9488] dark:text-[#2DD4BF]">Active &amp; Verified</p>
            </div>
            <div className="space-y-1">
              <p className="text-[#64748B] dark:text-[#94A3B8]">Unique Certificate ID</p>
              <p className="font-mono font-medium text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                {result.certificateCode}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-[#64748B] dark:text-[#94A3B8]">Issue Date</p>
              <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                {formatShortDate(result.issuedAt)}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t glass-divider flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Shareable verification URL enabled
            </p>
            <Button variant="secondary" size="sm" onClick={() => void copyShareUrl()}>
              {copied ? <Check className="w-3.5 h-3.5 text-[#0D9488]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Link Copied' : 'Copy Verification Link'}
            </Button>
          </div>
        </Surface>
      )}
    </div>
  );
}
