import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { buildNatarundiProject } from '../src/domain/natarundi-catalog.js';
import { fetchJsonLdOffers, fetchProductPage } from '../src/server/scrapers/fetchPage.js';
import { clearVerificationCache, measureSpend, pricingRequest, quoteWithSpendLog, reloadVerificationCache, verifyRequest } from '../src/server/agents/pricingRequest.js';
import { guideRulesFor } from '../src/server/agents/guideClassification.js';
import { quoteItemOnDemand } from '../src/server/services/quoteOnDemand.js';
import { householdRules, originalGuide, type HouseholdRule } from '../src/shared/householdGuide.js';
import type { CatalogItem, LineItemQuote } from '../src/shared/types.js';

vi.mock('../src/server/scrapers/fetchPage.js', () => ({ fetchJsonLdOffers: vi.fn(), fetchProductReviews: vi.fn(), fetchProductPage: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); clearVerificationCache(); });

type ModelRequest = { model: string; tools?: { parameters: { allowed_domains?: string[] } }[]; messages: { content: string }[] };
type ModelQuery = { reglas?: HouseholdRule[]; ficha?: string; sitios?: string[]; fichas?: { indice: number; ficha: string }[] };

function reply(content: unknown) {
  return Response.json({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] });
}

function parse(options: RequestInit): { request: ModelRequest; query: ModelQuery } {
  const request = JSON.parse(String(options.body)) as ModelRequest;
  return { request, query: JSON.parse(request.messages[1]!.content) };
}

function evaluationsFor(query: ModelQuery) {
  return (query.reglas ?? []).map((rule) => ({
    familia: rule.family, pendiente: '', contradiccion: '',
    ...Object.fromEntries((['economy', 'balanced', 'premium'] as const).map((tier) =>
      [tier, query.ficha?.includes(rule[tier]) ? [rule[tier]] : []])),
  }));
}

function online() {
  vi.stubEnv('AI_OFFLINE_STUB', '0');
  vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
}

const microwaveRule = householdRules.find((rule) => rule.family === 'Microondas')!;
const microwave = () => buildNatarundiProject('w', 'p').items.find(({ id }) => id === 'i-micro')!;

it('logs the provider cost of a model call and the item total without the prompt', async () => {
  online();
  const lines: string[] = [];
  const spy = vi.spyOn(console, 'info').mockImplementation((line?: unknown) => { if (typeof line === 'string') lines.push(line); });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    usage: { cost: 0.00123456, prompt_tokens: 800, completion_tokens: 40 },
    choices: [{ message: { content: '{}' } }],
  })));
  const entries = () => lines.map((line) => JSON.parse(line) as { msg?: string; kind?: string });

  try {
    await pricingRequest('instrucciones secretas', { articulo: 'Microondas' }, 'verify');
    await expect(quoteWithSpendLog({ itemId: 'i-micro', tier: 'balanced' }, async () => {
      await pricingRequest('instrucciones secretas', { articulo: 'Microondas' }, 'verify');
      throw new Error('sin precio');
    })).rejects.toThrow('sin precio');
  } finally { spy.mockRestore(); }

  const call = entries().find((entry) => entry.kind === 'call');
  expect(call).toMatchObject({ msg: 'ai-spend', kind: 'call', mode: 'verify', usd: 0.001235, promptTokens: 800, completionTokens: 40 });
  expect(JSON.stringify(call)).not.toContain('Microondas');
  expect(entries().filter((entry) => entry.kind === 'item')).toEqual([
    expect.objectContaining({ msg: 'ai-spend', itemId: 'i-micro', tier: 'balanced', outcome: 'failed', verify: 1, usd: 0.001235 }),
  ]);
});

it('reuses a verified answer for identical input and asks again when the input changes', async () => {
  online();
  const model = vi.fn(async () => reply({ familias: ['Microondas'] }));
  vi.stubGlobal('fetch', model);
  const schema = z.object({ familias: z.array(z.string()) });

  const first = await verifyRequest('instrucciones', { articulo: 'Microondas' }, schema);
  const repeated = await verifyRequest('instrucciones', { articulo: 'Microondas' }, schema);
  await verifyRequest('instrucciones', { articulo: 'Horno' }, schema);

  expect(first).toEqual({ familias: ['Microondas'] });
  expect(repeated).toEqual({ familias: ['Microondas'] });
  expect(model).toHaveBeenCalledTimes(2);
});

it('does not keep a malformed answer, so the next identical request asks the model again', async () => {
  online();
  const model = vi.fn()
    .mockResolvedValueOnce(reply('sin json'))
    .mockResolvedValueOnce(reply({ familias: ['Vajilla'] }));
  vi.stubGlobal('fetch', model);
  const schema = z.object({ familias: z.array(z.string()) });

  await expect(verifyRequest('instrucciones', { articulo: 'Vajilla' }, schema)).rejects.toThrow(SyntaxError);
  expect(await verifyRequest('instrucciones', { articulo: 'Vajilla' }, schema)).toEqual({ familias: ['Vajilla'] });
  expect(model).toHaveBeenCalledTimes(2);
});

it('sends verification to the dedicated model and keeps web search on the routed model', async () => {
  online();
  vi.stubEnv('OPENROUTER_MODEL_VERIFY', 'verify/cheap-model');
  vi.stubEnv('OPENROUTER_MODEL_BALANCED', 'search/main-model');
  const models: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    models.push(parse(options).request.model);
    return reply('{}');
  }));

  await pricingRequest('buscar', {}, 'search');
  await pricingRequest('verificar', {}, 'verify');

  expect(models).toEqual(['search/main-model', 'verify/cheap-model']);
});

it('checks requirements and the guide tier of a personalized item in a single model call', async () => {
  online();
  const item = { ...microwave(), color: 'Negro' };
  const productUrl = 'https://tienda.example.cr/microondas-negro';
  vi.mocked(fetchJsonLdOffers).mockResolvedValue([{ productUrl, title: 'Microondas', priceCrc: 30_000,
    attributes: ['color: negro', microwaveRule.balanced], availability: 'InStock' }]);
  const queries: ModelQuery[] = [];
  const model = vi.fn(async (_url: string, options: RequestInit) => {
    const { query } = parse(options);
    queries.push(query);
    return reply({ requisitosSinConfirmar: [], evidenciaRequisitos: ['Microondas'], evidenciaPreferencias: [],
      evidenciaColor: 'color: negro', evaluaciones: evaluationsFor(query) });
  });
  vi.stubGlobal('fetch', model);

  const result = await quoteItemOnDemand(item, { productUrl, tier: 'balanced' });

  expect(model).toHaveBeenCalledOnce();
  expect(queries[0]).toMatchObject({ color: 'Negro', reglas: [{ family: 'Microondas' }] });
  expect(result.quote).toMatchObject({ productUrl, priceCrc: 30_000, classification: {
    tier: 'balanced', findings: [{ family: 'Microondas', evidence: [microwaveRule.balanced] }],
  } });
});

function magentoPage(products: { name: string; key: string; price: number; description?: string; stock?: string }[]) {
  return { url: 'https://aliss.cr/graphql', html: JSON.stringify({ data: { products: { items: products.map((product) => ({
    name: product.name, url_key: product.key, stock_status: product.stock ?? 'IN_STOCK',
    description: { html: `<p>${product.description ?? ''}</p>` }, short_description: null,
    price_range: { minimum_price: { final_price: { value: product.price, currency: 'CRC' } } },
  })) } } }) };
}

/** Routes model requests: web searches are recorded and answered with `links`, verifications answer from the guide rules. */
function verificationReply(query: ModelQuery) {
  const sheets = query.fichas?.map((sheet) => ({ indice: sheet.indice, evaluaciones: evaluationsFor({ ...query, ficha: sheet.ficha }) }));
  return reply(sheets ? { fichas: sheets } : { evaluaciones: evaluationsFor(query) });
}

function modelStub(links: string[] = []) {
  const searches: string[][] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    const { request, query } = parse(options);
    if (!request.tools) return verificationReply(query);
    searches.push(request.tools[0]!.parameters.allowed_domains ?? []);
    return reply(links.join('\n'));
  }));
  return searches;
}

it('skips the web search when the store catalogs already give three verified prices', async () => {
  online();
  const searches = modelStub();
  vi.mocked(fetchProductPage).mockResolvedValue(magentoPage([
    { name: 'Esterilizador de microondas para biberones', key: 'esterilizador-1', price: 9_000, description: microwaveRule.balanced },
    ...[1, 2, 3].map((n) => ({ name: `Microondas ${20 + n} L`, key: `microondas-${n}`, price: 40_000 + n, description: microwaveRule.balanced })),
  ]));
  const stores = [{ name: 'Aliss', websiteUrl: 'https://aliss.cr/' }, { name: 'Tienda X', websiteUrl: 'https://x.example.cr/' }];

  const result = await quoteItemOnDemand(microwave(), { stores, tier: 'balanced' });

  expect(searches).toEqual([]);
  expect(decodeURIComponent(vi.mocked(fetchProductPage).mock.calls[0]![0])).toContain('products(search: "microondas"');
  expect([result.quote, ...result.alternatives!].map(({ storeName, productUrl, priceCrc }) => ({ storeName, productUrl, priceCrc }))).toEqual([
    { storeName: 'Aliss', productUrl: 'https://aliss.cr/microondas-1', priceCrc: 40_001 },
    { storeName: 'Aliss', productUrl: 'https://aliss.cr/microondas-2', priceCrc: 40_002 },
    { storeName: 'Aliss', productUrl: 'https://aliss.cr/microondas-3', priceCrc: 40_003 },
  ]);
});

it('covers stores without a readable catalog, and catalogs that fail, with a single web search', async () => {
  online();
  const searches = modelStub();
  vi.mocked(fetchProductPage).mockRejectedValue(new Error('HTTP 403'));
  const stores = [{ name: 'Aliss', websiteUrl: 'https://aliss.cr/' }, { name: 'Tienda X', websiteUrl: 'https://www.x.example.cr/' }];

  await expect(quoteItemOnDemand(microwave(), { stores, tier: 'balanced', discover: true })).rejects.toThrow('Consultas realizadas: 2. Consultas que fallaron: 1.');
  expect(searches).toEqual([['aliss.cr', 'x.example.cr']]);
});

it('uses the paid web search only when the user asks for a store search', async () => {
  online();
  const searches = modelStub();
  const stores = [{ name: 'Tienda general', websiteUrl: 'https://tienda.example.cr/' }];

  await expect(quoteItemOnDemand(microwave(), { stores, tier: 'balanced' })).rejects.toThrow('Usá «Buscar en tiendas» para buscar en la web con IA.');
  expect(searches).toEqual([]);
  await expect(quoteItemOnDemand(microwave(), { stores, tier: 'balanced', discover: true })).rejects.toThrow('Consultas realizadas: 1.');
  expect(searches).toEqual([['tienda.example.cr']]);
});

it('leaves specialist stores that do not sell the item category out of the search and keeps every store for custom items', async () => {
  online();
  const searches = modelStub();
  const stores = [
    { name: 'Glassmar', websiteUrl: 'https://glassmarcr.com/' },
    { name: 'Fantini', websiteUrl: 'https://fantini.cr/es-cr' },
    { name: 'Tienda general', websiteUrl: 'https://tienda.example.cr/' },
  ];
  const custom: CatalogItem = { ...microwave(), id: 'custom', category: 'equipamiento' };

  await expect(quoteItemOnDemand(microwave(), { stores, discover: true })).rejects.toThrow('Consultas realizadas: 1.');
  await expect(quoteItemOnDemand(custom, { stores, discover: true })).rejects.toThrow('Consultas realizadas: 1.');

  expect(searches).toEqual([['tienda.example.cr'], ['glassmarcr.com', 'fantini.cr', 'tienda.example.cr']]);
});

it('updates a saved product link without a web search, keeps its saved reviews, and searches only when asked', async () => {
  online();
  modelStub(['https://tienda.example.cr/microondas-nuevo']);
  const saved = 'https://tienda.example.cr/microondas';
  const review = { rating: 4.6, count: 40, sourceUrl: 'https://reviews.example.cr/microondas' };
  const quote: LineItemQuote = { id: 'saved', storeName: 'Tienda', storeUrl: 'https://tienda.example.cr/', productUrl: saved, title: 'Microondas',
    priceCrc: 45_000, source: 'store_direct', basis: 'published', availability: 'in_stock', capturedAt: '2026-11-30T12:00:00Z', review, tier: 'balanced' };
  const item = { ...microwave(), quotes: [quote] };
  const stores = [{ name: 'Tienda', websiteUrl: 'https://tienda.example.cr/' }];
  vi.mocked(fetchJsonLdOffers).mockImplementation(async (productUrl) => [{ productUrl, title: 'Microondas',
    attributes: [microwaveRule.balanced], priceCrc: productUrl === saved ? 43_000 : 39_000, availability: 'InStock' }]);

  const update = await measureSpend(() => quoteItemOnDemand(item, { stores, tier: 'balanced' }));
  const discovery = await measureSpend(() => quoteItemOnDemand(item, { stores, tier: 'balanced', discover: true }));

  expect(update.spend).toMatchObject({ search: 0, verify: 0 });
  expect(update.result.quote).toMatchObject({ productUrl: saved, priceCrc: 43_000, review });
  expect(discovery.spend).toMatchObject({ search: 1 });
  expect([discovery.result.quote, ...discovery.result.alternatives!].map(({ productUrl }) => productUrl).sort())
    .toEqual([saved, 'https://tienda.example.cr/microondas-nuevo']);
});

it('keeps the review published on the product page and does not search the web for more reviews', async () => {
  online();
  const stores = [{ name: 'Tienda', websiteUrl: 'https://tienda.example.cr/' }];
  const review = { rating: 4.7, count: 12, sourceUrl: 'https://tienda.example.cr/mw1111' };
  vi.mocked(fetchJsonLdOffers).mockImplementation(async (productUrl) => [{ productUrl, title: 'Microondas', modelIds: [productUrl.slice(-6).toUpperCase()],
    attributes: [microwaveRule.balanced], priceCrc: 40_000, availability: 'InStock', review: productUrl.endsWith('1111') ? review : undefined }]);

  modelStub(['https://tienda.example.cr/mw1111']);
  const single = await measureSpend(() => quoteItemOnDemand(microwave(), { stores, tier: 'balanced', discover: true }));
  modelStub(['https://tienda.example.cr/mw1111', 'https://tienda.example.cr/mw2222']);
  const pair = await measureSpend(() => quoteItemOnDemand(microwave(), { stores, tier: 'balanced', discover: true }));

  expect(single.spend.search).toBe(1);
  expect(single.result.quote.review).toEqual(review);
  expect(pair.spend.search).toBe(1);
});

it('classifies the first three candidates from several stores in one call and does not read the rest', async () => {
  online();
  modelStub();
  const blenderRule = householdRules.find((rule) => rule.family === 'Licuadora')!;
  const blender: CatalogItem = { ...microwave(), id: 'blender', name: 'Licuadora', category: 'electrodomesticos' };
  vi.mocked(fetchProductPage).mockImplementation(async (url) => {
    if (url.includes('aliss.cr')) return magentoPage([1, 2, 3, 4].map((n) => ({ name: `Licuadora ${n} velocidades`, key: `licuadora-${n}`, price: 40_000 + n, description: blenderRule.balanced })));
    return { url, html: JSON.stringify({ resources: { results: { products: [1, 2, 3].map((n) => (
      { title: `Licuadora ${n}`, url: `/es-cr/products/epa-${n}`, body: blenderRule.balanced, price: String(60_000 + n), available: true })) } } }) };
  });
  vi.mocked(fetchJsonLdOffers).mockImplementation(async (productUrl) => [{ productUrl, title: 'Licuadora 1.5 litros',
    attributes: [blenderRule.balanced], priceCrc: 70_000, availability: 'InStock' }]);
  const stores = [
    { name: 'Aliss', websiteUrl: 'https://aliss.cr/' },
    { name: 'EPA', websiteUrl: 'https://cr.epaenlinea.com/es-cr', probeKind: 'shopify' },
  ];

  const result = await quoteItemOnDemand(blender, { stores, tier: 'balanced' });

  expect(vi.mocked(fetchJsonLdOffers).mock.calls.map(([url]) => url)).toEqual(['https://cr.epaenlinea.com/es-cr/products/epa-2']);
  expect([result.quote, ...result.alternatives!]).toHaveLength(3);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('reloads a verified answer from disk after the memory cache is cleared', async () => {
  online();
  const directory = mkdtempSync(join(tmpdir(), 'verify-cache-'));
  vi.stubEnv('VERIFICATION_CACHE_FILE', join(directory, 'cache.json'));
  const model = vi.fn(async () => reply({ familias: ['Microondas'] }));
  vi.stubGlobal('fetch', model);
  const schema = z.object({ familias: z.array(z.string()) });

  try {
    expect(await verifyRequest('instrucciones', { articulo: 'Microondas' }, schema)).toEqual({ familias: ['Microondas'] });
    clearVerificationCache();
    reloadVerificationCache();
    expect(await verifyRequest('instrucciones', { articulo: 'Microondas' }, schema)).toEqual({ familias: ['Microondas'] });
    expect(model).toHaveBeenCalledOnce();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

it('identifies the guide family of itemized and catalog names without asking the model', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '1');
  const families = async (name: string) => (await guideRulesFor({ ...microwave(), id: 'alias', name })).map(({ family }) => family);

  expect(await families('Juego de ollas con tapa')).toEqual(['Batería de ollas de acero']);
  expect(await families('Juego de utensilios de cocina')).toEqual(['Espátulas y cucharones']);
  expect(await families('Juego de vajilla')).toEqual(['Vajilla']);
  expect(await families('Juego de cubiertos')).toEqual(['Cubiertos']);
  expect(await families('Taburetes isla (×3)')).toEqual(['Sillas y bancos']);
  expect(await families('Abanico techo cocina')).toEqual(['Ventilador']);
  expect(await families('Mesa comedor + sillas (4–6)')).toEqual(['Mesa de comedor', 'Sillas y bancos']);
  expect(await families('Sofá cama o sofá + futón')).toEqual(['Sofá cama']);
  expect(await families('TV smart 43–50"')).toEqual(['Televisor']);
  expect(await families('Televisor para dormitorio')).toEqual(['Televisor']);
  expect(await families('Juego de toallas')).toEqual(['Toalla de baño y de mano']);
});

it('returns no rule for a multi-family alias when the guide lacks one of its families', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '1');
  const guide = { ...originalGuide, rules: originalGuide.rules.filter(({ family }) => family !== 'Sillas y bancos') };

  expect(await guideRulesFor({ ...microwave(), id: 'dining', name: 'Mesa comedor + sillas (4–6)' }, guide)).toEqual([]);
});
