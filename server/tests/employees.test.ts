import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { ADMIN, EMP_USER, app, createAdmin, createEmployee, createEmployeeUser, loginAgent, resetDb } from './helpers';

const valid = {
  name: 'Asha Rao',
  phone: '9876543210',
  designation: 'Cook',
  joinDate: '2025-02-01',
  dailyRatePaise: 85050,
};

describe('employees API', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it('requires authentication and the ADMIN role', async () => {
    expect((await request(app).get('/api/employees')).status).toBe(401);
    const emp = await createEmployee();
    await createEmployeeUser(emp.id);
    const agent = await loginAgent(EMP_USER);
    expect((await agent.get('/api/employees')).status).toBe(403);
    expect((await agent.post('/api/employees').send(valid)).status).toBe(403);
  });

  it('auto-generates sequential emp codes and defaults to ACTIVE', async () => {
    const agent = await loginAgent(ADMIN);
    const a = await agent.post('/api/employees').send(valid);
    const b = await agent.post('/api/employees').send({ ...valid, name: 'Bala' });
    expect(a.status).toBe(201);
    expect(a.body.employee).toMatchObject({ empCode: 'EMP001', status: 'ACTIVE', dailyRatePaise: 85050 });
    expect(b.body.employee.empCode).toBe('EMP002');
  });

  it('validates input with consistent error JSON', async () => {
    const agent = await loginAgent(ADMIN);
    const res = await agent.post('/api/employees').send({ ...valid, dailyRatePaise: -5, joinDate: '2025-13-40' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    const paths = res.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['dailyRatePaise', 'joinDate']));
  });

  it('searches and filters by status', async () => {
    const agent = await loginAgent(ADMIN);
    await createEmployee({ name: 'Ravi Kumar' });
    await createEmployee({ name: 'Priya Sharma', status: 'INACTIVE' });
    const search = await agent.get('/api/employees?search=ravi');
    expect(search.body.items.map((e: { name: string }) => e.name)).toEqual(['Ravi Kumar']);
    const inactive = await agent.get('/api/employees?status=INACTIVE');
    expect(inactive.body.items.map((e: { name: string }) => e.name)).toEqual(['Priya Sharma']);
    expect((await agent.get('/api/employees?status=BOGUS')).status).toBe(400);
  });

  it('updates details and deactivates instead of deleting', async () => {
    const agent = await loginAgent(ADMIN);
    const emp = await createEmployee();
    const put = await agent.put(`/api/employees/${emp.id}`).send({ ...valid, dailyRatePaise: 120000 });
    expect(put.status).toBe(200);
    expect(put.body.employee.dailyRatePaise).toBe(120000);
    const patch = await agent.patch(`/api/employees/${emp.id}/status`).send({ status: 'INACTIVE' });
    expect(patch.body.employee.status).toBe('INACTIVE');
    expect((await agent.delete(`/api/employees/${emp.id}`)).status).toBe(404); // deactivation is supported, not deletion
    expect((await agent.get(`/api/employees/${emp.id}`)).body.employee.status).toBe('INACTIVE');
  });

  it('returns 404 for unknown employees', async () => {
    const agent = await loginAgent(ADMIN);
    expect((await agent.get('/api/employees/9999')).status).toBe(404);
    expect((await agent.get('/api/employees/abc')).status).toBe(400);
  });

  it('creates an employee login that can sign in', async () => {
    const agent = await loginAgent(ADMIN);
    const emp = await createEmployee();
    const res = await agent.put(`/api/employees/${emp.id}/account`).send({ email: 'x@company.com', password: 'Secret@123' });
    expect(res.status).toBe(200);
    const login = await request(app).post('/api/auth/login').send({ email: 'x@company.com', password: 'Secret@123' });
    expect(login.body.user).toMatchObject({ role: 'EMPLOYEE', employeeId: emp.id });
  });
});
