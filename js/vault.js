// Fotokluis: foto's, miniaturen en gewicht worden versleuteld met een sleutel uit je
// wachtwoordzin (PBKDF2-SHA256, 600.000 rondes → AES-GCM 256). De sleutel staat alleen
// in het geheugen zolang de kluis open is; de wachtwoordzin zelf wordt nergens bewaard.

import { idb, deriveKey, encryptBytes, decryptBytes, encryptJSON, decryptJSON, PBKDF2_ITER, toB64, fromB64 } from './db.js';
import { uid } from './store.js';

let vkey = null;
const urls = new Map(); // id → objectURL (miniatuur), 'full:'+id → objectURL
let entries = null; // ontsleutelde lijst

export const isUnlocked = () => !!vkey;
export const isSetup = async () => !!(await idb.get('meta', 'vault'));

export async function setup(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(pass, salt, PBKDF2_ITER);
  const verifier = await encryptJSON(key, { ok: 'fitapp-vault' });
  await idb.put('meta', { salt, iter: PBKDF2_ITER, verifier, created: Date.now() }, 'vault');
  vkey = key;
  entries = [];
}

export async function unlock(pass) {
  const v = await idb.get('meta', 'vault');
  if (!v) throw new Error('Er is nog geen kluis ingesteld.');
  const key = await deriveKey(pass, v.salt, v.iter);
  try {
    const o = await decryptJSON(key, v.verifier);
    if (o.ok !== 'fitapp-vault') throw 0;
  } catch {
    throw new Error('Verkeerde wachtwoordzin.');
  }
  vkey = key;
  entries = null;
}

export function lock() {
  vkey = null;
  entries = null;
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
}

function need() {
  if (!vkey) throw new Error('De fotokluis is vergrendeld.');
}

// Alle items (foto's en gewicht), ontsleuteld, oud → nieuw.
export async function list() {
  need();
  if (entries) return entries;
  const rows = await idb.all('thumbs');
  const out = [];
  for (const r of rows) {
    try {
      const meta = await decryptJSON(vkey, { iv: r.mIv, ct: r.mCt });
      const e = { id: r.id, ...meta };
      if (r.tCt) {
        if (!urls.has(r.id)) {
          const buf = await decryptBytes(vkey, { iv: r.tIv, ct: r.tCt });
          urls.set(r.id, URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })));
        }
        e.thumb = urls.get(r.id);
      }
      out.push(e);
    } catch (err) {
      console.warn('Kluisitem niet leesbaar', r.id, err);
    }
  }
  entries = out.sort((a, b) => a.ts - b.ts);
  return entries;
}

export async function fullUrl(id) {
  need();
  const k = 'full:' + id;
  if (urls.has(k)) return urls.get(k);
  const r = await idb.get('photos', id);
  if (!r) return urls.get(id) || null;
  const buf = await decryptBytes(vkey, r);
  const u = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
  urls.set(k, u);
  return u;
}

// meta: {type:'photo', ts, pose} of {type:'weight', ts, kg}
export async function add(meta, fullBlob, thumbBlob, id = uid()) {
  need();
  const m = await encryptJSON(vkey, meta);
  const row = { id, mIv: m.iv, mCt: m.ct };
  if (thumbBlob) {
    const t = await encryptBytes(vkey, await thumbBlob.arrayBuffer());
    row.tIv = t.iv;
    row.tCt = t.ct;
  }
  if (fullBlob) {
    const f = await encryptBytes(vkey, await fullBlob.arrayBuffer());
    await idb.put('photos', { id, iv: f.iv, ct: f.ct });
  }
  await idb.put('thumbs', row);
  entries = null;
  return id;
}

export async function updateMeta(id, meta) {
  need();
  const row = await idb.get('thumbs', id);
  const m = await encryptJSON(vkey, meta);
  row.mIv = m.iv;
  row.mCt = m.ct;
  await idb.put('thumbs', row);
  entries = null;
}

export async function remove(id) {
  await idb.del('thumbs', id);
  await idb.del('photos', id);
  for (const k of [id, 'full:' + id]) if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
  entries = null;
}

// Kluis wissen (bijv. wachtwoordzin vergeten).
export async function reset() {
  lock();
  await idb.clear('photos');
  await idb.clear('thumbs');
  await idb.del('meta', 'vault');
}

// Voor de versleutelde back-up: alles ontsleuteld als base64 (de back-up zelf is weer versleuteld).
export async function exportPlain() {
  need();
  const out = [];
  for (const e of await list()) {
    const { id, thumb, ...meta } = e;
    const item = { id, meta };
    const row = await idb.get('thumbs', id);
    if (row.tCt) item.thumb = toB64(await decryptBytes(vkey, { iv: row.tIv, ct: row.tCt }));
    const p = await idb.get('photos', id);
    if (p) item.full = toB64(await decryptBytes(vkey, p));
    out.push(item);
  }
  return out;
}

export async function importPlain(items) {
  need();
  let n = 0;
  for (const it of items) {
    if (await idb.get('thumbs', it.id)) continue;
    const full = it.full ? new Blob([fromB64(it.full)], { type: 'image/jpeg' }) : null;
    const thumb = it.thumb ? new Blob([fromB64(it.thumb)], { type: 'image/jpeg' }) : null;
    await add(it.meta, full, thumb, it.id);
    n++;
  }
  return n;
}
