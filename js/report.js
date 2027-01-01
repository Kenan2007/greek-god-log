// Builds the plain-Markdown report that gets pasted into the coach chat. Pure: data in, text out.

import { addDays, weekStart, weekNumber, fmt, fmtRange, eachDay, monthStart, monthEnd } from './dates.js';
import { DATES, LIMITS, BASELINE } from './seed.js';
import * as L from './logic.js';

const n1 = (x) => (x == null ? 'n/a' : Number(x).toFixed(1));
const n2 = (x) => (x == null ? 'n/a' : Number(x).toFixed(2));
const signed = (x, d = 1) => (x == null ? 'n/a' : `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(d)}`);
const int = (x) => Math.round(x).toLocaleString('en-US');
const pct = (x) => (x == null ? 'n/a' : `${Math.round(x * 100)}%`);

/** Named periods for the report screen. */
export function periodFor(kind, today) {
  if (kind === 'this-week') return { from: weekStart(today), to: addDays(weekStart(today), 6) };
  if (kind === 'last-week') return { from: addDays(weekStart(today), -7), to: addDays(weekStart(today), -1) };
  if (kind === 'this-month') return { from: monthStart(today), to: monthEnd(today) };
  if (kind === 'last-month') {
    const end = addDays(monthStart(today), -1);
    return { from: monthStart(end), to: end };
  }
  return null;
}

export function periodTitle(from, to) {
  const isWeek = weekStart(from) === from && addDays(from, 6) === to;
  const isMonth = monthStart(from) === from && monthEnd(from) === to;
  if (isWeek) return weekNumber(from) >= 1 ? `week ${weekNumber(from)} (${fmtRange(from, to)})` : `week of ${fmtRange(from, to)}`;
  if (isMonth) return `${fmt(from, { dow: false, long: true, year: true }).replace(/^\d+ /, '')}`;
  return fmtRange(from, to);
}

export function buildReport(data, from, to, today) {
  const asOf = to > today ? today : to;
  const out = [];
  const add = (...lines) => out.push(...lines);
  const sessions = data.sessions.filter((s) => s.date >= from && s.date <= asOf && L.isAttended(s)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const checkins = data.checkins.filter((c) => c.date >= from && c.date <= asOf);

  // ---- period
  add(`# Greek God Log report: ${periodTitle(from, to)}`, '');
  add(`Period: ${fmt(from, { year: true })} to ${fmt(to, { year: true })}${to > today ? ` (data up to ${fmt(today, { year: true })})` : ''}. Weeks run Monday to Sunday; week 1 is 4–10 January 2027.`, '');

  // ---- sessions
  const att = L.attendance(data.sessions, data.plan, from, to, today);
  const ytd = L.attendance(data.sessions, data.plan, DATES.firstSession, asOf, today);
  const tennis = L.tennisSummary(data.checkins, data.plan, from, to, today);
  let setsDone = 0;
  let setsPlanned = 0;
  for (const s of sessions) {
    const c = L.sessionSetCounts(s);
    setsDone += c.done;
    setsPlanned += c.planned;
  }
  add('## Sessions', '');
  add(`- Lifting: ${att.done} done of ${att.planned} planned${att.planned ? ` (${pct(att.pct)})` : ''}${sessions.length ? `, ${setsDone} of ${setsPlanned} sets completed` : ''}`);
  for (const s of sessions) {
    const c = L.sessionSetCounts(s);
    add(`  - ${fmt(s.date)}: ${s.title}, ${c.done}/${c.planned} sets${s.deload ? ' (deload week)' : ''}`);
  }
  const tennisList = tennis.sessions.map((t) => `${fmt(t.date)} ${t.minutes ?? '?'} min${t.feel ? `, felt ${t.feel}` : ''}`).join('; ');
  add(`- Tennis: ${tennis.done} done of ${tennis.planned} planned${tennisList ? ` (${tennisList})` : ''}`);
  add(`- Attendance year to date: ${ytd.done} of ${ytd.planned} lifting sessions${ytd.planned ? ` (${pct(ytd.pct)})` : ''}. Goal 85%, aim 90%.`, '');

  // ---- weight
  const gain = L.weeklyGain(data.checkins, asOf);
  const rule = L.calorieRule({ checkins: data.checkins, waist: data.waist, targets: data.targets, asOf });
  let firstWeek = weekStart(from);
  if (gain.refWeek < firstWeek) firstWeek = gain.refWeek;
  if (firstWeek < weekStart(DATES.foodStart)) firstWeek = weekStart(DATES.foodStart);
  add('## Weight', '');
  add('| Week | Dates | Average | Weigh-ins |', '|---|---|---|---|');
  let anyWeight = false;
  for (let ws = firstWeek; ws <= weekStart(asOf); ws = addDays(ws, 7)) {
    const w = L.rollingAvg(data.checkins.filter((c) => c.date <= asOf), addDays(ws, 6));
    const partial = addDays(ws, 6) > asOf ? ' (so far)' : '';
    const label = weekNumber(ws) >= 1 ? `Week ${weekNumber(ws)}` : 'Pre-week';
    if (w) anyWeight = true;
    add(`| ${label}${partial} | ${fmtRange(ws, addDays(ws, 6))} | ${w ? `${n2(w.avg)} kg` : 'no data'} | ${w ? w.n : 0} |`);
  }
  add('');
  const roll = L.rollingAvg(data.checkins, asOf);
  add(`- 7-day average on ${fmt(asOf)}: ${roll ? `${n2(roll.avg)} kg (${roll.n} weigh-ins), ${signed(roll.avg - BASELINE.weight)} kg from the ${n1(BASELINE.weight)} kg baseline` : 'no weigh-ins'}`);
  if (gain.gain != null) {
    add(`- Weekly gain: ${signed(gain.gain, 2)} kg per week = (week ${weekNumber(gain.week)} average ${n2(gain.weekAvg)} − week ${weekNumber(gain.refWeek)} average ${n2(gain.refAvg)}) ÷ 2. Target 0.10–0.20.`);
  } else {
    add(`- Weekly gain: not available${anyWeight ? ` (needs averages for week ${weekNumber(gain.week)} and week ${weekNumber(gain.refWeek)})` : ''}.`);
  }
  add(`- Calorie rule: **${rule.text}**`);
  for (const r of rule.reasons) add(`  - ${r}`);
  add('');

  // ---- nutrition
  const tNow = L.targetFor(data.targets, asOf);
  const avgOf = (k) => {
    const v = checkins.filter((c) => c[k] != null).map((c) => Number(c[k]));
    return v.length ? { avg: L.mean(v), n: v.length } : null;
  };
  const adh = L.adherence(data.checkins, data.targets, from, asOf);
  const kcal = avgOf('kcal');
  add('## Nutrition', '');
  add(`- Calories: ${kcal ? `average ${int(kcal.avg)} kcal on ${kcal.n} logged days` : 'nothing logged'} (target ${int(tNow.kcal)} kcal)`);
  const macro = (k, label, unit) => {
    const a = avgOf(k);
    return `${label} ${a ? `${int(a.avg)} ${unit}` : 'n/a'} (target ${tNow[k]} ${unit})`;
  };
  add(`- Protein: ${macro('protein', 'average', 'g')}`);
  add(`- Carbohydrate: ${macro('carbs', 'average', 'g')}; fat: ${macro('fat', 'average', 'g')}`);
  add(`- Adherence: calories within 5% of target on ${adh.within} of ${adh.days} days (${pct(adh.pct)}); ${adh.logged} days logged. The gate for calorie changes is 80%.`);
  const creatineDays = checkins.filter((c) => c.creatine).length;
  add(`- Creatine ${tNow.creatine} g: taken on ${creatineDays} of ${adh.days} days`, '');

  // ---- waist
  add('## Waist', '');
  add(`Limits: hold calories at ${LIMITS.waistHold.toFixed(1)} cm, cut at ${LIMITS.waistCut.toFixed(1)} cm in two consecutive weeks. Baseline ${n1(BASELINE.waist)} cm.`, '');
  add('| Week | Dates | Average | Against 85.0 cm | Against 85.5 cm |', '|---|---|---|---|---|');
  let waistRows = 0;
  let wFirst = weekStart(from);
  if (addDays(weekStart(asOf), -7) < wFirst) wFirst = addDays(weekStart(asOf), -7);
  for (let ws = wFirst; ws <= weekStart(asOf); ws = addDays(ws, 7)) {
    const avg = L.waistWeek(data.waist.filter((w) => w.date <= asOf), ws);
    if (avg == null) continue;
    waistRows++;
    const label = weekNumber(ws) >= 1 ? `Week ${weekNumber(ws)}` : 'Pre-week';
    const vs = (limit) => (avg >= limit ? `at or over (${signed(avg - limit)} cm)` : `under (${signed(avg - limit)} cm)`);
    add(`| ${label} | ${fmtRange(ws, addDays(ws, 6))} | ${n1(avg)} cm | ${vs(LIMITS.waistHold)} | ${vs(LIMITS.waistCut)} |`);
  }
  if (!waistRows) add('| n/a | n/a | no waist readings in this period | n/a | n/a |');
  add('');

  // ---- measurements
  const body = L.bodyStatus(data, asOf);
  add('## Measurements', '');
  add(body.latestMeasurement
    ? `Latest monthly measurement: ${fmt(body.latestMeasurement.date, { year: true })}${body.latestMeasurement.photo ? ', photos taken' : ', no photos'}. Baseline: ${fmt(BASELINE.date, { year: true })}.`
    : `No monthly measurement logged yet. Baseline: ${fmt(BASELINE.date, { year: true })}.`, '');
  add('| Measurement | Latest | Baseline | Change | Goal status | Goals (good / target / exceptional) |', '|---|---|---|---|---|---|');
  for (const r of body.rows) {
    const d = r.key === 'ratio' ? 2 : 1;
    const u = r.unit ? ` ${r.unit}` : '';
    const latest = r.value == null ? `n/a (${r.note})` : `${Number(r.value).toFixed(d)}${u}${r.note ? ` (${r.note})` : ''}`;
    add(`| ${r.label} | ${latest} | ${Number(r.baseline).toFixed(d)}${u} | ${r.value == null ? 'n/a' : `${signed(r.delta, d)}${u}`} | ${r.status ?? 'no goal set'} | ${r.goal ?? 'n/a'} |`);
  }
  add('', 'A weight goal only counts if the waist goal in the same column is met.', '');

  // ---- exercises
  const catalog = L.exerciseCatalog(data.plan, data.sessions);
  add('## Exercises', '');
  add('| Exercise | Before the period | First in period | Last in period | Status |', '|---|---|---|---|---|');
  let exRows = 0;
  for (const c of catalog) {
    const hist = L.exerciseHistory(data.sessions, c.id, { upTo: asOf });
    const st = L.exerciseStatus(c.def, hist, from, asOf);
    if (!st) continue;
    exRows++;
    const cell = (h) => (h ? `${fmt(h.date, { dow: false })}: ${L.entryText(h)}` : 'n/a');
    add(`| ${c.label} | ${cell(st.prev)} | ${cell(st.first)} | ${st.sessions > 1 ? cell(st.last) : 'same session'} | ${st.status} |`);
  }
  if (!exRows) add('| n/a | n/a | no sets logged in this period | n/a | n/a |');
  add('', 'Each set reads reps @ reps left in reserve (RIR); @4 means 4 or more, and a set without @ had no RIR logged. Per-side sets read left/right. Timed sets are in seconds. Status compares the last session with the first one in the period, or with the session before the period when there is only one. Stalled: no increase in load or total reps across 3 sessions. Capped: ' + LIMITS.dbHeavy + ' kg at the top of the range on all sets for 2 sessions.', '');

  // ---- pull-up limit
  const w = L.currentWeight(data.checkins, asOf);
  const max = L.pullupMax(w.avg);
  add('## Pull-up bar limit', '');
  add(`Current maximum vest load: **${L.kg(max.usable)} kg**. ${LIMITS.bar} kg bar limit − ${LIMITS.clothes} kg clothes − ${n1(w.avg)} kg (${w.source}) leaves ${n1(max.raw)} kg.`, '');

  // ---- flags
  const flags = L.activeFlags(data, asOf, { painFrom: from });
  add('## Flags', '');
  if (flags.length) for (const f of flags) add(`- ${f.text}`);
  else add('- None active.');
  add('');

  // ---- sleep
  const sleep = avgOf('sleep');
  add('## Sleep', '');
  add(sleep ? `Average ${sleep.avg.toFixed(1)} h over ${sleep.n} logged nights. Goal 8–9 h.` : 'No sleep logged. Goal 8–9 h.', '');

  // ---- notes
  add('## My notes', '');
  const notes = [];
  for (const d of eachDay(from, asOf)) {
    const c = data.checkins.find((x) => x.date === d);
    if (c?.note?.trim()) notes.push(`- ${fmt(d)}, check-in: ${c.note.trim()}`);
    for (const s of sessions.filter((x) => x.date === d)) {
      for (const e of s.exercises) if (e.note?.trim()) notes.push(`- ${fmt(d)}, ${e.name}: ${e.note.trim()}`);
    }
  }
  add(...(notes.length ? notes : ['- None.']));
  return `${out.join('\n')}\n`;
}
