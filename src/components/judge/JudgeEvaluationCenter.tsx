import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  Lock,
  Search,
  Share2,
  ShieldAlert,
  Unlock,
  Users,
} from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { Evaluation } from '../../types';
import {
  Button,
  EmptyState,
  MetaLine,
  Modal,
  Select,
  SkeletonRows,
  StatusText,
  Surface,
  Textarea,
} from '../ui';
import { safeExternalHref, type JudgeProjectRow } from './judgeTypes';

interface ProjectDetailPayload {
  hackathon: {
    id: string;
    title: string;
    status: string;
    criteria: { id: string; name: string; weight: number; maxScore: number; description: string }[];
    resultsPublished: boolean;
  };
  team: {
    id: string;
    name: string;
    track: string;
    presentationStatus: string;
    presentationRoomId: string | null;
    presentationSlot: string | null;
    presentationInstructions: string;
    memberCount: number;
  };
  assignment: { judgingMode?: 'individual' | 'panel'; isLeadJudge?: boolean; deadline?: string } | null;
  submission: {
    id: string;
    title: string;
    summary: string;
    problemStatement: string;
    solution: string;
    techStack: string[];
    githubUrl: string;
    demoUrl: string;
    presentationUrl: string;
    documentationUrl: string;
    imageUrls: string[];
    documentName: string;
    documentText: string;
    version: number;
    status: string;
    submittedAt: string;
    readOnly: boolean;
  } | null;
  myEvaluation: Evaluation | null;
  visibility: {
    mode: 'individual' | 'panel';
    stage: 'independent' | 'panel_review' | 'consolidated';
    totalPanelJudges: number;
    submittedCount: number;
    discrepancySpread: number;
    resultsPublished: boolean;
  };
  panelMembers: { judgeId: string; name: string; title: string; isLeadJudge: boolean; evalStatus: string }[];
  permittedPanelEvaluations: {
    id: string;
    judgeName: string;
    weightedTotal: number;
    feedback: string;
    sharedNote: string | null;
    submittedAt: string;
  }[];
}

export function JudgeEvaluationCenter({
  hackathonId,
  initialTeamId,
  onClearInitialTeam,
  onOpenPanel,
  onOpenAI,
}: {
  hackathonId?: string;
  initialTeamId?: string;
  onClearInitialTeam?: () => void;
  onOpenPanel?: (teamId: string) => void;
  onOpenAI?: (teamId: string) => void;
}) {
  const { notify } = useToast();
  const [projects, setProjects] = useState<JudgeProjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTeamId, setSelectedTeamId] = useState<string>(initialTeamId || '');
  const [detail, setDetail] = useState<ProjectDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [evalFilter, setEvalFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [presFilter, setPresFilter] = useState('');

  // Scorecard state
  const [scores, setScores] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState('');
  const [strengths, setStrengths] = useState('');
  const [weaknesses, setWeaknesses] = useState('');
  const [improvements, setImprovements] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [presentationNotes, setPresentationNotes] = useState('');
  const [qaNotes, setQaNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (hackathonId) qs.set('hackathonId', hackathonId);
      if (search.trim()) qs.set('search', search.trim());
      if (evalFilter) qs.set('evalStatus', evalFilter);
      if (modeFilter) qs.set('mode', modeFilter);
      if (presFilter) qs.set('presStatus', presFilter);
      const res = await apiRequest<{ projects: JudgeProjectRow[] }>(`/judge/projects?${qs.toString()}`);
      setProjects(res.projects);
      setSelectedTeamId((prev) => {
        if (initialTeamId && res.projects.some((p) => p.teamId === initialTeamId)) return initialTeamId;
        if (prev && res.projects.some((p) => p.teamId === prev)) return prev;
        return res.projects[0]?.teamId || '';
      });
    } catch {
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, [hackathonId, search, evalFilter, modeFilter, presFilter, initialTeamId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (initialTeamId) {
      setSelectedTeamId(initialTeamId);
      onClearInitialTeam?.();
    }
  }, [initialTeamId, onClearInitialTeam]);

  const loadDetail = useCallback(async (teamId: string) => {
    if (!teamId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    try {
      const res = await apiRequest<ProjectDetailPayload>(`/judge/projects/${teamId}`);
      setDetail(res);
      if (res.myEvaluation) {
        setScores(res.myEvaluation.scores);
        setFeedback(res.myEvaluation.feedback || '');
        setStrengths(res.myEvaluation.strengths || '');
        setWeaknesses(res.myEvaluation.weaknesses || '');
        setImprovements(res.myEvaluation.improvements || '');
        setPrivateNotes(res.myEvaluation.privateNotes || '');
        setPresentationNotes(res.myEvaluation.presentationNotes || '');
        setQaNotes(res.myEvaluation.qaNotes || '');
      } else {
        const defaults: Record<string, number> = {};
        for (const c of res.hackathon.criteria) defaults[c.id] = Math.round(c.maxScore * 0.7);
        setScores(defaults);
        setFeedback('');
        setStrengths('');
        setWeaknesses('');
        setImprovements('');
        setPrivateNotes('');
        setPresentationNotes('');
        setQaNotes('');
      }
    } catch (err) {
      setDetail(null);
      notify('Access denied', err instanceof Error ? err.message : 'Unable to load project details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadDetail(selectedTeamId);
  }, [selectedTeamId, loadDetail]);

  const computeWeightedPreview = () => {
    if (!detail) return 0;
    let totalW = 0;
    let sum = 0;
    for (const c of detail.hackathon.criteria) {
      const v = scores[c.id] ?? 0;
      totalW += c.weight;
      sum += (v / c.maxScore) * c.weight;
    }
    return totalW > 0 ? Number(((sum / totalW) * 100).toFixed(1)) : 0;
  };

  const saveEvaluation = async (status: 'draft' | 'submitted') => {
    if (!detail?.submission) return;
    setSaving(true);
    try {
      await apiRequest('/judge/evaluations', {
        method: 'POST',
        body: JSON.stringify({
          hackathonId: detail.hackathon.id,
          teamId: detail.team.id,
          submissionId: detail.submission.id,
          scores,
          feedback,
          strengths,
          weaknesses,
          improvements,
          privateNotes,
          presentationNotes,
          qaNotes,
          status,
        }),
      });
      setConfirmOpen(false);
      notify(
        status === 'submitted' ? 'Evaluation submitted & locked' : 'Draft saved',
        status === 'submitted'
          ? `Final evaluation for ${detail.team.name} recorded with server-validated weighting.`
          : `Your draft for ${detail.team.name} is saved privately.`,
        'success'
      );
      await loadDetail(detail.team.id);
      await loadProjects();
    } catch (err) {
      notify('Validation error', err instanceof Error ? err.message : 'Could not save evaluation.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleShare = async () => {
    if (!detail?.myEvaluation) return;
    const next = !detail.myEvaluation.sharedNotesWithPanel;
    try {
      await apiRequest(`/judge/evaluations/${detail.myEvaluation.id}/toggle-share-note`, {
        method: 'POST',
        body: JSON.stringify({ shared: next }),
      });
      notify(next ? 'Notes shared with panel' : 'Notes made private', 'Audit trail updated.', 'info');
      await loadDetail(detail.team.id);
    } catch (err) {
      notify('Error', err instanceof Error ? err.message : 'Could not update note visibility.', 'error');
    }
  };

  const handleRequestReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.myEvaluation) return;
    try {
      await apiRequest(`/judge/evaluations/${detail.myEvaluation.id}/request-reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason: reopenReason }),
      });
      setReopenOpen(false);
      setReopenReason('');
      notify('Reopen request sent', 'Event Organizers have been notified.', 'success');
      await loadDetail(detail.team.id);
    } catch (err) {
      notify('Error', err instanceof Error ? err.message : 'Could not request reopening.', 'error');
    }
  };

  const isLocked = Boolean(detail?.myEvaluation?.locked && detail?.myEvaluation?.status === 'submitted');

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Project Evaluation Center
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Review read-only official submissions, apply the event rubric, and submit locked independent or panel evaluations.
        </p>
      </div>

      {/* Filters */}
      <Surface className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-[#64748B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search project, team, track..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-xl glass-input"
          />
        </div>
        <Select value={evalFilter} onChange={(e) => setEvalFilter(e.target.value)}>
          <option value="">All evaluation statuses</option>
          <option value="pending">Pending</option>
          <option value="draft">Draft saved</option>
          <option value="submitted">Submitted (locked)</option>
        </Select>
        <Select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)}>
          <option value="">All judging modes</option>
          <option value="individual">Individual judging</option>
          <option value="panel">Panel judging</option>
        </Select>
        <Select value={presFilter} onChange={(e) => setPresFilter(e.target.value)}>
          <option value="">All presentation statuses</option>
          <option value="waiting">Waiting</option>
          <option value="in_queue">In queue</option>
          <option value="invited">Invited</option>
          <option value="presenting">Presenting</option>
          <option value="completed">Completed</option>
        </Select>
      </Surface>

      {loading ? (
        <SkeletonRows count={5} />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No assigned projects match your filters"
          description="Clear search filters or verify another hackathon workspace."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Assigned Projects List */}
          <div className="lg:col-span-4 space-y-2.5">
            {projects.map((p) => (
              <button
                key={p.teamId}
                type="button"
                onClick={() => setSelectedTeamId(p.teamId)}
                className={`w-full text-left p-4 rounded-2xl transition-all cursor-pointer space-y-1.5 ${
                  selectedTeamId === p.teamId ? 'glass-card-selected' : 'glass-panel glass-card-hover'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    {p.projectTitle}
                  </p>
                  <StatusText status={p.evaluationStatus} />
                </div>
                <MetaLine
                  items={[
                    p.teamName,
                    p.track,
                    p.judgingMode === 'panel' ? `Panel${p.isLeadJudge ? ' (Lead)' : ''}` : 'Individual',
                  ]}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                  <span>Presentation: {p.presentationStatus.replace(/_/g, ' ')}</span>
                  {p.myWeightedScore !== null && (
                    <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {p.myWeightedScore}/100
                    </span>
                  )}
                </div>
                {p.hasConflict && (
                  <p className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5] flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> COI declared — scoring blocked
                  </p>
                )}
              </button>
            ))}
          </div>

          {/* Project Details + Scorecard Workspace */}
          <div className="lg:col-span-8">
            {detailLoading || !detail ? (
              <SkeletonRows count={6} />
            ) : (
              <Surface className="p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b glass-divider pb-4">
                  <div className="space-y-1">
                    <MetaLine
                      items={[
                        detail.hackathon.title,
                        detail.team.track,
                        detail.visibility.mode === 'panel' ? 'Panel Judging' : 'Individual Judging',
                        detail.assignment?.isLeadJudge ? 'Lead Judge' : null,
                        detail.submission ? `v${detail.submission.version} · Read-only official submission` : 'Submission pending',
                      ]}
                    />
                    <h3 className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {detail.submission?.title || detail.team.name}
                    </h3>
                    <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
                      Team {detail.team.name} · Visibility: {detail.visibility.stage.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenAI && detail.submission && (
                      <Button size="sm" variant="secondary" onClick={() => onOpenAI(detail.team.id)}>
                        AI Briefing
                      </Button>
                    )}
                    {onOpenPanel && detail.visibility.mode === 'panel' && (
                      <Button size="sm" variant="secondary" onClick={() => onOpenPanel(detail.team.id)}>
                        <Users className="w-3.5 h-3.5" /> Panel
                      </Button>
                    )}
                  </div>
                </div>

                {/* Official Submission Materials (Direct, Read-Only) */}
                {detail.submission ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl glass-subtle space-y-1">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Problem Statement</p>
                        <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                          {detail.submission.problemStatement || 'Not provided'}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl glass-subtle space-y-1">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Proposed Solution</p>
                        <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                          {detail.submission.solution || 'Not provided'}
                        </p>
                      </div>
                    </div>

                    {detail.submission.documentText && (
                      <div className="p-3.5 rounded-xl glass-subtle space-y-1">
                        <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#2563EB]" /> Documentation Excerpt ({detail.submission.documentName})
                        </p>
                        <p className="text-[#475569] dark:text-[#94A3B8] leading-relaxed">{detail.submission.documentText}</p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4">
                      <span className="text-[#64748B]">
                        Tech stack: <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{detail.submission.techStack.join(', ') || '—'}</strong>
                      </span>
                      {safeExternalHref(detail.submission.githubUrl) && (
                        <a href={safeExternalHref(detail.submission.githubUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                          GitHub <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {safeExternalHref(detail.submission.demoUrl) && (
                        <a href={safeExternalHref(detail.submission.demoUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                          Live Demo <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {safeExternalHref(detail.submission.presentationUrl) && (
                        <a href={safeExternalHref(detail.submission.presentationUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                          Slides <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {safeExternalHref(detail.submission.documentationUrl) && (
                        <a href={safeExternalHref(detail.submission.documentationUrl)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#93C5FD] hover:underline">
                          Documentation <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#64748B]">This team has not uploaded an official submission yet.</p>
                )}

                {/* Visibility Stage Notice */}
                {detail.visibility.mode === 'panel' && (
                  <div className="p-3 rounded-xl bg-[#2563EB]/8 border border-[#2563EB]/25 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#0F172A] dark:text-[#E2E8F0]">
                      <strong>Panel Visibility:</strong>{' '}
                      {detail.visibility.stage === 'independent'
                        ? `Stage 1 — Independent Evaluation (${detail.visibility.submittedCount}/${detail.visibility.totalPanelJudges} submitted; other scores hidden)`
                        : detail.visibility.stage === 'panel_review'
                        ? `Stage 2 — Authorized Panel Review (spread ${detail.visibility.discrepancySpread} pts)`
                        : 'Stage 3 — Consolidated'}
                    </span>
                    {detail.myEvaluation && (
                      <Button size="sm" variant="ghost" onClick={() => void handleToggleShare()}>
                        <Share2 className="w-3 h-3" />
                        {detail.myEvaluation.sharedNotesWithPanel ? 'Unshare My Notes' : 'Share My Notes with Panel'}
                      </Button>
                    )}
                  </div>
                )}

                {/* Rubric Scorecard */}
                {detail.submission && (
                  <div className="space-y-4 pt-3 border-t glass-divider">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          Official Weighted Rubric
                        </h4>
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                            <Lock className="w-3 h-3" /> Locked after submission
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                        {computeWeightedPreview()} / 100
                      </span>
                    </div>

                    <div className="space-y-3">
                      {detail.hackathon.criteria.map((c) => (
                        <div key={c.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                              {c.name} ({c.weight}%)
                            </span>
                            <span className="font-mono tabular-nums text-[#2563EB] dark:text-[#93C5FD]">
                              {scores[c.id] ?? 0} / {c.maxScore}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#64748B]">{c.description}</p>
                          <input
                            type="range"
                            min={0}
                            max={c.maxScore}
                            step={0.5}
                            disabled={isLocked}
                            value={scores[c.id] ?? 0}
                            onChange={(e) => setScores({ ...scores, [c.id]: Number(e.target.value) })}
                            className="w-full accent-[#2563EB] disabled:opacity-50"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Textarea label="Strengths" rows={2} disabled={isLocked} value={strengths} onChange={(e) => setStrengths(e.target.value)} />
                      <Textarea label="Weaknesses" rows={2} disabled={isLocked} value={weaknesses} onChange={(e) => setWeaknesses(e.target.value)} />
                      <Textarea label="Improvement Suggestions" rows={2} disabled={isLocked} value={improvements} onChange={(e) => setImprovements(e.target.value)} />
                      <Textarea label="Private Judge Notes (never shared automatically)" rows={2} disabled={isLocked} value={privateNotes} onChange={(e) => setPrivateNotes(e.target.value)} />
                      <Textarea label="Presentation Observations" rows={2} disabled={isLocked} value={presentationNotes} onChange={(e) => setPresentationNotes(e.target.value)} />
                      <Textarea label="Q&A Observations" rows={2} disabled={isLocked} value={qaNotes} onChange={(e) => setQaNotes(e.target.value)} />
                    </div>

                    <Textarea
                      label="Overall Constructive Feedback (required for submission)"
                      rows={3}
                      disabled={isLocked}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Summarize your independent evaluation rationale..."
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {!isLocked ? (
                          <>
                            <Button variant="secondary" size="sm" disabled={saving} onClick={() => void saveEvaluation('draft')}>
                              Save as Draft
                            </Button>
                            <Button variant="primary" size="sm" disabled={saving} onClick={() => setConfirmOpen(true)}>
                              Submit Final Evaluation
                            </Button>
                          </>
                        ) : (
                          <>
                            {detail.myEvaluation?.reopenRequested ? (
                              <span className="text-xs text-[#B45309] dark:text-[#FBBF24] flex items-center gap-1">
                                <ShieldAlert className="w-3.5 h-3.5" /> Reopening request pending Organizer review
                              </span>
                            ) : (
                              <Button variant="secondary" size="sm" onClick={() => setReopenOpen(true)}>
                                <Unlock className="w-3.5 h-3.5" /> Request Reopening
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                      {detail.myEvaluation?.submittedAt && (
                        <span className="text-[11px] text-[#64748B]">
                          Last saved: {formatDateTime(detail.myEvaluation.updatedAt || detail.myEvaluation.submittedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Permitted Panel Evaluations (Stage 2+ only) */}
                {detail.permittedPanelEvaluations.length > 0 && (
                  <div className="pt-4 border-t glass-divider space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-[#475569] dark:text-[#94A3B8]">
                      Authorized Panel Submitted Evaluations (Read-only)
                    </h4>
                    {detail.permittedPanelEvaluations.map((ev) => (
                      <div key={ev.id} className="p-3 rounded-xl glass-subtle text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{ev.judgeName}</span>
                          <span className="font-mono font-bold tabular-nums">{ev.weightedTotal} / 100</span>
                        </div>
                        <p className="text-[#475569] dark:text-[#94A3B8]">{ev.feedback}</p>
                        {ev.sharedNote && (
                          <p className="text-[11px] text-[#2563EB] dark:text-[#93C5FD]">Shared note: {ev.sharedNote}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Surface>
            )}
          </div>
        </div>
      )}

      {/* Confirm Final Submission */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Final Evaluation Submission"
        description="Once submitted, your scores are attributed to you and locked. Subsequent changes require an authorized Organizer reopening."
      >
        <div className="space-y-4 text-xs">
          <p>
            Project: <strong>{detail?.submission?.title}</strong> ({detail?.team.name})
          </p>
          <p>
            Preview weighted score: <strong className="font-mono">{computeWeightedPreview()} / 100</strong> (server validates on save).
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" disabled={saving} onClick={() => void saveEvaluation('submitted')}>
              {saving ? 'Submitting...' : 'Confirm & Lock Evaluation'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Request Reopening Modal */}
      <Modal
        open={reopenOpen}
        onClose={() => setReopenOpen(false)}
        title="Request Authorized Evaluation Reopening"
        description="Explain why this locked evaluation needs review. Event Organizers review and log every reopening."
      >
        <form onSubmit={handleRequestReopen} className="space-y-4">
          <Textarea
            label="Reason for reopening"
            rows={3}
            required
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            placeholder="e.g., Clarified technical implementation during follow-up Q&A..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" type="button" onClick={() => setReopenOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" type="submit">Submit Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
