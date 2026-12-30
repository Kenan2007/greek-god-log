// Thin IndexedDB wrapper. Everything is small, so the app loads all records into memory on start
// and writes each change straight through.

export const STORES = ['kv', 'sessions', 'checkins', 'waist', 'measurements'];
const KEY = { kv: 'key', sessions: 'id', checkins: 'date', waist: 'date', measurements: 'date' };

export function openDB(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: KEY[s] });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('The database is open in another tab.'));
  });
}

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Storage write was aborted.'));
});

export function getAll(db, store) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export function put(db, store, value) {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return done(tx);
}
export function del(db, store, key) {
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return done(tx);
}

/** Reads every store. kv comes back as a plain object. */
export async function loadAll(db) {
  const [kvRows, sessions, checkins, waist, measurements] = await Promise.all(STORES.map((s) => getAll(db, s)));
  const kv = {};
  for (const r of kvRows) kv[r.key] = r.value;
  return { kv, sessions, checkins, waist, measurements };
}

/** Replaces the whole database in one transaction (import and sample data). */
export function replaceAll(db, data) {
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) tx.objectStore(s).clear();
  for (const [key, value] of Object.entries(data.kv || {})) tx.objectStore('kv').put({ key, value });
  for (const s of ['sessions', 'checkins', 'waist', 'measurements']) for (const row of data[s] || []) tx.objectStore(s).put(row);
  return done(tx);
}
