import { ic } from './icons.js?v=dev';
// Shared UI helpers: selectors, escaping, styled dialogs (never alert/confirm), toasts, overlay layers.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const fmt = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// ---- overlay layers: Esc closes the top one, backdrop click closes, body scroll locked ----
const stack = [];
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close(); });
export function openLayer(el, { onClose, backdrop = true } = {}) {
  el.classList.remove('hidden'); document.body.classList.add('lock');
  const layer = {
    close() {
      if (!stack.includes(layer)) return;
      el.classList.add('hidden'); stack.splice(stack.indexOf(layer), 1); el.onmousedown = null;
      if (!stack.length) document.body.classList.remove('lock');
      onClose?.();
    },
  };
  if (backdrop) el.onmousedown = (e) => { if (e.target === el) layer.close(); };
  stack.push(layer); return layer;
}

// ---- confirm / info dialog ----
export function ask({ title, text = '', ok = 'OK', cancel = 'Cancel', danger = false, icon = danger ? 'alert' : 'info' }) {
  return new Promise((resolve) => {
    const d = $('#dialog'), box = $('.dlg', d), okB = $('#dlg-ok'), noB = $('#dlg-cancel');
    box.classList.toggle('danger', danger);
    $('#dlg-ico').innerHTML = ic(icon, 22); $('#dlg-title').textContent = title; $('#dlg-text').textContent = text;
    okB.textContent = ok; okB.className = 'btn ' + (danger ? 'danger' : 'primary');
    noB.textContent = cancel; noB.classList.toggle('hidden', !cancel);
    d.classList.remove('hidden'); okB.focus();
    const done = (v) => { d.classList.add('hidden'); okB.onclick = noB.onclick = d.onmousedown = null; document.removeEventListener('keydown', key, true); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    document.addEventListener('keydown', key, true);
    okB.onclick = () => done(true); noB.onclick = () => done(false);
    d.onmousedown = (e) => { if (e.target === d) done(false); };
  });
}

// ---- toast ----
export function toast(msg, type = 'success') {
  const t = document.createElement('div');
  t.className = 'toast ' + type; t.innerHTML = `<i>${ic(type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check', 16)}</i><span>${esc(msg)}</span>`;
  $('#toasts').append(t); setTimeout(() => t.remove(), 3500);
}
