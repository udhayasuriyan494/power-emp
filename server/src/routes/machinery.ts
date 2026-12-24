import { Router } from 'express';
import { Prisma } from '@prisma/client';
import {
  idSchema,
  machineryListQuerySchema,
  machineryPaymentSchema,
  machineryRentalInputSchema,
  type MachineryListResponse,
  type MachineryRentalDto,
  type RentalUnit,
} from '@ems/shared';
import { prisma } from '../db';
import { badRequest, conflict, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, creationOrganizationId, filteredScope, organizationScope, requireAuth, requireOrganization } from '../middleware/auth';
import { containsInsensitive } from '../lib/dialect';

export const machineryRouter = Router();
machineryRouter.use(requireAuth, adminOnly, requireOrganization);

const include = { organization: { select: { id: true, name: true, contact: true } } } as const;
type Row = Prisma.MachineryRentalGetPayload<{ include: typeof include }>;

const toDto = (r: Row): MachineryRentalDto => ({
  id: r.id,
  billNo: r.billNo,
  machine: r.machine,
  party: r.party,
  partyPhone: r.partyPhone,
  location: r.location,
  unit: r.unit as RentalUnit,
  ratePaise: r.ratePaise,
  quantity: r.quantity,
  amountPaise: r.amountPaise,
  paidPaise: r.paidPaise,
  balancePaise: r.amountPaise - r.paidPaise,
  startDate: r.startDate,
  endDate: r.endDate,
  notes: r.notes,
  createdAt: r.createdAt.toISOString(),
  organization: r.organization,
});

async function nextBillNo(tx: Prisma.TransactionClient, organizationId: number): Promise<string> {
  const last = await tx.machineryRental.findFirst({ where: { organizationId }, orderBy: { id: 'desc' }, select: { billNo: true } });
  const n = last ? Number(last.billNo.replace(/\D/g, '')) || 0 : 0;
  return `MR-${String(n + 1).padStart(4, '0')}`;
}

// The balance checks are only valid if the amounts they read are still current when we write
async function updateIfUnchanged(
  { id, amountPaise, paidPaise }: { id: number; amountPaise: number; paidPaise: number },
  data: Prisma.MachineryRentalUpdateManyMutationInput,
): Promise<Row> {
  const { count } = await prisma.machineryRental.updateMany({ where: { id, amountPaise, paidPaise }, data });
  if (!count) throw conflict('This bill was changed by someone else. Reload and try again.');
  return prisma.machineryRental.findUniqueOrThrow({ where: { id }, include });
}

machineryRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parse(machineryListQuerySchema, req.query);
    if (q.from && q.to && q.from > q.to) throw badRequest('"from" must not be after "to"');
    const where: Prisma.MachineryRentalWhereInput = {
      ...filteredScope(req),
      ...(q.from || q.to ? { startDate: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
      ...(q.search
        ? { OR: [{ machine: containsInsensitive(q.search) }, { party: containsInsensitive(q.search) }, { billNo: containsInsensitive(q.search) }] }
        : {}),
    };
    let rows = await prisma.machineryRental.findMany({ where, include, orderBy: [{ startDate: 'desc' }, { id: 'desc' }] });
    if (q.payment) {
      rows = rows.filter((r) => {
        const state = r.paidPaise >= r.amountPaise ? 'PAID' : r.paidPaise > 0 ? 'PARTIAL' : 'UNPAID';
        return state === q.payment;
      });
    }
    const amountPaise = rows.reduce((s, r) => s + r.amountPaise, 0);
    const paidPaise = rows.reduce((s, r) => s + r.paidPaise, 0);
    const body: MachineryListResponse = { items: rows.map(toDto), totals: { amountPaise, paidPaise, balancePaise: amountPaise - paidPaise } };
    res.json(body);
  }),
);

machineryRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { organizationId: requestedId, ...input } = parse(machineryRentalInputSchema, req.body);
    const organizationId = await creationOrganizationId(req, requestedId);
    const amountPaise = Math.round(input.quantity * input.ratePaise);
    // Retry if two bills are raised at the same instant and the bill number collides.
    for (let attempt = 0; ; attempt++) {
      try {
        const created = await prisma.$transaction(async (tx) =>
          tx.machineryRental.create({
            data: { ...input, organizationId, amountPaise, billNo: await nextBillNo(tx, organizationId), createdById: req.user!.id },
            include,
          }),
        );
        return res.status(201).json({ rental: toDto(created) });
      } catch (err) {
        const clash = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
        if (!clash || attempt >= 3) throw err;
      }
    }
  }),
);

machineryRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { organizationId: _ignored, ...input } = parse(machineryRentalInputSchema, req.body);
    const existing = await prisma.machineryRental.findFirst({ where: { id, ...organizationScope(req) } });
    if (!existing) throw notFound('Rental not found');
    const amountPaise = Math.round(input.quantity * input.ratePaise);
    if (existing.paidPaise > amountPaise) throw badRequest('Bill amount cannot be lower than the payments already received');
    res.json({ rental: toDto(await updateIfUnchanged(existing, { ...input, amountPaise })) });
  }),
);

machineryRouter.post(
  '/:id/payments',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { amountPaise } = parse(machineryPaymentSchema, req.body);
    const existing = await prisma.machineryRental.findFirst({ where: { id, ...organizationScope(req) } });
    if (!existing) throw notFound('Rental not found');
    if (existing.paidPaise + amountPaise > existing.amountPaise) throw badRequest('Payment exceeds the balance due');
    res.json({ rental: toDto(await updateIfUnchanged(existing, { paidPaise: existing.paidPaise + amountPaise })) });
  }),
);

machineryRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const deleted = await prisma.machineryRental.deleteMany({ where: { id, ...organizationScope(req) } });
    if (!deleted.count) throw notFound('Rental not found');
    res.json({ ok: true });
  }),
);
