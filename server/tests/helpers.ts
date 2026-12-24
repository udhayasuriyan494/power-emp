import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/db';

export const app = createApp();

export const ADMIN = { email: 'admin@company.com', password: 'Admin@123' };
export const SUPER = { email: 'supernova@company.com', password: 'SuperNova@123' };
export const EMP_USER = { email: 'emp1@company.com', password: 'Employee@123' };
export const DEFAULT_ORG_ID = 1;

export async function resetDb() {
  await prisma.machineryRental.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.site.deleteMany();
  await prisma.payroll.deleteMany();
  await prisma.advance.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.user.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.organization.deleteMany({ where: { id: { not: DEFAULT_ORG_ID } } });
  await prisma.organization.updateMany({ data: { plan: 'TRIAL', subscriptionEndsAt: null, employeeLimit: null } });
  await prisma.loginAttempt.deleteMany();
}

export async function createAdmin() {
  return prisma.user.create({
    data: {
      email: ADMIN.email,
      name: 'Admin',
      role: 'ADMIN',
      organizationId: DEFAULT_ORG_ID,
      passwordHash: await bcrypt.hash(ADMIN.password, 4),
    },
  });
}

export async function createSuperNova() {
  return prisma.user.create({
    data: {
      email: SUPER.email,
      name: 'SuperNova',
      role: 'SUPERNOVA',
      passwordHash: await bcrypt.hash(SUPER.password, 4),
    },
  });
}

export async function loginAgent(creds: { email: string; password: string }) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send(creds);
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export async function createEmployee(
  overrides: Partial<{ name: string; dailyRatePaise: number; status: string; joinDate: string }> = {},
) {
  const count = await prisma.employee.count();
  return prisma.employee.create({
    data: {
      empCode: `EMP${String(count + 1).padStart(3, '0')}`,
      organizationId: DEFAULT_ORG_ID,
      name: overrides.name ?? `Employee ${count + 1}`,
      phone: '9876543210',
      designation: 'Worker',
      joinDate: overrides.joinDate ?? '2024-01-01',
      dailyRatePaise: overrides.dailyRatePaise ?? 100000,
      status: overrides.status ?? 'ACTIVE',
    },
  });
}

export async function seedAttendance(rows: Array<{ employeeId: number; date: string; status: string }>) {
  for (const data of rows) await prisma.attendance.create({ data });
}

export async function createEmployeeUser(employeeId: number) {
  return prisma.user.create({
    data: {
      email: EMP_USER.email,
      name: 'Emp User',
      role: 'EMPLOYEE',
      organizationId: DEFAULT_ORG_ID,
      employeeId,
      passwordHash: await bcrypt.hash(EMP_USER.password, 4),
    },
  });
}
