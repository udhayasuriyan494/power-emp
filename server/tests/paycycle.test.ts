import { beforeEach, describe, expect, it } from 'vitest';
import { payPeriods } from '@ems/shared';
import { prisma } from '../src/db';
import { ADMIN, createAdmin, createEmployee, loginAgent, resetDb, seedAttendance } from './helpers';

type Agent = Awaited<ReturnType<typeof loginAgent>>;
const day = (m: number, d: number) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

describe('payPeriods', () => {
  const ranges = (cycle: number | null, month = 1) => payPeriods(2026, month, cycle).map((p) => [p.from.slice(8), p.to.slice(8)]);
  it('splits a month into blocks of the cycle length', () => {
    expect(ranges(null)).toEqual([['01', '31']]);
    expect(ranges(10)).toEqual([['01', '10'], ['11', '20'], ['21', '31']]);
    expect(ranges(15)).toEqual([['01', '15'], ['16', '31']]);
    expect(ranges(20, 2)).toEqual([['01', '20'], ['21', '28']]);
    expect(ranges(15, 4)).toEqual([['01', '15'], ['16', '30']]);
  });
});

describe('pay-cycle payroll', () => {
  let admin: Agent;
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    admin = await loginAgent(ADMIN);
  });

  it('stores the cycle on the employee and rejects unsupported values', async () => {
    const body = { name: 'Ravi Kumar', phone: '9876543210', designation: 'Site A', joinDate: '2024-01-01', dailyRatePaise: 100000, status: 'ACTIVE' };
    const ok = await admin.post('/api/employees').send({ ...body, payCycleDays: 15 });
    expect(ok.body.employee.payCycleDays).toBe(15);
    expect((await admin.post('/api/employees').send({ ...body, payCycleDays: 7 })).status).toBe(400);
    expect((await admin.post('/api/employees').send(body)).body.employee.payCycleDays).toBeNull();
  });

  it('generates payroll for a custom date range and rejects overlaps', async () => {
    const e = await createEmployee({ dailyRatePaise: 100000 });
    await seedAttendance(Array.from({ length: 5 }, (_, i) => ({ employeeId: e.id, date: day(1, i + 3), status: 'PRESENT' })));
    const gen = await admin.post('/api/payroll/generate').send({ from: day(1, 3), to: day(1, 12) });
    expect(gen.body.generated).toBe(1);
    const items = (await admin.get('/api/payroll?month=1&year=2026')).body.items;
    expect(items[0]).toMatchObject({ periodFrom: day(1, 3), periodTo: day(1, 12), grossPaise: 500000 });
    expect((await admin.post('/api/payroll/generate').send({ from: day(1, 3), to: day(1, 12) })).status).toBe(200);
    expect((await admin.post('/api/payroll/generate').send({ from: day(1, 10), to: day(1, 20) })).status).toBe(409);
    expect((await admin.post('/api/payroll/generate').send({ from: day(1, 20), to: day(1, 10) })).status).toBe(400);
    expect((await admin.post('/api/payroll/generate').send({ from: '2999-01-01', to: '2999-01-05' })).status).toBe(400);
  });

  it('generates one payroll per period with its own totals and carry-forward, and freezes only that period', async () => {
    const e = await createEmployee({ dailyRatePaise: 100000 });
    await prisma.employee.update({ where: { id: e.id }, data: { payCycleDays: 15 } });
    await seedAttendance([
      ...Array.from({ length: 15 }, (_, i) => ({ employeeId: e.id, date: day(1, i + 1), status: 'PRESENT' })),
      { employeeId: e.id, date: day(1, 16), status: 'PRESENT' },
    ]);
    await admin.post('/api/advances').send({ employeeId: e.id, paidOn: day(1, 5), amountPaise: 2000000, mode: 'CASH' });

    const gen = await admin.post('/api/payroll/generate').send({ month: 1, year: 2026 });
    expect(gen.body.generated).toBe(2);
    const items = (await admin.get('/api/payroll?month=1&year=2026')).body.items;
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ periodIndex: 1, periodFrom: day(1, 1), periodTo: day(1, 15), grossPaise: 1500000, advanceTotalPaise: 2000000, netPaise: -500000, payablePaise: 0 });
    // The deficit of period 1 carries into period 2
    expect(items[1]).toMatchObject({ periodIndex: 2, periodFrom: day(1, 16), periodTo: day(1, 31), presentDays: 1, carryForwardPaise: 500000, netPaise: -400000 });

    await admin.patch(`/api/payroll/${items[0].id}/lock`);
    const first = await admin.post('/api/attendance/bulk').send({ date: day(1, 3), entries: [{ employeeId: e.id, status: 'ABSENT' }] });
    expect(first.status).toBe(409);
    const second = await admin.post('/api/attendance/bulk').send({ date: day(1, 20), entries: [{ employeeId: e.id, status: 'ABSENT' }] });
    expect(second.status).toBe(200);
    expect((await admin.post('/api/advances').send({ employeeId: e.id, paidOn: day(1, 6), amountPaise: 100, mode: 'CASH' })).status).toBe(409);
    expect((await admin.post('/api/advances').send({ employeeId: e.id, paidOn: day(1, 20), amountPaise: 100, mode: 'CASH' })).status).toBe(201);

    const again = await admin.post('/api/payroll/generate').send({ month: 1, year: 2026 });
    expect(again.body).toMatchObject({ generated: 1, skipped: 1 });
  });
});
