import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { expenseInputSchema, expenseListQuerySchema, idSchema, type ExpenseListResponse } from '@ems/shared';
import { prisma } from '../db';
import { badRequest, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, requireAuth } from '../middleware/auth';
import { toExpenseDto } from '../lib/serialize';
import { containsInsensitive } from '../lib/dialect';

export const expensesRouter = Router();
expensesRouter.use(requireAuth, adminOnly);

const include = { site: { select: { id: true, name: true } }, createdBy: { select: { name: true } } } as const;

async function assertSiteExists(siteId: number) {
  if (!(await prisma.site.findUnique({ where: { id: siteId } }))) throw badRequest('Unknown site');
}

expensesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parse(expenseListQuerySchema, req.query);
    if (q.from && q.to && q.from > q.to) throw badRequest('"from" must not be after "to"');
    const where: Prisma.ExpenseWhereInput = {
      ...(q.siteId ? { siteId: q.siteId } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.from || q.to ? { spentOn: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.search ? { description: containsInsensitive(q.search) } : {}),
    };
    const rows = await prisma.expense.findMany({ where, include, orderBy: [{ spentOn: 'desc' }, { id: 'desc' }] });
    const body: ExpenseListResponse = {
      items: rows.map(toExpenseDto),
      totalPaise: rows.reduce((sum, r) => sum + r.amountPaise, 0),
    };
    res.json(body);
  }),
);

expensesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = parse(expenseInputSchema, req.body);
    await assertSiteExists(input.siteId);
    const created = await prisma.expense.create({ data: { ...input, createdById: req.user!.id }, include });
    res.status(201).json({ expense: toExpenseDto(created) });
  }),
);

expensesRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(expenseInputSchema, req.body);
    if (!(await prisma.expense.findUnique({ where: { id } }))) throw notFound('Expense not found');
    await assertSiteExists(input.siteId);
    const updated = await prisma.expense.update({ where: { id }, data: input, include });
    res.json({ expense: toExpenseDto(updated) });
  }),
);

expensesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    if (!(await prisma.expense.findUnique({ where: { id } }))) throw notFound('Expense not found');
    await prisma.expense.delete({ where: { id } });
    res.json({ ok: true });
  }),
);
