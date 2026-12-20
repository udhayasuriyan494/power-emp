import { Router } from 'express';
import { wipeDataSchema, type DataStats } from '@ems/shared';
import { prisma } from '../db';
import { asyncHandler, parse } from '../middleware/common';
import { requireAuth, superOnly } from '../middleware/auth';

export const supernovaRouter = Router();
supernovaRouter.use(requireAuth, superOnly);

async function stats(): Promise<DataStats> {
  const [employees, attendance, advances, payrolls, employeeLogins] = await Promise.all([
    prisma.employee.count(),
    prisma.attendance.count(),
    prisma.advance.count(),
    prisma.payroll.count(),
    prisma.user.count({ where: { role: 'EMPLOYEE' } }),
  ]);
  return { employees, attendance, advances, payrolls, employeeLogins };
}

supernovaRouter.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    res.json(await stats());
  }),
);

// Permanently removes all employees and every record that belongs to them.
// Admin and SuperNova accounts are kept so the owner can still sign in.
supernovaRouter.post(
  '/wipe',
  asyncHandler(async (req, res) => {
    parse(wipeDataSchema, req.body);
    const before = await stats();
    await prisma.$transaction([
      prisma.payroll.deleteMany(),
      prisma.advance.deleteMany(),
      prisma.attendance.deleteMany(),
      prisma.user.deleteMany({ where: { role: 'EMPLOYEE' } }),
      prisma.employee.deleteMany(),
    ]);
    res.json({ deleted: before });
  }),
);
