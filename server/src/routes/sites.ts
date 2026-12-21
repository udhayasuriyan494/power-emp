import { Router } from 'express';
import { siteInputSchema } from '@ems/shared';
import { prisma } from '../db';
import { conflict } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, requireAuth } from '../middleware/auth';
import { toSiteDto } from '../lib/serialize';

export const sitesRouter = Router();
sitesRouter.use(requireAuth, adminOnly);

sitesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const sites = await prisma.site.findMany({ orderBy: { id: 'asc' } });
    res.json({ items: sites.map(toSiteDto) });
  }),
);

sitesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name } = parse(siteInputSchema, req.body);
    const existing = (await prisma.site.findMany({ select: { name: true } })).some(
      (s) => s.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) throw conflict('A site with that name already exists');
    const site = await prisma.site.create({ data: { name } });
    res.status(201).json({ site: toSiteDto(site) });
  }),
);
