import type { StoreRef } from '../../shared/types.js';

const CATALOG_CATEGORIES = ['electrodomesticos', 'menaje', 'mobiliario', 'climatizacion', 'electronica', 'textil', 'acabados', 'exterior'];

/** Specialist retailers by domain. Stores not listed here, and categories outside the catalog, are searched for every item. */
const SPECIALIST_CATEGORIES: Record<string, string[]> = {
  'glassmarcr.com': ['acabados'],
  'fantini.cr': ['mobiliario'],
  'nalakalu.com': ['mobiliario', 'exterior', 'textil'],
  'crateandbarrel.co.cr': ['mobiliario', 'menaje', 'textil', 'exterior', 'acabados'],
};

export function storeSellsCategory(websiteUrl: string, category: string) {
  if (!CATALOG_CATEGORIES.includes(category)) return true;
  let host: string;
  try { host = new URL(websiteUrl).hostname.toLowerCase().replace(/^www\./, ''); }
  catch { return true; }
  return SPECIALIST_CATEGORIES[host]?.includes(category) ?? true;
}

export const HOME_STORES: StoreRef[] = [
  { id: 'cemaco-cr', name: 'Cemaco Costa Rica', region: 'san-jose', websiteUrl: 'https://www.cemaco.co.cr/', probeKind: 'json_ld' },
  { id: 'crate-barrel-cr', name: 'Crate & Barrel Costa Rica', region: 'san-jose', websiteUrl: 'https://www.crateandbarrel.co.cr/', probeKind: 'shopify' },
];

export const SEED_STORES: StoreRef[] = [
  { id: 'monge-cr', name: 'Monge', region: 'san-jose', websiteUrl: 'https://www.tiendamonge.com/', probeKind: 'json_ld' },
  { id: 'glassmar-cr', name: 'Glassmar', region: 'san-jose', websiteUrl: 'https://glassmarcr.com/', probeKind: 'shopify' },
  {
    id: 'siman-cr',
    name: 'Siman Costa Rica',
    region: 'san-jose',
    websiteUrl: 'https://cr.siman.com/',
    probeKind: 'vtex',
  },
  {
    id: 'aliss',
    name: 'Aliss',
    region: 'guanacaste',
    websiteUrl: 'https://aliss.cr/',
    probeKind: 'ssr_price',
  },
  {
    id: 'epa',
    name: 'EPA',
    region: 'san-jose',
    websiteUrl: 'https://cr.epaenlinea.com/es-cr',
    probeKind: 'shopify',
  },
  {
    id: 'fantini-liberia',
    name: 'Fantini Liberia',
    region: 'guanacaste',
    websiteUrl: 'https://fantini.cr/es-cr',
    probeKind: 'shopify',
  },
  {
    id: 'nalakalu',
    name: 'Nalakalu',
    region: 'guanacaste',
    websiteUrl: 'https://nalakalu.com/',
    probeKind: 'woocommerce',
  },
  {
    id: 'mister-precios',
    name: 'MisterPrecios',
    region: 'san-jose',
    websiteUrl: 'https://misterprecios.com/',
    probeKind: 'json_ld',
  },
  {
    id: 'ahorra-ya',
    name: 'AhorraYa',
    region: 'san-jose',
    websiteUrl: 'https://www.ahorraya.app/ahorraya-costa-rica',
    probeKind: 'json_ld',
  },
];
