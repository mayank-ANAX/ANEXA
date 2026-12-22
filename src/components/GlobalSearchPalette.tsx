import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Building2,
  Compass,
  FileCode2,
  FolderKanban,
  Loader2,
  Search,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

interface SearchResultItem {
  id: string;
  type: 'hackathon' | 'team' | 'submission' | 'certificate' | 'organization';
  title: string;
  subtitle: string;
  targetTab?: string;
}

interface SearchResponse {
  query: string;
  results: {
    hackathons: SearchResultItem[];
    teams: SearchResultItem[];
    submissions: SearchResultItem[];
    certificates: SearchResultItem[];
    organizations: SearchResultItem[];
  };
}

export function GlobalSearchPalette({
  open,
  onClose,
  navItems,
  onNavigateTab,
  onSelectHackathon,
}: {
  open: boolean;
  onClose: () => void;
  navItems: { id: string; label: string }[];
  onNavigateTab: (tabId: string) => void;
  onSelectHackathon?: (hackathonId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<SearchResponse['results'] | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setError('');
      setResults(null);
      setActiveIndex(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 30);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      setError('');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const res = await apiRequest<SearchResponse>(
          `/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        setResults(res.results);
        setActiveIndex(0);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Unable to search right now.');
          setResults(null);
        }
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const matchedNav = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return navItems.slice(0, 7);
    return navItems.filter((n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)).slice(0, 6);
  }, [navItems, query]);

  const flatEntries = useMemo(() => {
    const items: {
      key: string;
      group: string;
      title: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
      action: () => void;
    }[] = [];

    for (const n of matchedNav) {
      items.push({
        key: `nav:${n.id}`,
        group: 'Navigation',
        title: n.label,
        subtitle: 'Jump to module',
        icon: Compass,
        action: () => {
          onNavigateTab(n.id);
          onClose();
        },
      });
    }

    if (results) {
      for (const h of results.hackathons) {
        items.push({
          key: `hk:${h.id}`,
          group: 'Hackathons',
          title: h.title,
          subtitle: h.subtitle,
          icon: FolderKanban,
          action: () => {
            if (onSelectHackathon) {
              onSelectHackathon(h.id);
            } else if (h.targetTab) {
              onNavigateTab(h.targetTab);
            }
            onClose();
          },
        });
      }
      for (const t of results.teams) {
        items.push({
          key: `tm:${t.id}`,
          group: 'Teams',
          title: t.title,
          subtitle: t.subtitle,
          icon: Users,
          action: () => {
            if (t.targetTab) onNavigateTab(t.targetTab);
            onClose();
          },
        });
      }
      for (const s of results.submissions) {
        items.push({
          key: `sub:${s.id}`,
          group: 'Submissions',
          title: s.title,
          subtitle: s.subtitle,
          icon: FileCode2,
          action: () => {
            if (s.targetTab) onNavigateTab(s.targetTab);
            onClose();
          },
        });
      }
      for (const c of results.certificates) {
        items.push({
          key: `cert:${c.id}`,
          group: 'Certificates',
          title: c.title,
          subtitle: c.subtitle,
          icon: Award,
          action: () => {
            if (c.targetTab) onNavigateTab(c.targetTab);
            onClose();
          },
        });
      }
      for (const o of results.organizations) {
        items.push({
          key: `org:${o.id}`,
          group: 'Organizations',
          title: o.title,
          subtitle: o.subtitle,
          icon: Building2,
          action: () => {
            if (o.targetTab) onNavigateTab(o.targetTab);
            onClose();
          },
        });
      }
    }

    return items;
  }, [matchedNav, results, onNavigateTab, onSelectHackathon, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (flatEntries.length ? (prev + 1) % flatEntries.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          flatEntries.length ? (prev - 1 + flatEntries.length) % flatEntries.length : 0
        );
      } else if (e.key === 'Enter' && flatEntries[activeIndex]) {
        e.preventDefault();
        flatEntries[activeIndex].action();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, flatEntries, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-[#060A14]/50 dark:bg-[#020617]/70 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global workspace search"
        className="w-full max-w-xl glass-panel-strong rounded-2xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b glass-divider">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search hackathons, teams, submissions, or jump to a section..."
            aria-label="Search query"
            className="flex-1 bg-transparent text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 text-[#2563EB] animate-spin shrink-0" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 rounded-lg text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2 hs-scrollbar" role="listbox">
          {error && (
            <p className="px-3 py-4 text-xs text-center text-[#DC2626] dark:text-[#FCA5A5]">
              {error}
            </p>
          )}

          {!error && flatEntries.length === 0 && !loading && (
            <p className="px-3 py-8 text-xs text-center text-[#64748B] dark:text-[#94A3B8]">
              No matching records or modules found for &ldquo;{query.trim()}&rdquo;.
            </p>
          )}

          {!error &&
            flatEntries.map((item, idx) => {
              const Icon = item.icon;
              const prevGroup = idx > 0 ? flatEntries[idx - 1].group : '';
              const showHeader = item.group !== prevGroup;
              const isSelected = idx === activeIndex;
              return (
                <React.Fragment key={item.key}>
                  {showHeader && (
                    <p className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      {item.group}
                    </p>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.action}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#2563EB]/12 text-[#0F172A] dark:text-[#F8FAFC]'
                        : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{item.title}</p>
                        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                  </button>
                </React.Fragment>
              );
            })}
        </div>

        <div className="px-4 py-2.5 border-t glass-divider flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
          <span>Results are strictly scoped to your active role &amp; organization.</span>
          <span className="hidden sm:inline font-mono">↑↓ Navigate · ↵ Open · Esc Close</span>
        </div>
      </div>
    </div>
  );
}
