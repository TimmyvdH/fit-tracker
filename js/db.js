// IndexedDB + versleuteling (WebCrypto AES-GCM).
// - Toestelsleutel: niet-exporteerbare AES-sleutel die alleen in deze browser bestaat.
//   Gebruikt voor eten/klachten, zodat loggen geen wachtwoord vraagt.
// - Wachtwoordzin-sleutel: PBKDF2-SHA256 → AES-GCM, voor back-ups (en straks foto's).

const DB_NAME = 'fitapp';
const DB_VERSION = 2;
let dbp;

export function openDB() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('records')) {
          db.createObjectStore('records', { keyPath: 'id' }).createIndex('kind', 'kind');
        }
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' }); // volledige foto's
        if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs', { keyPath: 'id' }); // miniatuur + gegevens
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbp;
}

function tx(store, mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        let out;
        const req = fn(t.objectStore(store));
        if (req) req.onsuccess = () => (out = req.result);
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export const idb = {
  get: (store, key) => tx(store, 'readonly', (s) => s.get(key)),
  put: (store, val, key) => tx(store, 'readwrite', (s) => (key === undefined ? s.put(val) : s.put(val, key))),
  del: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
  all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
};

const te = new TextEncoder();
const td = new TextDecoder();

export async function getDeviceKey() {
  const stored = await idb.get('meta', 'deviceKey');
  if (stored instanceof CryptoKey) return stored;
  if (stored && stored.jwk) {
    return crypto.subtle.importKey('jwk', stored.jwk, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  try {
    await idb.put('meta', key, 'deviceKey');
    return key;
  } catch (e) {
    // Fallback voor browsers die geen CryptoKey in IndexedDB kunnen bewaren.
    const ext = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const jwk = await crypto.subtle.exportKey('jwk', ext);
    await idb.put('meta', { jwk }, 'deviceKey');
    return crypto.subtle.importKey('jwk', jwk, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
}

export async function encryptBytes(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { iv, ct };
}
export async function decryptBytes(key, { iv, ct }) {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
}
export const encryptJSON = (key, obj) => encryptBytes(key, te.encode(JSON.stringify(obj)));
export const decryptJSON = async (key, box) => JSON.parse(td.decode(await decryptBytes(key, box)));

export const PBKDF2_ITER = 600000;
export async function deriveKey(passphrase, salt, iterations = PBKDF2_ITER) {
  const base = await crypto.subtle.importKey('raw', te.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function toB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
