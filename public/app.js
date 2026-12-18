import { firebaseConfig } from './firebase-config.js?v=dev';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------- Data layer: Firebase, or demo (localStorage) ----------------
async function makeFirebaseStore() {
  const V = '10.14.1';
  const [{ initializeApp }, A, F, Fn] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-functions.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app), db = F.getFirestore(app), fns = Fn.getFunctions(app);
  const mine = (col, extra = []) => F.query(F.collection(db, col), F.where('ownerUid', '==', auth.currentUser.uid), ...extra);
  const snapList = (q, cb) => F.onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  return {
    demo: false,
    onAuth: (cb) => A.onAuthStateChanged(auth, cb),
    signIn: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    signOut: () => A.signOut(auth),
    watchAccounts: (cb) => snapList(mine('accounts'), cb),
    watchAutomations: (cb) => snapList(mine('automations'), cb),
    watchLogs: (cb) => snapList(mine('logs', [F.orderBy('createdAt', 'desc'), F.limit(100)]), (l) =>
      cb(l.map((x) => ({ ...x, createdAt: x.createdAt?.toMillis?.() ?? Date.now() })))),
    saveAutomation: (a) => F.addDoc(F.collection(db, 'automations'), { ...a, ownerUid: auth.currentUser.uid, stats: { triggered: 0, sent: 0 }, createdAt: F.serverTimestamp() }),
    setEnabled: (id, enabled) => F.updateDoc(F.doc(db, 'automations', id), { enabled }),
    remove: (id) => F.deleteDoc(F.doc(db, 'automations', id)),
    connect: async () => { const r = await Fn.httpsCallable(fns, 'getConnectUrl')(); location.href = r.data.url; },
  };
}

function makeDemoStore() {
  const KEY = 'dm-demo';
  const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') || seed();
  const save = (d) => { localStorage.setItem(KEY, JSON.stringify(d)); subs.forEach((f) => f()); };
  const subs = new Set();
  const seed = () => ({
    signedIn: false, connected: true,
    automations: [{ id: 'a1', name: 'Free guide giveaway', trigger: 'comment', mediaId: '', keywords: ['guide', 'link'], matchType: 'contains',
      dmMessage: "Hey {{name}}! 👋 Here's your free guide:", buttons: [{ title: 'Get the guide', url: 'https://example.com/guide' }], publicReplies: ['Check your DMs! 📩'], enabled: true, stats: { triggered: 42, sent: 40 } },
      { id: 'a2', name: 'Story replies', trigger: 'story', mediaId: '', keywords: [], matchType: 'contains', dmMessage: 'Thanks for replying to my story! 🐝', buttons: [], publicReplies: [], enabled: true, stats: { triggered: 7, sent: 7 } }],
    logs: [
      { id: 'l1', type: 'comment', who: 'asha.k', automationName: 'Free guide giveaway', input: 'send me the guide pls', status: 'sent', createdAt: Date.now() - 6e4 * 5 },
      { id: 'l2', type: 'comment', who: 'rahul_m', automationName: 'Free guide giveaway', input: 'link', status: 'failed', error: 'User not found', createdAt: Date.now() - 6e4 * 90 },
    ],
  });
  const watch = (pick) => (cb) => { const f = () => cb(pick(load())); subs.add(f); f(); return () => subs.delete(f); };
  return {
    demo: true,
    onAuth: (cb) => { cb(load().signedIn ? { displayName: 'Demo user' } : null); },
    signIn: () => { const d = load(); d.signedIn = true; save(d); location.reload(); },
    signOut: () => { const d = load(); d.signedIn = false; save(d); location.reload(); },
    watchAccounts: watch((d) => (d.connected ? [{ id: '1', username: 'your_account' }] : [])),
    watchAutomations: watch((d) => d.automations),
    watchLogs: watch((d) => d.logs),
    saveAutomation: (a) => { const d = load(); d.automations.unshift({ ...a, id: 'a' + Date.now(), stats: { triggered: 0, sent: 0 } }); save(d); },
    setEnabled: (id, en) => { const d = load(); d.automations.find((a) => a.id === id).enabled = en; save(d); },
    remove: (id) => { const d = load(); d.automations = d.automations.filter((a) => a.id !== id); save(d); },
    connect: () => { const d = load(); d.connected = true; save(d); },
  };
}

// ---------------- Dialogs & toasts (no native alert/confirm) ----------------
function ask({ title, text = '', ok = 'OK', cancel = 'Cancel', danger = false, icon = danger ? '!' : '?' }) {
  return new Promise((resolve) => {
    const d = $('#dialog'), box = $('.dlg', d);
    box.classList.toggle('danger', danger);
    $('#dlg-ico').textContent = icon; $('#dlg-title').textContent = title; $('#dlg-text').textContent = text;
    const okB = $('#dlg-ok'), noB = $('#dlg-cancel');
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
function toast(msg, type = 'success') {
  const t = document.createElement('div');
  t.className = 'toast ' + type; t.innerHTML = `<i>${type === 'error' ? '!' : type === 'info' ? 'i' : '✓'}</i><span>${esc(msg)}</span>`;
  $('#toasts').append(t); setTimeout(() => t.remove(), 3500);
}

// ---------------- UI ----------------
let store, accounts = [], automations = [], logs = [];
let subtab = 'comment', trigger = 'comment';

const TRIGGERS = {
  comment: { label: '💬 Comment', title: 'Turn your posts and reels into conversations', text: 'Automatically DM everyone who comments a keyword on your content and build real connections effortlessly.' },
  story: { label: '📸 Story reply', title: 'Never leave a story reply on read', text: 'Send an instant DM when someone replies to your story.' },
  live: { label: '🔴 IG Live', title: 'Capture leads while you are live', text: 'DM viewers who comment a keyword during your Instagram Live. Replies work only while the broadcast is running.' },
  dm: { label: '✉️ Incoming DM', title: 'Answer DMs automatically', text: 'Reply instantly when someone messages you a keyword.' },
};
const ART = `<svg viewBox="0 0 466 266" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#FFC931"/><stop offset="1" stop-color="#FF8A00"/></linearGradient></defs>
<rect width="466" height="266" fill="url(#g)"/><rect x="150" y="20" width="166" height="260" rx="22" fill="#111"/><rect x="158" y="32" width="150" height="240" rx="14" fill="#fff"/>
<rect x="172" y="52" width="80" height="26" rx="13" fill="#EFEFEF"/><rect x="214" y="90" width="82" height="40" rx="14" fill="#FFC931"/><rect x="214" y="138" width="82" height="22" rx="11" fill="#fff" stroke="#111" stroke-width="2"/>
<circle cx="140" cy="190" r="38" fill="#fff"/><path d="M122 182a18 16 0 1 1 8 14l-10 6 3-10a16 16 0 0 1-1-10z" fill="none" stroke="#111" stroke-width="5" stroke-linejoin="round"/></svg>`;

const side = () => location.hash.slice(1) === 'leads' ? 'leads' : 'autodm';
const view = () => ({ activity: 'activity', settings: 'settings', leads: 'leads' }[location.hash.slice(1)] || 'automations');

function renderConnect() {
  const el = $('#connect-card');
  el.innerHTML = accounts.length
    ? `<div class="cbar"><div class="cico">📸</div><div><small>✦ Instagram connected</small><b><span class="ok-dot"></span>@${esc(accounts[0].username)} is ready to send DMs</b></div></div>`
    : `<div class="cbar"><div class="cico">📸</div><div><small>✦ Step 1</small><b>Connect your Instagram professional account to start sending DMs</b></div><button class="btn primary" id="btn-connect">Connect Instagram →</button></div>`;
  $('#btn-connect')?.addEventListener('click', () => store.connect());
}

function renderAutomations() {
  const sum = (k) => automations.reduce((n, a) => n + (a.stats?.[k] || 0), 0);
  const trig = sum('triggered'), sent = sum('sent');
  $('#stats').innerHTML = [[automations.filter((a) => a.enabled).length, 'Active automations'], [trig, 'Triggered'], [trig ? Math.round((sent / trig) * 100) + '%' : '–', 'Delivered']]
    .map(([n, l]) => `<div class="card stat"><b>${n}</b><span>${l}</span></div>`).join('');
  document.querySelectorAll('#subtabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === subtab));
  const items = automations.filter((a) => a.trigger === subtab), T = TRIGGERS[subtab];
  $('#tab-body').innerHTML = items.length
    ? `<div class="list">${items.map(autoCard).join('')}</div><div class="addrow"><button class="btn" data-setup>＋ Add another</button></div>`
    : `<div class="empty">${ART}<h3>${T.title}</h3><p>${T.text}</p><button class="btn primary" data-setup>Setup automation</button></div>`;
}
const autoCard = (a) => `
  <div class="card auto">
    <div><h3>${esc(a.name)}</h3>
      <div class="tags">
        ${a.trigger === 'comment' ? `<span class="tag">${a.mediaId ? 'specific post' : 'any post'}</span>` : ''}
        ${(a.keywords || []).map((k) => `<span class="tag k">${esc(k)}</span>`).join('') || '<span class="tag">any text</span>'}
        ${(a.buttons || []).length ? `<span class="tag">🔗 ${a.buttons.length} button${a.buttons.length > 1 ? 's' : ''}</span>` : ''}
        <span class="tag">${a.stats?.sent || 0} sent</span>
      </div></div>
    <div class="row"><button class="switch ${a.enabled ? 'on' : ''}" data-toggle="${a.id}" aria-label="toggle"></button>
      <button class="mini" data-del="${a.id}">Delete</button></div>
  </div>`;

function renderLogs() {
  $('#log-table').innerHTML = `<tr><th>When</th><th>Type</th><th>Automation</th><th>User</th><th>Said</th><th>Status</th></tr>` +
    (logs.map((l) => `<tr><td>${new Date(l.createdAt).toLocaleString()}</td><td>${TRIGGERS[l.type]?.label || esc(l.type)}</td><td>${esc(l.automationName)}</td><td>${esc(l.who || '')}</td>
      <td>${esc(l.input)}</td><td class="st ${l.status}">${l.status}${l.error ? ' · ' + esc(l.error) : ''}</td></tr>`).join('') ||
      `<tr><td colspan="6" class="muted">Nothing yet. Activity shows up here when someone triggers an automation.</td></tr>`);
}

function renderLeads() {
  const by = new Map();
  [...logs].sort((a, b) => a.createdAt - b.createdAt).forEach((l) => {
    const k = l.who || 'unknown', e = by.get(k) || { who: k, n: 0 };
    by.set(k, { ...e, n: e.n + 1, last: l.input, auto: l.automationName, at: l.createdAt });
  });
  const rows = [...by.values()].sort((a, b) => b.at - a.at);
  $('#leads-table').innerHTML = `<tr><th>User</th><th>Messages</th><th>Last said</th><th>Automation</th><th>Last seen</th></tr>` +
    (rows.map((r) => `<tr><td><b>${esc(r.who)}</b></td><td>${r.n}</td><td>${esc(r.last)}</td><td>${esc(r.auto)}</td><td>${new Date(r.at).toLocaleString()}</td></tr>`).join('') ||
      `<tr><td colspan="5" class="muted">No leads yet. Everyone who triggers an automation lands here.</td></tr>`);
}

function renderSettings() {
  const origin = location.origin;
  $('#settings-box').innerHTML = `<h2>Settings</h2>
    <div class="kv">
      <div>Instagram account</div><div>${accounts.length ? '<span class="ok-dot"></span>@' + esc(accounts[0].username) : 'Not connected'}</div>
      <div>Mode</div><div>${store.demo ? 'Demo — data stays in this browser, no real DMs are sent' : 'Live'}</div>
      <div>Webhook URL</div><div><code>${esc(origin)}/api/webhook</code></div>
      <div>OAuth redirect</div><div><code>${esc(origin)}/api/ig/callback</code></div>
      <div>Webhook fields</div><div><code>comments</code> <code>live_comments</code> <code>messages</code></div>
    </div>
    <div class="addrow" style="text-align:left">${accounts.length ? '' : '<button class="btn primary" id="btn-connect2">Connect Instagram</button>'}</div>`;
  $('#btn-connect2')?.addEventListener('click', () => store.connect());
}

function route() {
  const v = view();
  $('#view-autodm').classList.toggle('hidden', v === 'leads');
  $('#view-leads').classList.toggle('hidden', v !== 'leads');
  $('.top h1').textContent = v === 'leads' ? 'Leads' : 'AutoDM';
  ['automations', 'activity', 'settings'].forEach((n) => $('#view-' + n).classList.toggle('hidden', n !== v));
  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === v));
  document.querySelectorAll('[data-side]').forEach((a) => a.classList.toggle('on', a.dataset.side === side()));
}

// ----- modal -----
const form = () => $('#form');
const parseButtons = (s) => s.split('\n').map((l) => l.split('|').map((x) => x.trim()))
  .filter(([t, u]) => t && /^https?:\/\/\S+$/i.test(u || '')).slice(0, 3).map(([title, url]) => ({ title: title.slice(0, 20), url }));

function preview() {
  const f = form(), kw = f.keywords.value.split(',')[0].trim();
  $('#pv-dm').textContent = f.dmMessage.value.replace(/\{\{\s*name\s*\}\}/g, 'asha.k');
  $('#pv-btns').innerHTML = parseButtons(f.buttons.value).map((b) => `<div class="pv-btn">${esc(b.title)}</div>`).join('');
  $('#pv-trigger').textContent = kw || ({ dm: 'Hi', story: '🔥🔥', live: 'link', comment: 'Nice post!' }[trigger]);
  $('#pv-user').textContent = accounts[0]?.username || 'your_account';
}
function setTrigger(t) {
  trigger = t;
  document.querySelectorAll('#seg-trigger button').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
  $('#media-field').classList.toggle('hidden', t !== 'comment');
  $('#reply-field').classList.toggle('hidden', t !== 'comment');
  preview();
}
const openModal = (t = subtab) => { form().reset(); setTrigger(t); $('#modal').classList.remove('hidden'); document.body.classList.add('lock'); preview(); form().name.focus(); };
const closeModal = () => { $('#modal').classList.add('hidden'); document.body.classList.remove('lock'); };

async function submit(e) {
  e.preventDefault();
  if (!accounts.length) {
    if (await ask({ title: 'Connect Instagram first', text: 'Link your Instagram professional account so automations have somewhere to send from.', ok: 'Connect Instagram', icon: '📸' })) store.connect();
    return;
  }
  const f = form(), lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  await store.saveAutomation({
    igUserId: accounts[0].igUserId || accounts[0].id,
    name: f.name.value.trim(), trigger,
    mediaId: trigger === 'comment' ? f.mediaId.value.trim() : '',
    keywords: f.keywords.value.split(',').map((k) => k.trim()).filter(Boolean),
    matchType: f.matchType.value, dmMessage: f.dmMessage.value.trim(), buttons: parseButtons(f.buttons.value),
    publicReplies: trigger === 'comment' ? lines(f.publicReplies.value) : [],
    enabled: true,
  });
  subtab = trigger; closeModal(); renderAutomations(); toast('Automation created and turned on');
}

function wire() {
  $('#btn-new').onclick = () => openModal(subtab);
  $('#btn-cancel').onclick = closeModal;
  $('#btn-close').onclick = closeModal;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal(); });
  $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
  $('#form').addEventListener('input', preview);
  $('#form').addEventListener('submit', submit);
  document.querySelectorAll('#seg-trigger button').forEach((b) => (b.onclick = () => setTrigger(b.dataset.v)));
  $('#subtabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { subtab = b.dataset.t; renderAutomations(); } });
  $('#tab-body').addEventListener('click', (e) => {
    if (e.target.closest('[data-setup]')) return openModal(subtab);
    const t = e.target.closest('[data-toggle]'), d = e.target.closest('[data-del]');
    if (t) { const on = !t.classList.contains('on'); store.setEnabled(t.dataset.toggle, on); toast(on ? 'Automation turned on' : 'Automation paused', 'info'); }
    if (d) {
      const a = automations.find((x) => x.id === d.dataset.del);
      ask({ title: 'Delete this automation?', text: `“${a?.name || 'This automation'}” will stop replying immediately. This can’t be undone.`, ok: 'Delete', danger: true })
        .then((yes) => { if (yes) { store.remove(d.dataset.del); toast('Automation deleted'); } });
    }
  });
  $('#btn-signout').onclick = () => store.signOut();
  window.addEventListener('hashchange', route);
}

async function main() {
  store = firebaseConfig ? await makeFirebaseStore() : makeDemoStore();
  $('#btn-signin').onclick = () => store.signIn();
  let started = false;
  store.onAuth((user) => {
    $('#login').classList.toggle('hidden', !!user);
    $('#app').classList.toggle('hidden', !user);
    if (!user || started) return;
    started = true;
    $('#mode-badge').textContent = store.demo ? 'Demo mode · local only' : 'Live';
    wire(); route();
    store.watchAccounts((l) => { accounts = l; renderConnect(); renderSettings(); });
    store.watchAutomations((l) => { automations = l; renderAutomations(); });
    store.watchLogs((l) => { logs = l; renderLogs(); renderLeads(); });
    if (new URLSearchParams(location.search).get('connect') === 'error') toast('Instagram connection failed. Please try again.', 'error');
  });
}
main();
