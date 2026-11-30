import { originalGuide } from '../../shared/householdGuide.js';

// Executed inside the migration transaction. Runtime readers use the persisted edition.
export function seedHouseholdGuide() {
  const { general, rules, version } = originalGuide;
  const rows = [general, ...rules].map((rule, position) => ({
    ...rule, position, is_general: position === 0, source_page: rule.page ?? 1,
  }));
  return {
    text: `INSERT INTO household_guide_base_rules
             (edition, family, position, is_general, fixed, economy, balanced, premium, source_page)
           SELECT $1, family, position, is_general, fixed, economy, balanced, premium, source_page
             FROM jsonb_to_recordset($2::jsonb) AS r(
               family text, position integer, is_general boolean, fixed text,
               economy text, balanced text, premium text, source_page integer)`,
    values: [version, JSON.stringify(rows)],
  };
}
