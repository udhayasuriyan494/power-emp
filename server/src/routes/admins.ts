import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { adminCreateSchema, adminUpdateSchema, idSchema, type AdminDto } from '@ems/shared';
import type { User } from '@prisma/client';
import { prisma } from '../db';
import { badRequest, conflict, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { requireAuth, superOnly } from '../middleware/auth';

// Managing Admin accounts is reserved for SuperNova.
export const adminsRouter = Router();
adminsRouter.use(requireAuth, superOnly);

const toAdminDto = (u: User & { organization: AdminDto['organization'] }): AdminDto => ({
  id: u.id,
  email: u.email,
  name: u.name,
  createdAt: u.createdAt.toISOString(),
  organization: u.organization,
});

/** Only ADMIN accounts are manageable here; SuperNova and employee logins are never touched. */
async function findAdmin(id: number) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.role !== 'ADMIN') throw notFound('Admin not found');
  return user;
}

async function assertEmailFree(email: string, exceptId?: number) {
  const taken = await prisma.user.findUnique({ where: { email } });
  if (taken && taken.id !== exceptId) throw conflict('That email is already in use');
}

async function assertOrganizationExists(id: number) {
  if (!(await prisma.organization.findUnique({ where: { id } }))) {
    throw badRequest('Unknown organization', [{ path: 'organizationId', message: 'Choose an existing organization' }]);
  }
}

adminsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const admins = await prisma.user.findMany({
      where: { role: 'ADMIN' }, orderBy: { name: 'asc' }, include: { organization: true },
    });
    res.json({ items: admins.map(toAdminDto) });
  }),
);

adminsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, email, password, organizationId } = parse(adminCreateSchema, req.body);
    await assertOrganizationExists(organizationId);
    await assertEmailFree(email);
    const admin = await prisma.user.create({
      data: { name, email, organizationId, role: 'ADMIN', passwordHash: await bcrypt.hash(password, 10) },
      include: { organization: true },
    });
    res.status(201).json({ admin: toAdminDto(admin) });
  }),
);

adminsRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { name, email, password, organizationId } = parse(adminUpdateSchema, req.body);
    const existing = await findAdmin(id);
    await assertOrganizationExists(organizationId);
    await assertEmailFree(email, id);
    const admin = await prisma.user.update({
      where: { id },
      data: {
        name, email, organizationId,
        ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}),
        ...(password || existing.organizationId !== organizationId ? { sessionId: null } : {}),
      },
      include: { organization: true },
    });
    res.json({ admin: toAdminDto(admin) });
  }),
);

// Records the admin created (advances, expenses) are kept and handed over to the SuperNova doing the
// deletion; attendance marks simply lose their "marked by". The deleted admin's session stops working
// immediately because requireAuth looks the user up on every request.
adminsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    await findAdmin(id);
    const newOwner = req.user!.id;
    const [advances, expenses] = await prisma.$transaction([
      prisma.advance.updateMany({ where: { createdById: id }, data: { createdById: newOwner } }),
      prisma.expense.updateMany({ where: { createdById: id }, data: { createdById: newOwner } }),
      prisma.attendance.updateMany({ where: { markedById: id }, data: { markedById: null } }),
      prisma.user.delete({ where: { id } }),
    ]);
    res.json({ reassigned: { advances: advances.count, expenses: expenses.count } });
  }),
);
