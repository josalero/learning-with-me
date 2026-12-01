import { and, eq } from 'drizzle-orm';
import type { FurnishingProject } from '../../shared/types.js';
import { originalGuide, type HouseholdGuide } from '../../shared/householdGuide.js';
import { quoteTier, tierAtMost } from '../../shared/budgetProfiles.js';
import type { LineItemQuote } from '../../shared/types.js';
import { getDb } from '../db/client.js';
import { projects, workspaces } from '../db/schema.js';

import { loadGuide } from './householdGuide.js';

type Db = ReturnType<typeof getDb>;
type ProjectConnection = Pick<Db, 'select' | 'update'>;

function storedGradeFits(quote: LineItemQuote, guide: HouseholdGuide) {
  const classification = quote.classification;
  const requested = quoteTier(quote);
  if (!classification?.findings.length || classification.generalRevision !== (guide.general.revision ?? 0) || !tierAtMost(classification.tier, requested)) return false;
  return classification.findings.every((entry) => {
    const current = guide.rules.find((rule) => rule.family === entry.family);
    const proven = (['economy', 'balanced', 'premium'] as const).find((level) => current?.[level] === entry.rule);
    return !!current && (current.revision ?? 0) === entry.revision && proven !== undefined && tierAtMost(proven, requested);
  });
}

export function projectFromRow(row: typeof projects.$inferSelect, guide: HouseholdGuide = originalGuide): FurnishingProject {
  const project = row.payload as FurnishingProject;
  return {
    ...project,
    guideVersion: guide.version,
    guideDefinitions: guide.general,
    items: project.items.map((item) => {
      const legacy = item.quotes.filter((quote) => !storedGradeFits(quote, guide));
      if (!legacy.length) return item;
      return { ...item, quotes: item.quotes.filter((quote) => !legacy.includes(quote)), unclassifiedQuotes: [...(item.unclassifiedQuotes ?? []), ...legacy] };
    }),
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    address: row.address,
    region: row.region as FurnishingProject['region'],
    usdCrcRate: row.usdCrcRate,
  };
}

export async function loadOwnedProject(db: ProjectConnection, workspaceId: string, projectId: string, lock = false) {
  // Keep the guide revision stable through writes that finish a quote or edit an item.
  if (lock) await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId)).for('share');
  const query = db.select().from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId))).limit(1);
  const [row] = await (lock ? query.for('update') : query);
  return row ? projectFromRow(row, await loadGuide(db, workspaceId)) : null;
}

export async function saveProjectPayload(db: ProjectConnection, project: FurnishingProject) {
  const { guideVersion: _version, guideDefinitions: _definitions, ...payload } = project;
  await db.update(projects).set({ payload, usdCrcRate: project.usdCrcRate, updatedAt: new Date() })
    .where(and(eq(projects.id, project.id), eq(projects.workspaceId, project.workspaceId)));
}
