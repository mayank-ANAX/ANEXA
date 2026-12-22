import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  Shield,
  Sun,
  Trash2,
} from 'lucide-react';
import { useTheme, type AccentColor, type FontSizeScale, type ThemeMode } from '../context/ThemeContext';
import { useI18n, type LanguageCode } from '../context/I18nContext';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatDateTime } from '../lib/api';
import { PWAInstallButton } from './PWAControls';
import {
  Button,
  ConfirmDialog,
  Input,
  Modal,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
} from './ui';

type SettingsTab = 'preferences' | 'security' | 'accessibility';

interface SecuritySession {
  id: string;
  role: string;
  ipAddress: string;
  userAgent: string;
  status: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

interface LoginActivityItem {
  id: string;
  status: string;
  ipAddress: string;
  userAgent: string;
  reason?: string;
  createdAt: string;
}

interface SecurityOverview {
  email: string;
  emailVerified: boolean;
  isDemo: boolean;
  mfaEnabled: boolean;
  lastLoginAt?: string;
  passwordChangedAt?: string;
  recoveryRequestedAt?: string;
  emailDeliveryConfigured: boolean;
  sessions: SecuritySession[];
  loginHistory: LoginActivityItem[];
}

interface PreferencesPayload {
  preferences: {
    theme: ThemeMode;
    accentColor: AccentColor;
    fontSize: FontSizeScale;
    language: LanguageCode;
    reducedMotion: boolean;
  };
  notificationPrefs: {
    email: boolean;
    inApp: boolean;
  };
}

const ACCENT_OPTIONS: { id: AccentColor; label: string; swatch: string }[] = [
  { id: 'cobalt', label: 'Cobalt', swatch: 'bg-[#2563EB]' },
  { id: 'teal', label: 'Teal', swatch: 'bg-[#0D9488]' },
  { id: 'indigo', label: 'Indigo', swatch: 'bg-[#4F46E5]' },
  { id: 'amber', label: 'Amber', swatch: 'bg-[#D97706]' },
];

export function AccountSettingsModal({
  open,
  onClose,
  initialTab = 'preferences',
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
}) {
  const {
    themePreference,
    accentColor,
    fontSize,
    reducedMotion,
    setTheme,
    setAccentColor,
    setFontSize,
    setReducedMotion,
    hydratePreferences,
  } = useTheme();
  const { language, setLanguage, t } = useI18n();
  const { notify } = useToast();
  const { logout } = useAuth();

  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [notifEmail, setNotifEmail] = useState(true);
  const [notifInApp, setNotifInApp] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [secLoading, setSecLoading] = useState(false);
  const [secError, setSecError] = useState('');
  const [security, setSecurity] = useState<SecurityOverview | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeOthersOnChange, setRevokeOthersOnChange] = useState(true);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [revokeBusy, setRevokeBusy] = useState(false);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const loadPreferences = useCallback(async () => {
    try {
      const res = await apiRequest<PreferencesPayload>('/account/preferences');
      if (res.preferences) hydratePreferences(res.preferences);
      if (res.preferences?.language) setLanguage(res.preferences.language);
      if (res.notificationPrefs) {
        setNotifEmail(Boolean(res.notificationPrefs.email));
        setNotifInApp(Boolean(res.notificationPrefs.inApp));
      }
    } catch {
      // Keep local values cleanly
    }
  }, [hydratePreferences, setLanguage]);

  const loadSecurity = useCallback(async () => {
    setSecLoading(true);
    setSecError('');
    try {
      const res = await apiRequest<SecurityOverview>('/account/security');
      setSecurity(res);
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Unable to load account security details.');
    } finally {
      setSecLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadPreferences();
    if (tab === 'security') void loadSecurity();
  }, [open, tab, loadPreferences, loadSecurity]);

  const persistPreferences = async (patch: Record<string, unknown>) => {
    setSavingPrefs(true);
    try {
      await apiRequest<PreferencesPayload>('/account/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      notify('Preferences saved', 'Synced with your ANEXA account.', 'success');
    } catch (err) {
      notify(
        'Saved locally only',
        err instanceof Error ? err.message : 'Unable to sync right now.',
        'error'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    setPwBusy(true);
    try {
      await apiRequest('/account/security/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          revokeOtherSessions: revokeOthersOnChange,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('Password updated', 'Your account credentials were updated securely.', 'success');
      void loadSecurity();
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleToggleMfa = async (next: boolean) => {
    setMfaBusy(true);
    try {
      const res = await apiRequest<{ mfaEnabled: boolean; note: string }>('/account/security/mfa', {
        method: 'POST',
        body: JSON.stringify({ enabled: next }),
      });
      setSecurity((prev) => (prev ? { ...prev, mfaEnabled: res.mfaEnabled } : prev));
      notify(next ? '2FA preference enabled' : '2FA preference disabled', res.note, 'info');
    } catch (err) {
      notify('Unable to update 2FA preference', err instanceof Error ? err.message : 'Try again.', 'error');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await apiRequest(`/account/security/sessions/${sessionId}`, { method: 'DELETE' });
      notify('Session revoked', 'That device can no longer access your account.', 'success');
      void loadSecurity();
    } catch (err) {
      notify('Unable to revoke session', err instanceof Error ? err.message : 'Try again.', 'error');
    }
  };

  const handleRevokeAll = async () => {
    setRevokeBusy(true);
    try {
      await apiRequest('/account/security/sessions/revoke-all', {
        method: 'POST',
        body: JSON.stringify({ includeCurrent: true }),
      });
      setConfirmRevokeAll(false);
      notify('Signed out of all devices', 'Please sign in again to continue.', 'info');
      onClose();
      await logout();
    } catch (err) {
      notify('Unable to revoke sessions', err instanceof Error ? err.message : 'Try again.', 'error');
    } finally {
      setRevokeBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={t('prefs.title')}
        description="Manage appearance, language, notifications, security, and accessibility."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-5">
          <SegmentedTabs
            value={tab}
            onChange={(next) => setTab(next)}
            options={[
              { value: 'preferences', label: 'Preferences' },
              { value: 'security', label: 'Security & Sessions' },
              { value: 'accessibility', label: 'Accessibility & App' },
            ]}
          />

          {tab === 'preferences' && (
            <div className="space-y-5">
              {/* Theme Mode */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Theme Mode</p>
                <div className="grid grid-cols-3 gap-2.5">
                  {([
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System Default', icon: Monitor },
                  ] as const).map((opt) => {
                    const Icon = opt.icon;
                    const active = themePreference === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTheme(opt.id);
                          void persistPreferences({ theme: opt.id });
                        }}
                        className={`p-3 rounded-xl border text-left flex items-center gap-2 text-xs font-medium transition-all cursor-pointer ${
                          active
                            ? 'glass-card-selected text-[#0F172A] dark:text-[#F8FAFC]'
                            : 'glass-subtle text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent Color */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Accent Color</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ACCENT_OPTIONS.map((opt) => {
                    const active = accentColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAccentColor(opt.id);
                          void persistPreferences({ accentColor: opt.id });
                        }}
                        className={`px-3 py-2.5 rounded-xl border flex items-center gap-2.5 text-xs font-medium cursor-pointer transition-all ${
                          active
                            ? 'glass-card-selected text-[#0F172A] dark:text-[#F8FAFC]'
                            : 'glass-subtle text-[#475569] dark:text-[#94A3B8]'
                        }`}
                      >
                        <span className={`w-3.5 h-3.5 rounded-full ${opt.swatch} shrink-0`} aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Language */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Interface Language"
                  value={language}
                  onChange={(e) => {
                    const next = e.target.value as LanguageCode;
                    setLanguage(next);
                    void persistPreferences({ language: next });
                  }}
                >
                  <option value="en">English (Default)</option>
                  <option value="hi">हिन्दी (Hindi — Shell Ready)</option>
                  <option value="mr">मराठी (Marathi — Shell Ready)</option>
                </Select>

                <Select
                  label="Text Size"
                  value={fontSize}
                  onChange={(e) => {
                    const next = e.target.value as FontSizeScale;
                    setFontSize(next);
                    void persistPreferences({ fontSize: next });
                  }}
                >
                  <option value="small">Compact (93%)</option>
                  <option value="default">Default (100%)</option>
                  <option value="large">Large (108%)</option>
                </Select>
              </div>

              {/* Notification Preferences */}
              <div className="pt-3 border-t glass-divider space-y-3">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Notifications</p>
                <label className="flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC]">In-app notifications</p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      Show live queue, announcement, and team updates inside ANEXA.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifInApp}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setNotifInApp(val);
                      void persistPreferences({ notificationPrefs: { inApp: val, email: notifEmail } });
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#2563EB]"
                  />
                </label>
                <label className="flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC]">Email notifications</p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      Save your preference for registration, deadline, and result emails.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifEmail}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setNotifEmail(val);
                      void persistPreferences({ notificationPrefs: { inApp: notifInApp, email: val } });
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#2563EB]"
                  />
                </label>
              </div>

              {savingPrefs && (
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Saving preferences…</p>
              )}
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-5">
              {secLoading && !security ? (
                <SkeletonRows count={4} />
              ) : secError ? (
                <div className="p-4 rounded-xl glass-subtle space-y-2">
                  <p className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{secError}</p>
                  <Button variant="secondary" size="sm" onClick={() => void loadSecurity()}>
                    Retry
                  </Button>
                </div>
              ) : security ? (
                <>
                  {/* Account Status Summary */}
                  <div className="p-4 rounded-xl glass-subtle grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-[#64748B] dark:text-[#94A3B8]">Account Email</p>
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate mt-0.5">
                        {security.email}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#64748B] dark:text-[#94A3B8]">Verification Status</p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {security.emailVerified ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488]" />
                            <span className="font-semibold text-[#0D9488] dark:text-[#2DD4BF]">Verified</span>
                          </>
                        ) : (
                          <StatusText status="pending" />
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="text-[#64748B] dark:text-[#94A3B8]">Last Sign-In</p>
                      <p className="font-medium text-[#0F172A] dark:text-[#E2E8F0] mt-0.5 tabular-nums">
                        {security.lastLoginAt ? formatDateTime(security.lastLoginAt) : 'Current session'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#64748B] dark:text-[#94A3B8]">Password Updated</p>
                      <p className="font-medium text-[#0F172A] dark:text-[#E2E8F0] mt-0.5 tabular-nums">
                        {security.passwordChangedAt ? formatDateTime(security.passwordChangedAt) : 'Not changed yet'}
                      </p>
                    </div>
                  </div>

                  {/* Change Password */}
                  <div className="space-y-3 pt-2 border-t glass-divider">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                      <h4 className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        Change Password
                      </h4>
                    </div>
                    {security.isDemo ? (
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] p-3 rounded-xl glass-subtle">
                        This is a managed demo workspace account. Password changes are enabled for registered accounts created with your own email and password.
                      </p>
                    ) : (
                      <form onSubmit={handlePasswordChange} className="space-y-3">
                        <Input
                          label="Current Password"
                          type="password"
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Input
                            label="New Password"
                            type="password"
                            required
                            minLength={8}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            hint="Minimum 8 characters"
                          />
                          <Input
                            label="Confirm New Password"
                            type="password"
                            required
                            minLength={8}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                          />
                        </div>
                        <label className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#CBD5E1] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={revokeOthersOnChange}
                            onChange={(e) => setRevokeOthersOnChange(e.target.checked)}
                            className="w-4 h-4 accent-[#2563EB]"
                          />
                          Sign out other active devices after updating password
                        </label>
                        {pwError && <p className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{pwError}</p>}
                        <Button type="submit" variant="primary" size="sm" disabled={pwBusy}>
                          {pwBusy ? 'Updating...' : 'Update Password'}
                        </Button>
                      </form>
                    )}
                  </div>

                  {/* Two-Factor Authentication Preference */}
                  <div className="space-y-2 pt-3 border-t glass-divider">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Shield className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
                          <h4 className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                            Two-Factor Authentication (2FA)
                          </h4>
                        </div>
                        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                          Saves your account 2FA preference. Live authenticator-app OTP verification requires server-side TOTP provisioning before enforcement.
                        </p>
                      </div>
                      <Button
                        variant={security.mfaEnabled ? 'danger' : 'secondary'}
                        size="sm"
                        disabled={mfaBusy}
                        onClick={() => void handleToggleMfa(!security.mfaEnabled)}
                      >
                        {security.mfaEnabled ? 'Disable' : 'Enable'}
                      </Button>
                    </div>
                  </div>

                  {/* Active Sessions */}
                  <div className="space-y-3 pt-3 border-t glass-divider">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        Active Sessions ({security.sessions.length})
                      </h4>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirmRevokeAll(true)}
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Log Out All Devices
                      </Button>
                    </div>
                    {security.sessions.length === 0 ? (
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">No tracked active sessions.</p>
                    ) : (
                      <div className="space-y-2">
                        {security.sessions.map((s) => {
                          const deviceLabel = s.userAgent
                            ? s.userAgent.length > 52
                              ? `${s.userAgent.slice(0, 52)}…`
                              : s.userAgent
                            : 'Browser Session';
                          return (
                          <div
                            key={s.id}
                            className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                                {deviceLabel}{' '}
                                {s.isCurrent && (
                                  <span className="text-[11px] font-medium text-[#0D9488] dark:text-[#2DD4BF]">
                                    (This session)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                                {s.ipAddress || 'Unknown IP'} · {s.status} · Last active {formatDateTime(s.lastSeenAt)}
                              </p>
                            </div>
                            {!s.isCurrent && s.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => void handleRevokeSession(s.id)}
                                aria-label={`Revoke session ${deviceLabel}`}
                                className="p-1.5 rounded-lg text-[#64748B] hover:text-[#DC2626] dark:hover:text-[#FCA5A5] hover:bg-white/40 dark:hover:bg-white/10 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Login Activity History */}
                  <div className="space-y-2 pt-3 border-t glass-divider">
                    <h4 className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      Recent Account Activity
                    </h4>
                    {security.loginHistory.length === 0 ? (
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        No recent security events recorded yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[#0F172A]/8 dark:divide-white/8 text-xs">
                        {security.loginHistory.slice(0, 6).map((item) => (
                          <li key={item.id} className="py-2 flex items-center justify-between gap-3">
                            <span className="text-[#334155] dark:text-[#CBD5E1] truncate">
                              {item.status === 'success' ? 'Sign-in succeeded' : 'Sign-in failed'}
                              {item.reason ? ` (${item.reason})` : ''} · {item.ipAddress || 'Unknown IP'}
                            </span>
                            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap tabular-nums">
                              {formatDateTime(item.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {tab === 'accessibility' && (
            <div className="space-y-5">
              <div className="space-y-3">
                <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl glass-subtle cursor-pointer">
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      Reduce motion &amp; animations
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                      Minimizes transitions and scrolling animations across ANEXA.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={reducedMotion}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setReducedMotion(val);
                      void persistPreferences({ reducedMotion: val });
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#2563EB]"
                  />
                </label>

                <div className="p-3.5 rounded-xl glass-subtle space-y-2">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    Keyboard Navigation
                  </p>
                  <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#CBD5E1]">
                    <li className="flex items-center justify-between gap-3">
                      <span>Open global search &amp; quick jump</span>
                      <kbd className="px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono text-[11px]">
                        Ctrl / Cmd + K
                      </kbd>
                    </li>
                    <li className="flex items-center justify-between gap-3">
                      <span>Close open dialogs &amp; drawers</span>
                      <kbd className="px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono text-[11px]">
                        Esc
                      </kbd>
                    </li>
                    <li className="flex items-center justify-between gap-3">
                      <span>Skip straight to main page content</span>
                      <kbd className="px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono text-[11px]">
                        Tab (first stop)
                      </kbd>
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl glass-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      Install ANEXA App
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                      Run ANEXA in its own window with an offline fallback screen.
                    </p>
                  </div>
                  <PWAInstallButton variant="primary" size="sm" showAlwaysInSettings />
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmRevokeAll}
        title="Log out of all devices?"
        description="This immediately revokes every active ANEXA session for your account, including this browser tab. You will need to sign in again."
        confirmLabel="Log Out Everywhere"
        danger
        busy={revokeBusy}
        onConfirm={() => void handleRevokeAll()}
        onCancel={() => setConfirmRevokeAll(false)}
      />
    </>
  );
}
