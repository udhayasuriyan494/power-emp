import { Router } from 'express';
import { idSchema, siteInputSchema } from '@ems/shared';
import { prisma } from '../db';
import { conflict, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, requireAuth, superOnly } from '../middleware/auth';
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

sitesRouter.put(
  '/:id',
  superOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    const { name } = parse(siteInputSchema, req.body);
    if (!(await prisma.site.findUnique({ where: { id } }))) throw notFound('Site not found');
    const clash = (await prisma.site.findMany({ select: { id: true, name: true } })).some(
      (s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase(),
    );
    if (clash) throw conflict('A site with that name already exists');
    const site = await prisma.site.update({ where: { id }, data: { name } });
    res.json({ site: toSiteDto(site) });
  }),
);

sitesRouter.delete(
  '/:id',
  superOnly,
  asyncHandler(async (req, res) => {
    const id = parse(idSchema, req.params.id);
    if (!(await prisma.site.findUnique({ where: { id } }))) throw notFound('Site not found');
    const used = await prisma.expense.count({ where: { siteId: id } });
    if (used > 0) throw conflict(`This site has ${used} expense${used === 1 ? '' : 's'}. Delete or move them first.`);
    await prisma.site.delete({ where: { id } });
    res.json({ ok: true });
  }),
);
