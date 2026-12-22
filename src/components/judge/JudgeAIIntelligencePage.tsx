import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, EmptyState, Select, SkeletonRows, Surface, Textarea } from '../ui';
import type { JudgeProjectRow } from './judgeTypes';

type AIMode = 'briefing' | 'questions' | 'consistency' | 'criteria_guide' | 'feedback_draft' | 'organize_notes';

const MODES: { id: AIMode; label: string; desc: string }[] = [
  { id: 'briefing', label: 'Project Briefing', desc: 'Structured neutral summary of problem, solution, stack & impact.' },
  { id: 'questions', label: 'Question Suggestions', desc: 'Targeted Q&A questions on tech, feasibility, security & scale.' },
  { id: 'consistency', label: 'Consistency Analysis', desc: 'Neutral verification prompts comparing description, docs & links.' },
  { id: 'criteria_guide', label: 'Rubric Evidence Guide', desc: 'What concrete evidence to inspect for each official criterion.' },
  { id: 'feedback_draft', label: 'Feedback Draft', desc: 'Editable constructive feedback for your manual approval.' },
  { id: 'organize_notes', label: 'Organize Judge Notes', desc: 'Group your rough notes against the official criteria.' },
];

export function JudgeAIIntelligencePage({
  hackathonId,
  initialTeamId,
}: {
  hackathonId?: string;
  initialTeamId?: string;
}) {
  const { notify } = useToast();
  const [projects, setProjects] = useState<JudgeProjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId || '');
  const [aiMode, setAiMode] = useState<AIMode>('briefing');
  const [judgeNotes, setJudgeNotes] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<{
    title: string;
    summary: string;
    bullets: string[];
    evidenceNotes: string[];
    draftText?: string;
    generatedAt: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
      const res = await apiRequest<{ projects: JudgeProjectRow[] }>(`/judge/projects${qs}`);
      setProjects(res.projects);
      setSelectedTeamId((prev) =>
        initialTeamId && res.projects.some((p) => p.teamId === initialTeamId)
          ? initialTeamId
          : prev && res.projects.some((p) => p.teamId === prev)
          ? prev
          : res.projects[0]?.teamId || ''
      );
    } finally {
      setLoading(false);
    }
  }, [hackathonId, initialTeamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAssist = async () => {
    if (!selectedTeamId) return;
    setRunning(true);
    setErrorMsg('');
    setResult(null);
    try {
      const res = await apiRequest<{
        result: { title: string; summary: string; bullets: string[]; evidenceNotes: string[]; draftText?: string };
        generatedAt: string;
      }>('/judge/ai/assist', {
        method: 'POST',
        body: JSON.stringify({ teamId: selectedTeamId, mode: aiMode, judgeNotes }),
      });
      setResult({ ...res.result, generatedAt: res.generatedAt });
      notify('AI analysis ready', 'Advisory only — review before citing or scoring.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run AI analysis.';
      setErrorMsg(msg);
      notify('AI service notice', msg, 'error');
    } finally {
      setRunning(false);
    }
  };

  if (loading) return <SkeletonRows count={4} />;
  if (projects.length === 0) {
    return (
      <EmptyState
        title="No assigned projects available for AI review"
        description="AI Judge Intelligence only operates on projects formally assigned to your judge account."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#2563EB]" /> AI Judge Intelligence Center
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Advisory review tools grounded strictly in authorized submission materials. AI never assigns scores, picks winners, or accuses teams of misconduct.
        </p>
      </div>

      <Surface className="p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Select label="Assigned Project" value={selectedTeamId} onChange={(e) => setSelectedTeamId(e.target.value)}>
            {projects.map((p) => (
              <option key={p.teamId} value={p.teamId}>
                {p.projectTitle} — {p.teamName} ({p.track})
              </option>
            ))}
          </Select>
          <Select label="Assistance Mode" value={aiMode} onChange={(e) => setAiMode(e.target.value as AIMode)}>
            {MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>

        <p className="text-xs text-[#64748B]">
          {MODES.find((m) => m.id === aiMode)?.desc}
        </p>

        {(aiMode === 'feedback_draft' || aiMode === 'organize_notes') && (
          <Textarea
            label="Your Rough Judge Notes (optional context)"
            rows={3}
            value={judgeNotes}
            onChange={(e) => setJudgeNotes(e.target.value)}
            placeholder="Paste observations from the demo or Q&A to organize or refine..."
          />
        )}

        <Button variant="primary" size="sm" disabled={running} onClick={() => void runAssist()}>
          <Sparkles className="w-3.5 h-3.5" />
          {running ? 'Analyzing submission...' : `Generate ${MODES.find((m) => m.id === aiMode)?.label}`}
        </Button>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-[#F59E0B]/12 border border-[#F59E0B]/35 text-xs text-[#92400E] dark:text-[#FCD34D] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </Surface>

      {result && (
        <Surface className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b glass-divider pb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#2563EB] dark:text-[#93C5FD]">
                AI Advisory Output — Verify Against Original Submission
              </p>
              <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">{result.title}</h3>
            </div>
            <span className="text-[11px] text-[#64748B]">{formatDateTime(result.generatedAt)}</span>
          </div>

          <p className="text-xs text-[#0F172A] dark:text-[#E2E8F0] leading-relaxed">{result.summary}</p>

          {result.bullets.length > 0 && (
            <ul className="space-y-1.5 text-xs text-[#475569] dark:text-[#CBD5E1]">
              {result.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#14B8A6] shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}

          {result.evidenceNotes.length > 0 && (
            <div className="p-3.5 rounded-xl glass-subtle text-xs space-y-1">
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Verification / Evidence Prompts</p>
              {result.evidenceNotes.map((n, i) => (
                <p key={i} className="text-[#475569] dark:text-[#94A3B8]">• {n}</p>
              ))}
            </div>
          )}

          {result.draftText && (
            <Textarea label="Editable Draft (Review Before Using)" rows={4} defaultValue={result.draftText} />
          )}
        </Surface>
      )}
    </div>
  );
}
