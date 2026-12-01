import type { FastifyBaseLogger } from 'fastify';
import { getDb } from '../db/client.js';
import { regionalStores } from '../db/schema.js';
import { refreshProductIndex } from '../scrapers/productIndex.js';
import { HOME_STORES, SEED_STORES } from '../scrapers/stores-seed.js';

const REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 60 * 1000;

/** Store listings are public catalog data shared by every workspace, so one copy per store covers all of them. */
async function storesToIndex() {
  const registered = process.env.DATABASE_URL
    ? await getDb().selectDistinct({ websiteUrl: regionalStores.websiteUrl, probeKind: regionalStores.probeKind }).from(regionalStores)
    : [];
  return [...HOME_STORES, ...SEED_STORES, ...registered];
}

/**
 * Refreshes the product index a minute after startup and then once a day. Only stores whose copy is older than a day are
 * read, one at a time, so a restart does not crawl again. A run that is still going skips the next tick.
 */
export function scheduleProductIndexRefresh(log: FastifyBaseLogger) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try { await refreshProductIndex(await storesToIndex()); }
    catch (error) { log.warn({ err: error }, 'Product index refresh failed'); }
    finally { running = false; }
  };
  setTimeout(run, STARTUP_DELAY_MS).unref();
  setInterval(run, REFRESH_INTERVAL_MS).unref();
}
