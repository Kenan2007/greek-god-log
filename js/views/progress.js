// Progress: flags, weight and waist charts, attendance, weekly sets per muscle and per-exercise history.

import { S, today, bundle } from '../state.js';
import * as L from '../logic.js';
import * as D from '../dates.js';
import { $, esc } from '../ui.js';
import { lineChart } from '../charts.js';
import { DATES, LIMITS, BASELINE } from '../seed.js';

const V = { week: null, exId: null };
let rootEl = null;
const ORIGIN = DATES.baseline;
const dayX = (iso) => D.diffDays(iso, ORIGIN);
const xDate = (x) => D.fmt(D.addDays(ORIGIN, x), { dow: false });

export function resetProgress() { V.week = null; }

function flagsHTML(now) {
  const flags = L.activeFlags(bundle(), now);
  if (!flags.length) return '<section class="card"><h2>Flags</h2><p class="empty">Nothing flagged. Keep logging.</p></section>';
  const dl = flags.some((f) => f.kind === 'deload');
  return `<section class="card"><h2>Flags</h2>
    <ul class="flags">${flags.map((f) => `<li class="flag flag-${f.kind}">${esc(f.text)}</li>`).join('')}</ul>
    ${dl ? '<a class="btn" href="#/settings">Mark a deload week in Settings</a>' : ''}
  </section>`;
}

function weightHTML(now) {
  const roll = L.rollingAvg(S.checkins, now);
  const gain = L.weeklyGain(S.checkins, now);
  const rule = L.calorieRule({ checkins: S.checkins, waist: S.waist, targets: S.targets, asOf: now });
  return `<section class="card">
    <h2>Body weight</h2>
    <div class="stats">
      <div><span class="stat-value">${roll ? roll.avg.toFixed(1) : '–'}<small> kg</small></span><span class="stat-label">7-day average</span></div>
      <div><span class="stat-value">${gain.gain == null ? '–' : `${gain.gain >= 0 ? '+' : '−'}${Math.abs(gain.gain).toFixed(2)}`}<small> kg</small></span><span class="stat-label">gain per week, target 0.10–0.20</span></div>
    </div>
    <div id="chart-weight"></div>
    <div class="rule rule-${rule.code}">
      <p class="rule-title">Calories: ${esc(rule.text)}</p>
      ${rule.reasons.map((r) => `<p class="fine">${esc(r)}</p>`).join('')}
    </div>
  </section>`;
}

function drawWeight(now) {
  const w = S.checkins.filter((c) => c.weight != null && c.date <= now);
  const dots = w.map((c) => ({ x: dayX(c.date), y: Number(c.weight) }));
  const line = [];
  if (w.length) {
    for (const d of D.eachDay(w[0].date, now)) {
      const r = L.rollingAvg(S.checkins, d);
      if (r) line.push({ x: dayX(d), y: L.round(r.avg, 2), note: `${r.n} weigh-ins in the window` });
    }
  }
  lineChart($('#chart-weight', rootEl), {
    label: 'Body weight: daily weigh-ins and the 7-day average',
    empty: 'No weigh-ins yet. Log the morning weight in the check-in.',
    series: [
      { name: '7-day average', kind: 'line', cls: 's-main', points: line },
      { name: 'Weigh-in', kind: 'dots', cls: 's-faint', points: dots },
    ],
    xFmt: xDate,
    yFmt: (v) => `${Number(v).toFixed(1)} kg`,
  });
}

function drawWaist(now) {
  const pts = S.waist.filter((w) => w.date <= now && w.avg != null).map((w) => ({ x: dayX(w.date), y: Number(w.avg), note: D.weekLabel(w.date) }));
  lineChart($('#chart-waist', rootEl), {
    label: 'Waist weekly averages against the 85 and 85.5 cm lines',
    empty: 'No waist readings yet. Add the weekly reading under Body.',
    series: [{ name: 'Waist', kind: 'line', cls: 's-main', markers: true, points: pts }],
    refs: [
      { y: LIMITS.waistHold, label: 'hold at 85', cls: 'r-hold' },
      { y: LIMITS.waistCut, label: 'cut at 85.5', cls: 'r-cut' },
      { y: BASELINE.waist, label: 'baseline 84', cls: 'r-base' },
    ],
    xFmt: xDate,
    yFmt: (v) => `${Number(v).toFixed(1)} cm`,
  });
}

function attendanceHTML(now) {
  const a = L.attendance(S.sessions, S.plan, DATES.firstSession, now, now);
  const pct = a.pct == null ? null : Math.round(a.pct * 100);
  const word = pct == null ? 'No planned sessions yet.' : pct >= 90 ? 'At or above the 90% aim.' : pct >= 85 ? 'Above the 85% goal, under the 90% aim.' : 'Under the 85% goal.';
  return `<section class="card">
    <h2>Attendance, year to date</h2>
    <div class="stats">
      <div><span class="stat-value">${a.done}<small> of ${a.planned}</small></span><span class="stat-label">lifting sessions done of planned</span></div>
      <div><span class="stat-value">${pct == null ? '–' : pct}<small>%</small></span><span class="stat-label">${word}</span></div>
    </div>
    <div class="meter" role="img" aria-label="Attendance ${pct ?? 0} percent, goal 85, aim 90">
      <span class="meter-fill${pct != null && pct < 85 ? ' is-low' : ''}" style="width:${Math.min(100, pct ?? 0)}%"></span>
      <span class="meter-tick" style="left:85%"><i>85%</i></span>
      <span class="meter-tick" style="left:90%"><i>90%</i></span>
    </div>
    <p class="fine">The year plans about 208 sessions: 85% is 177.</p>
  </section>`;
}

function setsHTML() {
  const ws = V.week;
  const rows = L.weeklySets(S.sessions, S.plan, ws);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.done, r.planned)));
  const total = rows.reduce((a, r) => a + r.done, 0);
  const planned = rows.reduce((a, r) => a + r.planned, 0);
  return `<section class="card" id="sets-card">
    <h2>Weekly sets per muscle</h2>
    <div class="weeknav">
      <button type="button" class="icon-btn" data-week="-1" aria-label="Previous week">‹</button>
      <span>${D.weekLabel(ws)}, ${D.fmtRange(ws, D.addDays(ws, 6))}</span>
      <button type="button" class="icon-btn" data-week="1" aria-label="Next week">›</button>
    </div>
    <ul class="bars">
      ${rows.map((r) => `<li>
        <span class="bar-label">${esc(r.muscle)}</span>
        <span class="bar-track"><span class="bar-plan" style="width:${(r.planned / max) * 100}%"></span><span class="bar-fill" style="width:${(r.done / max) * 100}%"></span></span>
        <span class="bar-value">${r.done}<small> / ${r.planned}</small></span>
      </li>`).join('')}
    </ul>
    <p class="fine">${total} of ${planned} planned sets done. The outline is the plan, the fill is what was done.</p>
  </section>`;
}

function exerciseHTML(now) {
  const catalog = L.exerciseCatalog(S.plan, S.sessions);
  V.exId = catalog.some((c) => c.id === V.exId) ? V.exId : catalog[0]?.id;
  const c = catalog.find((x) => x.id === V.exId);
  if (!c) return '';
  const hist = L.exerciseHistory(S.sessions, c.id, { upTo: now, includeDeload: true });
  const plain = hist.filter((h) => !S.sessions.find((s) => s.id === h.sessionId)?.deload);
  const st = plain.length ? L.exerciseStatus(c.def, plain, plain.at(-1).date, plain.at(-1).date) : null;
  const h = L.hint(c.def, plain, { weight: L.currentWeight(S.checkins, now).avg });
  return `<section class="card" id="ex-card">
    <h2>Exercise history</h2>
    <label class="field"><span class="field-label">Exercise</span>
      <span class="field-input"><select id="ex-select">${catalog.map((x) => `<option value="${esc(x.id)}"${x.id === c.id ? ' selected' : ''}>${esc(x.label)}${x.inPlan ? '' : ' (no longer in the plan)'}</option>`).join('')}</select></span>
    </label>
    ${st ? `<p class="fine"><span class="tag is-${st.status.startsWith('progressed') ? 'good' : st.status.startsWith('capped') || st.status.startsWith('stalled') || st.status.startsWith('regressed') ? 'warn' : 'muted'}">${st.status}</span> Next time: ${esc(h.text)}</p>` : ''}
    <div id="chart-ex"></div>
    ${hist.length ? `<ul class="history is-plain">${[...hist].reverse().map((x) => `<li><div><strong>${D.fmt(x.date)}</strong> <span class="fine">${D.weekLabel(x.date).toLowerCase()}${S.sessions.find((s) => s.id === x.sessionId)?.deload ? ', deload' : ''}</span>
      <p>${esc(L.entryText(x))}</p>${x.entry.note ? `<p class="note">${esc(x.entry.note)}</p>` : ''}</div></li>`).join('')}</ul>` : '<p class="empty">No sets logged for this exercise yet.</p>'}
  </section>`;
}

function drawExercise(now) {
  const el = $('#chart-ex', rootEl);
  if (!el || !V.exId) return;
  const hist = L.exerciseHistory(S.sessions, V.exId, { upTo: now });
  if (hist.length < 2) { el.innerHTML = ''; return; }
  const timed = hist.at(-1).entry.type === 'timed';
  const marks = [];
  hist.forEach((h, i) => { if (i && h.sum.topLoad !== hist[i - 1].sum.topLoad) marks.push({ x: dayX(h.date), label: `${L.kg(h.sum.topLoad)} kg` }); });
  lineChart(el, {
    label: 'Total reps per session, with load changes marked',
    series: [{ name: timed ? 'Total seconds' : 'Total reps', kind: 'line', cls: 's-main', markers: true, points: hist.map((h) => ({ x: dayX(h.date), y: h.sum.totalReps, note: L.entryText(h, { rir: false }) })) }],
    marks,
    xFmt: xDate,
    yFmt: (v) => `${Math.round(v)}`,
    height: 180,
  });
}

export function render(root) {
  rootEl = root;
  const now = today();
  V.week ??= D.weekStart(now);
  root.innerHTML = `
    <header class="screen-head"><h1>Progress</h1><p class="sub">${D.fmt(now, { long: true, year: true })}, ${D.weekLabel(now).toLowerCase()}</p></header>
    ${flagsHTML(now)}
    ${weightHTML(now)}
    <section class="card"><h2>Waist</h2><div id="chart-waist"></div></section>
    ${attendanceHTML(now)}
    ${setsHTML()}
    ${exerciseHTML(now)}`;
  drawWeight(now);
  drawWaist(now);
  drawExercise(now);
}

export function mount(root) {
  root.addEventListener('click', (ev) => {
    const w = ev.target.closest('[data-week]');
    if (!w) return;
    V.week = D.addDays(V.week, 7 * Number(w.dataset.week));
    $('#sets-card', rootEl).outerHTML = setsHTML();
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.id !== 'ex-select') return;
    V.exId = ev.target.value;
    $('#ex-card', rootEl).outerHTML = exerciseHTML(today());
    drawExercise(today());
  });
}
