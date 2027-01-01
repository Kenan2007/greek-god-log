import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PLAN, DATA_VERSION, LIMITS, DATES, migratePlan, clone } from '../js/seed.js';

const all = (plan) => Object.values(plan.days).flatMap((d) => d.exercises);
const find = (plan, id) => all(plan).find((e) => e.id === id);

/** The built-in plan as version 1 stored it: only the pull-up, the two rows and the weighted crunch had a starting load. */
function planV1() {
  const p = clone(DEFAULT_PLAN);
  const kept = { 'wed-pullup': 5, 'wed-row': 20, 'thu-crunch': 10, 'sat-row': 20 };
  for (const e of all(p)) {
    if (e.id in kept) e.startLoad = kept[e.id];
    else delete e.startLoad;
  }
  return p;
}

describe('the built-in plan', () => {
  test('starting loads: 10 kg for every dumbbell exercise and four vest exercises, pull-up 5, rows 20', () => {
    for (const e of all(DEFAULT_PLAN).filter((x) => x.type === 'dumbbell')) assert.equal(e.startLoad, 10, e.id);
    for (const id of ['tue-fed-pushup', 'tue-flat-pushup', 'tue-split-squat', 'sat-pushup']) assert.equal(find(DEFAULT_PLAN, id).startLoad, 10, id);
    assert.equal(find(DEFAULT_PLAN, 'wed-pullup').startLoad, 5);
    assert.equal(find(DEFAULT_PLAN, 'wed-row').startLoad, 20);
    assert.equal(find(DEFAULT_PLAN, 'sat-row').startLoad, 20);
  });
  test('vest steps and the end of the baseline weeks', () => {
    assert.equal(LIMITS.vestStep, 1);
    assert.equal(LIMITS.vestAdd, 2);
    assert.equal(LIMITS.pullupAdd, 1);
    assert.equal(LIMITS.dbLight, undefined);
    assert.equal(DATES.baselineEnd, '2027-01-17');
  });
});

describe('upgrading a stored plan', () => {
  test('a plan stored by version 1 gets the new starting loads', () => {
    const out = migratePlan(planV1(), 1);
    assert.deepEqual(out, DEFAULT_PLAN);
    assert.equal(find(out, 'wed-calf').startLoad, undefined); // never had one, still has none
  });
  test('the stored plan itself is not changed', () => {
    const before = planV1();
    const copy = clone(before);
    migratePlan(before, 1);
    assert.deepEqual(before, copy);
  });
  test('a starting load that was edited is kept', () => {
    const p = planV1();
    find(p, 'tue-fed-pushup').startLoad = 15;
    find(p, 'wed-curl').startLoad = 7;
    find(p, 'wed-pullup').startLoad = 8;
    find(p, 'sat-row').startLoad = 24;
    const out = migratePlan(p, 1);
    assert.equal(find(out, 'tue-fed-pushup').startLoad, 15);
    assert.equal(find(out, 'wed-curl').startLoad, 7);
    assert.equal(find(out, 'wed-pullup').startLoad, 8);
    assert.equal(find(out, 'sat-row').startLoad, 24);
    assert.equal(find(out, 'tue-flat-pushup').startLoad, 10); // untouched ones still move
  });
  test('everything else in an edited plan stays as it was', () => {
    const p = planV1();
    const lateral = find(p, 'tue-lateral');
    lateral.name = 'Cable lateral raise';
    lateral.sets = 5;
    lateral.repHi = 20;
    find(p, 'tue-triceps').type = 'bodyweight'; // no longer a dumbbell exercise: gets no load
    p.days.tue.exercises.push({ id: 'x-1', name: 'My own exercise', sets: 2, repLo: 8, repHi: 12, rirLo: 1, rirHi: 2, rest: 60, type: 'dumbbell', muscle: 'chest', perSide: false });
    p.days.mon.minutes = 75;
    const out = migratePlan(p, 1);
    assert.deepEqual({ ...find(out, 'tue-lateral'), startLoad: undefined }, { ...lateral, startLoad: undefined });
    assert.equal(find(out, 'tue-lateral').startLoad, 10);
    assert.equal(find(out, 'tue-triceps').startLoad, undefined);
    assert.deepEqual(find(out, 'x-1'), find(p, 'x-1'));
    assert.equal(out.days.mon.minutes, 75);
    assert.equal(all(out).length, all(p).length);
  });
  test('data that is already current is left alone, and upgrading twice changes nothing more', () => {
    const edited = planV1();
    assert.deepEqual(migratePlan(edited, DATA_VERSION), edited);
    const once = migratePlan(planV1(), 1);
    find(once, 'wed-curl').startLoad = 6; // edited after the upgrade
    assert.deepEqual(migratePlan(once, 1), once);
  });
});
