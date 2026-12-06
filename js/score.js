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
  const lateCaf = [], vegItems = [], fruitItems = [], alcItems = [];
  for (const l of logs) {
    const f = S.state.food.get(l.foodId);
    const { veg: vPct, fruit: fPct } = fvPct(f, f?.cat || l.cat);
    const cat = f?.cat || l.cat;
    const amount = l.amount ?? f?.portion?.amount ?? 0;
    const v = (amount * vPct) / 100, fr = (amount * fPct) / 100;
    const item = { name: f?.name || l.name, ts: l.ts, amount, unit: l.unit || f?.unit || 'g', est: !!f?.nutr?.fvEst };
    if (v > 0) { veg += v; vegItems.push({ ...item, g: v }); }
    if (fr > 0) { fruit += fr; fruitItems.push({ ...item, g: fr }); }
    if (cat === 'alcohol') { alcohol = true; alcItems.push(item); }
    const caf = (f?.tags || []).includes('cafeine') || (!f?.tags && cat === 'koffie');
    if (caf && new Date(l.ts).getHours() >= CAF_HOUR) lateCaf.push({ name: f?.name || l.name, ts: l.ts });
  }
  return { logged: logs.length > 0, veg, fruit, alcohol, lateCaf, vegItems, fruitItems, alcItems, steps: stepsOn(day) };
}

// Groente/fruit per 100 g van een product. Zonder opgave telt de categorie Groente/Fruit voor 100%.
// Dranken tellen niet als groente (bijv. gerst en hop in bier); alleen sap kan als fruit tellen.
export function fvPct(f, cat = f?.cat) {
  if (['alcohol', 'koffie', 'water'].includes(cat)) return { veg: 0, fruit: 0 };
  if (cat === 'fris') return { veg: 0, fruit: f?.nutr?.fruit ?? 0 };
  return { veg: f?.nutr?.veg ?? (cat === 'groente' ? 100 : 0), fruit: f?.nutr?.fruit ?? (cat === 'fruit' ? 100 : 0) };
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

// ---------- Scores: glijdende schaal, afgestemd op je doel ----------
// Elk onderdeel krijgt punten naar hoe dicht je bij je doel zit (0–1), gewogen naar je doel
// uit de welkomstflow. Training telt per week mee in de weekscore.
const PART_LABEL = { kcal: 'Calorieën', p: 'Eiwit', log: 'Volledig gelogd', water: 'Water', steps: 'Stappen', check: 'Dagcheck', times: 'Vaste eettijden', train: 'Training' };
const WEIGHTS = {
  af: { kcal: 30, p: 25, log: 15, water: 10, steps: 10, check: 10 },
  spier: { p: 30, kcal: 20, log: 20, water: 10, steps: 10, check: 10 },
  structuur: { log: 30, times: 20, kcal: 15, p: 15, water: 10, check: 10 },
  houden: { kcal: 25, p: 25, log: 20, water: 10, steps: 10, check: 10 },
};
// Hoeveel je onder (lo) of boven (hi) je caloriedoel mag zitten voordat het 0 punten wordt.
const TOL = { af: { lo: 0.35, hi: 0.2 }, spier: { lo: 0.2, hi: 0.35 }, structuur: { lo: 0.3, hi: 0.3 }, houden: { lo: 0.3, hi: 0.3 } };
const TRAIN_W = { af: 15, spier: 20, structuur: 15, houden: 15 };
const GOAL_LABEL = { af: 'afvallen', spier: 'spieropbouw', structuur: 'structuur', houden: 'op gewicht blijven' };

export const kcalTolerance = () => TOL[scoringGoal()];

export function scoringGoal() {
  const g = S.settings().profile?.goal;
  return WEIGHTS[g] ? g : 'houden';
}
export const goalLabel = () => GOAL_LABEL[scoringGoal()];
export const dayPartsDef = () => Object.entries(WEIGHTS[scoringGoal()]).map(([id, max]) => ({ id, label: PART_LABEL[id], max }));
export function weekPartsDef() {
  const goal = scoringGoal(), tw = TRAIN_W[goal], f = (100 - tw) / 100;
  const parts = Object.entries(WEIGHTS[goal]).map(([id, w]) => ({ id, label: PART_LABEL[id], max: Math.round(w * f * 10) / 10 }));
  return [...parts.slice(0, 2), { id: 'train', label: PART_LABEL.train, max: tw }, ...parts.slice(2)];
}
export const SCORE_PARTS = weekPartsDef; // oude naam

// Calorieën: vol tussen 95% en 105%, daarbuiten lineair aflopend tot de tolerantie van je doel.
function kcalFrac(kcal, goal, tol) {
  if (!goal) return 0;
  const r = kcal / goal;
  if (r >= 0.95 && r <= 1.05) return 1;
  if (r < 0.95) return Math.max(0, 1 - (0.95 - r) / (tol.lo - 0.05));
  return Math.max(0, 1 - (r - 1.05) / (tol.hi - 0.05));
}

// Vaste eettijden: per hoofdmaaltijd binnen 60 min van je gebruikelijke tijd (afgelopen 14 dagen).
function timesFrac(day, logs) {
  const mains = ['ontbijt', 'lunch', 'diner'];
  const mins = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
  const hist = M.logsBetween(day - 14 * DAY, day);
  let sum = 0, n = 0;
  for (const m of mains) {
    const today = logs.filter((l) => M.mealOf(l) === m);
    if (!today.length) continue;
    const prev = hist.filter((l) => M.mealOf(l) === m).map((l) => mins(l.ts)).sort((a, b) => a - b);
    n++;
    if (prev.length < 3) { sum += 1; continue; }
    const median = prev[Math.floor(prev.length / 2)];
    const diff = Math.abs(mins(today[0].ts) - median);
    sum += diff <= 60 ? 1 : diff <= 120 ? 0.5 : 0;
  }
  return n ? sum / 3 : 0; // ontbrekende maaltijden tellen als 0
}

// Fracties (0–1) per onderdeel. `scale` (0–1) verkleint de doelen voor de 'op schema'-score;
// `mealsDue` zijn de maaltijden die op dit moment al gelogd zouden moeten zijn.
export function dayParts(day, { scale = 1, mealsDue = ['ontbijt', 'lunch', 'diner'] } = {}) {
  const goal = scoringGoal();
  const g = M.goals().day;
  const logs = M.logsBetween(day, M.nextDay(day));
  const t = M.totals(logs);
  const ctx = S.state.ctx.get('ctx-' + dayKey(day)) || {};
  const logged = t.count > 0;
  const mealsLogged = mealsDue.filter((m) => logs.some((l) => M.mealOf(l) === m)).length;
  const fr = {
    kcal: logged ? kcalFrac(t.kcal, g.kcal * scale, TOL[goal]) : 0,
    p: logged && g.p ? Math.min(1, t.p / (g.p * scale)) : 0,
    log: mealsDue.length ? mealsLogged / mealsDue.length : 1,
    water: Math.min(1, (ctx.water || 0) / ((waterGoal() * scale) || 1)),
    steps: ctx.steps != null ? Math.min(1, ctx.steps / ((stepGoal() * scale) || 1)) : 0,
    check: (ctx.sleep ? 0.5 : 0) + (ctx.stress ? 0.5 : 0),
    times: timesFrac(day, logs),
  };
  return { fr, logged, kcal: t.kcal, p: t.p, water: ctx.water || 0, steps: ctx.steps ?? null, goalKcal: g.kcal, goalP: g.p };
}

export function dayScoreValue(day) {
  const d = dayParts(day);
  const parts = {};
  for (const p of dayPartsDef()) parts[p.id] = Math.round(d.fr[p.id] * p.max * 10) / 10;
  return { score: Math.round(Object.values(parts).reduce((a, b) => a + b, 0)), parts, frac: d.fr, logged: d.logged, kcal: d.kcal, p: d.p, water: d.water, steps: d.steps };
}
export const DAY_PARTS = dayPartsDef; // oude naam

// Dagscores van de laatste n dagen (vanaf de eerste logdag), oudste eerst.
export function recentDayScores(n, first, now = Date.now()) {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    const day = d.getTime();
    if (first != null && day < first) continue;
    out.push({ day, score: dayScoreValue(day).score, today: i === 0 });
  }
  return out;
}

// ---------- 'Op schema' (live tijdens de dag) ----------
// Verwacht deel van je dag op dit tijdstip, verdeeld over de maaltijdmomenten.
const PACE = [[7, 0], [10, 0.25], [14, 0.55], [20, 0.9], [22, 1]];
export function expectedShare(now = Date.now()) {
  const d = new Date(now);
  const h = d.getHours() + d.getMinutes() / 60;
  if (h <= PACE[0][0]) return 0;
  for (let i = 1; i < PACE.length; i++) {
    const [h1, v1] = PACE[i], [h0, v0] = PACE[i - 1];
    if (h <= h1) return v0 + ((h - h0) / (h1 - h0)) * (v1 - v0);
  }
  return 1;
}
export function paceScore(now = Date.now()) {
  const share = expectedShare(now);
  if (share < 0.2) return null; // te vroeg op de dag
  const h = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  const mealsDue = [['ontbijt', 10.5], ['lunch', 14.5], ['diner', 20.5]].filter(([, t]) => h >= t).map(([m]) => m);
  const d = dayParts(startOfDay(now), { scale: share, mealsDue });
  const parts = {};
  for (const p of dayPartsDef()) parts[p.id] = d.fr[p.id] * p.max;
  // Grootste achterstand voor een tip.
  const expK = d.goalKcal * share, expP = d.goalP * share;
  const todayLogs = M.logsBetween(startOfDay(now), M.nextDay(startOfDay(now)));
  const next = [['ontbijt', 10.5, 'ontbijt'], ['lunch', 14.5, 'lunch'], ['diner', 21, 'avondmaaltijd']]
    .find(([m, end]) => h < end && !todayLogs.some((l) => M.mealOf(l) === m))?.[2] || 'tussendoortje';
  let tip = '';
  if (d.goalP && expP - d.p >= 15) tip = `Je loopt ${Math.round(expP - d.p)} g eiwit achter. Een eiwitrijk${next === 'tussendoortje' ? '' : 'e'} ${next} helpt.`;
  else if (d.kcal - expK >= 300) tip = `Je zit ${Math.round(d.kcal - expK)} kcal boven schema. Houd de rest van de dag licht.`;
  else if (expK - d.kcal >= 400 && mealsDue.length) tip = `Je zit ${Math.round(expK - d.kcal)} kcal onder schema. Vergeet niet te eten of te loggen.`;
  else if (mealsDue.length && d.fr.log < 1) tip = 'Er ontbreekt nog een maaltijd in je dagboek.';
  return { score: Math.round(Object.values(parts).reduce((a, b) => a + b, 0)), share, tip };
}

// ---------- Weekscore ----------
export function weekScore(monday, upto = Infinity, from = 0) {
  const days = M.weekDays(monday).filter((d) => d >= from && d < upto);
  if (!days.length) return null;
  const dv = days.map(dayScoreValue);
  const wa = weekActs(monday);
  const parts = {};
  for (const p of weekPartsDef()) {
    const frac = p.id === 'train' ? Math.min(1, wa.trainings / (trainGoal() || 1)) : dv.reduce((s, x) => s + (x.frac[p.id] || 0), 0) / dv.length;
    parts[p.id] = Math.round(frac * p.max * 10) / 10;
  }
  const logged = dv.filter((x) => x.logged);
  return {
    goal: scoringGoal(),
    dayScores: days.map((d, i) => ({ date: dayKey(d), score: dv[i].score })),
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
    avgWater: dv.reduce((s, x) => s + x.water, 0) / dv.length,
    kcalOnTarget: dv.filter((x) => x.frac.kcal === 1).length,
    pOnTarget: dv.filter((x) => x.frac.p >= 1).length,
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

// ---------- Mijlpalen ----------
export function milestones(now = Date.now()) {
  const logs = S.list('log');
  const st = streak(now);
  const finals = S.list('week').filter((w) => w.final);
  const bestWeek = finals.reduce((m, w) => Math.max(m, w.score || 0), 0);
  const trainings = S.list('act').filter((a) => (ACT[a.type] || ACT.anders).train).length;
  const waterDays = S.list('ctx').filter((c) => (c.water || 0) >= waterGoal()).length;
  // Dagen waarop je je eiwitdoel haalde (afgeronde dagen).
  let pDays = 0;
  if (logs.length) {
    const g = M.goals().day;
    const today = startOfDay(now);
    const byDay = new Map();
    for (const l of logs) { const k = dayKey(l.ts); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(l); }
    for (const [k, ls] of byDay) if (new Date(k + 'T00:00:00').getTime() < today && M.totals(ls).p >= g.p - 0.5) pDays++;
  }
  const m = (id, label, value, goal) => ({ id, label, value, goal, got: value >= goal, progress: Math.min(1, value / goal) });
  return [
    m('streak7', '7 dagen op rij gelogd', st.best, 7),
    m('streak30', '30 dagen op rij gelogd', st.best, 30),
    m('streak100', '100 dagen op rij gelogd', st.best, 100),
    m('week75', 'Week met score 75+', bestWeek, 75),
    m('week90', 'Elite-week (90+)', bestWeek, 90),
    m('train10', '10 trainingen', trainings, 10),
    m('train50', '50 trainingen', trainings, 50),
    m('train100', '100 trainingen', trainings, 100),
    m('eiwit7', 'Eiwitdoel 7× gehaald', pDays, 7),
    m('eiwit30', 'Eiwitdoel 30× gehaald', pDays, 30),
    m('water7', 'Waterdoel 7× gehaald', waterDays, 7),
    m('log250', '250 keer gelogd', logs.length, 250),
  ];
}

// ---------- Voorstel: caloriedoel bijstellen ----------
// Vergelijkt je werkelijke gewichtsverloop met wat je at (laatste 3 weken) en berekent zo je
// echte verbruik. Alleen een voorstel; de gebruiker beslist.
export function calorieSuggestion(weights, now = Date.now()) {
  const from = now - 21 * DAY;
  const ws = weights.filter((w) => w.ts >= from).sort((a, b) => a.ts - b.ts);
  const today = startOfDay(now);
  let logged = 0, kcal = 0;
  for (let d = startOfDay(from); d < today; d = M.nextDay(d)) {
    const t = M.totals(M.logsBetween(d, M.nextDay(d)));
    if (t.count >= 2 && t.missing <= t.count * 0.2) { logged++; kcal += t.kcal; }
  }
  const span = ws.length ? (ws[ws.length - 1].ts - ws[0].ts) / DAY : 0;
  if (ws.length < 4 || span < 13 || logged < 10) {
    return { status: 'data', weighIns: ws.length, span: Math.round(span), logged };
  }
  // Lineaire trend (kleinste kwadraten): kg per dag.
  const xs = ws.map((w) => (w.ts - ws[0].ts) / DAY), ys = ws.map((w) => w.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / Math.max(1e-9, xs.reduce((s, x) => s + (x - mx) ** 2, 0));
  const avgIntake = kcal / logged;
  const tdeeObs = avgIntake - slope * 7700;
  const profile = S.settings().profile || {};
  const target = profile.change ?? 0; // kg per week
  const g = M.goals().day;
  const floor = Math.max(profile.sex === 'm' ? 1500 : 1200, 0);
  const suggested = Math.max(floor, Math.round((tdeeObs + (target * 7700) / 7) / 10) * 10);
  const diff = suggested - g.kcal;
  return {
    status: Math.abs(diff) < 100 ? 'ok' : 'suggest',
    suggested, current: g.kcal, diff, perWeek: slope * 7, target, avgIntake: Math.round(avgIntake), tdee: Math.round(tdeeObs), logged, weighIns: ws.length,
  };
}

// Nieuwe macro's bij een ander caloriedoel: eiwit en vet blijven, koolhydraten schuiven mee.
export function macrosForKcal(kcal) {
  const g = M.goals().day;
  const c = Math.max(50, Math.round((kcal - g.p * 4 - g.f * 9) / 4 / 5) * 5);
  return { ...g, kcal, c };
}

export const weekRecords = () => S.list('week').sort((a, b) => a.monday.localeCompare(b.monday));
