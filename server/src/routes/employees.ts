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
import { adminOnly, requireAuth, superOnly } from '../middleware/auth';
import { toEmployeeDto } from '../lib/serialize';
import { containsInsensitive } from '../lib/dialect';

export const employeesRouter = Router();
employeesRouter.use(requireAuth, adminOnly);

/** Next sequential code such as EMP006, based on the highest existing numeric suffix. */
async function nextEmpCode(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.employee.findMany({ select: { empCode: true } });
  const max = rows.reduce((m, r) => Math.max(m, Number(r.empCode.replace(/\D/g, '')) || 0), 0);
  return `EMP${String(max + 1).padStart(3, '0')}`;
}

employeesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, status } = parse(employeeListQuerySchema, req.query);
    const where: Prisma.EmployeeWhereInput = {};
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
      include: { user: { select: { id: true } } },
    });
    res.json({ items: employees.map((e) => toEmployeeDto(e, Boolean(e.user))) });
  }),
);

employeesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = parse(employeeCreateSchema, req.body);
    // Retry if two admins create an employee at the same instant and codes collide.
    for (let attempt = 0; ; attempt++) {
      try {
        const employee = await prisma.$transaction(async (tx) =>
          tx.employee.create({ data: { ...input, empCode: await nextEmpCode(tx) } }),
        );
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
    const employee = await prisma.employee.findUnique({ where: { id }, include: { user: { select: { id: true } } } });
    if (!employee) throw notFound('Employee not found');
    res.json({ employee: toEmployeeDto(employee, Boolean(employee.user)) });
  }),
);

employeesRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const input = parse(employeeInputSchema, req.body);
    const existing = await prisma.employee.findUnique({ where: { id } });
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
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) throw notFound('Employee not found');
    const employee = await prisma.employee.update({ where: { id }, data: { status } });
    res.json({ employee: toEmployeeDto(employee) });
  }),
);

// Creates (or resets) the login an employee uses to view their own records.
employeesRouter.put(
  '/:id/account',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { email, password } = parse(employeeAccountSchema, req.body);
    const employee = await prisma.employee.findUnique({ where: { id }, include: { user: true } });
    if (!employee) throw notFound('Employee not found');
    const taken = await prisma.user.findUnique({ where: { email } });
    if (taken && taken.employeeId !== id) throw conflict('That email is already in use');
    const passwordHash = await bcrypt.hash(password, 10);
    if (employee.user) {
      await prisma.user.update({ where: { id: employee.user.id }, data: { email, passwordHash } });
    } else {
      await prisma.user.create({
        data: { email, passwordHash, name: employee.name, role: 'EMPLOYEE', employeeId: id },
      });
    }
    res.json({ ok: true });
  }),
);

// SuperNova only: permanently delete an employee together with their attendance, advances,
// payrolls and login. Admins deactivate instead.
employeesRouter.delete(
  '/:id',
  superOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) throw notFound('Employee not found');
    const [payrolls, advances, attendance] = await prisma.$transaction([
      prisma.payroll.deleteMany({ where: { employeeId: id } }),
      prisma.advance.deleteMany({ where: { employeeId: id } }),
      prisma.attendance.deleteMany({ where: { employeeId: id } }),
      prisma.user.deleteMany({ where: { employeeId: id, role: 'EMPLOYEE' } }),
      prisma.employee.delete({ where: { id } }),
    ]);
    res.json({ deleted: { payrolls: payrolls.count, advances: advances.count, attendance: attendance.count } });
  }),
);
