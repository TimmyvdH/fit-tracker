// Gegevenslaag: alles staat versleuteld in IndexedDB en ontsleuteld in het geheugen.
// Soorten records:
//   food  – product in je eigen lijst {name, cat, fav, uses, lastUsed, barcode?, brand?}
//   log   – gegeten/gedronken {ts, foodId, name, cat}
//   tpl   – eigen maaltijd {name, foodIds[]}
//   sym   – klacht {ts, type, sev, note}
//   ctx   – dagcontext {date, sleep, stress, water}
//   week  – weekscore {monday, score, parts, final}
//   act   – training/activiteit {ts, type, minutes, intensity, note}
//   set   – instellingen (id 'settings')
//   supp  – mijn supplement {suppId?, name, dose, schedule: 'dagelijks'|'zo nodig', start, stop?}
//   stake – ingenomen supplement {ts, suppRef, name}

import { idb, getDeviceKey, encryptJSON, decryptJSON, deriveKey, encryptBytes, decryptBytes, toB64, fromB64, PBKDF2_ITER } from './db.js';
import { SEED_FOODS, SEED_TAGS, SEED_NUTR } from './constants.js';

export const KINDS = ['food', 'log', 'tpl', 'sym', 'ctx', 'set', 'week', 'act', 'supp', 'stake'];
export const state = Object.fromEntries(KINDS.map((k) => [k, new Map()]));
let key;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function init() {
  key = await getDeviceKey();
  await loadAll();
  if (!settings().seeded) {
    for (const [name, cat] of SEED_FOODS) await save('food', { name, cat, fav: false, uses: 0, lastUsed: 0 });
    await setSettings({ seeded: true });
  }
  if (!settings().tagsSeeded) {
    for (const f of list('food')) if (!f.tags && SEED_TAGS[f.name]) { f.tags = [...SEED_TAGS[f.name]]; await save('food', f); }
    await setSettings({ tagsSeeded: true });
  }
  // Fastfood en kant-en-klaar zijn sinds v0.9 aparte categorieën; de start-pizza wordt fastfood.
  if (!settings().catSplit) {
    for (const f of list('food')) if (f.name === 'Pizza' && f.cat === 'kant' && !f.barcode) { f.cat = 'fastfood'; await save('food', f); }
    await setSettings({ catSplit: true });
  }
  if (!settings().nutrSeeded) {
    for (const f of list('food')) {
      let changed = false;
      // Oudere scans bewaarden andere sleutelnamen.
      if (f.nutr && ('protein' in f.nutr || 'fat' in f.nutr)) {
        const n = f.nutr;
        f.nutr = { kcal: n.kcal ?? null, p: n.protein ?? null, c: n.carbs ?? null, f: n.fat ?? null, fib: n.fiber ?? null, sug: n.sugar ?? null };
        changed = true;
      }
      const s = SEED_NUTR[f.name];
      if (s && !f.nutr) {
        const [unit, kcal, p, c, fat, fib, pname, pamt] = s;
        Object.assign(f, { unit, nutr: { kcal, p, c, f: fat, fib }, portion: { name: pname, amount: pamt }, nutrEstimate: true });
        changed = true;
      }
      if (changed) await save('food', f);
    }
    // Maaltijdsjablonen: van losse product-id's naar onderdelen met hoeveelheid.
    for (const t of list('tpl')) if (!t.items) { t.items = (t.foodIds || []).map((foodId) => ({ foodId })); await save('tpl', t); }
    await setSettings({ nutrSeeded: true });
  }
}

async function loadAll() {
  for (const k of KINDS) state[k].clear();
  const rows = await idb.all('records');
  for (const r of rows) {
    try {
      const obj = await decryptJSON(key, r);
      state[r.kind]?.set(r.id, obj);
    } catch (e) {
      console.warn('Record niet leesbaar', r.id, e);
    }
  }
}

// Wordt aangeroepen als bewaren mislukt, zodat de app een duidelijke melding kan tonen.
let saveErrorHandler = null;
export const onSaveError = (fn) => { saveErrorHandler = fn; };

export async function save(kind, obj) {
  if (!obj.id) obj.id = uid();
  obj.updated = Date.now();
  state[kind].set(obj.id, obj);
  try {
    const { iv, ct } = await encryptJSON(key, obj);
    await idb.put('records', { id: obj.id, kind, iv, ct });
  } catch (e) {
    const err = new Error('Opslaan mislukt');
    err.storage = true;
    err.cause = e;
    saveErrorHandler?.(err);
    throw err;
  }
  return obj;
}

export async function remove(kind, id) {
  state[kind].delete(id);
  await idb.del('records', id);
}

export const settings = () => state.set.get('settings') || { id: 'settings' };
export const setSettings = (patch) => save('set', { ...settings(), ...patch, id: 'settings' });

export const list = (kind) => [...state[kind].values()];

// ---------- Versleutelde back-up (wachtwoordzin) ----------

export async function makeBackup(passphrase, extra = {}) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const pkey = await deriveKey(passphrase, salt);
  const records = [];
  for (const k of KINDS) for (const obj of state[k].values()) records.push({ kind: k, obj });
  const payload = { app: 'fitapp', version: 1, exportedAt: new Date().toISOString(), records, ...extra };
  const { iv, ct } = await encryptBytes(pkey, new TextEncoder().encode(JSON.stringify(payload)));
  return JSON.stringify({
    format: 'fitapp-backup',
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITER,
    salt: toB64(salt),
    iv: toB64(iv),
    data: toB64(ct),
  });
}

export async function restoreBackup(text, passphrase) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('Dit is geen geldig back-upbestand.');
  }
  if (file.format !== 'fitapp-backup') throw new Error('Dit is geen back-up van deze app.');
  const pkey = await deriveKey(passphrase, fromB64(file.salt), file.iter);
  let payload;
  try {
    const buf = await decryptBytes(pkey, { iv: fromB64(file.iv), ct: fromB64(file.data) });
    payload = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw new Error('Verkeerde wachtwoordzin (of beschadigd bestand).');
  }
  let n = 0;
  for (const { kind, obj } of payload.records) {
    if (!KINDS.includes(kind)) continue;
    const cur = state[kind].get(obj.id);
    if (!cur || (obj.updated || 0) > (cur.updated || 0)) {
      await save(kind, obj);
      n++;
    }
  }
  return { n, vault: payload.vault || null };
}

export async function wipeAll() {
  await idb.clear('records');
  await idb.clear('photos');
  await idb.clear('thumbs');
  await idb.del('meta', 'vault');
  for (const k of KINDS) state[k].clear();
}
