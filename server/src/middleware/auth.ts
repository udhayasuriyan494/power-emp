import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { isSubscriptionExpired, type Role, type SessionUser } from '@ems/shared';
import type { User } from '@prisma/client';
import { config } from '../config';
import { prisma } from '../db';
import { badRequest, forbidden, paymentRequired, unauthorized } from '../errors';

export const AUTH_COOKIE = 'ems_token';

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
  }
}

interface SessionPayload extends jwt.JwtPayload {
  /** When the sign-in happened (epoch seconds); the session cannot outlive this + sessionMaxHours. */
  sat?: number;
  /** Id of the sign-in; must match User.sessionId so only the newest login stays valid. */
  sid?: string;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function toSessionUser(user: User & { organization: SessionUser['organization'] }): SessionUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as Role,
    employeeId: user.employeeId,
    organization: user.organization,
  };
}

/**
 * Tokens are short-lived (the idle timeout) and re-issued on every authenticated request,
 * so a session that sees no activity for the idle timeout simply expires.
 */
export function signToken(
  userId: number,
  sessionId: string | null,
  sessionStart = nowSeconds(),
  ttlSeconds = config.idleTimeoutMinutes * 60,
): string {
  return jwt.sign({ sub: String(userId), sat: sessionStart, ...(sessionId ? { sid: sessionId } : {}) }, config.jwtSecret, {
    expiresIn: ttlSeconds,
  });
}

/** Session cookie: no Max-Age/Expires, so browsers drop it when they close. */
export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.cookieSecure,
    path: '/',
  };
}

/** Verifies the auth cookie and returns its payload, or null if missing/invalid/expired/over the hard cap. */
export function readSession(req: Request): { userId: number; sessionStart: number; sessionId: string | null } | null {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret) as SessionPayload;
    const sessionStart = payload.sat ?? payload.iat ?? 0;
    if (nowSeconds() - sessionStart > config.sessionMaxHours * 3600) return null;
    return { userId: Number(payload.sub), sessionStart, sessionId: payload.sid ?? null };
  } catch {
    return null;
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.cookies?.[AUTH_COOKIE]) throw unauthorized();
    const session = readSession(req);
    if (!session) throw unauthorized('Session expired, please sign in again');
    const user = await prisma.user.findUnique({ where: { id: session.userId },     include: { organization: true, employee: { select: { status: true } } } });
    if (!user) throw unauthorized('Session expired, please sign in again');
        if (user.employee?.status === 'INACTIVE') throw unauthorized('Your account is inactive. Please contact your administrator.');
    if ((user.sessionId ?? null) !== session.sessionId) {
      throw unauthorized('You were signed out because this account signed in on another device');
    }
    // Slide the idle window forward
    res.cookie(AUTH_COOKIE, signToken(user.id, user.sessionId, session.sessionStart), cookieOptions());
    req.user = toSessionUser(user);
    // Expired organizations are read-only. Enforced here so every current and future route is covered;
    // /auth stays open so people can still manage their sign-in.
    if (
      user.role !== 'SUPERNOVA' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      req.baseUrl !== '/api/auth' &&
      isSubscriptionExpired(user.organization)
    ) {
      throw paymentRequired('Your subscription has expired. You can view and export records, but not change them.');
    }
    next();
  } catch (err) {
    next(err);
  }
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };

export const adminOnly = requireRole('ADMIN', 'SUPERNOVA');
export const superOnly = requireRole('SUPERNOVA');

export function organizationScope(req: Request): { organizationId?: number } {
  if (!req.user) throw unauthorized();
  if (req.user.role === 'SUPERNOVA') return {};
  if ((req.user.role !== 'ADMIN' && req.user.role !== 'EMPLOYEE') || !req.user.organization) throw forbidden();
  return { organizationId: req.user.organization.id };
}

// SuperNova may narrow list/summary views to one organization with ?organizationId=
export function filteredScope(req: Request): { organizationId?: number } {
  const scope = organizationScope(req);
  const id = Number(req.query.organizationId);
  if (req.user!.role === 'SUPERNOVA' && Number.isInteger(id) && id > 0) return { organizationId: id };
  return scope;
}

export function requireOrganization(req: Request, _res: Response, next: NextFunction) {
  try {
    organizationScope(req);
    next();
  } catch (err) {
    next(err);
  }
}

export async function creationOrganizationId(req: Request, requestedId?: number): Promise<number> {
  const scope = organizationScope(req);
  const id = req.user!.role === 'SUPERNOVA' ? requestedId : scope.organizationId;
  if (!id || !(await prisma.organization.findUnique({ where: { id }, select: { id: true } }))) {
    throw badRequest('Choose an existing organization');
  }
  return id;
}
