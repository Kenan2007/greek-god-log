// Pure training and nutrition rules. No DOM, no storage: everything here is unit tested.

import { addDays, weekStart, diffDays, eachDay, dayKey, fmt, weekNumber } from './dates.js';
import { DATES, LIMITS, GOALS, BASELINE } from './seed.js';

export const round = (x, d = 2) => Math.round((x + Number.EPSILON) * 10 ** d) / 10 ** d;
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
export const kg = (x) => `${round(x, 2)}`.replace(/\.0+$/, '');

// ---------------------------------------------------------------- sets and sessions

/** Reps used for range checks: the weaker side on per-side sets. */
export function repsOf(set, perSide) {
  return perSide ? Math.min(Number(set.repsL) || 0, Number(set.repsR) || 0) : Number(set.reps) || 0;
}
/** Reps counted for volume: both sides added on per-side sets. */
export function totalOf(set, perSide) {
  return perSide ? (Number(set.repsL) || 0) + (Number(set.repsR) || 0) : Number(set.reps) || 0;
}

/** Summary of the completed sets of one exercise in one session, or null if none were done. */
export function summarize(entry) {
  const perSide = !!entry.perSide;
  const sets = entry.sets.filter((s) => s.done);
  if (!sets.length) return null;
  const loads = sets.map((s) => Number(s.load) || 0);
  let lastRir = null;
  for (const s of sets) if (s.rir != null) lastRir = s.rir;
  return {
    perSide,
    n: sets.length,
    planned: entry.sets.length,
    sets,
    loads,
    reps: sets.map((s) => repsOf(s, perSide)),
    topLoad: Math.max(...loads),
    minLoad: Math.min(...loads),
    totalReps: sets.reduce((a, s) => a + totalOf(s, perSide), 0),
    lastRir,
  };
}

/** All sessions of one exercise, oldest first. Deload sessions are left out unless asked for. */
export function exerciseHistory(sessions, exId, { before, upTo, includeDeload = false } = {}) {
  const out = [];
  for (const s of sessions) {
    if (before && s.date >= before) continue;
    if (upTo && s.date > upTo) continue;
    if (s.deload && !includeDeload) continue;
    const entry = s.exercises.find((e) => e.exId === exId);
    if (!entry) continue;
    const sum = summarize(entry);
    if (sum) out.push({ date: s.date, sessionId: s.id, entry, sum });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 1 if b beats a (more load, or same load and more total reps), -1 if worse, 0 if equal. */
export function compare(a, b) {
  if (b.topLoad > a.topLoad) return 1;
  if (b.topLoad < a.topLoad) return -1;
  return Math.sign(b.totalReps - a.totalReps);
}

/** Every planned set done and at or above the top of the rep range. */
export function allAtTop(sum, ex) {
  const need = Math.min(ex.sets || 1, sum.planned);
  return sum.n >= need && sum.reps.every((r) => r >= ex.repHi);
}

/** Stall: no increase in load or total reps across 3 consecutive sessions. */
export function isStalled(hist) {
  if (hist.length < 3) return false;
  const [a, b, c] = hist.slice(-3).map((h) => h.sum);
  return Math.max(b.topLoad, c.topLoad) <= a.topLoad && Math.max(b.totalReps, c.totalReps) <= a.totalReps;
}

// ---------------------------------------------------------------- body weight

const weightEntries = (checkins) => checkins.filter((c) => c.weight != null && !Number.isNaN(Number(c.weight)));

/** Average of the morning weights logged in the 7 days ending on `date`. */
export function rollingAvg(checkins, date, days = 7) {
  const from = addDays(date, -(days - 1));
  const w = weightEntries(checkins).filter((c) => c.date >= from && c.date <= date).map((c) => Number(c.weight));
  return w.length ? { avg: mean(w), n: w.length } : null;
}

/** Average of the weights logged Monday to Sunday of the week starting `ws`. */
export function weekWeight(checkins, ws) {
  return rollingAvg(checkins, addDays(ws, 6));
}

/** Monday of the latest week that has fully passed by `asOf` (its Sunday is on or before asOf). */
export function latestFullWeek(asOf) {
  const ws = weekStart(asOf);
  return addDays(ws, 6) <= asOf ? ws : addDays(ws, -7);
}

/** Weekly gain = (latest full week average - average two weeks earlier) / 2. */
export function weeklyGain(checkins, asOf) {
  const week = latestFullWeek(asOf);
  const refWeek = addDays(week, -14);
  const cur = weekWeight(checkins, week);
  const ref = weekWeight(checkins, refWeek);
  const out = { week, refWeek, weekAvg: cur?.avg ?? null, refAvg: ref?.avg ?? null, gain: null };
  if (cur && ref) out.gain = round((cur.avg - ref.avg) / 2, 3);
  return out;
}

/** Weight used for the bar limit: 7-day average, else the last reading, else the baseline. */
export function currentWeight(checkins, asOf, baseline = BASELINE.weight) {
  const r = rollingAvg(checkins, asOf);
  if (r) return { avg: r.avg, source: '7-day average', n: r.n };
  const prior = weightEntries(checkins).filter((c) => c.date <= asOf).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (prior.length) return { avg: Number(prior.at(-1).weight), source: `last weigh-in, ${fmt(prior.at(-1).date)}`, n: 1 };
  return { avg: baseline, source: 'baseline weight', n: 0 };
}

// ---------------------------------------------------------------- pull-up bar limit

/** 7-day average + 1 kg of clothes + vest must stay at or under 90 kg. The usable load is rounded down to the vest's 1 kg step. */
export function pullupMax(avgWeight) {
  const raw = LIMITS.bar - LIMITS.clothes - avgWeight;
  const usable = Math.max(0, Math.floor(raw / LIMITS.vestStep + 1e-9) * LIMITS.vestStep);
  return { raw: round(raw, 2), usable, clothed: round(avgWeight + LIMITS.clothes, 2) };
}
export const pullupAllowed = (avgWeight, load) => avgWeight + LIMITS.clothes + load <= LIMITS.bar + 1e-9;

// ---------------------------------------------------------------- hints

const BAR_ORDER = 'reps up to 12–15, then 3-second lowering, then 2-second pause at the top';
const rirText = (ex) => (ex.rirLo == null ? '' : ex.rirLo === ex.rirHi ? `RIR ${ex.rirLo}` : `RIR ${ex.rirLo}–${ex.rirHi}`);
const unitOf = (ex) => (ex.type === 'timed' ? 'seconds' : 'reps');

/** How to find the load on a vest exercise during the baseline weeks (up to 17 January 2027). */
export const BASELINE_RULE = `Top of the range with 4 or more reps left: add ${LIMITS.findAdd} kg for the next set. With 3 left: add ${LIMITS.vestAdd} kg. Inside the range at the stated RIR: keep the weight. Under the range or form breaking down: reduce.`;

/**
 * Hint for today's session of one exercise.
 * @param ex    exercise definition from the plan
 * @param hist  exerciseHistory() before today, oldest first
 * @param ctx   { weight, date } average body weight for the bar limit (vest_pullup only) and the date of the session
 * @returns { kind, text, suggest? } suggest = { load?, reps? } to pre-fill today's sets
 */
export function hint(ex, hist, ctx = {}) {
  const range = `${ex.repLo}–${ex.repHi}`;
  const u = unitOf(ex);
  // baseline weeks: the vest load is still being found, set by set
  if (ex.type === 'vest' && ctx.date && ctx.date <= DATES.baselineEnd) return { kind: 'baseline', text: BASELINE_RULE };
  if (!hist.length) {
    const rir = rirText(ex);
    // the dumbbells are fixed, so there is no load to find: only reps to count
    if (ex.type === 'dumbbell') return { kind: 'first', text: `First time: ${LIMITS.dbHeavy} kg, count your clean reps. The range is ${range}${rir ? ` at ${rir}` : ''}.` };
    return { kind: 'first', text: `First time: find what lands in ${range} ${u}${rir ? ` at ${rir}` : ''}.` };
  }
  const last = hist.at(-1).sum;
  const atTop = allAtTop(last, ex);
  const load = last.topLoad;

  if (ex.type === 'vest' || ex.type === 'vest_pullup') {
    const limit = ex.type === 'vest_pullup' && ctx.weight != null ? pullupMax(ctx.weight) : null;
    if (limit && load > limit.raw + 1e-9) {
      return {
        kind: 'over-limit',
        text: `Over the bar limit. Drop the vest to ${kg(limit.usable)} kg. Progress with ${BAR_ORDER}.`,
        suggest: { load: limit.usable },
      };
    }
    const rirOk = last.lastRir == null || ex.rirHi == null || last.lastRir <= ex.rirHi;
    if (atTop && rirOk) {
      // even the smallest step would pass the bar limit
      if (limit && load + LIMITS.vestStep > limit.raw + 1e-9) {
        return { kind: 'bar-limit', text: `Bar limit: stay at ${kg(load)} kg. Progress with ${BAR_ORDER}.` };
      }
      if (load >= LIMITS.vestMax) {
        return { kind: 'vest-max', text: `The vest is full at ${LIMITS.vestMax} kg. Add reps past ${ex.repHi}, then slow the lowering.` };
      }
      // +2 kg on vest exercises, +1 kg on the weighted pull-up, never past the vest or the bar
      let next = Math.min(load + (ex.type === 'vest_pullup' ? LIMITS.pullupAdd : LIMITS.vestAdd), LIMITS.vestMax);
      if (limit) next = Math.min(next, limit.usable);
      return { kind: 'add-load', text: `Add ${kg(next - load)} kg: ${kg(next)} kg, start at ${ex.repLo} reps.`, suggest: { load: next, reps: ex.repLo } };
    }
    if (atTop && !rirOk) {
      return { kind: 'same', text: `Same load, beat last reps. Last set was RIR ${last.lastRir}: reach ${rirText(ex)} before adding load.` };
    }
    return { kind: 'same', text: 'Same load, beat last reps.' };
  }

  if (ex.type === 'dumbbell') {
    // one pair of dumbbells: progress comes from clean reps, not from load
    if (atTop) {
      return { kind: 'capped', text: `Top of the range with ${kg(load)} kg${load >= LIMITS.dbHeavy ? ', the heaviest dumbbell' : ''}. Add reps past ${ex.repHi} or slow the lowering.` };
    }
    return { kind: 'same', text: `${kg(load)} kg: add clean reps, beat last time.` };
  }

  // bodyweight and timed
  if (atTop) return { kind: 'same', text: `Top of the range on every set. Keep the ${u} and slow the tempo.` };
  return { kind: 'same', text: ex.type === 'timed' ? 'Beat last time: add a few seconds.' : 'Beat last reps.' };
}

// ---------------------------------------------------------------- equipment flags

const lastTwo = (hist) => (hist.length >= 2 ? hist.slice(-2) : null);

/** Dumbbell exercise at 10 kg and the top of its range on all sets for 2 sessions. */
export function isCapped(ex, hist) {
  if (ex.type !== 'dumbbell') return false;
  const two = lastTwo(hist);
  return !!two && two.every((h) => h.sum.minLoad >= LIMITS.dbHeavy && allAtTop(h.sum, ex));
}

/** Vest exercise at 30 kg and the top of its range for 2 sessions. */
export function isVestMaxed(ex, hist) {
  if (ex.type !== 'vest' && ex.type !== 'vest_pullup') return false;
  const two = lastTwo(hist);
  return !!two && two.every((h) => h.sum.minLoad >= LIMITS.vestMax && allAtTop(h.sum, ex));
}

/** Dumbbell exercise with at least one set below the bottom of its rep range in each of its last 2 sessions. */
export function isUnderRange(ex, hist) {
  if (ex.type !== 'dumbbell') return false;
  const two = lastTwo(hist);
  return !!two && two.every((h) => h.sum.reps.some((r) => r < ex.repLo));
}

/** Every exercise in the plan plus any that only exist in old sessions. */
export function exerciseCatalog(plan, sessions = []) {
  const out = [];
  const seen = new Set();
  for (const [dk, day] of Object.entries(plan.days)) {
    for (const def of day.exercises || []) {
      out.push({ id: def.id, def, dayKey: dk, inPlan: true });
      seen.add(def.id);
    }
  }
  for (const s of sessions) {
    for (const e of s.exercises) {
      if (seen.has(e.exId)) continue;
      seen.add(e.exId);
      out.push({ id: e.exId, def: { ...e, id: e.exId, sets: e.sets.length }, dayKey: s.dayKey, inPlan: false });
    }
  }
  const counts = {};
  for (const c of out) counts[c.def.name] = (counts[c.def.name] || 0) + 1;
  for (const c of out) {
    c.label = counts[c.def.name] > 1 ? `${c.def.name} (${c.dayKey[0].toUpperCase()}${c.dayKey.slice(1)})` : c.def.name;
  }
  return out;
}

const RECENT_DAYS = 21; // exercise-level flags only count for exercises trained in the last 3 weeks

export function equipmentFlags(catalog, sessions, asOf) {
  const capped = [];
  const vestMaxed = [];
  const underRange = [];
  for (const c of catalog) {
    const hist = exerciseHistory(sessions, c.id, { upTo: asOf });
    if (!hist.length || diffDays(asOf, hist.at(-1).date) > RECENT_DAYS) continue;
    if (isCapped(c.def, hist)) capped.push(c.label);
    if (isVestMaxed(c.def, hist)) vestMaxed.push(c.label);
    if (isUnderRange(c.def, hist)) underRange.push(c.label);
  }
  return { capped, vestMaxed, underRange, adjustable: capped.length >= 2 || underRange.length > 0 };
}

// ---------------------------------------------------------------- deload

/**
 * Deload suggestion: 3 or more exercises regressed in two consecutive weeks
 * (each dropped in its last two sessions, one week apart).
 */
export function deloadFlag(sessions, catalog, asOf, deloadWeeks = []) {
  const thisWeek = weekStart(asOf);
  if (deloadWeeks.includes(thisWeek)) return { suggest: false, exercises: [], inDeload: true };
  const dropped = [];
  for (const c of catalog) {
    const hist = exerciseHistory(sessions, c.id, { upTo: asOf });
    if (hist.length < 3) continue;
    const [a, b, last] = hist.slice(-3);
    const wLast = weekStart(last.date);
    if (diffDays(thisWeek, wLast) > 7) continue; // stale
    if (diffDays(wLast, weekStart(b.date)) !== 7) continue; // not consecutive weeks
    if (compare(a.sum, b.sum) < 0 && compare(b.sum, last.sum) < 0) dropped.push(c.label);
  }
  return { suggest: dropped.length >= 3, exercises: dropped, inDeload: false };
}

// ---------------------------------------------------------------- nutrition and calorie rules

/** Targets in force on a date. `targets` is a list of { from, kcal, protein, carbs, fat, creatine }. */
export function targetFor(targets, date) {
  const sorted = [...targets].sort((a, b) => (a.from < b.from ? -1 : 1));
  let cur = sorted[0];
  for (const t of sorted) if (t.from <= date) cur = t;
  return cur;
}

/** Days with logged calories within 5% of that day's target. Days without a calorie entry count as missed. */
export function adherence(checkins, targets, from, to) {
  const start = from < DATES.foodStart ? DATES.foodStart : from;
  const byDate = new Map(checkins.map((c) => [c.date, c]));
  let days = 0;
  let logged = 0;
  let within = 0;
  if (start <= to) {
    for (const d of eachDay(start, to)) {
      days++;
      const c = byDate.get(d);
      if (c?.kcal == null) continue;
      logged++;
      const t = targetFor(targets, d).kcal;
      if (Math.abs(Number(c.kcal) - t) <= 0.05 * t + 1e-9) within++;
    }
  }
  return { days, logged, within, pct: days ? within / days : null };
}

/** Average waist per week: the mean of that week's stored averages. */
export function waistWeek(waist, ws) {
  const end = addDays(ws, 6);
  const v = waist.filter((w) => w.date >= ws && w.date <= end && w.avg != null).map((w) => Number(w.avg));
  return v.length ? round(mean(v), 2) : null;
}

/** Latest waist week on or before the week of `asOf` (looking back at most two weeks) and the week before it. */
export function waistStatus(waist, asOf) {
  const cur = weekStart(asOf);
  for (const ws of [cur, addDays(cur, -7), addDays(cur, -14)]) {
    const avg = waistWeek(waist, ws);
    if (avg != null) {
      const prev = waistWeek(waist, addDays(ws, -7));
      return {
        week: ws,
        avg,
        prev,
        hold: avg >= LIMITS.waistHold,
        cut: avg >= LIMITS.waistCut && prev != null && prev >= LIMITS.waistCut,
      };
    }
  }
  return { week: null, avg: null, prev: null, hold: false, cut: false };
}

const WEIGHT_RULE = {
  add: 'Add 100 kcal.',
  keep: 'Keep calories.',
  cut: 'Cut 100–150 kcal.',
  nodata: 'Not enough weigh-ins for a suggestion.',
};

/**
 * Calorie suggestion.
 * - None before the end of week 4 (31 January 2027).
 * - Weekly gain under 0.10 kg -> add 100 kcal, 0.10-0.20 -> keep, over 0.20 -> cut 100-150 kcal.
 * - Waist overrides: weekly average >= 85 cm -> hold, >= 85.5 cm in two consecutive weeks -> cut 200 kcal.
 * - Adherence gate (checked first): calories within 5% of target on fewer than 80% of the days in the
 *   three-week gain window -> eat the plan consistently first, no change.
 */
export function calorieRule({ checkins, waist, targets, asOf }) {
  if (asOf < DATES.firstDecision) {
    return { code: 'wait', text: 'No suggestion before 31 January 2027 (end of week 4).', reasons: [], gain: weeklyGain(checkins, asOf) };
  }
  const gain = weeklyGain(checkins, asOf);
  const windowFrom = gain.refWeek;
  const windowTo = addDays(gain.week, 6);
  const adh = adherence(checkins, targets, windowFrom, windowTo);
  const w = waistStatus(waist, asOf);
  const weightCode = gain.gain == null ? 'nodata' : gain.gain < 0.1 ? 'add' : gain.gain <= 0.2 ? 'keep' : 'cut';
  const weightText = WEIGHT_RULE[weightCode];
  const gainText = gain.gain == null
    ? `Weekly gain unknown: weigh-ins missing in week ${weekNumber(gain.week)} or week ${weekNumber(gain.refWeek)}.`
    : `Weekly gain ${gain.gain >= 0 ? '+' : ''}${gain.gain.toFixed(2)} kg (week ${weekNumber(gain.week)} average ${gain.weekAvg.toFixed(2)} kg, week ${weekNumber(gain.refWeek)} average ${gain.refAvg.toFixed(2)} kg).`;
  const base = { gain, adherence: adh, waist: w, weightCode, weightText, window: { from: windowFrom, to: windowTo } };
  const adhText = `Calories within 5% of target on ${adh.within} of ${adh.days} days (${Math.round((adh.pct ?? 0) * 100)}%) from ${fmt(windowFrom, { dow: false })} to ${fmt(windowTo, { dow: false })}.`;

  if (adh.pct == null || adh.pct < 0.8) {
    return { ...base, code: 'gate', text: 'Eat the plan consistently first. No calorie change.', reasons: [`${adhText} The gate is 80%.`, gainText] };
  }
  if (w.cut) {
    return {
      ...base,
      code: 'waist-cut',
      text: 'Cut 200 kcal.',
      reasons: [`Waist at or over 85.5 cm in two consecutive weeks (${w.prev.toFixed(1)} then ${w.avg.toFixed(1)} cm). The waist rule overrides the weight rule.`, gainText, adhText],
    };
  }
  if (w.hold) {
    return {
      ...base,
      code: 'waist-hold',
      text: 'Hold calories.',
      reasons: [`Waist weekly average ${w.avg.toFixed(1)} cm is at or over 85 cm. The waist rule overrides the weight rule (which alone says: ${weightText.toLowerCase().replace(/\.$/, '')}).`, gainText, adhText],
    };
  }
  return { ...base, code: weightCode, text: weightText, reasons: [gainText, adhText] };
}

// ---------------------------------------------------------------- pain

export const JOINTS = ['elbow', 'shoulder', 'knee', 'hamstring'];

/** Joints with a pain score of 2 or more between two dates. */
export function painFlags(checkins, from, to) {
  const out = [];
  for (const joint of JOINTS) {
    const days = checkins.filter((c) => c.date >= from && c.date <= to && (c.pain?.[joint] ?? 0) >= 2);
    if (days.length) out.push({ joint, max: Math.max(...days.map((c) => c.pain[joint])), dates: days.map((c) => c.date).sort() });
  }
  return out;
}

// ---------------------------------------------------------------- attendance and volume

export const sessionSetCounts = (s) => {
  let done = 0;
  let planned = 0;
  for (const e of s.exercises) {
    planned += e.sets.length;
    done += e.sets.filter((x) => x.done).length;
  }
  return { done, planned };
};
export const isAttended = (s) => sessionSetCounts(s).done > 0;

/** Lifting sessions done against planned. Today only counts as planned once it has been trained. */
export function attendance(sessions, plan, from, to, today) {
  const start = from < DATES.firstSession ? DATES.firstSession : from;
  const end = to > today ? today : to;
  const doneDates = new Set(sessions.filter((s) => s.date >= start && s.date <= end && isAttended(s)).map((s) => `${s.date}_${s.dayKey}`));
  const trainedDays = new Set(sessions.filter((s) => s.date >= start && s.date <= end && isAttended(s)).map((s) => s.date));
  let planned = 0;
  if (start <= end) {
    for (const d of eachDay(start, end)) {
      if (plan.days[dayKey(d)]?.kind !== 'lift') continue;
      if (d === today && !trainedDays.has(d)) continue;
      planned++;
    }
  }
  const done = doneDates.size;
  return { done, planned, pct: planned ? done / planned : null };
}

export function tennisSummary(checkins, plan, from, to, today) {
  const start = from < DATES.foodStart ? DATES.foodStart : from;
  const end = to > today ? today : to;
  const played = checkins.filter((c) => c.date >= start && c.date <= end && c.tennisDone);
  const playedDates = new Set(played.map((c) => c.date));
  let planned = 0;
  if (start <= end) {
    for (const d of eachDay(start, end)) {
      if (plan.days[dayKey(d)]?.kind !== 'tennis') continue;
      if (d === today && !playedDates.has(d)) continue;
      planned++;
    }
  }
  return { planned, done: played.length, sessions: played.map((c) => ({ date: c.date, minutes: c.tennisMin ?? null, feel: c.tennisFeel ?? null })) };
}

/** Completed sets per primary muscle in the week starting `ws`, with the planned number from the plan. */
export function weeklySets(sessions, plan, ws) {
  const end = addDays(ws, 6);
  const done = {};
  for (const s of sessions) {
    if (s.date < ws || s.date > end) continue;
    for (const e of s.exercises) done[e.muscle] = (done[e.muscle] || 0) + e.sets.filter((x) => x.done).length;
  }
  const planned = {};
  for (const day of Object.values(plan.days)) for (const e of day.exercises || []) planned[e.muscle] = (planned[e.muscle] || 0) + e.sets;
  const muscles = [...new Set([...Object.keys(planned), ...Object.keys(done)])];
  return muscles.map((m) => ({ muscle: m, done: done[m] || 0, planned: planned[m] || 0 }));
}

// ---------------------------------------------------------------- training calendar and dashboard numbers

/** What the plan asks for on a date. Nothing is planned before the plan starts. */
export function plannedKind(plan, date) {
  const kind = plan.days[dayKey(date)]?.kind || 'rest';
  if (kind === 'lift' && date < DATES.firstSession) return 'rest';
  if (kind === 'tennis' && date < DATES.foodStart) return 'rest';
  return kind;
}

/**
 * One entry per day for the calendar.
 * level: 0 nothing, 1 tennis only, 2 lifting with under half the sets, 3 half or more, 4 every set.
 * missed: a planned lifting day that has passed without a session, in a week that came up short
 * (a session moved to another day of the same week is not a miss).
 */
export function trainingCalendar(data, from, to, today) {
  const lifted = new Map();
  for (const s of data.sessions) {
    const c = sessionSetCounts(s);
    if (!c.done) continue;
    const cur = lifted.get(s.date) || { done: 0, planned: 0, titles: [], deload: false };
    cur.done += c.done;
    cur.planned += c.planned;
    cur.titles.push(s.title);
    cur.deload = cur.deload || !!s.deload;
    lifted.set(s.date, cur);
  }
  const tennis = new Map(data.checkins.filter((c) => c.tennisDone).map((c) => [c.date, c]));
  const days = eachDay(from, to).map((date) => {
    const lift = lifted.get(date) || null;
    const t = tennis.get(date) || null;
    const share = lift ? lift.done / lift.planned : 0;
    return {
      date,
      planned: plannedKind(data.plan, date),
      lift,
      tennis: t ? { minutes: t.tennisMin ?? null, feel: t.tennisFeel ?? null } : null,
      level: lift ? (share >= 1 ? 4 : share >= 0.5 ? 3 : 2) : t ? 1 : 0,
      missed: false,
      future: date > today,
    };
  });
  const weeks = new Map();
  for (const d of days) {
    const ws = weekStart(d.date);
    if (!weeks.has(ws)) weeks.set(ws, []);
    weeks.get(ws).push(d);
  }
  for (const week of weeks.values()) {
    const past = week.filter((d) => d.date < today);
    const open = past.filter((d) => d.planned === 'lift' && !d.lift);
    const extra = week.filter((d) => d.date <= today && d.lift && d.planned !== 'lift').length;
    open.slice(0, Math.max(0, open.length - extra)).forEach((d) => { d.missed = true; });
  }
  return days;
}

/**
 * Weeks in a row with every planned lifting session done. A week that is still running never adds
 * to the run, and breaks it only once a planned session in it has been missed.
 */
export function fullWeekRun(sessions, plan, today) {
  let current = 0;
  let best = 0;
  let full = 0;
  for (let ws = weekStart(DATES.firstSession); ws <= today; ws = addDays(ws, 7)) {
    const end = addDays(ws, 6);
    const a = attendance(sessions, plan, ws, end, today);
    if (!a.planned && !a.done) continue;
    const ok = a.done >= a.planned;
    if (end > today) {
      if (!ok) current = 0;
      continue;
    }
    if (ok) { current++; full++; } else current = 0;
    best = Math.max(best, current);
  }
  return { current, best: Math.max(best, current), full };
}

/** Sessions, sets and tennis up to a date. */
export function trainingTotals(sessions, checkins, upTo) {
  const done = sessions.filter((s) => s.date <= upTo && isAttended(s));
  const played = checkins.filter((c) => c.date <= upTo && c.tennisDone);
  return {
    sessions: done.length,
    sets: done.reduce((a, s) => a + sessionSetCounts(s).done, 0),
    tennis: played.length,
    tennisMinutes: played.reduce((a, c) => a + (Number(c.tennisMin) || 0), 0),
  };
}

/** Averages over the days that have a value, in the `days` days ending on `asOf`. */
export function recentAverages(checkins, asOf, days = 7) {
  const from = addDays(asOf, -(days - 1));
  const rows = checkins.filter((c) => c.date >= from && c.date <= asOf);
  const avg = (key) => {
    const v = rows.filter((c) => c[key] != null && !Number.isNaN(Number(c[key]))).map((c) => Number(c[key]));
    return v.length ? { avg: mean(v), n: v.length } : null;
  };
  return {
    from,
    days,
    sleep: avg('sleep'),
    kcal: avg('kcal'),
    protein: avg('protein'),
    creatineDays: rows.filter((c) => c.creatine).length,
    painMax: Math.max(0, ...rows.flatMap((c) => JOINTS.map((j) => Number(c.pain?.[j]) || 0))),
  };
}

// ---------------------------------------------------------------- goals

/** Where a value sits against good / target / exceptional. */
export function goalStatus(key, value) {
  const g = GOALS[key];
  if (!g || value == null) return null;
  const v = key === 'ratio' ? round(value, 2) : value;
  if (g.dir === 'down') {
    if (v <= g.exceptional) return 'exceptional';
    if (v <= g.target) return 'target';
    if (v <= g.good) return 'good';
    return 'over the limit';
  }
  if (v >= g.exceptional) return 'exceptional';
  if (v >= g.target) return 'target';
  if (v >= g.good) return 'good';
  return 'below good';
}

/** Latest body numbers against baseline and goals. */
export function bodyStatus(data, asOf) {
  const m = [...data.measurements].filter((x) => x.date <= asOf).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1) || null;
  const latestOf = (key) => {
    const withKey = data.measurements.filter((x) => x.date <= asOf && x[key] != null).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1);
    return withKey ? { value: Number(withKey[key]), date: withKey.date } : null;
  };
  const w = rollingAvg(data.checkins, asOf);
  const waistEntry = data.waist.filter((x) => x.date <= asOf && x.avg != null).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1) || null;
  const waistNow = waistEntry ? waistWeek(data.waist.filter((x) => x.date <= asOf), weekStart(waistEntry.date)) : null;
  const shoulders = latestOf('shoulders');
  const sh = shoulders?.value ?? BASELINE.shoulders;
  const wa = waistNow ?? BASELINE.waist;
  const row = (key, label, unit, value, base, note) => ({
    key, label, unit, value, baseline: base, delta: value == null ? null : round(value - base, 2), status: goalStatus(key, value), goal: GOALS[key]?.text ?? null, note,
  });
  return {
    latestMeasurement: m,
    rows: [
      row('weight', 'Body weight', 'kg', w ? round(w.avg, 1) : null, BASELINE.weight, w ? '7-day average' : 'no weigh-ins in the last 7 days'),
      row('shoulders', 'Shoulders', 'cm', shoulders?.value ?? null, BASELINE.shoulders, shoulders ? fmt(shoulders.date, { dow: false }) : 'not measured yet'),
      row('waist', 'Waist', 'cm', waistNow, BASELINE.waist, waistEntry ? `week of ${fmt(weekStart(waistEntry.date), { dow: false })}` : 'not measured yet'),
      row('ratio', 'Shoulders ÷ waist', '', shoulders || waistNow != null ? round(sh / wa, 3) : null, round(BASELINE.shoulders / BASELINE.waist, 3),
        shoulders && waistNow != null ? '' : shoulders || waistNow != null ? 'uses the baseline for the missing value' : 'not measured yet'),
      ...['armFlexed', 'chest', 'armRelaxed', 'thigh', 'calf'].map((k) => {
        const v = latestOf(k);
        const labels = { armFlexed: 'Upper arm, flexed', chest: 'Chest', armRelaxed: 'Upper arm, relaxed', thigh: 'Thigh', calf: 'Calf' };
        return row(k, labels[k], 'cm', v?.value ?? null, BASELINE[k], v ? fmt(v.date, { dow: false }) : 'not measured yet');
      }),
    ],
  };
}

// ---------------------------------------------------------------- exercise status for the report

export function loadText(load, type) {
  if (type === 'bodyweight' || type === 'timed') return load ? `BW +${kg(load)} kg` : 'BW';
  if (type === 'vest_pullup') return `+${kg(load)} kg`;
  return `${kg(load)} kg`;
}

/**
 * "+10 kg × 15 @4, 12 @2, 11 @2": load, then the reps of each set with the reps left in reserve (RIR)
 * after "@" on every set that has one. Per-side sets read left/right ("20 kg × 10/10 @2, 9/9 @1"),
 * timed sets are in seconds. With rir: false the "@" parts are left out.
 */
export function entryText(h, { rir = true } = {}) {
  const { entry, sum } = h;
  const unit = entry.type === 'timed' ? ' s' : '';
  const one = (s) => (sum.perSide ? `${Number(s.repsL) || 0}/${Number(s.repsR) || 0}` : `${Number(s.reps) || 0}`) + unit + (rir && s.rir != null ? ` @${s.rir}` : '');
  if (sum.topLoad === sum.minLoad) return `${loadText(sum.topLoad, entry.type)} × ${sum.sets.map(one).join(', ')}`;
  return sum.sets.map((s) => `${loadText(Number(s.load) || 0, entry.type)} × ${one(s)}`).join(', ');
}

/**
 * First and last session of an exercise in a period and its status:
 * progressed / held / regressed against the first session of the period (or the session before
 * the period when it holds only one), overridden by stalled and capped.
 */
export function exerciseStatus(def, hist, from, to) {
  const inPeriod = hist.filter((h) => h.date >= from && h.date <= to);
  if (!inPeriod.length) return null;
  const prev = hist.filter((h) => h.date < from).at(-1) || null;
  const first = inPeriod[0];
  const last = inPeriod.at(-1);
  const base = inPeriod.length > 1 ? first : prev;
  const upToLast = hist.filter((h) => h.date <= last.date);
  const cmp = base ? compare(base.sum, last.sum) : null;
  let status = cmp == null ? 'first log' : cmp > 0 ? 'progressed' : cmp < 0 ? 'regressed' : 'held';
  if (base && last.sum.topLoad < base.sum.topLoad && last.sum.totalReps > base.sum.totalReps) status = 'lighter load, more reps';
  if (isCapped(def, upToLast)) status = 'capped';
  else if (isVestMaxed(def, upToLast)) status = 'capped (vest full)';
  else if (isStalled(upToLast)) status = cmp != null && cmp < 0 ? 'stalled, regressed' : 'stalled';
  return { prev, first, last, sessions: inPeriod.length, status };
}

// ---------------------------------------------------------------- all active flags

export function activeFlags(data, asOf, { painFrom } = {}) {
  const flags = [];
  const catalog = exerciseCatalog(data.plan, data.sessions);
  const weight = currentWeight(data.checkins, asOf);

  // bar limit
  for (const c of catalog.filter((x) => x.def.type === 'vest_pullup')) {
    const hist = exerciseHistory(data.sessions, c.id, { upTo: asOf });
    if (!hist.length || diffDays(asOf, hist.at(-1).date) > RECENT_DAYS) continue;
    const h = hint(c.def, hist, { weight: weight.avg });
    if (h.kind === 'bar-limit' || h.kind === 'over-limit') flags.push({ kind: 'bar-limit', text: `${c.label}: ${h.text}` });
  }

  // equipment
  const eq = equipmentFlags(catalog, data.sessions, asOf);
  if (eq.capped.length) flags.push({ kind: 'capped', text: `Capped at ${LIMITS.dbHeavy} kg (top of the range on all sets for 2 sessions): ${eq.capped.join(', ')}.` });
  if (eq.underRange.length) flags.push({ kind: 'under-range', text: `Below the rep range with ${LIMITS.dbHeavy} kg for 2 sessions: ${eq.underRange.join(', ')}. Review after the baseline weeks.` });
  if (eq.adjustable) {
    const why = [];
    if (eq.capped.length >= 2) why.push(`${eq.capped.length} dumbbell exercises are capped`);
    if (eq.underRange.length) why.push(`${eq.underRange.length === 1 ? '1 exercise stays' : `${eq.underRange.length} exercises stay`} below the rep range with ${LIMITS.dbHeavy} kg`);
    flags.push({ kind: 'adjustable', text: `Consider adjustable dumbbells (${why.join('; ')}).` });
  }
  if (eq.vestMaxed.length) flags.push({ kind: 'vest-maxed', text: `Vest maxed (${LIMITS.vestMax} kg at the top of the range for 2 sessions): ${eq.vestMaxed.join(', ')}.` });

  // stalls
  const stalled = [];
  for (const c of catalog) {
    const hist = exerciseHistory(data.sessions, c.id, { upTo: asOf });
    if (!hist.length || diffDays(asOf, hist.at(-1).date) > RECENT_DAYS) continue;
    if (isStalled(hist) && !isCapped(c.def, hist) && !isVestMaxed(c.def, hist)) stalled.push(c.label);
  }
  if (stalled.length) flags.push({ kind: 'stall', text: `Stalled (no increase in load or total reps across 3 sessions): ${stalled.join(', ')}.` });

  // deload
  const dl = deloadFlag(data.sessions, catalog, asOf, data.settings?.deloadWeeks || []);
  if (dl.suggest) {
    flags.push({ kind: 'deload', text: `Deload suggested: ${dl.exercises.length} exercises regressed in two consecutive weeks (${dl.exercises.join(', ')}). Half the sets for one week at RIR 3–4.` });
  }

  // waist
  const w = waistStatus(data.waist, asOf);
  if (w.avg != null && w.avg >= LIMITS.waistCut) flags.push({ kind: 'waist', text: `Waist ${w.avg.toFixed(1)} cm is at or over the 85.5 cm limit${w.cut ? ' for the second week running' : ''}.` });
  else if (w.hold) flags.push({ kind: 'waist', text: `Waist ${w.avg.toFixed(1)} cm has reached 85 cm: no calorie increases.` });

  // pain
  for (const p of painFlags(data.checkins, painFrom || addDays(asOf, -6), asOf)) {
    const days = p.dates.map((d) => fmt(d, { dow: false })).join(', ');
    flags.push({ kind: 'pain', text: `Pain ${p.max}/3 in the ${p.joint} (${days}): cut back the movements that cause it.` });
  }
  return flags;
}
