import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { todayISO } from '@ems/shared';
import { addDays } from './dates';
import { EMP_USER, ADMIN, createAdmin, createEmployee, createEmployeeUser, loginAgent, resetDb } from './helpers';

const base = (employeeId: number, over: Record<string, unknown> = {}) => ({
  employeeId,
  amountPaise: 250000,
  paidOn: '2026-03-10',
  mode: 'CASH',
  note: 'Festival',
  ...over,
});

async function lockMonth(employeeId: number, year: number, month: number) {
  await prisma.payroll.create({
    data: {
      employeeId, month, year, presentCount: 0, halfDayCount: 0, absentCount: 0, presentDays: 0,
      dailyRateSnapshotPaise: 100000, grossPaise: 0, advanceTotalPaise: 0, carryForwardPaise: 0, netPaise: 0, payablePaise: 0,
      status: 'LOCKED', lockedAt: new Date(),
    },
  });
}

describe('advances API', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it('creates, edits and deletes an advance, recording who created it', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    const created = await agent.post('/api/advances').send(base(e.id));
    expect(created.status).toBe(201);
    expect(created.body.advance).toMatchObject({ amountPaise: 250000, mode: 'CASH', createdBy: 'Admin', locked: false });

    const id = created.body.advance.id;
    const updated = await agent.put(`/api/advances/${id}`).send(base(e.id, { amountPaise: 300000, mode: 'UPI', note: '' }));
    expect(updated.body.advance).toMatchObject({ amountPaise: 300000, mode: 'UPI', note: null });

    expect((await agent.delete(`/api/advances/${id}`)).status).toBe(200);
    expect((await agent.delete(`/api/advances/${id}`)).status).toBe(404);
  });

  it('validates amount, mode, date and employee', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    for (const bad of [{ amountPaise: 0 }, { amountPaise: -100 }, { amountPaise: 10.5 }, { mode: 'CHEQUE' }, { paidOn: '2026-02-30' }]) {
      const res = await agent.post('/api/advances').send(base(e.id, bad));
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await agent.post('/api/advances').send(base(9999))).status).toBe(400);
    const inactive = await createEmployee({ status: 'INACTIVE' });
    expect((await agent.post('/api/advances').send(base(inactive.id))).status).toBe(400);
  });

  it('rejects advances dated in the future (create and edit)', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    const today = todayISO();
    const tomorrow = addDays(today, 1);

    const create = await agent.post('/api/advances').send(base(e.id, { paidOn: tomorrow }));
    expect(create.status).toBe(400);
    expect(create.body.details).toEqual([{ path: 'paidOn', message: 'Advance date cannot be in the future' }]);

    const ok = await agent.post('/api/advances').send(base(e.id, { paidOn: today }));
    expect(ok.status).toBe(201);
    const edit = await agent.put(`/api/advances/${ok.body.advance.id}`).send(base(e.id, { paidOn: tomorrow }));
    expect(edit.status).toBe(400);
  });

  it('filters by employee and date range and returns the total', async () => {
    const agent = await loginAgent(ADMIN);
    const a = await createEmployee();
    const b = await createEmployee();
    await agent.post('/api/advances').send(base(a.id, { paidOn: '2026-03-01', amountPaise: 100000 }));
    await agent.post('/api/advances').send(base(a.id, { paidOn: '2026-03-20', amountPaise: 200000 }));
    await agent.post('/api/advances').send(base(b.id, { paidOn: '2026-03-15', amountPaise: 400000 }));

    const all = await agent.get('/api/advances');
    expect(all.body.totalPaise).toBe(700000);
    const forA = await agent.get(`/api/advances?employeeId=${a.id}`);
    expect(forA.body.items).toHaveLength(2);
    expect(forA.body.totalPaise).toBe(300000);
    const ranged = await agent.get('/api/advances?from=2026-03-10&to=2026-03-31');
    expect(ranged.body.totalPaise).toBe(600000);
    expect((await agent.get('/api/advances?from=2026-04-01&to=2026-03-01')).status).toBe(400);
  });

  it('blocks create, edit and delete when the month payroll is locked', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    const open = await agent.post('/api/advances').send(base(e.id, { paidOn: '2026-03-05' }));
    await lockMonth(e.id, 2026, 3);

    expect((await agent.post('/api/advances').send(base(e.id, { paidOn: '2026-03-20' }))).status).toBe(409);
    expect((await agent.put(`/api/advances/${open.body.advance.id}`).send(base(e.id, { amountPaise: 1 + 100 }))).status).toBe(409);
    expect((await agent.delete(`/api/advances/${open.body.advance.id}`)).status).toBe(409);
    // moving an open-month advance into the locked month is also blocked
    const other = await agent.post('/api/advances').send(base(e.id, { paidOn: '2026-04-05' }));
    expect((await agent.put(`/api/advances/${other.body.advance.id}`).send(base(e.id, { paidOn: '2026-03-25' }))).status).toBe(409);
    // other months stay editable and the list flags locked rows
    expect((await agent.post('/api/advances').send(base(e.id, { paidOn: '2026-04-20' }))).status).toBe(201);
    const list = await agent.get(`/api/advances?employeeId=${e.id}`);
    const flags = Object.fromEntries(list.body.items.map((i: { paidOn: string; locked: boolean }) => [i.paidOn, i.locked]));
    expect(flags['2026-03-05']).toBe(true);
    expect(flags['2026-04-05']).toBe(false);
  });

  it('builds a ledger with a running total in date order', async () => {
    const agent = await loginAgent(ADMIN);
    const e = await createEmployee();
    await agent.post('/api/advances').send(base(e.id, { paidOn: '2026-03-20', amountPaise: 200000 }));
    await agent.post('/api/advances').send(base(e.id, { paidOn: '2026-03-01', amountPaise: 100000 }));
    await agent.post('/api/advances').send(base(e.id, { paidOn: '2026-04-02', amountPaise: 50050 }));
    const res = await agent.get(`/api/advances/ledger/${e.id}`);
    expect(res.status).toBe(200);
    expect(res.body.entries.map((x: { runningTotalPaise: number }) => x.runningTotalPaise)).toEqual([100000, 300000, 350050]);
    expect(res.body.totalPaise).toBe(350050);
    expect((await agent.get('/api/advances/ledger/9999')).status).toBe(404);
  });

  it('gives employees read-only access to their own advances only', async () => {
    const admin = await loginAgent(ADMIN);
    const mine = await createEmployee();
    const other = await createEmployee();
    await createEmployeeUser(mine.id);
    await admin.post('/api/advances').send(base(mine.id, { amountPaise: 100000 }));
    await admin.post('/api/advances').send(base(other.id, { amountPaise: 900000 }));

    const agent = await loginAgent(EMP_USER);
    const list = await agent.get(`/api/advances?employeeId=${other.id}`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.totalPaise).toBe(100000);
    expect((await agent.get(`/api/advances/ledger/${other.id}`)).status).toBe(403);
    expect((await agent.get(`/api/advances/ledger/${mine.id}`)).status).toBe(200);
    expect((await agent.post('/api/advances').send(base(mine.id))).status).toBe(403);
    expect((await agent.delete('/api/advances/1')).status).toBe(403);
  });
});
