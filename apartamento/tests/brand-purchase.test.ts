import { expect, it } from 'vitest';
import { productClass, productProvenance } from '../src/shared/brands.js';
import { matchesPurchase, publishedDimensionsFit } from '../src/domain/product-match.js';
import { buildNatarundiProject } from '../src/domain/natarundi-catalog.js';
import type { LineItemQuote } from '../src/shared/types.js';

it('distinguishes a named product line from a brand, a declared replica, and a material finish', () => {
  const quote = { title:'Sartén All-Clad D3', brand:'All-Clad' } as LineItemQuote;
  expect(productClass(quote)).toBe('Línea por identificar');
  expect(productClass({ ...quote, title:'Sartén All-Clad' })).toBe('Línea por identificar');
  expect(productClass({ ...quote, title:'Réplica de sartén All-Clad D3' })).toBe('Réplica declarada');
  expect(productProvenance('Mesa de comedor imitación de madera')).toBe('unverified');
  expect(productClass({ ...quote, brand:'sin marca' })).toBe('Genérico declarado');
});

it('rejects a frame without its mattress and outdoor dining sets for the indoor dining room', () => {
  const items = buildNatarundiProject('w', 'p').items;
  const bed = items.find(i => i.id === 'i-master-bed')!;
  const table = items.find(i => i.id === 'i-dining-set')!;
  const fan = items.find(i => i.id === 'i-fan-kitchen')!;
  const tv = items.find(i => i.id === 'i-tv')!;
  expect(matchesPurchase(bed,'Cama queen Kaia')).toBe(false);
  expect(matchesPurchase(bed,'Colchón queen')).toBe(true);
  expect(matchesPurchase(bed,'Combo base Queen con colchón')).toBe(true);
  expect(matchesPurchase(table,'Set terraza para 6 personas')).toBe(false);
  expect(matchesPurchase(table,'Juego de comedor')).toBe(true);
  expect(matchesPurchase(fan,'Ventilador de pedestal')).toBe(false);
  expect(matchesPurchase(fan,'Hunter Ventilador de techo 52 pulgadas')).toBe(true);
  expect(matchesPurchase(tv,'Samsung Smart TV 50 pulgadas')).toBe(true);
  expect(matchesPurchase(tv,'Samsung Smart TV 55 pulgadas')).toBe(false);
});

it('keeps a product when the store omits the niche size and rejects one that publishes a larger size', () => {
  const fridge = buildNatarundiProject('w', 'p').items.find((item) => item.id === 'i-refri')!;
  expect(publishedDimensionsFit(fridge, undefined)).toBe(true);
  expect(publishedDimensionsFit(fridge, { w: 0.6, d: 0.6 })).toBe(true);
  expect(publishedDimensionsFit(fridge, { w: 0.9 })).toBe(false);
  expect(publishedDimensionsFit(fridge, { h: 1.8 })).toBe(false);
});
