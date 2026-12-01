import { afterEach, expect, it, vi } from 'vitest';
import { buildNatarundiProject } from '../src/domain/natarundi-catalog.js';
import { fetchProductPage } from '../src/server/scrapers/fetchPage.js';
import { signalEvaluations } from '../src/server/agents/tierSignals.js';
import { classificationFrom } from '../src/server/agents/guideClassification.js';
import { assessOffers } from '../src/server/agents/pricingAgent.js';
import { clearVerificationCache, rememberVerification } from '../src/server/agents/pricingRequest.js';
import { catalogQueries, clearStoreCatalogCache, searchStoreCatalog } from '../src/server/scrapers/storeCatalog.js';
import { classificationInstructions, guideRulesFor, offerEvidence } from '../src/server/agents/guideClassification.js';
import { householdRules, originalGuide } from '../src/shared/householdGuide.js';
import type { CatalogItem } from '../src/shared/types.js';
import { fetchJsonLdOffers } from '../src/server/scrapers/fetchPage.js';
import { clearRobotsCache, parseRobots, robotsAllows } from '../src/server/scrapers/robots.js';
import { clearProductIndex, refreshProductIndex, searchProductIndex } from '../src/server/scrapers/productIndex.js';
import { findStoreCandidates, type ProductSource } from '../src/server/services/productSources.js';
import { quoteItemOnDemand } from '../src/server/services/quoteOnDemand.js';

vi.mock('../src/server/scrapers/fetchPage.js', () => ({ fetchJsonLdOffers: vi.fn(), fetchProductReviews: vi.fn(), fetchProductPage: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks();
  clearVerificationCache(); clearStoreCatalogCache(); clearProductIndex(); clearRobotsCache();
});

/** Serves fixed bodies by URL and records every request; any other URL fails like a missing page. */
function storePages(pages: Record<string, string>) {
  const requested: string[] = [];
  vi.mocked(fetchProductPage).mockImplementation(async (url) => {
    requested.push(url);
    if (url in pages) return { url, html: pages[url]! };
    throw new Error('HTTP 404');
  });
  return requested;
}

const urlset = (paths: string[]) => `<urlset>${paths.map((path) => `<loc>https://tienda.example.cr${path}</loc>`).join('')}</urlset>`;

const catalogItem = (id: string) => buildNatarundiProject('w', 'p').items.find((item) => item.id === id)!;
const rule = (family: string) => householdRules.find((entry) => entry.family === family)!;

it('drops room words and tries store synonyms after the full item name', () => {
  expect(catalogQueries(catalogItem('i-fan-kitchen'))).toEqual([['abanico', 'techo', 'cocina'], ['abanico', 'techo'], ['ventilador', 'techo'], ['abanico']]);
  expect(catalogQueries(catalogItem('i-master-bed'))).toEqual([['cama', 'queen'], ['colchon', 'queen'], ['cama']]);
  expect(catalogQueries({ ...catalogItem('i-micro'), name: 'Microondas' })).toEqual([['microondas']]);
});

it('keeps searching the store catalog with broader variants until a product fits the item, and stops there', async () => {
  const asked: string[] = [];
  vi.mocked(fetchProductPage).mockImplementation(async (url) => {
    const query = new URL(url).searchParams.get('q')!;
    asked.push(query);
    const products = query === 'ventilador techo'
      ? [{ title: 'Ventilador de techo 52 pulgadas', url: '/products/ventilador-52', body: 'Ventilador de techo con luz', price: '45000', available: true }]
      : [];
    return { url, html: JSON.stringify({ resources: { results: { products } } }) };
  });
  const fits = ({ title }: { title: string }) => /ventilador/i.test(title);

  const candidates = await searchStoreCatalog(catalogItem('i-fan-kitchen'), new URL('https://tienda.example.cr/'), 'shopify', fits);

  expect(asked).toEqual(['abanico techo cocina', 'abanico techo', 'ventilador techo']);
  expect(candidates?.map(({ productUrl }) => productUrl)).toEqual(['https://tienda.example.cr/products/ventilador-52']);
});

it('proves the guide level from literal markers in the sheet, and leaves families without markers to the model', () => {
  const sheets = rule('Juego de sábanas');
  const premium = 'Juego de sábanas queen\nPercal 300 hilos, 100% algodón de fibra larga.';
  const evaluations = signalEvaluations([sheets], premium)!;

  expect(evaluations).toEqual([expect.objectContaining({ familia: 'Juego de sábanas', premium: ['Percal 300 hilos, 100% algodón de fibra larga.'], balanced: [], economy: [] })]);
  expect(classificationFrom(evaluations, premium, [sheets], 'premium', originalGuide)).toMatchObject({ classification: { tier: 'premium' } });
  expect(classificationFrom(evaluations, premium, [sheets], 'economy', originalGuide)).toEqual({ reason: expect.stringContaining('acredita gama alta') });
  expect(signalEvaluations([sheets], 'Juego de sábanas queen color gris')).toBeUndefined();
  expect(signalEvaluations([rule('Licuadora')], 'Licuadora de 10 velocidades')).toBeUndefined();
});

it('identifies the family by the head word of the item name and asks the model only when the name is ambiguous', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '0');
  vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
  const model = vi.fn(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ familias: ['Sartén antiadherente'] }) } }] }));
  vi.stubGlobal('fetch', model);
  const named = (name: string): CatalogItem => ({ ...catalogItem('i-micro'), id: 'custom', name });

  expect((await guideRulesFor(named('Escritorio plegable'))).map(({ family }) => family)).toEqual(['Escritorio']);
  expect((await guideRulesFor(named('Juego de vasos'))).map(({ family }) => family)).toEqual(['Vasos y jarras']);
  expect(model).not.toHaveBeenCalled();
  expect((await guideRulesFor(named('Sartén 28 cm'))).map(({ family }) => family)).toEqual(['Sartén antiadherente']);
  expect(model).toHaveBeenCalledOnce();
});

it('does not count a negated feature as evidence', () => {
  const dishes = rule('Vajilla');
  expect(signalEvaluations([dishes], 'Vajilla de porcelana 16 piezas.\nNo apta para lavavajillas ni microondas.')).toEqual([
    expect.objectContaining({ economy: ['Vajilla de porcelana 16 piezas.'], balanced: [] })]);
});

it('classifies offers from markers or a cached answer without calling the model', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '0');
  vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
  const model = vi.fn();
  vi.stubGlobal('fetch', model);
  const item: CatalogItem = { ...catalogItem('i-micro'), name: 'Licuadora' };
  const blender = rule('Licuadora');
  const marked = { title: 'Microondas 20 L', description: 'Descongelación por peso y 10 niveles de potencia.', productUrl: 'https://t.example.cr/a', priceCrc: 50_000 };
  const known = { title: 'Licuadora 1.5 L', description: blender.balanced, productUrl: 'https://t.example.cr/b', priceCrc: 30_000 };
  rememberVerification(classificationInstructions, { definiciones: originalGuide.general, reglas: [blender], ficha: offerEvidence(known) },
    { evaluaciones: [{ familia: 'Licuadora', economy: [], balanced: [blender.balanced], premium: [], pendiente: '', contradiccion: '' }] });

  const [microwave] = await assessOffers(catalogItem('i-micro'), 'balanced', [marked], [rule('Microondas')], originalGuide);
  const [cached] = await assessOffers(item, 'balanced', [known], [blender], originalGuide);

  expect(microwave).toMatchObject({ classification: { tier: 'balanced', findings: [{ evidence: ['Descongelación por peso y 10 niveles de potencia.'] }] } });
  expect(cached).toMatchObject({ classification: { tier: 'balanced' } });
  expect(model).not.toHaveBeenCalled();
});

it('reads the robots.txt group for every bot: the longest rule wins, Allow wins a tie, and sitemaps and the crawl delay are kept', () => {
  const policy = parseRobots([
    'User-agent: Googlebot', 'Disallow: /',
    'User-agent: *', 'Disallow: /search', 'Disallow: /*?sort=', 'Allow: /search/help$', 'Crawl-delay: 5',
    'Sitemap: https://tienda.example.cr/sitemap_products.xml',
  ].join('\n'));
  const allows = (path: string) => robotsAllows(policy, new URL('https://tienda.example.cr' + path));

  expect([allows('/products/a'), allows('/search?q=a'), allows('/search/help'), allows('/c/sala?sort=price')]).toEqual([true, false, true, false]);
  expect(policy).toMatchObject({ crawlDelayMs: 5000, sitemaps: ['https://tienda.example.cr/sitemap_products.xml'] });
});

it('indexes a store without a catalog reader from the sitemap its robots.txt declares, keeping only open product pages', async () => {
  const requested = storePages({
    'https://tienda.example.cr/robots.txt': 'User-agent: *\nDisallow: /productos/oculto-\nSitemap: https://tienda.example.cr/sitemap-index.xml',
    'https://tienda.example.cr/sitemap-index.xml': '<sitemapindex><loc>https://tienda.example.cr/blog.xml</loc><loc>https://tienda.example.cr/products-1.xml</loc></sitemapindex>',
    'https://tienda.example.cr/products-1.xml': urlset(['/productos/ventilador-de-techo-52-blanco-12345', '/productos/oculto-ventilador-techo-99999',
      '/categoria/ventiladores', '/productos/licuadora-oster-54321']),
  });
  const website = new URL('https://tienda.example.cr/');

  const first = await searchProductIndex(website, 'json_ld', catalogQueries(catalogItem('i-fan-kitchen')));
  const second = await searchProductIndex(website, 'json_ld', [['licuadora']]);

  expect(first).toEqual([{ title: 'ventilador de techo 52 blanco', description: '', productUrl: 'https://tienda.example.cr/productos/ventilador-de-techo-52-blanco-12345' }]);
  expect(second?.map(({ title }) => title)).toEqual(['licuadora oster']);
  expect(requested).toEqual(['https://tienda.example.cr/robots.txt', 'https://tienda.example.cr/sitemap-index.xml', 'https://tienda.example.cr/products-1.xml']);
});

it('leaves a store that asks for a long pause between requests to the nightly job', async () => {
  const requested = storePages({ 'https://tienda.example.cr/robots.txt': 'User-agent: *\nCrawl-delay: 90' });

  expect(await searchProductIndex(new URL('https://tienda.example.cr/'), 'json_ld', [['ventilador']])).toBeUndefined();
  expect(requested).toEqual(['https://tienda.example.cr/robots.txt']);
});

it('copies a Shopify catalog page by page, skips sold-out products, and refreshes a store only once a day', async () => {
  const product = (handle: string, price: string, available = true) => ({ title: handle.replaceAll('-', ' '), handle, body_html: '<p>Con luz</p>', variants: [{ price, available }] });
  const requested = storePages({
    'https://shop.example.cr/robots.txt': 'User-agent: *\nDisallow: /cart',
    'https://shop.example.cr/es-cr/products.json?limit=250&page=1': JSON.stringify({ products: [product('ventilador-techo-52', '45000.00'), product('ventilador-agotado', '1', false)] }),
    'https://shop.example.cr/es-cr/products.json?limit=250&page=2': JSON.stringify({ products: [] }),
  });
  const stores = [{ websiteUrl: 'https://shop.example.cr/es-cr', probeKind: 'shopify' }];

  await refreshProductIndex(stores);
  await refreshProductIndex(stores);

  expect(await searchProductIndex(new URL('https://shop.example.cr/es-cr'), 'shopify', [['ventilador']])).toEqual([
    { title: 'ventilador techo 52', description: 'Con luz', productUrl: 'https://shop.example.cr/es-cr/products/ventilador-techo-52', price: 45_000 }]);
  expect(requested.filter((url) => url.includes('products.json'))).toHaveLength(2);
});

it('moves to the next product source when one fails or finds nothing that fits, and reports no reader when none answers', async () => {
  const fits = ({ title }: { title: string }) => title.includes('ventilador');
  const failing: ProductSource = { name: 'failing', find: async () => { throw new Error('HTTP 500'); } };
  const empty: ProductSource = { name: 'empty', find: async () => [{ title: 'lampara', description: '', productUrl: 'https://t.example.cr/lampara' }] };
  const fitting: ProductSource = { name: 'fitting', find: async () => [{ title: 'ventilador', description: '', productUrl: 'https://t.example.cr/ventilador' }] };
  const never: ProductSource = { name: 'never', find: vi.fn() };
  const unreadable: ProductSource = { name: 'unreadable', find: async () => undefined };
  const query = { item: catalogItem('i-fan-kitchen'), tier: 'balanced' as const, website: new URL('https://t.example.cr/'), fits };

  const found = await findStoreCandidates(query, [failing, empty, fitting, never]);

  expect(found?.map(({ title }) => title)).toEqual(['lampara', 'ventilador']);
  expect(never.find).not.toHaveBeenCalled();
  expect(await findStoreCandidates(query, [unreadable])).toBeUndefined();
  await expect(findStoreCandidates(query, [unreadable, failing])).rejects.toThrow('HTTP 500');
});

it('quotes an item from a store without a catalog reader using its sitemap and the guide markers, without any model call', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '0');
  vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
  const model = vi.fn();
  vi.stubGlobal('fetch', model);
  storePages({
    'https://tienda.example.cr/robots.txt': 'User-agent: *\nAllow: /',
    'https://tienda.example.cr/sitemap.xml': urlset(['/productos/horno-microondas-20-litros-12345']),
  });
  vi.mocked(fetchJsonLdOffers).mockImplementation(async (productUrl) => [{ productUrl, title: 'Horno microondas 20 litros',
    description: 'Descongelación por peso y 10 niveles de potencia.', priceCrc: 52_000, availability: 'https://schema.org/InStock' }]);

  const result = await quoteItemOnDemand(catalogItem('i-micro'), { stores: [{ name: 'Tienda', websiteUrl: 'https://tienda.example.cr/' }], tier: 'balanced' });

  expect(result.quote).toMatchObject({ storeName: 'Tienda', productUrl: 'https://tienda.example.cr/productos/horno-microondas-20-litros-12345',
    priceCrc: 52_000, classification: { tier: 'balanced' } });
  expect(model).not.toHaveBeenCalled();
});
