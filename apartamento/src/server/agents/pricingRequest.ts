import { configuredModels } from './modelRouter.js';

export async function pricingRequest(instructions: string, query: unknown, mode: 'search' | 'verify', website?: URL): Promise<string> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(35_000),
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL_PRICING || configuredModels().primary,
      max_completion_tokens: 1200,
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
