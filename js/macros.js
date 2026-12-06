// Macro-berekeningen: hoeveelheid × voedingswaarde per 100 g/ml.
import * as S from './store.js';
import { MACROS, DEFAULT_GOALS, CAT_PORTION, isDrink } from './constants.js';

const DAY = 864e5;
const KEYS = MACROS.map((m) => m.id);

export const unitOf = (food) => food?.unit || 'g';
export const hasNutr = (food) => food?.nutr && food.nutr.kcal != null;

// Standaardhoeveelheid: de portie van het product (bijv. een heel blikje), anders vorige keer,
// anders de standaardportie van de categorie (bijv. een glas), anders 100.
export const portionOf = (food) => food?.portion || CAT_PORTION[food?.cat] || null;
export const defaultAmount = (food) => food?.portion?.amount ?? food?.lastAmount ?? CAT_PORTION[food?.cat]?.amount ?? 100;

// Macro's van één log-regel, of null als hoeveelheid of voedingswaarde ontbreekt.
export function macrosOfLog(log) {
  if (log.quick) {
    const out = {};
    for (const k of KEYS) out[k] = +log.quick[k] || 0;
    return out;
  }
  const food = S.state.food.get(log.foodId);
  const amount = log.amount ?? food?.portion?.amount ?? null;
  if (!hasNutr(food) || amount == null) return null;
  const out = {};
  for (const k of KEYS) out[k] = ((food.nutr[k] || 0) * amount) / 100;
  return out;
}

export function mealFor(ts) {
  const d = new Date(ts);
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 5 && h < 10.5) return 'ontbijt';
  if (h >= 11.5 && h < 14.5) return 'lunch';
  if (h >= 17 && h < 21) return 'diner';
  return 'snack';
}
export const mealOf = (log) => log.meal || mealFor(log.ts);
// Standaard maaltijd voor een product: dranken onder 'Drinken', eten naar het tijdstip.
export const mealForFood = (food, ts) => (isDrink(food) ? 'drinken' : mealFor(ts));

export function totals(logs) {
  const t = Object.fromEntries(KEYS.map((k) => [k, 0]));
  let missing = 0;
  for (const l of logs) {
    const m = macrosOfLog(l);
    if (!m) { missing++; continue; }
    for (const k of KEYS) t[k] += m[k];
  }
  return { ...t, missing, count: logs.length };
}

export const logsBetween = (from, to) => S.list('log').filter((l) => l.ts >= from && l.ts < to);

export function goals() {
  const g = S.settings().goals || {};
  const day = { ...DEFAULT_GOALS, ...(g.day || {}) };
  const week = {};
  for (const k of KEYS) week[k] = g.week?.[k] ?? day[k] * 7;
  return { day, week, custom: !!g.day, weekCustom: g.week || {} };
}

// Maandag 00:00 van de week waarin ts valt.
export function weekStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
export function weekDays(ts) {
  const out = [];
  const d = new Date(weekStart(ts));
  for (let i = 0; i < 7; i++) { out.push(d.getTime()); d.setDate(d.getDate() + 1); }
  return out;
}
export const nextDay = (ts) => { const d = new Date(ts); d.setDate(d.getDate() + 1); return d.getTime(); };
export { DAY, KEYS };
