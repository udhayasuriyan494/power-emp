import { Router } from 'express';
import { addDays, idSchema, organizationInputSchema, subscriptionInputSchema, todayISO, TRIAL_DAYS } from '@ems/shared';
import { prisma } from '../db';
import { notFound } from '../errors';
import { deleteEmployeeRecords, detachUsers } from '../lib/deletion';
import { requireAuth, superOnly } from '../middleware/auth';
import { asyncHandler, parse } from '../middleware/common';

export const organizationsRouter = Router();
organizationsRouter.use(requireAuth, superOnly);

organizationsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await prisma.organization.findMany({ orderBy: { name: 'asc' } });
    res.json({ items });
  }),
);

organizationsRouter.put('/:id', asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const data = parse(organizationInputSchema, req.body);
  if (!(await prisma.organization.findUnique({ where: { id } }))) throw notFound('Organization not found');
  res.json({ organization: await prisma.organization.update({ where: { id }, data }) });
}));

organizationsRouter.put('/:id/subscription', asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const data = parse(subscriptionInputSchema, req.body);
  if (!(await prisma.organization.findUnique({ where: { id } }))) throw notFound('Organization not found');
  res.json({ organization: await prisma.organization.update({ where: { id }, data }) });
}));

organizationsRouter.delete('/:id', asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  if (!(await prisma.organization.findUnique({ where: { id } }))) throw notFound('Organization not found');
  await prisma.$transaction(async (tx) => {
    const employees = await tx.employee.findMany({ where: { organizationId: id }, select: { id: true } });
    const users = await tx.user.findMany({ where: { organizationId: id, role: { not: 'SUPERNOVA' } }, select: { id: true } });
    await deleteEmployeeRecords(tx, employees.map((e) => e.id));
    await tx.expense.deleteMany({ where: { site: { organizationId: id } } });
    await tx.machineryRental.deleteMany({ where: { organizationId: id } });
    await detachUsers(tx, users.map((u) => u.id), req.user!.id);
    await tx.user.updateMany({ where: { organizationId: id, role: 'SUPERNOVA' }, data: { organizationId: null } });
    await tx.user.deleteMany({ where: { organizationId: id, role: { not: 'SUPERNOVA' } } });
    await tx.employee.deleteMany({ where: { organizationId: id } });
    await tx.site.deleteMany({ where: { organizationId: id } });
    await tx.organization.delete({ where: { id } });
  });
  res.json({ ok: true });
}));

organizationsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parse(organizationInputSchema, req.body);
    const organization = await prisma.organization.create({ data: { ...data, subscriptionEndsAt: addDays(todayISO(), TRIAL_DAYS) } });
    res.status(201).json({ organization });
  }),
);
