// Daily check-in: morning weight, sleep, food, tennis and pain. Saves as you type.

import { S, today, saveCheckin, deleteCheckin } from '../state.js';
import * as L from '../logic.js';
import * as D from '../dates.js';
import { $, $$, esc, num, toast, dateNav } from '../ui.js';

const V = { date: null, c: null };
let rootEl = null;
let saveTimer = null;

export function resetCheckin() { V.date = null; }

const blank = (date) => ({
  date, weight: null, sleep: null, kcal: null, protein: null, carbs: null, fat: null, creatine: false,
  tennisDone: false, tennisMin: null, tennisFeel: null, pain: { elbow: 0, shoulder: 0, knee: 0, hamstring: 0 }, note: '',
});
const isEmpty = (c) => ['weight', 'sleep', 'kcal', 'protein', 'carbs', 'fat'].every((k) => c[k] == null)
  && !c.creatine && !c.tennisDone && !c.note?.trim() && L.JOINTS.every((j) => !c.pain[j]);

const field = (k, label, unit, value, mode = 'decimal', placeholder = '') => `
  <label class="field">
    <span class="field-label">${label}</span>
    <span class="field-input"><input data-k="${k}" inputmode="${mode}" value="${esc(value ?? '')}" placeholder="${esc(placeholder)}" autocomplete="off"><span class="unit">${unit}</span></span>
    <span class="field-hint" data-hint="${k}"></span>
  </label>`;

const seg = (name, options, value, aria) => `
  <div class="seg" role="group" aria-label="${aria}" data-seg="${name}">
    ${options.map(([v, text]) => `<button type="button" data-v="${v}" aria-pressed="${String(value) === String(v)}">${text}</button>`).join('')}
  </div>`;

function hints() {
  const c = V.c;
  const t = L.targetFor(S.targets, V.date);
  const set = (k, text, cls = '') => {
    const el = $(`[data-hint="${k}"]`, rootEl);
    if (el) { el.textContent = text; el.className = `field-hint ${cls}`; }
  };
  const avg = L.rollingAvg(S.checkins, V.date);
  set('weight', avg ? `7-day average ${avg.avg.toFixed(1)} kg from ${avg.n} ${avg.n === 1 ? 'weigh-in' : 'weigh-ins'}` : 'After the toilet, before eating');
  set('sleep', c.sleep == null ? 'Goal 8–9 hours' : c.sleep >= 8 ? 'On goal (8–9 hours)' : 'Under the 8–9 hour goal', c.sleep != null && c.sleep < 8 ? 'is-warn' : '');
  const lo = Math.ceil(t.kcal * 0.95);
  const hi = Math.floor(t.kcal * 1.05);
  if (c.kcal == null) set('kcal', `Target ${t.kcal.toLocaleString('en-US')}. On plan from ${lo.toLocaleString('en-US')} to ${hi.toLocaleString('en-US')}`);
  else if (c.kcal < lo) set('kcal', `${(lo - c.kcal).toLocaleString('en-US')} kcal under the 5% band`, 'is-warn');
  else if (c.kcal > hi) set('kcal', `${(c.kcal - hi).toLocaleString('en-US')} kcal over the 5% band`, 'is-warn');
  else set('kcal', 'On plan, within 5% of the target', 'is-good');
  for (const k of ['protein', 'carbs', 'fat']) set(k, `Target ${t[k]} g`);
  const hurt = L.JOINTS.filter((j) => c.pain[j] >= 2);
  const pain = $('#pain-flag', rootEl);
  pain.hidden = !hurt.length;
  pain.textContent = hurt.length ? `Pain of 2 or more in the ${hurt.join(' and ')}: cut back the movements that cause it and keep the ones that don’t. See a sports physiotherapist if it lasts, gets worse or affects your tennis.` : '';
}

function save() {
  clearTimeout(saveTimer);
  const c = V.c;
  const exists = S.checkins.some((x) => x.date === c.date);
  const job = isEmpty(c) ? (exists ? deleteCheckin(c.date) : Promise.resolve()) : saveCheckin(structuredClone(c));
  job.then(() => { const el = $('#save-state', rootEl); if (el) el.textContent = isEmpty(c) ? 'Nothing logged for this day yet' : 'Saved'; hints(); })
    .catch(() => toast('Could not save. Check the phone’s free storage.'));
}
const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 350); };

export function render(root) {
  rootEl = root;
  V.date ??= today();
  const stored = S.checkins.find((x) => x.date === V.date);
  const c = stored ? { ...blank(V.date), ...structuredClone(stored), pain: { ...blank().pain, ...(stored.pain || {}) } } : blank(V.date);
  V.c = c;
  const day = S.plan.days[D.dayKey(V.date)];
  const t = L.targetFor(S.targets, V.date);
  root.innerHTML = `
    <header class="screen-head">
      ${dateNav(V.date, today(), `${D.fmt(V.date)}, ${D.weekLabel(V.date).toLowerCase()}`)}
      <h1>Daily check-in</h1>
    </header>
    <section class="card">
      <h2>Morning</h2>
      <div class="fields two">
        ${field('weight', 'Weight', 'kg', c.weight)}
        ${field('sleep', 'Sleep', 'h', c.sleep)}
      </div>
    </section>
    <section class="card">
      <h2>Food</h2>
      ${field('kcal', 'Calories', 'kcal', c.kcal, 'numeric')}
      <div class="fields three">
        ${field('protein', 'Protein', 'g', c.protein, 'numeric')}
        ${field('carbs', 'Carbs', 'g', c.carbs, 'numeric')}
        ${field('fat', 'Fat', 'g', c.fat, 'numeric')}
      </div>
      <label class="check"><input type="checkbox" data-check="creatine"${c.creatine ? ' checked' : ''}><span>Creatine, ${t.creatine} g taken</span></label>
    </section>
    <section class="card">
      <h2>Tennis</h2>
      <label class="check"><input type="checkbox" data-check="tennisDone"${c.tennisDone ? ' checked' : ''}><span>Played tennis${day.kind === 'tennis' ? ` (planned: ${day.minutes} minutes)` : ''}</span></label>
      ${c.tennisDone ? `
        ${field('tennisMin', 'Minutes', 'min', c.tennisMin, 'numeric')}
        <p class="field-label">How it felt</p>
        ${seg('tennisFeel', [['good', 'Good'], ['normal', 'Normal'], ['heavy', 'Heavy']], c.tennisFeel, 'How tennis felt')}` : ''}
    </section>
    <section class="card">
      <h2>Pain</h2>
      <p class="fine">0 none, 1 mild, 2 limits a movement, 3 stops training.</p>
      ${L.JOINTS.map((j) => `<div class="pain-row"><span>${j[0].toUpperCase()}${j.slice(1)}</span>${seg(`pain.${j}`, [[0, '0'], [1, '1'], [2, '2'], [3, '3']], c.pain[j], `${j} pain`)}</div>`).join('')}
      <p class="warn" id="pain-flag" hidden></p>
    </section>
    <section class="card">
      <h2>Note for the coach</h2>
      <textarea class="note-input" data-k="note" rows="3" placeholder="Anything worth knowing about today">${esc(c.note)}</textarea>
    </section>
    <p class="save-state" id="save-state" role="status">${stored ? 'Saved' : 'Saves as you type'}</p>`;
  hints();
}

function go(date) {
  clearTimeout(saveTimer);
  V.date = date;
  render(rootEl);
}

export function mount(root) {
  root.addEventListener('click', (ev) => {
    const nav = ev.target.closest('[data-nav]');
    if (nav) return go(nav.dataset.nav === 'today' ? today() : D.addDays(V.date, Number(nav.dataset.nav)));
    const b = ev.target.closest('[data-seg] button');
    if (b) {
      const name = b.closest('[data-seg]').dataset.seg;
      if (name.startsWith('pain.')) V.c.pain[name.slice(5)] = Number(b.dataset.v);
      else V.c[name] = V.c[name] === b.dataset.v ? null : b.dataset.v;
      const cur = name.startsWith('pain.') ? String(V.c.pain[name.slice(5)]) : String(V.c[name]);
      for (const x of $$('button', b.closest('[data-seg]'))) x.setAttribute('aria-pressed', String(x.dataset.v === cur));
      save();
    }
  });
  root.addEventListener('input', (ev) => {
    const t = ev.target;
    if (!t.dataset.k) return;
    V.c[t.dataset.k] = t.dataset.k === 'note' ? t.value : num(t.value);
    saveSoon();
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.matches('[data-nav-date]')) { if (D.isISO(t.value)) go(t.value); return; }
    if (t.dataset.check === 'creatine') { V.c.creatine = t.checked; save(); }
    if (t.dataset.check === 'tennisDone') {
      V.c.tennisDone = t.checked;
      const day = S.plan.days[D.dayKey(V.date)];
      V.c.tennisMin = t.checked ? (V.c.tennisMin ?? (day.kind === 'tennis' ? day.minutes : 60)) : null;
      V.c.tennisFeel = t.checked ? (V.c.tennisFeel ?? 'normal') : null;
      const job = isEmpty(V.c) ? deleteCheckin(V.c.date) : saveCheckin(structuredClone(V.c));
      job.then(() => render(rootEl));
    }
  });
}

/** Writes any pending edit before the screen changes. */
export function flush() { if (saveTimer) save(); }
