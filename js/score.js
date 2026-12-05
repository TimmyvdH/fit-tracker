// Streak, water en weekscore.
import * as S from './store.js';
import * as M from './macros.js';
import { dayKey } from './analysis.js';
import { ACT } from './constants.js';

const DAY = 864e5;
const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
const prevDay = (ts) => { const d = new Date(ts); d.setDate(d.getDate() - 1); return d.getTime(); };

// ---------- Streak: dagen op rij met minstens één keer eten gelogd ----------
export function streak(now = Date.now()) {
  const days = new Set(S.list('log').map((l) => dayKey(l.ts)));
  const today = startOfDay(now);
  const loggedToday = days.has(dayKey(today));
  let d = loggedToday ? today : prevDay(today);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d = prevDay(d); }
  // Langste reeks ooit
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = null;
  for (const k of sorted) {
    const t = new Date(k + 'T00:00:00').getTime();
    run = prev != null && dayKey(prevDay(t)) === prev ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return { n, loggedToday, best };
}

// ---------- Water ----------
export const waterGoal = () => S.settings().waterGoal ?? 8;
export const glassMl = () => S.settings().glassMl ?? 250;
export const waterOn = (day) => S.state.ctx.get('ctx-' + dayKey(day))?.water || 0;

// ---------- Training & beweging ----------
export const trainGoal = () => S.settings().trainGoal ?? 3;      // trainingen per week
export const moveGoal = () => S.settings().moveGoal ?? 150;      // beweegminuten per week (richtlijn)
export function weekActs(monday) {
  const end = new Date(monday); end.setDate(end.getDate() + 7);
  const acts = S.list('act').filter((a) => a.ts >= monday && a.ts < end.getTime());
  const trainings = acts.filter((a) => (ACT[a.type] || ACT.anders).train);
  return {
    acts,
    trainings: trainings.length,
    trainMin: trainings.reduce((s, a) => s + (a.minutes || 0), 0),
    moveMin: acts.reduce((s, a) => s + (a.minutes || 0), 0),
  };
}

// ---------- Gezonde gewoontes (stappen handmatig, de rest automatisch uit je eetdagboek) ----------
export const stepGoal = () => S.settings().stepGoal ?? 8000;
export const vegGoal = () => S.settings().vegGoal ?? 250;     // gram groente per dag (Schijf van Vijf)
export const fruitGoal = () => S.settings().fruitGoal ?? 200; // gram fruit per dag (≈ 2 stuks)
export const CAF_HOUR = 15;
export const stepsOn = (day) => S.state.ctx.get('ctx-' + dayKey(day))?.steps ?? null;

export function habitsOn(day) {
  const logs = M.logsBetween(day, M.nextDay(day));
  let veg = 0, fruit = 0, alcohol = false;
  const lateCaf = [];
  for (const l of logs) {
    const f = S.state.food.get(l.foodId);
    const cat = f?.cat || l.cat;
    const amount = l.amount ?? f?.portion?.amount ?? 0;
    if (cat === 'groente') veg += amount;
    if (cat === 'fruit') fruit += amount;
    if (cat === 'alcohol') alcohol = true;
    const caf = (f?.tags || []).includes('cafeine') || (!f?.tags && cat === 'koffie');
    if (caf && new Date(l.ts).getHours() >= CAF_HOUR) lateCaf.push({ name: f?.name || l.name, ts: l.ts });
  }
  return { logged: logs.length > 0, veg, fruit, alcohol, lateCaf, steps: stepsOn(day) };
}

export function weekHabits(days) {
  const hs = days.map(habitsOn);
  const logged = hs.filter((h) => h.logged);
  const withSteps = hs.filter((h) => h.steps != null);
  return {
    alcoholFree: logged.filter((h) => !h.alcohol).length,
    loggedDays: logged.length,
    lateCafDays: hs.filter((h) => h.lateCaf.length).length,
    vegDays: hs.filter((h) => h.veg >= vegGoal()).length,
    fruitDays: hs.filter((h) => h.fruit >= fruitGoal()).length,
    avgSteps: withSteps.length ? withSteps.reduce((s, h) => s + h.steps, 0) / withSteps.length : null,
    stepDays: withSteps.filter((h) => h.steps >= stepGoal()).length,
  };
}

// ---------- Weekscore (0–100) ----------
// Gemiddeld per dag: gelogd (25), calorieën binnen ±10% van je doel (20, ±20% = half),
// eiwitdoel (20), water (10), dagcheck slaap/stress (10). Per week: trainingen t.o.v. je doel (15).
export const SCORE_PARTS = [
  { id: 'log', label: 'Gelogd', max: 25 },
  { id: 'kcal', label: 'Calorieën op doel', max: 20 },
  { id: 'p', label: 'Eiwit', max: 20 },
  { id: 'train', label: 'Training', max: 15 },
  { id: 'water', label: 'Water', max: 10 },
  { id: 'check', label: 'Dagcheck', max: 10 },
];

export function dayScore(day) {
  const g = M.goals().day;
  const t = M.totals(M.logsBetween(day, M.nextDay(day)));
  const ctx = S.state.ctx.get('ctx-' + dayKey(day)) || {};
  const logged = t.count > 0;
  const dev = g.kcal ? Math.abs(t.kcal - g.kcal) / g.kcal : 1;
  return {
    logged,
    kcal: t.kcal, p: t.p,
    parts: {
      log: logged ? 1 : 0,
      kcal: logged ? (dev <= 0.1 ? 1 : dev <= 0.2 ? 0.5 : 0) : 0,
      p: logged && g.p ? Math.min(1, t.p / g.p) : 0,
      water: Math.min(1, (ctx.water || 0) / (waterGoal() || 1)),
      check: (ctx.sleep ? 0.5 : 0) + (ctx.stress ? 0.5 : 0),
    },
    water: ctx.water || 0,
  };
}

// Score van de week die op maandag `monday` begint, over de dagen vóór `upto`.
export function weekScore(monday, upto = Infinity, from = 0) {
  const days = M.weekDays(monday).filter((d) => d >= from && d < upto);
  if (!days.length) return null;
  const ds = days.map(dayScore);
  const avg = (f) => ds.reduce((s, x) => s + f(x), 0) / ds.length;
  const wa = weekActs(monday);
  const parts = {};
  for (const p of SCORE_PARTS) {
    const frac = p.id === 'train' ? Math.min(1, wa.trainings / (trainGoal() || 1)) : avg((x) => x.parts[p.id]);
    parts[p.id] = Math.round(frac * p.max * 10) / 10;
  }
  const logged = ds.filter((x) => x.logged);
  return {
    habits: weekHabits(days),
    trainings: wa.trainings,
    trainMin: wa.trainMin,
    moveMin: wa.moveMin,
    score: Math.round(Object.values(parts).reduce((a, b) => a + b, 0)),
    parts,
    days: days.length,
    loggedDays: logged.length,
    avgKcal: logged.length ? logged.reduce((s, x) => s + x.kcal, 0) / logged.length : 0,
    avgP: logged.length ? logged.reduce((s, x) => s + x.p, 0) / logged.length : 0,
    avgWater: ds.reduce((s, x) => s + x.water, 0) / ds.length,
    kcalOnTarget: ds.filter((x) => x.parts.kcal === 1).length,
    pOnTarget: ds.filter((x) => x.parts.p >= 1).length,
  };
}

export function scoreLabel(s) {
  if (s >= 90) return 'Elite';
  if (s >= 75) return 'Sterk';
  if (s >= 60) return 'Goed bezig';
  if (s >= 40) return 'Kan beter';
  return 'Opnieuw focussen';
}

// Rondt afgelopen weken af en bewaart hun score (één keer, definitief),
// en houdt de tussenstand van de huidige week bij.
export async function syncWeekScores(now = Date.now()) {
  const logs = S.list('log');
  if (!logs.length) return;
  const first = Math.min(...logs.map((l) => l.ts));
  const thisMonday = M.weekStart(now);
  let mon = M.weekStart(first);
  let guard = 0;
  while (mon < thisMonday && guard++ < 520) {
    const id = 'week-' + dayKey(mon);
    const cur = S.state.week.get(id);
    if (!cur || !cur.final) {
      const w = weekScore(mon, Infinity, startOfDay(first));
      if (!w) { const d = new Date(mon); d.setDate(d.getDate() + 7); mon = d.getTime(); continue; }
      await S.save('week', { id, monday: dayKey(mon), ...w, final: true, closedAt: now });
    }
    const d = new Date(mon); d.setDate(d.getDate() + 7); mon = d.getTime();
  }
  const live = weekScore(thisMonday, startOfDay(now), startOfDay(first));
  if (live) {
    const id = 'week-' + dayKey(thisMonday);
    const cur = S.state.week.get(id);
    if (!cur || cur.score !== live.score || cur.days !== live.days) await S.save('week', { id, monday: dayKey(thisMonday), ...live, final: false });
  }
}

export const weekRecords = () => S.list('week').sort((a, b) => a.monday.localeCompare(b.monday));
