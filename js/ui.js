// Small DOM helpers shared by the screens.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Parses "77,4" or "77.4". Returns null for empty or invalid input. */
export function num(v) {
  if (v == null) return null;
  const s = String(v).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export const show = (x, d = 1) => (x == null ? '' : String(Math.round(x * 10 ** d) / 10 ** d));

let toastTimer;
export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/** In-page confirmation. Resolves true when the action is confirmed. */
export function confirmDialog({ title, body, ok = 'Confirm', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const d = $('#confirm');
    $('#confirm-title').textContent = title;
    $('#confirm-body').textContent = body;
    const okBtn = $('#confirm-ok');
    okBtn.textContent = ok;
    okBtn.classList.toggle('danger', danger);
    $('#confirm-cancel').textContent = cancel;
    const finish = (value) => {
      d.removeEventListener('close', onClose);
      okBtn.onclick = null;
      $('#confirm-cancel').onclick = null;
      if (d.open) d.close();
      resolve(value);
    };
    const onClose = () => finish(false);
    okBtn.onclick = () => finish(true);
    $('#confirm-cancel').onclick = () => finish(false);
    d.addEventListener('close', onClose);
    d.showModal();
  });
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older browsers and pages without clipboard permission
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

/** Saves a text file: the share sheet on phones that support sharing files, a download elsewhere. */
export async function saveFile(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], filename, { type: mime });
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return true;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return false; // share sheet closed
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

/** Date switcher used by the Today and Check-in screens. */
export function dateNav(date, todayDate, label) {
  return `<div class="datenav">
    <button class="icon-btn" data-nav="-1" aria-label="Previous day">‹</button>
    <label class="datenav-label">
      <span>${esc(label)}</span>
      <input type="date" value="${date}" data-nav-date aria-label="Pick a date">
    </label>
    <button class="icon-btn" data-nav="1" aria-label="Next day">›</button>
    ${date !== todayDate ? '<button class="chip" data-nav="today">Back to today</button>' : ''}
  </div>`;
}
