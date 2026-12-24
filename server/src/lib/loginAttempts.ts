import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { AppError } from '../errors';

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

/**
 * Counts an attempt before the password is checked, so a burst of parallel guesses cannot all slip through.
 * A successful sign-in clears the count.
 */
export async function countLoginAttempt(email: string): Promise<void> {
  const now = new Date();
  await prisma.loginAttempt.deleteMany({ where: { resetAt: { lte: now } } });
  const bump = { failures: { increment: 1 } };
  let row;
  try {
    row = await prisma.loginAttempt.upsert({
      where: { email },
      create: { email, failures: 1, resetAt: new Date(now.getTime() + WINDOW_MS) },
      update: bump,
    });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
    row = await prisma.loginAttempt.update({ where: { email }, data: bump });
  }
  if (row.failures > MAX_FAILURES) throw new AppError(429, 'Too many login attempts, please try again later');
}

export async function clearLoginAttempts(email: string): Promise<void> {
  await prisma.loginAttempt.deleteMany({ where: { email } });
}
