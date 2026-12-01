import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { normalizeSearch } from '../../shared/search.js';
import { fetchProductPage } from './fetchPage.js';
import { robotsAllows, robotsFor, type RobotsPolicy } from './robots.js';
import { host, locations, mentions, platform, SITEMAP_STORES, text, type CatalogCandidate } from './storeCatalog.js';

/**
 * A daily copy of each store's public product listing (title, link and listed price), read from its Shopify catalog
 * or its sitemaps. Quoting searches it without a request to the store; the price is always re-read from the product page.
 */
type IndexedStore = { refreshedAt: string; products: CatalogCandidate[] };

const INDEX_TTL_MS = 24 * 60 * 60 * 1000;
const PRODUCTS_PER_STORE = 5000;
const SHOPIFY_PAGES = 20;
const SITEMAP_FILES = 12;
/** A store asking for a longer pause between requests is only indexed by the nightly job, never while a user waits. */
const ON_DEMAND_MAX_DELAY_MS = 2000;
const SEARCH_MATCHES = 20;
/** Generic product page paths: /products/x, /producto/x, /p/x, or a slug ending in a product number or .html. */
const PRODUCT_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:products?|producto|productos|p|item|articulo)\/[^/]+\/?$|^\/[a-z0-9-]+-\d{4,}(?:\.html)?\/?$|^\/[a-z0-9-]+\.html$/i;
const NOT_PRODUCT = /\/(?:blog|blogs|pages|collections|categoria|categorias|category|categories|tag|marcas?|brands?|account|cart|checkout)\b/i;

const stores = new Map<string, IndexedStore>();
const crawling = new Map<string, Promise<IndexedStore | undefined>>();
let loadedFrom: string | undefined;

function indexFile() {
  if (process.env.PRODUCT_INDEX_FILE) return process.env.PRODUCT_INDEX_FILE;
  if (process.env.VITEST) return;
  return join(process.cwd(), 'data', 'product-index.json');
}

const storedIndex = z.record(z.string(), z.object({ refreshedAt: z.string(), products: z.array(z.object({
  title: z.string(), description: z.string(), productUrl: z.string().url(), price: z.number().optional(),
})).max(PRODUCTS_PER_STORE) }));

function ensureLoaded() {
  const file = indexFile();
  if (!file || loadedFrom === file) return;
  loadedFrom = file;
  try {
    for (const [key, value] of Object.entries(storedIndex.parse(JSON.parse(readFileSync(file, 'utf8'))))) stores.set(key, value);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Product index was not loaded: ' + (error instanceof Error ? error.message : 'unknown error'));
  }
}

function persist() {
  const file = indexFile();
  if (!file) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + '.tmp', JSON.stringify(Object.fromEntries(stores)));
    renameSync(file + '.tmp', file);
  } catch (error) {
    console.warn('Product index was not saved: ' + (error instanceof Error ? error.message : 'unknown error'));
  }
}

export function clearProductIndex() {
  stores.clear();
  crawling.clear();
  loadedFrom = indexFile() ?? '';
}

/** Waits the pause the store asks for between requests, and refuses paths its robots.txt closes. */
function politeReader(website: URL, robots: RobotsPolicy) {
  let first = true;
  return async (url: string) => {
    const address = new URL(url);
    if (!robotsAllows(robots, address)) throw new Error('Closed by robots.txt: ' + address.pathname);
    if (!first && robots.crawlDelayMs) await sleep(robots.crawlDelayMs + 1000);
    first = false;
    return (await fetchProductPage(address.href, website)).html;
  };
}

const shopifyProducts = z.object({ products: z.array(z.object({
  title: z.string(), handle: z.string().regex(/^[a-z0-9-]+$/i), body_html: z.string().nullish(),
  variants: z.array(z.object({ price: z.string().nullish(), available: z.boolean().optional() })).default([]),
})) });

async function shopifyListing(website: URL, read: (url: string) => Promise<string>) {
  const base = website.origin + website.pathname.replace(/\/+$/, '');
  const products: CatalogCandidate[] = [];
  for (let page = 1; page <= SHOPIFY_PAGES && products.length < PRODUCTS_PER_STORE; page++) {
    const { products: batch } = shopifyProducts.parse(JSON.parse(await read(`${base}/products.json?limit=250&page=${page}`)));
    if (!batch.length) break;
    for (const product of batch) {
      if (product.variants.length && product.variants.every(({ available }) => available === false)) continue;
      const price = Number(product.variants[0]?.price);
      products.push({ title: product.title, description: text(product.body_html).slice(0, 300), productUrl: `${base}/products/${product.handle}`,
        ...(Number.isFinite(price) && price > 0 ? { price } : {}) });
    }
  }
  return products;
}

function slugTitle(url: URL) {
  const slug = decodeURIComponent(url.pathname.replace(/\/+$/, '').split('/').at(-1) ?? '').replace(/\.html$/, '');
  return slug.split('-').filter((word) => word && !/^\d{4,}$/.test(word)).join(' ');
}

async function sitemapListing(website: URL, robots: RobotsPolicy, read: (url: string) => Promise<string>) {
  const known = SITEMAP_STORES[host(website)];
  const roots = known ? [known.sitemap] : robots.sitemaps.length ? robots.sitemaps.slice(0, 3) : [website.origin + '/sitemap.xml'];
  const isProduct = (url: URL) => known ? known.product.test(url.pathname) : PRODUCT_PATH.test(url.pathname) && !NOT_PRODUCT.test(url.pathname);
  const files: string[] = [];
  for (const root of roots) {
    const xml = await read(root);
    if (!/<sitemapindex[\s>]/.test(xml)) { files.push(xml); continue; }
    // Product sitemaps first: stores often list pages, blogs and images in sibling files.
    const children = locations(xml).filter((file) => !/image|blog|page|categor|collection/i.test(file))
      .sort((a, b) => Number(/product/i.test(b)) - Number(/product/i.test(a)));
    for (const child of children.slice(0, SITEMAP_FILES - files.length)) files.push(await read(child));
    if (files.length >= SITEMAP_FILES) break;
  }
  const products = new Map<string, CatalogCandidate>();
  for (const location of files.flatMap(locations)) {
    try {
      const url = new URL(location);
      if (host(url) !== host(website) || !isProduct(url) || !robotsAllows(robots, url)) continue;
      const title = slugTitle(url);
      if (title) products.set(url.pathname, { title, description: '', productUrl: url.href });
    } catch { /* skip malformed sitemap entries */ }
    if (products.size >= PRODUCTS_PER_STORE) break;
  }
  return [...products.values()];
}

/** Reads one store's public listing. Shopify stores use their catalog API; every other store uses its sitemaps. */
async function crawlStore(website: URL, probeKind: string | undefined, maxDelayMs: number): Promise<IndexedStore | undefined> {
  const kind = platform(website, probeKind);
  // Their live search APIs already return prices and descriptions, so a copy would add requests without adding products.
  if (kind === 'magento' || kind === 'woocommerce' || kind === 'misterprecios') return;
  const robots = await robotsFor(website);
  if (robots.crawlDelayMs > maxDelayMs) return;
  const read = politeReader(website, robots);
  const products = kind === 'shopify' ? await shopifyListing(website, read) : await sitemapListing(website, robots, read);
  return { refreshedAt: new Date().toISOString(), products };
}

function fresh(entry: IndexedStore | undefined, now = Date.now()) {
  return !!entry && now - Date.parse(entry.refreshedAt) < INDEX_TTL_MS;
}

/** Indexes one store, sharing a crawl already running for it. Failures leave the previous copy in place. */
function indexStore(website: URL, probeKind: string | undefined, maxDelayMs: number) {
  const key = host(website);
  const running = crawling.get(key);
  if (running) return running;
  const started = Date.now();
  const crawl = crawlStore(website, probeKind, maxDelayMs).then((entry) => {
    if (entry) {
      stores.set(key, entry);
      persist();
      console.info(JSON.stringify({ msg: 'product-index', store: key, products: entry.products.length, ms: Date.now() - started }));
    }
    return entry ?? stores.get(key);
  }, (error: unknown) => {
    console.warn(JSON.stringify({ msg: 'product-index', store: key, failed: error instanceof Error ? error.message.slice(0, 200) : 'unknown error' }));
    return stores.get(key);
  }).finally(() => crawling.delete(key));
  crawling.set(key, crawl);
  return crawl;
}

/** Re-indexes every store whose copy is older than a day, one store at a time. */
export async function refreshProductIndex(storeList: { websiteUrl: string; probeKind?: string | null }[]) {
  ensureLoaded();
  const seen = new Set<string>();
  for (const store of storeList) {
    let website: URL;
    try { website = new URL(store.websiteUrl); } catch { continue; }
    if (seen.has(host(website))) continue;
    seen.add(host(website));
    if (!fresh(stores.get(host(website)))) await indexStore(website, store.probeKind ?? undefined, Number.POSITIVE_INFINITY);
  }
}

function search(entry: IndexedStore, queries: string[][]) {
  const scored = new Map<string, { candidate: CatalogCandidate; score: number }>();
  queries.forEach((keywords, rank) => {
    for (const candidate of entry.products) {
      const words = normalizeSearch(candidate.title).split(/[^a-z0-9]+/);
      if (!keywords.every((keyword) => mentions(words, keyword))) continue;
      const score = (queries.length - rank) * 10 + keywords.length;
      if ((scored.get(candidate.productUrl)?.score ?? -1) < score) scored.set(candidate.productUrl, { candidate, score });
    }
  });
  return [...scored.values()].sort((a, b) => b.score - a.score).slice(0, SEARCH_MATCHES).map(({ candidate }) => candidate);
}

/**
 * Searches the store's indexed listing with the item's search variants. A store without its own reader that was never
 * indexed is indexed now, when its robots.txt asks for no long pause. Undefined means the store has no usable listing.
 */
export async function searchProductIndex(website: URL, probeKind: string | undefined, queries: string[][]): Promise<CatalogCandidate[] | undefined> {
  ensureLoaded();
  const known = stores.get(host(website));
  const entry = known ?? (platform(website, probeKind) ? undefined : await indexStore(website, probeKind, ON_DEMAND_MAX_DELAY_MS));
  if (!entry?.products.length) return;
  return search(entry, queries);
}
