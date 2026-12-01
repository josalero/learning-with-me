import { afterEach, expect, it, vi } from 'vitest';
import { buildNatarundiProject } from '../src/domain/natarundi-catalog.js';
import { fetchJsonLdOffers, fetchProductPage } from '../src/server/scrapers/fetchPage.js';
import { clearVerificationCache } from '../src/server/agents/pricingRequest.js';
import { parseJsonLdOffers } from '../src/server/scrapers/jsonld-offer.js';
import { clearStoreCatalogCache, orderForTier, readStoreCatalogProduct, searchStoreCatalog, type CatalogCandidate } from '../src/server/scrapers/storeCatalog.js';
import { quoteItemOnDemand } from '../src/server/services/quoteOnDemand.js';
import { householdRules, type HouseholdRule } from '../src/shared/householdGuide.js';

vi.mock('../src/server/scrapers/fetchPage.js', () => ({ fetchJsonLdOffers: vi.fn(), fetchProductReviews: vi.fn(), fetchProductPage: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); clearVerificationCache(); clearStoreCatalogCache(); });

const microwave = () => buildNatarundiProject('w', 'p').items.find(({ id }) => id === 'i-micro')!;
const microwaveRule = householdRules.find((rule) => rule.family === 'Microondas')!;
const page = (body: unknown) => ({ url: 'https://store.example', html: JSON.stringify(body) });

it('finds Shopify candidates under the store locale and quotes the price published on the product page', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '0');
  vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
  const searches: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    const request = JSON.parse(String(options.body));
    const query = JSON.parse(request.messages[1].content) as { reglas: HouseholdRule[]; ficha: string };
    if (request.tools) searches.push(request.tools);
    const evaluaciones = query.reglas.map((rule) => ({ familia: rule.family, pendiente: '', contradiccion: '', economy: [], premium: [],
      balanced: query.ficha.includes(rule.balanced) ? [rule.balanced] : [] }));
    return Response.json({ choices: [{ message: { content: JSON.stringify({ evaluaciones }) } }] });
  }));
  vi.mocked(fetchProductPage).mockResolvedValue(page({ resources: { results: { products: [
    { title: 'Soporte de pared para microondas', url: '/es-cr/products/soporte?_pos=1', body: '', price: '9000.00', available: true },
    { title: 'Horno microondas 20 litros Oster', url: '/es-cr/products/microondas-20?_pos=2&_psq=microondas', body: 'Panel digital', price: '44203.54', available: true },
    { title: 'Horno microondas 30 litros Oster', url: '/es-cr/products/microondas-30?_pos=3', body: '', price: '61902.65', available: false },
  ] } } }));
  vi.mocked(fetchJsonLdOffers).mockImplementation(async (productUrl) => [{ productUrl, title: 'Horno microondas 20 litros Oster',
    attributes: [microwaveRule.balanced], priceCrc: 49_950, availability: 'https://schema.org/InStock' }]);
  const stores = [{ name: 'EPA', websiteUrl: 'https://cr.epaenlinea.com/es-cr', probeKind: 'shopify' }];

  const result = await quoteItemOnDemand(microwave(), { stores, tier: 'balanced' });

  const suggest = new URL(vi.mocked(fetchProductPage).mock.calls[0]![0]);
  expect(suggest.origin + suggest.pathname).toBe('https://cr.epaenlinea.com/es-cr/search/suggest.json');
  expect(suggest.searchParams.get('q')).toBe('microondas');
  expect(vi.mocked(fetchJsonLdOffers).mock.calls.map(([url]) => url)).toEqual(['https://cr.epaenlinea.com/es-cr/products/microondas-20']);
  expect(result.quote).toMatchObject({ storeName: 'EPA', productUrl: 'https://cr.epaenlinea.com/es-cr/products/microondas-20', priceCrc: 49_950 });
  expect(searches).toEqual([]);
});

it('reads WooCommerce prices from minor units and drops products whose variants have different prices', async () => {
  vi.mocked(fetchProductPage).mockResolvedValue(page([
    { name: 'Mesa de Comedor Roble &amp; Pino', permalink: 'https://nalakalu.com/producto/mesa-roble/', is_in_stock: true,
      description: '<p>Para seis personas.</p>', short_description: '',
      prices: { price: '52129', currency_code: 'USD', currency_minor_unit: 2, price_range: null } },
    { name: 'Mesa Lateral', permalink: 'https://nalakalu.com/producto/mesa-lateral/', is_in_stock: true, description: '', short_description: '',
      prices: { price: '10000', currency_code: 'USD', currency_minor_unit: 2, price_range: { min_amount: '10000', max_amount: '20000' } } },
  ]));
  const item = { ...microwave(), name: 'Mesa comedor + sillas (4–6)' };

  const candidates = await searchStoreCatalog(item, new URL('https://nalakalu.com/'), 'woocommerce');

  expect(new URL(vi.mocked(fetchProductPage).mock.calls[0]![0]).searchParams.get('search')).toBe('mesa');
  expect(candidates).toEqual([{ title: 'Mesa de Comedor Roble & Pino', description: 'Para seis personas.', productUrl: 'https://nalakalu.com/producto/mesa-roble/',
    price: 521.29, offer: { title: 'Mesa de Comedor Roble & Pino', description: 'Para seis personas.', productUrl: 'https://nalakalu.com/producto/mesa-roble/',
      priceUsd: 521.29, availability: 'https://schema.org/InStock' } }]);
});

it('returns no catalog for stores without a readable platform so they fall back to the web search', async () => {
  expect(await searchStoreCatalog(microwave(), new URL('https://cr.siman.com/'), 'json_ld')).toBeUndefined();
  expect(fetchProductPage).not.toHaveBeenCalled();
});

it('finds Monge products by the names in its sitemap, skips image sitemaps, and downloads the sitemap once per day', async () => {
  const xml = (tag: string, locations: string[]) => ({ url: 'https://www.tiendamonge.com', html: `<${tag}>${locations.map((loc) => `<loc>${loc}</loc>`).join('')}</${tag}>` });
  vi.mocked(fetchProductPage).mockImplementation(async (url) => {
    if (url.endsWith('sitemap_tienda_monge_cr.xml')) return xml('sitemapindex', ['https://www.tiendamonge.com/media/urls.xml', 'https://www.tiendamonge.com/media/images.xml']);
    if (url.endsWith('urls.xml')) return xml('urlset', [
      'https://www.tiendamonge.com/productos/hogar',
      'https://www.tiendamonge.com/horno-de-microondas-frigidaire-0-7cp-fmdo20s3gspg-152927',
      'https://www.tiendamonge.com/refrigeradora-lg-11-pies-148001',
      'https://www.tiendamonge.com/horno-microondas-con-extractor-lg-30-litros-150001',
      'https://otra.example/horno-de-microondas-oster-151111',
    ]);
    throw new Error('unexpected ' + url);
  });
  const item = { ...microwave(), name: 'Microondas extractor' };
  const website = new URL('https://www.tiendamonge.com/');

  const first = await searchStoreCatalog(item, website, 'json_ld');
  const second = await searchStoreCatalog(item, website, 'json_ld');

  expect(first).toEqual([
    { title: 'horno microondas con extractor lg 30 litros', description: '', productUrl: 'https://www.tiendamonge.com/horno-microondas-con-extractor-lg-30-litros-150001' },
    { title: 'horno de microondas frigidaire 0 7cp fmdo20s3gspg', description: '', productUrl: 'https://www.tiendamonge.com/horno-de-microondas-frigidaire-0-7cp-fmdo20s3gspg-152927' },
  ]);
  expect(second).toEqual(first);
  expect(vi.mocked(fetchProductPage).mock.calls.map(([url]) => url)).toEqual([
    'https://www.tiendamonge.com/media/sitemap_tienda_monge_cr.xml', 'https://www.tiendamonge.com/media/urls.xml']);
});

it('reads the comparator price of every store, cheapest in stock first, and keeps the comparator page as the link', () => {
  const pageUrl = 'https://www.ahorraya.app/precios/lg/microondas-ms0936gis';
  const html = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'LG Microondas 0.9 pies', offers: {
    '@type': 'AggregateOffer', lowPrice: 55_000, highPrice: 71_900, offers: [
      { '@type': 'Offer', price: 71_900, priceCurrency: 'CRC', availability: 'https://schema.org/InStock', seller: { name: 'Vicortech' }, url: 'https://api.ahorraya.app/ir/b' },
      { '@type': 'Offer', price: 55_000, priceCurrency: 'CRC', availability: 'https://schema.org/OutOfStock', seller: { name: 'Gollo' }, url: 'https://api.ahorraya.app/ir/c' },
      { '@type': 'Offer', price: 61_900, priceCurrency: 'CRC', availability: 'https://schema.org/InStock', seller: { name: 'Ekono' }, url: 'https://api.ahorraya.app/ir/a' },
      { '@type': 'Offer', price: 50_000, priceCurrency: 'CRC', availability: 'https://schema.org/InStock', url: 'https://api.ahorraya.app/ir/d' },
    ] } })}</script>`;

  const offers = parseJsonLdOffers(html, pageUrl);

  expect(offers.map(({ seller, priceCrc, productUrl }) => [seller, priceCrc, productUrl])).toEqual([
    ['Ekono', 61_900, pageUrl], ['Vicortech', 71_900, pageUrl], ['Gollo', 55_000, pageUrl]]);
  expect(parseJsonLdOffers(html, 'https://tienda.example/microondas')).toEqual([]);
});

it('quotes a MisterPrecios listing under the selling store and does not web-search the stores it already covers', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '0');
  vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
  const searches: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    const request = JSON.parse(String(options.body));
    if (request.tools) {
      searches.push(request.tools);
      return Response.json({ choices: [{ message: { content: '' } }] });
    }
    const query = JSON.parse(request.messages[1].content) as { reglas: HouseholdRule[]; ficha: string };
    const evaluaciones = query.reglas.map((rule) => ({ familia: rule.family, pendiente: '', contradiccion: '', balanced: [], premium: [],
      economy: query.ficha.includes(rule.economy) ? [rule.economy] : [] }));
    return Response.json({ choices: [{ message: { content: JSON.stringify({ evaluaciones }) } }] });
  }));
  vi.mocked(fetchProductPage).mockImplementation(async (url) => {
    if (url === 'https://misterprecios.com/llms-full.txt') return { url, html: [
      '## Electrodomésticos (3401 productos) — https://misterprecios.com/c/electrodomesticos',
      '## Electrodomésticos › Microondas (345 productos) — https://misterprecios.com/c/microondas',
      '## Línea blanca › Refrigeradoras (686 productos) — https://misterprecios.com/c/refrigeradoras',
    ].join('\n') };
    if (url === 'https://misterprecios.com/c/microondas.md') return { url, html: [
      '- [Microondas Whirlpool 20 L Negro WM1807B](https://misterprecios.com/p/microondas-whirlpool-wm1807b): desde ₡ 39.900 en Siman (10 tiendas)',
      '- [Plato giratorio para horno](https://misterprecios.com/p/plato-giratorio): desde ₡ 4.500 en Gollo (2 tiendas)',
    ].join('\n') };
    throw new Error('unexpected ' + url);
  });
  vi.mocked(fetchJsonLdOffers).mockImplementation(async (productUrl) => [{ productUrl, title: 'Microondas Whirlpool 20 L Negro WM1807B',
    attributes: [microwaveRule.economy], priceCrc: 39_900, seller: 'Siman', availability: 'https://schema.org/InStock' }]);
  const stores = [{ name: 'MisterPrecios', websiteUrl: 'https://misterprecios.com/', probeKind: 'json_ld' },
    { name: 'Siman Costa Rica', websiteUrl: 'https://cr.siman.com/', probeKind: 'json_ld' },
    { name: 'Cemaco Costa Rica', websiteUrl: 'https://www.cemaco.co.cr/', probeKind: 'json_ld' }];

  const result = await quoteItemOnDemand(microwave(), { stores, tier: 'economy' });

  expect(vi.mocked(fetchJsonLdOffers).mock.calls.map(([url]) => url)).toEqual(['https://misterprecios.com/p/microondas-whirlpool-wm1807b']);
  expect(result.quote).toMatchObject({ storeName: 'Siman vía MisterPrecios', storeUrl: 'https://misterprecios.com/',
    productUrl: 'https://misterprecios.com/p/microondas-whirlpool-wm1807b', priceCrc: 39_900 });
  expect(searches).toEqual([]);
});

it('re-reads a saved Aliss product by its URL key and ignores catalog entries for other products', async () => {
  vi.mocked(fetchProductPage).mockResolvedValue(page({ data: { products: { items: [
    { name: 'Sartén 28cm', url_key: 'sarten-28cm', stock_status: 'IN_STOCK', description: { html: 'Antiadherente' }, short_description: null,
      price_range: { minimum_price: { final_price: { value: 15_990, currency: 'CRC' } } } },
    { name: 'Otra sartén', url_key: 'otra', stock_status: 'IN_STOCK', description: null, short_description: null,
      price_range: { minimum_price: { final_price: { value: 9_990, currency: 'CRC' } } } },
  ] } } }));

  const offers = await readStoreCatalogProduct(new URL('https://aliss.cr/sarten-28cm'));

  expect(decodeURIComponent(vi.mocked(fetchProductPage).mock.calls[0]![0])).toContain('filter: { url_key: { eq: "sarten-28cm" } }');
  expect(offers).toEqual([{ title: 'Sartén 28cm', description: 'Antiadherente', productUrl: 'https://aliss.cr/sarten-28cm', priceCrc: 15_990,
    availability: 'https://schema.org/InStock' }]);
});

it('orders candidates by price toward the requested tier and leaves unpriced ones last', () => {
  const candidate = (price?: number): CatalogCandidate => ({ title: String(price), description: '', productUrl: 'https://s.example/' + price, price });
  const candidates = [candidate(30), candidate(), candidate(10), candidate(50), candidate(20), candidate(40)];
  const prices = (tier: 'economy' | 'balanced' | 'premium') => orderForTier(candidates, tier).map(({ price }) => price);

  expect(prices('economy')).toEqual([10, 20, 30, 40, 50, undefined]);
  expect(prices('premium')).toEqual([50, 40, 30, 20, 10, undefined]);
  expect(prices('balanced')).toEqual([30, 20, 40, 10, 50, undefined]);
});
