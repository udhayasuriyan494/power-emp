import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role, SessionUser } from '@ems/shared';
import { config } from '../config';
import { prisma } from '../db';
import { forbidden, unauthorized } from '../errors';

export const AUTH_COOKIE = 'ems_token';

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
  }
}

export function signToken(userId: number): string {
  return jwt.sign({ sub: String(userId) }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.cookieSecure,
    path: '/',
  };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[AUTH_COOKIE];
    if (!token) throw unauthorized();
    let userId: number;
    try {
      const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
      userId = Number(payload.sub);
    } catch {
      throw unauthorized('Session expired, please sign in again');
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw unauthorized('Session expired, please sign in again');
    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as Role,
      employeeId: user.employeeId,
    };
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
/** Permanent deletion and data wiping are reserved for SuperNova. */
export const superOnly = requireRole('SUPERNOVA');
