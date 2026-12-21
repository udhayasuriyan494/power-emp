import { Router } from 'express';
import { organizationInputSchema } from '@ems/shared';
import { prisma } from '../db';
import { requireAuth, superOnly } from '../middleware/auth';
import { asyncHandler, parse } from '../middleware/common';

export const organizationsRouter = Router();
organizationsRouter.use(requireAuth, superOnly);

organizationsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await prisma.organization.findMany({ orderBy: { name: 'asc' } });
    res.json({ items });
  }),
);

organizationsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parse(organizationInputSchema, req.body);
    const organization = await prisma.organization.create({ data });
    res.status(201).json({ organization });
  }),
);
