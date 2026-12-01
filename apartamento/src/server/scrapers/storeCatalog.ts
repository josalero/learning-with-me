import { load } from 'cheerio';
import { z } from 'zod';
import { normalizeSearch } from '../../shared/search.js';
import type { BudgetTier, CatalogItem } from '../../shared/types.js';
import { fetchProductPage } from './fetchPage.js';
import type { ParsedOffer } from './jsonld-offer.js';

type Platform = 'magento' | 'woocommerce' | 'shopify' | 'sitemap' | 'misterprecios';

// Aliss runs Magento; its GraphQL API is public while its product pages publish no JSON-LD offers.
const MAGENTO_HOSTS = new Set(['aliss.cr']);
/**
 * Stores whose search is closed to bots (robots.txt) or rendered in the browser, but whose sitemap lists every
 * product page by name and whose product pages publish JSON-LD offers. `product` matches product page paths.
 */
export const SITEMAP_STORES: Record<string, { sitemap: string; product: RegExp }> = {
  'tiendamonge.com': { sitemap: 'https://www.tiendamonge.com/media/sitemap_tienda_monge_cr.xml', product: /^\/[a-z0-9-]+-\d{5,}$/ },
  'cemaco.co.cr': { sitemap: 'https://www.cemaco.co.cr/sitemap.xml', product: /^\/products\/\d+\/[a-z0-9-]+$/ },
  'ahorraya.app': { sitemap: 'https://www.ahorraya.app/sitemap.xml', product: /^\/precios\/(?!categoria\/)[a-z0-9-]+\/[a-z0-9-]+$/ },
};
const MISTER_PRECIOS = 'misterprecios.com';
/** Stores whose published prices a registered comparator already reads daily, so they need no web search of their own. */
const COMPARATOR_COVERAGE: Record<string, string[]> = { [MISTER_PRECIOS]: ['cr.siman.com', 'tiendamonge.com', 'cemaco.co.cr'] };
const SITEMAP_TTL_MS = 24 * 60 * 60 * 1000;
const LISTING_TTL_MS = 60 * 60 * 1000;
const SITEMAP_FILES = 12;
const SITEMAP_MATCHES = 20;
const SEARCH_RESULTS = 10;
const STOP_WORDS = ['para', 'con', 'del', 'las', 'los', 'una', 'juego', 'set', 'kit', 'unidad', 'smart'];

/**
 * A product found in a store's own catalog. `offer` is set when the catalog API already publishes the
 * store's price and description; otherwise the product page is read for its published offer.
 */
export type CatalogCandidate = { title: string; description: string; productUrl: string; price?: number; offer?: ParsedOffer };

export function host(url: URL) {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

export function platform(website: URL, probeKind?: string): Platform | undefined {
  if (MAGENTO_HOSTS.has(host(website))) return 'magento';
  if (SITEMAP_STORES[host(website)]) return 'sitemap';
  if (host(website) === MISTER_PRECIOS) return 'misterprecios';
  if (probeKind === 'woocommerce' || probeKind === 'shopify') return probeKind;
}

/** True when a registered comparator already publishes this store's prices. */
export function coveredByComparator(website: URL, registered: URL[]) {
  return registered.some((site) => COMPARATOR_COVERAGE[host(site)]?.includes(host(website)));
}

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

/** Shares one download per key until it expires; a failed download is retried on the next request. */
function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { expires: Date.now() + ttl, value });
  value.catch(() => { if (cache.get(key)?.value === value) cache.delete(key); });
  return value;
}

export function clearStoreCatalogCache() {
  cache.clear();
}

/** Singular and plural forms share a stem, so "sartén" finds "sartenes" and "televisor" finds "televisores". */
function stem(word: string) {
  return word.replace(/(?:es|s)$/, '');
}

export function mentions(words: string[], keyword: string) {
  return words.some((word) => stem(word) === stem(keyword) || (keyword.length > 4 && word.startsWith(keyword)));
}

export function locations(xml: string) {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(([, location]) => location!.replaceAll('&amp;', '&'));
}

async function sitemapProducts(website: URL): Promise<URL[]> {
  const store = SITEMAP_STORES[host(website)]!;
  const { html: root } = await fetchProductPage(store.sitemap, website);
  const files = /<sitemapindex[\s>]/.test(root)
    ? await Promise.all(locations(root).filter((file) => !/image/i.test(file)).slice(0, SITEMAP_FILES)
      .map(async (file) => (await fetchProductPage(file, website)).html))
    : [root];
  const products = new Map<string, URL>();
  for (const location of files.flatMap(locations)) {
    try {
      const url = new URL(location);
      if (host(url) === host(website) && store.product.test(url.pathname)) products.set(url.pathname, url);
    } catch { /* skip malformed sitemap entries */ }
  }
  return [...products.values()];
}

/** Product pages whose name in the address mentions the item's main noun, the most matching words first. */
async function sitemapCandidates(website: URL, keywords: string[]): Promise<CatalogCandidate[]> {
  const products = await cached('sitemap:' + host(website), SITEMAP_TTL_MS, () => sitemapProducts(website));
  return products.flatMap((url) => {
    const words = url.pathname.split('/').at(-1)!.split('-');
    if (!mentions(words, keywords[0]!)) return [];
    return [{ url, words, score: keywords.filter((keyword) => mentions(words, keyword)).length }];
  }).sort((a, b) => b.score - a.score).slice(0, SITEMAP_MATCHES)
    .map(({ url, words }) => ({ title: words.filter((word) => !/^\d{5,}$/.test(word)).join(' '), description: '', productUrl: url.href }));
}

const misterPreciosCategory = /^## (?:[^\n›]+›\s*)?([^\n›(]+?) \(\d+ productos\) — (https:\/\/misterprecios\.com\/c\/[a-z0-9-]+)$/gm;
const misterPreciosListing = /^- \[(.+)\]\((https:\/\/misterprecios\.com\/p\/[a-z0-9-]+)\): desde ₡ ([\d.]+)/gm;

/** MisterPrecios publishes its categories and their most compared products as plain text for assistants to read. */
async function misterPreciosCandidates(website: URL, keywords: string[]): Promise<CatalogCandidate[]> {
  const index = await cached('misterprecios:index', SITEMAP_TTL_MS, async () => (await fetchProductPage(website.origin + '/llms-full.txt', website)).html);
  const categories = [...index.matchAll(misterPreciosCategory)]
    .filter(([line, name]) => line.includes('›') && mentions(normalizeSearch(name!).split(/[^a-z0-9]+/), keywords[0]!))
    .map(([, , url]) => url!).slice(0, 2);
  const listings = await Promise.all(categories.map((url) =>
    cached('misterprecios:' + url, LISTING_TTL_MS, async () => (await fetchProductPage(url + '.md', website)).html)));
  const candidates = new Map<string, CatalogCandidate>();
  for (const [, title, productUrl, price] of listings.flatMap((listing) => [...listing.matchAll(misterPreciosListing)])) {
    candidates.set(productUrl!, { title: title!, description: '', productUrl: productUrl!, price: Number(price!.replaceAll('.', '')) || undefined });
  }
  return [...candidates.values()];
}

/** Search words limited to [a-z0-9 ], so they are safe to place inside a GraphQL string literal. */
export function catalogKeywords(item: CatalogItem) {
  const name = normalizeSearch(item.name).split(' (')[0]!.split(' + ')[0]!;
  if (/^(?:tv|televisor)\b/.test(name)) return ['televisor'];
  return name.split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !STOP_WORDS.includes(word));
}

/** Room names describe where the item goes, not what the store calls it, and make a store search that needs every word miss. */
const ROOM_WORDS = ['cocina', 'sala', 'principal', 'isla', 'habitacion', 'dormitorio', 'terraza', 'bano', 'airbnb'];
/** Names stores use for the same product. Keys and values are normalized single words, safe inside a GraphQL string literal. */
const SYNONYMS: Record<string, string[]> = {
  abanico: ['ventilador'], ventilador: ['abanico'], taburete: ['butaco', 'banco'], butaco: ['taburete'],
  refrigeradora: ['refrigerador', 'nevera'], refrigerador: ['refrigeradora'], televisor: ['pantalla'],
  olla: ['bateria'], utensilio: ['espatula', 'cucharon'], cama: ['colchon'], escritorio: ['repisa'], sofa: ['futon'],
  regadera: ['ducha'], cabezal: ['regadera'], vajilla: ['platos'],
};
const CATALOG_QUERIES = 4;

/** Search variants, broadest last: the full name, the name without room words, each synonym with the other words, then the main noun. */
export function catalogQueries(item: CatalogItem): string[][] {
  const keywords = catalogKeywords(item);
  if (!keywords.length) return [];
  const main = keywords[0]!;
  const product = keywords.filter((word) => !ROOM_WORDS.includes(word));
  const synonyms = SYNONYMS[main] ?? SYNONYMS[main.replace(/s$/, '')] ?? SYNONYMS[main.replace(/es$/, '')] ?? [];
  const variants = [keywords, product, ...synonyms.map((word) => [word, ...product.slice(1)]), [main]];
  const unique = new Map(variants.filter((words) => words.length).map((words) => [words.join(' '), words]));
  return [...unique.values()].slice(0, CATALOG_QUERIES);
}

export function text(html: string | null | undefined) {
  return html ? load(html).text().replace(/\s+/g, ' ').trim() : '';
}

const magentoProducts = z.object({ data: z.object({ products: z.object({ items: z.array(z.object({
  name: z.string(), url_key: z.string().regex(/^[a-z0-9-]+$/i), stock_status: z.string(),
  description: z.object({ html: z.string() }).nullish(), short_description: z.object({ html: z.string() }).nullish(),
  price_range: z.object({ minimum_price: z.object({ final_price: z.object({ value: z.number(), currency: z.string() }) }) }),
})) }) }) });
const MAGENTO_FIELDS = 'items { name url_key stock_status description { html } short_description { html } price_range { minimum_price { final_price { value currency } } } }';

async function magentoOffers(origin: string, selector: string): Promise<ParsedOffer[]> {
  const query = `{ products(${selector}, pageSize: ${SEARCH_RESULTS}) { ${MAGENTO_FIELDS} } }`;
  const { html } = await fetchProductPage(origin + '/graphql?query=' + encodeURIComponent(query), new URL(origin));
  return magentoProducts.parse(JSON.parse(html)).data.products.items.map((product) => {
    const { value, currency } = product.price_range.minimum_price.final_price;
    return {
      title: product.name,
      description: [text(product.short_description?.html), text(product.description?.html)].filter(Boolean).join('\n').slice(0, 4000),
      productUrl: origin + '/' + product.url_key,
      ...(currency === 'CRC' ? { priceCrc: value } : currency === 'USD' ? { priceUsd: value } : {}),
      availability: product.stock_status === 'IN_STOCK' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    };
  });
}

const wooProducts = z.array(z.object({
  name: z.string(), permalink: z.string().url(), is_in_stock: z.boolean(), description: z.string(), short_description: z.string(),
  prices: z.object({ price: z.string(), currency_code: z.string(), currency_minor_unit: z.number(), price_range: z.unknown().nullable() }),
}));

async function wooOffers(website: URL, parameters: URLSearchParams): Promise<ParsedOffer[]> {
  parameters.set('per_page', String(SEARCH_RESULTS));
  const { html } = await fetchProductPage(website.origin + '/wp-json/wc/store/v1/products?' + parameters, website);
  // A price range means variants with different prices; the listed minimum may not be the variant that fits.
  return wooProducts.parse(JSON.parse(html)).filter(({ prices }) => prices.price_range === null).map((product) => {
    const price = Number(product.prices.price) / 10 ** product.prices.currency_minor_unit;
    return {
      title: text(product.name),
      description: [text(product.short_description), text(product.description)].filter(Boolean).join('\n').slice(0, 4000),
      productUrl: product.permalink,
      ...(product.prices.currency_code === 'CRC' ? { priceCrc: price } : product.prices.currency_code === 'USD' ? { priceUsd: price } : {}),
      availability: product.is_in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    };
  });
}

const shopifySuggestions = z.object({ resources: z.object({ results: z.object({ products: z.array(z.object({
  title: z.string(), url: z.string().startsWith('/'), body: z.string().nullish(), price: z.string(), available: z.boolean(),
})) }) }) });

async function shopifyCandidates(website: URL, keywords: string[]): Promise<CatalogCandidate[]> {
  // Shopify serves the store under a locale prefix such as /es-cr; the suggest endpoint lives under the same prefix.
  const base = website.pathname.replace(/\/+$/, '');
  const url = new URL(base + '/search/suggest.json', website.origin);
  url.search = new URLSearchParams({ q: keywords.join(' '), 'resources[type]': 'product', 'resources[limit]': String(SEARCH_RESULTS) }).toString();
  const { html } = await fetchProductPage(url.href, website);
  // The suggested price can exclude tax, so it only orders candidates; the published page provides the quoted price.
  return shopifySuggestions.parse(JSON.parse(html)).resources.results.products.filter(({ available }) => available).map((product) => {
    const productUrl = new URL(product.url, website.origin);
    productUrl.search = '';
    return { title: product.title, description: text(product.body), productUrl: productUrl.href, price: Number(product.price) || undefined };
  });
}

export function catalogCandidate(offer: ParsedOffer): CatalogCandidate {
  return { title: offer.title, description: offer.description ?? '', productUrl: offer.productUrl, price: offer.priceCrc ?? offer.priceUsd, offer };
}

async function platformCandidates(kind: Platform, website: URL, keywords: string[]): Promise<CatalogCandidate[]> {
  if (kind === 'magento') return (await magentoOffers(website.origin, `search: "${keywords.join(' ')}"`)).map(catalogCandidate);
  // WooCommerce matches the whole phrase, so the main noun finds more candidates than the full name.
  if (kind === 'woocommerce') return (await wooOffers(website, new URLSearchParams({ search: keywords[0]!.replace(/s$/, '') }))).map(catalogCandidate);
  if (kind === 'sitemap') return sitemapCandidates(website, keywords);
  if (kind === 'misterprecios') return misterPreciosCandidates(website, keywords);
  return shopifyCandidates(website, keywords);
}

/**
 * Searches the store's own catalog, sitemap, or comparator listing for the item, without a web search.
 * Broader search variants run only while no candidate passes `fits`. Returns undefined when the store has none of them.
 */
export async function searchStoreCatalog(item: CatalogItem, website: URL, probeKind?: string,
  fits: (candidate: CatalogCandidate) => boolean = () => true): Promise<CatalogCandidate[] | undefined> {
  const kind = platform(website, probeKind);
  if (!kind) return;
  const found = new Map<string, CatalogCandidate>();
  for (const keywords of catalogQueries(item)) {
    for (const candidate of await platformCandidates(kind, website, keywords)) found.set(candidate.productUrl, candidate);
    if ([...found.values()].some(fits)) break;
  }
  return [...found.values()];
}

/** Reads one saved product through the store's catalog API. Returns undefined when its product page should be read instead. */
export async function readStoreCatalogProduct(productUrl: URL): Promise<ParsedOffer[] | undefined> {
  if (MAGENTO_HOSTS.has(host(productUrl))) {
    const key = productUrl.pathname.match(/^\/([a-z0-9-]+)\/?$/i)?.[1];
    if (!key) return [];
    return (await magentoOffers(productUrl.origin, `filter: { url_key: { eq: "${key}" } }`)).filter((offer) => offer.productUrl === productUrl.origin + '/' + key);
  }
  if (host(productUrl) === 'nalakalu.com') {
    const slug = productUrl.pathname.match(/^\/producto\/([a-z0-9-]+)\/?$/i)?.[1];
    if (!slug) return [];
    return (await wooOffers(new URL(productUrl.origin), new URLSearchParams({ slug })))
      .filter((offer) => new URL(offer.productUrl).pathname.replace(/\/$/, '') === '/producto/' + slug);
  }
}

/**
 * Orders candidates so the ones most likely to fit the tier are verified first: the cheapest for the basic tier,
 * the most expensive for the high tier, and those nearest the median for the middle tier. Price only orders the
 * candidates; the guide classification decides the tier.
 */
export function orderForTier(candidates: CatalogCandidate[], tier: BudgetTier) {
  const priced = candidates.filter(({ price }) => price !== undefined);
  const unpriced = candidates.filter(({ price }) => price === undefined);
  const ascending = [...priced].sort((a, b) => a.price! - b.price!);
  if (tier === 'economy') return [...ascending, ...unpriced];
  if (tier === 'premium') return [...ascending.reverse(), ...unpriced];
  const median = ascending.length ? ascending[Math.floor(ascending.length / 2)]!.price! : 0;
  return [...ascending.sort((a, b) => Math.abs(a.price! - median) - Math.abs(b.price! - median)), ...unpriced];
}
