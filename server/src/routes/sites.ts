import { Router } from 'express';
import { idSchema, siteInputSchema } from '@ems/shared';
import { prisma } from '../db';
import { conflict, notFound } from '../errors';
import { asyncHandler, parse } from '../middleware/common';
import { adminOnly, creationOrganizationId, organizationScope, requireAuth, superOnly } from '../middleware/auth';
import { toSiteDto } from '../lib/serialize';

export const sitesRouter = Router();
sitesRouter.use(requireAuth, adminOnly);

sitesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const sites = await prisma.site.findMany({ where: organizationScope(req), include: { organization: true }, orderBy: { id: 'asc' } });
    res.json({ items: sites.map(toSiteDto) });
  }),
);

sitesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, organizationId: requestedId } = parse(siteInputSchema, req.body);
    const scope = { organizationId: await creationOrganizationId(req, requestedId) };
    const existing = (await prisma.site.findMany({ where: scope, select: { name: true } })).some(
      (s) => s.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) throw conflict('A site with that name already exists');
    const site = await prisma.site.create({ data: { name, ...scope }, include: { organization: true } });
    res.status(201).json({ site: toSiteDto(site) });
  }),
);

sitesRouter.put('/:id', superOnly, asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const { name } = parse(siteInputSchema, req.body);
  const existing = await prisma.site.findUnique({ where: { id } });
  if (!existing) throw notFound('Site not found');
  const sameName = await prisma.site.findMany({ where: { organizationId: existing.organizationId, id: { not: id } } });
  if (sameName.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw conflict('A site with that name already exists');
  const site = await prisma.site.update({ where: { id }, data: { name }, include: { organization: true } });
  res.json({ site: toSiteDto(site) });
}));

sitesRouter.delete('/:id', superOnly, asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  if (!(await prisma.site.findUnique({ where: { id } }))) throw notFound('Site not found');
  await prisma.$transaction([
    prisma.expense.deleteMany({ where: { siteId: id } }),
    prisma.site.delete({ where: { id } }),
  ]);
  res.json({ ok: true });
}));
