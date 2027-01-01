// Seed data from "Training Plan 2027": baseline, goals, nutrition targets, key dates and the plan.

export const DATES = {
  baseline: '2026-12-30',
  foodStart: '2027-01-01',
  firstSession: '2027-01-02',
  baselineEnd: '2027-01-17', // last day of the baseline weeks: vest loads are still being found
  firstDecision: '2027-01-31', // end of week 4
  review: '2027-02-21', // plan frozen until this day
  goal: '2027-12-31',
};

export const LIMITS = {
  bar: 90, // kg the pull-up bar may carry: body + clothes + vest
  clothes: 1, // kg added to the morning weight for training clothes
  vestMax: 30, // kg the vest holds
  vestStep: 1, // kg: the vest loads in 1 kg steps
  vestAdd: 2, // kg added on a vest exercise when every set reaches the top of the range
  pullupAdd: 1, // kg added on the weighted pull-up
  findAdd: 5, // kg added between sets while finding the load in the baseline weeks
  dbHeavy: 10, // the only dumbbells in use
  waistHold: 85,
  waistCut: 85.5,
};

export const BASELINE = {
  date: DATES.baseline,
  weight: 76.2,
  shoulders: 123,
  waist: 84,
  chest: 104,
  armFlexed: 34,
  armRelaxed: 32,
  thigh: 57,
  calf: 39,
};

export const MEASURE_FIELDS = [
  { key: 'shoulders', label: 'Shoulders' },
  { key: 'chest', label: 'Chest' },
  { key: 'armFlexed', label: 'Upper arm, flexed' },
  { key: 'armRelaxed', label: 'Upper arm, relaxed' },
  { key: 'thigh', label: 'Thigh' },
  { key: 'calf', label: 'Calf' },
];

// good / target / exceptional for 31 December 2027. dir "down" means lower is better.
export const GOALS = {
  weight: { label: 'Body weight', unit: 'kg', dir: 'up', good: 79, target: 81, exceptional: 84, text: '79 / 81–83 / 84 kg' },
  shoulders: { label: 'Shoulders', unit: 'cm', dir: 'up', good: 125, target: 126, exceptional: 127, text: '125 / 126 / 127–128 cm' },
  armFlexed: { label: 'Upper arm, flexed', unit: 'cm', dir: 'up', good: 35, target: 36, exceptional: 37, text: '35 / 36 / 37 cm' },
  waist: { label: 'Waist', unit: 'cm', dir: 'down', good: 85.5, target: 85, exceptional: 84, text: '≤85.5 / ≤85 / 84 cm' },
  ratio: { label: 'Shoulders ÷ waist', unit: '', dir: 'up', good: 1.47, target: 1.49, exceptional: 1.51, text: '1.47 / 1.49 / 1.51' },
};

export const DEFAULT_TARGETS = { kcal: 3420, protein: 180, carbs: 450, fat: 100, creatine: 5 };

export const MUSCLES = ['chest', 'back', 'legs', 'side delts', 'rear delts', 'biceps', 'triceps', 'abs'];
export const TYPES = [
  { key: 'vest', label: 'Vest' },
  { key: 'vest_pullup', label: 'Vest pull-up (bar limit)' },
  { key: 'dumbbell', label: 'Dumbbell' },
  { key: 'bodyweight', label: 'Bodyweight' },
  { key: 'timed', label: 'Timed (seconds)' },
];

const ex = (id, name, sets, repLo, repHi, rirLo, rirHi, rest, type, muscle, extra = {}) => ({
  id, name, sets, repLo, repHi, rirLo, rirHi, rest, type, muscle, perSide: false, ...extra,
});

const BAR_CUE = 'Locking ring clipped in. Jolt the bar hard before every set.';

export const DEFAULT_PLAN = {
  days: {
    mon: { kind: 'tennis', title: 'Tennis', minutes: 60, exercises: [] },
    tue: {
      kind: 'lift',
      title: 'Chest, legs, side delts, triceps',
      exercises: [
        ex('tue-fed-pushup', 'Feet-elevated deficit push-up', 4, 6, 10, 1, 2, 120, 'vest', 'chest', { startLoad: 10, cue: 'Dumbbells on a non-slip surface.' }),
        ex('tue-flat-pushup', 'Flat deficit push-up', 2, 8, 15, 1, 2, 120, 'vest', 'chest', { startLoad: 10, cue: 'Dumbbells on a non-slip surface.' }),
        ex('tue-split-squat', 'Bulgarian split squat', 3, 6, 12, 2, 2, 120, 'vest', 'legs', { perSide: true, startLoad: 10 }),
        ex('tue-nordic', 'Nordic curl', 2, 3, 6, 2, 2, 120, 'bodyweight', 'legs', { cue: 'Feet securely anchored.' }),
        ex('tue-lateral', 'Standing lateral raise', 3, 12, 30, 1, 2, 75, 'dumbbell', 'side delts', { startLoad: 10 }),
        ex('tue-triceps', 'One-arm overhead triceps extension', 3, 10, 20, 1, 2, 60, 'dumbbell', 'triceps', { perSide: true, startLoad: 10 }),
      ],
    },
    wed: {
      kind: 'lift',
      title: 'Back, biceps, rear delts, calves, abs',
      exercises: [
        ex('wed-pullup', 'Weighted pull-up', 4, 5, 10, 1, 2, 150, 'vest_pullup', 'back', { startLoad: 5, cue: BAR_CUE }),
        ex('wed-row', 'One-arm vest row', 3, 8, 15, 1, 2, 90, 'vest', 'back', { perSide: true, startLoad: 20 }),
        ex('wed-rear', 'Bent-over rear-delt raise', 3, 15, 25, 1, 2, 60, 'dumbbell', 'rear delts', { startLoad: 10 }),
        ex('wed-curl', 'Dumbbell curl, palms up', 3, 10, 25, 1, 2, 75, 'dumbbell', 'biceps', { startLoad: 10 }),
        ex('wed-calf', 'Single-leg calf raise', 3, 10, 20, 1, 2, 60, 'vest', 'legs', { perSide: true, cue: 'On a stair.' }),
        ex('wed-crunch', 'Floor reverse crunch', 3, 10, 20, 1, 2, 60, 'bodyweight', 'abs'),
      ],
    },
    thu: {
      kind: 'lift',
      title: 'Light delts and core',
      exercises: [
        ex('thu-lateral', 'Seated lateral raise', 3, 12, 25, 2, 3, 75, 'dumbbell', 'side delts', { startLoad: 10 }),
        ex('thu-crunch', 'Weighted crunch', 3, 10, 20, 1, 2, 60, 'dumbbell', 'abs', { startLoad: 10 }),
        ex('thu-plank', 'Copenhagen plank', 2, 15, 30, null, null, 60, 'timed', 'abs', { perSide: true, cue: 'Stop 5 s before you would fail.' }),
      ],
    },
    fri: { kind: 'tennis', title: 'Tennis', minutes: 90, exercises: [] },
    sat: {
      kind: 'lift',
      title: 'Upper-body specialization',
      exercises: [
        ex('sat-pullup', 'Bodyweight pull-up', 4, 6, 12, 1, 2, 120, 'bodyweight', 'back', { cue: BAR_CUE }),
        ex('sat-pushup', 'Feet-elevated push-up', 4, 8, 15, 1, 2, 120, 'vest', 'chest', { startLoad: 10 }),
        // Superset A: 3 rounds, 90 s after each round (the rest sits on the last exercise of the round)
        ex('sat-row', 'One-arm vest row', 3, 10, 15, 1, 2, 0, 'vest', 'back', { perSide: true, group: 'A', startLoad: 20 }),
        ex('sat-triceps', 'Lying dumbbell triceps extension', 3, 10, 20, 1, 2, 90, 'dumbbell', 'triceps', { group: 'A', startLoad: 10 }),
        // Superset B: 4 rounds, 75 s after each round
        ex('sat-lateral', 'Standing lateral raise', 4, 12, 30, 1, 2, 0, 'dumbbell', 'side delts', { group: 'B', startLoad: 10 }),
        ex('sat-curl', 'Curl', 4, 10, 25, 1, 2, 75, 'dumbbell', 'biceps', { group: 'B', startLoad: 10, setLabels: ['palms up', 'palms up', 'hammer grip', 'hammer grip'] }),
        ex('sat-rear', 'Bent-over rear-delt raise', 2, 15, 25, 1, 2, 60, 'dumbbell', 'rear delts', { startLoad: 10 }),
      ],
    },
    sun: { kind: 'rest', title: 'Rest', exercises: [] },
  },
};

export const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------------------------------------------------------------- upgrading a plan saved by an older version

/** Version of the stored data. 2 (1 January 2027): starting loads of 10 kg for the dumbbell exercises and four vest exercises. */
export const DATA_VERSION = 2;

// starting loads the built-in plan had in data version 1 (every other exercise had none)
const START_LOADS_V1 = { 'wed-pullup': 5, 'wed-row': 20, 'thu-crunch': 10, 'sat-row': 20 };

/**
 * Returns a copy of a stored plan brought up to the current data version.
 * A starting load is only changed where it is missing or still equals the old built-in value,
 * and only while the exercise still has the type the built-in plan gives it. Everything else is left as it is.
 */
export function migratePlan(plan, from = 1) {
  const out = clone(plan);
  if (from < 2) {
    const builtIn = new Map(Object.values(DEFAULT_PLAN.days).flatMap((d) => d.exercises).map((e) => [e.id, e]));
    for (const day of Object.values(out.days || {})) {
      for (const e of day.exercises || []) {
        const def = builtIn.get(e.id);
        if (!def || def.startLoad == null || e.type !== def.type) continue;
        if (e.startLoad == null || e.startLoad === START_LOADS_V1[e.id]) e.startLoad = def.startLoad;
      }
    }
  }
  return out;
}
