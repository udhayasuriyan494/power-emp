import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { ADMIN, EMP_USER, SUPER, createAdmin, createEmployee, createEmployeeUser, createSuperNova, loginAgent, resetDb } from './helpers';

type Agent = Awaited<ReturnType<typeof loginAgent>>;

const rental = (over: Record<string, unknown> = {}) => ({
  machine: 'JCB 3DX', party: 'Ram Constructions', unit: 'HOUR', ratePaise: 120000, quantity: 7.5, startDate: '2026-01-10', ...over,
});

describe('machinery rental', () => {
  let admin: Agent;
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    await createSuperNova();
    admin = await loginAgent(ADMIN);
  });

  it('is limited to admin roles', async () => {
    const emp = await createEmployee();
    await createEmployeeUser(emp.id);
    const employee = await loginAgent(EMP_USER);
    expect((await employee.get('/api/machinery')).status).toBe(403);
    expect((await employee.post('/api/machinery').send(rental())).status).toBe(403);
  });

  it('computes the bill, numbers bills, records payments and caps them at the balance', async () => {
    const a = await admin.post('/api/machinery').send(rental());
    expect(a.status).toBe(201);
    expect(a.body.rental).toMatchObject({ billNo: 'MR-0001', amountPaise: 900000, paidPaise: 0, balancePaise: 900000 });
    expect((await admin.post('/api/machinery').send(rental({ unit: 'DAY', quantity: 2 }))).body.rental.billNo).toBe('MR-0002');

    const id = a.body.rental.id;
    expect((await admin.post(`/api/machinery/${id}/payments`).send({ amountPaise: 400000 })).body.rental).toMatchObject({ paidPaise: 400000, balancePaise: 500000 });
    expect((await admin.post(`/api/machinery/${id}/payments`).send({ amountPaise: 500001 })).status).toBe(400);
    expect((await admin.put(`/api/machinery/${id}`).send(rental({ quantity: 1 }))).status).toBe(400); // below amount already paid

    const unpaid = await admin.get('/api/machinery?payment=UNPAID');
    expect(unpaid.body.items).toHaveLength(1);
    const all = await admin.get('/api/machinery');
    expect(all.body.totals).toMatchObject({ amountPaise: 900000 + 240000, paidPaise: 400000 });
    expect((await admin.delete(`/api/machinery/${id}`)).status).toBe(200);
  });

  it('never overpays a bill when payments arrive at the same time', async () => {
    const { body } = await admin.post('/api/machinery').send(rental());
    const pay = () => admin.post(`/api/machinery/${body.rental.id}/payments`).send({ amountPaise: 900000 });
    const results = await Promise.all([pay(), pay(), pay()]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await admin.get('/api/machinery')).body.totals.paidPaise).toBe(900000);
  });

  it('rejects bad input', async () => {
    expect((await admin.post('/api/machinery').send(rental({ unit: 'WEEK' }))).status).toBe(400);
    expect((await admin.post('/api/machinery').send(rental({ quantity: 0 }))).status).toBe(400);
    expect((await admin.post('/api/machinery').send(rental({ endDate: '2026-01-01' }))).status).toBe(400);
  });

  it('keeps organizations apart while SuperNova sees and manages all', async () => {
    const other = await prisma.organization.create({ data: { name: 'Other Org' } });
    const nova = await loginAgent(SUPER);
    const foreign = await nova.post('/api/machinery').send(rental({ organizationId: other.id }));
    expect(foreign.status).toBe(201);
    expect(foreign.body.rental.organization.id).toBe(other.id);
    await admin.post('/api/machinery').send(rental());

    expect((await admin.get('/api/machinery')).body.items).toHaveLength(1);
    expect((await nova.get('/api/machinery')).body.items).toHaveLength(2);
    expect((await nova.get(`/api/machinery?organizationId=${other.id}`)).body.items).toHaveLength(1);
    expect((await nova.get('/api/dashboard')).body.activeEmployees).toBeGreaterThanOrEqual(0);
    // admins cannot widen their scope with the filter
    expect((await admin.get(`/api/machinery?organizationId=${other.id}`)).body.items).toHaveLength(1);
    const fid = foreign.body.rental.id;
    expect((await admin.put(`/api/machinery/${fid}`).send(rental())).status).toBe(404);
    expect((await admin.post(`/api/machinery/${fid}/payments`).send({ amountPaise: 100 })).status).toBe(404);
    expect((await admin.delete(`/api/machinery/${fid}`)).status).toBe(404);
    expect((await nova.delete(`/api/machinery/${fid}`)).status).toBe(200);
  });
});
