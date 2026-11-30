import { normalizeSearch } from './search.js';
import type { BudgetTier, CatalogItem } from './types.js';

export function isFlexibleEnclosure(item: CatalogItem) {
  return !item.articleType && (item.id === 'i-bath-enclosure' || /^(cierre|cerramiento) (de|para) (la )?ducha$/.test(normalizeSearch(item.name)));
}

export function purchaseName(item: CatalogItem, _tier: BudgetTier) {
  if (item.id === 'i-island-stools' && item.name === 'Taburetes isla (×3)') return 'Taburetes isla';
  return item.name;
}

export function enclosureAdvice(_tier: BudgetTier) {
  return 'Indicá el tipo de cierre de ducha y las medidas para comparar el mismo formato en las tres gamas.';
}

// An explicit request for glass or for a curtain keeps that material in every budget.
export function matchesShowerEnclosure(item: CatalogItem, _tier: BudgetTier, name: string, evidence: string): boolean | undefined {
  const request = normalizeSearch(item.name);
  const flexible = isFlexibleEnclosure(item);
  if (flexible) return false;
  const curtain = /cortina/.test(request) && /ducha|bano/.test(request);
  const glass = /mampara|puerta/.test(request) && /ducha|bano/.test(request);
  if (!curtain && !glass) return;
  if (/^(anillas?|aros?|ganchos?|barras?|rieles?|kit de herrajes|herrajes|rodines?|burletes?|bisagras?|tirador|repuesto|suministro de vidrio)\b/.test(name)) return false;
  if (curtain) return /cortina/.test(name) && /bano|ducha/.test(name);
  if (!/mampara|puerta/.test(name) || !/ducha|bano/.test(name) || !/vidrio (?:de seguridad |de )?(?:templado|temperado)/.test(evidence)) return false;
  return true;
}
