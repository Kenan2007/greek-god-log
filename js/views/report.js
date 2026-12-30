// Report: a Markdown summary of a week, a month or any range, ready to paste into the coach chat.

import { today, bundle } from '../state.js';
import * as D from '../dates.js';
import { $, esc, toast, copyText } from '../ui.js';
import { buildReport, periodFor } from '../report.js';

const V = { kind: 'this-week', from: null, to: null };
let rootEl = null;
let text = '';

const KINDS = [['this-week', 'This week'], ['last-week', 'Last week'], ['this-month', 'This month'], ['last-month', 'Last month'], ['custom', 'Custom']];

export function resetReport() { V.from = null; V.to = null; V.kind = 'this-week'; }

function range() {
  if (V.kind !== 'custom') {
    const p = periodFor(V.kind, today());
    V.from = p.from;
    V.to = p.to;
  }
  V.from ??= D.weekStart(today());
  V.to ??= D.addDays(V.from, 6);
  if (V.to < V.from) V.to = V.from;
}

export function render(root) {
  rootEl = root;
  range();
  text = buildReport(bundle(), V.from, V.to, today());
  root.innerHTML = `
    <header class="screen-head"><h1>Report</h1><p class="sub">Plain Markdown for the coach chat</p></header>
    <div class="chips" role="group" aria-label="Period">
      ${KINDS.map(([k, label]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${V.kind === k}">${label}</button>`).join('')}
    </div>
    ${V.kind === 'custom' ? `<div class="fields two">
      <label class="field"><span class="field-label">From</span><span class="field-input"><input type="date" id="rep-from" value="${V.from}"></span></label>
      <label class="field"><span class="field-label">To</span><span class="field-input"><input type="date" id="rep-to" value="${V.to}"></span></label>
    </div>` : `<p class="fine">${D.fmt(V.from, { year: true })} to ${D.fmt(V.to, { year: true })}</p>`}
    <button type="button" class="btn primary is-sticky" id="copy">Copy report</button>
    <pre class="report" id="report-text" tabindex="0">${esc(text)}</pre>`;
}

export function mount(root) {
  root.addEventListener('click', async (ev) => {
    const k = ev.target.closest('[data-kind]');
    if (k) { V.kind = k.dataset.kind; return render(rootEl); }
    if (ev.target.closest('#copy')) {
      const ok = await copyText(text);
      toast(ok ? 'Report copied. Paste it into the coach chat.' : 'Copy failed. Select the text below and copy it by hand.');
      if (ok) { const b = $('#copy', rootEl); b.textContent = 'Copied'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copy report'; }, 1800); }
    }
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.id === 'rep-from' && D.isISO(ev.target.value)) { V.from = ev.target.value; render(rootEl); }
    if (ev.target.id === 'rep-to' && D.isISO(ev.target.value)) { V.to = ev.target.value; render(rootEl); }
  });
}

export const currentReport = () => text;
