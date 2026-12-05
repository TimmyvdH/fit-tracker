// Patroonanalyse: hoe vaak is iets gegeten in het tijdvenster vóór een klacht,
// vergeleken met klachtvrije controlemomenten op dezelfde gelogde dagen.
// Dit is correlatie, geen diagnose.

const H = 3600e3;
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const lf = [0];
function logf(n) {
  for (let i = lf.length; i <= n; i++) lf[i] = lf[i - 1] + Math.log(i);
  return lf[n];
}
const lchoose = (n, k) => logf(n) - logf(k) - logf(n - k);

// Eenzijdige Fisher-toets: kans op ≥ a blootstellingen bij klachten als er geen verband is.
function fisherUpper(a, b, c, d) {
  const N = b + d, K = a + c, n = b;
  let p = 0;
  for (let x = a; x <= Math.min(K, n); x++) p += Math.exp(lchoose(K, x) + lchoose(N - K, n - x) - lchoose(N, n));
  return Math.min(1, p);
}

const evidence = (a, p, lift) => (a >= 6 && p < 0.05 && lift >= 1.5 ? 'sterk' : a >= 4 && p < 0.2 && lift >= 1.3 ? 'matig' : 'zwak');

// De app kiest zelf het tijdvenster: per item het venster (3–24 uur vóór de klacht) met
// het duidelijkste verband. Omdat er meerdere vensters worden geprobeerd, wordt de
// kans-op-toeval daarvoor gecorrigeerd (×4), zodat er niet te snel 'sterk' uitkomt.
export const WINDOWS = [3, 6, 12, 24];
export function analyzeAuto(args) {
  const runs = WINDOWS.map((w) => analyze({ ...args, windowH: w }));
  const merge = (dim) => {
    const best = new Map();
    for (const r of runs) for (const x of r[dim]) {
      const cur = best.get(x.key);
      if (!cur || x.p < cur.p || (x.p === cur.p && x.win < cur.win)) best.set(x.key, x);
    }
    return [...best.values()]
      .map((x) => { const p = Math.min(1, x.p * WINDOWS.length); return { ...x, p, ev: evidence(x.a, p, x.lift) }; })
      .sort((x, y) => x.p - y.p || y.lift - x.lift)
      .slice(0, 12);
  };
  const base = runs[1];
  return { ...base, food: merge('food'), cat: merge('cat'), tag: merge('tag') };
}

// Onderbouwing van één verband: per klachtmoment wat er van dit item in het venster ervoor gegeten is.
export function explain({ logs, syms, foods, type = 'all', by, key, windowH }) {
  const logDays = new Set(logs.map((l) => dayKey(l.ts)));
  const symsF = syms.filter((s) => (type === 'all' || s.type === type) && logDays.has(dayKey(s.ts))).sort((a, b) => b.ts - a.ts);
  const match = (l) => {
    const f = foods.get(l.foodId);
    if (by === 'food') return l.foodId === key;
    if (by === 'cat') return (f?.cat || l.cat || 'overig') === key;
    return (f?.tags || []).includes(key);
  };
  return symsF.map((s) => ({
    sym: s,
    hits: logs
      .filter((l) => l.ts < s.ts && l.ts >= s.ts - windowH * H && match(l))
      .sort((a, b) => a.ts - b.ts)
      .map((l) => ({ log: l, hours: (s.ts - l.ts) / H })),
  }));
}

export const MIN_DAYS = 21;
export const MIN_SYMS = 5;

export function analyze({ logs, syms, foods, type = 'all', windowH = 6 }) {
  const logDays = new Set(logs.map((l) => dayKey(l.ts)));
  const symsF = syms.filter((s) => (type === 'all' || s.type === type) && logDays.has(dayKey(s.ts)));
  const allSymTs = syms.map((s) => s.ts);
  const now = Date.now();

  // Controlemomenten: dezelfde kloktijden als waarop klachten optraden, maar dan op momenten
  // zonder klacht binnen 2 uur. Zo tellen vaste gewoontes (bijv. elke ochtend koffie) niet
  // als verband. Zonder klachten: elke 2 uur tussen 9:00 en 21:00.
  const clock = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
  const minutes = symsF.length ? [...new Set(symsF.map((s) => clock(s.ts)))] : [9, 11, 13, 15, 17, 19, 21].map((h) => h * 60);
  const ctrl = [];
  for (const dk of logDays) {
    const base = new Date(dk + 'T00:00:00').getTime();
    for (const min of minutes) {
      const t = base + min * 60e3;
      if (t > now) continue;
      if (allSymTs.some((st) => Math.abs(st - t) < 2 * H)) continue;
      ctrl.push(t);
    }
  }

  const sorted = [...logs].sort((a, b) => a.ts - b.ts);
  const catOf = (l) => foods.get(l.foodId)?.cat || l.cat || 'overig';
  const exposure = (t) => {
    const f = new Set(), c = new Set(), g = new Set();
    for (const l of sorted) {
      if (l.ts >= t) break;
      if (l.ts >= t - windowH * H) {
        if (l.foodId) f.add(l.foodId);
        c.add(catOf(l));
        (foods.get(l.foodId)?.tags || []).forEach((x) => g.add(x));
      }
    }
    return { f, c, g };
  };

  const cnt = { food: new Map(), cat: new Map(), tag: new Map() };
  const bump = (m, k, field) => {
    const o = m.get(k) || { a: 0, c: 0 };
    o[field]++;
    m.set(k, o);
  };
  for (const [moments, field] of [[symsF.map((s) => s.ts), 'a'], [ctrl, 'c']]) {
    for (const t of moments) {
      const { f, c, g } = exposure(t);
      f.forEach((k) => bump(cnt.food, k, field));
      c.forEach((k) => bump(cnt.cat, k, field));
      g.forEach((k) => bump(cnt.tag, k, field));
    }
  }

  const b = symsF.length, d = ctrl.length;
  const rows = (m) => {
    if (!b || !d) return [];
    const out = [];
    for (const [k, { a, c }] of m) {
      if (a < 2) continue;
      const rs = a / b, rc = c / d;
      const lift = (a + 0.5) / (b + 1) / ((c + 0.5) / (d + 1));
      if (lift < 1.2) continue;
      const p = fisherUpper(a, b, c, d);
      out.push({ key: k, a, b, c, d, rs, rc, lift, p, ev: evidence(a, p, lift), win: windowH });
    }
    return out.sort((x, y) => x.p - y.p || y.lift - x.lift).slice(0, 12);
  };

  return {
    days: logDays.size,
    nSym: b,
    nCtrl: d,
    ready: logDays.size >= MIN_DAYS && b >= MIN_SYMS,
    food: rows(cnt.food),
    cat: rows(cnt.cat),
    tag: rows(cnt.tag),
  };
}

// Slaap en stress op dagen mét versus zonder klacht.
export function contextCompare({ ctxs, syms, type = 'all' }) {
  const symDays = new Set(syms.filter((s) => type === 'all' || s.type === type).map((s) => dayKey(s.ts)));
  const agg = { sleep: { y: [], n: [] }, stress: { y: [], n: [] } };
  for (const c of ctxs) {
    const g = symDays.has(c.date) ? 'y' : 'n';
    if (c.sleep) agg.sleep[g].push(c.sleep);
    if (c.stress) agg.stress[g].push(c.stress);
  }
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  return {
    sleep: { y: avg(agg.sleep.y), n: avg(agg.sleep.n), ny: agg.sleep.y.length, nn: agg.sleep.n.length },
    stress: { y: avg(agg.stress.y), n: avg(agg.stress.n), ny: agg.stress.y.length, nn: agg.stress.n.length },
  };
}
