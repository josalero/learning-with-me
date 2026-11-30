import { budgetProfiles } from '@shared/budgetProfiles';
import { MAX_ARTICLE_TYPE, MAX_COLOR, MAX_DESCRIPTION, tierDescription } from '@shared/itemSpecifications';
import { BUDGET_TIERS, type BudgetTier, type CatalogItem } from '@shared/types';

export type ArticleDetails = Pick<CatalogItem, 'name' | 'articleType' | 'color' | 'descriptionsByTier'>;

export function readArticleFields(data: FormData, prefix: string, original?: CatalogItem): ArticleDetails {
  const value = (key: string) => String(data.get(`${prefix}-${key}`) ?? '').trim();
  const descriptionsByTier: Partial<Record<BudgetTier, string>> = {};
  for (const tier of BUDGET_TIERS) {
    const description = value(tier);
    if (description !== (original ? tierDescription(original, tier) : '')) descriptionsByTier[tier] = description;
  }
  return { name: value('name'), articleType: value('type'), color: value('color'), descriptionsByTier };
}

const examples = {
  economy: 'Base de pino sencilla. Puede ser de cualquier marca.',
  balanced: 'Debe tener estructura de madera y respaldo alto. Prefiero un estilo de hotel.',
  premium: 'Debe ser de nogal y tener respaldo tapizado de al menos 120 cm de alto.',
};

export function ArticleFields({ prefix, item, busy, autoFocus = false }: {
  prefix: string; item?: CatalogItem; busy: boolean; autoFocus?: boolean;
}) {
  return <div className="article-fields">
    <div className="specification-field">
      <label htmlFor={prefix + '-name'}>Artículo</label>
      <small id={prefix + '-name-help'}>Nombre del producto. Por ejemplo, cama, sofá o centro de lavado.</small>
      <input name={prefix + '-name'} id={prefix + '-name'} aria-describedby={prefix + '-name-help'} placeholder="Ej. Cama"
        defaultValue={item?.name} minLength={2} maxLength={120} required autoFocus={autoFocus} readOnly={busy} />
    </div>
    <div className="specification-field">
      <label htmlFor={prefix + '-type'}>Tipo</label>
      <small id={prefix + '-type-help'}>Variante compartida por las tres gamas. Por ejemplo, queen para una cama o seccional para un sofá.</small>
      <input name={prefix + '-type'} id={prefix + '-type'} aria-describedby={prefix + '-type-help'} placeholder="Ej. Queen"
        defaultValue={item?.articleType} maxLength={MAX_ARTICLE_TYPE} required={!item} readOnly={busy} />
    </div>
    <div className="specification-field">
      <label htmlFor={prefix + '-color'}>Color <span>(opcional)</span></label>
      <small id={prefix + '-color-help'}>Aplica a las tres gamas. Dejalo vacío si cualquier color te sirve.</small>
      <input id={prefix + '-color'} name={prefix + '-color'} aria-describedby={prefix + '-color-help'} maxLength={MAX_COLOR}
        placeholder="Ej. Beige, blanco mate o nogal natural" defaultValue={item?.color} readOnly={busy} />
    </div>
    <small>La guía de Cotiza determina la gama a partir de la ficha técnica de cada modelo.</small>
    <details open={item && BUDGET_TIERS.some((tier) => !!tierDescription(item, tier)) || undefined}>
      <summary>Preferencias y requisitos adicionales por presupuesto</summary>
    <fieldset className="article-descriptions" aria-describedby={prefix + '-description-help'}>
      <legend>Descripción por gama <span>(opcional)</span></legend>
      <small id={prefix + '-description-help'}>Usá “debe tener” para un requisito y “prefiero” para algo flexible. Podés indicar material y medidas. Si buscás un modelo exacto, copiá la marca y el código de la tienda.</small>
      {BUDGET_TIERS.map((tier) => <div className="specification-field" key={tier}>
        <label htmlFor={prefix + '-' + tier}>{budgetProfiles[tier].label}</label>
        <textarea id={prefix + '-' + tier} name={prefix + '-' + tier} rows={2} maxLength={MAX_DESCRIPTION}
          defaultValue={item ? tierDescription(item, tier) : ''} placeholder={'Ej. ' + examples[tier]} readOnly={busy} />
      </div>)}
    </fieldset>
    </details>
  </div>;
}
