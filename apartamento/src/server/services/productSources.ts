import { DEFAULT_BUDGET_TIER } from '../../shared/budgetProfiles.js';
import type { BudgetTier, CatalogItem } from '../../shared/types.js';
import { searchProductIndex } from '../scrapers/productIndex.js';
import { findSimanOffers, simanTerm } from '../scrapers/siman.js';
import { catalogCandidate, catalogQueries, searchStoreCatalog, type CatalogCandidate } from '../scrapers/storeCatalog.js';

export type SourceQuery = {
  item: CatalogItem;
  tier: BudgetTier;
  website: URL;
  probeKind?: string;
  /** True when a candidate is the purchased product, so a source can stop at the first variant that finds one. */
  fits: (candidate: CatalogCandidate) => boolean;
};

/**
 * One way to list a store's products without a model. `find` returns undefined when the source cannot read this store,
 * and an empty list when it read the store and found nothing.
 */
export type ProductSource = { name: string; find: (query: SourceQuery) => Promise<CatalogCandidate[] | undefined> };

const simanSearch: ProductSource = {
  name: 'siman',
  find: async ({ item, tier, website }) => website.origin === 'https://cr.siman.com' && tier === DEFAULT_BUDGET_TIER && simanTerm(item)
    ? (await findSimanOffers(item, website)).map(catalogCandidate) : undefined,
};

const storeCatalog: ProductSource = {
  name: 'catalog',
  find: ({ item, website, probeKind, fits }) => searchStoreCatalog(item, website, probeKind, fits),
};

const productIndex: ProductSource = {
  name: 'index',
  find: ({ item, website, probeKind }) => searchProductIndex(website, probeKind, catalogQueries(item)),
};

/** Tried in order: the store's live search first, then the daily copy of its listing, which also covers stores without a search. */
export const PRODUCT_SOURCES: ProductSource[] = [simanSearch, storeCatalog, productIndex];

/**
 * Asks each source in turn and stops at the first that finds a fitting product. Undefined means no source could read the
 * store, so only a web search could cover it. A source failure moves on to the next one, and is rethrown only when no
 * source answered.
 */
export async function findStoreCandidates(query: SourceQuery, sources = PRODUCT_SOURCES): Promise<CatalogCandidate[] | undefined> {
  const found = new Map<string, CatalogCandidate>();
  let answered = false;
  let failure: unknown;
  for (const source of sources) {
    let candidates: CatalogCandidate[] | undefined;
    try { candidates = await source.find(query); }
    catch (error) {
      failure = error;
      continue;
    }
    if (!candidates) continue;
    answered = true;
    for (const candidate of candidates) if (!found.has(candidate.productUrl)) found.set(candidate.productUrl, candidate);
    if (candidates.some(query.fits)) break;
  }
  if (!answered && failure) throw failure;
  return answered ? [...found.values()] : undefined;
}
