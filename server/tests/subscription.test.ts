import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, todayISO } from '@ems/shared';
import { prisma } from '../src/db';
import { ADMIN, DEFAULT_ORG_ID, SUPER, createAdmin, createEmployee, createSuperNova, loginAgent, resetDb } from './helpers';

type Agent = Awaited<ReturnType<typeof loginAgent>>;

const subscribe = (data: { subscriptionEndsAt?: string | null; employeeLimit?: number | null }) =>
  prisma.organization.update({ where: { id: DEFAULT_ORG_ID }, data });

const newEmployee = (over: Record<string, unknown> = {}) => ({
  name: 'New Hire', phone: '9876543210', designation: 'Worker', joinDate: '2024-01-01', dailyRatePaise: 50000, ...over,
});

describe('subscriptions', () => {
  let admin: Agent;
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    await createSuperNova();
    admin = await loginAgent(ADMIN);
  });

  it('makes an expired organization read-only, but not SuperNova or account settings', async () => {
    await subscribe({ subscriptionEndsAt: todayISO() });
    expect((await admin.post('/api/employees').send(newEmployee())).status).toBe(201); // the end date itself still works

    await subscribe({ subscriptionEndsAt: addDays(todayISO(), -1) });
    expect((await admin.post('/api/employees').send(newEmployee())).status).toBe(402);
    expect((await admin.get('/api/employees')).status).toBe(200);
    const account = await admin.put('/api/auth/account').send({ email: ADMIN.email, currentPassword: ADMIN.password });
    expect(account.status).toBe(200);

    const nova = await loginAgent(SUPER);
    expect((await nova.post('/api/employees').send(newEmployee({ organizationId: DEFAULT_ORG_ID }))).status).toBe(201);
  });

  it('limits active employees on both creation and reactivation', async () => {
    const inactive = await createEmployee({ status: 'INACTIVE' });
    await subscribe({ employeeLimit: 1 });
    const results = await Promise.all([1, 2].map(() => admin.post('/api/employees').send(newEmployee())));
    expect(results.map((r) => r.status).sort()).toEqual([201, 402]);
    expect((await admin.post('/api/employees').send(newEmployee({ status: 'INACTIVE' }))).status).toBe(201);
    expect((await admin.patch(`/api/employees/${inactive.id}/status`).send({ status: 'ACTIVE' })).status).toBe(402);
  });

  it('gives new organizations a trial and lets only SuperNova change subscriptions', async () => {
    const nova = await loginAgent(SUPER);
    const created = await nova.post('/api/organizations').send({ name: 'Fresh Co' });
    expect(created.body.organization).toMatchObject({ plan: 'TRIAL', subscriptionEndsAt: addDays(todayISO(), 14) });

    const url = `/api/organizations/${DEFAULT_ORG_ID}/subscription`;
    const body = { plan: 'PRO', subscriptionEndsAt: '2027-12-31', employeeLimit: 50 };
    expect((await admin.put(url).send(body)).status).toBe(403);
    expect((await nova.put(url).send({ ...body, employeeLimit: 0 })).status).toBe(400);
    expect((await nova.put(url).send(body)).body.organization).toMatchObject(body);
  });
});
