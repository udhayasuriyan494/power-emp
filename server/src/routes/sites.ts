import { Router } from 'express';
import { siteInputSchema } from '@ems/shared';
import { prisma } from '../db';
import { conflict } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, organizationScope, requireAuth } from '../middleware/auth';
import { toSiteDto } from '../lib/serialize';

export const sitesRouter = Router();
sitesRouter.use(requireAuth, adminOnly);

sitesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const sites = await prisma.site.findMany({ where: organizationScope(req), orderBy: { id: 'asc' } });
    res.json({ items: sites.map(toSiteDto) });
  }),
);

sitesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name } = parse(siteInputSchema, req.body);
    const scope = organizationScope(req);
    const existing = (await prisma.site.findMany({ where: scope, select: { name: true } })).some(
      (s) => s.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) throw conflict('A site with that name already exists');
    const site = await prisma.site.create({ data: { name, ...scope } });
    res.status(201).json({ site: toSiteDto(site) });
  }),
);
