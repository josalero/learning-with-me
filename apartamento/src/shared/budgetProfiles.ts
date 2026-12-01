import { BUDGET_TIERS, type BudgetTier, type CatalogItem, type FurnishingProject, type LineItemQuote } from './types.js';

export const DEFAULT_BUDGET_TIER: BudgetTier = 'balanced';

export const budgetProfiles = {
  economy: {
    label: 'Gama baja', description: 'Configuración esencial.',
    quality: 'La ficha acredita la construcción y las funciones básicas de la familia.',
    brands: 'La guía 1.0 clasifica el modelo o variante exacta.',
  },
  balanced: {
    label: 'Gama media', description: 'Mejora de uso frecuente.',
    quality: 'La ficha acredita la mejora de desempeño, limpieza, durabilidad o control que exige la familia.',
    brands: 'La guía 1.0 clasifica el modelo o variante exacta.',
  },
  premium: {
    label: 'Gama alta', description: 'Prestación diferenciada.',
    quality: 'La ficha acredita la construcción, el desempeño o el mantenimiento que exige la familia.',
    brands: 'La guía 1.0 clasifica el modelo o variante exacta.',
  },
} satisfies Record<BudgetTier, { label: string; description: string; quality: string; brands: string }>;

export function quantityForTier(item: CatalogItem, tier: BudgetTier) {
  return item.quantityByTier?.[tier] ?? item.qty;
}

export function selectedBudgetTiers(project: Pick<FurnishingProject, 'budgetTiers'>) {
  const selected = BUDGET_TIERS.filter((tier) => project.budgetTiers?.includes(tier));
  return selected.length ? selected : [DEFAULT_BUDGET_TIER];
}

export function primaryBudgetTier(project: Pick<FurnishingProject, 'budgetTiers'>): BudgetTier {
  const tiers = selectedBudgetTiers(project);
  return tiers.includes(DEFAULT_BUDGET_TIER) ? DEFAULT_BUDGET_TIER : tiers[0]!;
}

export function quoteTier(quote: LineItemQuote): BudgetTier {
  return quote.tier ?? DEFAULT_BUDGET_TIER;
}

const tierRank = { economy: 0, balanced: 1, premium: 2 } as const;

/** A sheet that proves this grade can fill the requested card or a stricter one. */
export function tierAtMost(proven: BudgetTier, requested: BudgetTier) {
  return tierRank[proven] <= tierRank[requested];
}

export function quotesForTier(item: CatalogItem, tier: BudgetTier) {
  return item.quotes.filter((quote) => quoteTier(quote) === tier);
}

export function budgetQuoteJobs(project: FurnishingProject, scope: 'pending' | 'all' = 'pending', tier?: BudgetTier) {
  const tiers = tier ? [tier] : selectedBudgetTiers(project);
  return project.items.flatMap((item) => tiers
    .filter((tier) => scope === 'all' || !item.quotes.some((quote) => quoteTier(quote) === tier))
    .map((tier) => ({ item, tier })));
}
