import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as D from '../js/dates.js';
import { plan, targets, findEx, session, weekly, days } from './helpers.js';

const hist = (sessions, id) => L.exerciseHistory(sessions, id);

describe('weeks', () => {
  test('week 1 is 4-10 January 2027, Monday to Sunday', () => {
    assert.equal(D.weekNumber('2027-01-04'), 1);
    assert.equal(D.weekNumber('2027-01-10'), 1);
    assert.equal(D.weekNumber('2027-01-11'), 2);
    assert.equal(D.weekNumber('2027-01-03'), 0);
    assert.equal(D.weekStart('2027-01-31'), '2027-01-25');
    assert.equal(D.weekNumber('2027-01-31'), 4);
    assert.equal(D.dayKey('2027-01-02'), 'sat');
    assert.equal(D.dayKey('2027-02-21'), 'sun');
  });
  test('a week counts as full on its Sunday', () => {
    assert.equal(L.latestFullWeek('2027-01-31'), '2027-01-25');
    assert.equal(L.latestFullWeek('2027-01-30'), '2027-01-18');
    assert.equal(L.latestFullWeek('2027-02-01'), '2027-01-25');
  });
});

describe('weekly gain', () => {
  test('(latest full week average - average two weeks earlier) / 2', () => {
    const c = [...days('2027-01-11', '2027-01-17', { weight: 77.0 }), ...days('2027-01-18', '2027-01-24', { weight: 79 }), ...days('2027-01-25', '2027-01-31', { weight: 77.3 })];
    const g = L.weeklyGain(c, '2027-01-31');
    assert.equal(g.week, '2027-01-25');
    assert.equal(g.refWeek, '2027-01-11');
    assert.equal(g.gain, 0.15);
  });
  test('uses weekly averages of the weigh-ins that exist', () => {
    const c = [
      { date: '2027-01-11', weight: 76.8 }, { date: '2027-01-13', weight: 77.2 }, // week 2 average 77.0
      { date: '2027-01-25', weight: 77.6 }, { date: '2027-01-28', weight: 77.2 }, { date: '2027-01-31', weight: 77.6 }, // week 4 average 77.4667
    ];
    assert.equal(L.weeklyGain(c, '2027-02-03').gain, 0.233);
  });
  test('null when a week has no weigh-ins', () => {
    const c = days('2027-01-25', '2027-01-31', { weight: 77.3 });
    assert.equal(L.weeklyGain(c, '2027-01-31').gain, null);
  });
  test('7-day rolling average', () => {
    const c = [{ date: '2027-01-05', weight: 76 }, { date: '2027-01-08', weight: 77 }, { date: '2027-01-11', weight: 78 }];
    assert.deepEqual(L.rollingAvg(c, '2027-01-11'), { avg: 77, n: 3 });
    assert.deepEqual(L.rollingAvg(c, '2027-01-12'), { avg: 77.5, n: 2 });
    assert.equal(L.rollingAvg(c, '2027-01-20'), null);
  });
});

describe('calorie rule', () => {
  // weeks 2..4 at the given averages, calories on target every day
  const data = (w2, w4, { waist = [], kcal = () => 3420, asOf = '2027-01-31' } = {}) => ({
    checkins: [
      ...days('2027-01-11', '2027-01-17', (d) => ({ weight: w2, kcal: kcal(d) })),
      ...days('2027-01-18', '2027-01-24', (d) => ({ weight: (w2 + w4) / 2, kcal: kcal(d) })),
      ...days('2027-01-25', '2027-01-31', (d) => ({ weight: w4, kcal: kcal(d) })),
    ],
    waist,
    targets: targets(),
    asOf,
  });
  const waist = (...avgs) => avgs.map((avg, i) => ({ date: D.addDays('2027-01-31', -7 * (avgs.length - 1 - i)), readings: [avg, avg, avg], avg }));

  test('no suggestion before the end of week 4', () => {
    const r = L.calorieRule(data(77, 77.3, { asOf: '2027-01-30' }));
    assert.equal(r.code, 'wait');
    assert.match(r.text, /No suggestion before 31 January/);
  });
  test('under 0.10 kg/week -> add 100 kcal', () => {
    const r = L.calorieRule(data(77, 77.1));
    assert.equal(r.gain.gain, 0.05);
    assert.equal(r.code, 'add');
    assert.equal(r.text, 'Add 100 kcal.');
  });
  test('0.10 to 0.20 kg/week -> keep, both ends included', () => {
    assert.equal(L.calorieRule(data(77, 77.2)).code, 'keep'); // exactly 0.10
    assert.equal(L.calorieRule(data(77, 77.3)).code, 'keep');
    assert.equal(L.calorieRule(data(77, 77.4)).code, 'keep'); // exactly 0.20
  });
  test('over 0.20 kg/week -> cut 100-150 kcal', () => {
    const r = L.calorieRule(data(77, 77.5));
    assert.equal(r.code, 'cut');
    assert.equal(r.text, 'Cut 100–150 kcal.');
  });
  test('losing weight -> add 100 kcal', () => {
    assert.equal(L.calorieRule(data(77, 76.8)).code, 'add');
  });
  test('waist override: weekly average at 85 cm -> hold calories, even when the weight rule says add', () => {
    const r = L.calorieRule(data(77, 77.1, { waist: waist(84.6, 85.0) }));
    assert.equal(r.code, 'waist-hold');
    assert.equal(r.text, 'Hold calories.');
    assert.equal(r.weightCode, 'add');
  });
  test('waist just under 85 cm does not override', () => {
    assert.equal(L.calorieRule(data(77, 77.1, { waist: waist(84.6, 84.9) })).code, 'add');
  });
  test('waist override: 85.5 cm in two consecutive weeks -> cut 200 kcal', () => {
    const r = L.calorieRule(data(77, 77.3, { waist: waist(85.5, 85.6) }));
    assert.equal(r.code, 'waist-cut');
    assert.equal(r.text, 'Cut 200 kcal.');
  });
  test('85.5 cm in one week only -> hold, not cut', () => {
    assert.equal(L.calorieRule(data(77, 77.3, { waist: waist(85.2, 85.6) })).code, 'waist-hold');
    // a gap week between two high readings is not "consecutive"
    const gap = [{ date: '2027-01-17', avg: 85.6 }, { date: '2027-01-31', avg: 85.6 }];
    assert.equal(L.calorieRule(data(77, 77.3, { waist: gap })).code, 'waist-hold');
  });
  test('the stored waist value is the average of three readings per week', () => {
    assert.equal(L.waistWeek([{ date: '2027-01-27', avg: 85.0 }, { date: '2027-01-31', avg: 85.4 }], '2027-01-25'), 85.2);
  });
  test('adherence gate: within 5% on fewer than 80% of days -> eat the plan first, no change', () => {
    // 5 of 21 days off plan -> 76%
    const off = new Set(['2027-01-12', '2027-01-16', '2027-01-20', '2027-01-23', '2027-01-30']);
    const r = L.calorieRule(data(77, 77.1, { kcal: (d) => (off.has(d) ? 3900 : 3420) }));
    assert.equal(r.code, 'gate');
    assert.match(r.text, /Eat the plan consistently first/);
    assert.equal(r.adherence.within, 16);
    assert.equal(r.adherence.days, 21);
  });
  test('adherence gate also blocks the waist cut', () => {
    const r = L.calorieRule(data(77, 77.3, { waist: waist(85.6, 85.7), kcal: (d) => (D.dow(d) < 3 ? 3000 : 3420) }));
    assert.equal(r.code, 'gate');
  });
  test('exactly 80% passes the gate (17 of 21 is 81%, 16 of 21 is 76%)', () => {
    const off = new Set(['2027-01-12', '2027-01-16', '2027-01-20', '2027-01-23']);
    assert.equal(L.calorieRule(data(77, 77.1, { kcal: (d) => (off.has(d) ? 3900 : 3420) })).code, 'add');
  });
  test('5% band: 3249 to 3591 kcal counts for a 3420 target, unlogged days do not', () => {
    const c = [{ date: '2027-01-11', kcal: 3249 }, { date: '2027-01-12', kcal: 3591 }, { date: '2027-01-13', kcal: 3248 }, { date: '2027-01-14', kcal: 3592 }, { date: '2027-01-15' }];
    assert.deepEqual(L.adherence(c, targets(), '2027-01-11', '2027-01-15'), { days: 5, logged: 4, within: 2, pct: 0.4 });
  });
  test('adherence follows a changed calorie target from its start date', () => {
    const t = [...targets(), { from: '2027-02-01', kcal: 3520, protein: 180, carbs: 475, fat: 100, creatine: 5 }];
    const c = [{ date: '2027-01-31', kcal: 3690 }, { date: '2027-02-01', kcal: 3690 }];
    assert.equal(L.adherence(c, t, '2027-01-31', '2027-02-01').within, 1);
  });
  test('missing weigh-ins give no weight suggestion', () => {
    const d = data(77, 77.3);
    d.checkins = d.checkins.map((c) => (c.date < '2027-01-18' ? { ...c, weight: null } : c));
    assert.equal(L.calorieRule(d).code, 'nodata');
  });
});

describe('pull-up bar limit', () => {
  test('7-day average + 1 kg clothes + vest <= 90 kg (table from the plan)', () => {
    // clothed weight -> maximum vest load
    for (const [clothed, max] of [[77, 12.5], [78, 10], [80, 10], [81, 7.5], [82.5, 7.5], [83, 5], [85, 5]]) {
      assert.equal(L.pullupMax(clothed - 1).usable, max, `clothed ${clothed} kg`);
    }
    assert.equal(L.pullupMax(77.7).raw, 11.3);
    assert.equal(L.pullupMax(95).usable, 0);
  });
  test('allowed loads', () => {
    assert.equal(L.pullupAllowed(79, 10), true);
    assert.equal(L.pullupAllowed(79.1, 10), false);
  });
  test('weight falls back to the last weigh-in, then the baseline', () => {
    assert.equal(L.currentWeight([], '2027-01-05').avg, 76.2);
    assert.equal(L.currentWeight([{ date: '2027-01-01', weight: 77 }], '2027-01-20').avg, 77);
    assert.equal(L.currentWeight([{ date: '2027-01-18', weight: 77 }, { date: '2027-01-20', weight: 78 }], '2027-01-20').avg, 77.5);
  });
  test('the hint adds 2.5 kg while the bar allows it', () => {
    const ex = findEx('wed-pullup');
    const h = L.hint(ex, hist([session('2027-01-06', 'wed-pullup', 5, [10, 10, 10, 10], 1)], 'wed-pullup'), { weight: 77 });
    assert.equal(h.kind, 'add-load');
    assert.deepEqual(h.suggest, { load: 7.5, reps: 5 });
  });
  test('when the limit blocks the increase the hint switches to reps, tempo, pause', () => {
    const ex = findEx('wed-pullup');
    const h = L.hint(ex, hist([session('2027-01-06', 'wed-pullup', 10, [10, 10, 10, 10], 1)], 'wed-pullup'), { weight: 77.7 });
    assert.equal(h.kind, 'bar-limit');
    assert.match(h.text, /reps up to 12–15, then 3-second lowering, then 2-second pause at the top/);
    assert.equal(h.suggest, undefined);
  });
  test('a load already over the limit asks to drop the vest', () => {
    const ex = findEx('wed-pullup');
    const h = L.hint(ex, hist([session('2027-01-06', 'wed-pullup', 10, [8, 7, 7, 6], 1)], 'wed-pullup'), { weight: 80 });
    assert.equal(h.kind, 'over-limit');
    assert.equal(h.suggest.load, 7.5);
  });
});

describe('hints', () => {
  test('first time', () => {
    assert.equal(L.hint(findEx('tue-fed-pushup'), []).kind, 'first');
  });
  test('vest: every set at the top at or under target RIR -> +2.5 kg and the bottom of the range', () => {
    const h = L.hint(findEx('tue-fed-pushup'), hist([session('2027-01-05', 'tue-fed-pushup', 10, [10, 10, 10, 10], 2)], 'tue-fed-pushup'));
    assert.equal(h.kind, 'add-load');
    assert.deepEqual(h.suggest, { load: 12.5, reps: 6 });
  });
  test('vest: one set short -> same load, beat last reps', () => {
    const h = L.hint(findEx('tue-fed-pushup'), hist([session('2027-01-05', 'tue-fed-pushup', 10, [10, 10, 10, 9], 1)], 'tue-fed-pushup'));
    assert.equal(h.kind, 'same');
    assert.match(h.text, /Same load, beat last reps/);
  });
  test('vest: top of the range but RIR above target -> same load', () => {
    const h = L.hint(findEx('tue-fed-pushup'), hist([session('2027-01-05', 'tue-fed-pushup', 10, [10, 10, 10, 10], 4)], 'tue-fed-pushup'));
    assert.equal(h.kind, 'same');
  });
  test('vest: a skipped set does not count as reaching the top', () => {
    const s = session('2027-01-05', 'tue-fed-pushup', 10, [10, 10, 10, 10], 1);
    s.exercises[0].sets[3].done = false;
    const h = L.hint(findEx('tue-fed-pushup'), hist([s], 'tue-fed-pushup'));
    assert.equal(h.kind, 'same');
  });
  test('vest, per side: the weaker side decides', () => {
    const top = L.hint(findEx('wed-row'), hist([session('2027-01-06', 'wed-row', 20, [15, 15, 15], 2)], 'wed-row'));
    assert.deepEqual(top.suggest, { load: 22.5, reps: 8 });
    const lagging = L.hint(findEx('wed-row'), hist([session('2027-01-06', 'wed-row', 20, [15, 15, [15, 14]], 2)], 'wed-row'));
    assert.equal(lagging.kind, 'same');
  });
  test('vest: full at 30 kg', () => {
    const h = L.hint(findEx('tue-flat-pushup'), hist([session('2027-01-05', 'tue-flat-pushup', 30, [15, 15], 1)], 'tue-flat-pushup'));
    assert.equal(h.kind, 'vest-max');
  });
  test('dumbbell: add reps first', () => {
    const h = L.hint(findEx('wed-curl'), hist([session('2027-01-06', 'wed-curl', 5, [20, 18, 16])], 'wed-curl'));
    assert.equal(h.kind, 'same');
    assert.match(h.text, /add reps first/);
  });
  test('dumbbell: every set at the top with 5 kg -> try 10 kg', () => {
    const h = L.hint(findEx('wed-curl'), hist([session('2027-01-06', 'wed-curl', 5, [25, 25, 25])], 'wed-curl'));
    assert.equal(h.kind, 'try-heavy');
    assert.equal(h.suggest.load, 10);
  });
  test('dumbbell: 10 kg below the range -> keep 5 kg', () => {
    const s = weekly('2027-01-06', 'wed-curl', [[5, [25, 25, 25]], [10, [9, 8, 7]]]);
    const h = L.hint(findEx('wed-curl'), hist(s, 'wed-curl'));
    assert.equal(h.kind, 'back-to-light');
    assert.equal(h.suggest.load, 5);
    // back at 5 kg and at the top again: do not bounce straight back to 10 kg
    const next = [...s, session('2027-01-20', 'wed-curl', 5, [25, 25, 25])];
    assert.equal(L.hint(findEx('wed-curl'), hist(next, 'wed-curl')).kind, 'keep-light');
  });
  test('dumbbell: 10 kg inside the range -> stay and add reps', () => {
    const h = L.hint(findEx('wed-curl'), hist([session('2027-01-06', 'wed-curl', 10, [12, 11, 10])], 'wed-curl'));
    assert.equal(h.kind, 'same');
    assert.match(h.text, /^10 kg/);
  });
  test('deload sessions are not used as "last time"', () => {
    const s = [session('2027-01-05', 'tue-fed-pushup', 10, [10, 10, 10, 10], 1), session('2027-01-12', 'tue-fed-pushup', 10, [6, 6], 4, { deload: true })];
    assert.equal(L.hint(findEx('tue-fed-pushup'), hist(s, 'tue-fed-pushup')).kind, 'add-load');
  });
});

describe('stall', () => {
  const stalled = (rows) => L.isStalled(hist(weekly('2027-01-05', 'tue-nordic', rows), 'tue-nordic'));
  test('no increase in load or total reps across 3 consecutive sessions', () => {
    assert.equal(stalled([[0, [4, 3]], [0, [4, 3]], [0, [4, 3]]]), true);
    assert.equal(stalled([[0, [4, 3]], [0, [3, 3]], [0, [4, 3]]]), true);
    assert.equal(stalled([[0, [4, 4]], [0, [4, 3]], [0, [3, 3]]]), true);
  });
  test('more total reps in either later session is not a stall', () => {
    assert.equal(stalled([[0, [4, 3]], [0, [4, 3]], [0, [4, 4]]]), false);
    assert.equal(stalled([[0, [4, 3]], [0, [5, 3]], [0, [4, 3]]]), false);
  });
  test('more load is not a stall even with fewer reps', () => {
    const s = weekly('2027-01-06', 'wed-row', [[20, [12, 12, 12]], [20, [12, 12, 12]], [22.5, [8, 8, 8]]]);
    assert.equal(L.isStalled(hist(s, 'wed-row')), false);
  });
  test('needs 3 sessions and only looks at the last 3', () => {
    assert.equal(stalled([[0, [4, 3]], [0, [4, 3]]]), false);
    assert.equal(stalled([[0, [3, 3]], [0, [4, 3]], [0, [4, 3]], [0, [4, 3]]]), true);
    assert.equal(stalled([[0, [4, 3]], [0, [4, 3]], [0, [4, 3]], [0, [5, 3]]]), false);
  });
});

describe('caps and equipment flags', () => {
  const capRows = [[10, [18, 17, 16]], [10, [20, 20, 20]], [10, [20, 20, 20]]];
  test('dumbbell at 10 kg at the top of the range on all sets for 2 sessions is capped', () => {
    const ex = findEx('thu-crunch');
    assert.equal(L.isCapped(ex, hist(weekly('2027-01-07', 'thu-crunch', capRows), 'thu-crunch')), true);
    assert.equal(L.isCapped(ex, hist(weekly('2027-01-07', 'thu-crunch', capRows.slice(0, 2)), 'thu-crunch')), false); // one session only
    assert.equal(L.isCapped(ex, hist(weekly('2027-01-07', 'thu-crunch', [[10, [20, 20, 20]], [10, [20, 20, 19]]]), 'thu-crunch')), false);
    assert.equal(L.isCapped(ex, hist(weekly('2027-01-07', 'thu-crunch', [[5, [20, 20, 20]], [5, [20, 20, 20]]]), 'thu-crunch')), false); // 5 kg is not capped
  });
  test('"Consider adjustable dumbbells" needs 2 capped exercises', () => {
    const one = weekly('2027-01-07', 'thu-crunch', capRows);
    const cat = L.exerciseCatalog(plan(), one);
    const f1 = L.equipmentFlags(cat, one, '2027-01-22');
    assert.deepEqual(f1.capped, ['Weighted crunch']);
    assert.equal(f1.adjustable, false);
    const two = [...one, ...weekly('2027-01-06', 'wed-curl', [[10, [25, 25, 25]], [10, [25, 25, 25]]])];
    const f2 = L.equipmentFlags(L.exerciseCatalog(plan(), two), two, '2027-01-22');
    assert.equal(f2.capped.length, 2);
    assert.equal(f2.adjustable, true);
  });
  test('lateral raise between dumbbells: top with 5 kg for 2 sessions, 10 kg below the range', () => {
    const ex = findEx('tue-lateral');
    const rows = [[5, [30, 30, 30]], [5, [30, 30, 30]], [10, [8, 7, 6]]];
    const s = weekly('2027-01-05', 'tue-lateral', rows);
    assert.equal(L.isLateralGap(ex, hist(s, 'tue-lateral')), true);
    const flags = L.equipmentFlags(L.exerciseCatalog(plan(), s), s, '2027-01-20');
    assert.equal(flags.adjustable, true);
    // 10 kg inside the range: no gap
    const ok = weekly('2027-01-05', 'tue-lateral', [[5, [30, 30, 30]], [5, [30, 30, 30]], [10, [14, 13, 12]]]);
    assert.equal(L.isLateralGap(ex, hist(ok, 'tue-lateral')), false);
    // 10 kg never tried: no gap
    assert.equal(L.isLateralGap(ex, hist(weekly('2027-01-05', 'tue-lateral', rows.slice(0, 2)), 'tue-lateral')), false);
    // only one top session with 5 kg
    assert.equal(L.isLateralGap(ex, hist(weekly('2027-01-05', 'tue-lateral', [[5, [30, 29, 28]], [5, [30, 30, 30]], [10, [8, 7, 6]]]), 'tue-lateral')), false);
  });
  test('"Vest maxed": 30 kg at the top of the range for 2 sessions', () => {
    const ex = findEx('tue-flat-pushup');
    assert.equal(L.isVestMaxed(ex, hist(weekly('2027-01-05', 'tue-flat-pushup', [[30, [15, 15]], [30, [15, 15]]]), 'tue-flat-pushup')), true);
    assert.equal(L.isVestMaxed(ex, hist(weekly('2027-01-05', 'tue-flat-pushup', [[27.5, [15, 15]], [30, [15, 15]]]), 'tue-flat-pushup')), false);
    assert.equal(L.isVestMaxed(ex, hist(weekly('2027-01-05', 'tue-flat-pushup', [[30, [15, 15]], [30, [15, 14]]]), 'tue-flat-pushup')), false);
  });
  test('flags list names them', () => {
    const s = [...weekly('2027-01-07', 'thu-crunch', capRows), ...weekly('2027-01-05', 'tue-flat-pushup', [[30, [15, 15]], [30, [15, 15]]])];
    const flags = L.activeFlags({ plan: plan(), sessions: s, checkins: [], waist: [], measurements: [], settings: {} }, '2027-01-22');
    assert.ok(flags.some((f) => f.kind === 'capped' && /Weighted crunch/.test(f.text)));
    assert.ok(flags.some((f) => f.kind === 'vest-maxed' && /Vest maxed/.test(f.text)));
    assert.ok(!flags.some((f) => f.kind === 'stall'), 'a capped exercise is not also reported as stalled');
  });
});

describe('deload flag', () => {
  const drop = (id, first) => weekly(first, id, [[10, [10, 10, 10, 10].slice(0, findEx(id).sets)], [10, [9, 9, 9, 9].slice(0, findEx(id).sets)], [10, [8, 8, 8, 8].slice(0, findEx(id).sets)]]);
  const three = [...drop('tue-fed-pushup', '2027-01-05'), ...drop('tue-flat-pushup', '2027-01-05'), ...drop('wed-calf', '2027-01-06')];
  test('3 exercises regressed in two consecutive weeks -> suggest a deload', () => {
    const f = L.deloadFlag(three, L.exerciseCatalog(plan(), three), '2027-01-21');
    assert.equal(f.suggest, true);
    assert.equal(f.exercises.length, 3);
    const flags = L.activeFlags({ plan: plan(), sessions: three, checkins: [], waist: [], measurements: [], settings: {} }, '2027-01-21');
    assert.match(flags.find((x) => x.kind === 'deload').text, /Half the sets for one week at RIR 3–4/);
  });
  test('2 exercises are not enough', () => {
    const two = three.filter((s) => s.exercises[0].exId !== 'wed-calf');
    assert.equal(L.deloadFlag(two, L.exerciseCatalog(plan(), two), '2027-01-21').suggest, false);
  });
  test('one bad week is not enough', () => {
    const s = three.filter((x) => x.date >= '2027-01-12');
    assert.equal(L.deloadFlag(s, L.exerciseCatalog(plan(), s), '2027-01-21').suggest, false);
  });
  test('no suggestion during a marked deload week, and it goes stale after a week off', () => {
    const cat = L.exerciseCatalog(plan(), three);
    assert.equal(L.deloadFlag(three, cat, '2027-01-21', ['2027-01-18']).suggest, false);
    assert.equal(L.deloadFlag(three, cat, '2027-02-03').suggest, false);
  });
});

describe('attendance', () => {
  test('lifting sessions done against planned, from the first session on 2 January', () => {
    const s = [session('2027-01-02', 'sat-pullup', 0, [8, 8, 8, 8]), session('2027-01-05', 'tue-nordic', 0, [3, 3]), session('2027-01-06', 'wed-row', 20, [10, 10, 10])];
    // planned by Thu 7 Jan (today, not trained yet): Sat 2, Tue 5, Wed 6
    assert.deepEqual(L.attendance(s, plan(), '2027-01-01', '2027-12-31', '2027-01-07'), { done: 3, planned: 3, pct: 1 });
    // a day later Thursday counts as missed
    const next = L.attendance(s, plan(), '2027-01-01', '2027-12-31', '2027-01-08');
    assert.equal(next.planned, 4);
    assert.equal(next.pct, 0.75);
  });
  test('a full year plans 208 lifting sessions, so 85% is 177', () => {
    const a = L.attendance([], plan(), '2027-01-04', '2028-01-02', '2028-06-01');
    assert.equal(a.planned, 208);
    assert.equal(Math.ceil(a.planned * 0.85), 177);
  });
  test('weekly sets per muscle', () => {
    const s = [session('2027-01-05', 'tue-nordic', 0, [3, 3]), session('2027-01-06', 'wed-calf', 10, [12, 12, 12])];
    const legs = L.weeklySets(s, plan(), '2027-01-04').find((m) => m.muscle === 'legs');
    assert.deepEqual(legs, { muscle: 'legs', done: 5, planned: 8 });
    const total = L.weeklySets([], plan(), '2027-01-04').reduce((a, m) => a + m.planned, 0);
    assert.equal(total, 68);
  });
});

describe('pain and goals', () => {
  test('pain of 2 or more is flagged with the advice', () => {
    const c = days('2027-01-04', '2027-01-06', (d) => ({ pain: { elbow: d === '2027-01-05' ? 2 : 1, shoulder: 0, knee: 0, hamstring: 0 } }));
    assert.deepEqual(L.painFlags(c, '2027-01-04', '2027-01-06'), [{ joint: 'elbow', max: 2, dates: ['2027-01-05'] }]);
    const flags = L.activeFlags({ plan: plan(), sessions: [], checkins: c, waist: [], measurements: [], settings: {} }, '2027-01-06');
    assert.match(flags.find((f) => f.kind === 'pain').text, /cut back the movements that cause it/);
  });
  test('goal status against good / target / exceptional', () => {
    assert.equal(L.goalStatus('weight', 78.9), 'below good');
    assert.equal(L.goalStatus('weight', 79), 'good');
    assert.equal(L.goalStatus('weight', 82), 'target');
    assert.equal(L.goalStatus('weight', 84), 'exceptional');
    assert.equal(L.goalStatus('waist', 85.6), 'over the limit');
    assert.equal(L.goalStatus('waist', 85.5), 'good');
    assert.equal(L.goalStatus('waist', 85), 'target');
    assert.equal(L.goalStatus('waist', 84), 'exceptional');
    assert.equal(L.goalStatus('ratio', 123 / 84), 'below good');
    assert.equal(L.goalStatus('ratio', 1.49), 'target');
    assert.equal(L.goalStatus('shoulders', 127.5), 'exceptional');
  });
});

describe('training calendar', () => {
  const full = (date) => session(date, 'tue-flat-pushup', 20, [10, 10, 10, 10]);
  const part = (date, done) => {
    const s = session(date, 'tue-flat-pushup', 20, [10, 10, 10, 10]);
    s.exercises[0].sets.forEach((x, i) => { x.done = i < done; });
    return s;
  };
  test('levels: tennis 1, under half 2, half or more 3, every set 4', () => {
    const data = {
      plan: plan(),
      sessions: [full('2027-01-05'), part('2027-01-06', 1), part('2027-01-07', 2)],
      checkins: days('2027-01-04', '2027-01-04', { tennisDone: true, tennisMin: 60 }),
    };
    const cal = L.trainingCalendar(data, '2027-01-04', '2027-01-10', '2027-01-08');
    assert.deepEqual(cal.map((d) => d.level), [1, 4, 2, 3, 0, 0, 0]);
    assert.equal(cal[0].tennis.minutes, 60);
    assert.equal(cal[1].lift.done, 4);
    assert.equal(cal[6].future, true);
  });
  test('a planned lifting day that passed without a session is missed, today is not', () => {
    const data = { plan: plan(), sessions: [full('2027-01-05')], checkins: [] };
    const cal = L.trainingCalendar(data, '2027-01-04', '2027-01-10', '2027-01-07');
    const missed = cal.filter((d) => d.missed).map((d) => d.date);
    assert.deepEqual(missed, ['2027-01-06']);
  });
  test('a session moved to another day of the week is not a miss', () => {
    const moved = { ...full('2027-01-08'), id: '2027-01-08_thu', dayKey: 'thu' };
    const data = { plan: plan(), sessions: [full('2027-01-05'), full('2027-01-06'), moved, full('2027-01-09')], checkins: [] };
    const cal = L.trainingCalendar(data, '2027-01-04', '2027-01-10', '2027-01-10');
    assert.equal(cal.filter((d) => d.missed).length, 0);
  });
  test('nothing is planned or missed before the first session on 2 January 2027', () => {
    assert.equal(L.plannedKind(plan(), '2026-12-29'), 'rest');
    assert.equal(L.plannedKind(plan(), '2027-01-01'), 'tennis');
    assert.equal(L.plannedKind(plan(), '2027-01-02'), 'lift');
    const cal = L.trainingCalendar({ plan: plan(), sessions: [], checkins: [] }, '2026-12-28', '2027-01-03', '2027-01-03');
    assert.deepEqual(cal.filter((d) => d.missed).map((d) => d.date), ['2027-01-02']);
  });
});

describe('full weeks in a row', () => {
  const liftDays = (ws) => [1, 2, 3, 5].map((n) => D.addDays(ws, n));
  const week = (ws, skip = []) => liftDays(ws).filter((d) => !skip.includes(d)).map((d) => session(d, 'tue-flat-pushup', 20, [10, 10, 10, 10]));
  test('counts finished weeks with every planned session done', () => {
    const sessions = [session('2027-01-02', 'tue-flat-pushup', 20, [10]), ...week('2027-01-04'), ...week('2027-01-11', ['2027-01-14']), ...week('2027-01-18'), ...week('2027-01-25')];
    assert.deepEqual(L.fullWeekRun(sessions, plan(), '2027-01-31'), { current: 2, best: 2, full: 4 });
  });
  test('the running week does not add to the run and breaks it only after a miss', () => {
    const sessions = [...week('2027-01-04'), ...week('2027-01-11'), session('2027-01-19', 'tue-flat-pushup', 20, [10])];
    assert.equal(L.fullWeekRun(sessions, plan(), '2027-01-20').current, 2);
    assert.equal(L.fullWeekRun(sessions, plan(), '2027-01-21').current, 0);
    assert.equal(L.fullWeekRun(sessions, plan(), '2027-01-21').best, 2);
  });
  test('an empty log has no run', () => {
    assert.deepEqual(L.fullWeekRun([], plan(), '2026-12-30'), { current: 0, best: 0, full: 0 });
  });
});

describe('dashboard numbers', () => {
  test('totals count attended sessions, done sets and tennis minutes', () => {
    const sessions = [session('2027-01-05', 'tue-flat-pushup', 20, [10, 10, 10]), session('2027-01-06', 'tue-nordic', 0, [5, 5])];
    sessions[1].exercises[0].sets[1].done = false;
    const checkins = days('2027-01-04', '2027-01-08', (d) => ({ tennisDone: d === '2027-01-04' || d === '2027-01-08', tennisMin: d === '2027-01-08' ? 90 : 60 }));
    assert.deepEqual(L.trainingTotals(sessions, checkins, '2027-01-07'), { sessions: 2, sets: 4, tennis: 1, tennisMinutes: 60 });
  });
  test('recent averages use only the days that have a value', () => {
    const checkins = days('2027-01-04', '2027-01-10', (d) => ({ sleep: d <= '2027-01-06' ? 8 : null, kcal: 3400, protein: 180, creatine: d !== '2027-01-10' }));
    const r = L.recentAverages(checkins, '2027-01-10');
    assert.equal(r.sleep.avg, 8);
    assert.equal(r.sleep.n, 3);
    assert.equal(r.kcal.avg, 3400);
    assert.equal(r.creatineDays, 6);
    assert.equal(r.painMax, 0);
  });
});
