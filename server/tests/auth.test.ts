import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { config } from '../src/config';
import { prisma } from '../src/db';
import { ADMIN, EMP_USER, SUPER, app, createAdmin, createEmployee, createEmployeeUser, createSuperNova, loginAgent, resetDb } from './helpers';

describe('auth API', () => {
  beforeAll(resetDb);
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it('blocks login and live sessions for inactive employees', async () => {
    const emp = await createEmployee();
    await createEmployeeUser(emp.id);
    const agent = await loginAgent(EMP_USER);
    await prisma.employee.update({ where: { id: emp.id }, data: { status: 'INACTIVE' } });
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send(EMP_USER)).status).toBe(403);
    await prisma.employee.update({ where: { id: emp.id }, data: { status: 'ACTIVE' } });
    expect((await request(app).post('/api/auth/login').send(EMP_USER)).status).toBe(200);
  });

  it('logs in with valid credentials and sets an httpOnly cookie', async () => {
    const res = await request(app).post('/api/auth/login').send(ADMIN);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: ADMIN.email, role: 'ADMIN' });
    expect(res.body.user.passwordHash).toBeUndefined();
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('rejects wrong password with consistent error JSON', async () => {
    const res = await request(app).post('/api/auth/login').send({ ...ADMIN, password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  it('locks an email after repeated failures, until the window passes', async () => {
    const attempt = (password: string) => request(app).post('/api/auth/login').send({ ...ADMIN, password });
    for (let i = 0; i < 10; i++) expect((await attempt('wrong')).status).toBe(401);
    expect((await attempt(ADMIN.password)).status).toBe(429);
    await prisma.loginAttempt.updateMany({ data: { resetAt: new Date(Date.now() - 1000) } });
    expect((await attempt(ADMIN.password)).status).toBe(200);
  });

  it('stops a copied token working after logout', async () => {
    const login = await request(app).post('/api/auth/login').send(ADMIN);
    const cookie = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('validates the login payload', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'bad' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    expect(Array.isArray(res.body.details)).toBe(true);
  });

  it('GET /me requires a session and returns the user when logged in', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const agent = await loginAgent(ADMIN);
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(ADMIN.email);
  });

  it('logout clears the session', async () => {
    const agent = await loginAgent(ADMIN);
    expect((await agent.post('/api/auth/logout')).status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('issues a session cookie (no Max-Age/Expires) that is refreshed on authenticated requests', async () => {
    const login = await request(app).post('/api/auth/login').send(ADMIN);
    const cookie = (login.headers['set-cookie'] as unknown as string[])[0];
    expect(cookie).not.toMatch(/Max-Age|Expires/i);
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie.split(';')[0]);
    expect((me.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^ems_token=/);
  });

  it('rejects tokens idle past the timeout or older than the session cap', async () => {
    const user = await prisma.user.findFirstOrThrow();
    const idle = jwt.sign({ sub: String(user.id) }, config.jwtSecret, { expiresIn: -10 });
    expect((await request(app).get('/api/auth/me').set('Cookie', `ems_token=${idle}`)).status).toBe(401);

    const started = Math.floor(Date.now() / 1000) - (config.sessionMaxHours * 3600 + 60);
    const capped = jwt.sign({ sub: String(user.id), sat: started }, config.jwtSecret, { expiresIn: 600 });
    expect((await request(app).get('/api/auth/me').set('Cookie', `ems_token=${capped}`)).status).toBe(401);
  });

  it('shortens the cookie when the page is closing, and a request renews it', async () => {
    const agent = await loginAgent(ADMIN);
    const closing = await agent.post('/api/auth/closing');
    expect(closing.status).toBe(204);
    const cookie = (closing.headers['set-cookie'] as unknown as string[])[0];
    const token = cookie.split(';')[0].replace('ems_token=', '');
    const { exp, iat } = jwt.decode(token) as { exp: number; iat: number };
    expect(exp - iat).toBe(config.closeGraceSeconds);
    expect((await agent.get('/api/auth/me')).status).toBe(200); // reload within the grace period
    expect((await request(app).post('/api/auth/closing')).status).toBe(204); // no session: harmless
  });

  it('links employee users to their employee record', async () => {
    const emp = await createEmployee();
    await createEmployeeUser(emp.id);
    const agent = await loginAgent(EMP_USER);
    const res = await agent.get('/api/auth/me');
    expect(res.body.user).toMatchObject({ role: 'EMPLOYEE', employeeId: emp.id });
  });

  it('lets admins change their own credentials and signs them out', async () => {
    const agent = await loginAgent(ADMIN);
    const put = (body: object) => agent.put('/api/auth/account').send(body);
    expect((await put({ email: 'new@company.com', currentPassword: 'wrong' })).status).toBe(400);
    expect((await put({ email: 'bad', currentPassword: ADMIN.password })).status).toBe(400);
    expect((await put({ email: 'new@company.com', currentPassword: ADMIN.password, newPassword: 'short' })).status).toBe(400);

    const ok = await put({ email: 'New@Company.com', currentPassword: ADMIN.password, newPassword: 'Changed@123' });
    expect(ok.status).toBe(200);
    expect(String(ok.headers['set-cookie'])).toContain('ems_token=;');
    await expect(loginAgent(ADMIN)).rejects.toThrow();
    await loginAgent({ email: 'new@company.com', password: 'Changed@123' });

    const sup = await (async () => {
      await createSuperNova();
      return loginAgent(SUPER);
    })();
    expect((await sup.put('/api/auth/account').send({ email: 'nova@company.com', currentPassword: SUPER.password, newPassword: 'Nova@12345' })).status).toBe(200);
    await loginAgent({ email: 'nova@company.com', password: 'Nova@12345' });
  });

  it('allows only one active sign-in per account: the newest login wins', async () => {
    const laptop = await loginAgent(ADMIN);
    expect((await laptop.get('/api/auth/me')).status).toBe(200);
    const phone = await loginAgent(ADMIN);
    expect((await phone.get('/api/auth/me')).status).toBe(200);
    expect((await laptop.get('/api/auth/session-check')).status).toBe(401);
    expect((await phone.get('/api/auth/session-check')).status).toBe(204);
    const old = await laptop.get('/api/auth/me');
    expect(old.status).toBe(401);
    expect(old.body.error).toMatch(/another device/);
    expect((await phone.get('/api/auth/me')).status).toBe(200);
  });

  it('keeps account changes away from employees and duplicate emails', async () => {
    const emp = await createEmployee();
    await createEmployeeUser(emp.id);
    const employee = await loginAgent(EMP_USER);
    expect((await employee.put('/api/auth/account').send({ email: 'x@company.com', currentPassword: EMP_USER.password })).status).toBe(403);
    expect((await request(app).put('/api/auth/account').send({})).status).toBe(401);
    const agent = await loginAgent(ADMIN);
    const dup = await agent.put('/api/auth/account').send({ email: EMP_USER.email, currentPassword: ADMIN.password });
    expect(dup.status).toBe(409);
  });
});
