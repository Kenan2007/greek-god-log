// App shell: routing between the screens, the tab bar and the service worker.

import { boot, S, today } from './state.js';
import { $, $$ } from './ui.js';
import { initTimer } from './timer.js';
import * as Today from './views/today.js';
import * as Checkin from './views/checkin.js';
import * as Body from './views/body.js';
import * as Dashboard from './views/dashboard.js';
import * as Report from './views/report.js';
import * as Settings from './views/settings.js';

const ROUTES = { today: Today, checkin: Checkin, body: Body, dashboard: Dashboard, report: Report, settings: Settings };
const ALIASES = { progress: 'dashboard' };
let lastDay = null;

function resetViews() {
  Today.resetToday();
  Checkin.resetCheckin();
  Body.resetBody();
  Dashboard.resetDashboard();
  Report.resetReport();
}

function route() {
  const asked = (location.hash.replace(/^#\/?/, '') || 'today').split('/')[0];
  const name = ALIASES[asked] || asked;
  const view = ROUTES[name] ? name : 'today';
  document.body.dataset.route = view;
  Checkin.flush();
  const fresh = document.createElement('main');
  fresh.id = 'view';
  fresh.className = `view view-${view}`;
  $('#view').replaceWith(fresh);
  ROUTES[view].mount(fresh);
  ROUTES[view].render(fresh);
  for (const a of $$('.tabbar a')) {
    if (a.dataset.route === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  $('#sample-badge').hidden = !S.sample;
  window.scrollTo(0, 0);
  lastDay = today();
}

async function start() {
  try {
    await boot();
  } catch (e) {
    $('#view').innerHTML = `<section class="card"><h2>Storage is not available</h2><p>The log needs the browser's storage to work. Leave private browsing, or free some space, then reload.</p><p class="fine">${String(e?.message || e)}</p></section>`;
    return;
  }
  initTimer();
  window.addEventListener('hashchange', route);
  document.addEventListener('ggl:reset', () => { resetViews(); $('#sample-badge').hidden = !S.sample; });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return Checkin.flush();
    // a new day started while the app sat in the background
    if (lastDay && today() !== lastDay) { resetViews(); route(); }
  });
  window.addEventListener('pagehide', () => Checkin.flush());
  route();

  if ('serviceWorker' in navigator) {
    if (new URLSearchParams(location.search).has('nosw')) {
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    } else {
// a new version took over just after the app was opened: load it straight away
      const hadWorker = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadWorker && performance.now() < 20000) location.reload();
      });
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is unavailable; the app still works online */ });
    }
  }
}

start();
