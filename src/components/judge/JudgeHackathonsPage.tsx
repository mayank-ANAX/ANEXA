import React from 'react';
import { ArrowRight, Calendar, FolderKanban, ShieldCheck, Video } from 'lucide-react';
import { formatDateTime } from '../../lib/api';
import { Button, EmptyState, MetaLine, StatusText, Surface } from '../ui';
import type { JudgeHackathonSummary, JudgeSection } from './judgeTypes';

export function JudgeHackathonsPage({
  hackathons,
  activeHackathonId,
  onSelectHackathon,
  onNavigate,
}: {
  hackathons: JudgeHackathonSummary[];
  activeHackathonId: string;
  onSelectHackathon: (id: string) => void;
  onNavigate: (tab: JudgeSection) => void;
}) {
  if (hackathons.length === 0) {
    return (
      <EmptyState
        title="No hackathons assigned yet"
        description="Once an Event Organizer assigns you to a hackathon track or judging panel, its workspace will appear here."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          My Assigned Hackathons
        </h2>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Each hackathon maintains isolated assignments, rubrics, evaluation records, and presentation queues.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {hackathons.map((hk) => {
          const isActive = activeHackathonId === hk.id;
          return (
            <Surface
              key={hk.id}
              className={`p-5 space-y-4 ${isActive ? 'ring-2 ring-[#3B82F6]/45' : ''}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <FolderKanban className="w-4 h-4 text-[#2563EB] shrink-0" />
                    <h3 className="text-base font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {hk.title}
                    </h3>
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{hk.tagline}</p>
                </div>
                <StatusText status={hk.status} />
              </div>

              <MetaLine
                items={[
                  hk.mode.replace(/_/g, ' '),
                  `Tracks: ${hk.assignedTracks.join(', ') || 'Assigned'}`,
                  `Mode: ${hk.judgingModes.map((m) => m.toUpperCase()).join(' + ')}`,
                  hk.isLeadJudge ? 'Lead Judge' : null,
                ]}
              />

              {/* Progress */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Evaluation Progress</span>
                  <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                    {hk.completedEvaluationCount}/{hk.assignedProjectCount} ({hk.progressPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200/70 dark:bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#14B8A6] transition-all" style={{ width: `${hk.progressPct}%` }} />
                </div>
              </div>

              {/* Criteria Summary */}
              <div className="p-3 rounded-xl glass-subtle space-y-1.5">
                <p className="text-[11px] font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#14B8A6]" /> Official Rubric ({hk.criteria.length} criteria, read-only)
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  {hk.criteria.map((c) => (
                    <span key={c.id}>
                      {c.name} <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{c.weight}%</strong>
                    </span>
                  ))}
                </div>
              </div>

              {/* Rounds & Rooms */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> Rounds
                  </p>
                  {hk.rounds.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate">{r.name}</span>
                      <StatusText status={r.status} />
                    </div>
                  ))}
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1">
                    <Video className="w-3 h-3" /> Judging Rooms
                  </p>
                  {hk.rooms.length === 0 ? (
                    <p className="text-[11px] text-[#64748B]">Async evaluation (no room assigned)</p>
                  ) : (
                    hk.rooms.map((rm) => (
                      <div key={rm.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate">{rm.label} ({rm.queueCount})</span>
                        <StatusText status={rm.status} />
                      </div>
                    ))
                  )}
                </div>
              </div>

              <p className="text-[11px] text-[#64748B]">
                Event window: {formatDateTime(hk.startDate)} – {formatDateTime(hk.endDate)}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t glass-divider">
                <Button
                  size="sm"
                  variant={isActive ? 'primary' : 'secondary'}
                  onClick={() => {
                    onSelectHackathon(hk.id);
                    onNavigate('projects');
                  }}
                >
                  Open Projects <ArrowRight className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onSelectHackathon(hk.id);
                    onNavigate('rooms');
                  }}
                >
                  Live Room
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    onSelectHackathon(hk.id);
                    onNavigate('dashboard');
                  }}
                >
                  Focus Dashboard
                </Button>
              </div>
            </Surface>
          );
        })}
      </div>
    </div>
  );
}
