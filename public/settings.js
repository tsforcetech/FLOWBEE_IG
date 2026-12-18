import { $, $$, esc, ask, toast, openLayer, initials, fmt } from './ui.js?v=dev';
import { ctx } from './state.js?v=dev';
import { openPlans } from './plans.js?v=dev';

const SECTIONS = [
  { id: 'profile', label: 'Profile', icon: '👤', words: 'name email account workspace sign out' },
  { id: 'billing', label: 'Billing', icon: '🧾', words: 'plan upgrade subscription invoice usage' },
  { id: 'payments', label: 'Payments', icon: '💳', words: 'stripe checkout pay sell' },
  { id: 'connected', label: 'Connected tools', icon: '🔌', words: 'instagram facebook whatsapp connect disconnect accounts meta' },
  { id: 'integrations', label: 'Integrations', icon: '🧩', words: 'zapier sheets webhook slack api' },
  { id: 'notifications', label: 'Notification', icon: '🔔', words: 'email alerts failed summary' },
  { id: 'security', label: 'Security', icon: '🛡️', words: 'devices sessions sign out password' },
];
const NOTIFY = [
  ['failed', 'Failed DMs', 'Email me when a DM could not be delivered'],
  ['connection', 'Connection issues', 'Email me if Instagram disconnects or needs to be renewed'],
  ['weekly', 'Weekly summary', 'A weekly recap of DMs sent and new leads'],
  ['product', 'Product updates', 'News about new flowbee.io features'],
];
const NOTIFY_DEFAULT = { failed: true, connection: true, weekly: false, product: true };
const SITE = 'https://flowbee.io';

let layer, current = 'profile';

const card = (title, body, extra = '') => `<div class="scard ${extra}">${title ? `<div class="scard-h">${title}</div>` : ''}<div class="scard-b">${body}</div></div>`;
const row = (icon, title, sub, action) => `<div class="trow"><div class="tico">${icon}</div><div class="tinfo"><b>${title}</b><small>${sub}</small></div><div class="tact">${action}</div></div>`;

function deviceInfo() {
  const ua = navigator.userAgent;
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Device';
  return `${br} · ${os}`;
}

const VIEWS = {
  profile() {
    const u = ctx.user || {};
    return `<h1>Profile</h1>` + card('Your account', `
      <div class="who"><div class="big-avatar">${u.photo ? `<img src="${esc(u.photo)}" alt="">` : esc(initials(u.name))}</div>
        <div><b>${esc(u.name || 'Your name')}</b><div class="muted">${esc(u.email || '')}</div></div></div>
      <div class="kv"><div>Sign-in method</div><div>${u.demo ? 'Demo (local only)' : 'Google'}</div>
        <div>Member since</div><div>${u.created ? esc(fmt(u.created)) : '—'}</div></div>`)
      + `<div class="srow"><button class="btn danger-o" id="s-signout">Sign out</button></div>`;
  },
  billing() {
    const a = ctx.automations, sent = a.reduce((n, x) => n + (x.stats?.sent || 0), 0);
    return `<h1>Billing</h1>` + card('', `
      <div class="plan-now"><small class="muted">Your plan</small><h2>Free plan</h2>
        <p class="muted">Everything you need to start automating Instagram DMs. Upgrade when you need more.</p>
        <button class="btn primary" id="s-upgrade">Upgrade plan</button></div>`)
      + card('Usage', `<div class="kv"><div>Active automations</div><div>${a.filter((x) => x.enabled).length}</div><div>DMs sent (all time)</div><div>${sent}</div><div>Instagram accounts</div><div>${ctx.accounts.length} / 1</div></div>`);
  },
  payments() {
    return `<h1>Payments</h1>` + card('Accept payments in DMs', `<p class="muted">Send a payment link inside an automated DM and get paid by Stripe. We are building this next.</p>`
      + row('<span class="chip-ico stripe">S</span>', 'Stripe', 'Cards, UPI and wallets', '<span class="pill soon">Coming soon</span>'), 'tight');
  },
  connected() {
    const acc = ctx.accounts[0];
    const ig = acc
      ? row('<span class="chip-ico ig">📸</span>', `@${esc(acc.username)} <span class="pill ok">Connected</span>`, 'Used for AutoDM · comments, stories, lives and DMs', '<button class="btn danger-o" id="s-disconnect">Disconnect</button>')
      : row('<span class="chip-ico ig">📸</span>', 'Instagram', 'For AutoDM and your posts', '<button class="btn primary" id="s-connect">Connect</button>');
    return `<h1>Connected tools</h1>` + card('Your accounts', `<p class="muted">The accounts flowbee.io uses to send and receive messages.</p>
      <div class="sub-h">${acc ? 'Connected' : 'Nothing connected yet'}</div>
      ${ig}
      ${row('<span class="chip-ico fb">f</span>', 'Facebook Page', 'Messenger automation', '<span class="pill soon">Coming soon</span>')}
      ${row('<span class="chip-ico wa">✆</span>', 'WhatsApp Business', 'Official API, click-to-chat flows', `<a class="btn" href="${SITE}" target="_blank" rel="noopener">Open flowbee.io</a>`)}`, 'tight');
  },
  integrations() {
    const locked = [['Zapier', 'Connect flowbee.io to 500+ apps', '⚡'], ['Google Sheets', 'Send every new lead to a sheet', '📊'], ['Webhooks', 'Post events to your own server', '🔗'], ['Slack', 'Get alerts in your workspace', '💬']];
    return `<h1>Integrations</h1>` + card('Marketing integrations', locked.map(([t, s, i]) => row(`<span class="chip-ico">${i}</span>`, t, s, '<button class="btn" data-unlock>🔒 Unlock</button>')).join(''), 'tight');
  },
  notifications() {
    const n = { ...NOTIFY_DEFAULT, ...(ctx.prefs.notify || {}) };
    return `<h1>Notification</h1>` + card(`<span>Notify me about</span><span class="colh">Email</span>`, NOTIFY.map(([k, t, s]) => `
      <label class="nrow"><div><b>${t}</b><small>${s}</small></div><input type="checkbox" class="chk" data-n="${k}" ${n[k] ? 'checked' : ''}></label>`).join(''), 'tight hdr-split')
      + `<p class="small muted">Your choices are saved to your account. Email delivery is being set up, so alerts will start arriving once it is live.</p>`;
  },
  security() {
    const u = ctx.user || {};
    return `<h1>Security</h1>` + card('Your devices', `
      <p class="muted">Everywhere you are signed in right now.</p>
      <div class="dev"><div class="tico">💻</div><div class="tinfo"><b>${esc(deviceInfo())} <span class="pill ok">This device</span></b>
        <small>${u.lastSignIn ? 'Signed in ' + esc(fmt(u.lastSignIn)) : 'Signed in now'}</small></div></div>
      <button class="btn danger-o" id="s-revoke">Sign out of all devices</button>
      <p class="small muted">Ends every session, including this one and any you cannot see here. You will sign in again afterwards.</p>`);
  },
};

function bind() {
  const c = $('#settings-content');
  $('#s-signout')?.addEventListener('click', async () => { if (await ask({ title: 'Sign out?', text: 'You will need to sign in again to manage your automations.', ok: 'Sign out' })) ctx.store.signOut(); });
  $('#s-upgrade')?.addEventListener('click', openPlans);
  $('#s-connect')?.addEventListener('click', () => ctx.store.connect());
  $$('[data-unlock]', c).forEach((b) => (b.onclick = openPlans));
  $('#s-disconnect')?.addEventListener('click', async () => {
    const a = ctx.accounts[0];
    if (!(await ask({ title: `Disconnect @${a.username}?`, text: 'All automations on this account will be paused and no more DMs will be sent. You can reconnect any time.', ok: 'Disconnect', danger: true }))) return;
    try { await ctx.store.disconnect(a.igUserId || a.id); toast('Instagram disconnected'); }
    catch { toast('Could not disconnect. Please try again.', 'error'); }
  });
  $$('[data-n]', c).forEach((el) => (el.onchange = async () => {
    const notify = { ...NOTIFY_DEFAULT, ...(ctx.prefs.notify || {}) };
    $$('[data-n]', c).forEach((x) => (notify[x.dataset.n] = x.checked));
    try { await ctx.store.savePrefs({ notify }); toast('Preferences saved'); } catch { toast('Could not save. Please try again.', 'error'); }
  }));
  $('#s-revoke')?.addEventListener('click', async () => {
    if (!(await ask({ title: 'Sign out of all devices?', text: 'Every session ends, including this one. You will need to sign in again.', ok: 'Sign out everywhere', danger: true }))) return;
    try { await ctx.store.revokeAll(); toast('Signed out of all devices', 'info'); } catch { toast('Could not sign out. Please try again.', 'error'); }
  });
}

export function renderSettings() {
  if (!layer) return;
  const q = $('#settings-search').value.trim().toLowerCase();
  const shown = SECTIONS.filter((s) => !q || (s.label + ' ' + s.words).toLowerCase().includes(q));
  $('#settings-nav').innerHTML = shown.map((s) => `<a href="#settings/${s.id}" class="${s.id === current ? 'on' : ''}"><i>${s.icon}</i>${s.label}</a>`).join('') || '<p class="muted small pad">No settings match.</p>';
  $('#settings-content').innerHTML = (VIEWS[current] || VIEWS.profile)();
  bind();
}

export function openSettings(section = 'profile') {
  current = VIEWS[section] ? section : 'profile';
  if (!layer) {
    $('#settings-search').value = '';
    layer = openLayer($('#settings'), { backdrop: false, onClose: () => { layer = null; location.hash = ctx.returnHash || '#home'; } });
  }
  renderSettings();
}
export const settingsOpen = () => !!layer;
export function closeSettings() { layer?.close(); }

export function initSettings() {
  $('#settings-close').onclick = closeSettings;
  $('#settings-search').addEventListener('input', renderSettings);
  $('#settings-search').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const first = $('#settings-nav a'); if (first) location.hash = first.getAttribute('href');
  });
}
