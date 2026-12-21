import { Router } from 'express';
import { Prisma } from '@prisma/client';
import {
  advanceInputSchema,
  advanceListQuerySchema,
  idSchema,
  isAdminRole,
  type AdvanceListResponse,
  type LedgerResponse,
} from '@ems/shared';
import { prisma } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, filteredScope, organizationScope, requireAuth, requireOrganization } from '../middleware/auth';
import { frozenChecker, isMonthFrozenFor } from '../lib/lock';
import { toAdvanceDto, toEmployeeRef } from '../lib/serialize';

export const advancesRouter = Router();
advancesRouter.use(requireAuth, requireOrganization);

const include = { employee: { select: { id: true, empCode: true, name: true, organization: true } }, createdBy: { select: { name: true } } } as const;

async function lockedFlags(organizationId: number | undefined, rows: Array<{ employeeId: number; paidOn: string }>) {
  const check = await frozenChecker(organizationId, rows.map((r) => ({ employeeId: r.employeeId, date: r.paidOn })));
  return (r: { employeeId: number; paidOn: string }) => check({ employeeId: r.employeeId, date: r.paidOn });
}

const LOCKED_MESSAGE = 'Payroll for that month is locked; advances can no longer be changed';

advancesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parse(advanceListQuerySchema, req.query);
    if (q.from && q.to && q.from > q.to) throw badRequest('"from" must not be after "to"');
    const isAdmin = isAdminRole(req.user!.role);
    const employeeId = isAdmin ? q.employeeId : (req.user!.employeeId ?? -1);
    const employee = filteredScope(req);

    const where: Prisma.AdvanceWhereInput = {
      employee,
      ...(employeeId ? { employeeId } : {}),
      ...(q.from || q.to ? { paidOn: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    };
    const rows = await prisma.advance.findMany({ where, include, orderBy: [{ paidOn: 'desc' }, { id: 'desc' }] });
    const isLocked = await lockedFlags(employee.organizationId, rows);
    const body: AdvanceListResponse = {
      items: rows.map((r) => toAdvanceDto(r, isLocked(r))),
      totalPaise: rows.reduce((sum, r) => sum + r.amountPaise, 0),
    };
    res.json(body);
  }),
);

advancesRouter.get(
  '/ledger/:employeeId',
  asyncHandler(async (req, res) => {
    const employeeId = parse(idSchema, req.params.employeeId);
    if (!isAdminRole(req.user!.role) && req.user!.employeeId !== employeeId) throw forbidden();
    const scope = organizationScope(req);
    const employee = await prisma.employee.findFirst({ where: { id: employeeId, ...scope }, include: { organization: true } });
    if (!employee) throw notFound('Employee not found');

    const rows = await prisma.advance.findMany({ where: { employeeId }, include, orderBy: [{ paidOn: 'asc' }, { id: 'asc' }] });
    const isLocked = await lockedFlags(scope.organizationId, rows);
    let running = 0;
    const body: LedgerResponse = {
      employee: toEmployeeRef(employee),
      entries: rows.map((r) => {
        running += r.amountPaise;
        return { ...toAdvanceDto(r, isLocked(r)), runningTotalPaise: running };
      }),
      totalPaise: running,
    };
    res.json(body);
  }),
);

advancesRouter.post(
  '/',
  adminOnly,
  asyncHandler(async (req, res) => {
    const input = parse(advanceInputSchema, req.body);
    const scope = organizationScope(req);
    const employee = await prisma.employee.findFirst({ where: { id: input.employeeId, ...scope } });
    if (!employee) throw badRequest('Unknown employee');
    if (employee.status !== 'ACTIVE' && req.user!.role !== 'SUPERNOVA') throw badRequest('Advances can only be given to ACTIVE employees');
    if (req.user!.role !== 'SUPERNOVA' && await isMonthFrozenFor(scope.organizationId, input.employeeId, input.paidOn)) throw conflict(LOCKED_MESSAGE);

    const created = await prisma.advance.create({
      data: { ...input, createdById: req.user!.id },
      include,
    });
    res.status(201).json({ advance: toAdvanceDto(created, false) });
  }),
);

advancesRouter.put(
  '/:id',
  adminOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(advanceInputSchema, req.body);
    const scope = organizationScope(req);
    const existing = await prisma.advance.findFirst({ where: { id, employee: scope } });
    if (!existing) throw notFound('Advance not found');

    const employee = await prisma.employee.findFirst({ where: { id: input.employeeId, ...scope } });
    if (!employee) throw badRequest('Unknown employee');
    if (employee.id !== existing.employeeId && employee.status !== 'ACTIVE' && req.user!.role !== 'SUPERNOVA') {
      throw badRequest('Advances can only be given to ACTIVE employees');
    }
    // Both the original and the new month/employee must be open for editing.
    if (req.user!.role !== 'SUPERNOVA' && ((await isMonthFrozenFor(scope.organizationId, existing.employeeId, existing.paidOn)) ||
        (await isMonthFrozenFor(scope.organizationId, input.employeeId, input.paidOn)))) {
      throw conflict(LOCKED_MESSAGE);
    }

    const updated = await prisma.advance.update({ where: { id }, data: input, include });
    res.json({ advance: toAdvanceDto(updated, false) });
  }),
);

advancesRouter.delete(
  '/:id',
  adminOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const scope = organizationScope(req);
    const existing = await prisma.advance.findFirst({ where: { id, employee: scope } });
    if (!existing) throw notFound('Advance not found');
    if (req.user!.role !== 'SUPERNOVA' && await isMonthFrozenFor(scope.organizationId, existing.employeeId, existing.paidOn)) {
      throw conflict(LOCKED_MESSAGE);
    }
    await prisma.advance.delete({ where: { id } });
    res.json({ ok: true });
  }),
);
