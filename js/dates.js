// Date helpers. Dates are ISO strings (YYYY-MM-DD) in the phone's local time zone.
// Arithmetic runs on UTC midnights so daylight saving never shifts a day.

export const WEEK1 = '2027-01-04'; // Monday of week 1 (4-10 January 2027)
const MS = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DN_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MN_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_NAMES = DN_LONG;

export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());
export const isISO = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms(s));

export function ms(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
export function fromMs(t) {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export const addDays = (iso, n) => fromMs(ms(iso) + n * MS);
export const diffDays = (a, b) => Math.round((ms(a) - ms(b)) / MS);
/** 0 = Monday ... 6 = Sunday */
export const dow = (iso) => (new Date(ms(iso)).getUTCDay() + 6) % 7;
export const dayKey = (iso) => DAY_KEYS[dow(iso)];
export const weekStart = (iso) => addDays(iso, -dow(iso));
export const weekEnd = (iso) => addDays(weekStart(iso), 6);
/** Week 1 is 4-10 January 2027. Earlier weeks are 0, -1, ... */
export const weekNumber = (iso) => Math.floor(diffDays(weekStart(iso), WEEK1) / 7) + 1;
export const weekLabel = (iso) => {
  const n = weekNumber(iso);
  return n >= 1 ? `Week ${n}` : 'Before week 1';
};
export const monthStart = (iso) => `${iso.slice(0, 8)}01`;
export function monthEnd(iso) {
  const [y, m] = iso.split('-').map(Number);
  return fromMs(Date.UTC(y, m, 0));
}
export function eachDay(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** "Wed 6 Jan" (options: dow false drops the weekday, year true adds the year, long uses full names) */
export function fmt(iso, { dow: withDow = true, year = false, long = false } = {}) {
  const [y, m, d] = iso.split('-').map(Number);
  const dn = long ? DN_LONG : DN;
  const mn = long ? MN_LONG : MN;
  return `${withDow ? `${dn[dow(iso)]} ` : ''}${d} ${mn[m - 1]}${year ? ` ${y}` : ''}`;
}
/** "8-14 Feb 2027" or "29 Jan - 4 Feb 2027" */
export function fmtRange(a, b) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  if (a === b) return fmt(a, { dow: false, year: true });
  if (ya === yb && ma === mb) return `${da}–${db} ${MN[mb - 1]} ${yb}`;
  if (ya === yb) return `${da} ${MN[ma - 1]} – ${db} ${MN[mb - 1]} ${yb}`;
  return `${da} ${MN[ma - 1]} ${ya} – ${db} ${MN[mb - 1]} ${yb}`;
}
