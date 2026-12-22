import React, { useCallback, useEffect, useState } from 'react';
import { Lock, Send, ShieldCheck, Users } from 'lucide-react';
import { apiRequest, formatDateTime } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import type { Evaluation } from '../../types';
import { Button, EmptyState, MetaLine, SkeletonRows, StatusText, Surface, Textarea } from '../ui';

export function JudgeMyEvaluationsPage({
  hackathonId,
  onOpenProject,
}: {
  hackathonId?: string;
  onOpenProject: (teamId: string) => void;
}) {
  const [evaluations, setEvaluations] = useState<(Evaluation & { hackathonTitle?: string; projectTitle?: string })[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
        const res = await apiRequest<{ evaluations: (Evaluation & { hackathonTitle?: string; projectTitle?: string })[] }>(`/judge/evaluations${qs}`);
        setEvaluations(res.evaluations);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [hackathonId]);

  if (loading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">My Evaluations</h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Private drafts and submitted evaluations attributed strictly to your judge account.
        </p>
      </div>
      {evaluations.length === 0 ? (
        <EmptyState
          title="No evaluations recorded yet"
          description="Save a draft or submit a scorecard in the Project Evaluation Center."
        />
      ) : (
        <div className="space-y-3">
          {evaluations.map((ev) => (
            <Surface key={ev.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {ev.projectTitle || ev.teamName}
                  </h3>
                  <StatusText status={ev.status} />
                  {ev.locked && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                      <Lock className="w-3 h-3" /> Locked
                    </span>
                  )}
                </div>
                <MetaLine
                  items={[
                    ev.teamName,
                    ev.hackathonTitle || '',
                    ev.judgingMode || 'individual',
                    `Updated ${formatDateTime(ev.updatedAt || ev.submittedAt)}`,
                  ]}
                />
                {ev.feedback && (
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8] line-clamp-2 max-w-2xl">{ev.feedback}</p>
                )}
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right">
                  <p className="text-2xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                    {ev.weightedTotal}
                  </p>
                  <p className="text-[11px] text-[#64748B]">Weighted / 100</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => onOpenProject(ev.teamId)}>
                  {ev.locked ? 'View' : 'Edit Draft'}
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}

interface PanelDTO {
  teamId: string;
  teamName: string;
  projectTitle: string;
  hackathonId: string;
  hackathonTitle: string;
  isLeadJudge: boolean;
  visibility: {
    mode: 'individual' | 'panel';
    stage: 'independent' | 'panel_review' | 'consolidated';
    totalPanelJudges: number;
    submittedCount: number;
    discrepancySpread: number;
    resultsPublished: boolean;
  };
  members: {
    judgeId: string;
    name: string;
    title: string;
    isLeadJudge: boolean;
    isMe: boolean;
    evalStatus: string;
    weightedTotal: number | null;
    sharedNote: string | null;
    feedback: string | null;
    submittedAt: string | null;
  }[];
  messages: {
    id: string;
    senderName: string;
    isLeadJudge: boolean;
    kind: string;
    content: string;
    createdAt: string;
  }[];
}

export function JudgePanelPage({
  hackathonId,
  initialTeamId,
}: {
  hackathonId?: string;
  initialTeamId?: string;
}) {
  const { notify } = useToast();
  const [panels, setPanels] = useState<PanelDTO[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId || '');
  const [loading, setLoading] = useState(true);
  const [msgText, setMsgText] = useState('');
  const [msgKind, setMsgKind] = useState<'discussion' | 'shared_note' | 'consensus_recommendation'>('discussion');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = hackathonId ? `?hackathonId=${encodeURIComponent(hackathonId)}` : '';
      const res = await apiRequest<{ panels: PanelDTO[] }>(`/judge/panels${qs}`);
      setPanels(res.panels);
      setSelectedTeamId((prev) =>
        initialTeamId && res.panels.some((p) => p.teamId === initialTeamId)
          ? initialTeamId
          : prev && res.panels.some((p) => p.teamId === prev)
          ? prev
          : res.panels[0]?.teamId || ''
      );
    } finally {
      setLoading(false);
    }
  }, [hackathonId, initialTeamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const active = panels.find((p) => p.teamId === selectedTeamId) || panels[0];

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !msgText.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/judge/panels/${active.teamId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: msgText.trim(), kind: msgKind }),
      });
      setMsgText('');
      notify('Panel message posted', msgKind === 'consensus_recommendation' ? 'Consensus recommendation sent to Organizer.' : 'Shared with assigned panel.', 'success');
      await load();
    } catch (err) {
      notify('Permission notice', err instanceof Error ? err.message : 'Unable to post.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <SkeletonRows count={4} />;
  if (panels.length === 0) {
    return (
      <EmptyState
        title="No panel judging assignments"
        description="When multiple judges are assigned to the same project, panel collaboration and Lead Judge workflows appear here."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Judge Panel & Collaboration
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Controlled 3-stage visibility preserves independent scoring and prevents silent modification of peer evaluations.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {panels.map((p) => (
          <button
            key={p.teamId}
            type="button"
            onClick={() => setSelectedTeamId(p.teamId)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-all ${
              active?.teamId === p.teamId ? 'glass-btn-primary text-white' : 'glass-subtle text-[#475569] dark:text-[#94A3B8]'
            }`}
          >
            {p.teamName} {p.isLeadJudge ? '(Lead Judge)' : ''}
          </button>
        ))}
      </div>

      {active && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Surface className="lg:col-span-5 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#2563EB]" /> {active.projectTitle}
              </h3>
              <MetaLine items={[active.teamName, active.hackathonTitle]} />
            </div>

            <div className="p-3 rounded-xl bg-[#2563EB]/8 border border-[#2563EB]/25 text-xs space-y-1">
              <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                {active.visibility.stage === 'independent'
                  ? 'Stage 1 — Independent Evaluation'
                  : active.visibility.stage === 'panel_review'
                  ? 'Stage 2 — Authorized Panel Review'
                  : 'Stage 3 — Final Consolidation'}
              </p>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                {active.visibility.submittedCount}/{active.visibility.totalPanelJudges} panel evaluations submitted.
                {active.visibility.stage === 'independent'
                  ? ' Peer drafts and submitted scores remain hidden until all required evaluations are submitted.'
                  : ` Scoring spread: ${active.visibility.discrepancySpread} pts.`}
              </p>
            </div>

            <div className="space-y-2">
              {active.members.map((m) => (
                <div key={m.judgeId} className="p-3 rounded-xl glass-subtle text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {m.name} {m.isLeadJudge ? '· Lead Judge' : ''} {m.isMe ? '(You)' : ''}
                    </span>
                    <StatusText status={m.evalStatus} />
                  </div>
                  <p className="text-[11px] text-[#64748B]">{m.title}</p>
                  {m.weightedTotal !== null && (
                    <p className="font-mono text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      Score: {m.weightedTotal} / 100
                    </p>
                  )}
                  {m.feedback && <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">{m.feedback}</p>}
                  {m.sharedNote && (
                    <p className="text-[11px] text-[#2563EB] dark:text-[#93C5FD]">Shared note: {m.sharedNote}</p>
                  )}
                </div>
              ))}
            </div>
          </Surface>

          <Surface className="lg:col-span-7 p-5 space-y-4">
            <h3 className="text-sm font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Panel Discussion & Consensus
            </h3>
            <div className="space-y-2.5 max-h-[300px] overflow-y-auto hs-scrollbar pr-1">
              {active.messages.length === 0 ? (
                <p className="text-xs text-[#64748B]">No panel discussion messages yet.</p>
              ) : (
                active.messages.map((m) => (
                  <div key={m.id} className={`p-3 rounded-xl text-xs space-y-1 ${m.kind === 'consensus_recommendation' ? 'bg-[#14B8A6]/12 border border-[#14B8A6]/35' : 'glass-subtle'}`}>
                    <div className="flex items-center justify-between text-[10px] text-[#64748B]">
                      <span>
                        <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{m.senderName}</strong>
                        {m.isLeadJudge ? ' · Lead Judge' : ''} · {m.kind.replace(/_/g, ' ')}
                      </span>
                      <span>{formatDateTime(m.createdAt)}</span>
                    </div>
                    <p className="text-[#0F172A] dark:text-[#E2E8F0] leading-relaxed">{m.content}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={sendMessage} className="space-y-2.5 pt-3 border-t glass-divider">
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setMsgKind('discussion')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${msgKind === 'discussion' ? 'glass-btn-primary text-white' : 'glass-subtle'}`}
                >
                  Discussion
                </button>
                <button
                  type="button"
                  onClick={() => setMsgKind('shared_note')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${msgKind === 'shared_note' ? 'glass-btn-primary text-white' : 'glass-subtle'}`}
                >
                  Shared Note
                </button>
                {active.isLeadJudge && (
                  <button
                    type="button"
                    onClick={() => setMsgKind('consensus_recommendation')}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${msgKind === 'consensus_recommendation' ? 'glass-btn-primary text-white' : 'glass-subtle'}`}
                  >
                    Consensus Recommendation (Lead)
                  </button>
                )}
              </div>
              <Textarea
                rows={2}
                required
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder={
                  msgKind === 'consensus_recommendation'
                    ? 'Prepare panel recommendation for the authorized Event Organizer...'
                    : 'Share discussion points with your panel...'
                }
              />
              <Button size="sm" type="submit" disabled={busy}>
                <Send className="w-3.5 h-3.5" /> Post Message
              </Button>
            </form>
          </Surface>
        </div>
      )}
    </div>
  );
}
