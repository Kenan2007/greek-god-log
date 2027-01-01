import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { makeSample, SCENARIOS, SAMPLE_TODAY } from './fixture.js';
import { buildReport, periodFor } from '../js/report.js';
import { exerciseStatus, exerciseHistory } from '../js/logic.js';
import { session, weekly, findEx } from './helpers.js';

describe('six-week fixture', () => {
  for (const [key, sc] of Object.entries(SCENARIOS)) {
    test(`scenario "${key}" gives "${sc.expect}"`, () => {
      const d = makeSample(key);
      const r = L.calorieRule({ ...d, asOf: SAMPLE_TODAY });
      assert.equal(r.code, sc.code);
      assert.equal(r.text, sc.expect);
    });
  }
  test('six full weeks of weigh-ins, sessions and waist readings', () => {
    const d = makeSample('keep');
    assert.equal(d.waist.length, 6);
    assert.equal(L.weeklyGain(d.checkins, SAMPLE_TODAY).gain, 0.15);
    const a = L.attendance(d.sessions, d.plan, '2027-01-01', SAMPLE_TODAY, SAMPLE_TODAY);
    assert.deepEqual([a.done, a.planned], [25, 26]); // one missed Thursday
  });
  test('the default scenario raises the bar limit, stall, cap, under-range, dumbbell and pain flags', () => {
    const kinds = L.activeFlags(makeSample('keep'), SAMPLE_TODAY).map((f) => f.kind);
    for (const k of ['bar-limit', 'capped', 'under-range', 'adjustable', 'stall', 'pain']) assert.ok(kinds.includes(k), `missing ${k}: ${kinds}`);
    assert.ok(!kinds.includes('deload'));
  });
  test('the worn-down scenario suggests a deload', () => {
    assert.ok(L.activeFlags(makeSample('deload'), SAMPLE_TODAY).some((f) => f.kind === 'deload'));
  });
  test('waist scenarios raise the waist flag', () => {
    assert.ok(L.activeFlags(makeSample('hold'), SAMPLE_TODAY).some((f) => f.kind === 'waist'));
    assert.ok(L.activeFlags(makeSample('cut200'), SAMPLE_TODAY).some((f) => /second week running/.test(f.text)));
  });
});

describe('report', () => {
  const d = makeSample('keep');
  const { from, to } = periodFor('last-week', SAMPLE_TODAY); // week 6, 8-14 February
  const md = buildReport(d, from, to, SAMPLE_TODAY);

  test('has every section', () => {
    for (const h of ['# Greek God Log report: week 6 (8–14 Feb 2027)', '## Sessions', '## Weight', '## Nutrition', '## Waist', '## Measurements', '## Exercises', '## Pull-up bar limit', '## Flags', '## Sleep', '## My notes']) {
      assert.ok(md.includes(h), `missing "${h}"`);
    }
  });
  test('sessions, tennis and attendance', () => {
    assert.match(md, /Lifting: 4 done of 4 planned \(100%\), 68 of 68 sets completed/);
    assert.match(md, /Tennis: 2 done of 2 planned/);
    assert.match(md, /Attendance year to date: 24 of 25/);
  });
  test('weight: weekly averages, weekly gain and the calorie rule', () => {
    assert.match(md, /\| Week 4 \| 25–31 Jan 2027 \| 77\.40 kg \| 7 \|/);
    assert.match(md, /\| Week 6 \| 8–14 Feb 2027 \| 77\.70 kg \| 7 \|/);
    assert.match(md, /Weekly gain: \+0\.15 kg per week/);
    assert.match(md, /Calorie rule: \*\*Keep calories\.\*\*/);
  });
  test('nutrition averages and adherence', () => {
    assert.match(md, /Calories: average 3,\d{3} kcal on 7 logged days \(target 3,420 kcal\)/);
    assert.match(md, /Protein: average 1\d\d g \(target 180 g\)/);
    assert.match(md, /Adherence: calories within 5% of target on 6 of 7 days \(86%\)/);
  });
  test('waist against both limits', () => {
    assert.match(md, /\| Week 6 \| 8–14 Feb 2027 \| 84\.5 cm \| under \(−0\.5 cm\) \| under \(−1\.0 cm\) \|/);
  });
  test('measurements with change from baseline and goal status', () => {
    assert.match(md, /\| Shoulders \| 123\.6 cm \(31 Jan\) \| 123\.0 cm \| \+0\.6 cm \| below good \| 125 \/ 126 \/ 127–128 cm \|/);
    assert.match(md, /\| Shoulders ÷ waist \| 1\.46 \| 1\.46 \|/);
  });
  test('exercise table with first and last load x reps, the RIR of every set and a status', () => {
    assert.match(md, /\| Weighted pull-up \| 3 Feb: \+11 kg × 6 @4, 6 @4, 5 @3, 5 @2 \| 10 Feb: \+11 kg × 10 @4, 10 @3, 10 @2, 10 @1 \| same session \| progressed \|/);
    assert.match(md, /\| One-arm vest row \(Wed\) \| 3 Feb: 20 kg × 14\/14 @4, 12\/12 @3, 11\/10 @2 \| 10 Feb: 20 kg × 14\/14 @3, 13\/13 @2, 12\/11 @1 \|/);
    assert.match(md, /\| Copenhagen plank \| 4 Feb: BW × 25\/25 s, 24\/23 s \|/); // no RIR on timed sets
    assert.doesNotMatch(md, /\(RIR \d\)/);
    // every row with rated sets carries the RIR of each set
    const rows = md.split('\n').filter((l) => /^\| .* \| (progressed|stalled|capped|held|regressed)/.test(l) && !/plank/i.test(l));
    assert.equal(rows.length, 21);
    for (const r of rows) for (const cell of r.split(' | ').slice(1, 3)) assert.match(cell, /^\d+ \w+: [^@]+ × (\d+(\/\d+)? @\d(, )?)+$/, cell);
    assert.match(md, /Each set reads reps @ reps left in reserve \(RIR\)/);
    assert.match(md, /\| Nordic curl \|.*\| stalled \|/);
    assert.match(md, /\| Weighted crunch \|.*\| capped \|/);
    assert.match(md, /One-arm vest row \(Wed\)/);
  });
  test('pull-up limit, flags, sleep and notes', () => {
    assert.match(md, /Current maximum vest load: \*\*11 kg\*\*\. 90 kg bar limit − 1 kg clothes − 77\.7 kg \(7-day average\) leaves 11\.3 kg\./);
    assert.match(md, /- Below the rep range with 10 kg for 2 sessions: Standing lateral raise \(Tue\)\. Review after the baseline weeks\./);
    assert.match(md, /- Consider adjustable dumbbells \(1 exercise stays below the rep range with 10 kg\)\./);
    assert.match(md, /Pain 2\/3 in the elbow/);
    assert.match(md, /Average 8\.\d h over 7 logged nights/);
    assert.match(md, /Wed 10 Feb, Weighted pull-up: Bar felt solid/);
    assert.match(md, /Thu 11 Feb, check-in: Elbow sore/);
  });
  test('monthly report compares first and last session in the period', () => {
    const feb = periodFor('this-month', SAMPLE_TODAY);
    const m = buildReport(d, feb.from, feb.to, SAMPLE_TODAY);
    assert.match(m, /# Greek God Log report: February 2027/);
    assert.match(m, /\| Weighted pull-up \| 27 Jan: \+10 kg × 10 @4, 10 @3, 10 @2, 10 @1 \| 3 Feb: \+11 kg × 6 @4, 6 @4, 5 @3, 5 @2 \| 10 Feb: \+11 kg × 10 @4, 10 @3, 10 @2, 10 @1 \| progressed \|/);
    assert.doesNotMatch(m, /\(RIR \d\)/);
  });
  test('an empty period still produces a complete report', () => {
    const empty = buildReport({ ...makeSample('keep'), sessions: [], checkins: [], waist: [], measurements: [] }, '2027-01-04', '2027-01-10', '2027-01-10');
    for (const h of ['## Sessions', '## Weight', '## Nutrition', '## Waist', '## Measurements', '## Exercises', '## Pull-up bar limit', '## Flags', '## Sleep', '## My notes']) assert.ok(empty.includes(h));
  });
  test('status: held, regressed, and stalled when it also dropped', () => {
    const def = findEx('tue-nordic');
    const st = (rows) => {
      const s = weekly('2027-01-05', 'tue-nordic', rows);
      const last = s.at(-1).date;
      return exerciseStatus(def, exerciseHistory(s, 'tue-nordic'), last, last).status;
    };
    assert.equal(st([[0, [4, 3]]]), 'first log');
    assert.equal(st([[0, [4, 3]], [0, [4, 3]]]), 'held');
    assert.equal(st([[0, [4, 3]], [0, [3, 3]]]), 'regressed');
    assert.equal(st([[0, [4, 3]], [0, [4, 4]]]), 'progressed');
    assert.equal(st([[0, [4, 4]], [0, [4, 4]], [0, [4, 3]]]), 'stalled, regressed');
  });
});
