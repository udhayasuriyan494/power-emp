import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db';
import { ADMIN, EMP_USER, SUPER, app, createAdmin, createEmployee, createEmployeeUser, createSuperNova, loginAgent, resetDb } from './helpers';

type Agent = Awaited<ReturnType<typeof loginAgent>>;

describe('company expenses', () => {
  let admin: Agent;
  let siteA: number;
  let siteB: number;
  const expense = (siteId: number, over: Record<string, unknown> = {}) => ({
    siteId, category: 'MATERIALS', description: 'Cement bags', amountPaise: 150000, spentOn: '2026-01-10', ...over,
  });

  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    await createSuperNova();
    admin = await loginAgent(ADMIN);
    siteA = (await prisma.site.create({ data: { name: 'Main Site' } })).id;
    siteB = (await prisma.site.create({ data: { name: 'North Yard' } })).id;
  });

  it('is limited to admin roles', async () => {
    const emp = await createEmployee();
    await createEmployeeUser(emp.id);
    const employee = await loginAgent(EMP_USER);
    expect((await employee.get('/api/expenses')).status).toBe(403);
    expect((await employee.post('/api/expenses').send(expense(siteA))).status).toBe(403);
    expect((await employee.get('/api/sites')).status).toBe(403);
    expect((await employee.post('/api/sites').send({ name: 'Nope' })).status).toBe(403);
    expect((await request(app).get('/api/expenses')).status).toBe(401);
    const nova = await loginAgent(SUPER);
    expect((await nova.post('/api/expenses').send(expense(siteA))).status).toBe(201);
  });

  it('creates, updates and deletes expenses assigned to any site', async () => {
    const created = await admin.post('/api/expenses').send(expense(siteA));
    expect(created.status).toBe(201);
    expect(created.body.expense).toMatchObject({ site: { id: siteA, name: 'Main Site' }, createdBy: 'Admin', amountPaise: 150000 });
    const id = created.body.expense.id;

    const moved = await admin.put(`/api/expenses/${id}`).send(expense(siteB, { amountPaise: 200000 }));
    expect(moved.body.expense).toMatchObject({ siteId: siteB, amountPaise: 200000 });

    expect((await admin.delete(`/api/expenses/${id}`)).status).toBe(200);
    expect((await admin.delete(`/api/expenses/${id}`)).status).toBe(404);
    expect((await admin.put(`/api/expenses/${id}`).send(expense(siteA))).status).toBe(404);
  });

  it('validates the payload', async () => {
    const bad = (over: Record<string, unknown>) => admin.post('/api/expenses').send(expense(siteA, over));
    expect((await bad({ amountPaise: 0 })).status).toBe(400);
    expect((await bad({ amountPaise: 10.5 })).status).toBe(400);
    expect((await bad({ category: 'JUNK' })).status).toBe(400);
    expect((await bad({ description: ' ' })).status).toBe(400);
    expect((await bad({ spentOn: '2999-01-01' })).status).toBe(400);
    expect((await bad({ spentOn: 'yesterday' })).status).toBe(400);
    expect((await bad({ siteId: 9999 })).status).toBe(400);
  });

  it('filters by site, category, dates and search, with a matching total', async () => {
    await admin.post('/api/expenses').send(expense(siteA, { amountPaise: 100000 }));
    await admin.post('/api/expenses').send(expense(siteA, { category: 'FUEL', description: 'Diesel for DG', amountPaise: 25050, spentOn: '2026-02-01' }));
    await admin.post('/api/expenses').send(expense(siteB, { category: 'FUEL', description: 'Diesel', amountPaise: 50000, spentOn: '2026-02-15' }));

    const all = await admin.get('/api/expenses');
    expect(all.body.items).toHaveLength(3);
    expect(all.body.totalPaise).toBe(175050);
    expect(all.body.items[0].spentOn).toBe('2026-02-15'); // newest first

    expect((await admin.get(`/api/expenses?siteId=${siteA}`)).body.totalPaise).toBe(125050);
    expect((await admin.get('/api/expenses?category=FUEL')).body.totalPaise).toBe(75050);
    expect((await admin.get('/api/expenses?from=2026-02-01&to=2026-02-10')).body.totalPaise).toBe(25050);
    expect((await admin.get('/api/expenses?search=diesel&siteId=' + siteB)).body.totalPaise).toBe(50000);
    expect((await admin.get('/api/expenses?search=nothing')).body).toEqual({ items: [], totalPaise: 0 });
    expect((await admin.get('/api/expenses?from=2026-03-01&to=2026-02-01')).status).toBe(400);
    expect((await admin.get('/api/expenses?category=JUNK')).status).toBe(400);
  });

  it('manages sites', async () => {
    const created = await admin.post('/api/sites').send({ name: '  East Block ' });
    expect(created.status).toBe(201);
    expect(created.body.site.name).toBe('East Block');
    expect((await admin.post('/api/sites').send({ name: 'east block' })).status).toBe(409);
    expect((await admin.post('/api/sites').send({ name: 'x' })).status).toBe(400);
    expect((await admin.get('/api/sites')).body.items.map((s: { name: string }) => s.name)).toEqual(['Main Site', 'North Yard', 'East Block']);
  });

  it('lets only SuperNova rename and delete sites', async () => {
    const sup = await loginAgent(SUPER);
    expect((await admin.put(`/api/sites/${siteA}`).send({ name: 'Renamed' })).status).toBe(403);
    expect((await admin.delete(`/api/sites/${siteA}`)).status).toBe(403);

    expect((await sup.put(`/api/sites/${siteA}`).send({ name: 'Renamed' })).body.site.name).toBe('Renamed');
    expect((await sup.put(`/api/sites/${siteA}`).send({ name: 'north yard' })).status).toBe(409);
    expect((await sup.put(`/api/sites/${siteA}`).send({ name: 'x' })).status).toBe(400);
    expect((await sup.put('/api/sites/9999').send({ name: 'Ghost' })).status).toBe(404);

    await admin.post('/api/expenses').send(expense(siteB));
    expect((await sup.delete(`/api/sites/${siteB}`)).status).toBe(409);
    expect((await sup.delete(`/api/sites/${siteA}`)).status).toBe(200);
    expect(await prisma.site.count()).toBe(1);
  });
});
