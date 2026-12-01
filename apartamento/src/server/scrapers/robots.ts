import { fetchProductPage } from './fetchPage.js';

const BOT_NAME = 'natarundibudgetbot';
const ROBOTS_TTL_MS = 24 * 60 * 60 * 1000;

type Rule = { allow: boolean; pattern: RegExp; length: number };
export type RobotsPolicy = { rules: Rule[]; crawlDelayMs: number; sitemaps: string[] };

const cache = new Map<string, { expires: number; value: Promise<RobotsPolicy> }>();

export function clearRobotsCache() {
  cache.clear();
}

function pathPattern(path: string) {
  const anchored = path.endsWith('$');
  const body = (anchored ? path.slice(0, -1) : path).split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp('^' + body + (anchored ? '$' : ''));
}

/** Parses the group addressed to this bot, or to every bot when none names it. Sitemap lines apply to the whole file. */
export function parseRobots(text: string): RobotsPolicy {
  const groups: { agents: string[]; lines: [string, string][] }[] = [];
  const sitemaps: string[] = [];
  let current: { agents: string[]; lines: [string, string][] } | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === 'sitemap') { if (value) sitemaps.push(value); continue; }
    if (field === 'user-agent') {
      if (!current || current.lines.length) groups.push(current = { agents: [], lines: [] });
      current.agents.push(value.toLowerCase());
      continue;
    }
    current?.lines.push([field, value]);
  }
  const named = groups.filter(({ agents }) => agents.some((agent) => agent !== '*' && BOT_NAME.includes(agent)));
  const chosen = named.length ? named : groups.filter(({ agents }) => agents.includes('*'));
  const lines = chosen.flatMap(({ lines: entries }) => entries);
  const rules = lines.flatMap(([field, value]): Rule[] => (field === 'allow' || field === 'disallow') && value
    ? [{ allow: field === 'allow', pattern: pathPattern(value), length: value.length }] : []);
  const delay = Math.max(0, ...lines.filter(([field]) => field === 'crawl-delay').map(([, value]) => Number(value) || 0));
  return { rules, crawlDelayMs: delay * 1000, sitemaps };
}

/** The longest matching rule decides; Allow wins a tie. A path no rule matches is allowed. */
export function robotsAllows(policy: RobotsPolicy, url: URL) {
  const path = url.pathname + url.search;
  let decision: Rule | undefined;
  for (const rule of policy.rules) {
    if (!rule.pattern.test(path)) continue;
    if (!decision || rule.length > decision.length || (rule.length === decision.length && rule.allow)) decision = rule;
  }
  return decision?.allow ?? true;
}

/**
 * A missing robots.txt allows everything. Any other failure disallows the whole store for this request only,
 * so a temporary error neither opens the store nor keeps it closed until the next day.
 */
export function robotsFor(website: URL): Promise<RobotsPolicy> {
  const hit = cache.get(website.origin);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = fetchProductPage(website.origin + '/robots.txt', website).then(({ html }) => parseRobots(html), (error: unknown) => {
    if (error instanceof Error && /HTTP 404|HTTP 410/.test(error.message)) return { rules: [], crawlDelayMs: 0, sitemaps: [] };
    if (cache.get(website.origin)?.value === value) cache.delete(website.origin);
    return { rules: [{ allow: false, pattern: /^\//, length: 1 }], crawlDelayMs: 0, sitemaps: [] };
  });
  cache.set(website.origin, { expires: Date.now() + ROBOTS_TTL_MS, value });
  return value;
}
