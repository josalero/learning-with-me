import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { GUIDE_VERSION, type HouseholdGuide, type HouseholdRule } from '../../shared/householdGuide.js';
import { normalizeSearch } from '../../shared/search.js';
import { getDb } from '../db/client.js';
import { householdGuideBaseRules, householdGuideEdits, workspaces } from '../db/schema.js';
import { requireUser } from './auth.js';

export async function loadGuide(db: Pick<ReturnType<typeof getDb>, 'select'>, workspaceId: string): Promise<HouseholdGuide> {
  const base = await db.select().from(householdGuideBaseRules).where(eq(householdGuideBaseRules.edition, GUIDE_VERSION))
    .orderBy(asc(householdGuideBaseRules.position));
  const edits = await db.select({ revision: householdGuideEdits.revision, rule: householdGuideEdits.rule }).from(householdGuideEdits)
    .where(eq(householdGuideEdits.workspaceId, workspaceId)).orderBy(asc(householdGuideEdits.revision));
  const rules = new Map<string, HouseholdRule>();
  let general: HouseholdRule | undefined;
  for (const { family, fixed, economy, balanced, premium, page, isGeneral } of base) {
    const entry = { family, fixed, economy, balanced, premium, page: page ?? undefined };
    if (isGeneral) general = entry;
    else rules.set(family, entry);
  }
  if (!general || !rules.size) throw new Error('Falta la edición inicial de la guía en PostgreSQL.');
  for (const edit of edits) {
    const entry = { ...edit.rule, revision: edit.revision };
    if (entry.family === general.family) general = entry;
    else rules.set(entry.family, entry);
  }
  const revision = edits.at(-1)?.revision ?? 0;
  return { version: revision ? GUIDE_VERSION + '.r' + revision : GUIDE_VERSION, revision, general, rules: [...rules.values()] };
}

const criterion = z.string().trim().min(1).max(1200);
const change = z.object({
  revision: z.number().int().nonnegative(), create: z.boolean(),
  family: z.string().trim().min(1).max(120), fixed: criterion, economy: criterion, balanced: criterion, premium: criterion,
}).strict();

export function registerGuideRoutes(app: FastifyInstance) {
  app.get('/api/household-guide', async (request, reply) => {
    const user = await requireUser(request, reply);
    if (user) return loadGuide(getDb(), user.workspaceId);
  });
  app.put('/api/household-guide', async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    if (!user.isAdmin && !user.isDemo) return reply.code(403).send({ error: 'Solo administración y la cuenta demo pueden editar la guía.' });
    const input = change.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: 'Completá los requisitos y los criterios de las tres gamas.' });
    const { revision, create, ...rule } = input.data;
    const result = await getDb().transaction(async (tx) => {
      await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, user.workspaceId)).for('update');
      const guide = await loadGuide(tx, user.workspaceId);
      if (guide.revision !== revision) return { error: 'La guía cambió. Recargá la versión vigente antes de guardar.' };
      const old = [guide.general, ...guide.rules].find((entry) => normalizeSearch(entry.family) === normalizeSearch(rule.family));
      if (create === !!old) return { error: create ? 'La familia ya existe.' : 'La familia ya no existe.' };
      const updated = { ...old, ...rule, family: old?.family ?? rule.family };
      if (old && old.fixed === rule.fixed && old.economy === rule.economy && old.balanced === rule.balanced && old.premium === rule.premium) return guide;
      await tx.insert(householdGuideEdits).values({ workspaceId: user.workspaceId, revision: revision + 1, rule: updated, editorId: user.id });
      return loadGuide(tx, user.workspaceId);
    });
    if ('error' in result) return reply.code(409).send(result);
    return result;
  });
}
