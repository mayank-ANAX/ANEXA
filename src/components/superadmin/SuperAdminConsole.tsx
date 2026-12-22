import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Building2,
  Code2,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Radio,
  Scale,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { apiRequest } from '../../lib/api';
import type { SaSearchResult, SuperAdminSection } from './saTypes';
import {
  DashboardPage,
  GlobalCommandCenterPage,
  HackathonsPage,
  OrganizationsPage,
  UsersPage,
} from './DashboardAndOpsPages';
import { AIIntelligencePage, AnalyticsReportsPage, BillingPage } from './BillingAiAnalyticsPages';
import {
  CommunicationCenterPage,
  DeveloperCenterPage,
  PlatformSettingsPage,
  SecurityCenterPage,
  SupportCenterPage,
  TrustIntegrityPage,
} from './CommsSecurityDevSupportPages';

const NAV_ITEMS: { id: SuperAdminSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'organizations', label: 'Organization Management', icon: Building2 },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'hackathons', label: 'Hackathon Management', icon: FolderKanban },
  { id: 'billing', label: 'Subscription & Billing', icon: CreditCard },
  { id: 'ai', label: 'AI Intelligence Center', icon: Sparkles },
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { id: 'communications', label: 'Communication Center', icon: Megaphone },
  { id: 'security', label: 'Security Center', icon: Shield },
  { id: 'developer', label: 'Developer Center', icon: Code2 },
  { id: 'support', label: 'Support Center', icon: LifeBuoy },
  { id: 'command-center', label: 'Global Hackathon Command Center', icon: Radio },
  { id: 'trust', label: 'Trust & Integrity Center', icon: Scale },
  { id: 'settings', label: 'Platform Settings', icon: Settings },
];

const SEARCH_CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'users', label: 'Users' },
  { id: 'organizations', label: 'Organizations' },
  { id: 'hackathons', label: 'Hackathons' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'tickets', label: 'Support Tickets' },
  { id: 'audit', label: 'Audit Logs' },
];

function GlobalSearchModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (result: SaSearchResult) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [results, setResults] = useState<SaSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
      setActiveIndex(0);
    } else {
      setQuery('');
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !query.trim()) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiRequest<{ results: SaSearchResult[] }>(
          `/superadmin/search?q=${encodeURIComponent(query.trim())}&category=${encodeURIComponent(category)}`
        );
        setResults(res.results);
        setActiveIndex(0);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, query, category]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-[#101828]/60"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global platform search"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-[#111C30] border border-[#E5E7EB] dark:border-[#26354B] rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E5E7EB] dark:border-[#26354B]">
          <Search className="w-4 h-4 text-[#667085] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(results.length - 1, i + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              }
              if (e.key === 'Enter' && results[activeIndex]) {
                onSelect(results[activeIndex]);
                onClose();
              }
            }}
            placeholder="Search users, organizations, hackathons, subscriptions, tickets, audit logs..."
            className="flex-1 bg-transparent text-sm text-[#101828] dark:text-[#F8FAFC] placeholder:text-[#98A2B3] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-[#667085] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2 border-b border-[#E5E7EB] dark:border-[#26354B] flex gap-1.5 overflow-x-auto bg-[#F7F8FC] dark:bg-[#0B1120]">
          {SEARCH_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer ${
                category === c.id
                  ? 'bg-[#172554] text-white dark:bg-[#3B82F6]'
                  : 'text-[#667085] hover:text-[#101828] dark:hover:text-[#F8FAFC]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="max-h-80 overflow-y-auto hs-scrollbar">
          {!query.trim() ? (
            <p className="p-6 text-center text-xs text-[#667085]">Type a name, email, domain, event title, or ticket number.</p>
          ) : loading ? (
            <p className="p-6 text-center text-xs text-[#667085]">Searching platform records...</p>
          ) : results.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#667085]">No matching records found for “{query}”.</p>
          ) : (
            <ul className="divide-y divide-[#E5E7EB] dark:divide-[#26354B]">
              {results.map((r, idx) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(r);
                      onClose();
                    }}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer ${
                      idx === activeIndex
                        ? 'bg-[#F0F2F8] dark:bg-[#17243B]'
                        : 'hover:bg-[#F7F8FC] dark:hover:bg-[#17243B]/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#101828] dark:text-[#F8FAFC] truncate">{r.title}</p>
                      <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] truncate">{r.subtitle}</p>
                    </div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3949AB] dark:text-[#60A5FA] shrink-0">
                      {r.category}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function SuperAdminConsole({
  onSwitchRole,
  onViewPublic,
}: {
  onSwitchRole: () => void;
  onViewPublic: () => void;
}) {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [section, setSection] = useState<SuperAdminSection>('dashboard');
  const [focusEntityId, setFocusEntityId] = useState<string | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const navigate = useCallback((next: SuperAdminSection, entityId?: string) => {
    setSection(next);
    setFocusEntityId(entityId);
    setSidebarOpen(false);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-[#F7F8FC] dark:bg-[#0B1120] text-[#172033] dark:text-[#F8FAFC]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#101828]/55 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Matte Enterprise Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 shrink-0 bg-white dark:bg-[#111C30] border-r border-[#E5E7EB] dark:border-[#26354B] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 border-b border-[#E5E7EB] dark:border-[#26354B] flex items-center justify-between">
          <button
            type="button"
            onClick={onViewPublic}
            className="text-left cursor-pointer"
          >
            <span className="text-sm font-display font-bold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
              ANEXA
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1 text-[#667085] hover:text-[#101828] dark:hover:text-[#F8FAFC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-3 pb-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#667085] dark:text-[#94A3B8]">
            Super Admin
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5 hs-scrollbar" aria-label="Super Admin navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors text-left cursor-pointer ${
                  active
                    ? 'bg-[#172554] text-white dark:bg-[#1E3A8A]'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B] hover:text-[#101828] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E5E7EB] dark:border-[#26354B] space-y-2">
          <div className="px-2">
            <p className="text-xs font-medium text-[#101828] dark:text-[#F8FAFC] truncate">{user?.name || 'Super Admin'}</p>
            <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onSwitchRole}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-[#D0D5DD] dark:border-[#2E3F59] text-[#344054] dark:text-[#CBD5E1] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Switch Role / Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white dark:bg-[#111C30] border-b border-[#E5E7EB] dark:border-[#26354B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 rounded text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="hidden sm:inline text-[#667085] dark:text-[#94A3B8]">Super Admin</span>
              <span className="hidden sm:inline text-[#D0D5DD] dark:text-[#2E3F59]">/</span>
              <span className="font-semibold text-[#101828] dark:text-[#F8FAFC] truncate">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#D0D5DD] dark:border-[#2E3F59] bg-[#F7F8FC] dark:bg-[#0B1120] text-xs text-[#667085] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-[#F8FAFC] cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Global Search...</span>
              <kbd className="hidden md:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-[#111C30] border border-[#E5E7EB] dark:border-[#26354B]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D0D5DD] dark:border-[#2E3F59] text-xs font-medium text-[#344054] dark:text-[#CBD5E1] hover:bg-[#F0F2F8] dark:hover:bg-[#17243B] cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-[#F59E0B]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#3949AB]" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        <div className="px-4 sm:px-6 pt-3">
          <div className="max-w-[1400px] mx-auto px-3 py-2 rounded-md bg-[#F0F2F8] dark:bg-[#17243B]/70 border border-[#E5E7EB] dark:border-[#26354B] text-[11px] text-[#475569] dark:text-[#94A3B8]">
            Seeded platform records include clearly marked demo accounts, events, and ledger entries persisted in the local atomic JSON store for evaluation.
          </div>
        </div>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
          {section === 'dashboard' && <DashboardPage onNavigate={(s) => navigate(s)} />}
          {section === 'organizations' && <OrganizationsPage focusId={focusEntityId} />}
          {section === 'users' && <UsersPage focusId={focusEntityId} />}
          {section === 'hackathons' && <HackathonsPage focusId={focusEntityId} />}
          {section === 'billing' && <BillingPage focusId={focusEntityId} />}
          {section === 'ai' && <AIIntelligencePage />}
          {section === 'analytics' && <AnalyticsReportsPage />}
          {section === 'communications' && <CommunicationCenterPage />}
          {section === 'security' && <SecurityCenterPage />}
          {section === 'developer' && <DeveloperCenterPage />}
          {section === 'support' && <SupportCenterPage focusId={focusEntityId} />}
          {section === 'command-center' && <GlobalCommandCenterPage />}
          {section === 'trust' && <TrustIntegrityPage />}
          {section === 'settings' && <PlatformSettingsPage />}
        </main>
      </div>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={(res) => navigate(res.targetPage, res.entityId)}
      />
    </div>
  );
}
