import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import {
  ADMIN, EMP_USER, createAdmin, createEmployee, createEmployeeUser, loginAgent, resetDb, seedAttendance,
} from './helpers';

type Agent = Awaited<ReturnType<typeof loginAgent>>;

const day = (m: number, d: number) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

async function mark(emp: number, month: number, statuses: Array<'PRESENT' | 'HALF_DAY' | 'ABSENT'>) {
  await seedAttendance(statuses.map((status, i) => ({ employeeId: emp, date: day(month, i + 1), status })));
}
const advance = (agent: Agent, employeeId: number, paidOn: string, amountPaise: number) =>
  agent.post('/api/advances').send({ employeeId, paidOn, amountPaise, mode: 'CASH' });
const generate = (agent: Agent, month: number, year = 2026) => agent.post('/api/payroll/generate').send({ month, year });
const list = (agent: Agent, month: number, year = 2026) => agent.get(`/api/payroll?month=${month}&year=${year}`);

describe('payroll API', () => {
  let admin: Agent;
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    admin = await loginAgent(ADMIN);
  });

  it('generates payroll from attendance, advances and the current rate', async () => {
    const a = await createEmployee({ dailyRatePaise: 100000 });
    const b = await createEmployee({ dailyRatePaise: 72550 });
    await createEmployee({ status: 'INACTIVE' });
    await mark(a.id, 1, ['PRESENT', 'PRESENT', 'PRESENT', 'HALF_DAY', 'HALF_DAY', 'ABSENT']);
    await mark(b.id, 1, ['PRESENT', 'ABSENT']);
    await advance(admin, a.id, day(1, 10), 150000);
    await advance(admin, a.id, day(2, 1), 999999); // different month: ignored

    const gen = await generate(admin, 1);
    expect(gen.status).toBe(200);
    expect(gen.body).toMatchObject({ generated: 2, skipped: 0, status: 'DRAFT' });

    const res = await list(admin, 1);
    expect(res.body.items).toHaveLength(2); // inactive employees are excluded
    const pa = res.body.items.find((p: { employeeId: number }) => p.employeeId === a.id);
    expect(pa).toMatchObject({
      presentCount: 3, halfDayCount: 2, absentCount: 1, presentDays: 4,
      dailyRateSnapshotPaise: 100000, grossPaise: 400000, advanceTotalPaise: 150000,
      carryForwardPaise: 0, netPaise: 250000, payablePaise: 250000, status: 'DRAFT',
    });
    expect(res.body.totals).toMatchObject({ grossPaise: 400000 + 72550, advanceTotalPaise: 150000, payablePaise: 250000 + 72550 });
    expect(res.body.status).toBe('DRAFT');
  });

  it('regenerates DRAFT payrolls but never touches frozen ones', async () => {
    const a = await createEmployee();
    const b = await createEmployee();
    await mark(a.id, 1, ['PRESENT']);
    await mark(b.id, 1, ['PRESENT']);
    await generate(admin, 1);

    const rows = (await list(admin, 1)).body.items;
    await admin.patch(`/api/payroll/${rows.find((r: { employeeId: number }) => r.employeeId === a.id).id}/lock`);
    await seedAttendance([{ employeeId: a.id, date: day(1, 2), status: 'PRESENT' }, { employeeId: b.id, date: day(1, 2), status: 'PRESENT' }]);

    const again = await generate(admin, 1);
    expect(again.body).toMatchObject({ generated: 1, skipped: 1, status: 'MIXED' });
    const after = (await list(admin, 1)).body.items;
    expect(after.find((r: { employeeId: number }) => r.employeeId === a.id).presentDays).toBe(1); // frozen
    expect(after.find((r: { employeeId: number }) => r.employeeId === b.id).presentDays).toBe(2); // refreshed
    expect(await prisma.payroll.count()).toBe(2); // no duplicates
  });

  it('carries a negative net into the next month and pays nothing this month', async () => {
    const e = await createEmployee({ dailyRatePaise: 100000 });
    await mark(e.id, 1, ['PRESENT', 'PRESENT', 'PRESENT']); // gross 3,000
    await advance(admin, e.id, day(1, 15), 500000); // advance 5,000
    await seedAttendance([{ employeeId: e.id, date: day(2, 1), status: 'PRESENT' }, { employeeId: e.id, date: day(2, 2), status: 'PRESENT' }, { employeeId: e.id, date: day(2, 3), status: 'PRESENT' }, { employeeId: e.id, date: day(2, 4), status: 'PRESENT' }, { employeeId: e.id, date: day(2, 5), status: 'PRESENT' }]);

    await generate(admin, 1);
    const jan = (await list(admin, 1)).body.items[0];
    expect(jan).toMatchObject({ grossPaise: 300000, netPaise: -200000, payablePaise: 0, carryForwardPaise: 0 });

    await generate(admin, 2);
    const feb = (await list(admin, 2)).body.items[0];
    expect(feb).toMatchObject({ grossPaise: 500000, carryForwardPaise: 200000, netPaise: 300000, payablePaise: 300000 });
  });

  it('keeps past payroll snapshots when the daily rate changes', async () => {
    const e = await createEmployee({ dailyRatePaise: 80000 });
    await mark(e.id, 1, ['PRESENT', 'PRESENT']);
    await seedAttendance([{ employeeId: e.id, date: day(2, 1), status: 'PRESENT' }, { employeeId: e.id, date: day(2, 2), status: 'PRESENT' }]);
    await generate(admin, 1);
    const jan = (await list(admin, 1)).body.items[0];
    await admin.patch(`/api/payroll/${jan.id}/lock`);

    const put = await admin.put(`/api/employees/${e.id}`).send({ name: 'Renamed', phone: '9876543210', designation: 'Lead', joinDate: '2024-01-01', dailyRatePaise: 95000 });
    expect(put.status).toBe(200);

    const janAfter = (await list(admin, 1)).body.items[0];
    expect(janAfter).toMatchObject({ dailyRateSnapshotPaise: 80000, grossPaise: 160000 });

    await generate(admin, 2);
    expect((await list(admin, 2)).body.items[0]).toMatchObject({ dailyRateSnapshotPaise: 95000, grossPaise: 190000 });
  });

  it('enforces DRAFT → LOCKED → PAID and freezes attendance and advances once locked', async () => {
    const e = await createEmployee();
    await mark(e.id, 1, ['PRESENT']);
    await generate(admin, 1);
    const { id } = (await list(admin, 1)).body.items[0];

    expect((await admin.patch(`/api/payroll/${id}/pay`)).status).toBe(409); // must lock first
    const locked = await admin.patch(`/api/payroll/${id}/lock`);
    expect(locked.body.payroll.status).toBe('LOCKED');
    expect(locked.body.payroll.lockedAt).toBeTruthy();
    expect((await admin.patch(`/api/payroll/${id}/lock`)).status).toBe(409);

    expect((await admin.post('/api/attendance/bulk').send({ date: day(1, 1), entries: [{ employeeId: e.id, status: 'ABSENT' }] })).status).toBe(409);
    expect((await advance(admin, e.id, day(1, 20), 1000)).status).toBe(409);

    const paid = await admin.patch(`/api/payroll/${id}/pay`);
    expect(paid.body.payroll.status).toBe('PAID');
    expect((await admin.patch(`/api/payroll/${id}/pay`)).status).toBe(409);
    expect((await advance(admin, e.id, day(1, 20), 1000)).status).toBe(409); // PAID stays frozen
    expect((await admin.patch('/api/payroll/9999/lock')).status).toBe(404);
  });

  it('validates the request and blocks future months', async () => {
    expect((await admin.post('/api/payroll/generate').send({ month: 13, year: 2026 })).status).toBe(400);
    expect((await admin.post('/api/payroll/generate').send({ month: '1', year: 2026 })).status).toBe(400);
    expect((await admin.post('/api/payroll/generate').send({ month: 1, year: 2099 })).status).toBe(400);
    expect((await admin.get('/api/payroll')).status).toBe(400);
    const empty = await list(admin, 5);
    expect(empty.body).toMatchObject({ status: 'NOT_GENERATED', items: [] });
  });

  it('returns a payslip with the month’s advances', async () => {
    const e = await createEmployee({ dailyRatePaise: 100000 });
    await mark(e.id, 1, ['PRESENT', 'PRESENT']);
    await advance(admin, e.id, day(1, 5), 20000);
    await advance(admin, e.id, day(1, 9), 10000);
    await generate(admin, 1);
    const { id } = (await list(admin, 1)).body.items[0];
    const res = await admin.get(`/api/payroll/${id}/payslip`);
    expect(res.status).toBe(200);
    expect(res.body.employee.empCode).toBe(e.empCode);
    expect(res.body.payroll.netPaise).toBe(170000);
    expect(res.body.advances.map((a: { amountPaise: number }) => a.amountPaise)).toEqual([20000, 10000]);
    expect(typeof res.body.company).toBe('string');
  });

  it('exports CSV with a totals row', async () => {
    const e = await createEmployee({ name: '=HYPERLINK("x")', dailyRatePaise: 100050 });
    await mark(e.id, 1, ['PRESENT', 'HALF_DAY']);
    expect((await admin.get('/api/payroll/export?month=1&year=2026')).status).toBe(404);
    await generate(admin, 1);
    const res = await admin.get('/api/payroll/export?month=1&year=2026');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toContain('payroll-2026-01.csv');
    const lines = res.text.replace('\uFEFF', '').trim().split('\r\n');
    expect(lines[0]).toContain('"Emp Code"');
    expect(lines[1]).toContain('1.5'); // present days
    expect(lines[1]).toContain('1500.75'); // 1.5 × 1000.50
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"")"`); // formula neutralised
    expect(lines[lines.length - 1]).toContain('"TOTAL"');
  });

  it('limits employees to their own finalised payslips', async () => {
    const mine = await createEmployee();
    const other = await createEmployee();
    await createEmployeeUser(mine.id);
    await mark(mine.id, 1, ['PRESENT']);
    await mark(other.id, 1, ['PRESENT']);
    await generate(admin, 1);
    const rows = (await list(admin, 1)).body.items;
    const myRow = rows.find((r: { employeeId: number }) => r.employeeId === mine.id);
    const otherRow = rows.find((r: { employeeId: number }) => r.employeeId === other.id);

    const emp = await loginAgent(EMP_USER);
    expect((await list(emp, 1)).body.items).toHaveLength(0); // still DRAFT
    expect((await emp.get(`/api/payroll/${myRow.id}/payslip`)).status).toBe(403);

    await admin.patch(`/api/payroll/${myRow.id}/lock`);
    await admin.patch(`/api/payroll/${otherRow.id}/lock`);
    const visible = (await list(emp, 1)).body.items;
    expect(visible.map((r: { employeeId: number }) => r.employeeId)).toEqual([mine.id]);
    expect((await emp.get(`/api/payroll/${myRow.id}/payslip`)).status).toBe(200);
    expect((await emp.get(`/api/payroll/${otherRow.id}/payslip`)).status).toBe(403);

    expect((await emp.post('/api/payroll/generate').send({ month: 1, year: 2026 })).status).toBe(403);
    expect((await emp.patch(`/api/payroll/${myRow.id}/pay`)).status).toBe(403);
    expect((await emp.get('/api/payroll/export?month=1&year=2026')).status).toBe(403);
  });
});
