// Today: the session for the day, pre-filled from last time, with a hint per exercise and a rest timer.

import { S, today, saveSession, deleteSession, bundle } from '../state.js';
import * as L from '../logic.js';
import * as D from '../dates.js';
import { $, esc, num, toast, confirmDialog, dateNav } from '../ui.js';
import { startRest, stopRest } from '../timer.js';
import { LIMITS, DATES } from '../seed.js';

const V = { date: null, override: {}, session: null, saved: false, groups: [], hints: [], weight: null, loadEdit: null, noteOpen: new Set(), picker: false, open: null, openKey: null };
let rootEl = null;

export function resetToday() {
  V.date = null;
  V.override = {};
  V.loadEdit = null;
  V.noteOpen = new Set();
  V.picker = false;
  V.openKey = null;
}

/** Opens the Today screen on another date (used by the dashboard calendar). */
export function showDate(date) {
  resetToday();
  V.date = date;
}

const kgTxt = (x) => L.kg(Number(x) || 0);
const hasLoad = (e) => e.type !== 'bodyweight' && e.type !== 'timed';
const planDef = (e) => Object.values(S.plan.days).flatMap((d) => d.exercises || []).find((x) => x.id === e.exId) || { ...e, id: e.exId, sets: e.sets.length };

// ---------------------------------------------------------------- building the session

function buildDraft(date, dk) {
  const day = S.plan.days[dk];
  const deload = (S.settings.deloadWeeks || []).includes(D.weekStart(date));
  return {
    id: `${date}_${dk}`,
    date,
    dayKey: dk,
    title: day.title,
    deload,
    finishedAt: null,
    exercises: day.exercises.map((ex) => {
      let last = L.exerciseHistory(S.sessions, ex.id, { before: date }).at(-1)?.entry;
      if (!last) {
        // never done in this slot: borrow the numbers from the same movement on another day
        const sameMove = S.sessions.filter((s) => s.date < date && !s.deload).flatMap((s) => s.exercises).filter((e) => e.name === ex.name && e.type === ex.type && e.sets.some((x) => x.done));
        last = sameMove.at(-1);
      }
      const lastDone = last ? last.sets.filter((s) => s.done) : [];
      const n = deload ? Math.ceil(ex.sets / 2) : ex.sets;
      const startLoad = ex.startLoad ?? (ex.type === 'dumbbell' ? LIMITS.dbHeavy : 0);
      const sets = Array.from({ length: n }, (_, i) => {
        const p = lastDone[i] ?? lastDone.at(-1);
        const reps = p ? (p.reps ?? Math.min(p.repsL ?? ex.repLo, p.repsR ?? ex.repLo)) : ex.repLo;
        return {
          load: hasLoad(ex) ? Number(p?.load ?? startLoad) : 0,
          ...(ex.perSide ? { repsL: p?.repsL ?? reps, repsR: p?.repsR ?? reps } : { reps }),
          rir: null,
          done: false,
        };
      });
      return {
        exId: ex.id, name: ex.name, type: ex.type, muscle: ex.muscle, perSide: !!ex.perSide,
        repLo: ex.repLo, repHi: ex.repHi, rirLo: ex.rirLo, rirHi: ex.rirHi, rest: ex.rest,
        group: ex.group || null, setLabels: ex.setLabels || null, cue: ex.cue || null, sets, note: '',
      };
    }),
  };
}

function resolve() {
  const date = V.date;
  const existing = S.sessions.filter((s) => s.date === date);
  const dk = V.override[date] ?? existing[0]?.dayKey ?? D.dayKey(date);
  const day = S.plan.days[dk];
  let session = existing.find((s) => s.dayKey === dk) || null;
  V.saved = !!session;
  // nothing is offered before the first session on 2 January 2027, unless a session was picked by hand
  if (!session && day.kind === 'lift' && (V.override[date] || date >= DATES.firstSession)) session = buildDraft(date, dk);
  V.session = session;
  V.dayKey = dk;
  V.weight = L.currentWeight(S.checkins, date);
  V.groups = [];
  V.hints = [];
  if (!session) return;
  session.exercises.forEach((e, ei) => {
    const prev = V.groups.at(-1);
    if (e.group && prev && prev.group === e.group) prev.indices.push(ei);
    else V.groups.push({ group: e.group || null, indices: [ei] });
    const def = planDef(e);
    V.hints[ei] = L.hint({ ...def, repLo: e.repLo, repHi: e.repHi, rirLo: e.rirLo, rirHi: e.rirHi }, L.exerciseHistory(S.sessions, e.exId, { before: date }), { weight: V.weight.avg, date });
  });
}

// ---------------------------------------------------------------- html

const stepper = (field, value, label, aria) => `
  <div class="stepper" data-field="${field}">
    ${label ? `<span class="stepper-side">${label}</span>` : ''}
    <button type="button" data-act="dec" aria-label="Less">−</button>
    <input inputmode="decimal" value="${esc(value ?? 0)}" aria-label="${aria}" autocomplete="off">
    <button type="button" data-act="inc" aria-label="More">+</button>
  </div>`;

function rxText(e, rounds) {
  const unit = e.type === 'timed' ? ' s' : '';
  const range = `${e.repLo}–${e.repHi}${unit}${e.perSide ? ' per side' : ''}`;
  const rir = V.session.deload ? 'RIR 3–4' : e.rirLo == null ? '' : e.rirLo === e.rirHi ? `RIR ${e.rirLo}` : `RIR ${e.rirLo}–${e.rirHi}`;
  if (rounds) return [range, rir].filter(Boolean).join(', ');
  return [`${e.sets.length} × ${range}`, rir, e.rest ? `rest ${e.rest} s` : ''].filter(Boolean).join(', ');
}

function hintHTML(ei) {
  const h = V.hints[ei];
  const e = V.session.exercises[ei];
  if (!h) return '';
  const canApply = h.suggest && e.sets.some((s) => !s.done);
  return `<div class="hint hint-${h.kind}">
    <p>${esc(h.text)}</p>
    ${canApply ? `<button type="button" class="chip" data-act="apply" data-ei="${ei}">Fill in</button>` : ''}
  </div>`;
}

function limitHTML(e) {
  if (e.type !== 'vest_pullup') return '';
  const max = L.pullupMax(V.weight.avg);
  return `<p class="limit">Max vest load today <strong>${kgTxt(max.usable)} kg</strong></p>`;
}

function rowHTML(ei, si, tag) {
  const e = V.session.exercises[ei];
  const s = e.sets[si];
  const timed = e.type === 'timed';
  const unit = timed ? 'seconds' : 'reps';
  const isLast = si === e.sets.length - 1;
  const editing = V.loadEdit && V.loadEdit.ei === ei && V.loadEdit.si === si;
  const label = tag ? `${tag}${e.setLabels?.[si] ? `, ${e.setLabels[si]}` : ''}` : e.setLabels?.[si] || '';
  const over = e.type === 'vest_pullup' && !L.pullupAllowed(V.weight.avg, Number(s.load) || 0);
  return `<li class="set${s.done ? ' is-done' : ''}" data-ei="${ei}" data-si="${si}">
    ${label ? `<p class="set-tag">${esc(label)}</p>` : ''}
    <div class="set-main">
      <span class="set-no" aria-hidden="true">${si + 1}</span>
      ${hasLoad(e)
        ? `<button type="button" class="load-chip${editing ? ' is-open' : ''}" data-act="load" aria-expanded="${editing}" aria-label="Load ${kgTxt(s.load)} kg, change">${e.type === 'vest_pullup' ? '+' : ''}${kgTxt(s.load)}<small> kg</small></button>`
        : `<span class="load-chip is-static">${timed ? 'hold' : 'BW'}</span>`}
      ${e.perSide ? '<span class="set-gap"></span>' : stepper('reps', s.reps, timed ? 's' : '', unit)}
      <button type="button" class="done-btn" data-act="done" aria-pressed="${!!s.done}" aria-label="Set ${si + 1} done">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
      </button>
    </div>
    ${e.perSide ? `<div class="set-sides">${stepper('repsL', s.repsL, 'L', `Left ${unit}`)}${stepper('repsR', s.repsR, 'R', `Right ${unit}`)}</div>` : ''}
    ${editing ? `<div class="load-edit">
        <div class="stepper is-wide" data-field="load" data-step="${LIMITS.vestStep}">
          <button type="button" data-act="dec" aria-label="Lighter">−</button>
          <input inputmode="decimal" value="${kgTxt(s.load)}" aria-label="Load in kg" autocomplete="off">
          <button type="button" data-act="inc" aria-label="Heavier">+</button>
        </div>
        ${e.type === 'dumbbell' && Number(s.load) !== LIMITS.dbHeavy ? `<button type="button" class="chip" data-act="setload" data-v="${LIMITS.dbHeavy}">Back to ${LIMITS.dbHeavy} kg</button>` : ''}
        <p class="fine">Changes this set and the open sets after it.</p>
      </div>` : ''}
    ${over ? `<p class="warn">Over the ${LIMITS.bar} kg bar limit. Max vest load is ${kgTxt(L.pullupMax(V.weight.avg).usable)} kg.</p>` : ''}
    ${(isLast || s.done) && e.rirLo != null ? `<div class="rir">
        <span>Reps left after ${isLast ? 'the last set' : `set ${si + 1}`} (RIR)</span>
        <div class="seg" role="group" aria-label="Reps in reserve after set ${si + 1}">
          ${[0, 1, 2, 3, 4].map((r) => `<button type="button" data-act="rir" data-v="${r}" aria-pressed="${s.rir === r}">${r === 4 ? '4+' : r}</button>`).join('')}
        </div>
      </div>` : ''}
  </li>`;
}

function footHTML(ei, withName) {
  const e = V.session.exercises[ei];
  const open = V.noteOpen.has(ei);
  return `<div class="ex-foot">
      <button type="button" class="link" data-act="note" data-ei="${ei}">${e.note ? 'Edit note' : 'Add note'}${withName ? `: ${esc(e.name)}` : ''}</button>
      ${withName ? '' : `<button type="button" class="link" data-act="add-set" data-ei="${ei}">Add a set</button>`}
    </div>
    ${open ? `<textarea class="note-input" data-note="${ei}" rows="2" placeholder="Note for the coach">${esc(e.note)}</textarea>` : e.note ? `<p class="note">${esc(e.note)}</p>` : ''}`;
}

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const groupDone = (gi) => V.groups[gi].indices.every((ei) => V.session.exercises[ei].sets.every((s) => s.done));
const groupRated = (gi) => V.groups[gi].indices.every((ei) => {
  const e = V.session.exercises[ei];
  return e.rirLo == null || e.sets.at(-1).rir != null;
});

/** The row that is always visible: name, one line of detail and how many sets are done. Tapping it opens or closes the card. */
function headHTML(gi, title, line) {
  const sets = V.groups[gi].indices.flatMap((ei) => V.session.exercises[ei].sets);
  const done = sets.filter((s) => s.done).length;
  const complete = done === sets.length;
  return `<header class="ex-head" data-act="toggle" data-gi="${gi}">
      <div class="ex-title">
        <h2><button type="button" class="ex-toggle" aria-expanded="${V.open === gi}">${esc(title)}</button></h2>
        <p class="rx">${esc(line)}</p>
      </div>
      <span class="ex-count${complete ? ' is-done' : ''}" role="img" aria-label="${done} of ${sets.length} sets done">${complete ? CHECK : `${done}<small>/${sets.length}</small>`}</span>
    </header>`;
}

function cardHTML(gi) {
  const g = V.groups[gi];
  const exs = g.indices.map((ei) => V.session.exercises[ei]);
  const complete = groupDone(gi);
  const open = V.open === gi;
  const cls = `ex${complete ? ' is-complete' : ''}${open ? ' is-open' : ''}`;
  if (!g.group || g.indices.length === 1) {
    const ei = g.indices[0];
    const e = exs[0];
    const sum = L.summarize(e);
    if (!open) return `<section class="${cls}" data-card="${gi}">${headHTML(gi, e.name, sum ? L.entryText({ entry: e, sum }, { rir: false }) : rxText(e))}</section>`;
    return `<section class="${cls}" data-card="${gi}">
      ${headHTML(gi, e.name, rxText(e))}
      ${limitHTML(e)}${hintHTML(ei)}
      ${e.cue ? `<p class="cue">${esc(e.cue)}</p>` : ''}
      <ol class="sets">${e.sets.map((_, si) => rowHTML(ei, si)).join('')}</ol>
      ${footHTML(ei)}
    </section>`;
  }
  const rounds = Math.max(...exs.map((e) => e.sets.length));
  const rest = Math.max(...exs.map((e) => e.rest || 0));
  let body = '';
  for (let r = 0; r < rounds; r++) {
    body += `<div class="round"><h3>Round ${r + 1}</h3><ol class="sets">${g.indices.map((ei) => (V.session.exercises[ei].sets[r] ? rowHTML(ei, r, V.session.exercises[ei].name) : '')).join('')}</ol></div>`;
  }
  if (!open) return `<section class="${cls} is-superset" data-card="${gi}">${headHTML(gi, `Superset ${g.group}`, exs.map((e) => e.name).join(' + '))}</section>`;
  return `<section class="${cls} is-superset" data-card="${gi}">
    ${headHTML(gi, `Superset ${g.group}`, `${rounds} rounds, rest ${rest} s after each round`)}
    ${g.indices.map((ei) => `<div class="member"><h3>${esc(V.session.exercises[ei].name)}</h3><p class="rx">${esc(rxText(V.session.exercises[ei], true))}</p>${hintHTML(ei)}</div>`).join('')}
    ${body}
    ${g.indices.map((ei) => footHTML(ei, true)).join('')}
  </section>`;
}

function weekStripHTML() {
  const ws = D.weekStart(V.date);
  const now = today();
  return `<nav class="week" aria-label="This week">${D.DAY_KEYS.map((dk, i) => {
    const d = D.addDays(ws, i);
    let kind = S.plan.days[dk].kind;
    // nothing is planned before the plan starts (tennis 1 January, first session 2 January 2027)
    if ((kind === 'lift' && d < DATES.firstSession) || (kind === 'tennis' && d < DATES.foodStart)) kind = 'rest';
    const lifted = S.sessions.some((s) => s.date === d && L.isAttended(s));
    const played = S.checkins.some((c) => c.date === d && c.tennisDone);
    const isDone = lifted || (kind === 'tennis' && played);
    const what = lifted ? 'lifting done' : kind === 'lift' ? 'lifting planned' : kind === 'tennis' ? (played ? 'tennis done' : 'tennis planned') : 'rest';
    return `<button type="button" class="col col-${lifted ? 'lift' : kind}${isDone ? ' is-done' : ''}${d === V.date ? ' is-view' : ''}${d === now ? ' is-today' : ''}${d < now && !isDone && kind !== 'rest' ? ' is-missed' : ''}" data-goto="${d}" aria-label="${D.fmt(d, { long: true })}, ${what}"${d === V.date ? ' aria-current="date"' : ''}>
      <span class="col-day" aria-hidden="true">${D.DAY_NAMES[i][0]}</span><span class="col-num" aria-hidden="true">${Number(d.slice(8))}</span><span class="col-mark" aria-hidden="true"></span>
    </button>`;
  }).join('')}</nav>`;
}

function progressHTML() {
  const c = L.sessionSetCounts(V.session);
  const share = c.planned ? Math.min(100, Math.round((c.done / c.planned) * 100)) : 0;
  return `<strong>${c.done}</strong> of ${c.planned} sets done${V.session.finishedAt ? ', session finished' : ''}<span class="progress-bar" aria-hidden="true"><i style="width:${share}%"></i></span>`;
}

function actionsHTML() {
  const c = L.sessionSetCounts(V.session);
  return `${V.session.finishedAt ? '' : `<button type="button" class="btn primary" data-act="finish"${c.done ? '' : ' disabled'}>Finish session</button>`}
    <div class="row-links">
      <button type="button" class="link" data-act="switch">Do a different session</button>
      ${V.saved ? '<button type="button" class="link is-danger" data-act="delete-session">Delete this session</button>' : ''}
    </div>`;
}

function pickerHTML() {
  if (!V.picker) return '';
  const lifts = D.DAY_KEYS.filter((dk) => S.plan.days[dk].kind === 'lift');
  return `<section class="card picker"><h2>Which session?</h2>
    ${lifts.map((dk) => `<button type="button" class="btn${dk === V.dayKey ? ' is-current' : ''}" data-act="pick" data-day="${dk}">${D.DAY_NAMES[D.DAY_KEYS.indexOf(dk)]}: ${esc(S.plan.days[dk].title)}</button>`).join('')}
    ${V.override[V.date] ? `<button type="button" class="btn" data-act="pick" data-day="">Back to the planned day</button>` : ''}
  </section>`;
}

export function render(root) {
  rootEl = root;
  V.date ??= today();
  resolve();
  const now = today();
  const day = S.plan.days[V.dayKey];
  const flags = V.date === now ? L.activeFlags(bundle(), now) : [];
  const weighed = S.checkins.some((c) => c.date === V.date && c.weight != null);
  // before 1 January 2027 there is no plan to follow yet
  const early = !V.session && V.date < DATES.foodStart;
  let body;
  if (V.session) {
    if (V.openKey !== V.session.id) {
      // a new day or another session: open the first exercise that still has sets to do
      V.openKey = V.session.id;
      const first = V.groups.findIndex((_, gi) => !groupDone(gi));
      V.open = first >= 0 ? first : null;
    }
    body = `
      <p class="progress-line" id="progress">${progressHTML()}</p>
      <p class="fine clean-reps">Only clean reps count. A set ends at your last clean rep.</p>
      ${V.session.deload ? '<p class="banner">Deload week: half the sets, stop at RIR 3–4.</p>' : ''}
      <div id="cards">${V.groups.map((_, gi) => cardHTML(gi)).join('')}</div>
      <div class="session-actions" id="actions">${actionsHTML()}</div>
      ${pickerHTML()}`;
  } else {
    const tennisDone = S.checkins.some((c) => c.date === V.date && c.tennisDone);
    const tennis = L.plannedKind(S.plan, V.date) === 'tennis';
    const words = early
      ? `The plan starts on ${D.fmt(DATES.foodStart, { long: true, year: true })} with the food plan and tennis. The first lifting session is on ${D.fmt(DATES.firstSession, { long: true })}.`
      : tennis ? `Tennis, ${day.minutes} minutes. No lifting.${tennisDone ? ' Logged.' : ''}` : 'Nothing planned. Rest.';
    body = `
      <section class="card offday">
        <p>${words}</p>
        ${tennis && !tennisDone ? '<a class="btn primary" href="#/checkin">Log tennis in the check-in</a>' : ''}
        <button type="button" class="btn" data-act="switch">${early ? 'Do a lifting session anyway' : 'Do a lifting session instead'}</button>
      </section>
      ${pickerHTML()}`;
  }
  root.innerHTML = `
    <header class="screen-head">
      ${dateNav(V.date, now, `${D.fmt(V.date)}, ${D.weekLabel(V.date).toLowerCase()}`)}
      <h1>${esc(V.session ? V.session.title : early ? 'The plan has not started yet' : day.title)}</h1>
      ${weekStripHTML()}
    </header>
    ${flags.length || (V.date === now && !weighed) ? `<div class="pills">
      ${flags.length ? `<a class="pill" href="#/dashboard">${flags.length} ${flags.length === 1 ? 'flag' : 'flags'} for the coach</a>` : ''}
      ${V.date === now && !weighed ? '<a class="pill is-quiet" href="#/checkin">Log weight</a>' : ''}
    </div>` : ''}
    ${body}`;
}

// ---------------------------------------------------------------- behaviour

function persist() {
  V.saved = true;
  saveSession(V.session).catch(() => toast('Could not save. Check the phone’s free storage.'));
}

function refresh(ei) {
  const gi = V.groups.findIndex((g) => g.indices.includes(ei));
  const card = $(`[data-card="${gi}"]`, rootEl);
  if (card) card.outerHTML = cardHTML(gi);
  $('#progress', rootEl).innerHTML = progressHTML();
  $('#actions', rootEl).innerHTML = actionsHTML();
}

function renderCards() {
  $('#cards', rootEl).innerHTML = V.groups.map((_, gi) => cardHTML(gi)).join('');
}

/** Scrolls a card to the top of the screen when it is not comfortably in view. */
function bringUp(gi) {
  const el = $(`[data-card="${gi}"]`, rootEl);
  if (!el) return;
  const top = el.getBoundingClientRect().top;
  if (top < 8 || top > window.innerHeight * 0.45) window.scrollTo({ top: window.scrollY + top - 12, behavior: 'smooth' });
}

/** Once every set of the open card is done and rated, it closes and the next open exercise takes its place. */
function advance(ei) {
  const gi = V.groups.findIndex((g) => g.indices.includes(ei));
  const id = V.session.id;
  if (V.open !== gi || !groupDone(gi) || !groupRated(gi)) return;
  setTimeout(() => {
    if (!rootEl?.isConnected || V.session?.id !== id || V.open !== gi || !groupDone(gi) || !groupRated(gi)) return;
    const order = [...V.groups.keys()];
    const next = [...order.slice(gi + 1), ...order.slice(0, gi)].find((i) => !groupDone(i));
    V.open = next ?? null;
    V.loadEdit = null;
    renderCards();
    if (next != null) bringUp(next);
  }, 550);
}

function setField(e, si, field, value) {
  const v = Math.max(0, value);
  if (field === 'load') {
    e.sets.forEach((s, i) => { if (i === si || (i > si && !s.done)) s.load = v; });
  } else e.sets[si][field] = Math.round(v);
}

function stepOf(e, stepperEl) {
  const field = stepperEl.dataset.field;
  if (field === 'load') return Number(stepperEl.dataset.step) || LIMITS.vestStep;
  return e.type === 'timed' ? 5 : 1;
}

async function onClick(ev) {
  const nav = ev.target.closest('[data-nav]');
  if (nav) {
    V.date = nav.dataset.nav === 'today' ? today() : D.addDays(V.date, Number(nav.dataset.nav));
    V.loadEdit = null; V.picker = false; V.noteOpen = new Set();
    return render(rootEl);
  }
  const go = ev.target.closest('[data-goto]');
  if (go) {
    V.date = go.dataset.goto;
    V.loadEdit = null; V.picker = false; V.noteOpen = new Set();
    return render(rootEl);
  }
  const act = ev.target.closest('[data-act]');
  if (!act) return;
  if (act.dataset.act === 'toggle') {
    const gi = Number(act.dataset.gi);
    V.open = V.open === gi ? null : gi;
    V.loadEdit = null;
    renderCards();
    if (V.open != null) bringUp(gi);
    return;
  }
  const setEl = act.closest('.set');
  const ei = setEl ? Number(setEl.dataset.ei) : Number(act.dataset.ei);
  const si = setEl ? Number(setEl.dataset.si) : null;
  const e = V.session?.exercises[ei];
  const a = act.dataset.act;

  if (a === 'inc' || a === 'dec') {
    const st = act.closest('.stepper');
    const field = st.dataset.field;
    setField(e, si, field, (Number(e.sets[si][field]) || 0) + (a === 'inc' ? 1 : -1) * stepOf(e, st));
    persist();
    return refresh(ei);
  }
  if (a === 'done') {
    const s = e.sets[si];
    s.done = !s.done;
    if (s.done) {
      const allDone = V.session.exercises.every((x) => x.sets.every((y) => y.done));
      // no rest to time after the very last set of the session
      if (allDone) stopRest(); else startRest(e.rest, e.name);
      if (allDone && !V.session.finishedAt) {
        V.session.finishedAt = new Date().toISOString();
        toast('Every set done. Session finished.');
      }
    }
    persist();
    refresh(ei);
    return advance(ei);
  }
  if (a === 'load') {
    const same = V.loadEdit && V.loadEdit.ei === ei && V.loadEdit.si === si;
    const prev = V.loadEdit;
    V.loadEdit = same ? null : { ei, si };
    if (prev && prev.ei !== ei) refresh(prev.ei);
    return refresh(ei);
  }
  if (a === 'setload') {
    setField(e, si, 'load', Number(act.dataset.v));
    persist();
    return refresh(ei);
  }
  if (a === 'rir') {
    const v = Number(act.dataset.v);
    e.sets[si].rir = e.sets[si].rir === v ? null : v;
    persist();
    refresh(ei);
    return advance(ei);
  }
  if (a === 'apply') {
    const sug = V.hints[ei]?.suggest;
    if (!sug) return;
    for (const s of e.sets) {
      if (s.done) continue;
      if (sug.load != null) s.load = sug.load;
      if (sug.reps != null) { if (e.perSide) { s.repsL = sug.reps; s.repsR = sug.reps; } else s.reps = sug.reps; }
    }
    persist();
    return refresh(ei);
  }
  if (a === 'add-set') {
    const lastSet = e.sets.at(-1);
    e.sets.push({ ...lastSet, rir: null, done: false });
    lastSet.rir = lastSet.done ? lastSet.rir : null;
    persist();
    return refresh(ei);
  }
  if (a === 'note') {
    if (V.noteOpen.has(ei)) V.noteOpen.delete(ei); else V.noteOpen.add(ei);
    refresh(ei);
    if (V.noteOpen.has(ei)) $(`[data-note="${ei}"]`, rootEl)?.focus();
    return;
  }
  if (a === 'finish') {
    V.session.finishedAt = new Date().toISOString();
    persist();
    const c = L.sessionSetCounts(V.session);
    toast(`Session finished: ${c.done} of ${c.planned} sets.`);
    return render(rootEl);
  }
  if (a === 'switch') {
    V.picker = !V.picker;
    render(rootEl);
    if (V.picker) $('.picker', rootEl)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  if (a === 'pick') {
    if (act.dataset.day) V.override[V.date] = act.dataset.day; else delete V.override[V.date];
    V.picker = false; V.loadEdit = null; V.noteOpen = new Set();
    render(rootEl);
    return window.scrollTo({ top: 0 });
  }
  if (a === 'delete-session') {
    const ok = await confirmDialog({ title: 'Delete this session?', body: `${D.fmt(V.date, { long: true })}: every set logged in "${V.session.title}" is removed. This cannot be undone.`, ok: 'Delete session', danger: true });
    if (!ok) return;
    await deleteSession(V.session.id);
    delete V.override[V.date];
    toast('Session deleted.');
    return render(rootEl);
  }
}

function onChange(ev) {
  const t = ev.target;
  if (t.matches('[data-nav-date]')) {
    if (D.isISO(t.value)) { V.date = t.value; render(rootEl); }
    return;
  }
  if (t.matches('.stepper input')) {
    const setEl = t.closest('.set');
    const ei = Number(setEl.dataset.ei);
    const si = Number(setEl.dataset.si);
    const e = V.session.exercises[ei];
    const field = t.closest('.stepper').dataset.field;
    const v = num(t.value);
    if (v == null) { t.value = e.sets[si][field] ?? 0; return; }
    setField(e, si, field, v);
    persist();
    // typed values stay in place; only a load change touches other rows
    if (field === 'load') refresh(ei);
    else t.value = e.sets[si][field];
  }
}

function onInput(ev) {
  const t = ev.target;
  if (!t.matches('[data-note]')) return;
  V.session.exercises[Number(t.dataset.note)].note = t.value;
  persist();
}

export function mount(root) {
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('focusin', (ev) => { if (ev.target.matches('.stepper input')) ev.target.select(); });
}
