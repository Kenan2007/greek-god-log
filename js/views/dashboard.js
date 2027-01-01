// Dashboard: every number in one place. Key figures, the training calendar, body, food, recovery,
// volume and each exercise.

import { S, today, bundle } from '../state.js';
import * as L from '../logic.js';
import * as D from '../dates.js';
import { $, $$, esc } from '../ui.js';
import { lineChart } from '../charts.js';
import { DATES, LIMITS, BASELINE } from '../seed.js';
import { showDate } from './today.js';
import { ladder } from './body.js';

const V = { week: null, exId: null, day: null };
let rootEl = null;
let calDays = new Map();
const ORIGIN = DATES.baseline;
const dayX = (iso) => D.diffDays(iso, ORIGIN);
const xDate = (x) => D.fmt(D.addDays(ORIGIN, x), { dow: false });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RECENT = 56; // days shown in the food and sleep charts

const int = (n) => Math.round(n).toLocaleString('en-GB');
const signed = (x, d) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(d)}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function resetDashboard() { V.week = null; V.day = null; }

// ---------------------------------------------------------------- key figures

function kpisHTML(now) {
  const a = L.attendance(S.sessions, S.plan, DATES.firstSession, now, now);
  const pct = a.pct == null ? null : Math.round(a.pct * 100);
  const run = L.fullWeekRun(S.sessions, S.plan, now);
  const roll = L.rollingAvg(S.checkins, now);
  const gain = L.weeklyGain(S.checkins, now).gain;
  const waist = L.waistStatus(S.waist, now);
  const ratio = L.bodyStatus(bundle(), now).rows.find((r) => r.key === 'ratio');
  const rec = L.recentAverages(S.checkins, now);
  const adh = L.adherence(S.checkins, S.targets, D.addDays(now, -7), D.addDays(now, -1));
  const baseRatio = BASELINE.shoulders / BASELINE.waist;

  const tiles = [
    {
      label: 'Lifting sessions',
      value: `${a.done}${a.planned ? `<small> of ${a.planned}</small>` : ''}`,
      note: pct == null ? 'first session on 2 Jan 2027' : `${pct}% attendance, goal 85%`,
      tone: pct == null ? '' : pct >= 85 ? 'good' : 'warn',
    },
    {
      label: 'Full weeks in a row',
      value: `${run.current}`,
      note: run.best ? `best run ${run.best}, ${plural(run.full, 'full week', 'full weeks')} so far` : 'every planned session in a week',
      tone: run.current ? 'good' : '',
    },
    {
      label: 'Weight, 7-day average',
      value: roll ? `${roll.avg.toFixed(1)}<small> kg</small>` : '–',
      note: roll ? `${signed(roll.avg - BASELINE.weight, 1)} kg since the baseline` : `baseline ${BASELINE.weight.toFixed(1)} kg, no weigh-in this week`,
      tone: '',
    },
    {
      label: 'Gain per week',
      value: gain == null ? '–' : `${signed(gain, 2)}<small> kg</small>`,
      note: 'target 0.10 to 0.20 kg',
      tone: gain == null ? '' : gain >= 0.1 && gain <= 0.2 ? 'good' : 'warn',
    },
    {
      label: 'Waist',
      value: waist.avg == null ? '–' : `${waist.avg.toFixed(1)}<small> cm</small>`,
      note: waist.avg == null ? `baseline ${BASELINE.waist.toFixed(1)} cm, no reading yet` : waist.avg >= LIMITS.waistCut ? 'at or over the 85.5 cm limit' : waist.avg >= LIMITS.waistHold ? 'at or over 85 cm: hold calories' : `${(LIMITS.waistHold - waist.avg).toFixed(1)} cm under the 85 cm line`,
      tone: waist.avg == null ? '' : waist.avg >= LIMITS.waistCut ? 'bad' : waist.avg >= LIMITS.waistHold ? 'warn' : 'good',
    },
    {
      label: 'Shoulders ÷ waist',
      value: (ratio.value ?? baseRatio).toFixed(2),
      note: ratio.value == null ? 'baseline, target 1.49' : `${ratio.status}, target 1.49`,
      tone: ratio.value == null || ratio.status === 'below good' ? '' : 'good',
    },
    {
      label: 'Sleep, 7-day average',
      value: rec.sleep ? `${rec.sleep.avg.toFixed(1)}<small> h</small>` : '–',
      note: 'goal 8 to 9 hours',
      tone: rec.sleep ? (rec.sleep.avg >= 8 ? 'good' : 'warn') : '',
    },
    {
      label: 'Calories on plan',
      value: adh.days ? `${adh.within}<small> of ${adh.days} days</small>` : '–',
      note: adh.days ? 'last 7 days, within 5% of target' : 'food plan starts on 1 Jan 2027',
      tone: adh.days ? (adh.pct >= 0.8 ? 'good' : 'warn') : '',
    },
  ];
  return `<ul class="kpis span-2">${tiles.map((t) => `<li class="kpi">
      <span class="kpi-label">${t.label}</span>
      <span class="kpi-value">${t.value}</span>
      <span class="kpi-note">${t.tone ? `<i class="dot is-${t.tone}" aria-hidden="true"></i>` : ''}${esc(t.note)}</span>
    </li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------- training calendar

function dayText(d, now) {
  const parts = [];
  if (d.lift) parts.push(`${d.lift.titles.join(' and ')}: ${d.lift.done} of ${d.lift.planned} sets done${d.lift.deload ? ' (deload week)' : ''}`);
  if (d.tennis) parts.push(`Tennis${d.tennis.minutes ? `, ${d.tennis.minutes} minutes` : ''}${d.tennis.feel ? `, felt ${d.tennis.feel}` : ''}`);
  if (parts.length) return `${parts.join('. ')}.`;
  const planned = S.plan.days[D.dayKey(d.date)];
  const what = d.planned === 'lift' ? planned.title : d.planned === 'tennis' ? `tennis, ${planned.minutes} minutes` : null;
  if (d.missed) return `Missed: ${what} was planned.`;
  if (what && d.date >= now) return `Planned${d.date === now ? ' today' : ''}: ${what}.`;
  if (d.planned === 'tennis') return 'Tennis was planned, none logged in the check-in.';
  return d.future ? 'Rest day.' : 'Rest day, nothing logged.';
}

function detailHTML(date, now) {
  const d = calDays.get(date);
  if (!d) return '<span class="fine">Tap a day to see what was done.</span>';
  return `<strong>${D.fmt(date, { year: true })}</strong><span>${esc(dayText(d, now))}</span>
    <button type="button" class="link" data-open-day="${date}">Open this day</button>`;
}

function calendarHTML(now) {
  const year = Math.max(2027, Number(now.slice(0, 4)));
  const from = D.weekStart(`${year}-01-01`);
  const to = D.weekEnd(`${year}-12-31`);
  const days = L.trainingCalendar(bundle(), from, to, now);
  // the calendar shows 1 January to 31 December; the days that only fill up the first and last week stay empty
  const first = `${year}-01-01`;
  calDays = new Map(days.filter((d) => d.date >= first && d.date <= `${year}-12-31`).map((d) => [d.date, d]));
  if (!calDays.has(V.day)) V.day = calDays.has(now) ? now : null;
  const focus = V.day || (calDays.has(now) ? now : first);

  let cells = '';
  let months = '';
  const stats = MONTHS.map(() => ({ done: 0, planned: 0, tennis: 0, missed: 0 }));
  days.forEach((d, i) => {
    const col = Math.floor(i / 7) + 2;
    const row = (i % 7) + 2;
    const [y, m, dd] = d.date.split('-').map(Number);
    const inYear = y === year;
    if (inYear && dd === 1) months += `<span class="cal-month" style="grid-column:${col}">${MONTHS[m - 1]}</span>`;
    if (inYear) {
      const st = stats[m - 1];
      if (d.lift) st.done++;
      if (d.tennis) st.tennis++;
      if (d.missed) st.missed++;
      if (d.planned === 'lift' && d.date <= now && (d.date < now || d.lift)) st.planned++;
    }
    if (!inYear) return;
    const cls = [`lv-${d.level}`, d.level === 1 ? 'is-ball' : '', d.missed ? 'is-missed' : '', d.date === now ? 'is-today' : '', d.future ? 'is-future' : ''].filter(Boolean).join(' ');
    cells += `<button type="button" class="cal-cell ${cls}" style="grid-column:${col};grid-row:${row}" data-day="${d.date}" tabindex="${d.date === focus ? 0 : -1}" aria-pressed="${d.date === V.day}" aria-label="${esc(`${D.fmt(d.date, { year: true })}. ${dayText(d, now)}`)}" title="${esc(`${D.fmt(d.date)}: ${dayText(d, now)}`)}"></button>`;
  });
  const dows = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((n, i) => (n ? `<span class="cal-dow" style="grid-row:${i + 2}">${n}</span>` : '')).join('');
  const tot = L.trainingTotals(S.sessions, S.checkins, now);
  const hours = Math.floor(tot.tennisMinutes / 60);
  const mins = tot.tennisMinutes % 60;
  const shown = stats.map((st, i) => ({ ...st, name: MONTHS[i] })).filter((st, i) => `${year}-${String(i + 1).padStart(2, '0')}-01` <= now);

  return `<section class="card span-2" id="cal-card">
    <h2>Training calendar ${year}</h2>
    <div class="cal-scroll" id="cal-scroll">
      <div class="cal" role="group" aria-label="Training days in ${year}. Arrow keys move between days.">${months}${dows}${cells}</div>
    </div>
    <ul class="cal-legend" aria-label="Legend">
      <li><i class="cal-key lv-1 is-ball"></i>Tennis</li>
      <li><i class="cal-key lv-2"></i>Under half the sets</li>
      <li><i class="cal-key lv-3"></i>Half or more</li>
      <li><i class="cal-key lv-4"></i>Every set</li>
      <li><i class="cal-key lv-0 is-missed"></i>Missed</li>
    </ul>
    <div class="cal-detail" id="cal-detail" aria-live="polite">${detailHTML(V.day, now)}</div>
    <dl class="facts">
      <div><dt>Lifting sessions</dt><dd>${tot.sessions}</dd></div>
      <div><dt>Sets done</dt><dd>${int(tot.sets)}</dd></div>
      <div><dt>Tennis sessions</dt><dd>${tot.tennis}</dd></div>
      <div><dt>Tennis time</dt><dd>${hours}<small> h</small>${mins ? ` ${mins}<small> min</small>` : ''}</dd></div>
    </dl>
    <details class="table-view"><summary>Show the numbers</summary><div class="table-scroll"><table>
      <thead><tr><th>Month</th><th>Lifting done</th><th>Planned</th><th>Missed</th><th>Tennis</th></tr></thead>
      <tbody>${shown.length ? shown.map((st) => `<tr><td>${st.name} ${year}</td><td>${st.done}</td><td>${st.planned}</td><td>${st.missed}</td><td>${st.tennis}</td></tr>`).join('') : `<tr><td colspan="5">Nothing before January ${year}.</td></tr>`}</tbody>
    </table></div></details>
  </section>`;
}

function selectDay(date, { focus = false } = {}) {
  const now = today();
  V.day = date;
  for (const c of $$('.cal-cell', rootEl)) {
    const on = c.dataset.day === date;
    c.setAttribute('aria-pressed', on);
    c.tabIndex = on ? 0 : -1;
    if (on && focus) c.focus();
  }
  $('#cal-detail', rootEl).innerHTML = detailHTML(date, now);
}

// ---------------------------------------------------------------- flags

function flagsHTML(now) {
  const flags = L.activeFlags(bundle(), now);
  if (!flags.length) return '<section class="card" id="flags-card"><h2>Needs attention</h2><p class="empty">Nothing flagged. Keep logging.</p></section>';
  const dl = flags.some((f) => f.kind === 'deload');
  return `<section class="card" id="flags-card"><h2>Needs attention</h2>
    <ul class="flags">${flags.map((f) => `<li class="flag flag-${f.kind}">${esc(f.text)}</li>`).join('')}</ul>
    ${dl ? '<a class="btn" href="#/settings">Mark a deload week in Settings</a>' : ''}
  </section>`;
}

// ---------------------------------------------------------------- body

function weightHTML(now) {
  const rule = L.calorieRule({ checkins: S.checkins, waist: S.waist, targets: S.targets, asOf: now });
  return `<section class="card" id="weight-card">
    <h2>Body weight</h2>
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

function goalsHTML(now) {
  const rows = L.bodyStatus(bundle(), now).rows.filter((r) => r.goal);
  return `<section class="card" id="goals-card">
    <h2>Goals for 31 December 2027</h2>
    <ul class="standing">
      ${rows.map((r) => {
        const d = r.key === 'ratio' ? 2 : 1;
        const u = r.unit ? ` ${r.unit}` : '';
        const shown = r.value ?? r.baseline;
        const cls = r.status == null ? '' : r.status === 'below good' ? 'is-muted' : r.status === 'over the limit' ? 'is-bad' : 'is-good';
        return `<li>
          <div class="standing-top">
            <span class="standing-label">${esc(r.label)}</span>
            <span class="standing-value">${Number(shown).toFixed(d)}<small>${u}</small></span>
          </div>
          ${ladder({ ...r, value: shown })}
          <p class="fine">${r.value == null ? '<span class="tag is-muted">baseline</span> ' : r.status ? `<span class="tag ${cls}">${r.status}</span> ` : ''}${r.value == null ? '' : `${signed(r.delta, d)}${u} since the baseline. `}Goals ${esc(r.goal)}</p>
        </li>`;
      }).join('')}
    </ul>
    <p class="fine">On each line: the grey mark is the baseline, the white marks are good, target and exceptional, the blue dot is now.</p>
  </section>`;
}

// ---------------------------------------------------------------- food and recovery

const valuesOf = (key, from, to) => S.checkins.filter((c) => c.date >= from && c.date <= to && c[key] != null && !Number.isNaN(Number(c[key])));

function rollingLine(key, from, to, digits) {
  const line = [];
  for (const d of D.eachDay(from, to)) {
    const v = valuesOf(key, D.addDays(d, -6), d).map((c) => Number(c[key]));
    if (v.length >= 3) line.push({ x: dayX(d), y: L.round(L.mean(v), digits), note: `${v.length} days in the window` });
  }
  return line;
}

function foodHTML(now) {
  const rec = L.recentAverages(S.checkins, now);
  const t = L.targetFor(S.targets, now);
  return `<section class="card" id="food-card">
    <h2>Food</h2>
    <div class="stats three">
      <div><span class="stat-value">${rec.kcal ? int(rec.kcal.avg) : '–'}<small> kcal</small></span><span class="stat-label">7-day average, target ${int(t.kcal)}</span></div>
      <div><span class="stat-value">${rec.protein ? int(rec.protein.avg) : '–'}<small> g</small></span><span class="stat-label">protein, target ${t.protein}</span></div>
      <div><span class="stat-value">${rec.creatineDays}<small> of 7</small></span><span class="stat-label">days with creatine</span></div>
    </div>
    <div id="chart-kcal"></div>
  </section>`;
}

function drawFood(now) {
  const from = D.addDays(now, -(RECENT - 1));
  const t = L.targetFor(S.targets, now).kcal;
  lineChart($('#chart-kcal', rootEl), {
    label: 'Calories per day over the last 8 weeks, with the 5% band around the target',
    empty: 'No calories logged yet. Enter them in the check-in.',
    series: [
      { name: '7-day average', kind: 'line', cls: 's-main', points: rollingLine('kcal', from, now, 0) },
      { name: 'Day', kind: 'dots', cls: 's-faint', points: valuesOf('kcal', from, now).map((c) => ({ x: dayX(c.date), y: Number(c.kcal) })) },
    ],
    refs: [
      { y: Math.round(t * 1.05), label: `+5%: ${int(t * 1.05)}`, cls: 'r-base' },
      { y: Math.round(t * 0.95), label: `−5%: ${int(t * 0.95)}`, cls: 'r-base' },
    ],
    xFmt: xDate,
    yFmt: (v) => `${int(v)} kcal`,
    yTick: (v) => int(v),
  });
}

function sleepHTML(now) {
  const rec = L.recentAverages(S.checkins, now);
  const nights = valuesOf('sleep', rec.from, now);
  const good = nights.filter((c) => Number(c.sleep) >= 8).length;
  const pains = L.painFlags(S.checkins, rec.from, now);
  return `<section class="card" id="sleep-card">
    <h2>Sleep and pain</h2>
    <div class="stats three">
      <div><span class="stat-value">${rec.sleep ? rec.sleep.avg.toFixed(1) : '–'}<small> h</small></span><span class="stat-label">7-day average, goal 8 to 9</span></div>
      <div><span class="stat-value">${good}<small> of ${nights.length}</small></span><span class="stat-label">logged nights at 8 h or more</span></div>
      <div><span class="stat-value">${rec.painMax}<small> of 3</small></span><span class="stat-label">${pains.length ? `highest pain: ${pains.map((p) => p.joint).join(', ')}` : 'highest pain, 7 days'}</span></div>
    </div>
    <div id="chart-sleep"></div>
  </section>`;
}

function drawSleep(now) {
  const from = D.addDays(now, -(RECENT - 1));
  lineChart($('#chart-sleep', rootEl), {
    label: 'Hours of sleep per night over the last 8 weeks',
    empty: 'No sleep logged yet. Enter it in the check-in.',
    series: [
      { name: '7-day average', kind: 'line', cls: 's-main', points: rollingLine('sleep', from, now, 1) },
      { name: 'Night', kind: 'dots', cls: 's-faint', points: valuesOf('sleep', from, now).map((c) => ({ x: dayX(c.date), y: Number(c.sleep) })) },
    ],
    refs: [{ y: 8, label: 'goal 8 h', cls: 'r-hold', at: 'start' }],
    xFmt: xDate,
    yFmt: (v) => `${Number(v).toFixed(1)} h`,
  });
}

// ---------------------------------------------------------------- attendance and volume

function attendanceHTML(now) {
  const a = L.attendance(S.sessions, S.plan, DATES.firstSession, now, now);
  const pct = a.pct == null ? null : Math.round(a.pct * 100);
  const word = pct == null ? 'no planned sessions yet' : pct >= 90 ? 'at or above the 90% aim' : pct >= 85 ? 'above the 85% goal' : 'under the 85% goal';
  const ws = D.weekStart(now);
  const week = L.attendance(S.sessions, S.plan, ws, D.addDays(ws, 6), D.addDays(ws, 6));
  const tennis = L.tennisSummary(S.checkins, S.plan, DATES.foodStart, now, now);
  return `<section class="card">
    <h2>Attendance</h2>
    <div class="stats three">
      <div><span class="stat-value">${pct == null ? '–' : pct}<small>%</small></span><span class="stat-label">${word}</span></div>
      <div><span class="stat-value">${week.done}<small> of ${week.planned}</small></span><span class="stat-label">lifting sessions this week</span></div>
      <div><span class="stat-value">${tennis.done}<small> of ${tennis.planned}</small></span><span class="stat-label">tennis sessions so far</span></div>
    </div>
    <div class="meter" role="img" aria-label="Attendance ${pct ?? 0} percent, goal 85, aim 90">
      <span class="meter-fill${pct != null && pct < 85 ? ' is-low' : ''}" style="width:${Math.min(100, pct ?? 0)}%"></span>
      <span class="meter-tick" style="left:85%"><i>85%</i></span>
      <span class="meter-tick" style="left:90%"><i>90%</i></span>
    </div>
    <p class="fine">${a.done} of ${a.planned} planned lifting sessions done. The year plans about 208: 85% is 177.</p>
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

// ---------------------------------------------------------------- exercises

const statusClass = (status) => (status.startsWith('progressed') ? 'good' : status.startsWith('capped') || status.startsWith('stalled') || status.startsWith('regressed') ? 'warn' : 'muted');

function exerciseRows(now) {
  return L.exerciseCatalog(S.plan, S.sessions).map((c) => {
    const hist = L.exerciseHistory(S.sessions, c.id, { upTo: now });
    const last = hist.at(-1) || null;
    const st = last ? L.exerciseStatus(c.def, hist, last.date, last.date) : null;
    return { ...c, hist, last, status: st?.status ?? null };
  });
}

function exercisesHTML(now) {
  const rows = exerciseRows(now);
  V.exId = rows.some((r) => r.id === V.exId) ? V.exId : (rows.find((r) => r.last) || rows[0])?.id;
  const weight = L.currentWeight(S.checkins, now);
  const max = L.pullupMax(weight.avg);
  return `<section class="card" id="exlist-card">
    <h2>Exercises</h2>
    <p class="fine">Pull-up bar: the vest can carry up to <strong>${L.kg(max.usable)} kg</strong> today (${LIMITS.bar} kg bar − ${LIMITS.clothes} kg clothes − ${weight.avg.toFixed(1)} kg, ${esc(weight.source)}).</p>
    <ul class="exlist">
      ${rows.map((r) => `<li><button type="button" data-ex="${esc(r.id)}" aria-pressed="${r.id === V.exId}">
        <span class="exlist-name">${esc(r.label)}${r.inPlan ? '' : ' <small>(no longer in the plan)</small>'}</span>
        <span class="exlist-last">${r.last ? esc(L.entryText(r.last, { rir: false })) : 'not logged yet'}</span>
        ${r.status ? `<span class="tag is-${statusClass(r.status)}">${r.status}</span>` : ''}
      </button></li>`).join('')}
    </ul>
  </section>`;
}

function historyHTML(now) {
  const rows = exerciseRows(now);
  const c = rows.find((x) => x.id === V.exId);
  if (!c) return '<section class="card" id="ex-card"><h2>Exercise history</h2><p class="empty">No exercises in the plan.</p></section>';
  const all = L.exerciseHistory(S.sessions, c.id, { upTo: now, includeDeload: true });
  const isDeload = (h) => !!S.sessions.find((s) => s.id === h.sessionId)?.deload;
  const h = L.hint(c.def, c.hist, { weight: L.currentWeight(S.checkins, now).avg, date: now });
  return `<section class="card" id="ex-card">
    <h2>Exercise history</h2>
    <label class="field"><span class="field-label">Exercise</span>
      <span class="field-input"><select id="ex-select">${rows.map((x) => `<option value="${esc(x.id)}"${x.id === c.id ? ' selected' : ''}>${esc(x.label)}${x.inPlan ? '' : ' (no longer in the plan)'}</option>`).join('')}</select></span>
    </label>
    ${c.status ? `<p class="fine"><span class="tag is-${statusClass(c.status)}">${c.status}</span> Next time: ${esc(h.text)}</p>` : ''}
    <div id="chart-ex"></div>
    ${all.length ? `<ul class="history is-plain is-short">${[...all].reverse().map((x) => `<li><div><strong>${D.fmt(x.date)}</strong> <span class="fine">${D.weekLabel(x.date).toLowerCase()}${isDeload(x) ? ', deload' : ''}</span>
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

// ---------------------------------------------------------------- screen

export function render(root) {
  rootEl = root;
  const now = today();
  V.week ??= D.weekStart(now);
  root.innerHTML = `
<header class="screen-head"><h1>Dashboard</h1><p class="sub">${D.fmt(now, { long: true, year: true })}, ${now < DATES.foodStart ? `the plan starts in ${plural(D.diffDays(DATES.foodStart, now), 'day', 'days')}` : D.weekLabel(now).toLowerCase()}</p></header>
    <nav class="jump" aria-label="Sections">
      ${[['cal-card', 'Calendar'], ['flags-card', 'Flags'], ['weight-card', 'Weight'], ['goals-card', 'Goals'], ['food-card', 'Food'], ['sleep-card', 'Sleep'], ['exlist-card', 'Exercises']].map(([id, name]) => `<button type="button" class="chip" data-jump="${id}">${name}</button>`).join('')}
    </nav>
    <div class="dash">
      ${kpisHTML(now)}
      ${calendarHTML(now)}
      ${flagsHTML(now)}
      ${attendanceHTML(now)}
      ${weightHTML(now)}
      <section class="card"><h2>Waist</h2><div id="chart-waist"></div></section>
      ${goalsHTML(now)}
      ${setsHTML()}
      ${foodHTML(now)}
      ${sleepHTML(now)}
      ${exercisesHTML(now)}
      ${historyHTML(now)}
    </div>`;
  drawWeight(now);
  drawWaist(now);
  drawFood(now);
  drawSleep(now);
  drawExercise(now);
  // bring today's column into view when the calendar is wider than the screen
  const scroll = $('#cal-scroll', root);
  const cell = $(`.cal-cell[data-day="${calDays.has(now) ? now : ''}"]`, root);
  if (cell) scroll.scrollLeft = cell.offsetLeft - scroll.clientWidth * 0.62;
}

export function mount(root) {
  root.addEventListener('click', (ev) => {
    const jump = ev.target.closest('[data-jump]');
    if (jump) return document.getElementById(jump.dataset.jump)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const open = ev.target.closest('[data-open-day]');
    if (open) { showDate(open.dataset.openDay); location.hash = '#/today'; return; }
    const cell = ev.target.closest('.cal-cell');
    if (cell) return selectDay(cell.dataset.day);
    const w = ev.target.closest('[data-week]');
    if (w) {
      V.week = D.addDays(V.week, 7 * Number(w.dataset.week));
      $('#sets-card', rootEl).outerHTML = setsHTML();
      return;
    }
    const ex = ev.target.closest('[data-ex]');
    if (ex) {
      V.exId = ex.dataset.ex;
      for (const b of $$('[data-ex]', rootEl)) b.setAttribute('aria-pressed', b.dataset.ex === V.exId);
      $('#ex-card', rootEl).outerHTML = historyHTML(today());
      drawExercise(today());
      $('#ex-card', rootEl).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
  root.addEventListener('keydown', (ev) => {
    const cell = ev.target.closest?.('.cal-cell');
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[ev.key];
    if (!cell || !step) return;
    const next = D.addDays(cell.dataset.day, step);
    if (!calDays.has(next)) return;
    ev.preventDefault();
    selectDay(next, { focus: true });
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.id !== 'ex-select') return;
    V.exId = ev.target.value;
    for (const b of $$('[data-ex]', rootEl)) b.setAttribute('aria-pressed', b.dataset.ex === V.exId);
    $('#ex-card', rootEl).outerHTML = historyHTML(today());
    drawExercise(today());
  });
}
