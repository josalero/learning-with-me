import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { drizzle } from 'drizzle-orm/pglite';
import { expect, it, vi } from 'vitest';
import { seedHouseholdGuide } from '../src/server/db/seedHouseholdGuide.js';
import { getDb } from '../src/server/db/client.js';
import { registerGuideRoutes } from '../src/server/services/householdGuide.js';
import { classificationFrom, classifyOffer, guideRulesFor } from '../src/server/agents/guideClassification.js';
import { clearVerificationCache } from '../src/server/agents/pricingRequest.js';
import { originalGuide } from '../src/shared/householdGuide.js';
import { buildNatarundiProject } from '../src/domain/natarundi-catalog.js';
import { projectFromRow } from '../src/server/services/projects.js';
import * as schema from '../src/server/db/schema.js';

vi.mock('../src/server/db/client.js', () => ({ getDb: vi.fn() }));

it('protects published guide changes, isolates demo edits, and rejects edits based on an old revision', async () => {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  vi.mocked(getDb).mockReturnValue(db as unknown as ReturnType<typeof getDb>);
  const app = Fastify();
  await app.register(cookie);
  registerGuideRoutes(app);
  try {
    await pg.exec(`
      CREATE TABLE workspaces (id uuid PRIMARY KEY);
      CREATE TABLE users (id uuid PRIMARY KEY, email text, workspace_id uuid, is_demo boolean);
      CREATE TABLE sessions (id text PRIMARY KEY, user_id uuid, expires_at timestamptz);
    `);
    await pg.exec(await readFile(new URL('../src/server/db/migrations/0010_household_guide.sql', import.meta.url), 'utf8'));
    const seed = seedHouseholdGuide();
    await pg.query(seed.text, seed.values);
    expect((await pg.query('SELECT COUNT(*)::int AS count FROM household_guide_base_rules')).rows).toEqual([{ count: 92 }]);
    const scope = crypto.randomUUID(), demoScope = crypto.randomUUID();
    for (const ws of [scope, demoScope]) await pg.query('INSERT INTO workspaces VALUES ($1)', [ws]);
    for (const role of ['reader', 'administrator', 'demo']) {
      const id = crypto.randomUUID();
      await pg.query('INSERT INTO users VALUES ($1,$2,$3,$4,$5)', [id, role, role === 'demo' ? demoScope : scope, role === 'demo', role === 'administrator']);
      await pg.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '1 hour')", [role, id]);
    }
    const url = '/api/household-guide';
    const cookies = (role: string) => ({ natarundi_sid: role });
    const [rule] = originalGuide.rules;
    const payload = { revision: 0, create: false, family: rule!.family, fixed: rule!.fixed,
      economy: rule!.economy, balanced: rule!.balanced, premium: 'Criterio revisado de prueba.' };
    expect((await app.inject({ url })).statusCode).toBe(401);
    expect((await app.inject({ url, cookies: cookies('reader') })).json().rules).toHaveLength(91);
    expect((await app.inject({ method: 'PUT', url, cookies: cookies('reader'), payload: { ...payload, isAdmin: true } })).statusCode).toBe(403);
    const saved = await app.inject({ method: 'PUT', url, cookies: cookies('demo'), payload });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().rules[0]).toMatchObject({ revision: 1, premium: payload.premium });
    expect((await app.inject({ method: 'PUT', url, cookies: cookies('demo'), payload })).statusCode).toBe(409);
    expect((await app.inject({ url, cookies: cookies('reader') })).json()).toEqual(originalGuide);
    const general = originalGuide.general;
    const updated = await app.inject({ method: 'PUT', url, cookies: cookies('administrator'),
      payload: { family: general.family, fixed: general.fixed, economy: general.economy, premium: general.premium, revision: 0, create: false, balanced: 'Nueva definición general de prueba.' } });
    expect(updated.json()).toMatchObject({ version: '1.0.r1', general: { balanced: 'Nueva definición general de prueba.' } });
    const added = await app.inject({ method: 'PUT', url, cookies: cookies('demo'), payload: { ...payload, revision: 1, create: true, family: 'Centro de lavado vertical integrado' } });
    const tower = buildNatarundiProject('w', 'p').items.find((item) => item.id === 'i-laundry-tower')!;
    expect(await guideRulesFor(tower, originalGuide)).toEqual([]);
    expect(await guideRulesFor(tower, added.json())).toMatchObject([{ family: 'Centro de lavado vertical integrado', revision: 2 }]);
  } finally { await app.close(); await pg.close(); }
});

it('classifies from seller evidence alone and requires the highest proven grade for every component', async () => {
  vi.stubEnv('AI_OFFLINE_STUB', '0');
  vi.stubEnv('OPENROUTER_API_KEY', 'test');
  const rule = originalGuide.rules[0]!;
  const offer = { title: 'Colchón Queen Premium', productUrl: 'https://tienda.cr/modelo', description: rule.premium, priceCrc: 12345 };
  let proof = rule.premium, conflict = '';
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    const input = JSON.parse(body.messages[1].content);
    expect(Object.keys(input).sort()).toEqual(['definiciones', 'ficha', 'reglas']);
    const evaluaciones = [{ familia: rule.family, premium: [proof], balanced: [], economy: [], pendiente: '', contradiccion: conflict }];
    return Response.json({ choices: [{ message: { content: JSON.stringify({ evaluaciones }) } }] });
  });
  try {
    const run = (tier: 'balanced' | 'premium') => { clearVerificationCache(); return classifyOffer(offer, [rule], tier, originalGuide); };
    expect(await run('premium')).toMatchObject({ classification: { version: '1.0', tier: 'premium', findings: [{ evidence: [rule.premium] }] } });
    expect(await run('balanced')).toMatchObject({ reason: expect.stringContaining('acredita gama alta') });
    proof = 'Atributo inventado';
    expect(await run('premium')).toMatchObject({ reason: expect.stringContaining('Sin clasificar') });
    conflict = 'Dos especificaciones incompatibles para este modelo.';
    expect(await run('premium')).toMatchObject({ reason: expect.stringContaining('En revisión') });
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
});

it('prices the piece named on a combo sheet and does not require the missing piece', () => {
  const mattress = originalGuide.rules.find((rule) => rule.family === 'Colchón')!;
  const base = originalGuide.rules.find((rule) => rule.family === 'Base de cama')!;
  const evidence = `Colchón queen. ${mattress.economy}`;
  const row = (rule: typeof mattress, proof: string[]) => ({
    familia: rule.family, premium: [], balanced: [], economy: proof, pendiente: '', contradiccion: '',
  });
  expect(classificationFrom([row(mattress, [mattress.economy]), row(base, [])], evidence, [mattress, base], 'premium', originalGuide)).toMatchObject({
    classification: { findings: [{ family: 'Colchón', rule: mattress.economy }] },
  });
});

it('accepts a lower proven grade on a stricter budget and still rejects a higher grade', () => {
  const rule = originalGuide.rules[0]!;
  const row = (level: 'economy' | 'premium', proof: string) => [{
    familia: rule.family, premium: level === 'premium' ? [proof] : [], balanced: [], economy: level === 'economy' ? [proof] : [], pendiente: '', contradiccion: '',
  }];
  expect(classificationFrom(row('economy', rule.economy), rule.economy, [rule], 'premium', originalGuide)).toMatchObject({
    classification: { tier: 'economy', findings: [{ rule: rule.economy, pending: expect.stringContaining('gama baja') }] },
  });
  expect(classificationFrom(row('premium', rule.premium), rule.premium, [rule], 'balanced', originalGuide)).toMatchObject({
    reason: expect.stringContaining('acredita gama alta'),
  });
});

it('keeps historical prices outside active budgets until checked with the applicable rule', () => {
  const project = buildNatarundiProject('w','p');
  const rule = originalGuide.rules[0]!;
  const old = { id: 'history', tier: 'balanced' } as const;
  const classified = { id: 'recent', tier: 'balanced', classification: { version: '1.0', generalRevision: 0, tier: 'balanced',
    findings: [{ family: rule.family, rule: rule.balanced, revision: 0 }] } };
  const row = { payload: { ...project, items: [{ ...project.items[0], quotes: [old, classified] }] } } as typeof schema.projects.$inferSelect;
  expect(projectFromRow(row).items[0]).toMatchObject({ quotes: [classified], unclassifiedQuotes: [old] });
  const guide = { ...originalGuide, rules: [{ ...rule, revision: 1 }] };
  expect(projectFromRow(row, guide).items[0]).toMatchObject({ quotes: [], unclassifiedQuotes: [old, classified] });
  const fallback = { id: 'fallback', tier: 'premium', classification: { version: '1.0', generalRevision: 0, tier: 'economy',
    findings: [{ family: rule.family, rule: rule.economy, revision: 0 }] } };
  const kept = { payload: { ...project, items: [{ ...project.items[0], quotes: [fallback] }] } } as typeof schema.projects.$inferSelect;
  expect(projectFromRow(kept).items[0]?.quotes).toEqual([fallback]);
  const overstated = { ...fallback, id: 'overstated', tier: 'economy', classification: { ...fallback.classification, tier: 'premium',
    findings: [{ family: rule.family, rule: rule.premium, revision: 0 }] } };
  const dropped = { payload: { ...project, items: [{ ...project.items[0], quotes: [overstated] }] } } as typeof schema.projects.$inferSelect;
  expect(projectFromRow(dropped).items[0]).toMatchObject({ quotes: [], unclassifiedQuotes: [overstated] });
});
