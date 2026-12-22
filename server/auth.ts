import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import type { Role, SafeUser, User } from './types.ts';

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

export interface TokenPayload {
  sub: string;
  email: string;
  orgId: string;
  role: Role;
  sid?: string;
  exp: number;
}

export interface AuthRequest extends Request {
  auth?: TokenPayload;
  currentUser?: User;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlHours = 24): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlHours * 3600,
  };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const decoded = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function toSafeUser(user: User): SafeUser {
  const { passwordHash: _ph, salt: _s, ...safe } = user;
  return safe;
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = db.data.users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  if (user.suspended) {
    res.status(403).json({ error: 'This account has been suspended by a platform administrator.' });
    return;
  }
  if (payload.sid) {
    const sess = db.data.securitySessions.find((s) => s.id === payload.sid);
    if (sess && sess.status === 'revoked') {
      res.status(401).json({ error: 'Session has been revoked. Please sign in again.' });
      return;
    }
    if (sess) {
      sess.lastSeenAt = new Date().toISOString();
    }
  }
  const membership = db.data.memberships.find(
    (m) => m.userId === user.id && m.organizationId === payload.orgId && m.status === 'active'
  );
  if (!membership && payload.role !== 'super_admin') {
    res.status(403).json({ error: 'Active membership for this organization is required.' });
    return;
  }
  req.auth = {
    ...payload,
    role: membership ? membership.role : payload.role,
  };
  req.currentUser = user;
  next();
}

export function requireRoles(allowed: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.auth.role === 'super_admin' || allowed.includes(req.auth.role)) {
      next();
      return;
    }
    res.status(403).json({ error: 'You do not have permission to perform this action.' });
  };
}

export function requireSuperAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Admin platform privileges are required for this endpoint.' });
    return;
  }
  next();
}

export function recordAuditLog(params: {
  organizationId: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}): void {
  db.data.auditLogs.unshift({
    id: `aud_${crypto.randomUUID().slice(0, 8)}`,
    ...params,
    createdAt: new Date().toISOString(),
  });
  if (db.data.auditLogs.length > 500) {
    db.data.auditLogs = db.data.auditLogs.slice(0, 500);
  }
  db.scheduleSave();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneRateBuckets(now: number): void {
  if (rateBuckets.size <= 2000) return;
  for (const [k, v] of rateBuckets.entries()) {
    if (v.resetAt <= now) rateBuckets.delete(k);
  }
}

export function rateLimit(windowMs: number, maxRequests: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    pruneRateBuckets(now);
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
