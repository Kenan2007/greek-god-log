// Small SVG line chart: one y-axis, thin marks, quiet grid, reference lines, tap or hover for values,
// and the same numbers as a table underneath.

import { esc } from './ui.js';

const W = 360;
const M = { l: 40, r: 16, t: 14, b: 26 };

function niceTicks(lo, hi, count = 4) {
  const span = hi - lo || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/**
 * @param el   container element
 * @param cfg  { series: [{ name, kind: 'line' | 'dots', cls, points: [{ x, y }] }],
 *               refs: [{ y, label, cls, at: 'start' to put the label on the left }], marks: [{ x, label }],
 *               xFmt(x), yFmt(y), yTick(y) for shorter axis labels, xTitle, height, label }
 */
export function lineChart(el, cfg) {
  const H = cfg.height || 210;
  const all = cfg.series.flatMap((s) => s.points);
  if (!all.length) {
    el.innerHTML = `<p class="empty">${esc(cfg.empty || 'Nothing to plot yet.')}</p>`;
    return;
  }
  const xs = all.map((p) => p.x);
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  const ys = [...all.map((p) => p.y), ...(cfg.refs || []).map((r) => r.y)];
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  const padY = (y1 - y0) * 0.12 || 0.5;
  y0 -= padY;
  y1 += padY;
  const px = (x) => M.l + ((x - x0) / (x1 - x0)) * (W - M.l - M.r);
  const py = (y) => M.t + (1 - (y - y0) / (y1 - y0)) * (H - M.t - M.b);
  const yFmt = cfg.yFmt || ((v) => String(v));
  const xFmt = cfg.xFmt || ((v) => String(v));
  const yTick = cfg.yTick || yFmt;

  let svg = '';
  for (const t of niceTicks(y0, y1)) {
    svg += `<line class="grid" x1="${M.l}" x2="${W - M.r}" y1="${py(t)}" y2="${py(t)}"/><text class="axis" x="${M.l - 6}" y="${py(t) + 4}" text-anchor="end">${esc(yTick(t))}</text>`;
  }
  const nx = Math.min(4, Math.round(x1 - x0) + 1);
  for (let i = 0; i < nx; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / Math.max(1, nx - 1));
    svg += `<text class="axis" x="${px(x)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle'}">${esc(xFmt(x))}</text>`;
  }
  for (const m of cfg.marks || []) {
    svg += `<line class="mark" x1="${px(m.x)}" x2="${px(m.x)}" y1="${M.t}" y2="${H - M.b}"/><text class="mark-label" x="${px(m.x) + 4}" y="${M.t + 10}">${esc(m.label)}</text>`;
  }
  for (const r of cfg.refs || []) {
    svg += `<line class="ref ${r.cls || ''}" x1="${M.l}" x2="${W - M.r}" y1="${py(r.y)}" y2="${py(r.y)}"/><text class="ref-label ${r.cls || ''}" x="${r.at === 'start' ? M.l + 2 : W - M.r}" y="${py(r.y) - 5}" text-anchor="${r.at === 'start' ? 'start' : 'end'}">${esc(r.label)}</text>`;
  }
  for (const s of cfg.series) {
    if (s.kind === 'line') {
      if (s.points.length > 1) svg += `<path class="line ${s.cls || ''}" d="${s.points.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join('')}"/>`;
      if (s.markers || s.points.length === 1) svg += s.points.map((p) => `<circle class="marker ${s.cls || ''}" cx="${px(p.x)}" cy="${py(p.y)}" r="4"/>`).join('');
    } else {
      svg += s.points.map((p) => `<circle class="dot ${s.cls || ''}" cx="${px(p.x)}" cy="${py(p.y)}" r="2.2"/>`).join('');
    }
  }
  svg += `<line class="cross" id="cross" x1="0" x2="0" y1="${M.t}" y2="${H - M.b}" visibility="hidden"/><circle class="cross-dot" r="5" visibility="hidden"/>`;

  // table view: one row per x, one column per series
  const xsSorted = [...new Set(xs)].sort((a, b) => a - b);
  const table = `<details class="table-view"><summary>Show the numbers</summary><div class="table-scroll"><table>
    <thead><tr><th>${esc(cfg.xTitle || 'Date')}</th>${cfg.series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead>
    <tbody>${xsSorted.reverse().map((x) => `<tr><td>${esc(xFmt(x))}</td>${cfg.series.map((s) => { const p = s.points.find((q) => q.x === x); return `<td>${p ? esc(yFmt(p.y)) : ''}</td>`; }).join('')}</tr>`).join('')}</tbody>
  </table></div></details>`;

  const legend = cfg.series.length > 1
    ? `<p class="legend">${cfg.series.map((s) => `<span><i class="key key-${s.kind} ${s.cls || ''}"></i>${esc(s.name)}</span>`).join('')}</p>`
    : '';
  el.innerHTML = `${legend}<div class="chart-box"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.label || '')}">${svg}</svg><div class="tip" hidden></div></div>${table}`;

  // tap or hover: nearest x of the main series
  const main = cfg.series.find((s) => s.kind === 'line') || cfg.series[0];
  const box = el.querySelector('.chart-box');
  const svgEl = el.querySelector('svg');
  const cross = el.querySelector('.cross');
  const crossDot = el.querySelector('.cross-dot');
  const tip = el.querySelector('.tip');
  const move = (ev) => {
    const rect = svgEl.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    let best = main.points[0];
    for (const p of main.points) if (Math.abs(px(p.x) - x) < Math.abs(px(best.x) - x)) best = p;
    cross.setAttribute('x1', px(best.x));
    cross.setAttribute('x2', px(best.x));
    cross.setAttribute('visibility', 'visible');
    crossDot.setAttribute('cx', px(best.x));
    crossDot.setAttribute('cy', py(best.y));
    crossDot.setAttribute('visibility', 'visible');
    const rows = cfg.series.map((s) => { const p = s.points.find((q) => q.x === best.x); return p ? `<span>${esc(s.name)} <strong>${esc(yFmt(p.y))}</strong></span>` : ''; }).join('');
    tip.innerHTML = `<b>${esc(xFmt(best.x))}</b>${rows}${best.note ? `<span>${esc(best.note)}</span>` : ''}`;
    tip.hidden = false;
    const left = (px(best.x) / W) * rect.width;
    tip.style.left = `${Math.max(4, Math.min(rect.width - tip.offsetWidth - 4, left - tip.offsetWidth / 2))}px`;
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); crossDot.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  box.addEventListener('pointermove', move);
  box.addEventListener('pointerdown', move);
  box.addEventListener('pointerleave', hide);
}
