import { $, esc, openLayer } from './ui.js?v=dev';
import { ctx } from './state.js?v=dev';

let layer, items = [], sel = 0;
const go = (h) => () => { location.hash = h; };

function commands() {
  return [
    { t: 'Home', h: 'Overview and next steps', run: go('#home') },
    { t: 'AutoDM · Automations', h: 'Comment, story, live and DM automations', run: go('#automations') },
    { t: 'AutoDM · Activity', h: 'Every DM the bot tried to send', run: go('#activity') },
    { t: 'Posts & Reels', h: 'Preview your content and automate any post', run: go('#posts') },
    { t: 'Leads', h: 'People who triggered an automation', run: go('#leads') },
    { t: 'Create automation', h: 'Open the automation builder', run: () => ctx.openCreate() },
    { t: ctx.accounts.length ? 'Reconnect Instagram' : 'Connect Instagram', h: 'Settings · Connected tools', run: go('#settings/connected') },
    { t: 'Settings · Profile', h: 'Your account', run: go('#settings/profile') },
    { t: 'Settings · Billing', h: 'Plan and upgrade', run: go('#settings/billing') },
    { t: 'Settings · Notifications', h: 'Email alerts', run: go('#settings/notifications') },
    { t: 'Settings · Security', h: 'Devices and sessions', run: go('#settings/security') },
  ];
}

function draw() {
  const q = $('#pal-input').value.trim().toLowerCase();
  items = commands().filter((c) => !q || (c.t + ' ' + c.h).toLowerCase().includes(q));
  sel = Math.min(sel, Math.max(items.length - 1, 0));
  $('#pal-list').innerHTML = items.map((c, i) => `<li class="${i === sel ? 'on' : ''}" data-i="${i}"><b>${esc(c.t)}</b><span>${esc(c.h)}</span></li>`).join('') || '<li class="none">No matches</li>';
}
function run(i) { const c = items[i]; if (!c) return; layer.close(); c.run(); }

export function openPalette() {
  if (!$('#palette').classList.contains('hidden')) return;
  sel = 0; $('#pal-input').value = ''; draw();
  layer = openLayer($('#palette'));
  $('#pal-input').focus();
}
export function initPalette() {
  $('#pal-input').addEventListener('input', () => { sel = 0; draw(); });
  $('#pal-input').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    if (e.key === 'Enter') run(sel);
  });
  $('#pal-list').addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) run(+li.dataset.i); });
  document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); } });
  $('#btn-search').onclick = openPalette;
}
