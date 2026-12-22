import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Gavel,
  Github,
  Globe,
  GraduationCap,
  Handshake,
  Instagram,
  Lock,
  Mail,
  MapPin,
  Menu,
  Moon,
  Radio,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sun,
  Trophy,
  Users,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import { apiRequest, formatShortDate } from '../lib/api';
import { HERO_STUDIO_IMAGE, SHOWCASE_TEAM_IMAGE } from '../lib/images';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAControls';
import type { Hackathon, Round } from '../types';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  SafeBanner,
  SegmentedTabs,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from './ui';

export type PublicPage =
  | 'home'
  | 'explore'
  | 'detail'
  | 'features'
  | 'organizations'
  | 'about'
  | 'contact'
  | 'login'
  | 'register'
  | 'verify'
  | 'privacy'
  | 'terms';

interface PublicOrgInfo {
  name: string;
  website: string;
  contactEmail: string;
  socialLinks?: {
    linkedin?: string;
    twitter?: string;
    github?: string;
  };
}

interface PublicHackathonsResponse {
  hackathons: Hackathon[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets?: {
    domains: string[];
    tracks: string[];
    locations: string[];
  };
  organizations?: PublicOrgInfo[];
}

function HackSphereLogo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <span
      className={`${className} rounded-lg glass-btn-primary text-white inline-flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
        <path d="M12 12l8-4.5" />
        <path d="M12 12v9" />
        <path d="M12 12L4 7.5" />
      </svg>
    </span>
  );
}

function registrationStatusMeta(status?: Hackathon['registrationStatus'], rawStatus?: Hackathon['status']) {
  const effective =
    status ||
    (rawStatus === 'completed'
      ? 'completed'
      : rawStatus === 'live' || rawStatus === 'judging'
      ? 'ongoing'
      : rawStatus === 'published'
      ? 'registration_open'
      : 'coming_soon');

  switch (effective) {
    case 'registration_open':
      return {
        key: effective,
        label: 'Registration Open',
        color: 'text-[#0D9488] dark:text-[#2DD4BF]',
        canRegister: true,
      };
    case 'coming_soon':
      return {
        key: effective,
        label: 'Coming Soon',
        color: 'text-[#2563EB] dark:text-[#60A5FA]',
        canRegister: false,
      };
    case 'ongoing':
      return {
        key: effective,
        label: 'Ongoing',
        color: 'text-[#B45309] dark:text-[#FBBF24]',
        canRegister: false,
      };
    case 'registration_closed':
      return {
        key: effective,
        label: 'Registration Closed',
        color: 'text-[#DC2626] dark:text-[#FCA5A5]',
        canRegister: false,
      };
    case 'completed':
    default:
      return {
        key: 'completed',
        label: 'Completed',
        color: 'text-[#64748B] dark:text-[#94A3B8]',
        canRegister: false,
      };
  }
}

function formatModeLabel(mode: Hackathon['mode']): string {
  if (mode === 'in_person') return 'Offline';
  if (mode === 'hybrid') return 'Hybrid';
  return 'Online';
}

function HackathonPublicCard({
  hk,
  onViewDetails,
  onRegister,
}: {
  hk: Hackathon;
  onViewDetails: (id: string) => void;
  onRegister: (id: string) => void;
}) {
  const st = registrationStatusMeta(hk.registrationStatus, hk.status);
  return (
    <article className="group flex flex-col glass-panel glass-card-hover rounded-2xl overflow-hidden h-full">
      <button
        type="button"
        onClick={() => onViewDetails(hk.id)}
        className="w-full text-left overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
        aria-label={`View details for ${hk.title}`}
      >
        <div className="relative h-44 w-full overflow-hidden">
          <SafeBanner
            src={hk.bannerUrl}
            alt={`${hk.title} banner`}
            className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#060A14]/55 via-[#060A14]/15 to-transparent pointer-events-none"
          />
        </div>
      </button>

      <div className="p-5 flex-1 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[#475569] dark:text-[#94A3B8] truncate">{hk.organizationName}</span>
          <span className={`font-semibold whitespace-nowrap shrink-0 ${st.color}`}>{st.label}</span>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onViewDetails(hk.id)}
            className="text-left w-full cursor-pointer focus-visible:outline-none focus-visible:underline"
          >
            <h3 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors leading-snug">
              {hk.title}
            </h3>
          </button>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed line-clamp-2">
            {hk.tagline || hk.description}
          </p>
        </div>

        <MetaLine items={[hk.domain || hk.tracks[0], formatModeLabel(hk.mode), hk.location || undefined]} />

        <div className="space-y-1.5 pt-2 text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#64748B] dark:text-[#94A3B8]">Event dates</span>
            <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0] truncate">
              {formatShortDate(hk.startDate)} – {formatShortDate(hk.endDate)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[#64748B] dark:text-[#94A3B8]">Reg. deadline</span>
            <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
              {formatShortDate(hk.registrationDeadline)}
            </span>
          </div>
          {hk.prizePool && (
            <div className="flex items-start justify-between gap-3">
              <span className="text-[#64748B] dark:text-[#94A3B8] shrink-0">Prizes</span>
              <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0] text-right line-clamp-1">
                {hk.prizePool}
              </span>
            </div>
          )}
        </div>

        {hk.eligibility && (
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] line-clamp-1">
            Eligibility: {hk.eligibility}
          </p>
        )}

        <div className="mt-auto pt-3.5 border-t glass-divider flex items-center justify-between gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onViewDetails(hk.id)}
            className={st.canRegister ? 'flex-1' : 'w-full'}
          >
            View Details
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
          {st.canRegister && (
            <Button variant="primary" size="sm" onClick={() => onRegister(hk.id)} className="flex-1">
              Register
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

export function PublicHeader({
  page,
  onNavigate,
}: {
  page: PublicPage;
  onNavigate: (next: PublicPage) => void;
}) {
  const { isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const links: { id: PublicPage; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'explore', label: 'Explore Hackathons' },
    { id: 'verify', label: 'Verify Certificate' },
  ];

  const handleNav = (next: PublicPage) => {
    setMobileOpen(false);
    onNavigate(next);
  };

  return (
    <header className="sticky top-0 z-40 glass-header">
      <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Logo + Name */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="inline-flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-lg"
        >
          <HackSphereLogo />
          <span>ANEXA</span>
        </button>

        {/* Zone 2: Clean Single-Line Navigation Tabs */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {links.map((link) => {
            const active = page === link.id || (link.id === 'explore' && page === 'detail');
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleNav(link.id)}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded ${
                  active
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                }`}
              >
                {link.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#2563EB] dark:bg-[#60A5FA] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme Toggle + Single Primary Action + Mobile Menu Trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center w-9 h-9 md:w-auto md:h-auto md:gap-1.5 md:px-3 md:py-1.5 rounded-xl glass-subtle text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:border-[#3B82F6]/50 transition-all whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <div className="hidden md:block">
            <Button variant="primary" size="sm" onClick={() => handleNav('login')}>
              {isAuthenticated ? 'Open Workspace' : 'Login'}
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl glass-subtle text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t glass-divider bg-white/92 dark:bg-[#080D1A]/95 backdrop-blur-2xl px-4 py-4 space-y-2"
        >
          {links.map((link) => {
            const active = page === link.id || (link.id === 'explore' && page === 'detail');
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleNav(link.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {link.label}
              </button>
            );
          })}
          <div className="pt-2 border-t glass-divider">
            <Button variant="primary" size="md" className="w-full" onClick={() => handleNav('login')}>
              {isAuthenticated ? 'Open Workspace' : 'Login'}
            </Button>
          </div>
        </nav>
      )}
    </header>
  );
}

export function PublicFooter({
  onNavigate,
  onExploreFeatured,
}: {
  onNavigate: (next: PublicPage) => void;
  onExploreFeatured?: () => void;
}) {
  const { themePreference, setTheme } = useTheme();

  return (
    <footer className="border-t glass-divider bg-white/45 dark:bg-[#080D1A]/60 backdrop-blur-2xl mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-2 md:grid-cols-12 gap-8">
        <div className="col-span-2 md:col-span-4 space-y-3.5">
          <div className="inline-flex items-center gap-2.5">
            <HackSphereLogo />
            <span className="text-lg font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              ANEXA
            </span>
          </div>
          <p className="text-sm text-[#475569] dark:text-[#94A3B8] max-w-sm leading-relaxed">
            A complete ecosystem for hackathons, collaboration and innovation.
          </p>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Made with innovation by{' '}
            <span className="font-display font-semibold tracking-wide text-[#2563EB] dark:text-[#60A5FA]">
              ANAX CODE
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="inline-flex items-center rounded-lg glass-subtle p-0.5 text-[11px] font-medium" role="group" aria-label="Theme preference">
              {(['light', 'dark', 'system'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  aria-pressed={themePreference === mode}
                  className={`px-2 py-1 rounded-md capitalize cursor-pointer transition-colors ${
                    themePreference === mode
                      ? 'bg-white/90 dark:bg-white/15 text-[#0F172A] dark:text-[#F8FAFC] shadow-sm'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <PWAInstallButton variant="secondary" size="sm" />
          </div>
        </div>

        <div className="md:col-span-2 space-y-2.5 text-sm">
          <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Explore</p>
          <div className="flex flex-col items-start gap-2 text-[#475569] dark:text-[#94A3B8]">
            <button type="button" onClick={() => onNavigate('explore')} className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer">
              Explore Hackathons
            </button>
            <button
              type="button"
              onClick={() => (onExploreFeatured ? onExploreFeatured() : onNavigate('explore'))}
              className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer"
            >
              Featured Events
            </button>
          </div>
        </div>

        <div className="md:col-span-2 space-y-2.5 text-sm">
          <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Verification</p>
          <div className="flex flex-col items-start gap-2 text-[#475569] dark:text-[#94A3B8]">
            <button type="button" onClick={() => onNavigate('verify')} className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer">
              Verify Certificate
            </button>
          </div>
        </div>

        <div className="md:col-span-2 space-y-2.5 text-sm">
          <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Connect with us</p>
          <div className="flex flex-col items-start gap-2 text-[#475569] dark:text-[#94A3B8]">
            <a
              href="mailto:anaxcode7@gmail.com"
              className="inline-flex items-center gap-2 hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors"
            >
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Gmail</span>
            </a>
            <a
              href="https://www.instagram.com/anax_code"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors"
            >
              <Instagram className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Instagram</span>
            </a>
            <a
              href="https://www.youtube.com/@anaxcode07"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors"
            >
              <Youtube className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>YouTube</span>
            </a>
          </div>
        </div>

        <div className="md:col-span-2 space-y-4 text-sm">
          <div className="space-y-2.5">
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Account</p>
            <div className="flex flex-col items-start gap-2 text-[#475569] dark:text-[#94A3B8]">
              <button type="button" onClick={() => onNavigate('login')} className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer">
                Login
              </button>
            </div>
          </div>
          <div className="space-y-2.5">
            <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Legal</p>
            <div className="flex flex-col items-start gap-2 text-[#475569] dark:text-[#94A3B8]">
              <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer">
                Privacy Policy
              </button>
              <button type="button" onClick={() => onNavigate('terms')} className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer">
                Terms &amp; Conditions
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t glass-divider">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
          <span>© 2026 ANEXA. All rights reserved.</span>
          <span>
            Made by{' '}
            <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">ANAX CODE</span>
          </span>
        </div>
      </div>
    </footer>
  );
}

export function HomePage({
  onNavigate,
  onSelectHackathon,
}: {
  onNavigate: (next: PublicPage) => void;
  onSelectHackathon: (id: string) => void;
}) {
  const [featured, setFeatured] = useState<Hackathon[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState('');

  const loadFeatured = useCallback(() => {
    setLoadingEvents(true);
    setEventsError('');
    apiRequest<PublicHackathonsResponse>('/public/hackathons?limit=6&sort=relevant')
      .then((res) => setFeatured(res.hackathons))
      .catch((err) => setEventsError(err instanceof Error ? err.message : 'Unable to load hackathons right now.'))
      .finally(() => setLoadingEvents(false));
  }, []);

  useEffect(() => {
    loadFeatured();
  }, [loadFeatured]);

  const scrollToExplore = () => {
    const el = document.getElementById('explore-hackathons');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      onNavigate('explore');
    }
  };

  const overviewItems = [
    { icon: Search, title: 'Discover Hackathons', desc: 'Browse verified online, hybrid, and in-person events hosted by colleges, universities, and companies.' },
    { icon: Users, title: 'Build and Manage Teams', desc: 'Form teams, send invitations, assign leadership, and collaborate in dedicated event workspaces.' },
    { icon: GraduationCap, title: 'Collaborate with Mentors', desc: 'Connect with assigned event mentors for structured feedback, office hours, and project guidance.' },
    { icon: Send, title: 'Submit Innovative Projects', desc: 'Upload project briefs, repository links, and live demos with version tracking before deadlines.' },
    { icon: Gavel, title: 'Connect with Judges', desc: 'Present projects in live judging rooms with weighted rubrics and conflict-aware evaluation assignments.' },
    { icon: Handshake, title: 'Get Sponsorship Opportunities', desc: 'Review official sponsorship packages, negotiate proposals, and track partnership deliverables.' },
    { icon: Calendar, title: 'Manage Hackathon Events', desc: 'Coordinate schedules, registrations, rounds, live pitch queues, and communications from one place.' },
    { icon: Award, title: 'Earn Verified Certificates', desc: 'Receive tamper-evident digital certificates verifiable online using their unique certificate ID.' },
  ];

  const journeySteps = [
    { num: '01', title: 'Discover', desc: 'Explore hackathons that match your interests, domain, schedule, and preferred format.' },
    { num: '02', title: 'Register', desc: 'Join an event and become part of the innovation community through your ANEXA account.' },
    { num: '03', title: 'Collaborate', desc: 'Build teams, share progress, and work closely with assigned mentors inside your workspace.' },
    { num: '04', title: 'Compete', desc: 'Submit projects and present your solutions live to expert judging panels.' },
    { num: '05', title: 'Achieve', desc: 'Earn recognition, build your portfolio, and share verified digital certificates.' },
  ];

  const platformHighlights = [
    { icon: Building2, title: 'Multiple Hackathon Management', desc: 'Run concurrent events across isolated organization workspaces with role-based access control.' },
    { icon: Bot, title: 'AI-Powered Hackathon Assistance', desc: 'Server-side AI tools support event Q&A, advisory summaries, and proposal drafting with human oversight.' },
    { icon: Users, title: 'Smart Team Matching', desc: 'Discover teammates with complementary skills using consent-based matching inside active events.' },
    { icon: Video, title: 'Live Project Presentations', desc: 'Manage pitch queues and join Jitsi Meet or Google Meet rooms directly from the event workspace.' },
    { icon: Gavel, title: 'Integrated Judging', desc: 'Weighted rubrics, conflict-of-interest checks, and structured score submission in one portal.' },
    { icon: Handshake, title: 'Sponsor Partnerships', desc: 'Manage sponsorship tiers, proposals, brand reviews, deliverables, and invoices securely.' },
    { icon: ShieldCheck, title: 'Digital Certificates', desc: 'Issue public-ready credentials verified via unique ID and QR code without exposing private data.' },
    { icon: Radio, title: 'Real-Time Event Updates', desc: 'Receive live queue, schedule, announcement, and notification updates as events unfold.' },
  ];

  return (
    <div>
      {/* 1. Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <h1
              className="font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] leading-[1.06]"
              style={{ fontSize: 'clamp(2.35rem, 4.4vw, 3.8rem)', textWrap: 'balance' }}
            >
              Where Innovation Meets Opportunity.
            </h1>
            <p className="text-base sm:text-[17px] text-[#475569] dark:text-[#CBD5E1] leading-relaxed max-w-xl">
              Discover hackathons, build innovative projects, collaborate with talented minds and turn your ideas into real-world impact. Your next big opportunity starts with ANEXA.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button variant="primary" size="lg" onClick={scrollToExplore}>
                Explore Hackathons
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button variant="secondary" size="lg" onClick={() => onNavigate('login')}>
                Get Started / Login
              </Button>
            </div>
            <MetaLine
              items={[
                'Online, hybrid & offline events',
                'Verified digital certificates',
                'Role-based workspaces',
              ]}
            />
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full rounded-2xl overflow-hidden border glass-divider bg-[#0F172A] shadow-[0_24px_60px_rgba(15,23,42,0.16)] dark:shadow-[0_24px_60px_rgba(2,6,23,0.55)]">
              <SafeBanner
                src={HERO_STUDIO_IMAGE}
                alt="Engineers and university teams collaborating inside a sunlit innovation auditorium during a ANEXA hackathon"
                className="w-full h-72 sm:h-96 lg:h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#060A14]/45 to-transparent pointer-events-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. ANEXA Overview */}
      <section className="border-y glass-divider bg-white/35 dark:bg-white/[0.025] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 space-y-12">
          <div className="max-w-2xl space-y-2.5">
            <h2
              className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]"
              style={{ textWrap: 'balance' }}
            >
              Everything You Need to Build, Compete &amp; Innovate.
            </h2>
            <p className="text-sm sm:text-base text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              One connected platform supporting every stage of a hackathon from discovery and team collaboration to live judging and verified credentials.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-8">
            {overviewItems.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="border-t glass-divider pt-5 space-y-2.5">
                  <Icon className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Explore Hackathons – Featured Section */}
      <section id="explore-hackathons" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
              Explore Hackathons
            </h2>
            <p className="text-sm sm:text-base text-[#475569] dark:text-[#94A3B8]">
              Find your next opportunity to innovate, collaborate and compete.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('explore')}>
            Browse All Hackathons
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

        {loadingEvents ? (
          <SkeletonRows count={4} />
        ) : eventsError ? (
          <Surface className="p-8 text-center space-y-3">
            <p className="text-sm text-[#DC2626] dark:text-[#FCA5A5]">{eventsError}</p>
            <Button variant="secondary" size="sm" onClick={loadFeatured}>
              Try Again
            </Button>
          </Surface>
        ) : featured.length === 0 ? (
          <EmptyState
            title="No public hackathons are listed yet"
            description="Check back soon as organizations publish upcoming competitions."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featured.map((hk) => (
              <HackathonPublicCard
                key={hk.id}
                hk={hk}
                onViewDetails={onSelectHackathon}
                onRegister={onSelectHackathon}
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. How ANEXA Works */}
      <section className="border-y glass-divider bg-white/35 dark:bg-white/[0.025] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex">
              <div className="w-full rounded-2xl overflow-hidden border glass-divider bg-[#0F172A]">
                <SafeBanner
                  src={SHOWCASE_TEAM_IMAGE}
                  alt="Diverse hackathon team sketching system architecture together around laptops"
                  className="w-full h-72 sm:h-96 lg:h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-8">
              <div className="space-y-2">
                <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                  How ANEXA Works
                </h2>
                <p className="text-sm sm:text-base text-[#475569] dark:text-[#94A3B8]">
                  A clear path from discovering an event to earning verified recognition.
                </p>
              </div>

              <ol className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {journeySteps.map((step) => (
                  <li key={step.num} className="py-4 first:pt-0 last:pb-0 flex items-start gap-5">
                    <span className="font-mono text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums pt-0.5 shrink-0">
                      {step.num}
                    </span>
                    <div className="space-y-1">
                      <h3 className="text-sm sm:text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {step.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Platform Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 space-y-10">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Platform Highlights
          </h2>
          <p className="text-sm sm:text-base text-[#475569] dark:text-[#94A3B8]">
            Purpose-built capabilities powering real events for universities, organizers, participants, judges, and sponsors.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {platformHighlights.map((item) => {
            const Icon = item.icon;
            return (
              <Surface key={item.title} className="p-5 space-y-2.5">
                <Icon className="w-5 h-5 text-[#0D9488] dark:text-[#2DD4BF]" />
                <h3 className="text-sm font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  {item.title}
                </h3>
                <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                  {item.desc}
                </p>
              </Surface>
            );
          })}
        </div>
      </section>

      {/* 6. Call To Action */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-[#0F172A]/88 dark:bg-[#1E293B]/65 backdrop-blur-2xl border border-white/15 shadow-2xl text-white p-10 sm:p-14 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="space-y-2.5 max-w-2xl">
            <h2
              className="text-2xl sm:text-3xl font-display font-bold tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Your Next Innovation Journey Starts Here.
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Discover opportunities, connect with innovators and bring your ideas to life with ANEXA.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Button variant="primary" size="lg" onClick={() => onNavigate('explore')}>
              Explore Hackathons
              <ArrowRight className="w-4 h-4" />
            </Button>
            <Button
              variant="secondary"
              size="lg"
              className="!bg-transparent !border-white/25 !text-white hover:!bg-white/10"
              onClick={() => onNavigate('login')}
            >
              Login to ANEXA
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function ExploreHackathonsPage({
  onSelectHackathon,
}: {
  onSelectHackathon: (id: string) => void;
}) {
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [facets, setFacets] = useState<{ domains: string[]; tracks: string[]; locations: string[] }>({
    domains: [],
    tracks: [],
    locations: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [mode, setMode] = useState<'all' | 'online' | 'hybrid' | 'in_person'>('all');
  const [status, setStatus] = useState('all');
  const [domain, setDomain] = useState('all');
  const [tech, setTech] = useState('all');
  const [location, setLocation] = useState('all');
  const [prize, setPrize] = useState('all');
  const [deadline, setDeadline] = useState('all');
  const [sort, setSort] = useState('relevant');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  const fetchHackathons = useCallback(() => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (mode !== 'all') params.set('mode', mode);
    if (status !== 'all') params.set('status', status);
    if (domain !== 'all') params.set('domain', domain);
    if (tech !== 'all') params.set('tech', tech);
    if (location !== 'all') params.set('location', location);
    if (prize !== 'all') params.set('prize', prize);
    if (deadline !== 'all') params.set('deadline', deadline);
    if (sort) params.set('sort', sort);
    params.set('page', String(page));
    params.set('limit', '9');

    apiRequest<PublicHackathonsResponse>(`/public/hackathons?${params.toString()}`)
      .then((res) => {
        setHackathons(res.hackathons || []);
        setTotal(res.total ?? (res.hackathons?.length || 0));
        setTotalPages(res.totalPages || 1);
        if (res.facets) setFacets(res.facets);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to fetch hackathons right now.');
        setHackathons([]);
      })
      .finally(() => setLoading(false));
  }, [debouncedQuery, mode, status, domain, tech, location, prize, deadline, sort, page]);

  useEffect(() => {
    fetchHackathons();
  }, [fetchHackathons]);

  const hasActiveFilters =
    Boolean(query.trim()) ||
    mode !== 'all' ||
    status !== 'all' ||
    domain !== 'all' ||
    tech !== 'all' ||
    location !== 'all' ||
    prize !== 'all' ||
    deadline !== 'all' ||
    sort !== 'relevant';

  const clearFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setMode('all');
    setStatus('all');
    setDomain('all');
    setTech('all');
    setLocation('all');
    setPrize('all');
    setDeadline('all');
    setSort('relevant');
    setPage(1);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Explore Hackathons
          </h1>
          <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
            Discover published hackathons across participating universities, colleges, and organizations.
          </p>
        </div>
        {!loading && !error && (
          <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] tabular-nums">
            Showing {hackathons.length} of {total} hackathon{total === 1 ? '' : 's'}
          </p>
        )}
      </div>

      <Surface className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
          <div className="relative flex-1 lg:max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, organization, domain, or technology..."
              aria-label="Search hackathons"
              className="w-full pl-10 pr-3.5 py-2 text-sm rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#64748B]/75 focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
            />
          </div>

          <SegmentedTabs
            value={mode}
            onChange={(val) => {
              setMode(val);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All Modes' },
              { value: 'online', label: 'Online' },
              { value: 'hybrid', label: 'Hybrid' },
              { value: 'in_person', label: 'Offline' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 pt-2 border-t glass-divider">
          <Select
            label="Event Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Statuses</option>
            <option value="registration_open">Registration Open</option>
            <option value="coming_soon">Coming Soon</option>
            <option value="ongoing">Ongoing</option>
            <option value="registration_closed">Registration Closed</option>
            <option value="completed">Completed</option>
          </Select>

          <Select
            label="Domain"
            value={domain}
            onChange={(e) => {
              setDomain(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Domains</option>
            {facets.domains.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>

          <Select
            label="Technology / Track"
            value={tech}
            onChange={(e) => {
              setTech(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Tracks</option>
            {facets.tracks.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>

          <Select
            label="Location"
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Locations</option>
            {facets.locations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </Select>

          <Select
            label="Deadline & Prize"
            value={deadline !== 'all' ? `dl:${deadline}` : prize !== 'all' ? `pr:${prize}` : 'all'}
            onChange={(e) => {
              const v = e.target.value;
              if (v.startsWith('dl:')) {
                setDeadline(v.slice(3));
                setPrize('all');
              } else if (v.startsWith('pr:')) {
                setPrize(v.slice(3));
                setDeadline('all');
              } else {
                setDeadline('all');
                setPrize('all');
              }
              setPage(1);
            }}
          >
            <option value="all">Any Deadline / Prize</option>
            <option value="dl:7d">Closing in 7 days</option>
            <option value="dl:30d">Closing in 30 days</option>
            <option value="dl:open">Registration still open</option>
            <option value="pr:cash">Cash prizes</option>
            <option value="pr:grants">Grants &amp; cloud credits</option>
            <option value="pr:career">Interview opportunities</option>
          </Select>

          <Select
            label="Sort By"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="relevant">Most Relevant</option>
            <option value="deadline">Registration Closing Soon</option>
            <option value="upcoming">Upcoming Events</option>
            <option value="recent">Recently Published</option>
          </Select>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-end">
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Filters
            </Button>
          </div>
        )}
      </Surface>

      {loading ? (
        <SkeletonRows count={6} />
      ) : error ? (
        <Surface className="p-10 text-center space-y-3">
          <p className="text-sm font-medium text-[#DC2626] dark:text-[#FCA5A5]">{error}</p>
          <Button variant="secondary" size="sm" onClick={fetchHackathons}>
            Retry
          </Button>
        </Surface>
      ) : hackathons.length === 0 ? (
        <EmptyState
          title="No hackathons match your filters"
          description="Try broadening your search terms or clearing active filters to see all available public hackathons."
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {hackathons.map((hk) => (
              <HackathonPublicCard
                key={hk.id}
                hk={hk}
                onViewDetails={onSelectHackathon}
                onRegister={onSelectHackathon}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t glass-divider">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                <ChevronLeft className="w-4 h-4" />
                Previous
              </Button>
              <span className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] tabular-nums">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function HackathonDetailPage({
  hackathonId,
  onBack,
  onNavigate,
}: {
  hackathonId: string;
  onBack: () => void;
  onNavigate: (next: PublicPage) => void;
}) {
  const { isAuthenticated } = useAuth();
  const { notify } = useToast();
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [loading, setLoading] = useState(true);
  const [institution, setInstitution] = useState('');
  const [trackPref, setTrackPref] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ hackathon: Hackathon; rounds: Round[] }>(`/public/hackathons/${hackathonId}`)
      .then((res) => {
        setHackathon(res.hackathon);
        setRounds(res.rounds);
        setTrackPref(res.hackathon.tracks[0] || '');
      })
      .catch(() => setHackathon(null))
      .finally(() => setLoading(false));
  }, [hackathonId]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onNavigate('login');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/registrations', {
        method: 'POST',
        body: JSON.stringify({
          hackathonId,
          institution: institution.trim() || 'Independent Participant',
          trackPreference: trackPref,
        }),
      });
      notify('Registration confirmed', 'You are registered and can now join a team inside your workspace.', 'success');
    } catch (err) {
      notify('Registration notice', err instanceof Error ? err.message : 'Unable to register', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <SkeletonRows count={6} />
      </div>
    );
  }
  if (!hackathon) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <EmptyState
          title="Hackathon not found"
          description="This event may be unpublished, private, or no longer available."
          action={
            <Button variant="secondary" onClick={onBack}>
              Back to Explore Hackathons
            </Button>
          }
        />
      </div>
    );
  }

  const st = registrationStatusMeta(hackathon.registrationStatus, hackathon.status);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
        Back to Explore Hackathons
      </button>

      <div className="rounded-2xl overflow-hidden glass-panel">
        <SafeBanner src={hackathon.bannerUrl} alt={hackathon.title} className="w-full h-64 sm:h-80" />
        <div className="p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MetaLine
              items={[
                hackathon.organizationName,
                hackathon.domain || hackathon.tracks[0],
                formatModeLabel(hackathon.mode),
                `${hackathon.minTeamSize}–${hackathon.maxTeamSize} members`,
                `${hackathon.registrationCount || 0} registered`,
              ]}
            />
            <span className={`text-xs font-semibold whitespace-nowrap ${st.color}`}>{st.label}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            {hackathon.title}
          </h1>
          <p className="text-sm text-[#475569] dark:text-[#94A3B8] max-w-3xl leading-relaxed">
            {hackathon.description}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-6">
          <Surface className="p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Problem Statements</h2>
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {hackathon.problemStatements.map((ps) => (
                <div key={ps.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <MetaLine items={[ps.track]} />
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{ps.title}</h3>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">{ps.description}</p>
                </div>
              ))}
            </div>
          </Surface>

          <Surface className="p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Competition Rounds</h2>
            {rounds.length === 0 ? (
              <p className="text-xs text-[#475569] dark:text-[#94A3B8]">Round schedule will be announced shortly.</p>
            ) : (
              <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
                {rounds.map((r) => (
                  <div key={r.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.name}</h3>
                      <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{r.description}</p>
                    </div>
                    <StatusText status={r.status} />
                  </div>
                ))}
              </div>
            )}
          </Surface>

          <Surface className="p-6 space-y-4">
            <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Judging Rubric</h2>
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {hackathon.judgingCriteria.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{c.name}</p>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{c.description}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums">
                    {c.weight}%
                  </span>
                </div>
              ))}
            </div>
          </Surface>

          <Surface className="p-6 space-y-3">
            <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Rules &amp; Eligibility</h2>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Eligibility:</strong> {hackathon.eligibility}
            </p>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              <strong className="text-[#0F172A] dark:text-[#F8FAFC]">Rules:</strong> {hackathon.rules}
            </p>
          </Surface>
        </div>

        <Surface className="p-6 space-y-5 sticky top-20">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8]">
              <Trophy className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Prize Pool</span>
            </div>
            <p className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">{hackathon.prizePool}</p>
          </div>

          <div className="space-y-2 text-xs text-[#475569] dark:text-[#94A3B8] border-t glass-divider pt-4 tabular-nums">
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Event: {formatShortDate(hackathon.startDate)} – {formatShortDate(hackathon.endDate)}</span>
            </div>
            <div className="flex items-center gap-2">
              <ClockIcon />
              <span>Registration deadline: {formatShortDate(hackathon.registrationDeadline)}</span>
            </div>
            {hackathon.location && (
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{hackathon.location}</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Video className="w-3.5 h-3.5 shrink-0" />
              <span>Conferencing: {hackathon.meetingProvider === 'jitsi' ? 'Jitsi Meet' : 'Google Meet'}</span>
            </div>
            {hackathon.organizationWebsite && (
              <a
                href={hackathon.organizationWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-[#2563EB] dark:text-[#60A5FA] hover:underline"
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{hackathon.organizationName}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            )}
          </div>

          {st.canRegister ? (
            <form onSubmit={handleRegister} className="space-y-3 border-t glass-divider pt-4">
              {isAuthenticated && (
                <>
                  <Input
                    label="Institution or Company"
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="e.g., Horizon Institute of Technology"
                    required
                  />
                  <Select label="Preferred Track" value={trackPref} onChange={(e) => setTrackPref(e.target.value)}>
                    {hackathon.tracks.map((tr) => (
                      <option key={tr} value={tr}>
                        {tr}
                      </option>
                    ))}
                  </Select>
                </>
              )}
              <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
                {isAuthenticated ? (submitting ? 'Submitting...' : 'Confirm Registration') : 'Login to Register'}
              </Button>
              {!isAuthenticated && (
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] text-center">
                  Uses the standard ANEXA role-selection login flow.
                </p>
              )}
            </form>
          ) : (
            <div className="border-t glass-divider pt-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5 text-[#64748B]" />
                <span className={st.color}>{st.label}</span>
              </div>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                {st.key === 'completed'
                  ? 'This hackathon has concluded. Registrations are no longer accepted.'
                  : st.key === 'ongoing'
                  ? 'This event is currently in progress and registration is closed.'
                  : st.key === 'coming_soon'
                  ? 'Registrations have not opened yet. Check back closer to the opening date.'
                  : 'The registration deadline for this hackathon has passed.'}
              </p>
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}

function ClockIcon() {
  return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
}

export function LegalPage({ kind, onBack }: { kind: 'privacy' | 'terms'; onBack: () => void }) {
  const isPrivacy = kind === 'privacy';
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
        Back to Home
      </button>

      <div className="space-y-2">
        <h1 className="text-3xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          {isPrivacy ? 'Privacy Policy' : 'Terms & Conditions'}
        </h1>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          Last updated: December 2026
        </p>
      </div>

      <Surface className="p-6 sm:p-8 space-y-5 text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
        {isPrivacy ? (
          <>
            <section className="space-y-1.5">
              <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">1. Data Isolation</h2>
              <p>Each participating organization operates inside an isolated ANEXA workspace. Private event details, draft hackathons, participant emails, and internal evaluation records are restricted strictly to authorized roles.</p>
            </section>
            <section className="space-y-1.5">
              <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">2. Public Discovery &amp; Certificates</h2>
              <p>Public listings display only hackathons approved for public visibility. Certificate verification reveals only authorized credential fields (recipient name, award title, hackathon, issuing organization, issue date, and status) and never exposes private email addresses or account identifiers.</p>
            </section>
            <section className="space-y-1.5">
              <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">3. Contact &amp; Inquiries</h2>
              <p>Information submitted through the ANEXA contact form is stored securely solely to respond to onboarding or platform inquiries.</p>
            </section>
          </>
        ) : (
          <>
            <section className="space-y-1.5">
              <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">1. Authorized Access</h2>
              <p>Users access ANEXA exclusively through their authorized role. Selecting a role on the sign-in screen does not grant elevated privileges; all permissions are enforced on the server.</p>
            </section>
            <section className="space-y-1.5">
              <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">2. Event Rules &amp; Integrity</h2>
              <p>Participants, teams, mentors, judges, organizers, and sponsors must follow each host organization&apos;s published rules, conflict-of-interest policies, and submission deadlines.</p>
            </section>
            <section className="space-y-1.5">
              <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">3. Certificates &amp; Misuse</h2>
              <p>Issued digital certificates remain subject to revocation by the issuing organization for verified policy violations. Misrepresenting a certificate ID or credential status is prohibited.</p>
            </section>
          </>
        )}
      </Surface>
    </div>
  );
}

export function FeaturesAndOrgsPage({ mode }: { mode: 'features' | 'organizations' | 'about' }) {
  const heading =
    mode === 'features'
      ? 'Platform capabilities engineered for real events'
      : mode === 'organizations'
      ? 'Independent workspaces for colleges, universities, and companies'
      : 'Why ANEXA exists';
  const sub =
    mode === 'features'
      ? 'Every workflow integrates directly with tenant permissions, real-time notifications, and audit history.'
      : mode === 'organizations'
      ? 'Multi-tenant isolation ensures every organization manages its own events, judges, submissions, and analytics.'
      : 'Hackathons deserve focused operational software rather than six disconnected consumer tools stitched together.';

  const items = [
    { icon: ShieldCheck, title: 'Multi-Tenant Isolation', desc: 'Every database record and API route verifies organization membership and user role on the server.' },
    { icon: BarChart3, title: 'Live Command Center', desc: 'Socket.IO broadcasts queue updates, judge availability, technical issues, and meeting states in real time.' },
    { icon: Bot, title: 'Grounded AI Assistance', desc: 'Server-side Gemini integration powers event Q&A, consent-based team matching, and editable judge summaries.' },
    { icon: Video, title: 'Unified Virtual Rooms', desc: 'Launch Jitsi Meet or Google Meet directly alongside team chat, shared resources, and submission versioning.' },
    { icon: Users, title: 'Conflict-Aware Judging', desc: 'Smart allocation balances judge workloads by track expertise while refusing declared conflicts of interest.' },
    { icon: Award, title: 'Verifiable Passports', desc: 'Issue digital certificates with unique verification codes and privacy-safe public QR pages.' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">
      <div className="max-w-2xl space-y-3">
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          {heading}
        </h1>
        <p className="text-base text-[#475569] dark:text-[#94A3B8] leading-relaxed">{sub}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Surface key={item.title} className="p-6 space-y-3">
              <Icon className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
              <h2 className="text-base font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{item.title}</h2>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">{item.desc}</p>
            </Surface>
          );
        })}
      </div>

      {mode === 'organizations' && (
        <Surface className="p-8 space-y-4">
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Role-based access across all workspace portals
          </h2>
          <p className="text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed max-w-3xl">
            Super Admin, Organization Owner, Organization Admin, Event Organizer, Unified Participant (with Team Leader &amp; Mentor capabilities), Judge, and Sponsor permissions are enforced server-side on every REST endpoint.
          </p>
          <ul className="space-y-2 text-sm text-[#0F172A] dark:text-[#F8FAFC]">
            {[
              'Isolated workspaces for each university, college, or company',
              'Audit logs for approvals, overrides, and integrity reviews',
              'Weighted rubrics with conflict-of-interest validation',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#14B8A6] shrink-0 mt-0.5" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </Surface>
      )}
    </div>
  );
}

export function ContactPage() {
  const { notify } = useToast();
  const [form, setForm] = useState({ name: '', email: '', organization: '', topic: 'University Onboarding', message: '' });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await apiRequest('/public/contact', { method: 'POST', body: JSON.stringify(form) });
      setSent(true);
      notify('Inquiry received', 'Our team will follow up using the email provided.', 'success');
    } catch (err) {
      notify('Could not send message', err instanceof Error ? err.message : 'Please check your entries.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">Contact ANEXA</h1>
        <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
          Questions about onboarding your university department, corporate engineering program, or hybrid event setup? Send us a note.
        </p>
      </div>

      <Surface className="p-6 sm:p-8">
        {sent ? (
          <div className="py-8 text-center space-y-3">
            <h2 className="text-lg font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Thank you — your message was saved.</h2>
            <p className="text-sm text-[#475569] dark:text-[#94A3B8]">We recorded your inquiry in our backend queue.</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSent(false);
                setForm({ name: '', email: '', organization: '', topic: 'University Onboarding', message: '' });
              }}
            >
              Send another inquiry
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Full Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input label="Work or Academic Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Organization" value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} />
              <Select label="Topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })}>
                <option>University Onboarding</option>
                <option>Enterprise Challenge</option>
                <option>Custom Integrations</option>
                <option>Security &amp; Isolation</option>
              </Select>
            </div>
            <Textarea label="Message" rows={5} required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
            <Button type="submit" variant="primary" disabled={sending}>
              {sending ? 'Sending...' : 'Send Inquiry'}
            </Button>
          </form>
        )}
      </Surface>
    </div>
  );
}
