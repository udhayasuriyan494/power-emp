import { beforeEach, describe, expect, it } from 'vitest';
import { monthOf, todayISO } from '@ems/shared';
import { ADMIN, DEFAULT_ORG_ID, SUPER, createAdmin, createSuperNova, loginAgent, resetDb } from './helpers';

const manager = { name: 'Other Admin', email: 'other@company.com', password: 'Manager@123' };
const employeeInput = { name: 'Private Employee', phone: '9876543210', designation: 'Worker', joinDate: '2024-01-01', dailyRatePaise: 100000 };

describe('organization access', () => {
  beforeEach(async () => {
    await resetDb();
    await createAdmin();
    await createSuperNova();
  });

  it('lets only SuperNova create organizations and reassign admins, ending their old session', async () => {
    const nova = await loginAgent(SUPER);
    const admin = await loginAgent(ADMIN);
    expect(await admin.get('/api/organizations')).toHaveProperty('status', 403);
    expect(await admin.post('/api/organizations').send({ name: 'Second Team' })).toHaveProperty('status', 403);
    expect(await nova.post('/api/admins').send(manager)).toHaveProperty('status', 400);
    expect(await nova.post('/api/admins').send({ ...manager, organizationId: 999999 })).toHaveProperty('status', 400);
    const created = await nova.post('/api/organizations').send({ name: 'Second Team' });
    expect(created.status).toBe(201);
    const { id: organizationId } = created.body.organization;
    expect((await nova.get('/api/organizations')).body.items).toContainEqual(expect.objectContaining({ id: organizationId, name: 'Second Team' }));
    const assigned = await nova.post('/api/admins').send({ ...manager, organizationId: DEFAULT_ORG_ID });
    expect(assigned.status).toBe(201);

    const emp = await admin.post('/api/employees').send(employeeInput);
    expect(emp.status).toBe(201);
    const before = await loginAgent(manager);
    expect((await before.get('/api/employees')).body.items).toHaveLength(1);
    expect(await nova.put(`/api/admins/${assigned.body.admin.id}`).send({
      name: manager.name, email: manager.email, organizationId,
    })).toHaveProperty('status', 200);
    expect(await before.get('/api/employees')).toHaveProperty('status', 401);
    const after = await loginAgent(manager);
    expect((await after.get('/api/auth/me')).body.user.organization).toMatchObject({ id: organizationId, name: 'Second Team' });
    expect((await after.get('/api/employees')).body.items).toEqual([]);
    expect(await admin.get(`/api/employees/${emp.body.employee.id}`)).toHaveProperty('status', 200);
  });

  it('shares employee and attendance updates among admins in the same organization', async () => {
    const nova = await loginAgent(SUPER);
    expect(await nova.post('/api/admins').send({ ...manager, organizationId: DEFAULT_ORG_ID })).toHaveProperty('status', 201);
    const first = await loginAgent(ADMIN);
    const second = await loginAgent(manager);
    const created = await first.post('/api/employees').send(employeeInput);
    expect(created.status).toBe(201);
    const id: number = created.body.employee.id;
    const date = todayISO();
    expect(await first.post('/api/attendance/bulk').send({
      date, entries: [{ employeeId: id, status: 'PRESENT' }],
    })).toHaveProperty('status', 200);
    expect((await second.get('/api/employees')).body.items.map((row: { id: number }) => row.id)).toEqual([id]);
    expect((await second.get(`/api/attendance?date=${date}`)).body.records)
      .toEqual([{ employeeId: id, date, status: 'PRESENT' }]);
    expect(await second.post('/api/attendance/bulk').send({
      date, entries: [{ employeeId: id, status: 'HALF_DAY' }],
    })).toHaveProperty('status', 200);
    expect((await first.get(`/api/attendance?date=${date}`)).body.records)
      .toEqual([{ employeeId: id, date, status: 'HALF_DAY' }]);
  });

  it('isolates lists, aggregates, exports and record changes by organization', async () => {
    const nova = await loginAgent(SUPER);
    const otherOrg = await nova.post('/api/organizations').send({ name: 'Second Team' });
    expect(otherOrg.status).toBe(201);
    expect(await nova.post('/api/admins').send({
      ...manager, organizationId: otherOrg.body.organization.id,
    })).toHaveProperty('status', 201);

    const admin = await loginAgent(ADMIN);
    const other = await loginAgent(manager);
    const date = todayISO();
    const { month, year } = monthOf(date);
    const period = `month=${month}&year=${year}`;

    const own = await admin.post('/api/employees').send({ ...employeeInput, name: 'First Org Employee', organizationId: otherOrg.body.organization.id });
    const foreign = await other.post('/api/employees').send(employeeInput);
    expect(own.status).toBe(201);
    expect(foreign.status).toBe(201);
    const ownId: number = own.body.employee.id;
    const foreignId: number = foreign.body.employee.id;
    expect(own.body.employee.empCode).toBe(foreign.body.employee.empCode);
    expect((await admin.get('/api/employees')).body.items.map((row: { id: number }) => row.id)).toEqual([ownId]);
    expect(await admin.get(`/api/employees/${foreignId}`)).toHaveProperty('status', 404);
    expect(await admin.put(`/api/employees/${foreignId}`).send(employeeInput)).toHaveProperty('status', 404);
    expect(await admin.patch(`/api/employees/${foreignId}/status`).send({ status: 'INACTIVE' })).toHaveProperty('status', 404);
    expect(await admin.put(`/api/employees/${foreignId}/account`).send(manager)).toHaveProperty('status', 404);
    const employeeCredentials = { email: 'worker@company.com', password: 'Worker@123' };
    expect(await other.put(`/api/employees/${foreignId}/account`).send(employeeCredentials)).toHaveProperty('status', 200);

    expect(await admin.post('/api/attendance/bulk').send({
      date, entries: [{ employeeId: ownId, status: 'PRESENT' }, { employeeId: foreignId, status: 'PRESENT' }],
    })).toHaveProperty('status', 400);
    expect((await admin.get(`/api/attendance?date=${date}`)).body.records).toEqual([]);
    expect(await other.post('/api/attendance/bulk').send({
      date, entries: [{ employeeId: foreignId, status: 'PRESENT' }],
    })).toHaveProperty('status', 200);
    expect((await (await loginAgent(employeeCredentials)).get(`/api/attendance?date=${date}&employeeId=${ownId}`)).body.records)
      .toEqual([{ employeeId: foreignId, date, status: 'PRESENT' }]);

    const advance = { employeeId: foreignId, amountPaise: 1000, paidOn: date, mode: 'CASH' };
    const recorded = await other.post('/api/advances').send(advance);
    expect(recorded.status).toBe(201);
    expect(await admin.post('/api/advances').send(advance)).toHaveProperty('status', 400);
    expect(await admin.get(`/api/advances/ledger/${foreignId}`)).toHaveProperty('status', 404);
    expect(await admin.delete(`/api/advances/${recorded.body.advance.id}`)).toHaveProperty('status', 404);
    expect(await admin.put(`/api/advances/${recorded.body.advance.id}`).send({ ...advance, employeeId: ownId }))
      .toHaveProperty('status', 404);
    expect((await admin.get('/api/advances')).body).toEqual({ items: [], totalPaise: 0 });

    expect((await other.post('/api/payroll/generate').send({ month, year })).body.generated).toBe(1);
    const [foreignPay] = (await other.get(`/api/payroll?${period}`)).body.items;
    expect(await other.patch(`/api/payroll/${foreignPay.id}/lock`)).toHaveProperty('status', 200);
    expect((await admin.get(`/api/attendance?${period}`)).body).toMatchObject({ records: [], lockedEmployeeIds: [] });
    expect(await admin.get(`/api/payroll/${foreignPay.id}/payslip`)).toHaveProperty('status', 404);
    expect(await admin.patch(`/api/payroll/${foreignPay.id}/pay`)).toHaveProperty('status', 404);
    expect((await admin.get('/api/dashboard')).body).toMatchObject({
      activeEmployees: 1, attendanceMarkedToday: 0, advancesThisMonthPaise: 0, payrollStatus: 'NOT_GENERATED',
    });
    expect((await admin.post('/api/payroll/generate').send({ month, year })).body).toMatchObject({ generated: 1, skipped: 0, status: 'DRAFT' });
    const csv = await admin.get(`/api/payroll/export?${period}`);
    expect(csv.text).toContain('First Org Employee');
    expect(csv.text).not.toContain('Private Employee');

    const ownSite = await admin.post('/api/sites').send({ name: 'Main Depot' });
    const foreignSite = await other.post('/api/sites').send({ name: 'Main Depot' });
    expect(ownSite.status).toBe(201);
    expect(foreignSite.status).toBe(201);
    const expense = { siteId: foreignSite.body.site.id, category: 'FUEL', description: 'Diesel', amountPaise: 500, spentOn: date };
    const foreignExpense = await other.post('/api/expenses').send(expense);
    expect(foreignExpense.status).toBe(201);
    expect((await admin.get('/api/sites')).body.items).toEqual([ownSite.body.site]);
    expect(await admin.post('/api/expenses').send(expense)).toHaveProperty('status', 400);
    expect(await admin.put(`/api/expenses/${foreignExpense.body.expense.id}`).send({ ...expense, siteId: ownSite.body.site.id }))
      .toHaveProperty('status', 404);
    expect(await admin.delete(`/api/expenses/${foreignExpense.body.expense.id}`)).toHaveProperty('status', 404);
    expect((await admin.get('/api/expenses')).body).toEqual({ items: [], totalPaise: 0 });
  });

  it('lets SuperNova work across organizations while preserving admin isolation and locked protections', async () => {
    const nova = await loginAgent(SUPER);
    const org = (await nova.post('/api/organizations').send({ name: 'Second Team' })).body.organization;
    expect(await nova.post('/api/admins').send({ ...manager, organizationId: org.id })).toHaveProperty('status', 201);
    const admin = await loginAgent(ADMIN);
    const other = await loginAgent(manager);
    expect(await nova.post('/api/employees').send(employeeInput)).toHaveProperty('status', 400);
    expect(await nova.post('/api/sites').send({ name: 'Depot' })).toHaveProperty('status', 400);
    const own = (await admin.post('/api/employees').send(employeeInput)).body.employee;
    const foreign = (await nova.post('/api/employees').send({ ...employeeInput, organizationId: org.id })).body.employee;
    expect(foreign.organization).toMatchObject({ id: org.id, name: org.name });
    expect((await nova.get('/api/employees')).body.items).toHaveLength(2);
    expect((await admin.get('/api/employees')).body.items.map((e: { id: number }) => e.id)).toEqual([own.id]);
    expect((await other.get('/api/employees')).body.items.map((e: { id: number }) => e.id)).toEqual([foreign.id]);

    const date = todayISO();
    const { month, year } = monthOf(date);
    expect(await nova.post('/api/attendance/bulk').send({ date, entries: [{ employeeId: own.id, status: 'PRESENT' }, { employeeId: foreign.id, status: 'PRESENT' }] })).toHaveProperty('status', 200);
    const advance = (await nova.post('/api/advances').send({ employeeId: foreign.id, amountPaise: 1000, paidOn: date, mode: 'CASH' })).body.advance;
    expect((await nova.post('/api/payroll/generate').send({ month, year })).body.generated).toBe(2);
    const pay = (await nova.get(`/api/payroll?month=${month}&year=${year}`)).body.items.find((p: { employeeId: number }) => p.employeeId === foreign.id);
    expect((await nova.get(`/api/payroll/${pay.id}/payslip`)).body.company).toBe('Second Team');
    expect((await nova.get(`/api/payroll/export?month=${month}&year=${year}`)).text).toContain('Second Team');
    expect((await nova.get('/api/dashboard')).body.activeEmployees).toBe(2);
    expect(await other.patch(`/api/payroll/${pay.id}/lock`)).toHaveProperty('status', 200);
    expect(await other.delete(`/api/advances/${advance.id}`)).toHaveProperty('status', 409);
    expect(await other.post('/api/attendance/bulk').send({ date, entries: [{ employeeId: foreign.id, status: 'ABSENT' }] })).toHaveProperty('status', 409);
    expect(await other.delete(`/api/payroll/${pay.id}`)).toHaveProperty('status', 403);
    expect(await nova.post('/api/attendance/bulk').send({ date, entries: [{ employeeId: foreign.id, status: 'ABSENT' }] })).toHaveProperty('status', 200);
    expect(await other.post(`/api/payroll/${pay.id}/recalculate`)).toHaveProperty('status', 403);
    const recalculated = await nova.post(`/api/payroll/${pay.id}/recalculate`);
    expect(recalculated.body.payroll).toMatchObject({ status: 'LOCKED', absentCount: 1, presentDays: 0, advanceTotalPaise: 1000 });
    expect(await nova.delete(`/api/attendance/${foreign.id}/${date}`)).toHaveProperty('status', 200);
    expect(await nova.delete(`/api/advances/${advance.id}`)).toHaveProperty('status', 200);
    expect(await nova.delete(`/api/payroll/${pay.id}`)).toHaveProperty('status', 200);

    const site = (await nova.post('/api/sites').send({ name: 'Depot', organizationId: org.id })).body.site;
    expect(site.organization.name).toBe('Second Team');
    expect(await nova.post('/api/expenses').send({ siteId: site.id, category: 'FUEL', description: 'Diesel', amountPaise: 500, spentOn: date })).toHaveProperty('status', 201);
    expect((await nova.get('/api/expenses')).body.items[0].site.organization.name).toBe('Second Team');
    expect(await nova.put(`/api/sites/${site.id}`).send({ name: 'New Depot' })).toHaveProperty('status', 200);
    expect(await nova.delete(`/api/sites/${site.id}`)).toHaveProperty('status', 200);
    expect((await nova.get('/api/expenses')).body.items).toEqual([]);
    expect(await nova.put(`/api/employees/${foreign.id}/account`).send({ email: 'worker@company.com', password: 'Worker@123' })).toHaveProperty('status', 200);
    expect(await nova.delete(`/api/employees/${foreign.id}/account`)).toHaveProperty('status', 200);
    expect(await nova.delete(`/api/employees/${foreign.id}`)).toHaveProperty('status', 200);
    expect(await admin.delete(`/api/employees/${own.id}`)).toHaveProperty('status', 403);
    expect(await nova.get('/api/supernova/stats')).toHaveProperty('status', 404);
    expect(await nova.post('/api/supernova/wipe')).toHaveProperty('status', 404);
  });

  it('deletes an organization and its records without deleting another organization', async () => {
    const nova = await loginAgent(SUPER);
    const org = (await nova.post('/api/organizations').send({ name: 'To Delete' })).body.organization;
    expect(await nova.post('/api/admins').send({ ...manager, organizationId: org.id })).toHaveProperty('status', 201);
    const admin = await loginAgent(ADMIN);
    const other = await loginAgent(manager);
    const employee = (await other.post('/api/employees').send(employeeInput)).body.employee;
    const date = todayISO();
    const { month, year } = monthOf(date);
    const site = (await other.post('/api/sites').send({ name: 'Site' })).body.site;
    expect(await other.post('/api/expenses').send({ siteId: site.id, category: 'FUEL', description: 'Diesel', amountPaise: 500, spentOn: date })).toHaveProperty('status', 201);
    expect(await other.post('/api/attendance/bulk').send({ date, entries: [{ employeeId: employee.id, status: 'PRESENT' }] })).toHaveProperty('status', 200);
    expect(await other.post('/api/advances').send({ employeeId: employee.id, amountPaise: 1000, paidOn: date, mode: 'CASH' })).toHaveProperty('status', 201);
    await other.post('/api/payroll/generate').send({ month, year });
    const pay = (await other.get(`/api/payroll?month=${month}&year=${year}`)).body.items[0];
    await other.patch(`/api/payroll/${pay.id}/lock`);
    const own = (await admin.post('/api/employees').send(employeeInput)).body.employee;
    const mover = { name: 'Moving Admin', email: 'mover@company.com', password: 'Manager@123' };
    const moverId = (await nova.post('/api/admins').send({ ...mover, organizationId: DEFAULT_ORG_ID })).body.admin.id;
    const movingAdmin = await loginAgent(mover);
    expect(await movingAdmin.post('/api/advances').send({ employeeId: own.id, amountPaise: 500, paidOn: date, mode: 'CASH' })).toHaveProperty('status', 201);
    const ownSite = (await admin.post('/api/sites').send({ name: 'Own Site' })).body.site;
    expect(await movingAdmin.post('/api/expenses').send({ siteId: ownSite.id, category: 'FUEL', description: 'Own expense', amountPaise: 500, spentOn: date })).toHaveProperty('status', 201);
    expect(await nova.put(`/api/admins/${moverId}`).send({ name: mover.name, email: mover.email, organizationId: org.id })).toHaveProperty('status', 200);
    expect(await nova.put(`/api/organizations/${org.id}`).send({ name: 'Renamed' })).toHaveProperty('status', 200);
    expect(await admin.delete(`/api/organizations/${org.id}`)).toHaveProperty('status', 403);
    expect(await nova.delete(`/api/organizations/${org.id}`)).toHaveProperty('status', 200);
    expect(await other.get('/api/auth/me')).toHaveProperty('status', 401);
    expect((await nova.get('/api/employees')).body.items.map((e: { id: number }) => e.id)).toEqual([own.id]);
    expect((await nova.get('/api/expenses')).body.items).toMatchObject([{ description: 'Own expense', createdBy: 'SuperNova' }]);
    expect((await nova.get('/api/advances')).body.items).toMatchObject([{ employeeId: own.id, createdBy: 'SuperNova' }]);
    expect((await nova.get(`/api/payroll?month=${month}&year=${year}`)).body.items).toEqual([]);
  });
});
