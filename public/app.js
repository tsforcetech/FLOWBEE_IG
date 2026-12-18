// flowbee.io · Instagram DM automation preview
import { firebaseConfig } from './firebase-config.js';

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
      dmMessage: "Hey {{name}}! 👋 Here's your free guide:", buttons: [{ title: 'Get the guide', url: 'https://example.com/guide' }], publicReplies: ['Check your DMs! 📩'], enabled: true, stats: { triggered: 42, sent: 40 } }],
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

// ---------------- UI ----------------
let store, accounts = [], automations = [], logs = [];

function renderAccount() {
  const el = $('#account-chip');
  el.innerHTML = accounts.length
    ? `<span class="chip"><span class="dot"></span>@${esc(accounts[0].username)}</span>`
    : `<button class="btn" id="btn-connect">Connect Instagram</button>`;
  $('#btn-connect')?.addEventListener('click', () => store.connect());
  const b = $('#banner');
  if (!accounts.length) { b.classList.remove('hidden'); b.textContent = 'Connect your Instagram professional account to start sending DMs.'; }
  else b.classList.add('hidden');
}

function renderAutomations() {
  const sum = (k) => automations.reduce((n, a) => n + (a.stats?.[k] || 0), 0);
  const trig = sum('triggered'), sent = sum('sent');
  $('#stats').innerHTML = [[automations.filter((a) => a.enabled).length, 'Active automations'], [trig, 'Triggered'], [trig ? Math.round((sent / trig) * 100) + '%' : '–', 'Delivered']]
    .map(([n, l]) => `<div class="card stat"><b>${n}</b><span>${l}</span></div>`).join('');
  $('#list').innerHTML = automations.length ? automations.map((a) => `
    <div class="card auto">
      <div>
        <h3>${esc(a.name)}</h3>
        <div class="tags">
          <span class="tag">${a.trigger === 'dm' ? '✉️ Incoming DM' : '💬 Comment' + (a.mediaId ? ' · specific post' : ' · any post')}</span>
          ${(a.keywords || []).map((k) => `<span class="tag k">${esc(k)}</span>`).join('') || '<span class="tag">any text</span>'}
          ${(a.buttons || []).length ? `<span class="tag">🔗 ${a.buttons.length} button${a.buttons.length > 1 ? 's' : ''}</span>` : ''}
          <span class="tag">${a.stats?.sent || 0} sent</span>
        </div>
      </div>
      <div class="row"><button class="switch ${a.enabled ? 'on' : ''}" data-toggle="${a.id}" aria-label="toggle"></button>
        <button class="mini" data-del="${a.id}">Delete</button></div>
    </div>`).join('') : `<div class="card empty">No automations yet. Create your first one 👆</div>`;
}

function renderLogs() {
  $('#log-table').innerHTML = `<tr><th>When</th><th>Automation</th><th>User</th><th>Said</th><th>Status</th></tr>` +
    (logs.map((l) => `<tr><td>${new Date(l.createdAt).toLocaleString()}</td><td>${esc(l.automationName)}</td><td>${esc(l.who || '')}</td>
      <td>${esc(l.input)}</td><td class="st ${l.status}">${l.status}${l.error ? ' · ' + esc(l.error) : ''}</td></tr>`).join('') ||
      `<tr><td colspan="5" class="muted">Nothing yet.</td></tr>`);
}

function route() {
  const v = location.hash.slice(1) === 'activity' ? 'activity' : 'automations';
  ['automations', 'activity'].forEach((n) => $('#view-' + n).classList.toggle('hidden', n !== v));
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === v));
}

// ----- modal -----
let trigger = 'comment';
const form = () => $('#form');
// "Title | https://url" per line -> [{title, url}] (max 3, http(s) only, title <= 20)
const parseButtons = (s) => s.split('\n').map((l) => l.split('|').map((x) => x.trim()))
  .filter(([t, u]) => t && /^https?:\/\/\S+$/i.test(u || '')).slice(0, 3).map(([title, url]) => ({ title: title.slice(0, 20), url }));

function preview() {
  const f = form(), kw = f.keywords.value.split(',')[0].trim();
  const msg = f.dmMessage.value.replace(/\{\{\s*name\s*\}\}/g, 'asha.k');
  $('#pv-btns').innerHTML = parseButtons(f.buttons.value).map((b) => `<div class="pv-btn">${esc(b.title)}</div>`).join('');
  $('#pv-trigger').textContent = kw || (trigger === 'dm' ? 'Hi' : 'Nice post!');
  $('#pv-dm').textContent = msg;
  $('#pv-user').textContent = accounts[0]?.username || 'your_account';
}
function setTrigger(t) {
  trigger = t;
  document.querySelectorAll('#seg-trigger button').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
  $('#media-field').classList.toggle('hidden', t === 'dm');
  $('#reply-field').classList.toggle('hidden', t === 'dm');
  preview();
}
const openModal = () => { form().reset(); setTrigger('comment'); $('#modal').classList.remove('hidden'); preview(); };
const closeModal = () => $('#modal').classList.add('hidden');

async function submit(e) {
  e.preventDefault();
  if (!accounts.length) { alert('Connect your Instagram account first.'); return; }
  const f = form();
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  await store.saveAutomation({
    igUserId: accounts[0].igUserId || accounts[0].id,
    name: f.name.value.trim(), trigger,
    mediaId: trigger === 'comment' ? f.mediaId.value.trim() : '',
    keywords: f.keywords.value.split(',').map((k) => k.trim()).filter(Boolean),
    matchType: f.matchType.value, dmMessage: f.dmMessage.value.trim(), buttons: parseButtons(f.buttons.value),
    publicReplies: trigger === 'comment' ? lines(f.publicReplies.value) : [],
    enabled: true,
  });
  closeModal();
}

function wire() {
  $('#btn-new').onclick = openModal;
  $('#btn-cancel').onclick = closeModal;
  $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
  $('#form').addEventListener('input', preview);
  $('#form').addEventListener('submit', submit);
  document.querySelectorAll('#seg-trigger button').forEach((b) => (b.onclick = () => setTrigger(b.dataset.v)));
  $('#list').addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]'), d = e.target.closest('[data-del]');
    if (t) store.setEnabled(t.dataset.toggle, !t.classList.contains('on'));
    if (d && confirm('Delete this automation?')) store.remove(d.dataset.del);
  });
  $('#btn-signout').onclick = () => store.signOut();
  window.addEventListener('hashchange', route);
}

async function main() {
  store = firebaseConfig ? await makeFirebaseStore() : makeDemoStore();
  $('#btn-signin').onclick = () => store.signIn();
  store.onAuth((user) => {
    $('#login').classList.toggle('hidden', !!user);
    $('#app').classList.toggle('hidden', !user);
    if (!user) return;
    $('#mode-badge').textContent = store.demo ? 'Demo mode · local only' : 'Live';
    wire(); route();
    store.watchAccounts((l) => { accounts = l; renderAccount(); });
    store.watchAutomations((l) => { automations = l; renderAutomations(); });
    store.watchLogs((l) => { logs = l; renderLogs(); });
    const c = new URLSearchParams(location.search).get('connect');
    if (c === 'error') alert('Instagram connection failed. Check the function logs.');
  });
}
main();
