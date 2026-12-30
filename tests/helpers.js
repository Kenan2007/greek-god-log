import { DEFAULT_PLAN, DEFAULT_TARGETS, clone } from '../js/seed.js';
import { addDays, dayKey, eachDay } from '../js/dates.js';

export const plan = () => clone(DEFAULT_PLAN);
export const targets = () => [{ from: '2027-01-01', ...DEFAULT_TARGETS }];
export const findEx = (id) => Object.values(DEFAULT_PLAN.days).flatMap((d) => d.exercises).find((e) => e.id === id);

/** One session holding one exercise. reps: numbers, or [left, right] pairs for per-side exercises. */
export function session(date, exId, load, reps, rir = 2, extra = {}) {
  const ex = findEx(exId);
  return {
    id: `${date}_${dayKey(date)}`,
    date,
    dayKey: dayKey(date),
    title: 'test',
    deload: false,
    ...extra,
    exercises: [{
      exId, name: ex.name, type: ex.type, muscle: ex.muscle, perSide: !!ex.perSide, repLo: ex.repLo, repHi: ex.repHi,
      rirLo: ex.rirLo, rirHi: ex.rirHi, rest: ex.rest,
      sets: reps.map((r, i) => ({
        load: Array.isArray(load) ? load[i] : load,
        ...(ex.perSide ? { repsL: Array.isArray(r) ? r[0] : r, repsR: Array.isArray(r) ? r[1] : r } : { reps: r }),
        rir: i === reps.length - 1 ? rir : null,
        done: true,
      })),
      note: '',
    }],
  };
}

/** Weekly sessions of one exercise starting on `first`: rows are [load, reps, rir?]. */
export const weekly = (first, exId, rows) => rows.map(([load, reps, rir], i) => session(addDays(first, 7 * i), exId, load, reps, rir ?? 2));

/** A check-in on every day from..to with the same weight and calories. */
export function days(from, to, fields) {
  return eachDay(from, to).map((date) => ({ date, pain: { elbow: 0, shoulder: 0, knee: 0, hamstring: 0 }, ...(typeof fields === 'function' ? fields(date) : fields) }));
}
