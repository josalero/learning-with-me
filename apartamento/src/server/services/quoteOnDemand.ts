import { randomUUID } from 'node:crypto';
import { matchesPurchase, publishedDimensionsFit } from '../../domain/product-match.js';
import { productPageUrl } from '../../shared/quoteBasis.js';
import { purchaseName } from '../../shared/showerEnclosure.js';
import { productProvenance } from '../../shared/brands.js';
import { isPurchaseSet } from '../../shared/purchaseUnit.js';
import { normalizeSearch } from '../../shared/search.js';
import { findSimanOffers } from '../scrapers/siman.js';
import { budgetQuoteJobs, DEFAULT_BUDGET_TIER, primaryBudgetTier, quoteTier, quotesForTier } from '../../shared/budgetProfiles.js';
import { ENOUGH_VERIFIED_OFFERS, QUOTE_CONCURRENCY, type BudgetQuote, type BudgetTier, type CatalogItem, type FurnishingProject, type LineItemQuote, type QuoteActivity, type QuoteSearch, type StoreRef } from '../../shared/types.js';
import { offlineReason } from '../agents/modelRouter.js';
import { guideRulesFor } from '../agents/guideClassification.js';
import { originalGuide, type HouseholdGuide, type householdRules } from '../../shared/householdGuide.js';
import { assessOffers, findProductPages } from '../agents/pricingAgent.js';
import { logAiSpend, quoteWithSpendLog, type ModelSpend } from '../agents/pricingRequest.js';
import { fetchJsonLdOffers } from '../scrapers/fetchPage.js';
import type { ParsedOffer } from '../scrapers/jsonld-offer.js';
import { assertPublicHttpUrl, matchesStoreWebsite } from '../scrapers/ssrf-guard.js';
import { HOME_STORES, SEED_STORES, storeSellsCategory } from '../scrapers/stores-seed.js';
import { coveredByComparator, orderForTier, readStoreCatalogProduct, type CatalogCandidate } from '../scrapers/storeCatalog.js';
import { findStoreCandidates } from './productSources.js';
import { rankReviewedProducts, type PricedProduct } from './reviewRanking.js';

export type QuoteMode = 'url' | 'agent';
export type QuoteItemResult = { quote: LineItemQuote; mode: QuoteMode; alternatives?: LineItemQuote[] };
type QuoteStore = Pick<StoreRef, 'name' | 'websiteUrl'> & Partial<Pick<StoreRef, 'probeKind'>>;

const CATALOG_ATTEMPTS_PER_STORE = 6;

type QuoteOptions = {
  guide?: HouseholdGuide;
  productUrl?: string;
  /** Search the stores for new products, including the paid web search, even when a saved product link still has a valid price. */
  discover?: boolean;
  tier?: BudgetTier;
  region?: FurnishingProject['region'];
  usdCrcRate?: number;
  stores?: QuoteStore[];
  onActivity?: (activity: QuoteActivity) => void;
};

export function quoteActivity(item: CatalogItem, stage: QuoteActivity['stage'], detail: string, tier: BudgetTier = DEFAULT_BUDGET_TIER): QuoteActivity {
  return { itemId: item.id, itemName: purchaseName(item, tier), stage, detail, tier };
}

function storeForUrl(url: URL): Pick<LineItemQuote, 'storeName' | 'storeUrl' | 'source'> {
  const host = url.hostname.toLowerCase();
  if (['misterprecios.com', 'misterprecios.cr'].includes(host.replace(/^www\./, ''))) {
    return { storeName: 'MisterPrecios', storeUrl: url.origin, source: 'mister_precios' };
  }
  if (['ahorraya.app', 'ahorraya.cr'].includes(host.replace(/^www\./, ''))) {
    return { storeName: 'AhorraYa', storeUrl: url.origin, source: 'ahorra_ya' };
  }
  const registered = [...HOME_STORES, ...SEED_STORES].find((store) => matchesStoreWebsite(url, new URL(store.websiteUrl)));
  return { storeName: registered?.name ?? host.replace(/^www\./, ''), storeUrl: registered?.websiteUrl ?? url.origin, source: 'store_direct' };
}

function offerToQuote(offer: ParsedOffer, usdCrcRate = 0): LineItemQuote | null {
  const amount = offer.priceCrc ?? (offer.priceUsd && usdCrcRate > 0 ? offer.priceUsd * usdCrcRate : 0);
  if (!Number.isFinite(amount) || Math.round(amount) <= 0 || !productPageUrl(offer.productUrl)) return null;
  const stock = offer.availability?.split('/').at(-1)?.toLowerCase();
  return {
    id: randomUUID(),
    ...storeForUrl(assertPublicHttpUrl(offer.productUrl)),
    productUrl: offer.productUrl,
    basis: 'published',
    title: offer.title, brand: offer.brand?.trim().slice(0,120), modelIds: offer.modelIds,
    description: offer.description?.trim().replace(/\s+/g, ' ').slice(0, 480) || undefined,
    dimensions: offer.dimensions && Object.values(offer.dimensions).some(Boolean) ? offer.dimensions : undefined,
    priceCrc: Math.round(amount),
    priceUsd: offer.priceUsd,
    availability: stock === 'instock' ? 'in_stock'
      : stock && ['outofstock', 'soldout', 'discontinued'].includes(stock) ? 'out_of_stock' : 'unknown',
    capturedAt: new Date().toISOString(),
    review: offer.review,
  };
}

type MatchedProduct = PricedProduct & { preferences: number; seller?: string };

function storeLabel(storeName: string, seller?: string) {
  return seller ? seller + ' vía ' + storeName : storeName;
}

function pricedOffer(offer: ParsedOffer, item: CatalogItem, tier: BudgetTier, usdCrcRate?: number) {
  if (!publishedDimensionsFit(item, offer.dimensions)) return;
  if (!matchesPurchase(item, offer.title, offer.description, tier)) return;
  if (isPurchaseSet(item) && !/\b(juego|set|kit|pack|paquete|combo|vajilla|bateria|piezas|pzas|pzs|pcs)\b/.test(normalizeSearch(offer.title))) return;
  const quote = offerToQuote(offer, usdCrcRate);
  if (!quote || quote.availability === 'out_of_stock') return;
  return quote;
}

/** Classifies a group of offers in one batch and keeps those that fit the tier. */
async function matchOffers(offers: ParsedOffer[], item: CatalogItem, tier: BudgetTier, reasons: Set<string>, rules: typeof householdRules, guide: HouseholdGuide, usdCrcRate?: number) {
  const priced = offers.flatMap((offer) => {
    const quote = pricedOffer(offer, item, tier, usdCrcRate);
    return quote ? [{ offer, quote }] : [];
  });
  const assessments = await assessOffers(item, tier, priced.map(({ offer }) => offer), rules, guide);
  const matched: MatchedProduct[] = [];
  assessments.forEach((assessment, index) => {
    if ('reason' in assessment) { reasons.add(assessment.reason); return; }
    const { offer, quote } = priced[index]!;
    quote.classification = assessment.classification;
    quote.storeName = storeLabel(quote.storeName, offer.seller);
    matched.push({ quote, modelIds: offer.modelIds ?? [], preferences: assessment.preferences, seller: offer.seller });
  });
  return matched;
}

async function readPageOffers(url: string, item: CatalogItem, website?: URL) {
  const address = assertPublicHttpUrl(url);
  return address.origin === 'https://cr.siman.com' && (!website || matchesStoreWebsite(address, website))
    ? await findSimanOffers(item, new URL(address.origin), address)
    : await readStoreCatalogProduct(address) ?? await fetchJsonLdOffers(address.href, website);
}

async function quoteFromPage(url: string, item: CatalogItem, tier: BudgetTier, reasons: Set<string>, rules: typeof householdRules, guide: HouseholdGuide, usdCrcRate?: number, website?: URL) {
  const offers = await readPageOffers(url, item, website);
  for (let index = 0; index < offers.length; index += ENOUGH_VERIFIED_OFFERS) {
    const matched = await matchOffers(offers.slice(index, index + ENOUGH_VERIFIED_OFFERS), item, tier, reasons, rules, guide, usdCrcRate);
    if (matched.length) return matched[0];
  }
}

function publicUrl(raw: string) {
  try {
    const url = assertPublicHttpUrl(raw);
    if (!url.port && !url.username && !url.password) return url;
  } catch {
    // A malformed or private address cannot provide a quote.
  }
}

type SearchCounts = { queries: number; errors: number; pages: number; unreadable: number; reasons: Set<string>; rules: typeof householdRules; guide: HouseholdGuide };

async function verifyCandidates(candidates: string[], item: CatalogItem, counts: SearchCounts, tier: BudgetTier, usdCrcRate?: number, websites?: URL[], limit = Number.POSITIVE_INFINITY) {
  const ready: ParsedOffer[] = [];
  for (const candidate of [...new Set(candidates)]) {
    if (ready.length >= limit) break;
    const url = publicUrl(candidate);
    if (!url) continue;
    const website = websites?.find((site) => matchesStoreWebsite(url, site));
    if (!productPageUrl(url.href) || url.protocol !== 'https:' || (websites && !website)) continue;
    counts.pages++;
    try {
      const offers = await readPageOffers(url.href, item, website);
      ready.push(...offers.flatMap((offer) => pricedOffer(offer, item, tier, usdCrcRate) ? [offer] : []).slice(0, limit - ready.length));
    } catch { counts.unreadable++; }
  }
  const matched: MatchedProduct[] = [];
  for (let index = 0; index < ready.length && matched.length < limit; index += ENOUGH_VERIFIED_OFFERS) {
    matched.push(...await matchOffers(ready.slice(index, index + ENOUGH_VERIFIED_OFFERS), item, tier, counts.reasons, counts.rules, counts.guide, usdCrcRate));
  }
  return matched.slice(0, limit);
}

export class UnselectedQuote extends Error {
  readonly search: QuoteSearch;
  constructor(detail: string, offers: LineItemQuote[] = []) {
    super(detail);
    this.search = { checkedAt: new Date().toISOString(), detail, offers };
  }
}

export async function quoteItemOnDemand(item: CatalogItem, options: QuoteOptions = {}): Promise<QuoteItemResult> {
  const tier = options.tier ?? DEFAULT_BUDGET_TIER;
  const current = quotesForTier(item, tier);
  const report = (stage: QuoteActivity['stage'], detail: string) => options.onActivity?.(quoteActivity(item, stage, detail, tier));
  const reasons = new Set<string>();
  const guide = options.guide ?? originalGuide;
  let rules: typeof householdRules;
  try { rules = await guideRulesFor(item, guide); }
  catch { throw new UnselectedQuote('Sin clasificar. No se pudo identificar la familia del artículo con la guía.'); }
  if (!rules.length) throw new UnselectedQuote('Sin clasificar. Sin referencia disponible: falta identificar una familia con regla aplicable en la guía ' + guide.version + '.' + (offlineReason() ? ' ' + offlineReason() : ''));
  if (options.productUrl) {
    report('verifying', 'Leyendo el precio publicado en el enlace de la tienda.');
    const product = await quoteFromPage(options.productUrl, item, tier, reasons, rules, guide, options.usdCrcRate).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'StoreRequestLimitError') throw error;
      return undefined;
    });
    if (product && product.quote.availability !== 'out_of_stock') return { quote: { ...product.quote, tier }, mode: 'url' };
    if (reasons.size) throw new UnselectedQuote([...reasons].join(' '));
    throw new Error('La página indicada no proporcionó una oferta disponible que coincida con el artículo y sus medidas.');
  }

  const offline = offlineReason();
  const counts: SearchCounts = { queries: 0, errors: 0, pages: 0, unreadable: 0, reasons, rules, guide };
  const known = [...current, ...(item.lastSearch?.[tier]?.offers ?? [])]
    .filter((q) => q.basis === 'published').map((q) => q.productUrl);
  known.push(...(item.unclassifiedQuotes ?? []).map((quote) => quote.productUrl));
  known.push(...(item.previousProductUrlsByTier?.[tier] ?? []));
  const registered = options.stores ?? [];
  const stores = registered.filter((store) => storeSellsCategory(store.websiteUrl, item.category));
  const products: MatchedProduct[] = [];

  // Re-reading saved product pages costs no web search, so an update only searches when none of them still qualifies.
  if (known.length) {
    report('verifying', 'Revisando los enlaces de producto guardados.');
    products.push(...await verifyCandidates(known, item, counts, tier, options.usdCrcRate));
  }
  const searched = !!options.discover || !products.length;
  if (searched) {
    report(offline ? 'verifying' : 'searching', offline ? 'Comprobando las fuentes directas disponibles.' : 'Buscando fichas de producto en las tiendas.');
    type CatalogLookup = { missing: URL } | { website: URL; fitting: CatalogCandidate[] };
    const lookedUp: (CatalogLookup | undefined)[] = await Promise.all(stores.map(async (store): Promise<CatalogLookup | undefined> => {
      const website = publicUrl(store.websiteUrl);
      if (!website) return;
      let candidates: CatalogCandidate[] | undefined;
      const fits = ({ title, description }: CatalogCandidate) => matchesPurchase(item, title, description, tier);
      try {
        candidates = await findStoreCandidates({ item, tier, website, probeKind: store.probeKind, fits });
        if (candidates) counts.queries++;
      } catch {
        counts.queries++;
        counts.errors++;
      }
      if (!candidates) return { missing: website };
      return { website, fitting: orderForTier(candidates.filter(fits), tier).slice(0, CATALOG_ATTEMPTS_PER_STORE) };
    }));
    const groups = lookedUp.flatMap((result) => result && 'fitting' in result ? [result] : []);
    const queue: { website: URL; candidate: CatalogCandidate }[] = [];
    for (let index = 0; index < CATALOG_ATTEMPTS_PER_STORE; index++) {
      for (const group of groups) {
        const candidate = group.fitting[index];
        if (candidate) queue.push({ website: group.website, candidate });
      }
    }
    // One batch covers up to three candidates, taken round-robin across stores, and stops once three prices fit the tier.
    while (queue.length && products.length < ENOUGH_VERIFIED_OFFERS) {
      const wave = queue.splice(0, ENOUGH_VERIFIED_OFFERS - products.length);
      const offers: ParsedOffer[] = [];
      for (const { candidate, website } of wave) {
        if (candidate.offer) { offers.push(candidate.offer); continue; }
        counts.pages++;
        const pageOffers = await readPageOffers(candidate.productUrl, item, website).catch(() => { counts.unreadable++; return []; });
        const offer = pageOffers.find((entry) => pricedOffer(entry, item, tier, options.usdCrcRate));
        if (offer) offers.push(offer);
      }
      products.push(...await matchOffers(offers, item, tier, reasons, rules, guide, options.usdCrcRate));
    }
    const registeredSites = registered.flatMap((store) => publicUrl(store.websiteUrl) ?? []);
    const searchable = lookedUp.flatMap((result) => result && 'missing' in result ? [result.missing] : [])
      .filter((website) => !coveredByComparator(website, registeredSites));
    // The paid web search runs only when the user asks for it; store catalogs and comparators are read for free.
    const wantsWebSearch = products.length < ENOUGH_VERIFIED_OFFERS && (searchable.length > 0 || !registered.length);
    if (wantsWebSearch && !options.discover && !products.length) {
      reasons.add('Los catálogos de las tiendas no dieron un precio. Usá «Buscar en tiendas» para buscar en la web con IA.');
    }
    if (!offline && options.discover && wantsWebSearch) {
      counts.queries++;
      const links = await findProductPages(item, options.region, searchable, tier, rules, guide.general)
        .catch(() => { counts.errors++; return []; });
      products.push(...await verifyCandidates(links, item, counts, tier, options.usdCrcRate, registered.length ? searchable : undefined,
        ENOUGH_VERIFIED_OFFERS - products.length));
    }
  }
  const savedReviews = new Map([...current, ...(item.lastSearch?.[tier]?.offers ?? [])].flatMap((quote) => quote.review ? [[quote.productUrl, quote.review] as const] : []));
  for (const product of products) {
    const url = new URL(product.quote.productUrl);
    const store = registered.find((entry) => { const website = publicUrl(entry.websiteUrl); return website && matchesStoreWebsite(url, website); });
    if (store) product.quote = { ...product.quote, storeName: storeLabel(store.name, product.seller), storeUrl: publicUrl(store.websiteUrl)!.href };
    product.quote.review ??= savedReviews.get(product.quote.productUrl);
  }
  const eligible = products.filter((p) => productProvenance(p.quote.title, p.quote.brand) !== 'replica');
  const bestFit = Math.max(0, ...eligible.map((product) => product.preferences));
  const finalists = eligible.filter((product) => product.preferences === bestFit);
  // Reviews come from the product pages already read. A separate web search for reviews is not worth its cost.
  const result = await rankReviewedProducts(finalists, () => report('verifying', 'Comparando precio y reseñas del modelo exacto.'), false);
  const alternatives = result.alternatives.map((entry) => ({ ...entry, tier }));
  if (result.recommendation) return { quote: { ...result.recommendation, tier }, alternatives, mode: 'agent' };

  const previous = current.length ? ' Se conservó la cotización anterior.' : ' Pendiente de cotizar.';
  if (alternatives.length) {
    const inStock = alternatives.filter((entry) => entry.availability === 'in_stock');
    const chosen = (inStock.length ? inStock : alternatives)[0]!;
    return { quote: chosen, alternatives: alternatives.filter((entry) => entry !== chosen), mode: 'agent' };
  }
  const summary = ['Sin referencia disponible.', ...[...reasons].slice(0, 3)];
  if (eligible.length !== products.length) summary.push('Se excluyeron las fichas anunciadas como réplicas.');
  if (offline) summary.push(offline);
  if (counts.queries) summary.push('Consultas realizadas: ' + counts.queries + '.');
  if (counts.errors) summary.push('Consultas que fallaron: ' + counts.errors + '.');
  if (counts.pages) {
    summary.push('Se intentó verificar ' + counts.pages + (counts.pages === 1 ? ' enlace directo.' : ' enlaces directos.'));
    if (counts.unreadable) summary.push('Páginas que no se pudieron leer: ' + counts.unreadable + '.');
    if (counts.pages > counts.unreadable) summary.push('Las fichas leídas no confirmaron un precio disponible con las especificaciones solicitadas.');
  } else summary.push('No se obtuvo una ficha de producto con un precio compatible.');
  throw new UnselectedQuote(summary.join(' ') + previous);
}

export function recordSearch(item: CatalogItem, tier: BudgetTier, search: QuoteSearch): CatalogItem {
  return { ...item, lastSearch: { ...item.lastSearch, [tier]: search } };
}

export function attachQuoteToProject(project: FurnishingProject, itemId: string, quote: LineItemQuote, alternatives: LineItemQuote[] = []): FurnishingProject {
  return { ...project, items: project.items.map((item) => item.id === itemId ? replaceTierQuotes(item, quoteTier(quote), [quote, ...alternatives]) : item) };
}

export function replaceTierQuotes(item: CatalogItem, tier: BudgetTier, quotes: LineItemQuote[]): CatalogItem {
  const lastSearch = { ...item.lastSearch };
  delete lastSearch[tier];
  const previousProductUrlsByTier = { ...item.previousProductUrlsByTier };
  if (quotes.length) delete previousProductUrlsByTier[tier];
  else {
    const previous = quotesForTier(item, tier).filter((quote) => quote.basis === 'published').map((quote) => quote.productUrl);
    if (previous.length) previousProductUrlsByTier[tier] = [...new Set(previous)];
  }
  return { ...item, lastSearch, previousProductUrlsByTier, quotes: [...item.quotes.filter((quote) => quoteTier(quote) !== tier), ...quotes] };
}

export async function quoteProjectItems(project: FurnishingProject, onActivity?: (activity: QuoteActivity) => void, stores?: QuoteStore[],
  scope: 'pending' | 'all' = 'pending', tier: BudgetTier = primaryBudgetTier(project), guide = originalGuide, discover = false): Promise<{
  project: FurnishingProject;
  quoted: string[];
  saved: BudgetQuote[];
  failed: (BudgetQuote & { reason: string; search?: QuoteSearch })[];
}> {
  const pending = budgetQuoteJobs(project, scope, tier);
  const jobs = pending.entries();
  const results: (BudgetQuote & ({ quotes: LineItemQuote[] } | { reason: string; search?: QuoteSearch }))[] = [];
  const spend: ModelSpend = { usd: 0, search: 0, verify: 0, cache: 0 };
  const started = Date.now();
  for (const { item, tier } of pending) onActivity?.(quoteActivity(item, 'queued', 'En espera de cotización.', tier));

  async function worker() {
    for (const [index, { item, tier }] of jobs) {
      try {
        const { quote, alternatives = [] } = await quoteWithSpendLog({ itemId: item.id, tier }, () => quoteItemOnDemand(item, { region: project.region, usdCrcRate: project.usdCrcRate, onActivity, stores, tier, guide, discover }), spend);
        results[index] = { itemId: item.id, tier, quotes: [quote, ...alternatives] };
        onActivity?.(quoteActivity(item, 'saving', 'Precio verificado en ' + quote.storeName + '.', tier));
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'No se pudo cotizar el artículo.';
        results[index] = { itemId: item.id, tier, reason, search: error instanceof UnselectedQuote ? error.search : undefined };
        onActivity?.({ ...quoteActivity(item, 'failed', reason, tier), search: error instanceof UnselectedQuote ? error.search : undefined });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(QUOTE_CONCURRENCY, pending.length) }, worker));
  logAiSpend({ kind: 'batch', items: pending.length, ms: Date.now() - started, usd: Math.round(spend.usd * 1e6) / 1e6, search: spend.search, verify: spend.verify, cache: spend.cache });
  const items = new Map(project.items.map((item) => [item.id, item]));
  const saved: BudgetQuote[] = [];
  const failed: (BudgetQuote & { reason: string; search?: QuoteSearch })[] = [];
  for (const result of results) {
    if ('quotes' in result) {
      const { itemId, tier, quotes } = result;
      items.set(itemId, replaceTierQuotes(items.get(itemId)!, tier, quotes));
      saved.push({ itemId, tier });
    }
    else {
      if (result.search) items.set(result.itemId, recordSearch(items.get(result.itemId)!, result.tier, result.search));
      failed.push(result);
    }
  }
  return { project: { ...project, items: [...items.values()] }, quoted: [...new Set(saved.map(({ itemId }) => itemId))], saved, failed };
}
