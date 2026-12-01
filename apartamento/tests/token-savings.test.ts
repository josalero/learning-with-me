import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { buildNatarundiProject } from '../src/domain/natarundi-catalog.js';
import { fetchJsonLdOffers } from '../src/server/scrapers/fetchPage.js';
import { clearVerificationCache, pricingRequest, verifyRequest } from '../src/server/agents/pricingRequest.js';
import { guideRulesFor } from '../src/server/agents/guideClassification.js';
import { quoteItemOnDemand } from '../src/server/services/quoteOnDemand.js';
import { householdRules, originalGuide, type HouseholdRule } from '../src/shared/householdGuide.js';
import type { CatalogItem, QuoteActivity } from '../src/shared/types.js';

vi.mock('../src/server/scrapers/fetchPage.js', () => ({ fetchJsonLdOffers: vi.fn(), fetchProductReviews: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); clearVerificationCache(); });

type ModelRequest = { model: string; tools?: unknown[]; messages: { content: string }[] };
type ModelQuery = { reglas?: HouseholdRule[]; ficha?: string; sitio?: string };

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

it('stops starting new store searches once three verified prices are available', async () => {
  online();
  const stores = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ name: 'Tienda ' + id, websiteUrl: `https://${id}.example.cr/` }));
  const searched: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    const { request, query } = parse(options);
    if (!request.tools) return reply({ evaluaciones: evaluationsFor(query) });
    searched.push(query.sitio!);
    return reply(new URL('producto', query.sitio).href);
  }));
  vi.mocked(fetchJsonLdOffers).mockImplementation(async (productUrl) => [{ productUrl, title: 'Microondas',
    attributes: [microwaveRule.balanced], priceCrc: 40_000, availability: 'InStock' }]);
  const activity: QuoteActivity[] = [];

  const result = await quoteItemOnDemand(microwave(), { stores, tier: 'balanced', onActivity: (event) => activity.push(event) });

  // Three searches run in parallel, so two more stores start before the first three prices are confirmed.
  expect(searched.sort()).toEqual(['a', 'b', 'c', 'd', 'e'].map((id) => `https://${id}.example.cr/`));
  expect([result.quote, ...result.alternatives!].map(({ storeName }) => storeName).sort())
    .toEqual(['Tienda a', 'Tienda b', 'Tienda c', 'Tienda d', 'Tienda e']);
  expect(activity.map(({ detail }) => detail)).toContain('5 precios verificados · se omitieron 3 tiendas restantes.');
});

it('skips specialist stores that do not sell the item category and searches every store for custom items', async () => {
  online();
  const stores = [
    { name: 'Glassmar', websiteUrl: 'https://glassmarcr.com/' },
    { name: 'Fantini', websiteUrl: 'https://fantini.cr/es-cr' },
    { name: 'Monge', websiteUrl: 'https://www.tiendamonge.com/' },
  ];
  const searched: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    searched.push(parse(options).query.sitio!);
    return reply('');
  }));
  const custom: CatalogItem = { ...microwave(), id: 'custom', category: 'equipamiento' };

  await expect(quoteItemOnDemand(microwave(), { stores })).rejects.toThrow('Consultas realizadas: 1.');
  expect(searched).toEqual(['https://www.tiendamonge.com/']);

  searched.length = 0;
  await expect(quoteItemOnDemand(custom, { stores })).rejects.toThrow('Consultas realizadas: 3.');
  expect(searched.sort()).toEqual(['https://fantini.cr/es-cr', 'https://glassmarcr.com/', 'https://www.tiendamonge.com/']);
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
});

it('returns no rule for a multi-family alias when the guide lacks one of its families', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '1');
  const guide = { ...originalGuide, rules: originalGuide.rules.filter(({ family }) => family !== 'Sillas y bancos') };

  expect(await guideRulesFor({ ...microwave(), id: 'dining', name: 'Mesa comedor + sillas (4–6)' }, guide)).toEqual([]);
});
