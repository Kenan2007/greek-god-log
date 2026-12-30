// Body: the weekly waist reading (average of three) and the monthly tape measurements.

import { S, today, saveWaist, deleteWaist, saveMeasurement, deleteMeasurement, bundle } from '../state.js';
import * as L from '../logic.js';
import * as D from '../dates.js';
import { $, $$, esc, num, toast, confirmDialog } from '../ui.js';
import { BASELINE, GOALS, LIMITS, MEASURE_FIELDS } from '../seed.js';

const V = { tab: 'waist', waistDate: null, measureDate: null };
let rootEl = null;

export function resetBody() { V.waistDate = null; V.measureDate = null; }

const waistWord = (avg) => (avg >= LIMITS.waistCut ? ['at or over 85.5 cm', 'is-bad'] : avg >= LIMITS.waistHold ? ['at or over 85 cm: hold calories', 'is-warn'] : ['under 85 cm', 'is-good']);

function waistHTML() {
  const date = V.waistDate;
  const entry = S.waist.find((w) => w.date === date);
  const r = entry?.readings || ['', '', ''];
  const rows = [...S.waist].reverse().map((w) => {
    const [word, cls] = waistWord(w.avg);
    return `<li>
      <div><strong>${Number(w.avg).toFixed(1)} cm</strong>${cls === 'is-good' ? '' : ` <span class="tag ${cls}">${word}</span>`}
        <p class="fine">${D.weekLabel(w.date)}, ${D.fmt(w.date)}</p></div>
      <button type="button" class="link" data-act="edit-waist" data-date="${w.date}">Edit</button>
    </li>`;
  }).join('');
  return `
    <section class="card">
      <h2>Waist this week</h2>
      <p class="fine">Same morning each week, at the navel, relaxed. Take three readings; the average is stored.</p>
      <label class="field"><span class="field-label">Date</span><span class="field-input"><input type="date" id="waist-date" value="${date}"></span></label>
      <div class="fields three">
        ${[0, 1, 2].map((i) => `<label class="field"><span class="field-label">Reading ${i + 1}</span><span class="field-input"><input data-waist="${i}" inputmode="decimal" value="${esc(r[i] ?? '')}" autocomplete="off"><span class="unit">cm</span></span></label>`).join('')}
      </div>
      <p class="big-number" id="waist-avg" aria-live="polite"></p>
      <button type="button" class="btn primary" data-act="save-waist">Save waist</button>
      ${entry ? `<button type="button" class="link is-danger" data-act="del-waist" data-date="${date}">Delete this reading</button>` : ''}
    </section>
    <section class="card">
      <h2>Weekly averages</h2>
      <p class="fine">Baseline ${BASELINE.waist.toFixed(1)} cm. Calories hold at 85 cm and come down at 85.5 cm two weeks running. Edit opens a week above.</p>
      ${rows ? `<ul class="history">${rows}</ul>` : '<p class="empty">No waist readings yet. The first one is due in week 1.</p>'}
    </section>`;
}

export function ladder(row) {
  const g = GOALS[row.key];
  if (!g || row.value == null) return '';
  const marks = [g.good, g.target, g.exceptional];
  const lo = Math.min(row.baseline, ...marks, row.value);
  const hi = Math.max(row.baseline, ...marks, row.value);
  const pad = (hi - lo) * 0.12 || 1;
  const pos = (v) => `${Math.max(0, Math.min(100, ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100)).toFixed(1)}%`;
  const names = ['good', 'target', 'exceptional'];
  return `<div class="ladder" aria-hidden="true">
    <span class="ladder-base" style="left:${pos(row.baseline)}"></span>
    ${marks.map((m, i) => `<span class="ladder-tick" style="left:${pos(m)}" title="${names[i]} ${m}"></span>`).join('')}
    <span class="ladder-now" style="left:${pos(row.value)}"></span>
  </div>`;
}

function standingHTML() {
  const body = L.bodyStatus(bundle(), today());
  return `<section class="card">
    <h2>Against baseline and goals</h2>
    <p class="fine">Goals for 31 December 2027 read good / target / exceptional. A weight goal only counts if the waist goal in the same column is met.</p>
    <ul class="standing">
      ${body.rows.map((r) => {
        const d = r.key === 'ratio' ? 2 : 1;
        const u = r.unit ? ` ${r.unit}` : '';
        const delta = r.value == null ? '' : `${r.delta > 0 ? '+' : r.delta < 0 ? '−' : '±'}${Math.abs(r.delta).toFixed(d)}${u} from ${Number(r.baseline).toFixed(d)}`;
        const cls = r.status == null ? '' : r.status === 'below good' ? 'is-muted' : r.status === 'over the limit' ? 'is-bad' : 'is-good';
        return `<li>
          <div class="standing-top">
            <span class="standing-label">${esc(r.label)}</span>
            <span class="standing-value">${r.value == null ? '–' : `${Number(r.value).toFixed(d)}<small>${u}</small>`}</span>
          </div>
          <p class="fine">${r.value == null ? esc(r.note) : `${delta}${r.note ? `, ${esc(r.note)}` : ''}`}</p>
          ${r.goal ? `${ladder(r)}<p class="fine">${r.status ? `<span class="tag ${cls}">${r.status}</span> ` : ''}Goals ${esc(r.goal)}</p>` : ''}
        </li>`;
      }).join('')}
    </ul>
  </section>`;
}

function measureHTML() {
  const date = V.measureDate;
  const entry = S.measurements.find((m) => m.date === date) || {};
  const rows = [...S.measurements].reverse().map((m) => `<li>
      <div><strong>${D.fmt(m.date, { year: true })}</strong>
        <p class="fine">${MEASURE_FIELDS.filter((f) => m[f.key] != null).map((f) => `${f.label.toLowerCase()} ${Number(m[f.key]).toFixed(1)}`).join(', ') || 'no values'}${m.photo ? ', photos taken' : ''}</p></div>
      <button type="button" class="link" data-act="edit-measure" data-date="${m.date}">Edit</button>
    </li>`).join('');
  return `
    ${standingHTML()}
    <section class="card">
      <h2>Monthly measurements</h2>
      <p class="fine">In the morning after the toilet, before eating. Same spots and conditions as the baseline on 30 December.</p>
      <label class="field"><span class="field-label">Date</span><span class="field-input"><input type="date" id="measure-date" value="${date}"></span></label>
      <div class="fields two">
        ${MEASURE_FIELDS.map((f) => `<label class="field"><span class="field-label">${f.label}</span><span class="field-input"><input data-m="${f.key}" inputmode="decimal" value="${esc(entry[f.key] ?? '')}" placeholder="${BASELINE[f.key]}" autocomplete="off"><span class="unit">cm</span></span></label>`).join('')}
      </div>
      <label class="check"><input type="checkbox" id="measure-photo"${entry.photo ? ' checked' : ''}><span>Photos taken (same light, distance and poses)</span></label>
      <button type="button" class="btn primary" data-act="save-measure">Save measurements</button>
      ${entry.date ? `<button type="button" class="link is-danger" data-act="del-measure" data-date="${date}">Delete these measurements</button>` : ''}
    </section>
    <section class="card">
      <h2>Logged measurements</h2>
      ${rows ? `<ul class="history">${rows}</ul>` : '<p class="empty">Nothing logged yet. The baseline from 30 December is built in.</p>'}
    </section>`;
}

function waistReadings() {
  return $$('[data-waist]', rootEl).map((i) => num(i.value));
}
function updateWaistAvg() {
  const el = $('#waist-avg', rootEl);
  if (!el) return;
  const r = waistReadings();
  if (r.some((x) => x == null)) { el.innerHTML = '<span class="fine">Enter three readings to see the average.</span>'; return; }
  const avg = L.round(L.mean(r), 1);
  const [word, cls] = waistWord(avg);
  el.innerHTML = `${avg.toFixed(1)}<small> cm average</small> <span class="tag ${cls}">${word}</span>`;
}

export function render(root) {
  rootEl = root;
  V.waistDate ??= today();
  V.measureDate ??= today();
  root.innerHTML = `
    <header class="screen-head"><h1>Body</h1>
      <div class="seg tabs" role="tablist">
        <button type="button" role="tab" data-tab="waist" aria-selected="${V.tab === 'waist'}" aria-pressed="${V.tab === 'waist'}">Waist</button>
        <button type="button" role="tab" data-tab="measure" aria-selected="${V.tab === 'measure'}" aria-pressed="${V.tab === 'measure'}">Measurements</button>
      </div>
    </header>
    ${V.tab === 'waist' ? waistHTML() : measureHTML()}`;
  updateWaistAvg();
}

export function mount(root) {
  root.addEventListener('input', (ev) => { if (ev.target.dataset.waist != null) updateWaistAvg(); });
  root.addEventListener('change', (ev) => {
    if (ev.target.id === 'waist-date' && D.isISO(ev.target.value)) { V.waistDate = ev.target.value; render(rootEl); }
    if (ev.target.id === 'measure-date' && D.isISO(ev.target.value)) { V.measureDate = ev.target.value; render(rootEl); }
  });
  root.addEventListener('click', async (ev) => {
    const tab = ev.target.closest('[data-tab]');
    if (tab) { V.tab = tab.dataset.tab; return render(rootEl); }
    const act = ev.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    const date = act.dataset.date;
    if (a === 'save-waist') {
      const r = waistReadings();
      if (r.some((x) => x == null || x < 40 || x > 200)) return toast('Enter three readings in centimetres.');
      await saveWaist({ date: V.waistDate, readings: r, avg: L.round(L.mean(r), 1) });
      toast(`Waist saved: ${L.round(L.mean(r), 1).toFixed(1)} cm average.`);
      return render(rootEl);
    }
    if (a === 'edit-waist') { V.waistDate = date; render(rootEl); return window.scrollTo({ top: 0 }); }
    if (a === 'del-waist') {
      if (!(await confirmDialog({ title: 'Delete this waist reading?', body: `${D.fmt(date, { long: true, year: true })} is removed from the log.`, ok: 'Delete reading', danger: true }))) return;
      await deleteWaist(date);
      return render(rootEl);
    }
    if (a === 'save-measure') {
      const m = { date: V.measureDate, photo: $('#measure-photo', rootEl).checked };
      let any = false;
      for (const i of $$('[data-m]', rootEl)) {
        const v = num(i.value);
        if (i.value.trim() && (v == null || v <= 0)) return toast('Measurements are numbers in centimetres.');
        m[i.dataset.m] = v;
        if (v != null) any = true;
      }
      if (!any && !m.photo) return toast('Enter at least one measurement.');
      await saveMeasurement(m);
      toast('Measurements saved.');
      return render(rootEl);
    }
    if (a === 'edit-measure') { V.measureDate = date; render(rootEl); return $('#measure-date', rootEl).scrollIntoView({ block: 'center' }); }
    if (a === 'del-measure') {
      if (!(await confirmDialog({ title: 'Delete these measurements?', body: `${D.fmt(date, { long: true, year: true })} is removed from the log.`, ok: 'Delete measurements', danger: true }))) return;
      await deleteMeasurement(date);
      return render(rootEl);
    }
  });
}
