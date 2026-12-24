import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { addDays } from './dates';
import { prisma } from '../src/db';
import { todayISO } from '@ems/shared';
import { ADMIN, EMP_USER, SUPER, app, createAdmin, createEmployee, createEmployeeUser, createSuperNova, loginAgent, resetDb, seedAttendance } from './helpers';

const today = todayISO();

describe('attendance API', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it('bulk-saves and upserts without duplicating rows', async () => {
    const agent = await loginAgent(ADMIN);
    const a = await createEmployee();
    const b = await createEmployee();
    const first = await agent.post('/api/attendance/bulk').send({
      date: today,
      entries: [
        { employeeId: a.id, status: 'PRESENT' },
        { employeeId: b.id, status: 'ABSENT' },
      ],
    });
    expect(first.status).toBe(200);
    expect(first.body.saved).toBe(2);

    await agent.post('/api/attendance/bulk').send({ date: today, entries: [{ employeeId: b.id, status: 'HALF_DAY' }] });
    expect(await prisma.attendance.count()).toBe(2);

    const day = await agent.get(`/api/attendance?date=${today}`);
    const statuses = Object.fromEntries(day.body.records.map((r: { employeeId: number; status: string }) => [r.employeeId, r.status]));
    expect(statuses).toEqual({ [a.id]: 'PRESENT', [b.id]: 'HALF_DAY' });
  });

  it('lets SuperNova delete a mark, and nobody else', async () => {
    await createSuperNova();
    const e = await createEmployee();
    await seedAttendance([{ employeeId: e.id, date: '2026-03-02', status: 'PRESENT' }]);
    const url = `/api/attendance/${e.id}/2026-03-02`;
    expect((await (await loginAgent(ADMIN)).delete(url)).status).toBe(403);
    expect((await (await loginAgent(SUPER)).delete(url)).status).toBe(200);
  });

  it('blocks future dates', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    const res = await agent
      .post('/api/attendance/bulk')
      .send({ date: addDays(today, 1), entries: [{ employeeId: e.id, status: 'PRESENT' }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/future/i);
  });

  it('rejects inactive and unknown employees and invalid statuses', async () => {
    const agent = await loginAgent(ADMIN);
    const inactive = await createEmployee({ status: 'INACTIVE' });
    const r1 = await agent.post('/api/attendance/bulk').send({ date: today, entries: [{ employeeId: inactive.id, status: 'PRESENT' }] });
    expect(r1.status).toBe(400);
    const r2 = await agent.post('/api/attendance/bulk').send({ date: today, entries: [{ employeeId: 9999, status: 'PRESENT' }] });
    expect(r2.status).toBe(400);
    const r3 = await agent.post('/api/attendance/bulk').send({ date: today, entries: [{ employeeId: inactive.id, status: 'LATE' }] });
    expect(r3.status).toBe(400);
    expect(r3.body.error).toBe('Validation failed');
  });

  it('blocks edits once that month payroll is LOCKED', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    const [y, m] = today.split('-').map(Number);
    await prisma.payroll.create({
      data: {
        employeeId: e.id, month: m, year: y, presentCount: 0, halfDayCount: 0, absentCount: 0, presentDays: 0,
        dailyRateSnapshotPaise: 100000, grossPaise: 0, advanceTotalPaise: 0, carryForwardPaise: 0, netPaise: 0, payablePaise: 0,
        status: 'LOCKED', lockedAt: new Date(),
      },
    });
    const res = await agent.post('/api/attendance/bulk').send({ date: today, entries: [{ employeeId: e.id, status: 'PRESENT' }] });
    expect(res.status).toBe(409);
    const view = await agent.get(`/api/attendance?date=${today}`);
    expect(view.body.lockedEmployeeIds).toContain(e.id);
  });

  it('returns a month grid and validates the query', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    await seedAttendance([
        { employeeId: e.id, date: '2026-03-01', status: 'PRESENT' },
        { employeeId: e.id, date: '2026-03-31', status: 'HALF_DAY' },
        { employeeId: e.id, date: '2026-04-01', status: 'PRESENT' },
    ]);
    const res = await agent.get('/api/attendance?month=3&year=2026');
    expect(res.status).toBe(200);
    expect(res.body.daysInMonth).toBe(31);
    expect(res.body.records).toHaveLength(2);
    expect((await agent.get('/api/attendance')).status).toBe(400);
    expect((await agent.get('/api/attendance?month=13&year=2026')).status).toBe(400);
  });

  it('lets employees read only their own attendance and never write', async () => {
    const mine = await createEmployee();
    const other = await createEmployee();
    await createEmployeeUser(mine.id);
    await seedAttendance([
      { employeeId: mine.id, date: '2026-03-02', status: 'PRESENT' },
      { employeeId: other.id, date: '2026-03-02', status: 'ABSENT' },
    ]);
    const agent = await loginAgent(EMP_USER);
    const res = await agent.get(`/api/attendance?month=3&year=2026&employeeId=${other.id}`);
    expect(res.body.records.map((r: { employeeId: number }) => r.employeeId)).toEqual([mine.id]);
    const write = await agent.post('/api/attendance/bulk').send({ date: today, entries: [{ employeeId: mine.id, status: 'PRESENT' }] });
    expect(write.status).toBe(403);
    expect((await request(app).get('/api/attendance?date=2026-03-02')).status).toBe(401);
  });
});
