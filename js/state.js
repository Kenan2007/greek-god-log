// App state: one in-memory copy of everything, written through to IndexedDB.

import * as DB from './db.js';
import { todayISO } from './dates.js';
import { DEFAULT_PLAN, DEFAULT_TARGETS, DATES, DATA_VERSION, migratePlan, clone } from './seed.js';

// The log moved to a new database on 30 December 2026 so that everything entered while trying the
// app out is gone. The old one is deleted on start and is never used again.
const OLD_DB = 'greek-god-log';
const REAL_DB = 'greek-god-log-2027';
// Left over from the sample-data switch, which was removed in version 1.2.
const SAMPLE_DB = 'greek-god-log-sample';
const OLD_KEYS = ['ggl.sample', 'ggl.scenario', 'ggl.simDate'];
const LS = { lastBackup: 'ggl.lastBackup', epoch: 'ggl.epoch' };
const EPOCH = '3';

const dropDB = (name) => new Promise((resolve) => {
  const req = indexedDB.deleteDatabase(name);
  req.onsuccess = req.onerror = req.onblocked = () => resolve();
});

export const S = {
  db: null,
  plan: null,
  targets: [],
  settings: { deloadWeeks: [] },
  sessions: [],
  checkins: [],
  waist: [],
  measurements: [],
};

/** Today's date in the phone's time zone. */
export const today = () => todayISO();

/** Everything the rules and the report need. */
export const bundle = () => ({ plan: S.plan, targets: S.targets, settings: S.settings, sessions: S.sessions, checkins: S.checkins, waist: S.waist, measurements: S.measurements });

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

function adopt(all) {
  S.plan = all.kv.plan;
  S.targets = all.kv.targets;
  S.settings = { deloadWeeks: [], ...(all.kv.settings || {}) };
  S.sessions = all.sessions.sort(byDate);
  S.checkins = all.checkins.sort(byDate);
  S.waist = all.waist.sort(byDate);
  S.measurements = all.measurements.sort(byDate);
}

/**
 * One-time upgrade of data saved by an older version (also of an old backup that is imported).
 * Only the plan and the version number in the settings are written: sessions, check-ins, waist
 * readings and measurements are never touched.
 */
async function upgrade(all) {
  const from = all.kv.settings?.dataVersion ?? 1;
  if (from >= DATA_VERSION) return;
  all.kv.plan = migratePlan(all.kv.plan, from);
  all.kv.settings = { deloadWeeks: [], ...(all.kv.settings || {}), dataVersion: DATA_VERSION };
  await DB.put(S.db, 'kv', { key: 'plan', value: all.kv.plan });
  await DB.put(S.db, 'kv', { key: 'settings', value: all.kv.settings });
}

async function open() {
  if (S.db) S.db.close();
  S.db = await DB.openDB(REAL_DB);
  const all = await DB.loadAll(S.db);
  if (!all.kv.plan) {
    // first start: seed the plan and the nutrition targets
    all.kv = { plan: clone(DEFAULT_PLAN), targets: [{ from: DATES.foodStart, ...DEFAULT_TARGETS }], settings: { deloadWeeks: [], dataVersion: DATA_VERSION } };
    for (const [key, value] of Object.entries(all.kv)) await DB.put(S.db, 'kv', { key, value });
  } else await upgrade(all);
  adopt(all);
}

export async function boot() {
  const seen = localStorage.getItem(LS.epoch);
  if (seen !== EPOCH) {
    // first start of this version: drop the try-out data and what the sample-data switch left behind.
    // The log itself (REAL_DB) is never touched here.
    await Promise.all([dropDB(OLD_DB), dropDB(SAMPLE_DB)]);
    for (const k of OLD_KEYS) localStorage.removeItem(k);
    if (seen == null) localStorage.removeItem(LS.lastBackup);
    localStorage.setItem(LS.epoch, EPOCH);
  }
  await open();
  // ask the browser not to evict the data when storage runs low
  try { await navigator.storage?.persist?.(); } catch { /* not supported */ }
}

function upsert(list, key, row) {
  const i = list.findIndex((x) => x[key] === row[key]);
  if (i >= 0) list[i] = row;
  else list.push(row);
  list.sort(byDate);
}
function remove(list, key, value) {
  const i = list.findIndex((x) => x[key] === value);
  if (i >= 0) list.splice(i, 1);
}

export const saveSession = (s) => { upsert(S.sessions, 'id', s); return DB.put(S.db, 'sessions', s); };
export const deleteSession = (id) => { remove(S.sessions, 'id', id); return DB.del(S.db, 'sessions', id); };
export const saveCheckin = (c) => { upsert(S.checkins, 'date', c); return DB.put(S.db, 'checkins', c); };
export const deleteCheckin = (date) => { remove(S.checkins, 'date', date); return DB.del(S.db, 'checkins', date); };
export const saveWaist = (w) => { upsert(S.waist, 'date', w); return DB.put(S.db, 'waist', w); };
export const deleteWaist = (date) => { remove(S.waist, 'date', date); return DB.del(S.db, 'waist', date); };
export const saveMeasurement = (m) => { upsert(S.measurements, 'date', m); return DB.put(S.db, 'measurements', m); };
export const deleteMeasurement = (date) => { remove(S.measurements, 'date', date); return DB.del(S.db, 'measurements', date); };

export const savePlan = (plan) => { S.plan = plan; return DB.put(S.db, 'kv', { key: 'plan', value: plan }); };
export const saveTargets = (targets) => { S.targets = targets; return DB.put(S.db, 'kv', { key: 'targets', value: targets }); };
export const saveSettings = (settings) => { S.settings = settings; return DB.put(S.db, 'kv', { key: 'settings', value: settings }); };

// ---- backup

export function exportBackup() {
  localStorage.setItem(LS.lastBackup, new Date().toISOString());
  return {
    app: 'greek-god-log',
    schema: 1,
    exportedAt: new Date().toISOString(),
    data: { kv: { plan: S.plan, targets: S.targets, settings: S.settings }, sessions: S.sessions, checkins: S.checkins, waist: S.waist, measurements: S.measurements },
  };
}
export const lastBackup = () => localStorage.getItem(LS.lastBackup);

/** Checks a backup file and returns its data, or throws with a readable reason. */
export function readBackup(obj) {
  if (!obj || obj.app !== 'greek-god-log' || !obj.data) throw new Error('This file is not a Greek God Log backup.');
  if (obj.schema > 1) throw new Error('This backup comes from a newer version of the app.');
  const d = obj.data;
  if (!d.kv?.plan?.days || !Array.isArray(d.kv?.targets)) throw new Error('The backup has no plan or targets in it.');
  for (const s of ['sessions', 'checkins', 'waist', 'measurements']) if (!Array.isArray(d[s])) throw new Error(`The backup is missing "${s}".`);
  return d;
}

/** Replaces everything in the current database with the backup. */
export async function importBackup(obj) {
  const d = readBackup(obj);
  await DB.replaceAll(S.db, d);
  const all = await DB.loadAll(S.db);
  await upgrade(all);
  adopt(all);
}

/** Empties the log and puts the built-in plan and targets back. */
export async function eraseAll() {
  await DB.replaceAll(S.db, { kv: {}, sessions: [], checkins: [], waist: [], measurements: [] });
  localStorage.removeItem(LS.lastBackup);
  await open();
}

