import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { WIPE_CONFIRMATION } from '@ems/shared';
import { prisma } from '../src/db';
import {
  ADMIN, EMP_USER, SUPER, app, createAdmin, createEmployee, createEmployeeUser, createSuperNova, loginAgent, resetDb, seedAttendance,
} from './helpers';

type Agent = Awaited<ReturnType<typeof loginAgent>>;

async function seedEmployeeData(admin: Agent) {
  const emp = await createEmployee();
  await createEmployeeUser(emp.id);
  await seedAttendance([
    { employeeId: emp.id, date: '2026-01-01', status: 'PRESENT' },
    { employeeId: emp.id, date: '2026-01-02', status: 'PRESENT' },
  ]);
  await admin.post('/api/advances').send({ employeeId: emp.id, amountPaise: 50000, paidOn: '2026-01-05', mode: 'CASH' });
  await admin.post('/api/payroll/generate').send({ month: 1, year: 2026 });
  return emp;
}

describe('SuperNova role', () => {
  let admin: Agent;
  let nova: Agent;
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    await createSuperNova();
    admin = await loginAgent(ADMIN);
    nova = await loginAgent(SUPER);
  });

  it('signs in as SUPERNOVA and keeps every admin capability', async () => {
    expect((await nova.get('/api/auth/me')).body.user.role).toBe('SUPERNOVA');
    const emp = await nova.post('/api/employees').send({ name: 'Asha Rao', phone: '9876543210', designation: 'Cook', joinDate: '2025-02-01', dailyRatePaise: 85050 });
    expect(emp.status).toBe(201);
    expect((await nova.get('/api/dashboard')).body.role).toBe('ADMIN'); // admin-style dashboard
    expect((await nova.post('/api/payroll/generate').send({ month: 1, year: 2026 })).status).toBe(200);
  });

  it('is the only role that can permanently delete an employee, with all their records', async () => {
    const emp = await seedEmployeeData(admin);
    expect((await admin.delete(`/api/employees/${emp.id}`)).status).toBe(403);
    const employeeUser = await loginAgent(EMP_USER);
    expect((await employeeUser.delete(`/api/employees/${emp.id}`)).status).toBe(403);
    expect((await request(app).delete(`/api/employees/${emp.id}`)).status).toBe(401);

    const res = await nova.delete(`/api/employees/${emp.id}`);
    expect(res.status).toBe(200);
    expect(res.body.deleted).toEqual({ payrolls: 1, advances: 1, attendance: 2 });
    expect(await prisma.employee.count()).toBe(0);
    expect(await prisma.attendance.count()).toBe(0);
    expect(await prisma.advance.count()).toBe(0);
    expect(await prisma.payroll.count()).toBe(0);
    expect(await prisma.user.count({ where: { role: 'EMPLOYEE' } })).toBe(0);
    expect(await prisma.user.count({ where: { role: { in: ['ADMIN', 'SUPERNOVA'] } } })).toBe(2);
    expect((await nova.delete(`/api/employees/${emp.id}`)).status).toBe(404);
  });

  it('can delete advances in locked months; admins cannot', async () => {
    const emp = await seedEmployeeData(admin);
    const { id: payrollId } = (await admin.get('/api/payroll?month=1&year=2026')).body.items[0];
    await admin.patch(`/api/payroll/${payrollId}/lock`);
    const advance = await prisma.advance.findFirstOrThrow({ where: { employeeId: emp.id } });

    expect((await admin.delete(`/api/advances/${advance.id}`)).status).toBe(409);
    expect((await nova.delete(`/api/advances/${advance.id}`)).status).toBe(200);
    expect(await prisma.advance.count()).toBe(0);
  });

  it('can delete a single attendance record even in a locked month', async () => {
    const emp = await seedEmployeeData(admin);
    const { id: payrollId } = (await admin.get('/api/payroll?month=1&year=2026')).body.items[0];
    await admin.patch(`/api/payroll/${payrollId}/lock`);

    expect((await admin.delete(`/api/attendance/${emp.id}/2026-01-01`)).status).toBe(403);
    expect((await nova.delete(`/api/attendance/${emp.id}/2026-01-01`)).status).toBe(200);
    expect(await prisma.attendance.count()).toBe(1);
    expect((await nova.delete(`/api/attendance/${emp.id}/2026-01-01`)).status).toBe(404);
    expect((await nova.delete(`/api/attendance/${emp.id}/not-a-date`)).status).toBe(400);
  });

  it('can delete a payroll row in any status, or a whole month', async () => {
    const emp = await seedEmployeeData(admin);
    const other = await createEmployee();
    await seedAttendance([{ employeeId: other.id, date: '2026-01-03', status: 'PRESENT' }]);
    await admin.post('/api/payroll/generate').send({ month: 1, year: 2026 });
    const rows = (await admin.get('/api/payroll?month=1&year=2026')).body.items as Array<{ id: number; employeeId: number }>;
    const mine = rows.find((r) => r.employeeId === emp.id)!;
    await admin.patch(`/api/payroll/${mine.id}/lock`);
    await admin.patch(`/api/payroll/${mine.id}/pay`);

    expect((await admin.delete(`/api/payroll/${mine.id}`)).status).toBe(403);
    expect((await nova.delete(`/api/payroll/${mine.id}`)).status).toBe(200); // PAID row
    expect((await nova.delete('/api/payroll/9999')).status).toBe(404);

    expect((await admin.delete('/api/payroll/month?month=1&year=2026')).status).toBe(403);
    const month = await nova.delete('/api/payroll/month?month=1&year=2026');
    expect(month.body).toEqual({ deleted: 1 });
    expect((await nova.delete('/api/payroll/month?month=13&year=2026')).status).toBe(400);
  });

  it('wipes all business data only with the confirmation phrase and keeps staff accounts', async () => {
    await seedEmployeeData(admin);
    expect((await admin.post('/api/supernova/wipe').send({ confirm: WIPE_CONFIRMATION })).status).toBe(403);
    expect((await admin.get('/api/supernova/stats')).status).toBe(403);

    expect((await nova.post('/api/supernova/wipe').send({})).status).toBe(400);
    expect((await nova.post('/api/supernova/wipe').send({ confirm: 'yes' })).status).toBe(400);
    expect(await prisma.employee.count()).toBe(1); // nothing deleted yet

    const stats = await nova.get('/api/supernova/stats');
    expect(stats.body).toEqual({ employees: 1, attendance: 2, advances: 1, payrolls: 1, employeeLogins: 1 });

    const wipe = await nova.post('/api/supernova/wipe').send({ confirm: WIPE_CONFIRMATION });
    expect(wipe.status).toBe(200);
    expect(wipe.body.deleted).toEqual(stats.body);
    expect((await nova.get('/api/supernova/stats')).body).toEqual({ employees: 0, attendance: 0, advances: 0, payrolls: 0, employeeLogins: 0 });
    expect(await prisma.user.count()).toBe(2); // admin + supernova survive
    expect((await nova.get('/api/auth/me')).status).toBe(200);
  });
});
