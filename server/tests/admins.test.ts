import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db';
import { ADMIN, DEFAULT_ORG_ID, EMP_USER, SUPER, app, createAdmin, createEmployee, createEmployeeUser, createSuperNova, loginAgent, resetDb } from './helpers';

const NEW_ADMIN = { name: 'Site Manager', email: 'manager@company.com', password: 'Manager@123', organizationId: DEFAULT_ORG_ID };

describe('SuperNova admin management', () => {
  let nova: Awaited<ReturnType<typeof loginAgent>>;
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    await createSuperNova();
    nova = await loginAgent(SUPER);
  });

  it('only SuperNova can reach the admin endpoints', async () => {
    const admin = await loginAgent(ADMIN);
    const emp = await createEmployee();
    await createEmployeeUser(emp.id);
    const employee = await loginAgent(EMP_USER);
    for (const agent of [admin, employee]) {
      expect((await agent.get('/api/admins')).status).toBe(403);
      expect((await agent.post('/api/admins').send(NEW_ADMIN)).status).toBe(403);
      expect((await agent.put('/api/admins/1').send(NEW_ADMIN)).status).toBe(403);
      expect((await agent.delete('/api/admins/1')).status).toBe(403);
    }
    expect((await request(app).get('/api/admins')).status).toBe(401);
  });

  it('creates an admin who can sign in, and lists only admins', async () => {
    const res = await nova.post('/api/admins').send({ ...NEW_ADMIN, email: 'Manager@Company.com ' });
    expect(res.status).toBe(201);
    expect(res.body.admin).toMatchObject({ name: NEW_ADMIN.name, email: NEW_ADMIN.email });
    expect(res.body.admin.organization.id).toBe(DEFAULT_ORG_ID);
    expect(res.body.admin.passwordHash).toBeUndefined();
    const created = await loginAgent({ email: NEW_ADMIN.email, password: NEW_ADMIN.password });
    expect((await created.get('/api/auth/me')).body.user.role).toBe('ADMIN');
    expect((await created.get('/api/admins')).status).toBe(403);

    const list = await nova.get('/api/admins');
    expect(list.body.items.map((a: { email: string }) => a.email).sort()).toEqual([ADMIN.email, NEW_ADMIN.email]);
  });

  it('validates input and rejects duplicate emails', async () => {
    expect((await nova.post('/api/admins').send({ ...NEW_ADMIN, password: 'short' })).status).toBe(400);
    expect((await nova.post('/api/admins').send({ ...NEW_ADMIN, email: 'nope' })).status).toBe(400);
    expect((await nova.post('/api/admins').send({ ...NEW_ADMIN, email: ADMIN.email })).status).toBe(409);
    expect((await nova.post('/api/admins').send({ ...NEW_ADMIN, email: SUPER.email })).status).toBe(409);
  });

  it('updates name/email and optionally the password', async () => {
    const { id } = (await nova.post('/api/admins').send(NEW_ADMIN)).body.admin;
    const renamed = await nova.put(`/api/admins/${id}`).send({ name: 'Renamed', email: NEW_ADMIN.email, organizationId: DEFAULT_ORG_ID });
    expect(renamed.status).toBe(200);
    await loginAgent({ email: NEW_ADMIN.email, password: NEW_ADMIN.password }); // password unchanged

    await nova.put(`/api/admins/${id}`).send({ ...NEW_ADMIN, name: 'Renamed', email: 'new@company.com', password: 'Another@123' });
    await loginAgent({ email: 'new@company.com', password: 'Another@123' });
    expect((await nova.put(`/api/admins/${id}`).send({ name: 'Xavier', email: ADMIN.email, organizationId: DEFAULT_ORG_ID })).status).toBe(409);
    expect((await nova.put('/api/admins/9999').send(NEW_ADMIN)).status).toBe(404);
  });

  it('cannot modify or delete SuperNova or employee accounts through this API', async () => {
    const emp = await createEmployee();
    const empUser = await createEmployeeUser(emp.id);
    const superUser = await prisma.user.findFirstOrThrow({ where: { role: 'SUPERNOVA' } });
    for (const id of [empUser.id, superUser.id]) {
      expect((await nova.put(`/api/admins/${id}`).send(NEW_ADMIN)).status).toBe(404);
      expect((await nova.delete(`/api/admins/${id}`)).status).toBe(404);
    }
    expect(await prisma.user.count()).toBe(3);
  });

  it('deletes an admin, ends their session, and keeps the records they created', async () => {
    const { id } = (await nova.post('/api/admins').send(NEW_ADMIN)).body.admin;
    const manager = await loginAgent({ email: NEW_ADMIN.email, password: NEW_ADMIN.password });
    const emp = await createEmployee();
    await manager.post('/api/advances').send({ employeeId: emp.id, amountPaise: 1000, paidOn: '2026-01-05', mode: 'CASH' });
    const site = await prisma.site.create({ data: { organizationId: DEFAULT_ORG_ID, name: 'Plant' } });
    await manager.post('/api/expenses').send({ siteId: site.id, category: 'FUEL', description: 'Diesel', amountPaise: 5000, spentOn: '2026-01-05' });

    const res = await nova.delete(`/api/admins/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.reassigned).toEqual({ advances: 1, expenses: 1 });
    expect(await prisma.advance.count()).toBe(1);
    expect(await prisma.expense.count()).toBe(1);
    expect((await manager.get('/api/auth/me')).status).toBe(401);
    expect((await nova.delete(`/api/admins/${id}`)).status).toBe(404);
  });
});
