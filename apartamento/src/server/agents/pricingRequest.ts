import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { configuredModels } from './modelRouter.js';

function pricingModel(mode: 'search' | 'verify') {
  return (mode === 'verify' ? process.env.OPENROUTER_MODEL_VERIFY : undefined)
    || process.env.OPENROUTER_MODEL_PRICING || configuredModels().primary;
}

export async function pricingRequest(instructions: string, query: unknown, mode: 'search' | 'verify', website?: URL): Promise<string> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(35_000),
    body: JSON.stringify({
      model: pricingModel(mode),
      max_completion_tokens: mode === 'verify' ? 1600 : 1200,
      ...(mode === 'verify' ? { response_format: { type: 'json_object' }, temperature: 0 } : {
        stop_server_tools_when: [{ type: 'step_count_is', step_count: 4 }],
        tools: [{ type: 'openrouter:web_search', parameters: {
          max_results: 4,
          ...(website ? { engine: 'exa', allowed_domains: [website.hostname.replace(/^www\./, '')] } : {}),
        } }],
      }),
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: JSON.stringify(query) },
      ],
    }),
  });
  if (!response.ok) throw new Error('Pricing provider returned HTTP ' + response.status);
  const data = await response.json() as { error?: unknown; choices?: { message?: { content?: string | null } }[] };
  if (data.error || !data.choices?.[0]?.message) throw new Error('Pricing provider returned no search response');
  return data.choices[0].message.content ?? '';
}

const VERIFICATION_CACHE_LIMIT = 2000;
const VERIFICATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const verificationCache = new Map<string, { value: Promise<unknown>; expiresAt: number }>();

export function clearVerificationCache() {
  verificationCache.clear();
}

/**
 * Verification answers are deterministic (temperature 0) for a given model, instructions and input,
 * so the key covers all three. Only answers that pass the schema are kept, so a malformed reply is retried.
 */
export function verifyRequest<T>(instructions: string, query: unknown, schema: z.ZodType<T>): Promise<T> {
  const key = createHash('sha256').update(JSON.stringify([pricingModel('verify'), instructions, query])).digest('hex');
  const cached = verificationCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value as Promise<T>;
  const value = pricingRequest(instructions, query, 'verify').then((raw) => schema.parse(JSON.parse(raw)));
  verificationCache.delete(key);
  if (verificationCache.size >= VERIFICATION_CACHE_LIMIT) verificationCache.delete(verificationCache.keys().next().value!);
  verificationCache.set(key, { value, expiresAt: Date.now() + VERIFICATION_CACHE_TTL_MS });
  value.catch(() => { if (verificationCache.get(key)?.value === value) verificationCache.delete(key); });
  return value;
}
