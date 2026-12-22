import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { apiRequest, formatDateTime } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { Evaluation, Hackathon, MentorProfile, MentorSession, Submission, Team } from '../types';
import { Button, EmptyState, MetaLine, SkeletonRows, StatusText, Surface, Textarea } from './ui';
import { LiveJudgingQueuePanel } from './LiveJudgingQueuePanel';

export function JudgeWorkspace({ tab }: { tab: 'events' | 'teams' | 'evaluations' | 'history' }) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [selectedSub, setSelectedSub] = useState<Submission | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState('');
  const [editableSummary, setEditableSummary] = useState('');
  const [busyAI, setBusyAI] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [hk, tm, sub, ev] = await Promise.all([
        apiRequest<{ hackathons: Hackathon[] }>('/hackathons'),
        apiRequest<{ teams: Team[] }>('/teams'),
        apiRequest<{ submissions: Submission[] }>('/submissions'),
        apiRequest<{ evaluations: Evaluation[] }>('/evaluations'),
      ]);
      setHackathons(hk.hackathons);
      setTeams(tm.teams);
      setSubmissions(sub.submissions);
      setEvaluations(ev.evaluations);
      if (!selectedSub && sub.submissions.length > 0) {
        setSelectedSub(sub.submissions[0]);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedSub]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedSub) return;
    const hk = hackathons.find((h) => h.id === selectedSub.hackathonId);
    const existing = evaluations.find((e) => e.submissionId === selectedSub.id);
    if (existing) {
      setScores(existing.scores);
      setFeedback(existing.feedback);
    } else if (hk) {
      const defaults: Record<string, number> = {};
      hk.judgingCriteria.forEach((c) => {
        defaults[c.id] = 7;
      });
      setScores(defaults);
      setFeedback('');
    }
    setEditableSummary(selectedSub.aiAnalysis?.summary || '');
  }, [selectedSub, hackathons, evaluations]);

  if (loading && hackathons.length === 0) return <SkeletonRows count={5} />;

  const activeHk = selectedSub ? hackathons.find((h) => h.id === selectedSub.hackathonId) : hackathons[0];

  const computeWeightedPreview = () => {
    if (!activeHk) return 0;
    let totalW = 0;
    let sum = 0;
    for (const c of activeHk.judgingCriteria) {
      const v = scores[c.id] ?? 0;
      totalW += c.weight;
      sum += (v / c.maxScore) * c.weight;
    }
    return totalW > 0 ? Number(((sum / totalW) * 100).toFixed(1)) : 0;
  };

  const submitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSub || !activeHk) return;
    setSaving(true);
    try {
      await apiRequest('/evaluations', {
        method: 'POST',
        body: JSON.stringify({
          hackathonId: activeHk.id,
          teamId: selectedSub.teamId,
          submissionId: selectedSub.id,
          scores,
          feedback,
          status: 'submitted',
        }),
      });
      notify('Evaluation submitted', `Recorded weighted score for ${selectedSub.teamName}.`, 'success');
      void load();
    } catch (err) {
      notify('Validation error', err instanceof Error ? err.message : 'Unable to submit evaluation', 'error');
    } finally {
      setSaving(false);
    }
  };

  const generateSummary = async () => {
    if (!selectedSub) return;
    setBusyAI(true);
    try {
      const res = await apiRequest<{ analysis: { summary: string } }>(`/ai/analyze-project/${selectedSub.id}`, {
        method: 'POST',
      });
      setEditableSummary(res.analysis.summary);
      notify('AI briefing ready', 'Review and edit notes as needed. AI never assigns scores.', 'success');
      void load();
    } catch (err) {
      notify('AI service notice', err instanceof Error ? err.message : 'Could not analyze project', 'error');
    } finally {
      setBusyAI(false);
    }
  };

  if (tab === 'events') {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Assigned Events</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hackathons.map((hk) => (
            <Surface key={hk.id} className="p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{hk.title}</h3>
                <StatusText status={hk.status} />
              </div>
              <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{hk.tagline}</p>
              <MetaLine items={[hk.mode.replace('_', ' '), `${hk.judgingCriteria.length} criteria`]} />
            </Surface>
          ))}
        </div>
      </div>
    );
  }

  if (tab === 'teams') {
    return (
      <div className="space-y-5">
        <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Assigned Teams & Live Queue</h2>
        <LiveJudgingQueuePanel mode="judge" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {teams.map((t) => (
            <Surface key={t.id} className="p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{t.name}</h3>
                <StatusText status={t.presentationStatus} />
              </div>
              <MetaLine items={[t.track, t.status]} />
            </Surface>
          ))}
        </div>
      </div>
    );
  }

  if (tab === 'history') {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Evaluation History</h2>
        {evaluations.length === 0 ? (
          <EmptyState title="No evaluations submitted yet" description="Completed scorecards will appear here with timestamps." />
        ) : (
          <div className="space-y-3">
            {evaluations.map((ev) => (
              <Surface key={ev.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{ev.teamName}</h3>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8] max-w-2xl">{ev.feedback}</p>
                  <MetaLine items={[ev.judgeName, formatDateTime(ev.submittedAt)]} />
                </div>
                <div className="text-right shrink-0">
                  <p className="text-2xl font-display font-bold text-[#101828] dark:text-[#F8FAFC] tabular-nums">{ev.weightedTotal}</p>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">Weighted / 100</p>
                </div>
              </Surface>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Judge Evaluation Portal</h2>
        <p className="text-xs text-[#667085] dark:text-[#94A3B8]">Signed in as {user?.name} · All marks are entered manually by human judges</p>
      </div>

      <LiveJudgingQueuePanel
        mode="judge"
        onSelectSubmissionId={(subId) => {
          const found = submissions.find((s) => s.id === subId);
          if (found) setSelectedSub(found);
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-2">
          {submissions.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setSelectedSub(sub)}
              className={`w-full text-left p-4 rounded-2xl glass-card-hover cursor-pointer ${
                selectedSub?.id === sub.id
                  ? 'glass-card-selected'
                  : 'glass-panel'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{sub.teamName}</p>
                <StatusText status={sub.status} />
              </div>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 truncate">{sub.title}</p>
            </button>
          ))}
        </div>

        {selectedSub && activeHk && (
          <Surface className="lg:col-span-8 p-6 space-y-5">
            <div className="space-y-2 border-b glass-divider pb-4">
              <MetaLine items={[selectedSub.teamName, `Version ${selectedSub.version}`]} />
              <h3 className="text-lg font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">{selectedSub.title}</h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">{selectedSub.solution}</p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                {selectedSub.githubUrl && (
                  <a href={selectedSub.githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                    GitHub Repository <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {selectedSub.demoUrl && (
                  <a href={selectedSub.demoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline">
                    Live Demo <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            {/* Editable AI Project Summary */}
            <div className="p-4 rounded-xl glass-subtle space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#3949AB] dark:text-[#93C5FD]">
                  AI Project Summary (Suggestion Only — Editable)
                </p>
                <Button variant="secondary" size="sm" disabled={busyAI} onClick={() => void generateSummary()}>
                  {busyAI ? 'Generating...' : 'Generate AI Summary'}
                </Button>
              </div>
              {editableSummary ? (
                <div className="space-y-2">
                  <Textarea rows={3} value={editableSummary} onChange={(e) => setEditableSummary(e.target.value)} />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await apiRequest(`/ai/analyses/${selectedSub.id}`, { method: 'PATCH', body: JSON.stringify({ summary: editableSummary }) });
                      notify('Notes saved', 'Your edited summary has been stored.', 'success');
                    }}
                  >
                    Save Edited Note
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
                  Generate an optional neutral memo summarizing problem statement, architecture, and documentation completeness.
                </p>
              )}
            </div>

            {/* Weighted Scorecard */}
            <form onSubmit={submitEvaluation} className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Weighted Scorecard</h4>
                <span className="font-mono text-sm font-bold text-[#101828] dark:text-[#F8FAFC] tabular-nums">
                  {computeWeightedPreview()} / 100
                </span>
              </div>
              <div className="space-y-3">
                {activeHk.judgingCriteria.map((c) => (
                  <div key={c.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#172033] dark:text-[#F8FAFC]">{c.name} ({c.weight}%)</span>
                      <span className="font-mono tabular-nums text-[#3949AB] dark:text-[#93C5FD]">
                        {scores[c.id] ?? 0} / {c.maxScore}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={c.maxScore}
                      step={0.5}
                      value={scores[c.id] ?? 0}
                      onChange={(e) => setScores({ ...scores, [c.id]: Number(e.target.value) })}
                      className="w-full accent-[#3949AB]"
                    />
                  </div>
                ))}
              </div>
              <Textarea
                label="Written Feedback"
                rows={3}
                required
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Share constructive engineering and product feedback..."
              />
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Submitting...' : 'Submit Evaluation'}
              </Button>
            </form>
          </Surface>
        )}
      </div>
    </div>
  );
}

export function MentorWorkspace() {
  const { notify } = useToast();
  const [mentors, setMentors] = useState<MentorProfile[]>([]);
  const [sessions, setSessions] = useState<MentorSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ mentors: MentorProfile[]; sessions: MentorSession[] }>('/mentors');
      setMentors(res.mentors);
      setSessions(res.sessions);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonRows count={4} />;

  const updateSession = async (id: string, status: 'accepted' | 'declined' | 'completed') => {
    await apiRequest(`/mentors/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, feedback: feedbackMap[id] }),
    });
    notify('Session updated', `Marked session as ${status}.`, 'success');
    void load();
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-display font-bold text-[#101828] dark:text-[#F8FAFC]">Mentor Portal</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {mentors.map((m) => (
          <Surface key={m.id} className="p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{m.name}</h3>
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{m.title}</p>
            <MetaLine items={m.availabilitySlots} />
          </Surface>
        ))}
      </div>

      <div className="space-y-3">
        <h3 className="text-base font-display font-semibold text-[#172033] dark:text-[#F8FAFC]">Session Requests</h3>
        {sessions.map((s) => (
          <Surface key={s.id} className="p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC]">{s.topic}</h4>
                <MetaLine items={[`Team ${s.teamName}`, `Requested by ${s.requestedBy}`, s.preferredSlot]} />
              </div>
              <StatusText status={s.status} />
            </div>
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{s.question}</p>
            <Textarea
              label="Mentor Feedback / Notes"
              rows={2}
              value={feedbackMap[s.id] ?? s.feedback ?? ''}
              onChange={(e) => setFeedbackMap({ ...feedbackMap, [s.id]: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-2">
              {s.status === 'pending' && (
                <>
                  <Button variant="primary" size="sm" onClick={() => void updateSession(s.id, 'accepted')}>Accept Session</Button>
                  <Button variant="danger" size="sm" onClick={() => void updateSession(s.id, 'declined')}>Decline</Button>
                </>
              )}
              {s.status === 'accepted' && (
                <>
                  {s.meetingUrl && (
                    <a href={s.meetingUrl} target="_blank" rel="noreferrer" className="text-xs font-medium text-[#3B82F6] hover:underline mr-2">
                      Join Meeting
                    </a>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => void updateSession(s.id, 'completed')}>Mark Completed</Button>
                </>
              )}
            </div>
          </Surface>
        ))}
      </div>
    </div>
  );
}
