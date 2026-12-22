import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  Code2,
  Gavel,
  GraduationCap,
  Handshake,
  Moon,
  Shield,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../lib/api';
import type { DemoAccount, Role } from '../types';
import { Button, Input, Modal, Select, Surface } from './ui';

interface RoleOption {
  index: number;
  role: Role;
  title: string;
  portalName: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    index: 1,
    role: 'super_admin',
    title: 'Super Admin',
    portalName: 'Platform Governance Portal',
    description: 'Manage all organizations, tenant usage, roles, and platform audit logs.',
    icon: Shield,
  },
  {
    index: 2,
    role: 'org_owner',
    title: 'Organization Owner',
    portalName: 'Owner Command Suite',
    description: 'Full control over hackathons, workspace branding, judges, and settings.',
    icon: Building2,
  },
  {
    index: 3,
    role: 'org_admin',
    title: 'Organization Admin',
    portalName: 'Administration Portal',
    description: 'Approve registrations, oversee teams, audit logs, and member roles.',
    icon: UserCheck,
  },
  {
    index: 4,
    role: 'organizer',
    title: 'Event Organizer',
    portalName: 'Operations & Command Center',
    description: 'Run rounds, meeting schedules, live pitch queues, and certificates.',
    icon: Calendar,
  },
  {
    index: 5,
    role: 'participant',
    title: 'Participant',
    portalName: 'Unified Participant Portal',
    description: 'Join hackathons, lead teams per event, and access Mentorship Hub when assigned by an organizer.',
    icon: Code2,
  },
  {
    index: 6,
    role: 'judge',
    title: 'Judge',
    portalName: 'Evaluation Portal',
    description: 'Review assigned projects, edit AI summaries, and submit weighted scores.',
    icon: Gavel,
  },
  {
    index: 7,
    role: 'sponsor',
    title: 'Sponsor',
    portalName: 'Partner & Showcase Portal',
    description: 'Explore sponsored events, finalist demos, and opt-in talent profiles.',
    icon: Handshake,
  },
];

export function LoginGateway({
  initialMode = 'login',
  onSuccess,
  onExplorePublic,
  onVerifyCertificate,
}: {
  initialMode?: 'login' | 'register';
  onSuccess: () => void;
  onExplorePublic: () => void;
  onVerifyCertificate: () => void;
}) {
  const { login, register, demoLogin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notify } = useToast();

  const [selectedRole, setSelectedRole] = useState<Role>('org_owner');
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [busy, setBusy] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [organizationType, setOrganizationType] = useState<'university' | 'college' | 'company' | 'independent'>('university');
  const [error, setError] = useState('');
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const [recoveryError, setRecoveryError] = useState('');

  useEffect(() => {
    apiRequest<{ accounts: DemoAccount[] }>('/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});
  }, []);

  const activeOption = ROLE_OPTIONS.find((r) => r.role === selectedRole) || ROLE_OPTIONS[0];
  const matchedDemoAccount = demoAccounts.find((a) => a.role === selectedRole);
  const mentorDemoAccount =
    selectedRole === 'participant'
      ? demoAccounts.find((a) => a.id !== matchedDemoAccount?.id && (a.role === 'mentor' || a.hasMentor))
      : undefined;

  const isInviteOnlyRole = ['super_admin', 'org_admin', 'organizer', 'judge'].includes(selectedRole);

  const handleSelectRole = (role: Role) => {
    setSelectedRole(role);
    setError('');
    if (['super_admin', 'org_admin', 'organizer', 'judge'].includes(role) && mode === 'register') {
      setMode('login');
    }
  };

  const handleQuickEnter = async (accountOverride?: DemoAccount) => {
    const target = accountOverride || matchedDemoAccount;
    if (!target) {
      setError('Workspace account is loading. Please try again.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await demoLogin(target.id, target.organizationId);
      notify(
        `Signed in to ${activeOption.title} Portal`,
        `${target.name} · ${target.organizationName}`,
        'success'
      );
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enter portal.');
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        notify('Signed in', 'Redirecting to your portal.', 'success');
      } else {
        const regRole = selectedRole === 'super_admin' ? 'participant' : selectedRole;
        await register({
          name,
          email,
          password,
          accountType: regRole,
          organizationName: regRole === 'org_owner' ? organizationName : undefined,
          organizationType: regRole === 'org_owner' ? organizationType : undefined,
        });
        notify('Account created', `Your ${activeOption.title} portal is ready.`, 'success');
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip text-[#0F172A] dark:text-[#F1F5F9]">
      {/* Restrained ambient refraction orbs so frosted panels show crisp depth */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-28 -left-24 w-[420px] h-[420px] rounded-full bg-[#3B82F6]/22 dark:bg-[#2563EB]/28 blur-[110px]" />
        <div className="absolute top-16 -right-28 w-[380px] h-[380px] rounded-full bg-[#6366F1]/18 dark:bg-[#4F46E5]/24 blur-[110px]" />
        <div className="absolute -bottom-32 left-1/3 w-[440px] h-[440px] rounded-full bg-[#14B8A6]/16 dark:bg-[#14B8A6]/18 blur-[120px]" />
      </div>

      {/* Frosted Top Bar */}
      <header className="sticky top-0 z-30 h-16 glass-header px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <span className="text-lg font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] whitespace-nowrap">
          ANEXA
        </span>

        <div className="flex items-center gap-3 sm:gap-5">
          <button
            type="button"
            onClick={onExplorePublic}
            className="hidden sm:inline text-xs font-medium text-[#475569] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] whitespace-nowrap cursor-pointer transition-colors"
          >
            Explore Events
          </button>
          <button
            type="button"
            onClick={onVerifyCertificate}
            className="hidden sm:inline text-xs font-medium text-[#475569] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] whitespace-nowrap cursor-pointer transition-colors"
          >
            Verify Certificate
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-xl glass-subtle text-[#0F172A] dark:text-[#F1F5F9] hover:border-[#3B82F6]/50 transition-all whitespace-nowrap cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#FBBF24]" /> : <Moon className="w-3.5 h-3.5 text-[#2563EB]" />}
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>
        </div>
      </header>

      {/* Main Centered Gateway */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 flex flex-col justify-center">
        <div className="max-w-2xl mb-8 space-y-2">
          <p className="text-xs font-semibold tracking-wide text-[#2563EB] dark:text-[#60A5FA]">
            Create. Compete. Collaborate. Innovate.
          </p>
          <h1
            className="font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]"
            style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)', textWrap: 'balance' }}
          >
            Who are you signing in as?
          </h1>
          <p className="text-sm text-[#475569] dark:text-[#CBD5E1]">
            Choose your role to open its dedicated ANEXA portal with tailored navigation, permissions, and workspace tools.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* 7-Portal Selection Grid */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {ROLE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = selectedRole === opt.role;
              return (
                <button
                  key={opt.role}
                  type="button"
                  onClick={() => handleSelectRole(opt.role)}
                  className={`text-left p-4 rounded-2xl glass-card-hover flex flex-col gap-2.5 cursor-pointer ${
                    isSelected ? 'glass-card-selected' : 'glass-panel'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-[#475569] dark:text-[#94A3B8] tabular-nums">
                      0{opt.index}
                    </span>
                    <Icon
                      className={`w-4 h-4 ${
                        isSelected
                          ? 'text-[#2563EB] dark:text-[#60A5FA]'
                          : 'text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {opt.title}
                    </h2>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                      {opt.description}
                    </p>
                  </div>
                  <p className="mt-auto pt-1 text-[11px] font-medium text-[#0D9488] dark:text-[#2DD4BF]">
                    {opt.portalName}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Sign In / Portal Entry Panel */}
          <Surface className="lg:col-span-4 p-6 space-y-5 lg:sticky lg:top-24">
            <div className="space-y-1 pb-4 border-b glass-divider">
              <p className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                {activeOption.portalName}
              </p>
              <h2 className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {activeOption.title} Sign In
              </h2>
            </div>

            {/* Direct Demo Workspace Entry */}
            {matchedDemoAccount && (
              <div className="p-4 rounded-xl glass-subtle space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl glass-btn-primary text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {matchedDemoAccount.avatarInitials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {matchedDemoAccount.name}
                    </p>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8] truncate">
                      {matchedDemoAccount.organizationName}
                    </p>
                  </div>
                </div>
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleQuickEnter()}
                >
                  {busy ? 'Opening portal...' : `Enter ${activeOption.title} Portal`}
                  <ArrowRight className="w-4 h-4" />
                </Button>
                {mentorDemoAccount && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void handleQuickEnter(mentorDemoAccount)}
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    Try as Assigned Mentor ({mentorDemoAccount.name.split(' ')[0]})
                  </Button>
                )}
              </div>
            )}

            <div className="flex items-center gap-3 text-[11px] text-[#475569] dark:text-[#94A3B8]">
              <span className="h-px flex-1 bg-[#0F172A]/10 dark:bg-white/12" />
              <span>or use credentials</span>
              <span className="h-px flex-1 bg-[#0F172A]/10 dark:bg-white/12" />
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <>
                  <Input
                    label="Full Name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  {selectedRole === 'org_owner' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="Organization Name"
                        required
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                      />
                      <Select
                        label="Type"
                        value={organizationType}
                        onChange={(e) =>
                          setOrganizationType(e.target.value as 'university' | 'college' | 'company' | 'independent')
                        }
                      >
                        <option value="university">University</option>
                        <option value="college">College</option>
                        <option value="company">Company</option>
                        <option value="independent">Independent</option>
                      </Select>
                    </div>
                  )}
                </>
              )}

              <Input
                label="Email Address"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={matchedDemoAccount?.email || 'name@organization.edu'}
              />
              <Input
                label="Password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hint={mode === 'register' ? 'Minimum 8 characters' : undefined}
              />

              {error && (
                <p className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{error}</p>
              )}

              <Button type="submit" variant="secondary" className="w-full" disabled={busy}>
                {mode === 'login' ? `Sign In as ${activeOption.title}` : `Create ${activeOption.title} Account`}
              </Button>
              {mode === 'login' && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryEmail(email);
                      setRecoveryMessage('');
                      setRecoveryError('');
                      setRecoveryOpen(true);
                    }}
                    className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </form>

            {isInviteOnlyRole ? (
              <p className="text-[11px] text-center text-[#64748B] dark:text-[#94A3B8]">
                Invite-only role. Ask your Organization Owner or Admin to send an invitation.
              </p>
            ) : (
              <p className="text-xs text-center text-[#475569] dark:text-[#94A3B8]">
                {mode === 'login' ? (
                  <>
                    New to ANEXA?{' '}
                    <button
                      type="button"
                      onClick={() => setMode('register')}
                      className="font-semibold text-[#2563EB] dark:text-[#60A5FA] cursor-pointer"
                    >
                      Create account
                    </button>
                  </>
                ) : (
                  <>
                    Already registered?{' '}
                    <button
                      type="button"
                      onClick={() => setMode('login')}
                      className="font-semibold text-[#2563EB] dark:text-[#60A5FA] cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </p>
            )}
          </Surface>
        </div>
      </main>

      <Modal
        open={recoveryOpen}
        onClose={() => setRecoveryOpen(false)}
        title="Account Recovery"
        description="Submit your email address to log an account recovery request."
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setRecoveryError('');
            setRecoveryMessage('');
            setRecoveryBusy(true);
            try {
              const res = await apiRequest<{ message: string }>('/account/recovery/request', {
                method: 'POST',
                body: JSON.stringify({ email: recoveryEmail }),
              });
              setRecoveryMessage(res.message);
            } catch (err) {
              setRecoveryError(err instanceof Error ? err.message : 'Unable to submit recovery request.');
            } finally {
              setRecoveryBusy(false);
            }
          }}
          className="space-y-4"
        >
          <Input
            label="Registered Email Address"
            type="email"
            required
            value={recoveryEmail}
            onChange={(e) => setRecoveryEmail(e.target.value)}
            placeholder="name@organization.edu"
          />
          {recoveryError && (
            <p className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">{recoveryError}</p>
          )}
          {recoveryMessage && (
            <p className="text-xs text-[#0D9488] dark:text-[#2DD4BF] leading-relaxed">
              {recoveryMessage}
            </p>
          )}
          <div className="flex items-center justify-end gap-2 pt-2 border-t glass-divider">
            <Button variant="secondary" size="sm" type="button" onClick={() => setRecoveryOpen(false)}>
              Close
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={recoveryBusy}>
              {recoveryBusy ? 'Submitting...' : 'Request Recovery'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// Keep AuthView exported cleanly for public site compatibility
export function AuthView({
  initialMode,
  onSuccess,
}: {
  initialMode: 'login' | 'register';
  onSuccess: () => void;
  onSwitchMode: (mode: 'login' | 'register') => void;
}) {
  return (
    <LoginGateway
      initialMode={initialMode}
      onSuccess={onSuccess}
      onExplorePublic={onSuccess}
      onVerifyCertificate={onSuccess}
    />
  );
}
