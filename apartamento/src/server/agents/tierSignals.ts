import type { z } from 'zod';
import type { HouseholdRule } from '../../shared/householdGuide.js';
import { normalizeSearch } from '../../shared/search.js';
import type { BudgetTier } from '../../shared/types.js';
import { familiesOnSheet, type evaluations } from './guideClassification.js';

/** Each tier lists alternatives; an alternative holds when every one of its patterns appears in the sheet. Patterns run on normalized text. */
type TierSignals = Partial<Record<BudgetTier, RegExp[][]>>;

/**
 * Literal markers that prove a guide level without asking the model. Only families whose guide text names a concrete material,
 * construction or feature are listed; the rest are classified by the model. Higher levels are checked first.
 */
const SIGNALS: Record<string, TierSignals> = {
  'Juego de sábanas': {
    premium: [[/\b(?:percal|saten)\b/, /\balgodon\b/], [/\blino\b/]],
    balanced: [[/\balgodon\b/]],
    economy: [[/\b(?:poliester|microfibra)\b/]],
  },
  'Toalla de baño y de mano': {
    balanced: [[/\balgodon\b/, /\b\d{3,4}\s?(?:gsm|g\/m|gr\/m|gramos)/]],
    economy: [[/\b(?:algodon|poliester|microfibra|bambu|rizo)\b/]],
  },
  'Colchón': {
    premium: [[/\b(?:zonificad\w*|por zonas|\d zonas)\b/, /\bcapas?\b/]],
    balanced: [[/\bresortes? (?:ensacad\w*|individual\w*|pocket)\b|\bpocket spring\b/], [/\bdensidad\b/, /\b(?:capa|pillow ?top|euro ?top)\b/]],
    economy: [[/\b(?:monobloque|bonnell)\b|\bresortes? (?:interconectad\w*|continu\w*)\b/], [/\bespuma\b/]],
  },
  'Ventilador': {
    balanced: [[/\b(?:caudal|cfm|m3\/h)\b/, /\b(?:ruido|db|decibel\w*)\b/]],
    economy: [[/\bvelocidad(?:es)?\b/]],
  },
  'Microondas': {
    premium: [[/\b(?:sensor(?:es)?|inverter)\b/]],
    balanced: [[/\bdescongela\w* (?:por|segun) peso\b|\bcoccion (?:por|en) etapas\b|\bmultietapa\b/]],
    economy: [[/\bniveles? de potencia\b|\b\d+ niveles\b/]],
  },
  'Refrigeradora': {
    premium: [[/\bcontrol independiente\b|\bdoble circuito\b|\b(?:twin|dual) cooling\b|\bzona de (?:temperatura|humedad)\b/]],
    balanced: [[/\bno ?frost\b|\bfrost ?free\b|\b(?:deshielo|descongelamiento) automatico\b/]],
    economy: [[/\bcontrol de temperatura\b|\btermostato\b|\bdeshielo manual\b/]],
  },
  'Televisor': {
    premium: [[/\b(?:qd-?)?oled\b/]],
    balanced: [[/\b(?:120|144) ?hz\b|\blocal dimming\b|\batenuacion local\b|\bmini ?led\b/]],
    economy: [[/\b60 ?hz\b|\bled\b|\blcd\b/]],
  },
  'Batería de ollas de acero': {
    premium: [[/\b(?:tri-?ply|multicapa|[357] capas|triple capa)\b/, /\b(?:paredes|cuerpo completo|todo el cuerpo|full ?clad)\b/]],
    balanced: [[/\bencapsulad\w*\b|\b(?:fondo|base) (?:triple|difusor\w*|termodifusor\w*|sandwich|de (?:3|tres) capas)\b|\b(?:tri-?ply|multicapa)\b/]],
    economy: [[/\bacero\b/]],
  },
  'Sartén antiadherente': {
    balanced: [[/\baluminio (?:forjado|fundido|grueso)\b|\bfundicion de aluminio\b|\bforjad[oa]\b/]],
    economy: [[/\baluminio\b/, /\b(?:antiadherente|teflon|ceramic\w*|recubrimiento)\b/]],
  },
  'Cubiertos': {
    balanced: [[/\b18\/(?:10|8|0)\b|\b18-10\b/, /\blavavajillas\b/]],
    economy: [[/\bacero\b/]],
  },
  'Vajilla': {
    balanced: [[/\blavavajillas\b/, /\bmicroondas\b/]],
    economy: [[/\b(?:porcelana|ceramica|loza|gres|stoneware|vidrio|opal|melamina)\b/]],
  },
  'Espátulas y cucharones': {
    balanced: [[/\b(?:resiste|soporta|hasta|maxim\w*|temperatura)\b.{0,30}\b\d{3}\s?(?:°|º|grados)/]],
    economy: [[/\b(?:silicona|nylon|nailon|acero|madera|bambu)\b/]],
  },
  'Sillas y bancos': {
    balanced: [[/\bregaton\w*\b|\bprotectores? (?:de|para) (?:las )?patas\b|\bniveladores?\b/]],
    economy: [[/\b(?:madera|metal\w*|acero|hierro|polipropileno|plastico|aluminio)\b/]],
  },
  'Mesa de comedor': {
    balanced: [[/\bcantos? sellados?\b|\bmadera maciza\b|\bchapa de madera\b/]],
    economy: [[/\b(?:laminad\w*|melamina|mdp|aglomerado|mdf)\b/]],
  },
  'Escritorio': {
    balanced: [[/\bniveladores?\b/]],
    economy: [[/\b(?:melamina|mdp|aglomerado|laminad\w*|mdf|madera|metal\w*)\b/]],
  },
};

/** A segment that negates a feature ("no apto para lavavajillas") is not evidence for it. */
const NEGATION = /\b(?:no (?:es )?apt[oa]|no recomendad[oa]|no incluye|no se puede|no debe|no usar|evite?)\b/;
const LEVELS: BudgetTier[] = ['premium', 'balanced', 'economy'];

function segments(evidence: string) {
  return evidence.split(/\n|(?<=[.;])\s+/).map((text) => text.trim().slice(0, 600)).filter(Boolean)
    .map((text) => ({ text, normalized: normalizeSearch(text) })).filter(({ normalized }) => !NEGATION.test(normalized));
}

/** Literal quotes proving one alternative, or undefined when any of its patterns is missing. */
function quotesFor(alternative: RegExp[], parts: ReturnType<typeof segments>) {
  const quotes: string[] = [];
  for (const pattern of alternative) {
    const part = parts.find(({ normalized }) => pattern.test(normalized));
    if (!part) return;
    if (!quotes.includes(part.text)) quotes.push(part.text);
  }
  return quotes;
}

/**
 * Builds the guide evaluations from literal markers in the sheet, in the same shape the model returns,
 * or undefined when a family on the sheet has no marker list or no marker is found, so the model decides instead.
 */
export function signalEvaluations(rules: HouseholdRule[], evidence: string): z.infer<typeof evaluations> | undefined {
  if (!rules.length) return;
  const parts = segments(evidence);
  const rows: z.infer<typeof evaluations> = [];
  for (const rule of familiesOnSheet(rules, evidence)) {
    const signals = SIGNALS[rule.family];
    if (!signals) return;
    let found: { level: BudgetTier; quotes: string[] } | undefined;
    for (const level of LEVELS) {
      for (const alternative of signals[level] ?? []) {
        const quotes = quotesFor(alternative, parts);
        if (quotes) { found = { level, quotes }; break; }
      }
      if (found) break;
    }
    if (!found) return;
    rows.push({ familia: rule.family, economy: [], balanced: [], premium: [], [found.level]: found.quotes,
      pendiente: 'Gama asignada por los datos literales de la ficha, sin IA.', contradiccion: '' });
  }
  return rows;
}
