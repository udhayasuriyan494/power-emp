import type { Prisma } from '@prisma/client';

export async function detachUsers(tx: Prisma.TransactionClient, ids: number[], ownerId: number) {
  if (!ids.length) return;
  await tx.advance.updateMany({ where: { createdById: { in: ids } }, data: { createdById: ownerId } });
  await tx.expense.updateMany({ where: { createdById: { in: ids } }, data: { createdById: ownerId } });
  await tx.attendance.updateMany({ where: { markedById: { in: ids } }, data: { markedById: null } });
}

export async function deleteEmployeeRecords(tx: Prisma.TransactionClient, ids: number[]) {
  if (!ids.length) return;
  await tx.attendance.deleteMany({ where: { employeeId: { in: ids } } });
  await tx.advance.deleteMany({ where: { employeeId: { in: ids } } });
  await tx.payroll.deleteMany({ where: { employeeId: { in: ids } } });
}
