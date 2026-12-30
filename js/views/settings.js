// Settings: plan editor, nutrition targets, deload week, backup, CSV export, the sample-data switch and a clean start.

import { S, today, savePlan, saveTargets, saveSettings, exportBackup, importBackup, readBackup, lastBackup, setSample, setSimDate, eraseAll } from '../state.js';
import * as L from '../logic.js';
import * as D from '../dates.js';
import { $, esc, num, toast, confirmDialog, saveFile } from '../ui.js';
import { DATES, MUSCLES, TYPES, clone } from '../seed.js';
import { SCENARIOS, SAMPLE_TODAY } from '../sample.js';

const V = { mode: 'main', draft: null, open: new Set() };
let rootEl = null;

const frozen = () => today() < DATES.review;
const resetAll = () => document.dispatchEvent(new Event('ggl:reset'));
const int = (x) => Number(x).toLocaleString('en-US');

const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const counts = () => `${n(S.sessions.length, 'session', 'sessions')}, ${n(S.checkins.length, 'check-in', 'check-ins')}, ${n(S.waist.length, 'waist reading', 'waist readings')} and ${n(S.measurements.length, 'monthly measurement', 'monthly measurements')}`;

// ---------------------------------------------------------------- main screen

function planSummary() {
  const days = Object.values(S.plan.days);
  const lifts = days.filter((d) => d.kind === 'lift');
  const sets = lifts.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.sets, 0), 0);
  return `${lifts.length} lifting sessions and ${days.filter((d) => d.kind === 'tennis').length} tennis sessions a week, ${sets} sets.`;
}

function mainHTML() {
  const now = today();
  const t = L.targetFor(S.targets, now);
  const ws = D.weekStart(now);
  const deload = (S.settings.deloadWeeks || []).includes(ws);
  const backup = lastBackup();

  return `
    <header class="screen-head"><h1>Settings</h1></header>

    <section class="card">
      <h2>Training plan</h2>
      ${frozen() ? '<p class="banner">Plan frozen until 21 Feb 2027</p>' : ''}
      <p class="fine">${planSummary()} Editing the plan never changes sessions that are already logged.</p>
      <button type="button" class="btn" data-act="edit-plan">Edit plan</button>
    </section>

    <section class="card">
      <h2>Nutrition targets</h2>
      <div class="fields two">
        ${[['kcal', 'Calories', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbohydrate', 'g'], ['fat', 'Fat', 'g'], ['creatine', 'Creatine', 'g']].map(([k, label, unit]) => `
          <label class="field"><span class="field-label">${label}</span><span class="field-input"><input data-target="${k}" inputmode="decimal" value="${t[k]}" autocomplete="off"><span class="unit">${unit}</span></span></label>`).join('')}
        <label class="field"><span class="field-label">Applies from</span><span class="field-input"><input type="date" id="target-from" value="${now}"></span></label>
      </div>
      <p class="fine">Earlier days keep the target they had.</p>
      <button type="button" class="btn" data-act="save-targets">Save targets</button>
      ${S.targets.length > 1 ? `<ul class="history is-plain">
        ${[...S.targets].sort((a, b) => (a.from < b.from ? 1 : -1)).map((x) => `<li><div><strong>From ${D.fmt(x.from, { dow: false, year: true })}</strong>
          <p class="fine">${int(x.kcal)} kcal, protein ${x.protein} g, carbohydrate ${x.carbs} g, fat ${x.fat} g, creatine ${x.creatine} g</p></div>
          <button type="button" class="link is-danger" data-act="del-target" data-from="${x.from}">Delete</button></li>`).join('')}
      </ul>` : ''}
    </section>

    <section class="card">
      <h2>Deload week</h2>
      <label class="check"><input type="checkbox" id="deload"${deload ? ' checked' : ''}><span>Deload this week (${D.weekLabel(ws).toLowerCase()}, ${D.fmtRange(ws, D.addDays(ws, 6))})</span></label>
      <p class="fine">Sessions started this week get half the sets at RIR 3–4.</p>
    </section>

    <section class="card">
      <h2>Backup</h2>
      <p class="fine">Phone browsers can clear stored data, so export a backup every week or two. ${backup ? `Last export ${D.fmt(backup.slice(0, 10), { year: true })}.` : 'No backup exported yet.'}</p>
      <p class="fine">In the log now: ${counts()}.</p>
      <button type="button" class="btn primary" data-act="export">Export backup</button>
      <button type="button" class="btn" data-act="import">Import backup</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <button type="button" class="btn" data-act="csv">Export all sets as CSV</button>
    </section>

    <section class="card">
      <h2>Sample data</h2>
      <label class="check"><input type="checkbox" id="sample"${S.sample ? ' checked' : ''}><span>Load 6 weeks of fake data</span></label>
      <p class="fine">For trying things out. Your own log is not touched and comes back when you switch this off.</p>
      ${S.sample ? `
        <label class="field"><span class="field-label">Scenario</span><span class="field-input"><select id="scenario">
          ${Object.entries(SCENARIOS).map(([k, sc]) => `<option value="${k}"${k === S.scenario ? ' selected' : ''}>${esc(sc.label)}</option>`).join('')}
        </select></span><span class="field-hint">Calorie rule should say: ${esc(SCENARIOS[S.scenario].expect)}</span></label>
        <label class="field"><span class="field-label">Pretend today is</span><span class="field-input"><input type="date" id="simdate" value="${S.simDate}"></span>
          <span class="field-hint">The fake data runs from 1 January to 16 February 2027.</span></label>
        <button type="button" class="btn" data-act="regen">Reset the sample data</button>` : ''}
    </section>

    ${S.sample ? '' : `<section class="card">
      <h2>Start fresh</h2>
      <p class="fine">Removes every session, check-in, waist reading and measurement from this device and puts the built-in plan and targets back.</p>
      <button type="button" class="btn quiet-danger" data-act="erase">Erase everything</button>
    </section>`}

    <p class="fine about">Greek God Log 1.1. Data stays on this device. Weeks run Monday to Sunday; week 1 is 4–10 January 2027.</p>`;
}

// ---------------------------------------------------------------- plan editor

const DAY_KINDS = [['lift', 'Lifting'], ['tennis', 'Tennis'], ['rest', 'Rest']];

const summaryHTML = (e) => `<span>${esc(e.name || 'New exercise')}</span><small>${e.sets ?? '?'} × ${e.repLo ?? '?'}–${e.repHi ?? '?'}${e.type === 'timed' ? ' s' : ''}${e.perSide ? ' per side' : ''}${e.group ? `, superset ${esc(e.group)}` : ''}</small>`;

function exFormHTML(dk, i, e) {
  const f = (name, label, value, mode = 'numeric', cls = '') => `<label class="field ${cls}"><span class="field-label">${label}</span><span class="field-input"><input data-day="${dk}" data-ex="${i}" data-f="${name}" inputmode="${mode}" value="${esc(value ?? '')}" autocomplete="off"></span></label>`;
  const key = `${dk}:${e.id}`;
  return `<details class="plan-ex"${V.open.has(key) ? ' open' : ''} data-key="${key}">
    <summary>${summaryHTML(e)}</summary>
    ${f('name', 'Name', e.name, 'text')}
    <div class="fields three">
      ${f('sets', 'Sets', e.sets)}${f('repLo', e.type === 'timed' ? 'Seconds from' : 'Reps from', e.repLo)}${f('repHi', 'to', e.repHi)}
      ${f('rirLo', 'RIR from', e.rirLo)}${f('rirHi', 'to', e.rirHi)}${f('rest', 'Rest, s', e.rest)}
    </div>
    <div class="fields two">
      <label class="field"><span class="field-label">Type</span><span class="field-input"><select data-day="${dk}" data-ex="${i}" data-f="type">${TYPES.map((t) => `<option value="${t.key}"${t.key === e.type ? ' selected' : ''}>${t.label}</option>`).join('')}</select></span></label>
      <label class="field"><span class="field-label">Primary muscle</span><span class="field-input"><select data-day="${dk}" data-ex="${i}" data-f="muscle">${[...new Set([...MUSCLES, e.muscle])].map((m) => `<option${m === e.muscle ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></span></label>
      <label class="field"><span class="field-label">Superset</span><span class="field-input"><select data-day="${dk}" data-ex="${i}" data-f="group">${['', 'A', 'B', 'C'].map((g) => `<option value="${g}"${(e.group || '') === g ? ' selected' : ''}>${g ? `Superset ${g}` : 'None'}</option>`).join('')}</select></span></label>
      <label class="check"><input type="checkbox" data-day="${dk}" data-ex="${i}" data-f="perSide"${e.perSide ? ' checked' : ''}><span>Per side: log left and right</span></label>
    </div>
    <p class="fine">In a superset, put the rest on the last exercise of the round and 0 on the others.</p>
    <div class="row-actions">
      <button type="button" class="link" data-act="up" data-day="${dk}" data-ex="${i}">Move up</button>
      <button type="button" class="link" data-act="down" data-day="${dk}" data-ex="${i}">Move down</button>
      <button type="button" class="link is-danger" data-act="remove" data-day="${dk}" data-ex="${i}">Remove</button>
    </div>
  </details>`;
}

function planHTML() {
  return `
    <header class="screen-head">
      <button type="button" class="chip" data-act="discard">‹ Settings</button>
      <h1>Edit plan</h1>
      ${frozen() ? '<p class="banner">Plan frozen until 21 Feb 2027. Until the review it changes only for pain, a safety problem or the calorie rules.</p>' : ''}
      <p class="fine">Sessions already logged keep the exercises, ranges and numbers they were logged with.</p>
    </header>
    ${D.DAY_KEYS.map((dk, di) => {
      const day = V.draft.days[dk];
      return `<section class="card plan-day">
        <h2>${D.DAY_NAMES[di]}</h2>
        <div class="fields two">
          <label class="field"><span class="field-label">Day</span><span class="field-input"><select data-day="${dk}" data-dayf="kind">${DAY_KINDS.map(([k, label]) => `<option value="${k}"${k === day.kind ? ' selected' : ''}>${label}</option>`).join('')}</select></span></label>
          ${day.kind === 'tennis' ? `<label class="field"><span class="field-label">Minutes</span><span class="field-input"><input data-day="${dk}" data-dayf="minutes" inputmode="numeric" value="${day.minutes ?? 60}"></span></label>` : ''}
        </div>
        ${day.kind === 'lift' ? `
          <label class="field"><span class="field-label">Session name</span><span class="field-input"><input data-day="${dk}" data-dayf="title" value="${esc(day.title)}" autocomplete="off"></span></label>
          ${day.exercises.map((e, i) => exFormHTML(dk, i, e)).join('')}
          <button type="button" class="btn" data-act="add-ex" data-day="${dk}">Add an exercise</button>` : ''}
      </section>`;
    }).join('')}
    <div class="sticky-actions">
      <button type="button" class="btn primary" data-act="save-plan">Save plan</button>
      <button type="button" class="btn" data-act="discard">Discard</button>
    </div>`;
}

function validatePlan(plan) {
  for (const [dk, day] of Object.entries(plan.days)) {
    const name = D.DAY_NAMES[D.DAY_KEYS.indexOf(dk)];
    if (day.kind === 'lift' && !day.title?.trim()) return `${name} needs a session name.`;
    if (day.kind !== 'lift') continue;
    if (!day.exercises.length) return `${name} is a lifting day without exercises. Add one or set the day to rest.`;
    for (const e of day.exercises) {
      const who = `${name}, ${e.name || 'unnamed exercise'}`;
      if (!e.name?.trim()) return `${name}: an exercise has no name.`;
      if (!(e.sets >= 1)) return `${who}: sets must be 1 or more.`;
      if (!(e.repLo >= 1) || !(e.repHi >= e.repLo)) return `${who}: the range must run from low to high.`;
      if ((e.rirLo == null) !== (e.rirHi == null) || (e.rirLo != null && e.rirHi < e.rirLo)) return `${who}: fill in both RIR values, low then high, or leave both empty.`;
      if (!(e.rest >= 0)) return `${who}: rest must be 0 seconds or more.`;
    }
  }
  return null;
}

// ---------------------------------------------------------------- exports

function csvText() {
  const cols = ['date', 'week', 'day', 'session', 'exercise_id', 'exercise', 'muscle', 'type', 'set', 'load_kg', 'reps', 'reps_left', 'reps_right', 'unit', 'rir', 'deload', 'note'];
  const q = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = [cols.join(',')];
  for (const s of S.sessions) {
    for (const e of s.exercises) {
      e.sets.forEach((x, i) => {
        if (!x.done) return;
        rows.push([s.date, D.weekNumber(s.date), s.dayKey, s.title, e.exId, e.name, e.muscle, e.type, i + 1, Number(x.load) || 0,
          e.perSide ? '' : x.reps, e.perSide ? x.repsL : '', e.perSide ? x.repsR : '', e.type === 'timed' ? 'seconds' : 'reps', x.rir, s.deload ? 1 : 0, e.note].map(q).join(','));
      });
    }
  }
  return `${rows.join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------- render and events

export function render(root) {
  rootEl = root;
  root.innerHTML = V.mode === 'plan' ? planHTML() : mainHTML();
}

function rememberOpen() {
  V.open = new Set([...rootEl.querySelectorAll('details.plan-ex[open]')].map((d) => d.dataset.key));
}

async function onClick(ev) {
  const act = ev.target.closest('[data-act]');
  if (!act) return;
  const a = act.dataset.act;
  const dk = act.dataset.day;
  const i = Number(act.dataset.ex);

  if (a === 'edit-plan') { V.mode = 'plan'; V.draft = clone(S.plan); V.open = new Set(); render(rootEl); return window.scrollTo({ top: 0 }); }
  if (a === 'discard') { V.mode = 'main'; V.draft = null; render(rootEl); return window.scrollTo({ top: 0 }); }
  if (a === 'save-plan') {
    const problem = validatePlan(V.draft);
    if (problem) return toast(problem);
    if (frozen()) {
      const ok = await confirmDialog({
        title: 'Plan frozen until 21 Feb 2027',
        body: 'Until the review the plan changes only for pain, a safety problem or the calorie rules. Sessions already logged stay as they are. Save this change?',
        ok: 'Save plan',
      });
      if (!ok) return;
    }
    await savePlan(clone(V.draft));
    V.mode = 'main'; V.draft = null;
    resetAll();
    toast('Plan saved. It applies from the next session you start.');
    render(rootEl);
    return window.scrollTo({ top: 0 });
  }
  if (['add-ex', 'up', 'down', 'remove'].includes(a)) {
    rememberOpen();
    const list = V.draft.days[dk].exercises;
    if (a === 'add-ex') {
      const id = `x-${Date.now().toString(36)}`;
      list.push({ id, name: '', sets: 3, repLo: 8, repHi: 12, rirLo: 1, rirHi: 2, rest: 90, type: 'dumbbell', muscle: MUSCLES[0], perSide: false });
      V.open.add(`${dk}:${id}`);
    }
    if (a === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
    if (a === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
    if (a === 'remove') list.splice(i, 1);
    return render(rootEl);
  }

  if (a === 'save-targets') {
    const t = { from: $('#target-from', rootEl).value };
    if (!D.isISO(t.from)) return toast('Pick the date the targets apply from.');
    for (const inp of rootEl.querySelectorAll('[data-target]')) {
      const v = num(inp.value);
      if (v == null || v < 0) return toast('Targets are numbers of 0 or more.');
      t[inp.dataset.target] = v;
    }
    if (!(t.kcal > 0)) return toast('The calorie target must be above 0.');
    await saveTargets([...S.targets.filter((x) => x.from !== t.from), t].sort((x, y) => (x.from < y.from ? -1 : 1)));
    toast(`Targets saved from ${D.fmt(t.from, { dow: false, year: true })}.`);
    return render(rootEl);
  }
  if (a === 'del-target') {
    if (!(await confirmDialog({ title: 'Delete these targets?', body: `The targets from ${D.fmt(act.dataset.from, { dow: false, year: true })} are removed. Days they covered fall back to the targets before them.`, ok: 'Delete targets', danger: true }))) return;
    await saveTargets(S.targets.filter((x) => x.from !== act.dataset.from));
    return render(rootEl);
  }
  if (a === 'export') {
    const ok = await saveFile(`greek-god-log-backup-${D.todayISO()}.json`, JSON.stringify(exportBackup()), 'application/json');
    if (ok) { toast('Backup exported.'); render(rootEl); }
    return;
  }
  if (a === 'import') return $('#import-file', rootEl).click();
  if (a === 'erase') {
    const n = S.sessions.length + S.checkins.length + S.waist.length + S.measurements.length;
    const ok = await confirmDialog({
      title: 'Erase everything?',
      body: n ? `${counts()} are deleted from this device, and the plan and targets go back to the built-in ones. This cannot be undone. Export a backup first if you might want them back.` : 'The log is already empty. The plan and targets go back to the built-in ones.',
      ok: 'Erase everything',
      danger: true,
    });
    if (!ok) return;
    try {
      await eraseAll();
    } catch {
      return toast('Could not erase. Nothing was changed.');
    }
    resetAll();
    toast('Everything erased. The log is empty.');
    render(rootEl);
    return window.scrollTo({ top: 0 });
  }
  if (a === 'csv') {
    const ok = await saveFile(`greek-god-log-sets-${D.todayISO()}.csv`, csvText(), 'text/csv');
    if (ok) toast('CSV exported.');
    return;
  }
  if (a === 'regen') {
    await setSample(true, S.scenario, SAMPLE_TODAY);
    resetAll();
    toast('Sample data reset.');
    return render(rootEl);
  }
}

async function onChange(ev) {
  const t = ev.target;
  if (t.id === 'import-file') {
    const file = t.files?.[0];
    t.value = '';
    if (!file) return;
    let obj;
    try {
      obj = JSON.parse(await file.text());
      readBackup(obj);
    } catch (e) {
      return toast(e instanceof SyntaxError ? 'This file is not a Greek God Log backup.' : e.message);
    }
    const d = obj.data;
    const ok = await confirmDialog({
      title: 'Replace the log with this backup?',
      body: `The backup from ${D.fmt(String(obj.exportedAt).slice(0, 10), { year: true })} holds ${d.sessions.length} sessions, ${d.checkins.length} check-ins, ${d.waist.length} waist readings and ${d.measurements.length} monthly measurements. Everything in the log now is replaced.`,
      ok: 'Replace log',
      danger: true,
    });
    if (!ok) return;
    try {
      await importBackup(obj);
    } catch {
      return toast('Import failed. Nothing was changed.');
    }
    resetAll();
    toast('Backup imported.');
    return render(rootEl);
  }
  if (t.id === 'deload') {
    const ws = D.weekStart(today());
    const weeks = new Set(S.settings.deloadWeeks || []);
    if (t.checked) weeks.add(ws); else weeks.delete(ws);
    await saveSettings({ ...S.settings, deloadWeeks: [...weeks].sort() });
    resetAll();
    return toast(t.checked ? 'Deload week on: new sessions get half the sets.' : 'Deload week off.');
  }
  if (t.id === 'sample') {
    await setSample(t.checked, S.scenario, SAMPLE_TODAY);
    resetAll();
    toast(t.checked ? 'Sample data loaded. Today is pinned to Wed 17 Feb 2027.' : 'Back to your own log.');
    return render(rootEl);
  }
  if (t.id === 'scenario') {
    await setSample(true, t.value, S.simDate);
    resetAll();
    toast(`Scenario loaded: ${SCENARIOS[t.value].label}.`);
    return render(rootEl);
  }
  if (t.id === 'simdate' && D.isISO(t.value)) {
    setSimDate(t.value);
    resetAll();
    return toast(`Today is now ${D.fmt(t.value, { year: true })}.`);
  }

  // plan editor fields
  if (V.mode !== 'plan') return;
  const dk = t.dataset.day;
  if (t.dataset.dayf) {
    const day = V.draft.days[dk];
    if (t.dataset.dayf === 'kind') {
      rememberOpen();
      day.kind = t.value;
      if (day.kind === 'tennis') { day.title = 'Tennis'; day.minutes ??= 60; }
      if (day.kind === 'rest') day.title = 'Rest';
      if (day.kind === 'lift' && (day.title === 'Tennis' || day.title === 'Rest')) day.title = '';
      day.exercises ??= [];
      return render(rootEl);
    }
    day[t.dataset.dayf] = t.dataset.dayf === 'minutes' ? num(t.value) ?? 60 : t.value;
    return;
  }
  if (t.dataset.f) {
    const e = V.draft.days[dk].exercises[Number(t.dataset.ex)];
    const f = t.dataset.f;
    if (f === 'perSide') e.perSide = t.checked;
    else if (f === 'name' || f === 'type' || f === 'muscle') e[f] = t.value.trim();
    else if (f === 'group') { if (t.value) e.group = t.value; else delete e.group; }
    else e[f] = num(t.value);
    if (f === 'type' && e.type === 'timed') { e.rirLo = null; e.rirHi = null; }
    if (['type', 'group', 'perSide'].includes(f)) {
      rememberOpen();
      return render(rootEl);
    }
    // typed fields: keep the keyboard and focus, only refresh the summary line
    const sum = t.closest('details')?.querySelector('summary');
    if (sum) sum.innerHTML = summaryHTML(e);
  }
}

export function mount(root) {
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
}

export function resetSettings() { V.mode = 'main'; V.draft = null; }
