import { Router } from 'express';
import {
  attendanceBulkSchema,
  attendanceQuerySchema,
  daysInMonth,
  idSchema,
  isAdminRole,
  isoDateSchema,
  monthOf,
  monthRange,
  todayISO,
  type AttendanceRecordDto,
  type AttendanceStatus,
  type DayAttendanceResponse,
  type MonthAttendanceResponse,
} from '@ems/shared';
import { prisma } from '../db';
import { badRequest, conflict, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { requireAuth, adminOnly, superOnly } from '../middleware/auth';
import { frozenEmployeeIds } from '../lib/lock';

export const attendanceRouter = Router();
attendanceRouter.use(requireAuth);

const toDto = (r: { employeeId: number; date: string; status: string }): AttendanceRecordDto => ({
  employeeId: r.employeeId,
  date: r.date,
  status: r.status as AttendanceStatus,
});

// Admins see everyone; employees are always scoped to their own record.
attendanceRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parse(attendanceQuerySchema, req.query);
    const scopedEmployeeId = isAdminRole(req.user!.role) ? q.employeeId : (req.user!.employeeId ?? -1);

    if (q.date) {
      const records = await prisma.attendance.findMany({
        where: { date: q.date, ...(scopedEmployeeId ? { employeeId: scopedEmployeeId } : {}) },
        orderBy: { employeeId: 'asc' },
      });
      const { year, month } = monthOf(q.date);
      const locked = await frozenEmployeeIds(year, month);
      const body: DayAttendanceResponse = {
        date: q.date,
        records: records.map(toDto),
        lockedEmployeeIds: [...locked],
      };
      return res.json(body);
    }

    const { from, to } = monthRange(q.year!, q.month!);
    const records = await prisma.attendance.findMany({
      where: { date: { gte: from, lte: to }, ...(scopedEmployeeId ? { employeeId: scopedEmployeeId } : {}) },
      orderBy: [{ employeeId: 'asc' }, { date: 'asc' }],
    });
    const locked = await frozenEmployeeIds(q.year!, q.month!);
    const body: MonthAttendanceResponse = {
      month: q.month!,
      year: q.year!,
      daysInMonth: daysInMonth(q.year!, q.month!),
      records: records.map(toDto),
      lockedEmployeeIds: [...locked],
    };
    res.json(body);
  }),
);

attendanceRouter.post(
  '/bulk',
  adminOnly,
  asyncHandler(async (req, res) => {
    const { date, entries } = parse(attendanceBulkSchema, req.body);
    if (date > todayISO()) throw badRequest('Attendance cannot be marked for a future date');

    // Last entry wins if an employee appears twice.
    const byEmployee = new Map(entries.map((e) => [e.employeeId, e.status]));
    const ids = [...byEmployee.keys()];

    const employees = await prisma.employee.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, name: true } });
    const known = new Map(employees.map((e) => [e.id, e]));
    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length) throw badRequest('Unknown employee(s)', { employeeIds: unknown });
    const inactive = employees.filter((e) => e.status !== 'ACTIVE');
    if (inactive.length) {
      throw badRequest('Attendance can only be marked for ACTIVE employees', { employeeIds: inactive.map((e) => e.id) });
    }

    const { year, month } = monthOf(date);
    const frozen = await frozenEmployeeIds(year, month, ids);
    if (frozen.size) {
      throw conflict('Payroll for this month is locked; attendance can no longer be changed', {
        employeeIds: [...frozen],
      });
    }

    const adminId = req.user!.id;
    await prisma.$transaction(
      ids.map((employeeId) =>
        prisma.attendance.upsert({
          where: { employeeId_date: { employeeId, date } },
          create: { employeeId, date, status: byEmployee.get(employeeId)!, markedById: adminId },
          update: { status: byEmployee.get(employeeId)!, markedById: adminId },
        }),
      ),
    );

    res.json({ saved: ids.length, date });
  }),
);

// SuperNova only: permanently remove one saved attendance record, even in a locked month.
attendanceRouter.delete(
  '/:employeeId/:date',
  superOnly,
  asyncHandler(async (req, res) => {
    const employeeId = parse(idSchema, req.params.employeeId);
    const date = parse(isoDateSchema, req.params.date);
    const existing = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId, date } } });
    if (!existing) throw notFound('Attendance record not found');
    await prisma.attendance.delete({ where: { employeeId_date: { employeeId, date } } });
    res.json({ ok: true });
  }),
);
