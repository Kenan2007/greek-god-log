// Rest timer: a bar above the tab bar that counts down from the exercise's rest time.

import { $ } from './ui.js';

let t = null; // { end: ms timestamp, total: seconds, label, fired }
let tickId = null;
let audio = null;
let wakeLock = null;
const KEY = 'ggl.rest';

/** Phones only allow sound after a touch, so the audio context is created on the first tap. */
export function unlockAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch { /* no sound available */ }
}

function beep() {
  navigator.vibrate?.([180, 90, 180]);
  if (!audio || audio.state !== 'running') return;
  [0, 0.22].forEach((delay) => {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880;
    o.connect(g);
    g.connect(audio.destination);
    const at = audio.currentTime + delay;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    o.start(at);
    o.stop(at + 0.18);
  });
}

async function keepAwake(on) {
  try {
    if (on && !wakeLock) wakeLock = await navigator.wakeLock?.request('screen');
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function render() {
  const bar = $('#rest');
  if (!t) {
    bar.hidden = true;
    document.body.classList.remove('resting');
    return;
  }
  const left = Math.ceil((t.end - Date.now()) / 1000);
  bar.hidden = false;
  document.body.classList.add('resting');
  bar.classList.toggle('is-over', left <= 0);
  $('#rest-time').textContent = left > 0 ? mmss(left) : 'Go';
  $('#rest-label').textContent = left > 0 ? `Rest after ${t.label}` : `Rest is over: ${t.label}`;
  $('#rest-fill').style.transform = `scaleX(${Math.max(0, Math.min(1, left / t.total))})`;
  if (left <= 0 && !t.fired) {
    t.fired = true;
    beep();
  }
  if (left <= -20) stopRest();
}

export function startRest(seconds, label) {
  if (!seconds || seconds <= 0) return;
  t = { end: Date.now() + seconds * 1000, total: seconds, label, fired: false };
  sessionStorage.setItem(KEY, JSON.stringify(t));
  clearInterval(tickId);
  tickId = setInterval(render, 250);
  keepAwake(true);
  render();
}

export function stopRest() {
  t = null;
  sessionStorage.removeItem(KEY);
  clearInterval(tickId);
  keepAwake(false);
  render();
}

function adjust(delta) {
  if (!t) return;
  t.end += delta * 1000;
  t.total = Math.max(t.total, Math.ceil((t.end - Date.now()) / 1000));
  if (t.end > Date.now()) t.fired = false;
  sessionStorage.setItem(KEY, JSON.stringify(t));
  render();
}

export function initTimer() {
  $('#rest-minus').addEventListener('click', () => adjust(-15));
  $('#rest-plus').addEventListener('click', () => adjust(15));
  $('#rest-skip').addEventListener('click', stopRest);
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && t) { keepAwake(true); render(); }
  });
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (saved && saved.end > Date.now() - 20000) {
      t = saved;
      tickId = setInterval(render, 250);
    }
  } catch { /* ignore a broken saved timer */ }
  render();
}
