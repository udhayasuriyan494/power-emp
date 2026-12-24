import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import {
  employeeAccountSchema,
  employeeCreateSchema,
  employeeInputSchema,
  employeeListQuerySchema,
  employeeStatusSchema,
  idSchema,
} from '@ems/shared';
import { prisma } from '../db';
import { conflict, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, creationOrganizationId, organizationScope, requireAuth, superOnly } from '../middleware/auth';
import { deleteEmployeeRecords, detachUsers } from '../lib/deletion';
import { toEmployeeDto } from '../lib/serialize';
import { containsInsensitive } from '../lib/dialect';
import { assertEmployeeSeat } from '../lib/subscription';

export const employeesRouter = Router();
employeesRouter.use(requireAuth, adminOnly);

/** Next sequential code such as EMP006, based on the highest existing numeric suffix. */
async function nextEmpCode(tx: Prisma.TransactionClient, organizationId: number): Promise<string> {
  const rows = await tx.employee.findMany({ where: { organizationId }, select: { empCode: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(r.empCode.replace(/\D/g, '')) || 0), 0);
  return `EMP${String(max + 1).padStart(3, '0')}`;
}

employeesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, status } = parse(employeeListQuerySchema, req.query);
    const where: Prisma.EmployeeWhereInput = organizationScope(req);
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { name: containsInsensitive(search) },
        { empCode: containsInsensitive(search) },
        { phone: containsInsensitive(search) },
        { designation: containsInsensitive(search) },
      ];
    }
    const employees = await prisma.employee.findMany({
      where,
      orderBy: { empCode: 'asc' },
      include: { user: { select: { id: true, email: true } }, organization: true },
    });
    res.json({ items: employees.map((e) => toEmployeeDto(e, Boolean(e.user), e.user?.email ?? null)) });
  }),
);

employeesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = parse(employeeCreateSchema, req.body);
    const { organizationId: requestedId, ...data } = input;
    const organizationId = await creationOrganizationId(req, requestedId);
    // Retry if two admins create an employee at the same instant and codes collide.
    for (let attempt = 0; ; attempt++) {
      try {
        const employee = await prisma.$transaction(async (tx) => {
          if (data.status === 'ACTIVE') await assertEmployeeSeat(tx, req.user!, organizationId);
          return tx.employee.create({ data: { ...data, organizationId, empCode: await nextEmpCode(tx, organizationId) }, include: { organization: true } });
        });
        return res.status(201).json({ employee: toEmployeeDto(employee, false) });
      } catch (err) {
        const isCodeClash = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
        if (!isCodeClash || attempt >= 3) throw err;
      }
    }
  }),
);

employeesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const employee = await prisma.employee.findFirst({
      where: { id, ...organizationScope(req) }, include: { user: { select: { id: true, email: true } }, organization: true },
    });
    if (!employee) throw notFound('Employee not found');
    res.json({ employee: toEmployeeDto(employee, Boolean(employee.user), employee.user?.email ?? null) });
  }),
);

employeesRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(employeeInputSchema, req.body);
    const existing = await prisma.employee.findFirst({ where: { id, ...organizationScope(req) } });
    if (!existing) throw notFound('Employee not found');
    // Payroll rows keep their own dailyRateSnapshotPaise, so changing the rate never rewrites history.
    const employee = await prisma.employee.update({ where: { id }, data: input });
    res.json({ employee: toEmployeeDto(employee) });
  }),
);

employeesRouter.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { status } = parse(employeeStatusSchema, req.body);
    const existing = await prisma.employee.findFirst({ where: { id, ...organizationScope(req) } });
    if (!existing) throw notFound('Employee not found');
    const employee = await prisma.$transaction(async (tx) => {
      if (status === 'ACTIVE' && existing.status !== 'ACTIVE') await assertEmployeeSeat(tx, req.user!, existing.organizationId);
      return tx.employee.update({ where: { id }, data: { status } });
    });
    res.json({ employee: toEmployeeDto(employee) });
  }),
);

// Creates (or resets) the login an employee uses to view their own records.
employeesRouter.put(
  '/:id/account',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { email, password } = parse(employeeAccountSchema, req.body);
    const scope = organizationScope(req);
    const employee = await prisma.employee.findFirst({ where: { id, ...scope }, include: { user: true } });
    if (!employee) throw notFound('Employee not found');
    const taken = await prisma.user.findUnique({ where: { email } });
    if (taken && taken.employeeId !== id) throw conflict('That email is already in use');
    const passwordHash = await bcrypt.hash(password, 10);
    if (employee.user) {
      await prisma.user.update({ where: { id: employee.user.id }, data: { email, passwordHash, sessionId: null } });
    } else {
      await prisma.user.create({
        data: { email, passwordHash, name: employee.name, role: 'EMPLOYEE', employeeId: id, organizationId: employee.organizationId },
      });
    }
    res.json({ ok: true });
  }),
);

employeesRouter.delete('/:id/account', superOnly, asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const employee = await prisma.employee.findUnique({ where: { id }, include: { user: true } });
  if (!employee || !employee.user) throw notFound('Employee login not found');
  const userId = employee.user.id;
  await prisma.$transaction(async (tx) => {
    await detachUsers(tx, [userId], req.user!.id);
    await tx.user.delete({ where: { id: userId } });
  });
  res.json({ ok: true });
}));

employeesRouter.delete('/:id', superOnly, asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  if (!(await prisma.employee.findUnique({ where: { id } }))) throw notFound('Employee not found');
  await prisma.$transaction(async (tx) => {
    const users = await tx.user.findMany({ where: { employeeId: id }, select: { id: true } });
    await deleteEmployeeRecords(tx, [id]);
    await detachUsers(tx, users.map((u) => u.id), req.user!.id);
    await tx.user.deleteMany({ where: { employeeId: id } });
    await tx.employee.delete({ where: { id } });
  });
  res.json({ ok: true });
}));
