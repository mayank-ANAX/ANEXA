import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bell, Calendar, FileCode2, Users, Video } from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import {
  Button,
  EmptyState,
  MetaLine,
  SafeBanner,
  SegmentedTabs,
  SkeletonRows,
  StatusText,
  Surface,
} from '../ui';
import { EventRoleTag, type MyHackathonSummary, type ParticipantSection, type WorkspaceModuleId } from './participantTypes';

export function ParticipantMyHackathonsPage({
  onOpenWorkspace,
  onNavigate,
}: {
  onOpenWorkspace: (hackathonId: string, module?: WorkspaceModuleId) => void;
  onNavigate: (tab: ParticipantSection) => void;
}) {
  const { notify } = useToast();
  const [items, setItems] = useState<MyHackathonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'ongoing' | 'approved' | 'pending' | 'shortlisted' | 'completed'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ hackathons: MyHackathonSummary[] }>('/participant/my-hackathons');
      setItems(res.hackathons);
    } catch (err) {
      notify('Unable to load hackathons', err instanceof Error ? err.message : 'Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = items.filter((h) => {
    if (filter === 'all') return true;
    if (filter === 'pending') return h.displayStatus === 'pending' || h.displayStatus === 'waitlisted';
    return h.displayStatus === filter;
  });

  if (loading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">My Hackathons</h2>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
            Each hackathon runs in its own isolated workspace with independent team, role, submissions, and schedule.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => onNavigate('discover')}>Register for Another Event</Button>
      </div>

      <SegmentedTabs
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: `All (${items.length})` },
          { value: 'ongoing', label: 'Ongoing' },
          { value: 'approved', label: 'Approved / Upcoming' },
          { value: 'pending', label: 'Pending / Waitlisted' },
          { value: 'shortlisted', label: 'Shortlisted' },
          { value: 'completed', label: 'Completed' },
        ]}
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No hackathons in this view"
          description={items.length === 0 ? 'Discover and register for your first hackathon to get started.' : 'Try switching the status filter above.'}
          action={<Button variant="primary" size="sm" onClick={() => onNavigate('discover')}>Discover Hackathons</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((hk) => (
            <Surface key={hk.hackathonId} className="overflow-hidden flex flex-col">
              <div className="relative h-28">
                <SafeBanner src={hk.bannerUrl} alt={hk.title} className="w-full h-28" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/85 via-[#0B1120]/30 to-transparent" />
                <div className="absolute top-3 right-3 flex items-center gap-2">
                  <EventRoleTag role={hk.eventRole} capabilities={hk.capabilities} />
                </div>
                <div className="absolute bottom-3 left-4 right-4">
                  <p className="text-[11px] text-white/80">{hk.organizationName} · {hk.mode.replace('_', ' ')}</p>
                  <h3 className="text-sm font-display font-bold text-white truncate">{hk.title}</h3>
                </div>
              </div>
              <div className="p-5 space-y-3 flex-1 flex flex-col text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <MetaLine items={[`Track: ${hk.trackPreference || 'General'}`, `${formatShortDate(hk.startDate)} – ${formatShortDate(hk.endDate)}`]} />
                  <StatusText status={hk.displayStatus} />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="p-2.5 rounded-xl glass-subtle space-y-0.5">
                    <p className="text-[10px] text-[#64748B] flex items-center gap-1"><Users className="w-3 h-3" />Team</p>
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{hk.team ? hk.team.name : 'Unassigned'}</p>
                  </div>
                  <div className="p-2.5 rounded-xl glass-subtle space-y-0.5">
                    <p className="text-[10px] text-[#64748B] flex items-center gap-1"><FileCode2 className="w-3 h-3" />Submissions</p>
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">{hk.submissionsCount}</p>
                  </div>
                  <div className="p-2.5 rounded-xl glass-subtle space-y-0.5">
                    <p className="text-[10px] text-[#64748B] flex items-center gap-1"><Bell className="w-3 h-3" />Unread</p>
                    <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">{hk.unreadAnnouncements}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#475569] dark:text-[#94A3B8]">
                  <span className="flex items-center gap-1 truncate">
                    <Calendar className="w-3.5 h-3.5 text-[#14B8A6] shrink-0" />
                    {hk.currentRound ? `${hk.currentRound.name}` : 'Registration Stage'}
                  </span>
                  <span className="tabular-nums shrink-0">{formatDateTime(hk.nextDeadline)}</span>
                </div>
                {hk.presentation?.room && (
                  <div className="p-2.5 rounded-xl glass-subtle flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5 truncate">
                        <Video className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                        {hk.presentation.room.label}
                      </p>
                      <p className="text-[#64748B]">
                        {['invited', 'presenting'].includes(hk.presentation.presentationStatus)
                          ? 'Active — ready to join'
                          : hk.presentation.queuePosition
                          ? `Queue #${hk.presentation.queuePosition} · ${hk.presentation.teamsAhead} ahead`
                          : hk.presentation.presentationStatus.replace('_', ' ')}
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => onOpenWorkspace(hk.hackathonId, 'rooms')}>
                      {hk.presentation.canJoinLiveMeeting ? 'Join' : 'Queue'}
                    </Button>
                  </div>
                )}
                <div className="mt-auto pt-3 border-t glass-divider flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#64748B]">
                    Status:{' '}
                    <strong className="capitalize text-[#0F172A] dark:text-[#F8FAFC]">
                      {hk.registrationStatus === 'mentor_assigned' ? 'Mentor Assigned' : hk.registrationStatus}
                    </strong>
                  </span>
                  <Button variant="primary" size="sm" onClick={() => onOpenWorkspace(hk.hackathonId)}>
                    Open Workspace
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}
