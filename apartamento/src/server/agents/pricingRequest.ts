import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { z } from 'zod';
import { configuredModels } from './modelRouter.js';

export type ModelSpend = { usd: number; search: number; verify: number; cache: number };
const spendMeter = new AsyncLocalStorage<ModelSpend>();

function blankSpend(): ModelSpend {
  return { usd: 0, search: 0, verify: 0, cache: 0 };
}

/** One JSON line on stdout, beside the server log, so a quote's AI cost can be added up afterwards. */
export function logAiSpend(fields: { kind: 'call' | 'item' | 'batch' } & Record<string, unknown>) {
  console.info(JSON.stringify({ level: 30, time: Date.now(), msg: 'ai-spend', ...fields }));
}

function usd(amount: number) {
  return Math.round(amount * 1e6) / 1e6;
}

/** Adds up the provider-reported cost of every pricing call made while `work` runs. */
export async function measureSpend<T>(work: () => Promise<T>): Promise<{ result: T; spend: ModelSpend }> {
  const spend = blankSpend();
  const result = await spendMeter.run(spend, work);
  return { result, spend };
}

/** Runs one item quote, logs its provider-reported cost, and adds it to `total` when a batch is being counted. */
export async function quoteWithSpendLog<T>(item: { itemId: string; tier: string }, work: () => Promise<T>, total?: ModelSpend): Promise<T> {
  const spend = blankSpend();
  const started = Date.now();
  const finish = (outcome: 'priced' | 'failed', reason?: string) => {
    if (total) { total.usd += spend.usd; total.search += spend.search; total.verify += spend.verify; total.cache += spend.cache; }
    logAiSpend({ kind: 'item', itemId: item.itemId, tier: item.tier, outcome, ms: Date.now() - started, usd: usd(spend.usd), search: spend.search, verify: spend.verify, cache: spend.cache,
      ...(reason ? { reason: reason.slice(0, 400) } : {}) });
  };
  try {
    const result = await spendMeter.run(spend, work);
    finish('priced');
    return result;
  } catch (error) {
    finish('failed', error instanceof Error ? error.message : undefined);
    throw error;
  }
}

function pricingModel(mode: 'search' | 'verify') {
  return (mode === 'verify' ? process.env.OPENROUTER_MODEL_VERIFY : undefined)
    || process.env.OPENROUTER_MODEL_PRICING || configuredModels().primary;
}

export async function pricingRequest(instructions: string, query: unknown, mode: 'search' | 'verify', domains: string[] = []): Promise<string> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(35_000),
    body: JSON.stringify({
      model: pricingModel(mode),
      max_completion_tokens: mode === 'verify' ? 4000 : 1200,
      usage: { include: true },
      ...(mode === 'verify' ? { response_format: { type: 'json_object' }, temperature: 0 } : {
        stop_server_tools_when: [{ type: 'step_count_is', step_count: 2 }],
        tools: [{ type: 'openrouter:web_search', parameters: {
          max_results: domains.length > 1 ? 8 : 4,
          ...(domains.length ? { engine: 'exa', allowed_domains: domains } : {}),
        } }],
      }),
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: JSON.stringify(query) },
      ],
    }),
  });
  const spend = spendMeter.getStore();
  if (spend) spend[mode]++;
  if (!response.ok) {
    logAiSpend({ kind: 'call', mode, model: pricingModel(mode), usd: 0, failed: true, status: response.status });
    throw new Error('Pricing provider returned HTTP ' + response.status);
  }
  const data = await response.json() as { error?: unknown; usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number }; choices?: { message?: { content?: string | null } }[] };
  const cost = typeof data.usage?.cost === 'number' ? data.usage.cost : 0;
  if (spend) spend.usd += cost;
  logAiSpend({
    kind: 'call', mode, model: pricingModel(mode), usd: usd(cost),
    ...(typeof data.usage?.prompt_tokens === 'number' ? { promptTokens: data.usage.prompt_tokens } : {}),
    ...(typeof data.usage?.completion_tokens === 'number' ? { completionTokens: data.usage.completion_tokens } : {}),
  });
  if (data.error || !data.choices?.[0]?.message) throw new Error('Pricing provider returned no search response');
  return data.choices[0].message.content ?? '';
}

const VERIFICATION_CACHE_LIMIT = 10_000;
/** The key covers the model, the instructions and the exact sheet text, so a changed sheet or guide gets a new answer; age alone does not stale it. */
const VERIFICATION_CACHE_TTL_MS = 180 * 24 * 60 * 60 * 1000;
type CacheEntry = { value: Promise<unknown>; resolved?: unknown; expiresAt: number };
const verificationCache = new Map<string, CacheEntry>();
let loadedFrom: string | undefined;
let persistTimer: NodeJS.Timeout | undefined;
let persistWarning = false;

/** Tests keep the cache in memory. A configured file is reloaded, and production uses data/ under the working directory. */
function cacheFile() {
  if (process.env.VERIFICATION_CACHE_FILE) return process.env.VERIFICATION_CACHE_FILE;
  if (process.env.VITEST) return;
  return join(process.cwd(), 'data', 'verification-cache.json');
}

function verificationKey(instructions: string, query: unknown) {
  return createHash('sha256').update(JSON.stringify([pricingModel('verify'), instructions, query])).digest('hex');
}

function ensureLoaded() {
  const file = cacheFile();
  if (!file || loadedFrom === file) return;
  loadedFrom = file;
  try {
    const stored = JSON.parse(readFileSync(file, 'utf8')) as Record<string, { expiresAt?: unknown; value?: unknown }>;
    for (const [key, entry] of Object.entries(stored)) {
      if (verificationCache.size >= VERIFICATION_CACHE_LIMIT) break;
      if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= Date.now() || entry.value === undefined) continue;
      verificationCache.set(key, { value: Promise.resolve(entry.value), resolved: entry.value, expiresAt: entry.expiresAt });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') schedulePersist();
  }
}

function persistCache() {
  const file = cacheFile();
  if (!file) return;
  const stored: Record<string, { expiresAt: number; value: unknown }> = {};
  for (const [key, entry] of verificationCache) {
    if (entry.resolved !== undefined && entry.expiresAt > Date.now()) stored[key] = { expiresAt: entry.expiresAt, value: entry.resolved };
  }
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(stored));
  } catch (error) {
    if (!persistWarning) {
      persistWarning = true;
      console.warn('Verification cache was not saved: ' + (error instanceof Error ? error.message : 'unknown error'));
    }
  }
}

function schedulePersist() {
  if (process.env.VERIFICATION_CACHE_FILE) { persistCache(); return; }
  if (persistTimer) return;
  persistTimer = setTimeout(() => { persistTimer = undefined; persistCache(); }, 1000);
  persistTimer.unref?.();
}

function storeEntry(key: string, entry: CacheEntry) {
  verificationCache.delete(key);
  if (verificationCache.size >= VERIFICATION_CACHE_LIMIT) verificationCache.delete(verificationCache.keys().next().value!);
  verificationCache.set(key, entry);
}

/** Drops the memory cache. A later reload reads the disk copy again. */
export function clearVerificationCache() {
  verificationCache.clear();
  loadedFrom = cacheFile() ?? '';
}

/** Reads the disk cache back into memory. Used after a restart and by tests. */
export function reloadVerificationCache() {
  loadedFrom = undefined;
  ensureLoaded();
}

/** Keeps one already validated answer under the same key a single verification would use. */
export function rememberVerification(instructions: string, query: unknown, value: unknown) {
  ensureLoaded();
  const entry: CacheEntry = { value: Promise.resolve(value), resolved: value, expiresAt: Date.now() + VERIFICATION_CACHE_TTL_MS };
  storeEntry(verificationKey(instructions, query), entry);
  schedulePersist();
}

/** Returns an answer already validated under the key a single verification would use, without calling the model. */
export function cachedVerification<T>(instructions: string, query: unknown, schema: z.ZodType<T>): T | undefined {
  ensureLoaded();
  const cached = verificationCache.get(verificationKey(instructions, query));
  if (!cached || cached.expiresAt <= Date.now() || cached.resolved === undefined) return;
  const parsed = schema.safeParse(cached.resolved);
  if (!parsed.success) return;
  const spend = spendMeter.getStore();
  if (spend) spend.cache++;
  return parsed.data;
}

/**
 * Verification answers are deterministic (temperature 0) for a given model, instructions and input,
 * so the key covers all three. Only answers that pass the schema are kept, so a malformed reply is retried.
 */
export function verifyRequest<T>(instructions: string, query: unknown, schema: z.ZodType<T>): Promise<T> {
  ensureLoaded();
  const key = verificationKey(instructions, query);
  const cached = verificationCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    const spend = spendMeter.getStore();
    if (spend) spend.cache++;
    return cached.value as Promise<T>;
  }
  const value = pricingRequest(instructions, query, 'verify').then((raw) => schema.parse(JSON.parse(raw)));
  const entry: CacheEntry = { value, expiresAt: Date.now() + VERIFICATION_CACHE_TTL_MS };
  storeEntry(key, entry);
  value.then((resolved) => {
    if (verificationCache.get(key)?.value === value) { entry.resolved = resolved; schedulePersist(); }
  }, () => { if (verificationCache.get(key)?.value === value) verificationCache.delete(key); });
  return value;
}
