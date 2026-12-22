import crypto from 'crypto';
import type { JudgeAssignment, JudgeProfile, Submission, Team } from './types.ts';

export function tokenize(text: string): Set<string> {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'our', 'will',
    'are', 'have', 'using', 'based', 'system', 'platform', 'data', 'users', 'user', 'app',
    'project', 'problem', 'solution', 'build', 'team', 'make', 'help', 'more', 'can', 'use',
  ]);
  const words = (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
  return new Set(words);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100);
}

export function computeSubmissionSimilarity(
  candidate: Submission,
  peers: Submission[]
): { similarityScore: number; matchedSubmissionId?: string; matchedTeamName?: string } {
  const candText = `${candidate.title} ${candidate.summary} ${candidate.problemStatement} ${candidate.solution} ${candidate.documentText}`;
  const candTokens = tokenize(candText);

  let highest = 0;
  let matched: Submission | undefined;

  for (const peer of peers) {
    if (peer.id === candidate.id || peer.teamId === candidate.teamId) continue;
    const peerText = `${peer.title} ${peer.summary} ${peer.problemStatement} ${peer.solution} ${peer.documentText}`;
    const score = jaccardSimilarity(candTokens, tokenize(peerText));
    if (score > highest) {
      highest = score;
      matched = peer;
    }
  }

  return {
    similarityScore: highest,
    matchedSubmissionId: matched?.id,
    matchedTeamName: matched?.teamName,
  };
}

export function smartAllocateJudges(params: {
  organizationId: string;
  hackathonId: string;
  judges: JudgeProfile[];
  teams: Team[];
  submissions: Submission[];
  existingAssignments: JudgeAssignment[];
  judgesPerTeam?: number;
}): { created: JudgeAssignment[]; skipped: { teamId: string; reason: string }[] } {
  const judgesPerTeam = params.judgesPerTeam ?? 2;
  const loadMap = new Map<string, number>();

  for (const judge of params.judges) {
    const count = params.existingAssignments.filter((a) => a.judgeId === judge.id).length;
    loadMap.set(judge.id, count);
  }

  const created: JudgeAssignment[] = [];
  const skipped: { teamId: string; reason: string }[] = [];

  for (const team of params.teams) {
    const alreadyAssignedJudgeIds = new Set([
      ...params.existingAssignments.filter((a) => a.teamId === team.id).map((a) => a.judgeId),
      ...created.filter((a) => a.teamId === team.id).map((a) => a.judgeId),
    ]);

    const needed = judgesPerTeam - alreadyAssignedJudgeIds.size;
    if (needed <= 0) continue;

    const submission = params.submissions.find((s) => s.teamId === team.id);
    const trackLower = team.track.toLowerCase();

    const eligible = params.judges
      .filter((j) => {
        if (alreadyAssignedJudgeIds.has(j.id)) return false;
        if (j.conflictTeamIds.includes(team.id)) return false;
        if (j.availability === 'offline') return false;
        const currentLoad = loadMap.get(j.id) || 0;
        return currentLoad < j.maxAssignments;
      })
      .map((j) => {
        const expertiseMatch = j.expertise.some((e) => {
          const el = e.toLowerCase();
          return trackLower.includes(el) || el.includes(trackLower);
        })
          ? 2
          : 0;
        const availBonus = j.availability === 'available' ? 1 : 0;
        const currentLoad = loadMap.get(j.id) || 0;
        const score = expertiseMatch + availBonus - currentLoad * 0.5;
        return { judge: j, score };
      })
      .sort((a, b) => b.score - a.score);

    if (eligible.length === 0) {
      skipped.push({
        teamId: team.id,
        reason: 'No eligible judges without conflicts and remaining capacity.',
      });
      continue;
    }

    const picked = eligible.slice(0, needed);
    for (const item of picked) {
      created.push({
        id: `jas_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: params.organizationId,
        hackathonId: params.hackathonId,
        judgeId: item.judge.id,
        teamId: team.id,
        submissionId: submission?.id,
        assignedBy: 'auto',
        assignedAt: new Date().toISOString(),
      });
      loadMap.set(item.judge.id, (loadMap.get(item.judge.id) || 0) + 1);
    }
  }

  return { created, skipped };
}
