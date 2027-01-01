// Test fixture (not part of the app): one pre-week Saturday, six full weeks (4 Jan - 14 Feb 2027) and two days of week 7.
// Deterministic, so the calorie suggestion for each scenario is known in advance.

import { addDays, dayKey, weekNumber, eachDay } from '../js/dates.js';
import { DEFAULT_PLAN, DEFAULT_TARGETS, DATES, clone } from '../js/seed.js';

export const SAMPLE_TODAY = '2027-02-17'; // a Wednesday in week 7
const LAST_DAY = '2027-02-16';

// week 6 average minus week 4 average is 2 x gain; waist is the weekly average for weeks 1-6
export const SCENARIOS = {
  keep: { label: 'On track', expect: 'Keep calories.', code: 'keep', w5: 77.5, w6: 77.7, waist: [84.2, 84.3, 84.3, 84.4, 84.4, 84.5] },
  add: { label: 'Gaining too slowly', expect: 'Add 100 kcal.', code: 'add', w5: 77.4, w6: 77.5, waist: [84.1, 84.1, 84.2, 84.2, 84.2, 84.2] },
  cut: { label: 'Gaining too fast', expect: 'Cut 100–150 kcal.', code: 'cut', w5: 77.7, w6: 78.0, waist: [84.2, 84.3, 84.4, 84.5, 84.6, 84.7] },
  hold: { label: 'Waist reaches 85 cm', expect: 'Hold calories.', code: 'waist-hold', w5: 77.4, w6: 77.5, waist: [84.3, 84.4, 84.5, 84.6, 84.8, 85.1] },
  cut200: { label: 'Waist 85.5 cm two weeks running', expect: 'Cut 200 kcal.', code: 'waist-cut', w5: 77.5, w6: 77.7, waist: [84.4, 84.7, 85.0, 85.3, 85.6, 85.7] },
  gate: { label: 'Eating off plan', expect: 'Eat the plan consistently first. No calorie change.', code: 'gate', w5: 77.4, w6: 77.5, waist: [84.2, 84.2, 84.3, 84.3, 84.3, 84.3], sloppy: true },
  deload: { label: 'Worn down, lifts dropping', expect: 'Keep calories.', code: 'keep', w5: 77.5, w6: 77.6, waist: [84.2, 84.3, 84.3, 84.4, 84.4, 84.4], wornDown: true },
};

const WEEK_AVG = [76.8, 77.1, 77.2, 77.4]; // weeks 1-4, the same in every scenario
const W_OFF = [0.2, -0.1, 0.3, -0.2, 0, -0.3, 0.1]; // sums to zero, so the weekly average is exact
const K_OFF = [-60, 40, 90, -110, 20, -30, 70];
const SLEEP = [8.25, 7.75, 8.5, 8, 7.5, 9, 8.5];
const r1 = (x) => Math.round(x * 10) / 10;

// handwritten progressions that trigger hints and flags; index = week number (0 = Saturday 2 January)
const SCRIPT = {
  // reaches the top of the range, adds 1 kg each time, then runs into the 90 kg bar limit
  'wed-pullup': {
    1: [9, [8, 7, 7, 6], 2], 2: [9, [10, 10, 10, 10], 1], 3: [10, [7, 6, 6, 5], 2],
    4: [10, [10, 10, 10, 10], 1], 5: [11, [6, 6, 5, 5], 2], 6: [11, [10, 10, 10, 10], 1],
  },
  // 10 kg stays below the 12-30 range on the later sets: "under-range" and "consider adjustable dumbbells"
  'tue-lateral': {
    1: [10, [10, 9, 8], 1], 2: [10, [11, 10, 9], 1], 3: [10, [12, 10, 9], 1], 4: [10, [12, 11, 10], 1],
    5: [10, [13, 11, 10], 1], 6: [10, [13, 12, 11], 1], 7: [10, [14, 12, 11], 1],
  },
  // 10 kg at the top of the range twice: capped
  'thu-crunch': { 1: [10, [14, 13, 12], 2], 3: [10, [17, 16, 15], 2], 4: [10, [19, 18, 18], 1], 5: [10, [20, 20, 20], 1], 6: [10, [20, 20, 20], 1] },
  // no change for weeks: stalled
  'tue-nordic': { 1: [0, [3, 3], 2], 2: [0, [4, 3], 2], 3: [0, [4, 3], 2], 4: [0, [4, 3], 2], 5: [0, [4, 3], 2], 6: [0, [4, 3], 2], 7: [0, [4, 3], 2] },
};
const START_LOAD = { 'wed-calf': 10 }; // the plan gives every other loaded exercise its starting load
const WORN_DOWN = ['tue-fed-pushup', 'tue-split-squat', 'wed-row', 'wed-curl'];
const NOTES = {
  '2027-02-10|wed-pullup': 'Bar felt solid. Last set was a grind.',
  '2027-02-02|tue-lateral': 'Form broke down after rep 10 on the last set.',
};

/** Slow, steady progress: one more rep on one set per session. */
function genericSets(ex, p, drop = 0) {
  const startBase = ex.type === 'timed' ? ex.repLo + 5 : ex.repLo + 2;
  const out = [];
  for (let i = 0; i < ex.sets; i++) {
    const gained = Math.floor((p * 2 + (ex.sets - 1 - i)) / ex.sets);
    const reps = Math.max(1, Math.min(ex.repHi, Math.max(ex.repLo, startBase - i) + gained) - drop);
    out.push(reps);
  }
  return out;
}

function buildSession(plan, date, scenario) {
  const dk = dayKey(date);
  const day = plan.days[dk];
  const wk = Math.max(0, weekNumber(date));
  return {
    id: `${date}_${dk}`,
    date,
    dayKey: dk,
    title: day.title,
    deload: false,
    finishedAt: `${date}T18:40:00`,
    exercises: day.exercises.map((ex) => {
      let load = ex.startLoad ?? START_LOAD[ex.id] ?? 0;
      let reps;
      let rir = wk % 2 ? 2 : 1;
      const script = SCRIPT[ex.id]?.[wk];
      if (script) [load, reps, rir] = script;
      else {
        const drop = scenario.wornDown && WORN_DOWN.includes(ex.id) && wk >= 5 ? wk - 4 : 0;
        reps = genericSets(ex, drop ? 4 : wk, drop);
      }
      return {
        exId: ex.id, name: ex.name, type: ex.type, muscle: ex.muscle, perSide: !!ex.perSide,
        repLo: ex.repLo, repHi: ex.repHi, rirLo: ex.rirLo, rirHi: ex.rirHi, rest: ex.rest,
        group: ex.group ?? null, setLabels: ex.setLabels ?? null,
        sets: reps.map((r, i) => ({
          load,
          ...(ex.perSide ? { repsL: r, repsR: i === reps.length - 1 && r > ex.repLo ? r - 1 : r } : { reps: r }),
          // RIR on every set: the earlier sets leave one rep more in reserve each, 4 stands for 4 or more
          rir: ex.rirLo != null ? Math.min(4, rir + (reps.length - 1 - i)) : null,
          done: true,
        })),
        note: NOTES[`${date}|${ex.id}`] ?? '',
      };
    }),
  };
}

export function makeSample(scenarioKey = 'keep') {
  const scenario = SCENARIOS[scenarioKey] || SCENARIOS.keep;
  const plan = clone(DEFAULT_PLAN);
  const weekAvg = [...WEEK_AVG, scenario.w5, scenario.w6];
  const checkins = [];
  const sessions = [];
  const waist = [];

  for (const date of eachDay(DATES.foodStart, LAST_DAY)) {
    const dk = dayKey(date);
    const wk = weekNumber(date);
    const d = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(dk);

    // ---- check-in
    let weight;
    if (wk < 1) weight = { '2027-01-01': 76.3, '2027-01-02': 76.5, '2027-01-03': 76.6 }[date];
    else if (wk > 6) weight = r1(scenario.w6 + 0.1 * (d + 1));
    else {
      const off = W_OFF[(d + wk) % 7];
      weight = off === 0 && (wk === 2 || wk === 5) ? null : r1(weekAvg[wk - 1] + off); // two skipped weigh-ins
    }
    let kcal = DEFAULT_TARGETS.kcal + K_OFF[(d + wk * 3) % 7];
    if (scenario.sloppy && ['tue', 'thu', 'sat'].includes(dk)) kcal = dk === 'sat' ? 3980 : 2890;
    if (date === '2027-01-30' || date === '2027-02-13') kcal = 3960; // two off-plan Saturdays
    if (date === '2027-02-05') kcal = null; // one day not logged
    const tennisDay = plan.days[dk].kind === 'tennis';
    const tennisDone = tennisDay && date !== '2027-01-15';
    const worn = scenario.wornDown && wk >= 5;
    const c = {
      date,
      weight,
      sleep: worn ? SLEEP[(d + wk) % 7] - 1.75 : SLEEP[(d + wk) % 7],
      kcal,
      protein: kcal == null ? null : 180 + [4, -6, 8, -3, 0, 6, -8][(d + wk) % 7],
      carbs: kcal == null ? null : Math.round((kcal - 1620) / 4),
      fat: kcal == null ? null : 100 + [2, -4, 5, 0, -3, 4, -2][(d + wk) % 7],
      creatine: date !== '2027-01-23',
      tennisDone,
      tennisMin: tennisDone ? plan.days[dk].minutes : null,
      tennisFeel: tennisDone ? (worn ? 'heavy' : ['good', 'normal', 'normal', 'good', 'heavy', 'normal'][wk % 6]) : null,
      pain: { elbow: 0, shoulder: 0, knee: 0, hamstring: 0 },
      note: '',
    };
    if (date === '2027-02-10' || date === '2027-02-11') c.pain.elbow = 2;
    if (date === '2027-02-12') c.pain.elbow = 1;
    if (date === '2027-02-11') c.note = 'Elbow sore after the pull-ups, eased by the evening.';
    if (date === '2027-02-06') c.note = 'Felt strong on Saturday, slept nine hours before.';
    checkins.push(c);

    // ---- lifting session (one missed: Thursday of week 2)
    if (plan.days[dk].kind === 'lift' && date >= DATES.firstSession && date !== '2027-01-14') {
      sessions.push(buildSession(plan, date, scenario));
    }

    // ---- waist, every Sunday of weeks 1-6
    if (dk === 'sun' && wk >= 1 && wk <= 6) {
      const avg = scenario.waist[wk - 1];
      waist.push({ date, readings: [r1(avg - 0.1), avg, r1(avg + 0.1)], avg });
    }
  }

  return {
    plan,
    targets: [{ from: DATES.foodStart, ...DEFAULT_TARGETS }],
    settings: { deloadWeeks: [] },
    sessions,
    checkins,
    waist,
    measurements: [{ date: '2027-01-31', shoulders: 123.6, chest: 104.5, armFlexed: 34.3, armRelaxed: 32.2, thigh: 57.4, calf: 39.1, photo: true }],
  };
}
