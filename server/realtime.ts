import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { verifyToken } from './auth.ts';
import { db } from './db.ts';

let io: SocketIOServer | null = null;

function canAccessHackathonPresentation(auth: { sub: string; orgId: string; role: string }, hackathonId: string): boolean {
  const hk = db.data.hackathons.find((h) => h.id === hackathonId);
  if (!hk) return false;
  if (auth.role === 'super_admin') return true;
  if (['org_owner', 'org_admin', 'organizer', 'judge'].includes(auth.role) && hk.organizationId === auth.orgId) {
    return true;
  }
  const hasReg = db.data.registrations.some((r) => r.hackathonId === hackathonId && r.userId === auth.sub);
  const hasTeam = db.data.teams.some((t) => t.hackathonId === hackathonId && t.memberIds.includes(auth.sub));
  const isMentor = db.data.mentors.some(
    (m) => m.userId === auth.sub && m.status !== 'inactive' && m.assignedHackathonIds?.includes(hackathonId)
  );
  return hasReg || hasTeam || isMentor;
}

function canAccessPresentationRoom(auth: { sub: string; orgId: string; role: string }, meetingId: string): boolean {
  const meeting = db.data.meetings.find((m) => m.id === meetingId);
  if (!meeting) return false;
  if (auth.role === 'super_admin') return true;
  if (['org_owner', 'org_admin', 'organizer', 'judge'].includes(auth.role) && meeting.organizationId === auth.orgId) {
    return true;
  }
  // Participants may only listen to room events if their team is assigned to that judging room
  return db.data.teams.some(
    (t) =>
      t.hackathonId === meeting.hackathonId &&
      t.memberIds.includes(auth.sub) &&
      (t.presentationRoomId === meeting.id || meeting.teamId === t.id)
  );
}

function isAllowedSocketOrigin(origin?: string): boolean {
  if (!origin) return true; // same-origin / non-browser clients
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app')) return true;
    const appUrl = process.env.APP_URL;
    if (appUrl) {
      const appHost = new URL(appUrl).hostname.toLowerCase();
      if (host === appHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function initRealtime(server: HttpServer): SocketIOServer {
  io = new SocketIOServer(server, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedSocketOrigin(origin)) callback(null, true);
        else callback(new Error('Origin not allowed'));
      },
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token =
      (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
      (typeof socket.handshake.query?.token === 'string' && socket.handshake.query.token) ||
      '';
    if (!token) {
      return next(new Error('Authentication required'));
    }
    const payload = verifyToken(token);
    if (!payload) {
      return next(new Error('Invalid token'));
    }
    const user = db.data.users.find((u) => u.id === payload.sub);
    if (!user || user.suspended) {
      return next(new Error('Account unavailable'));
    }
    if (payload.sid) {
      const sess = db.data.securitySessions.find((s) => s.id === payload.sid);
      if (sess && sess.status === 'revoked') {
        return next(new Error('Session revoked'));
      }
    }
    const membership = db.data.memberships.find(
      (m) => m.userId === user.id && m.organizationId === payload.orgId && m.status === 'active'
    );
    if (!membership && payload.role !== 'super_admin') {
      return next(new Error('Active organization membership required'));
    }
    socket.data.auth = {
      ...payload,
      role: membership ? membership.role : payload.role,
    };
    return next();
  });

  io.on('connection', (socket) => {
    const auth = socket.data.auth;
    socket.join(`user:${auth.sub}`);

    // Restrict org command-center broadcasts to authorized org staff only
    if (['super_admin', 'org_owner', 'org_admin', 'organizer'].includes(auth.role)) {
      socket.join(`org:${auth.orgId}:command-center`);
    }
    if (auth.role === 'super_admin') {
      socket.join('platform:superadmin');
    }

    socket.on('room:join-team', (teamId: string) => {
      if (typeof teamId !== 'string') return;
      const team = db.data.teams.find((t) => t.id === teamId && t.organizationId === auth.orgId);
      if (!team) return;

      let allowed = false;
      if (['super_admin', 'org_owner', 'org_admin'].includes(auth.role)) {
        allowed = true;
      } else if (team.memberIds.includes(auth.sub) || team.leaderId === auth.sub) {
        allowed = true;
      } else if (auth.role === 'organizer') {
        const hk = db.data.hackathons.find((h) => h.id === team.hackathonId && h.organizationId === auth.orgId);
        allowed = Boolean(hk?.organizerAssignments?.some((a) => a.userId === auth.sub));
      } else if (auth.role === 'judge') {
        const judge = db.data.judges.find((j) => j.userId === auth.sub && j.organizationId === auth.orgId);
        allowed = Boolean(
          judge &&
            db.data.judgeAssignments.some(
              (a) => a.organizationId === auth.orgId && a.judgeId === judge.id && a.teamId === team.id
            )
        );
      } else if (auth.role === 'mentor') {
        allowed = db.data.mentors.some(
          (m) =>
            m.userId === auth.sub &&
            m.organizationId === auth.orgId &&
            m.status !== 'inactive' &&
            m.assignedHackathonIds?.includes(team.hackathonId)
        );
      }
      if (!allowed) return;
      socket.join(`team:${teamId}:room`);
      socket.emit('room:joined', { teamId });
    });

    socket.on('room:leave-team', (teamId: string) => {
      if (typeof teamId !== 'string') return;
      socket.leave(`team:${teamId}:room`);
    });

    socket.on('presentation:join-hackathon', (hackathonId: string) => {
      if (typeof hackathonId !== 'string') return;
      if (!canAccessHackathonPresentation(auth, hackathonId)) return;
      socket.join(`hackathon:${hackathonId}:presentations`);
      socket.emit('presentation:joined-hackathon', { hackathonId });
    });

    socket.on('presentation:leave-hackathon', (hackathonId: string) => {
      if (typeof hackathonId !== 'string') return;
      socket.leave(`hackathon:${hackathonId}:presentations`);
    });

    socket.on('presentation:join-room', (meetingId: string) => {
      if (typeof meetingId !== 'string') return;
      if (!canAccessPresentationRoom(auth, meetingId)) return;
      socket.join(`presentation-room:${meetingId}`);
      socket.emit('presentation:joined-room', { meetingId });
    });

    socket.on('presentation:leave-room', (meetingId: string) => {
      if (typeof meetingId !== 'string') return;
      socket.leave(`presentation-room:${meetingId}`);
    });
  });

  return io;
}

export function emitOrgEvent(orgId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`org:${orgId}:command-center`).emit(event, payload);
  io.to('platform:superadmin').emit(event, payload);
}

export function emitPlatformEvent(event: string, payload: unknown): void {
  if (!io) return;
  io.to('platform:superadmin').emit(event, payload);
}

export function emitTeamEvent(teamId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`team:${teamId}:room`).emit(event, payload);
}

export function emitUserEvent(userId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, payload);
}

export function emitHackathonPresentationEvent(hackathonId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`hackathon:${hackathonId}:presentations`).emit(event, payload);
}

export function emitPresentationRoomEvent(meetingId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`presentation-room:${meetingId}`).emit(event, payload);
}
