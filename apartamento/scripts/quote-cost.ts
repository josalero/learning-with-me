/**
 * CLI: measures the OpenRouter cost of quoting catalog items against the registered stores.
 * Quotes each item once, then updates it with the saved result, and prints the provider-reported spend.
 * Usage: npx tsx scripts/quote-cost.ts [itemId ...]   (needs OPENROUTER_API_KEY; spends real credit)
 * Optional: QUOTE_TIER=economy|balanced|premium, USD_CRC_RATE for stores that publish in dollars.
 */
import { buildNatarundiProject } from '../src/domain/natarundi-catalog.js';
import { itemizeCatalogBundles } from '../src/domain/itemize-bundle.js';
import { measureSpend } from '../src/server/agents/pricingRequest.js';
import { HOME_STORES, SEED_STORES } from '../src/server/scrapers/stores-seed.js';
import { quoteItemOnDemand, replaceTierQuotes } from '../src/server/services/quoteOnDemand.js';
import type { BudgetTier, CatalogItem } from '../src/shared/types.js';

const ids = process.argv.slice(2);
const project = itemizeCatalogBundles(buildNatarundiProject('cost', 'cost'));
const items = project.items.filter((item) => (ids.length ? ids : ['i-micro', 'i-cookware-sarten']).includes(item.id));
const stores = [...HOME_STORES, ...SEED_STORES];
const tier = (process.env.QUOTE_TIER ?? 'balanced') as BudgetTier;
const usdCrcRate = Number(process.env.USD_CRC_RATE ?? 505);
let total = 0;

async function run(label: string, item: CatalogItem) {
  const { result, spend } = await measureSpend(() => quoteItemOnDemand(item, { stores, tier, usdCrcRate, discover: label === 'nueva' })
    .catch((error: unknown) => error instanceof Error ? error : new Error(String(error))));
  total += spend.usd;
  const outcome = result instanceof Error ? 'sin precio: ' + result.message.slice(0, 140) : result.quote.storeName + ' ₡' + result.quote.priceCrc;
  console.log(`${item.name} · ${label}: USD ${spend.usd.toFixed(4)} · búsquedas ${spend.search} · verificaciones ${spend.verify} · ${outcome}`);
  return result;
}

for (const item of items) {
  const first = await run('nueva', item);
  const saved = first instanceof Error ? item : replaceTierQuotes(item, tier, [first.quote, ...(first.alternatives ?? [])]);
  await run('actualizar', saved);
}
console.log(`Total USD ${total.toFixed(4)}`);
