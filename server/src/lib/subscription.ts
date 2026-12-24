import type { Prisma } from '@prisma/client';
import type { SessionUser } from '@ems/shared';
import { paymentRequired } from '../errors';

/** Throws if the organization has no room for one more ACTIVE employee. Call inside the writing transaction. */
export async function assertEmployeeSeat(tx: Prisma.TransactionClient, user: SessionUser, organizationId: number) {
  if (user.role === 'SUPERNOVA') return;
  // A no-op write before any read locks the row, so simultaneous requests are counted one at a time.
  // It is raw SQL because Prisma's update() reads first, which makes SQLite fail instead of wait.
  await tx.$executeRaw`UPDATE "Organization" SET "id" = "id" WHERE "id" = ${organizationId}`;
  const { employeeLimit } = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { employeeLimit: true } });
  if (employeeLimit === null) return;
  if ((await tx.employee.count({ where: { organizationId, status: 'ACTIVE' } })) >= employeeLimit) {
    throw paymentRequired(`Your plan allows ${employeeLimit} active employees. Contact us to raise the limit.`);
  }
}
