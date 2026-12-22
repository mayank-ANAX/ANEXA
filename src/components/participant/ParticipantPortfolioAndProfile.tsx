import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  Check,
  Code2,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderGit2,
  Globe,
  KeyRound,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate, roleLabel } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { Certificate, CodingChallenge, NotificationItem } from '../../types';
import {
  Button,
  EmptyState,
  Input,
  MetaLine,
  MetricBlock,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import { EventRoleTag, ProgressBar, safeHref, type MyHackathonSummary } from './participantTypes';

// =========================================================
// 1. AI PARTICIPANT ASSISTANT (AUTHORIZED SCOPE ONLY)
// =========================================================
interface AssistantMsg {
  role: 'user' | 'assistant';
  content: string;
}

const STARTER_PROMPTS = [
  'Summarize my upcoming deadlines and pending round deliverables.',
  'What are the rules, eligibility criteria, and judging weights?',
  'Check my team status, project progress, and any released feedback.',
  'Suggest concrete next steps to prepare for our next submission.',
];

export function ParticipantAIAssistantPage({
  hackathons,
  defaultHackathonId,
}: {
  hackathons: MyHackathonSummary[];
  defaultHackathonId?: string;
}) {
  const [scopeId, setScopeId] = useState<string>(defaultHackathonId || '');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<AssistantMsg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ configured: boolean }>('/participant/ai/status')
      .then((res) => setConfigured(res.configured))
      .catch(() => setConfigured(false));
  }, []);

  useEffect(() => {
    if (defaultHackathonId && !scopeId) setScopeId(defaultHackathonId);
  }, [defaultHackathonId, scopeId]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setError('');
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, content: q }];
    setMessages(nextHistory);
    setBusy(true);
    try {
      const res = await apiRequest<{ answer: string }>('/participant/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          hackathonId: scopeId || undefined,
          history: messages,
        }),
      });
      setMessages([...nextHistory, { role: 'assistant', content: res.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
            AI Participant Assistant
          </h2>
          <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
            Answers strictly from your registered hackathons, released round instructions, team milestones, and public resources.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <Select
            label="Hackathon Scope"
            value={scopeId}
            onChange={(e) => setScopeId(e.target.value)}
          >
            <option value="">All My Registered Hackathons</option>
            {hackathons.map((h) => (
              <option key={h.hackathonId} value={h.hackathonId}>
                {h.title} ({h.eventRole === 'team_leader' ? 'Team Leader' : 'Participant'})
              </option>
            ))}
          </Select>
        </div>
      </div>

      {configured === false && (
        <div className="p-4 rounded-2xl bg-[#F59E0B]/12 border border-[#F59E0B]/30 text-xs text-[#B45309] dark:text-[#FCD34D]">
          Gemini AI is not configured in this environment yet. You can still browse all rules, rounds, and resources inside each Event Workspace.
        </div>
      )}

      <Surface className="flex flex-col h-[560px] overflow-hidden">
        <div className="px-5 py-3.5 border-b glass-divider flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-[#172033] dark:text-[#F8FAFC]">
            {scopeId
              ? hackathons.find((h) => h.hackathonId === scopeId)?.title || 'Selected Hackathon'
              : 'All Authorized Hackathons'}
          </p>
          {messages.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => setMessages([])}>
              Clear Chat
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 hs-scrollbar">
          {messages.length === 0 && (
            <div className="space-y-4">
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                Ask about deadlines, rules, eligibility, project milestones, mentor feedback, or submission readiness. Unreleased rounds, confidential judge notes, and other teams&apos; private data are never exposed.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void send(p)}
                    className="text-left p-3.5 rounded-2xl glass-subtle glass-card-hover text-xs text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'glass-btn-primary text-white'
                    : 'glass-subtle text-[#0F172A] dark:text-[#F1F5F9]'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}

          {busy && (
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Reviewing your authorized hackathon snapshot...
            </p>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#F97373]/12 border border-[#F97373]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="p-4 border-t glass-divider flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about deadlines, deliverables, team milestones, or rules..."
            className="flex-1 px-3.5 py-2.5 text-xs rounded-xl glass-input text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
          />
          <Button type="submit" variant="primary" size="sm" disabled={busy || !input.trim()}>
            <Send className="w-3.5 h-3.5" />
            Ask
          </Button>
        </form>
      </Surface>
    </div>
  );
}

// =========================================================
// 2. CODING CHALLENGES (PRESERVED FEATURE)
// =========================================================
export function ParticipantCodingPage() {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [sandboxConfigured, setSandboxConfigured] = useState(false);
  const [challenges, setChallenges] = useState<CodingChallenge[]>([]);
  const [selected, setSelected] = useState<CodingChallenge | null>(null);
  const [codeLang, setCodeLang] = useState('TypeScript');
  const [codeDraft, setCodeDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ sandboxConfigured: boolean; challenges: CodingChallenge[] }>('/coding/challenges');
      setSandboxConfigured(res.sandboxConfigured);
      setChallenges(res.challenges);
      if (res.challenges.length > 0) {
        setSelected((prev) => {
          const next = prev ? res.challenges.find((c) => c.id === prev.id) || res.challenges[0] : res.challenges[0];
          if (!prev) {
            setCodeDraft(next.starterCode);
            setCodeLang(next.languageOptions[0] || 'TypeScript');
          }
          return next;
        });
      }
    } catch (err) {
      notify('Coding challenges error', err instanceof Error ? err.message : 'Unable to load challenges.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-2">
          <Code2 className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
          Coding Challenges
        </h2>
        <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
          {sandboxConfigured
            ? 'Isolated sandbox execution service connected.'
            : 'Draft mode active: untrusted code is never executed on the main API server. Save your attempts and compare against sample cases.'}
        </p>
      </div>

      {challenges.length === 0 ? (
        <EmptyState title="No coding challenges assigned" description="Organizers will publish technical assessment prompts here when available." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-2.5">
            {challenges.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setSelected(ch);
                  setCodeDraft(ch.starterCode);
                  setCodeLang(ch.languageOptions[0] || 'TypeScript');
                }}
                className={`w-full text-left p-4 rounded-2xl glass-card-hover cursor-pointer ${
                  selected?.id === ch.id ? 'glass-card-selected' : 'glass-panel'
                }`}
              >
                <p className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{ch.title}</p>
                <MetaLine items={[ch.difficulty, `${ch.timeLimitMinutes} min`]} />
              </button>
            ))}
          </div>

          {selected && (
            <Surface className="lg:col-span-8 p-5 space-y-4">
              <div className="space-y-1">
                <MetaLine items={[selected.difficulty, `${selected.timeLimitMinutes} min limit`]} />
                <h3 className="text-base font-display font-bold text-[#172033] dark:text-[#F8FAFC]">{selected.title}</h3>
                <p className="text-xs text-[#667085] dark:text-[#94A3B8] leading-relaxed">{selected.prompt}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Select value={codeLang} onChange={(e) => setCodeLang(e.target.value)} className="w-40">
                  {selected.languageOptions.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </Select>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      const res = await apiRequest<{ attempt: { executionNote: string } }>('/coding/attempts', {
                        method: 'POST',
                        body: JSON.stringify({ challengeId: selected.id, language: codeLang, code: codeDraft }),
                      });
                      notify('Attempt recorded', res.attempt.executionNote, 'success');
                    } catch (err) {
                      notify('Save failed', err instanceof Error ? err.message : 'Could not save attempt.', 'error');
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  {saving ? 'Saving...' : 'Save Attempt'}
                </Button>
              </div>
              <textarea
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value)}
                rows={12}
                spellCheck={false}
                className="w-full p-4 rounded-xl bg-[#0B1120] text-[#F8FAFC] font-mono text-xs leading-relaxed border border-[#26354B] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/40"
              />
              <div className="space-y-1.5 text-xs">
                <p className="font-semibold text-[#172033] dark:text-[#F8FAFC]">Sample Test Cases</p>
                {selected.testCases.map((tc) => (
                  <div key={tc.id} className="p-2.5 rounded-xl glass-subtle font-mono text-[11px] text-[#667085] dark:text-[#94A3B8]">
                    Input: {tc.input} → Expected: {tc.expectedOutput}
                  </div>
                ))}
              </div>
            </Surface>
          )}
        </div>
      )}
    </div>
  );
}

// =========================================================
// 3. PERSONAL PROJECT PORTFOLIO
// =========================================================
interface PortfolioProject {
  id: string;
  hackathonId: string;
  hackathonTitle: string;
  teamId: string;
  teamName: string;
  teamStatus: string;
  title: string;
  description: string;
  domain: string;
  techStack: string[];
  githubUrl: string;
  demoUrl: string;
  docsUrl: string;
  presentationUrl: string;
  progressPct: number;
  updatedAt: string;
  awards: string[];
  isPublic: boolean;
}

interface PortfolioPassport {
  id: string;
  userId: string;
  verifiedEvents: number;
  bio: string;
  badges: string[];
  publicSlug: string;
  showEmailPublicly: boolean;
  showEducationPublicly?: boolean;
  showLinksPublicly?: boolean;
  publicProjectIds?: string[];
}

export function ParticipantPortfolioPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [passport, setPassport] = useState<PortfolioPassport | null>(null);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [bioDraft, setBioDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ passport: PortfolioPassport; projects: PortfolioProject[] }>('/participant/portfolio');
      setPassport(res.passport);
      setProjects(res.projects);
      setBioDraft(res.passport.bio || '');
    } catch (err) {
      notify('Portfolio error', err instanceof Error ? err.message : 'Unable to load portfolio.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const updatePassport = async (patch: Partial<PortfolioPassport>) => {
    setSaving(true);
    try {
      const res = await apiRequest<{ passport: PortfolioPassport }>('/participant/portfolio', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setPassport(res.passport);
      const pubIds = new Set(res.passport.publicProjectIds || []);
      setProjects((prev) => prev.map((p) => ({ ...p, isPublic: pubIds.has(p.id) })));
      notify('Portfolio updated', 'Visibility and bio preferences saved.', 'success');
    } catch (err) {
      notify('Update failed', err instanceof Error ? err.message : 'Could not update portfolio.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !passport) return <SkeletonRows count={4} />;

  const publicCount = projects.filter((p) => p.isPublic).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-2">
            <FolderGit2 className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
            Project Portfolio
          </h2>
          <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
            Showcase projects you built across hackathons and control which items are visible publicly.
          </p>
        </div>
        <div className="text-xs glass-subtle rounded-xl px-3.5 py-2 flex items-center gap-2">
          <Globe className="w-3.5 h-3.5 text-[#0D9488] dark:text-[#2DD4BF]" />
          <span className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">/passport/{passport.publicSlug}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricBlock label="Portfolio Projects" value={projects.length} />
        <MetricBlock label="Publicly Visible" value={publicCount} />
        <MetricBlock label="Verified Events" value={passport.verifiedEvents} />
        <MetricBlock label="Badges Earned" value={passport.badges.length} />
      </div>

      <Surface className="p-5 space-y-4">
        <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">
          Builder Bio & Public Privacy Controls
        </h3>
        <Textarea
          label={`Portfolio Bio (${user?.name || 'Builder'})`}
          rows={3}
          value={bioDraft}
          onChange={(e) => setBioDraft(e.target.value)}
          placeholder="Highlight your focus areas, favorite stacks, and hackathon outcomes..."
        />
        <div className="flex flex-wrap gap-5 text-xs text-[#172033] dark:text-[#F1F5F9]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(passport.showEducationPublicly)}
              onChange={(e) => void updatePassport({ showEducationPublicly: e.target.checked })}
            />
            Show college & education publicly
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(passport.showLinksPublicly)}
              onChange={(e) => void updatePassport({ showLinksPublicly: e.target.checked })}
            />
            Show GitHub / LinkedIn links publicly
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(passport.showEmailPublicly)}
              onChange={(e) => void updatePassport({ showEmailPublicly: e.target.checked })}
            />
            Show contact email publicly
          </label>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" size="sm" disabled={saving} onClick={() => void updatePassport({ bio: bioDraft })}>
            {saving ? 'Saving...' : 'Save Bio'}
          </Button>
        </div>
      </Surface>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects in your portfolio yet"
          description="Join or create a team inside any hackathon workspace to start building a project."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {projects.map((p) => {
            const gh = safeHref(p.githubUrl);
            const demo = safeHref(p.demoUrl);
            const docs = safeHref(p.docsUrl);
            return (
              <Surface key={p.id} className="p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <MetaLine items={[p.hackathonTitle, p.teamName, p.domain || 'General']} />
                    <h4 className="text-base font-display font-bold text-[#172033] dark:text-[#F8FAFC] mt-0.5 truncate">
                      {p.title}
                    </h4>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const currentIds = new Set(projects.filter((x) => x.isPublic).map((x) => x.id));
                      if (p.isPublic) currentIds.delete(p.id);
                      else currentIds.add(p.id);
                      void updatePassport({ publicProjectIds: Array.from(currentIds) });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer shrink-0 ${
                      p.isPublic
                        ? 'bg-[#10B981]/12 text-[#047857] dark:text-[#6EE7B7] border-[#10B981]/30'
                        : 'glass-subtle text-[#475569] dark:text-[#94A3B8]'
                    }`}
                  >
                    {p.isPublic ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    {p.isPublic ? 'Public' : 'Private'}
                  </button>
                </div>

                <p className="text-xs text-[#667085] dark:text-[#94A3B8] leading-relaxed">
                  {p.description || 'Project summary is managed inside the team workspace.'}
                </p>

                {p.awards.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {p.awards.map((a) => (
                      <span
                        key={a}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FCD34D] border border-[#F59E0B]/30"
                      >
                        <Award className="w-3 h-3" />
                        {a}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    <span>Completion</span>
                    <span className="tabular-nums font-medium">{p.progressPct}%</span>
                  </div>
                  <ProgressBar value={p.progressPct} />
                </div>

                <div className="pt-2 border-t glass-divider flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#64748B] dark:text-[#94A3B8] truncate">
                    {p.techStack.join(' · ') || 'No stack listed'}
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    {gh && (
                      <a href={gh} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1">
                        GitHub <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {demo && (
                      <a href={demo} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1">
                        Demo <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {docs && (
                      <a href={docs} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1">
                        Docs <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =========================================================
// 4. ACHIEVEMENTS, CERTIFICATES & LEARNING
// =========================================================
interface AchievementsData {
  passport: { badges: string[]; verifiedEvents: number; bio: string };
  certificates: Certificate[];
  eventHistory: {
    hackathonId: string;
    title: string;
    organizationName: string;
    status: string;
    role: 'team_leader' | 'participant';
    teamName: string;
    teamStatus: string;
    registeredAt: string;
    endDate: string;
  }[];
  workshops: {
    id: string;
    title: string;
    hackathonTitle: string;
    type: string;
    startTime: string;
    speaker?: string;
    status: string;
  }[];
  learningResources: {
    id: string;
    title: string;
    description?: string;
    fileUrl?: string;
    category: string;
  }[];
}

export function ParticipantAchievementsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState<AchievementsData | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<AchievementsData>('/participant/achievements')
      .then(async (res) => {
        if (!active) return;
        setData(res);
        const qrs: Record<string, string> = {};
        for (const cert of res.certificates) {
          const url = `${window.location.origin}/?verify=${encodeURIComponent(cert.certificateCode)}`;
          qrs[cert.id] = await QRCode.toDataURL(url, { width: 140, margin: 1 });
        }
        if (active) setQrMap(qrs);
      })
      .catch((err) => {
        if (active) notify('Achievements error', err instanceof Error ? err.message : 'Unable to load achievements.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [notify]);

  if (loading || !data) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-2">
          <Award className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
          Achievements & Learning
        </h2>
        <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
          Verified certificates, earned badges, event participation record, workshops, and study guides.
        </p>
      </div>

      <Surface className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D9488] dark:text-[#2DD4BF]">
            <ShieldCheck className="w-4 h-4" />
            Verified Builder Passport
          </div>
          <h3 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">{user?.name}</h3>
          <div className="flex flex-wrap gap-2">
            {data.passport.badges.map((b) => (
              <span
                key={b}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium glass-subtle text-[#0F172A] dark:text-[#F1F5F9]"
              >
                {b}
              </span>
            ))}
          </div>
        </div>
        <div className="flex gap-6 text-center shrink-0">
          <div>
            <p className="text-2xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] tabular-nums">
              {data.certificates.length}
            </p>
            <p className="text-[11px] text-[#667085] dark:text-[#94A3B8]">Certificates</p>
          </div>
          <div>
            <p className="text-2xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] tabular-nums">
              {data.eventHistory.length}
            </p>
            <p className="text-[11px] text-[#667085] dark:text-[#94A3B8]">Hackathons</p>
          </div>
        </div>
      </Surface>

      {/* Certificates */}
      <div className="space-y-3">
        <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">
          Issued Certificates (QR Verified)
        </h3>
        {data.certificates.length === 0 ? (
          <EmptyState title="No certificates issued yet" description="Verified participation and winner certificates appear here once published by organizers." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.certificates.map((cert) => (
              <Surface key={cert.id} className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="font-mono text-xs text-[#2563EB] dark:text-[#93C5FD] tabular-nums">{cert.certificateCode}</p>
                  <h4 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{cert.awardTitle}</h4>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{cert.hackathonTitle}</p>
                  <MetaLine items={[cert.organizationName, formatShortDate(cert.issuedAt)]} />
                </div>
                {qrMap[cert.id] && (
                  <img
                    src={qrMap[cert.id]}
                    alt={`QR code for ${cert.certificateCode}`}
                    className="w-20 h-20 rounded-xl border border-[#E5E7EB] p-1 bg-white shrink-0"
                  />
                )}
              </Surface>
            ))}
          </div>
        )}
      </div>

      {/* Event History */}
      <Surface className="p-5 space-y-3">
        <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
          Participation History
        </h3>
        {data.eventHistory.length === 0 ? (
          <p className="text-xs text-[#667085] dark:text-[#94A3B8]">No hackathon history recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
            {data.eventHistory.map((ev) => (
              <div key={ev.hackathonId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">{ev.title}</span>
                    <EventRoleTag role={ev.role} />
                  </div>
                  <MetaLine
                    items={[
                      ev.organizationName,
                      ev.teamName ? `Team: ${ev.teamName}` : 'Solo registrant',
                      `Ends ${formatShortDate(ev.endDate)}`,
                    ]}
                  />
                </div>
                <StatusText status={ev.teamStatus || ev.status} />
              </div>
            ))}
          </div>
        )}
      </Surface>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
            Workshops & Speaker Sessions
          </h3>
          {data.workshops.length === 0 ? (
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">No workshops listed for your hackathons yet.</p>
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.workshops.map((w) => (
                <div key={w.id} className="py-2.5 text-xs space-y-0.5">
                  <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{w.title}</p>
                  <MetaLine items={[w.hackathonTitle, w.speaker || w.type, formatDateTime(w.startTime)]} />
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface className="p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            Learning Resources & Guides
          </h3>
          {data.learningResources.length === 0 ? (
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">No public learning guides published yet.</p>
          ) : (
            <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
              {data.learningResources.map((d) => {
                const href = safeHref(d.fileUrl);
                return (
                  <div key={d.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#172033] dark:text-[#F8FAFC]">{d.title}</p>
                      <p className="text-[#667085] dark:text-[#94A3B8]">{d.description || d.category}</p>
                    </div>
                    {href && (
                      <a href={href} target="_blank" rel="noreferrer" className="text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 inline-flex items-center gap-1">
                        Open <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}

// =========================================================
// 5. NOTIFICATIONS & PREFERENCES
// =========================================================
const PREF_LABELS: { key: string; label: string; desc: string }[] = [
  { key: 'team', label: 'Team Invitations & Updates', desc: 'Invites, join requests, and leadership transfers.' },
  { key: 'submissions', label: 'Submissions & Feedback', desc: 'Receipts, resubmissions, and released feedback.' },
  { key: 'rounds', label: 'Round Transitions', desc: 'New round openings and qualification updates.' },
  { key: 'mentor', label: 'Mentorship Sessions', desc: 'Confirmations, schedule updates, and mentor notes.' },
  { key: 'announcements', label: 'Announcements', desc: 'Official event-wide organizer updates.' },
  { key: 'deadlines', label: 'Deadline Reminders', desc: 'Upcoming registration and submission alerts.' },
  { key: 'certificates', label: 'Certificates & Awards', desc: 'Notifications when new certificates are issued.' },
  { key: 'support', label: 'Support Tickets', desc: 'Replies and resolutions from event organizers.' },
];

export function ParticipantNotificationsPage() {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[]; prefs: Record<string, boolean> }>('/participant/notifications');
      setItems(res.notifications);
      setPrefs(res.prefs || {});
    } catch (err) {
      notify('Notifications error', err instanceof Error ? err.message : 'Unable to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const togglePref = async (key: string, nextVal: boolean) => {
    const optimistic = { ...prefs, [key]: nextVal };
    setPrefs(optimistic);
    try {
      const res = await apiRequest<{ prefs: Record<string, boolean> }>('/participant/notification-prefs', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: nextVal }),
      });
      setPrefs(res.prefs || optimistic);
      notify('Preference saved', 'Notification settings updated.', 'success');
    } catch (err) {
      setPrefs(prefs);
      notify('Update failed', err instanceof Error ? err.message : 'Could not save preference.', 'error');
    }
  };

  if (loading) return <SkeletonRows count={4} />;

  const visible = items.filter((n) => (filter === 'unread' ? !n.read : true));
  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
            Notifications
          </h2>
          <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
            {unreadCount} unread alert{unreadCount === 1 ? '' : 's'} across your hackathons.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl glass-subtle p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-lg cursor-pointer ${filter === 'all' ? 'glass-btn-primary text-white font-medium' : 'text-[#475569] dark:text-[#94A3B8]'}`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1 rounded-lg cursor-pointer ${filter === 'unread' ? 'glass-btn-primary text-white font-medium' : 'text-[#475569] dark:text-[#94A3B8]'}`}
            >
              Unread ({unreadCount})
            </button>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={unreadCount === 0}
            onClick={async () => {
              await apiRequest('/participant/notifications/read-all', { method: 'POST' });
              setItems((prev) => prev.map((x) => ({ ...x, read: true })));
              notify('All caught up', 'Marked all notifications as read.', 'success');
            }}
          >
            <Check className="w-3.5 h-3.5" />
            Mark All Read
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Surface className="lg:col-span-8 divide-y divide-[#0F172A]/8 dark:divide-white/8">
          {visible.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#667085] dark:text-[#94A3B8]">
              {filter === 'unread' ? 'You have no unread notifications.' : 'No notifications yet.'}
            </div>
          ) : (
            visible.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-3 text-xs ${n.read ? 'opacity-75' : 'bg-[#3B82F6]/5'}`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.read && <span className="w-2 h-2 rounded-full bg-[#3B82F6] shrink-0" />}
                    <p className="font-semibold text-[#172033] dark:text-[#F8FAFC]">{n.title}</p>
                    <span className="px-1.5 py-0.5 rounded glass-subtle text-[10px] uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                      {n.category}
                    </span>
                  </div>
                  <p className="text-[#667085] dark:text-[#94A3B8] leading-relaxed">{n.body}</p>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.read && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await apiRequest(`/participant/notifications/${n.id}/read`, { method: 'PATCH' });
                      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                    }}
                  >
                    Mark Read
                  </Button>
                )}
              </div>
            ))
          )}
        </Surface>

        <Surface className="lg:col-span-4 p-5 space-y-3">
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">
            Notification Preferences
          </h3>
          <div className="space-y-3">
            {PREF_LABELS.map((p) => (
              <label key={p.key} className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={prefs[p.key] !== false}
                  onChange={(e) => void togglePref(p.key, e.target.checked)}
                />
                <span>
                  <span className="block font-medium text-[#172033] dark:text-[#F8FAFC]">{p.label}</span>
                  <span className="block text-[11px] text-[#64748B] dark:text-[#94A3B8]">{p.desc}</span>
                </span>
              </label>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}

// =========================================================
// 6. PROFILE, PASSWORD & WORKSPACE SWITCHING
// =========================================================
interface ProfileResponse {
  user: {
    name: string;
    email: string;
    headline?: string;
    phone?: string;
    institution?: string;
    education?: string;
    graduationYear?: string;
    skills?: string[];
    preferredTech?: string[];
    interests?: string[];
    desiredRoles?: string[];
    experience?: string;
    availability?: string;
    githubUrl?: string;
    portfolioUrl?: string;
    linkedinUrl?: string;
    twitterUrl?: string;
    photoUrl?: string;
    openToTeamMatch?: boolean;
    consentProfileShare?: boolean;
  };
}

export function ParticipantProfilePage() {
  const { memberships, activeOrganization, switchOrganization, refreshProfile } = useAuth();
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [form, setForm] = useState({
    name: '',
    headline: '',
    phone: '',
    institution: '',
    education: '',
    graduationYear: '',
    skills: '',
    preferredTech: '',
    interests: '',
    desiredRoles: '',
    experience: '',
    availability: '',
    githubUrl: '',
    portfolioUrl: '',
    linkedinUrl: '',
    twitterUrl: '',
    photoUrl: '',
    openToTeamMatch: true,
    consentProfileShare: true,
  });

  useEffect(() => {
    apiRequest<ProfileResponse>('/participant/profile')
      .then((res) => {
        const u = res.user;
        setForm({
          name: u.name || '',
          headline: u.headline || '',
          phone: u.phone || '',
          institution: u.institution || '',
          education: u.education || '',
          graduationYear: u.graduationYear || '',
          skills: (u.skills || []).join(', '),
          preferredTech: (u.preferredTech || []).join(', '),
          interests: (u.interests || []).join(', '),
          desiredRoles: (u.desiredRoles || []).join(', '),
          experience: u.experience || '',
          availability: u.availability || '',
          githubUrl: u.githubUrl || '',
          portfolioUrl: u.portfolioUrl || '',
          linkedinUrl: u.linkedinUrl || '',
          twitterUrl: u.twitterUrl || '',
          photoUrl: u.photoUrl || '',
          openToTeamMatch: Boolean(u.openToTeamMatch),
          consentProfileShare: Boolean(u.consentProfileShare),
        });
      })
      .catch((err) => notify('Profile error', err instanceof Error ? err.message : 'Unable to load profile.', 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  const toList = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  if (loading) return <SkeletonRows count={5} />;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">
          Profile & Settings
        </h2>
        <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-0.5">
          Manage your builder profile, education, social links, password, and authorized organization workspaces.
        </p>
      </div>

      <Surface className="p-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await apiRequest('/participant/profile', {
                method: 'PATCH',
                body: JSON.stringify({
                  name: form.name,
                  headline: form.headline,
                  phone: form.phone,
                  institution: form.institution,
                  education: form.education,
                  graduationYear: form.graduationYear,
                  skills: toList(form.skills),
                  preferredTech: toList(form.preferredTech),
                  interests: toList(form.interests),
                  desiredRoles: toList(form.desiredRoles),
                  experience: form.experience,
                  availability: form.availability,
                  githubUrl: form.githubUrl,
                  portfolioUrl: form.portfolioUrl,
                  linkedinUrl: form.linkedinUrl,
                  twitterUrl: form.twitterUrl,
                  photoUrl: form.photoUrl,
                  openToTeamMatch: form.openToTeamMatch,
                  consentProfileShare: form.consentProfileShare,
                }),
              });
              await refreshProfile();
              notify('Profile saved', 'Your participant profile has been updated.', 'success');
            } catch (err) {
              notify('Save failed', err instanceof Error ? err.message : 'Unable to save profile.', 'error');
            } finally {
              setSaving(false);
            }
          }}
          className="space-y-4"
        >
          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Personal & Academic Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Display Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Headline" value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} placeholder="e.g., Full-Stack & Applied AI Builder" />
            <Input label="Phone (IST)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98..." />
            <Input label="College / Organization" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} />
            <Input label="Degree / Education" value={form.education} onChange={(e) => setForm({ ...form, education: e.target.value })} placeholder="B.Tech Computer Science" />
            <Input label="Graduation Year" value={form.graduationYear} onChange={(e) => setForm({ ...form, graduationYear: e.target.value })} placeholder="2027" />
          </div>

          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC] pt-2">Skills & Collaboration</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Skills (comma separated)" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
            <Input label="Preferred Tech Stack" value={form.preferredTech} onChange={(e) => setForm({ ...form, preferredTech: e.target.value })} />
            <Input label="Interests / Domains" value={form.interests} onChange={(e) => setForm({ ...form, interests: e.target.value })} />
            <Input label="Desired Team Roles" value={form.desiredRoles} onChange={(e) => setForm({ ...form, desiredRoles: e.target.value })} />
            <Input label="Experience Level" value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })} placeholder="e.g., 3 hackathons · Intermediate" />
            <Input label="Availability" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} placeholder="e.g., Weekends + IST evenings" />
          </div>

          <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC] pt-2">Profile Links</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="GitHub URL" type="url" value={form.githubUrl} onChange={(e) => setForm({ ...form, githubUrl: e.target.value })} placeholder="https://github.com/..." />
            <Input label="Portfolio URL" type="url" value={form.portfolioUrl} onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })} placeholder="https://..." />
            <Input label="LinkedIn URL" type="url" value={form.linkedinUrl} onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })} placeholder="https://linkedin.com/in/..." />
            <Input label="Twitter / X URL" type="url" value={form.twitterUrl} onChange={(e) => setForm({ ...form, twitterUrl: e.target.value })} placeholder="https://x.com/..." />
            <Input label="Avatar Photo URL (optional)" type="url" value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} placeholder="https://..." />
          </div>

          <div className="space-y-2 pt-2 text-xs text-[#172033] dark:text-[#F1F5F9]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.openToTeamMatch}
                onChange={(e) => setForm({ ...form, openToTeamMatch: e.target.checked })}
              />
              Open to receiving teammate invites and matches
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.consentProfileShare}
                onChange={(e) => setForm({ ...form, consentProfileShare: e.target.checked })}
              />
              Consent to sharing my skills and availability for team discovery
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </Button>
          </div>
        </form>
      </Surface>

      {/* Password Change */}
      <Surface className="p-6 space-y-4">
        <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
          Change Password
        </h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (pwForm.newPassword !== pwForm.confirmPassword) {
              notify('Mismatch', 'New password and confirmation do not match.', 'error');
              return;
            }
            setPwBusy(true);
            try {
              await apiRequest('/participant/profile/change-password', {
                method: 'POST',
                body: JSON.stringify({
                  currentPassword: pwForm.currentPassword,
                  newPassword: pwForm.newPassword,
                }),
              });
              setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
              notify('Password updated', 'Your account password has been changed.', 'success');
            } catch (err) {
              notify('Update failed', err instanceof Error ? err.message : 'Unable to change password.', 'error');
            } finally {
              setPwBusy(false);
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
        >
          <Input
            label="Current Password"
            type="password"
            required
            value={pwForm.currentPassword}
            onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
          />
          <Input
            label="New Password (min 8)"
            type="password"
            required
            value={pwForm.newPassword}
            onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
          />
          <Input
            label="Confirm New Password"
            type="password"
            required
            value={pwForm.confirmPassword}
            onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
          />
          <div className="sm:col-span-3 flex justify-end">
            <Button type="submit" variant="secondary" size="sm" disabled={pwBusy}>
              {pwBusy ? 'Updating...' : 'Update Password'}
            </Button>
          </div>
        </form>
      </Surface>

      {/* Authorized Organization Workspaces */}
      <Surface className="p-6 space-y-3">
        <h3 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#0D9488] dark:text-[#2DD4BF]" />
          Authorized Organization Workspaces
        </h3>
        <div className="divide-y divide-[#0F172A]/8 dark:divide-white/8">
          {memberships.map((m) => {
            const isActive = activeOrganization?.id === m.organizationId;
            return (
              <div key={m.organizationId} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#172033] dark:text-[#F8FAFC]">{m.organization.name}</p>
                  <p className="text-[#64748B] dark:text-[#94A3B8]">{roleLabel(m.role)}</p>
                </div>
                {isActive ? (
                  <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#10B981]/12 text-[#047857] dark:text-[#6EE7B7] border border-[#10B981]/30">
                    Active
                  </span>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await switchOrganization(m.organizationId);
                      notify('Workspace switched', `Switched to ${m.organization.name}.`, 'info');
                    }}
                  >
                    Switch
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </Surface>
    </div>
  );
}
