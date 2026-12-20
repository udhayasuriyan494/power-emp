import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { monthOf, todayISO } from '@ems/shared';
import { ADMIN, EMP_USER, app, createAdmin, createEmployee, createEmployeeUser, loginAgent, resetDb, seedAttendance } from './helpers';

const today = todayISO();
const { year, month } = monthOf(today);

describe('dashboard API', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/dashboard')).status).toBe(401);
  });

  it('summarises the admin view', async () => {
    const agent = await loginAgent(ADMIN);
    const a = await createEmployee();
    const b = await createEmployee();
    await createEmployee({ status: 'INACTIVE' });
    await seedAttendance([
      { employeeId: a.id, date: today, status: 'PRESENT' },
      { employeeId: b.id, date: today, status: 'HALF_DAY' },
    ]);
    await agent.post('/api/advances').send({ employeeId: a.id, amountPaise: 123450, paidOn: today, mode: 'UPI' });

    let res = await agent.get('/api/dashboard');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      role: 'ADMIN',
      today,
      activeEmployees: 2,
      presentToday: 1,
      attendanceMarkedToday: 2,
      advancesThisMonthPaise: 123450,
      payrollStatus: 'NOT_GENERATED',
    });

    await agent.post('/api/payroll/generate').send({ month, year });
    res = await agent.get('/api/dashboard');
    expect(res.body.payrollStatus).toBe('DRAFT');
  });

  it('shows employees only their own figures', async () => {
    const mine = await createEmployee({ name: 'Mine' });
    const other = await createEmployee();
    await createEmployeeUser(mine.id);
    await seedAttendance([
      { employeeId: mine.id, date: today, status: 'HALF_DAY' },
      { employeeId: other.id, date: today, status: 'PRESENT' },
    ]);
    const res = await (await loginAgent(EMP_USER)).get('/api/dashboard');
    expect(res.body).toMatchObject({ role: 'EMPLOYEE', presentDaysThisMonth: 0.5, advancesThisMonthPaise: 0, latestPayslip: null });
    expect(res.body.employee.name).toBe('Mine');
    expect(res.body.activeEmployees).toBeUndefined();
  });
});
