import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import rateLimit from 'express-rate-limit';
import { accountUpdateSchema, loginSchema } from '@ems/shared';
import { prisma } from '../db';
import { config } from '../config';
import { badRequest, conflict, forbidden, unauthorized } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { clearLoginAttempts, countLoginAttempt } from '../lib/loginAttempts';
import { AUTH_COOKIE, cookieOptions, readSession, requireAuth, requireRole, signToken, toSessionUser } from '../middleware/auth';

export const authRouter = Router();

// Compared against when the user does not exist so response time does not reveal valid emails.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  keyGenerator: (req) => req.ip || String(req.headers['x-nf-client-connection-ip'] ?? 'unknown'),
  message: { error: 'Too many login attempts, please try again later' },
});

authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    await countLoginAttempt(email);
    const user = await prisma.user.findUnique({ where: { email },     include: { organization: true, employee: { select: { status: true } } } });
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw unauthorized('Invalid email or password');
    await clearLoginAttempts(email);
        if (user.employee?.status === 'INACTIVE') throw forbidden('Your account is inactive. Please contact your administrator.');
    // A new sign-in replaces the previous one: older devices fail their next request
    const sessionId = randomUUID();
    await prisma.user.update({ where: { id: user.id }, data: { sessionId } });
    res.cookie(AUTH_COOKIE, signToken(user.id, sessionId), cookieOptions());
    res.json({ user: toSessionUser(user) });
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const session = readSession(req);
    // Retire the session id so a copied token stops working; a newer sign-in elsewhere is left alone
    if (session) {
      await prisma.user.updateMany({ where: { id: session.userId, sessionId: session.sessionId }, data: { sessionId: randomUUID() } });
    }
    res.clearCookie(AUTH_COOKIE, cookieOptions());
    res.json({ ok: true });
  }),
);

// Sent via sendBeacon when the page is being closed or reloaded. The cookie is cut down to a short
// grace period: a reload renews it on the first request, a closed tab lets it lapse.
authRouter.post('/closing', (req, res) => {
  const session = readSession(req);
  if (session) {
    res.cookie(AUTH_COOKIE, signToken(session.userId, session.sessionId, session.sessionStart, config.closeGraceSeconds), cookieOptions());
  }
  res.status(204).end();
});

// Passive validity check for background polling: unlike /me it does not slide the idle window,
// so polling never keeps an abandoned session alive.
authRouter.get(
  '/session-check',
  asyncHandler(async (req, res) => {
    const session = readSession(req);
    const user = session ? await prisma.user.findUnique({ where: { id: session.userId } }) : null;
    if (!session || !user) throw unauthorized('Session expired, please sign in again');
    if ((user.sessionId ?? null) !== session.sessionId) {
      throw unauthorized('You were signed out because this account signed in on another device');
    }
    res.status(204).end();
  }),
);

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Self-service credential change for Admin and SuperNova. The cookie is cleared so the user signs in
// again with the new credentials.
authRouter.put(
  '/account',
  loginLimiter,
  requireAuth,
  requireRole('ADMIN', 'SUPERNOVA'),
  asyncHandler(async (req, res) => {
    const { email, currentPassword, newPassword } = parse(accountUpdateSchema, req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw badRequest('Current password is incorrect', [{ path: 'currentPassword', message: 'Current password is incorrect' }]);
    }
    const taken = await prisma.user.findUnique({ where: { email } });
    if (taken && taken.id !== user.id) throw conflict('That email is already in use');
    await prisma.user.update({
      where: { id: user.id },
      data: { email, sessionId: null, ...(newPassword ? { passwordHash: await bcrypt.hash(newPassword, 10) } : {}) },
    });
    res.clearCookie(AUTH_COOKIE, cookieOptions());
    res.json({ ok: true });
  }),
);
