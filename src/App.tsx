import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardList,
  Code2,
  Compass,
  CreditCard,
  FileCode2,
  FileText,
  FolderGit2,
  FolderKanban,
  Gavel,
  GraduationCap,
  Handshake,
  IndianRupee,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Package,
  Radio,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCircle,
  UserCog,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { I18nProvider, useI18n } from './context/I18nContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { apiRequest, roleLabel } from './lib/api';
import type { Role } from './types';
import {
  ContactPage,
  ExploreHackathonsPage,
  FeaturesAndOrgsPage,
  HackathonDetailPage,
  HomePage,
  LegalPage,
  PublicFooter,
  PublicHeader,
  type PublicPage,
} from './components/PublicSite';
import { LoginGateway } from './components/AuthView';
import { VerifyCertView } from './components/VerifyCertView';
import { OrganizerWorkspace, type OrganizerTab } from './components/OrganizerWorkspace';
import {
  ParticipantConsole,
  type GlobalCapabilities,
  type MyHackathonSummary,
  type ParticipantSection,
  type WorkspaceModuleId,
} from './components/participant/ParticipantConsole';
import { eventRoleSummaryLabel } from './components/participant/participantTypes';
import { JudgeConsole } from './components/judge/JudgeConsole';
import type { JudgeHackathonSummary, JudgeSection } from './components/judge/judgeTypes';
import { SponsorConsole } from './components/sponsor/SponsorConsole';
import type { SponsorAccessProfile, SponsorSection } from './components/sponsor/sponsorTypes';
import { SuperAdminConsole } from './components/superadmin/SuperAdminConsole';
import { OrgOwnerConsole, type OrgOwnerSection } from './components/orgowner/OrgOwnerConsole';
import {
  OrgAdminConsole,
  type AdminPermissionsProfile,
  type OrgAdminSection,
} from './components/orgadmin/OrgAdminConsole';
import {
  OrganizerConsole,
  type AssignedHackathonSummary,
  type EventPermissionsProfile,
  type OrganizerSection,
} from './components/organizer/OrganizerConsole';
import { AIAssistantDrawer } from './components/AIAssistantDrawer';
import { GlobalSearchPalette } from './components/GlobalSearchPalette';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { ConnectionStatusBanner, PWAInstallButton } from './components/PWAControls';
import { Button, SkeletonRows } from './components/ui';

type NavItem = { id: string; label: string; icon: React.ComponentType<{ className?: string }> };

function getPortalConfig(role: Role): { title: string; nav: NavItem[]; defaultTab: string } {
  switch (role) {
    case 'super_admin':
      return {
        title: 'Super Admin Portal',
        defaultTab: 'overview',
        nav: [
          { id: 'overview', label: 'Platform Overview', icon: Shield },
          { id: 'organizations', label: 'Organizations', icon: Building2 },
          { id: 'roles', label: 'Roles Matrix', icon: Users },
          { id: 'audit', label: 'Platform Audit', icon: CheckSquare },
        ],
      };
    case 'org_owner':
      return {
        title: 'Organization Owner Portal',
        defaultTab: 'dashboard',
        nav: [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'profile', label: 'Organization Profile', icon: Building2 },
          { id: 'staff', label: 'Admin & Staff', icon: UserCog },
          { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
          { id: 'members', label: 'Members', icon: Users },
          { id: 'hackathons', label: 'Hackathons', icon: FolderKanban },
          { id: 'command-center', label: 'Command Center', icon: Radio },
          { id: 'sponsors', label: 'Sponsors', icon: Handshake },
          { id: 'finance', label: 'Budget & Expenses', icon: IndianRupee },
          { id: 'resources', label: 'Resources', icon: Package },
          { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
          { id: 'ai', label: 'AI Assistant', icon: Sparkles },
          { id: 'communications', label: 'Communications', icon: Megaphone },
          { id: 'documents', label: 'Documents', icon: FileText },
          { id: 'approvals', label: 'Approval Center', icon: CheckSquare },
          { id: 'billing', label: 'Subscription & Billing', icon: CreditCard },
          { id: 'settings', label: 'Settings & Security', icon: Settings },
        ],
      };
    case 'org_admin':
      return {
        title: 'Organization Admin Portal',
        defaultTab: 'dashboard',
        nav: [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'members', label: 'Member Management', icon: Users },
          { id: 'hackathons', label: 'Hackathons', icon: FolderKanban },
          { id: 'sponsors', label: 'Sponsorship', icon: Handshake },
          { id: 'finance', label: 'Finance & Expenses', icon: IndianRupee },
          { id: 'communications', label: 'Communications', icon: Megaphone },
          { id: 'tasks', label: 'Tasks & Workflows', icon: ListTodo },
          { id: 'approvals', label: 'Approval Requests', icon: ClipboardList },
          { id: 'resources', label: 'Resources', icon: Package },
          { id: 'documents', label: 'Documents & Files', icon: FileText },
          { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
          { id: 'ai', label: 'AI Admin Assistant', icon: Sparkles },
          { id: 'notifications', label: 'Notifications', icon: Bell },
          { id: 'profile', label: 'Admin Profile', icon: UserCircle },
        ],
      };
    case 'organizer':
      return {
        title: 'Event Organizer Portal',
        defaultTab: 'hackathons',
        nav: [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'hackathons', label: 'My Hackathons', icon: FolderKanban },
          { id: 'setup', label: 'Hackathon Setup', icon: Settings },
          { id: 'registrations', label: 'Registrations', icon: CheckSquare },
          { id: 'teams', label: 'Team Management', icon: Users },
          { id: 'rounds', label: 'Round Management', icon: Calendar },
          { id: 'submissions', label: 'Submissions', icon: FileCode2 },
          { id: 'judges', label: 'Judge Management', icon: Gavel },
          { id: 'evaluations', label: 'Evaluation & Results', icon: ClipboardList },
          { id: 'mentors', label: 'Mentor Management', icon: MessageSquare },
          { id: 'schedule', label: 'Schedule & Timeline', icon: Calendar },
          { id: 'communications', label: 'Communications', icon: Megaphone },
          { id: 'rooms', label: 'Virtual Rooms', icon: Video },
          { id: 'assessments', label: 'Coding Assessment', icon: Code2 },
          { id: 'ai', label: 'AI Event Assistant', icon: Sparkles },
          { id: 'resources', label: 'Resources & Ops', icon: Package },
          { id: 'certificates', label: 'Certificates', icon: Award },
          { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
          { id: 'issues', label: 'Issues & Support', icon: Radio },
          { id: 'approvals', label: 'Approval Center', icon: ListTodo },
          { id: 'staff', label: 'Event Staff', icon: UserCog },
          { id: 'settings', label: 'Event Settings', icon: ShieldCheck },
          { id: 'notifications', label: 'Notifications', icon: Bell },
          { id: 'profile', label: 'Profile & Settings', icon: UserCircle },
        ],
      };
    case 'judge':
      return {
        title: 'Judge Portal',
        defaultTab: 'dashboard',
        nav: [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'hackathons', label: 'My Hackathons', icon: FolderKanban },
          { id: 'projects', label: 'Project Evaluation Center', icon: ClipboardList },
          { id: 'rooms', label: 'Live Presentation Rooms', icon: Video },
          { id: 'queue', label: 'Presentation Queue', icon: Radio },
          { id: 'evaluations', label: 'My Evaluations', icon: Gavel },
          { id: 'panel', label: 'Judge Panel & Collaboration', icon: Users },
          { id: 'schedule', label: 'Judging Schedule', icon: Calendar },
          { id: 'ai', label: 'AI Judge Intelligence', icon: Sparkles },
          { id: 'analytics', label: 'Analytics & History', icon: BarChart3 },
          { id: 'integrity', label: 'Integrity & Conflict Management', icon: ShieldCheck },
          { id: 'communications', label: 'Communication & Support', icon: MessageSquare },
          { id: 'profile', label: 'Profile & Settings', icon: UserCircle },
        ],
      };
    case 'sponsor':
      return {
        title: 'Sponsor Portal',
        defaultTab: 'dashboard',
        nav: [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'explore', label: 'Explore Hackathons', icon: Compass },
          { id: 'packages', label: 'Sponsorship Packages', icon: Package },
          { id: 'proposals', label: 'My Proposals', icon: ClipboardList },
          { id: 'partnerships', label: 'My Partnerships', icon: Handshake },
          { id: 'brand', label: 'Brand & Promotions', icon: Megaphone },
          { id: 'deliverables', label: 'Benefits & Deliverables', icon: CheckSquare },
          { id: 'analytics', label: 'Performance Analytics', icon: BarChart3 },
          { id: 'payments', label: 'Payments & Invoices', icon: CreditCard },
          { id: 'comms', label: 'Communication Center', icon: MessageSquare },
          { id: 'documents', label: 'Documents & Agreements', icon: FileText },
          { id: 'ai', label: 'AI Sponsorship Assistant', icon: Sparkles },
          { id: 'team', label: 'Company Team Management', icon: Users },
          { id: 'notifications', label: 'Notifications & Activity', icon: Bell },
          { id: 'profile', label: 'Profile & Settings', icon: UserCircle },
        ],
      };
    case 'mentor':
    case 'team_leader':
    case 'participant':
    default:
      return {
        title: 'Participant Portal',
        defaultTab: 'overview',
        nav: [
          { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'discover', label: 'Discover Hackathons', icon: Compass },
          { id: 'hackathons', label: 'My Hackathons', icon: Calendar },
          { id: 'workspace', label: 'Event Workspace', icon: FolderKanban },
          { id: 'mentorship', label: 'Mentorship Hub', icon: GraduationCap },
          { id: 'ai', label: 'AI Assistant', icon: Sparkles },
          { id: 'coding', label: 'Coding Challenges', icon: Code2 },
          { id: 'portfolio', label: 'Project Portfolio', icon: FolderGit2 },
          { id: 'achievements', label: 'Achievements', icon: Award },
          { id: 'notifications', label: 'Notifications', icon: Bell },
          { id: 'profile', label: 'Profile & Settings', icon: UserCircle },
        ],
      };
  }
}

function WorkspaceShell({ onViewPublic }: { onViewPublic: () => void }) {
  const { user, activeOrganization, activeRole, memberships, switchOrganization, logout } = useAuth();
  const { themePreference, toggleTheme, hydratePreferences } = useTheme();
  const { setLanguage, t } = useI18n();
  const { notify } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recentTabs, setRecentTabs] = useState<string[]>([]);

  const role: Role = activeRole || 'participant';
  const portal = getPortalConfig(role);
  const [activeTab, setActiveTab] = useState(portal.defaultTab);
  const [adminPermissions, setAdminPermissions] = useState<AdminPermissionsProfile | null>(null);
  const [orgHackathons, setOrgHackathons] = useState<AssignedHackathonSummary[]>([]);
  const [activeHackathonId, setActiveHackathonId] = useState<string>('');
  const [eventPermissions, setEventPermissions] = useState<EventPermissionsProfile | null>(null);
  const [participantHackathons, setParticipantHackathons] = useState<MyHackathonSummary[]>([]);
  const [participantCaps, setParticipantCaps] = useState<GlobalCapabilities | null>(null);
  const [activePartHackathonId, setActivePartHackathonId] = useState<string>('');
  const [activePartModule, setActivePartModule] = useState<WorkspaceModuleId>('overview');
  const [judgeHackathons, setJudgeHackathons] = useState<JudgeHackathonSummary[]>([]);
  const [activeJudgeHackathonId, setActiveJudgeHackathonId] = useState<string>('');
  const [sponsorAccess, setSponsorAccess] = useState<SponsorAccessProfile | null>(null);

  const isParticipantRole = role === 'participant' || role === 'team_leader' || role === 'mentor';

  const refreshAdminPermissions = useCallback(async () => {
    if (role !== 'org_admin') return;
    try {
      const profile = await apiRequest<AdminPermissionsProfile>('/admin/me/permissions');
      setAdminPermissions(profile);
    } catch {
      // Keep prior snapshot on transient error; backend still enforces 403 on unauthorized actions
    }
  }, [role]);

  const refreshOrganizerEvents = useCallback(async () => {
    if (role !== 'organizer') return;
    try {
      const res = await apiRequest<{ allAssignedHackathons: AssignedHackathonSummary[] }>('/organizer/overview');
      const list = res.allAssignedHackathons || [];
      setOrgHackathons(list);
      setActiveHackathonId((prev) => (prev && list.some((h) => h.id === prev) ? prev : list[0]?.id || ''));
    } catch {
      setOrgHackathons([]);
    }
  }, [role]);

  const refreshEventPermissions = useCallback(async (hackathonIdOverride?: string) => {
    const targetId = hackathonIdOverride || activeHackathonId;
    if (role !== 'organizer' || !targetId) return;
    try {
      const prof = await apiRequest<EventPermissionsProfile>(`/organizer/events/${targetId}/permissions`);
      setEventPermissions(prof);
    } catch {
      setEventPermissions(null);
    }
  }, [role, activeHackathonId]);

  const refreshParticipantHackathons = useCallback(async () => {
    if (!isParticipantRole) return;
    try {
      const [res, caps] = await Promise.all([
        apiRequest<{ hackathons: MyHackathonSummary[] }>('/participant/my-hackathons'),
        apiRequest<GlobalCapabilities>('/participant/capabilities'),
      ]);
      const list = res.hackathons || [];
      setParticipantHackathons(list);
      setParticipantCaps(caps);
      setActivePartHackathonId((prev) =>
        prev && list.some((h) => h.hackathonId === prev) ? prev : list[0]?.hackathonId || ''
      );
    } catch {
      setParticipantHackathons([]);
      setParticipantCaps(null);
    }
  }, [isParticipantRole]);

  const refreshJudgeHackathons = useCallback(async () => {
    if (role !== 'judge') return;
    try {
      const res = await apiRequest<{ hackathons: JudgeHackathonSummary[] }>('/judge/hackathons');
      setJudgeHackathons(res.hackathons || []);
    } catch {
      setJudgeHackathons([]);
    }
  }, [role]);

  const refreshSponsorAccess = useCallback(async () => {
    if (role !== 'sponsor') return;
    try {
      const res = await apiRequest<SponsorAccessProfile>('/sponsor/me/access');
      setSponsorAccess(res);
    } catch {
      setSponsorAccess(null);
    }
  }, [role]);

  useEffect(() => {
    setActiveTab(getPortalConfig(role).defaultTab);
    if (role !== 'org_admin') setAdminPermissions(null);
    if (role !== 'organizer') {
      setOrgHackathons([]);
      setActiveHackathonId('');
      setEventPermissions(null);
    }
    if (!isParticipantRole) {
      setParticipantHackathons([]);
      setParticipantCaps(null);
      setActivePartHackathonId('');
      setActivePartModule('overview');
    }
    if (role !== 'judge') {
      setJudgeHackathons([]);
      setActiveJudgeHackathonId('');
    }
    if (role !== 'sponsor') {
      setSponsorAccess(null);
    }
  }, [role, isParticipantRole]);

  useEffect(() => {
    if (role === 'org_admin') void refreshAdminPermissions();
    if (role === 'organizer') void refreshOrganizerEvents();
    if (isParticipantRole) void refreshParticipantHackathons();
    if (role === 'judge') void refreshJudgeHackathons();
    if (role === 'sponsor') void refreshSponsorAccess();
  }, [role, isParticipantRole, activeOrganization?.id, refreshAdminPermissions, refreshOrganizerEvents, refreshParticipantHackathons, refreshJudgeHackathons, refreshSponsorAccess]);

  useEffect(() => {
    if (role === 'organizer' && activeHackathonId) {
      void refreshEventPermissions(activeHackathonId);
    }
  }, [role, activeHackathonId, refreshEventPermissions]);

  useEffect(() => {
    if (role === 'org_admin') void refreshAdminPermissions();
    if (role === 'organizer' && activeHackathonId) void refreshEventPermissions(activeHackathonId);
    if (isParticipantRole) void refreshParticipantHackathons();
    if (role === 'judge') void refreshJudgeHackathons();
  }, [role, isParticipantRole, activeTab, activeHackathonId, refreshAdminPermissions, refreshEventPermissions, refreshParticipantHackathons, refreshJudgeHackathons]);

  useEffect(() => {
    if (isParticipantRole && activeTab === 'mentorship' && participantCaps && !participantCaps.hasMentor) {
      setActiveTab('overview');
    }
  }, [isParticipantRole, activeTab, participantCaps]);

  // Hydrate theme/accessibility/language preferences from signed-in user record
  useEffect(() => {
    if (user?.preferences) {
      hydratePreferences(user.preferences);
      if (
        user.preferences.language === 'en' ||
        user.preferences.language === 'hi' ||
        user.preferences.language === 'mr'
      ) {
        setLanguage(user.preferences.language);
      }
    }
  }, [user?.id, user?.preferences, hydratePreferences, setLanguage]);

  // Global Ctrl/Cmd+K shortcut for search palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Track recently visited modules per role in localStorage
  useEffect(() => {
    const key = `hacksphere-recent-${role}`;
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as string[]) : [];
      setRecentTabs(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string').slice(0, 4) : []);
    } catch {
      setRecentTabs([]);
    }
  }, [role]);

  useEffect(() => {
    if (!activeTab) return;
    const key = `hacksphere-recent-${role}`;
    setRecentTabs((prev) => {
      const next = [activeTab, ...prev.filter((id) => id !== activeTab)].slice(0, 4);
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [role, activeTab]);

  const visibleNav =
    role === 'org_admin'
      ? portal.nav.filter((item) =>
          adminPermissions
            ? adminPermissions.allowedModules.includes(item.id as OrgAdminSection)
            : item.id === 'dashboard'
        )
      : role === 'organizer'
      ? portal.nav.filter((item) =>
          eventPermissions
            ? eventPermissions.allowedModules.includes(item.id as OrganizerSection)
            : ['hackathons', 'notifications', 'profile'].includes(item.id)
        )
      : isParticipantRole
      ? portal.nav.filter((item) => item.id !== 'mentorship' || Boolean(participantCaps?.hasMentor))
      : role === 'sponsor'
      ? portal.nav.filter((item) =>
          sponsorAccess
            ? sponsorAccess.representative.permissions.includes(item.id as SponsorSection)
            : item.id === 'dashboard'
        )
      : portal.nav;

  const currentLabel = portal.nav.find((n) => n.id === activeTab)?.label || portal.title;

  // Upgraded matte enterprise Super Admin Console (isolated from all other role portals)
  if (role === 'super_admin') {
    return <SuperAdminConsole onSwitchRole={logout} onViewPublic={onViewPublic} />;
  }

  return (
    <div className="min-h-screen flex relative overflow-x-clip text-[#0F172A] dark:text-[#F1F5F9]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      {/* Ambient refraction layer behind frosted shell */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-32 left-1/4 w-[460px] h-[460px] rounded-full bg-[#3B82F6]/20 dark:bg-[#2563EB]/24 blur-[120px]" />
        <div className="absolute top-1/3 -right-28 w-[400px] h-[400px] rounded-full bg-[#6366F1]/16 dark:bg-[#4F46E5]/20 blur-[120px]" />
        <div className="absolute -bottom-32 left-12 w-[420px] h-[420px] rounded-full bg-[#14B8A6]/14 dark:bg-[#14B8A6]/16 blur-[120px]" />
      </div>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#060A14]/45 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Role-Specific Frosted Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 glass-sidebar flex flex-col transform transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b glass-divider flex items-center justify-between">
          <button
            type="button"
            onClick={onViewPublic}
            className="text-base font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
          >
            ANEXA
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-[#475569] dark:text-[#94A3B8] cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b glass-divider space-y-1.5">
          <p className="text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
            {portal.title}
          </p>
          {memberships.length > 1 ? (
            <select
              aria-label="Switch organization workspace"
              value={activeOrganization?.id || ''}
              onChange={async (e) => {
                await switchOrganization(e.target.value);
                notify('Workspace switched', 'Loaded isolated tenant data.', 'info');
              }}
              className="w-full px-2.5 py-1.5 text-xs font-medium rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9]"
            >
              {memberships.map((m) => (
                <option key={m.organizationId} value={m.organizationId}>
                  {m.organization.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {activeOrganization?.name}
            </p>
          )}
          <p className="text-[11px] font-semibold text-[#0D9488] dark:text-[#2DD4BF]">
            {isParticipantRole && participantCaps
              ? [
                  participantCaps.hasParticipant ? 'Participant' : null,
                  participantCaps.hasTeamLeader ? 'Team Leader' : null,
                  participantCaps.hasMentor ? 'Mentor' : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Participant'
              : roleLabel(role)}
          </p>
          {role === 'organizer' && orgHackathons.length > 0 && (
            <div className="pt-1.5 space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                Active Event Workspace
              </p>
              <select
                aria-label="Switch hackathon workspace"
                value={activeHackathonId}
                onChange={(e) => {
                  setActiveHackathonId(e.target.value);
                  setActiveTab('dashboard');
                  notify('Event switched', 'Loaded isolated hackathon workspace and permissions.', 'info');
                }}
                className="w-full px-2.5 py-1.5 text-xs font-medium rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9]"
              >
                {orgHackathons.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title}
                  </option>
                ))}
              </select>
            </div>
          )}
          {isParticipantRole && participantHackathons.length > 0 && (
            <div className="pt-1.5 space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                Active Hackathon Workspace
              </p>
              <select
                aria-label="Switch participant hackathon workspace"
                value={activePartHackathonId}
                onChange={(e) => {
                  setActivePartHackathonId(e.target.value);
                  setActivePartModule('overview');
                  setActiveTab('workspace');
                  notify('Hackathon switched', 'Loaded isolated event workspace.', 'info');
                }}
                className="w-full px-2.5 py-1.5 text-xs font-medium rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9]"
              >
                {participantHackathons.map((h) => (
                  <option key={h.hackathonId} value={h.hackathonId}>
                    {h.title} ({eventRoleSummaryLabel(h.eventRole, h.capabilities)})
                  </option>
                ))}
              </select>
            </div>
          )}
          {role === 'judge' && judgeHackathons.length > 0 && (
            <div className="pt-1.5 space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                Active Hackathon Workspace
              </p>
              <select
                aria-label="Switch judge hackathon workspace"
                value={activeJudgeHackathonId}
                onChange={(e) => {
                  setActiveJudgeHackathonId(e.target.value);
                  notify('Judge workspace switched', e.target.value ? 'Scoped to selected hackathon.' : 'Showing all assigned hackathons.', 'info');
                }}
                className="w-full px-2.5 py-1.5 text-xs font-medium rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9]"
              >
                <option value="">All Assigned Hackathons</option>
                {judgeHackathons.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1 hs-scrollbar" aria-label="Portal navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'glass-btn-primary text-white'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:bg-white/55 dark:hover:bg-white/8 hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t glass-divider flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl glass-btn-primary text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {user?.avatarInitials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{user?.name}</p>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Switch role / sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-xl text-[#475569] dark:text-[#94A3B8] hover:bg-white/50 dark:hover:bg-white/10 hover:text-[#DC2626] dark:hover:text-[#FCA5A5] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 glass-header flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-xl text-[#475569] dark:text-[#94A3B8] hover:bg-white/50 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs min-w-0">
              <span className="hidden sm:inline text-[#475569] dark:text-[#94A3B8] truncate">
                {portal.title}
              </span>
              <span className="hidden sm:inline text-[#475569] dark:text-[#94A3B8]" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate" aria-current="page">
                {currentLabel}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open global search (Ctrl+K)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#475569] dark:text-[#CBD5E1] glass-subtle hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:border-[#3B82F6]/50 transition-all cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{t('nav.search')}</span>
              <kbd className="hidden xl:inline text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] ml-0.5">
                ⌘K
              </kbd>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title={`Theme: ${themePreference} (click to cycle)`}
              aria-label={`Theme mode: ${themePreference}. Click to switch.`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] glass-subtle hover:border-[#3B82F6]/50 transition-all cursor-pointer"
            >
              {themePreference === 'dark' ? (
                <Moon className="w-3.5 h-3.5 text-[#93C5FD]" />
              ) : themePreference === 'light' ? (
                <Sun className="w-3.5 h-3.5 text-[#D97706]" />
              ) : (
                <Monitor className="w-3.5 h-3.5 text-[#0D9488]" />
              )}
              <span className="hidden lg:inline">
                {themePreference === 'dark'
                  ? t('theme.dark')
                  : themePreference === 'light'
                  ? t('theme.light')
                  : t('theme.system')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
              className="inline-flex items-center justify-center p-2 rounded-xl text-[#475569] dark:text-[#CBD5E1] glass-subtle hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:border-[#3B82F6]/50 transition-all cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            <div className="hidden md:block">
              <PWAInstallButton variant="ghost" size="sm" label={t('pwa.install')} />
            </div>
            <Button variant="secondary" size="sm" onClick={logout} className="hidden sm:inline-flex">
              {t('nav.switchRole')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => setAssistantOpen(true)}>
              {t('nav.assistant')}
            </Button>
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-4">
          {recentTabs.filter((id) => id !== activeTab && visibleNav.some((n) => n.id === id)).length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              <span className="font-medium">{t('recent.label')}:</span>
              {recentTabs
                .filter((id) => id !== activeTab)
                .map((id) => visibleNav.find((n) => n.id === id))
                .filter((item): item is NavItem => Boolean(item))
                .slice(0, 3)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className="hover:text-[#2563EB] dark:hover:text-[#60A5FA] underline decoration-dotted underline-offset-2 cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
            </div>
          )}
          {role === 'org_owner' && (
            <OrgOwnerConsole
              tab={activeTab as OrgOwnerSection}
              onNavigate={(t) => setActiveTab(t)}
            />
          )}
          {role === 'org_admin' &&
            (adminPermissions ? (
              <OrgAdminConsole
                tab={activeTab as OrgAdminSection}
                profile={adminPermissions}
                onNavigate={(t) => setActiveTab(t)}
                onSyncPermissions={refreshAdminPermissions}
              />
            ) : (
              <SkeletonRows count={5} />
            ))}
          {role === 'organizer' && (
            <OrganizerConsole
              tab={activeTab as OrganizerSection}
              activeHackathonId={activeHackathonId}
              profile={eventPermissions}
              onSelectHackathon={(id) => {
                setActiveHackathonId(id);
                void refreshEventPermissions(id);
              }}
              onNavigate={(t) => setActiveTab(t)}
              onSyncPermissions={async () => {
                await refreshOrganizerEvents();
                await refreshEventPermissions();
              }}
            />
          )}
          {role === 'judge' && (
            <JudgeConsole
              tab={activeTab as JudgeSection}
              activeHackathonId={activeJudgeHackathonId}
              hackathons={judgeHackathons}
              onSelectHackathon={(id) => setActiveJudgeHackathonId(id)}
              onNavigate={(t) => setActiveTab(t)}
            />
          )}
          {role === 'sponsor' && (
            <SponsorConsole
              tab={activeTab as SponsorSection}
              onNavigate={(t) => setActiveTab(t)}
              onAccessChanged={() => void refreshSponsorAccess()}
            />
          )}
          {isParticipantRole && (
            <ParticipantConsole
              tab={activeTab as ParticipantSection}
              activeHackathonId={activePartHackathonId}
              hackathons={participantHackathons}
              workspaceModule={activePartModule}
              onSelectModule={(m) => setActivePartModule(m)}
              onOpenWorkspace={(id, mod) => {
                setActivePartHackathonId(id);
                if (mod) setActivePartModule(mod);
                setActiveTab('workspace');
              }}
              onRefreshList={() => void refreshParticipantHackathons()}
              onNavigate={(t) => setActiveTab(t)}
            />
          )}
        </main>
      </div>

      <AIAssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        hackathonId={isParticipantRole ? activePartHackathonId || undefined : undefined}
      />
      <GlobalSearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        navItems={visibleNav.map((n) => ({ id: n.id, label: n.label }))}
        onNavigateTab={(tabId) => setActiveTab(tabId)}
        onSelectHackathon={(hkId) => {
          if (role === 'organizer') {
            setActiveHackathonId(hkId);
            setActiveTab('dashboard');
          } else if (isParticipantRole) {
            setActivePartHackathonId(hkId);
            setActiveTab('workspace');
          } else if (role === 'judge') {
            setActiveJudgeHackathonId(hkId);
            setActiveTab('projects');
          } else {
            setActiveTab('hackathons');
          }
        }}
      />
      <AccountSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

function AppRouter() {
  const { isAuthenticated } = useAuth();
  const [view, setView] = useState<'gateway' | 'public'>('public');
  const [publicPage, setPublicPage] = useState<PublicPage>('home');
  const [selectedHackathonId, setSelectedHackathonId] = useState<string>('');
  const [verifyCode, setVerifyCode] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('verify');
    if (code) {
      setVerifyCode(code);
      setPublicPage('verify');
      setView('public');
    }
  }, []);

  if (isAuthenticated && view !== 'public') {
    return (
      <WorkspaceShell
        onViewPublic={() => {
          setPublicPage('explore');
          setView('public');
        }}
      />
    );
  }

  // Login opens the existing Role-Selection Login Gateway without altering auth logic
  if (view === 'gateway') {
    return (
      <LoginGateway
        onSuccess={() => setView('gateway')}
        onExplorePublic={() => {
          setPublicPage('explore');
          setView('public');
        }}
        onVerifyCertificate={() => {
          setPublicPage('verify');
          setView('public');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-clip text-[#0F172A] dark:text-[#F1F5F9]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-28 -left-24 w-[420px] h-[420px] rounded-full bg-[#3B82F6]/20 dark:bg-[#2563EB]/26 blur-[110px]" />
        <div className="absolute top-1/3 -right-24 w-[380px] h-[380px] rounded-full bg-[#6366F1]/16 dark:bg-[#4F46E5]/20 blur-[110px]" />
        <div className="absolute -bottom-28 left-1/3 w-[440px] h-[440px] rounded-full bg-[#14B8A6]/14 dark:bg-[#14B8A6]/16 blur-[120px]" />
      </div>
      <a href="#public-main" className="skip-link">
        Skip to main content
      </a>
      <PublicHeader
        page={publicPage}
        onNavigate={(next) => {
          if (next === 'login' || next === 'register') {
            setView('gateway');
            return;
          }
          setPublicPage(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      <main id="public-main" className="flex-1">
        {publicPage === 'home' && (
          <HomePage
            onNavigate={(next) => {
              if (next === 'login' || next === 'register') {
                setView('gateway');
                return;
              }
              setPublicPage(next);
            }}
            onSelectHackathon={(id) => {
              setSelectedHackathonId(id);
              setPublicPage('detail');
            }}
          />
        )}
        {publicPage === 'explore' && (
          <ExploreHackathonsPage
            onSelectHackathon={(id) => {
              setSelectedHackathonId(id);
              setPublicPage('detail');
            }}
          />
        )}
        {publicPage === 'detail' && (
          <HackathonDetailPage
            hackathonId={selectedHackathonId}
            onBack={() => setPublicPage('explore')}
            onNavigate={(next) => {
              if (next === 'login' || next === 'register') {
                setView('gateway');
                return;
              }
              setPublicPage(next);
            }}
          />
        )}
        {(publicPage === 'features' || publicPage === 'organizations' || publicPage === 'about') && (
          <FeaturesAndOrgsPage mode={publicPage} />
        )}
        {publicPage === 'contact' && <ContactPage />}
        {publicPage === 'verify' && <VerifyCertView initialCode={verifyCode} />}
        {(publicPage === 'privacy' || publicPage === 'terms') && (
          <LegalPage
            kind={publicPage}
            onBack={() => {
              setPublicPage('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
      </main>
      <PublicFooter
        onNavigate={(next) => {
          if (next === 'login' || next === 'register') {
            setView('gateway');
            return;
          }
          setPublicPage(next);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onExploreFeatured={() => {
          setPublicPage('home');
          setTimeout(() => {
            const el = document.getElementById('explore-hackathons');
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }, 80);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AppRouter />
            <ConnectionStatusBanner />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}
