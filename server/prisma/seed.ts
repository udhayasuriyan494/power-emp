import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  DEFAULT_ORGANIZATION_NAME,
  daysInMonth,
  prevMonth,
  todayISO,
  toISODate,
  weekdayOf,
  type AttendanceStatus,
} from '@ems/shared';
import '../src/config';

const prisma = new PrismaClient();

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? 'admin@company.com').toLowerCase();
// Real deployments (SEED_ADMIN_ONLY=true, or any PostgreSQL database) get just the admin, with no demo data
const ADMIN_ONLY = process.env.SEED_ADMIN_ONLY === 'true' || /^postgres(ql)?:/i.test(process.env.DATABASE_URL ?? '');
// The demo password is public, so it is never used for a real deployment
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (ADMIN_ONLY ? '' : 'Admin@123');
// SuperNova (top role). Real deployments must pass SUPERNOVA_EMAIL / SUPERNOVA_PASSWORD;
// the demo login below is only created for local development seeds.
const SUPERNOVA_EMAIL = (process.env.SUPERNOVA_EMAIL ?? (ADMIN_ONLY ? '' : 'supernova@company.com')).toLowerCase();
const SUPERNOVA_PASSWORD = process.env.SUPERNOVA_PASSWORD ?? (ADMIN_ONLY ? '' : 'SuperNova@123');
const DEMO_EMPLOYEE_EMAIL = 'ravi@company.com';
const DEMO_EMPLOYEE_PASSWORD = 'Employee@123';

const SAMPLE_EMPLOYEES = [
  { name: 'Ravi Kumar', phone: '9876500001', designation: 'Site Supervisor', joinDate: '2023-04-10', dailyRatePaise: 80000 },
  { name: 'Priya Sharma', phone: '9876500002', designation: 'Accountant', joinDate: '2023-07-01', dailyRatePaise: 100000 },
  { name: 'Arjun Singh', phone: '9876500003', designation: 'Electrician', joinDate: '2024-01-15', dailyRatePaise: 90000 },
  { name: 'Meena Patel', phone: '9876500004', designation: 'Helper', joinDate: '2024-06-20', dailyRatePaise: 60000 },
  { name: 'Suresh Reddy', phone: '9876500005', designation: 'Driver', joinDate: '2022-11-05', dailyRatePaise: 72550 },
];

function statusFor(employeeIndex: number, day: number): AttendanceStatus {
  const h = (day * 7 + employeeIndex * 5) % 12;
  if (h === 0) return 'ABSENT';
  if (h === 1) return 'HALF_DAY';
  return 'PRESENT';
}

async function main() {
  if (!ADMIN_PASSWORD) throw new Error('Set ADMIN_PASSWORD to seed a real deployment');
  const { id: organizationId } = await prisma.organization.upsert({
    where: { name: DEFAULT_ORGANIZATION_NAME }, update: {}, create: { name: DEFAULT_ORGANIZATION_NAME },
  });
  // Expenses need at least one site; more can be added from the Company Expense tab
  const site = { organizationId, name: 'Main Site' };
  await prisma.site.upsert({ where: { organizationId_name: site }, update: {}, create: site });

  const admin = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: {},
    create: {
      email: ADMIN_EMAIL,
      name: 'Administrator',
      role: 'ADMIN',
      organizationId,
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 10),
    },
  });
  console.log(`Admin ready: ${ADMIN_EMAIL}${process.env.ADMIN_PASSWORD ? '' : ` / ${ADMIN_PASSWORD}`}`);

  if (SUPERNOVA_EMAIL && SUPERNOVA_PASSWORD) {
    const passwordHash = await bcrypt.hash(SUPERNOVA_PASSWORD, 10);
    await prisma.user.upsert({
      where: { email: SUPERNOVA_EMAIL },
      update: { role: 'SUPERNOVA', passwordHash, organizationId: null, sessionId: null },
      create: { email: SUPERNOVA_EMAIL, name: 'SuperNova', role: 'SUPERNOVA', passwordHash },
    });
    console.log(`SuperNova ready: ${SUPERNOVA_EMAIL}${process.env.SUPERNOVA_PASSWORD ? '' : ` / ${SUPERNOVA_PASSWORD}`}`);
  }

  if (ADMIN_ONLY) {
    console.log('SEED_ADMIN_ONLY set, skipping sample data.');
    return;
  }

  if ((await prisma.employee.count({ where: { organizationId } })) > 0) {
    console.log('Employees already exist, skipping sample data.');
    return;
  }

  const employees = [];
  for (const [i, e] of SAMPLE_EMPLOYEES.entries()) {
    employees.push(
      await prisma.employee.create({
        data: { ...e, organizationId, empCode: `EMP${String(i + 1).padStart(3, '0')}`, status: 'ACTIVE' },
      }),
    );
  }

  await prisma.user.create({
    data: {
      email: DEMO_EMPLOYEE_EMAIL,
      name: employees[0].name,
      role: 'EMPLOYEE',
      organizationId,
      employeeId: employees[0].id,
      passwordHash: await bcrypt.hash(DEMO_EMPLOYEE_PASSWORD, 10),
    },
  });

  // Attendance: whole previous month up to today (Sundays are weekly off)
  const today = todayISO();
  const [cy, cm] = today.split('-').map(Number);
  const prev = prevMonth(cy, cm);
  const attendance: Array<{ employeeId: number; date: string; status: string; markedById: number }> = [];
  for (const { year, month } of [prev, { year: cy, month: cm }]) {
    for (let day = 1; day <= daysInMonth(year, month); day++) {
      const date = toISODate(year, month, day);
      if (date > today || weekdayOf(date) === 0) continue;
      employees.forEach((emp, idx) =>
        attendance.push({ employeeId: emp.id, date, status: statusFor(idx, day), markedById: admin.id }),
      );
    }
  }
  for (const row of attendance) await prisma.attendance.create({ data: row });

  const prevDate = (day: number) => toISODate(prev.year, prev.month, day);
  const advances = [
    { e: 0, amountPaise: 200000, paidOn: prevDate(5), mode: 'CASH', note: 'Festival advance' },
    { e: 1, amountPaise: 500000, paidOn: prevDate(12), mode: 'UPI', note: 'Medical expense' },
    { e: 2, amountPaise: 150000, paidOn: prevDate(18), mode: 'BANK', note: null },
    { e: 3, amountPaise: 3000000, paidOn: prevDate(20), mode: 'CASH', note: 'Large advance (exceeds earnings)' },
    { e: 4, amountPaise: 100000, paidOn: today, mode: 'UPI', note: 'Fuel' },
  ];
  for (const a of advances) {
    await prisma.advance.create({
      data: {
        employeeId: employees[a.e].id,
        amountPaise: a.amountPaise,
        paidOn: a.paidOn,
        mode: a.mode,
        note: a.note,
        createdById: admin.id,
      },
    });
  }

  console.log(`Seeded ${employees.length} employees, ${attendance.length} attendance rows, ${advances.length} advances.`);
  console.log(`Demo employee login: ${DEMO_EMPLOYEE_EMAIL} / ${DEMO_EMPLOYEE_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
