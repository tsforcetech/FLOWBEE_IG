import { firebaseConfig } from './firebase-config.js?v=dev';
import { ctx } from './state.js?v=dev';
import { $, $$, esc, ask, toast, openLayer, initials, fmt } from './ui.js?v=dev';
import { openPlans } from './plans.js?v=dev';
import { initSettings, openSettings, closeSettings, renderSettings, settingsOpen } from './settings.js?v=dev';
import { initPalette } from './palette.js?v=dev';

// ---------------- Data layer: Firebase, or demo (localStorage) ----------------
const NOTIFY_DEFAULT = { failed: true, connection: true, weekly: false, product: true };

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
  const call = (n, d) => Fn.httpsCallable(fns, n)(d).then((r) => r.data);
  const mine = (col, extra = []) => F.query(F.collection(db, col), F.where('ownerUid', '==', auth.currentUser.uid), ...extra);
  const snapList = (q, cb) => F.onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))));
  return {
    demo: false,
    onAuth: (cb) => A.onAuthStateChanged(auth, (u) => cb(u && { name: u.displayName, email: u.email, photo: u.photoURL, lastSignIn: u.metadata.lastSignInTime, created: u.metadata.creationTime })),
    signIn: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    signOut: () => A.signOut(auth),
    watchAccounts: (cb) => snapList(mine('accounts'), cb),
    watchAutomations: (cb) => snapList(mine('automations'), cb),
    watchLogs: (cb) => snapList(mine('logs', [F.orderBy('createdAt', 'desc'), F.limit(100)]), (l) =>
      cb(l.map((x) => ({ ...x, createdAt: x.createdAt?.toMillis?.() ?? Date.now() })))),
    watchPrefs: (cb) => F.onSnapshot(F.doc(db, 'users', auth.currentUser.uid), (s) => cb(s.data() || {})),
    savePrefs: (p) => F.setDoc(F.doc(db, 'users', auth.currentUser.uid), { notify: p.notify }, { merge: true }),
    saveAutomation: (a) => F.addDoc(F.collection(db, 'automations'), { ...a, ownerUid: auth.currentUser.uid, stats: { triggered: 0, sent: 0 }, createdAt: F.serverTimestamp() }),
    setEnabled: (id, enabled) => F.updateDoc(F.doc(db, 'automations', id), { enabled }),
    remove: (id) => F.deleteDoc(F.doc(db, 'automations', id)),
    connect: async () => { const r = await call('getConnectUrl'); location.href = r.url; },
    disconnect: (igUserId) => call('disconnectInstagram', { igUserId }),
    listMedia: (igUserId) => call('listMedia', { igUserId }).then((d) => d.items),
    revokeAll: async () => { await call('revokeSessions'); await A.signOut(auth); },
  };
}

function makeDemoStore() {
  const KEY = 'dm-demo';
  const subs = new Set();
  const seed = () => ({
    signedIn: false, connected: true, prefs: { notify: NOTIFY_DEFAULT },
    automations: [
      { id: 'a1', name: 'Free guide giveaway', trigger: 'comment', mediaId: '', keywords: ['guide', 'link'], matchType: 'contains',
        dmMessage: "Hey {{name}}! 👋 Here's your free guide:", buttons: [{ title: 'Get the guide', url: 'https://example.com/guide' }], publicReplies: ['Check your DMs! 📩'], enabled: true, stats: { triggered: 42, sent: 40 } },
      { id: 'a2', name: 'Story replies', trigger: 'story', mediaId: '', keywords: [], matchType: 'contains', dmMessage: 'Thanks for replying to my story! 🐝', buttons: [], publicReplies: [], enabled: true, stats: { triggered: 7, sent: 7 } },
    ],
    logs: [
      { id: 'l1', type: 'comment', who: 'asha.k', automationName: 'Free guide giveaway', input: 'send me the guide pls', status: 'sent', createdAt: Date.now() - 6e4 * 5 },
      { id: 'l2', type: 'comment', who: 'rahul_m', automationName: 'Free guide giveaway', input: 'link', status: 'failed', error: 'User not found', createdAt: Date.now() - 6e4 * 90 },
      { id: 'l3', type: 'story', who: 'nisha.v', automationName: 'Story replies', input: '🔥🔥', status: 'sent', createdAt: Date.now() - 6e4 * 240 },
      { id: 'l4', type: 'comment', who: 'asha.k', automationName: 'Free guide giveaway', input: 'guide', status: 'sent', createdAt: Date.now() - 6e4 * 60 * 30 },
    ],
  });
  const load = () => { const d = JSON.parse(localStorage.getItem(KEY) || 'null') || seed(); d.prefs ||= { notify: NOTIFY_DEFAULT }; return d; };
  const save = (d) => { localStorage.setItem(KEY, JSON.stringify(d)); subs.forEach((f) => f()); };
  const watch = (pick) => (cb) => { const f = () => cb(pick(load())); subs.add(f); f(); return () => subs.delete(f); };
  return {
    demo: true,
    onAuth: (cb) => cb(load().signedIn ? { name: 'Demo User', email: 'demo@flowbee.io', demo: true, created: Date.now() - 864e5 * 12, lastSignIn: Date.now() - 36e5 } : null),
    signIn: () => { const d = load(); d.signedIn = true; save(d); location.reload(); },
    signOut: () => { const d = load(); d.signedIn = false; save(d); location.hash = ''; location.reload(); },
    watchAccounts: watch((d) => (d.connected ? [{ id: '1', igUserId: '1', username: 'your_account' }] : [])),
    watchAutomations: watch((d) => d.automations),
    watchLogs: watch((d) => d.logs),
    watchPrefs: watch((d) => d.prefs),
    savePrefs: (p) => { const d = load(); d.prefs = { ...d.prefs, notify: p.notify }; save(d); },
    saveAutomation: (a) => { const d = load(); d.automations.unshift({ ...a, id: 'a' + Date.now(), stats: { triggered: 0, sent: 0 } }); save(d); },
    setEnabled: (id, en) => { const d = load(); d.automations.find((a) => a.id === id).enabled = en; save(d); },
    remove: (id) => { const d = load(); d.automations = d.automations.filter((a) => a.id !== id); save(d); },
    connect: () => { const d = load(); d.connected = true; save(d); toast('Instagram connected (demo)'); },
    disconnect: () => { const d = load(); d.connected = false; d.automations.forEach((a) => (a.enabled = false)); save(d); },
    revokeAll: () => { const d = load(); d.signedIn = false; save(d); location.reload(); },
    listMedia: async () => DEMO_MEDIA,
  };
}

// ---------------- Demo media (svg thumbnails, no network) ----------------
const svgThumb = (c1, c2, emoji) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 500'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${c1}'/><stop offset='1' stop-color='${c2}'/></linearGradient></defs><rect width='400' height='500' fill='url(#g)'/><text x='200' y='300' font-size='150' text-anchor='middle'>${emoji}</text></svg>`);
const bg = (u) => `background-image:url("${String(u || '').replace(/["\\()\s']/g, (c) => encodeURIComponent(c))}")`;
const day = 864e5;
const DEMO_MEDIA = [
  { id: 'm1', kind: 'reel', caption: '5 hooks that doubled my reach 🔥 Comment GUIDE and I will DM you the full playbook!', thumb: svgThumb('#FFC931', '#FF8A00', '🎬'), videoUrl: '', permalink: 'https://instagram.com', likes: 1240, comments: 318, at: Date.now() - 2 * day },
  { id: 'm2', kind: 'post', caption: 'Behind the scenes at the studio ☕ New collection drops Friday.', thumb: svgThumb('#23D466', '#0E9F6E', '📸'), videoUrl: '', permalink: 'https://instagram.com', likes: 640, comments: 42, at: Date.now() - 5 * day },
  { id: 'm3', kind: 'reel', caption: 'Day in the life of a creator ✨ Comment LINK for my free template pack.', thumb: svgThumb('#8B5CF6', '#EC4899', '✨'), videoUrl: '', permalink: 'https://instagram.com', likes: 2310, comments: 509, at: Date.now() - 9 * day },
  { id: 'm4', kind: 'post', caption: 'Our best seller is back in stock. Tap the link in bio!', thumb: svgThumb('#38BDF8', '#2563EB', '🛍️'), videoUrl: '', permalink: 'https://instagram.com', likes: 388, comments: 27, at: Date.now() - 12 * day },
  { id: 'm5', kind: 'reel', caption: 'How I plan a month of content in 30 minutes 🗓️ Comment PLAN for the calendar.', thumb: svgThumb('#F97316', '#DC2626', '🗓️'), videoUrl: '', permalink: 'https://instagram.com', likes: 980, comments: 204, at: Date.now() - 16 * day },
  { id: 'm6', kind: 'post', caption: 'Thank you for 10k! 🎉 Giveaway inside — comment your favourite emoji.', thumb: svgThumb('#FACC15', '#CA8A04', '🎉'), videoUrl: '', permalink: 'https://instagram.com', likes: 3120, comments: 870, at: Date.now() - 21 * day },
];
const SOON = {
  inbox: ['Inbox', 'A shared inbox for every Instagram conversation your automations start. Reply manually, tag contacts and hand a chat over from the bot to a person.'],
  comments: ['Comments', 'See and manage every comment on your posts and reels in one place: reply, hide spam and turn commenters into leads.'],
  scheduler: ['Scheduler', 'Plan a month of posts and reels, publish them automatically, and arm an AutoDM on any post before it goes live.'],
  audit: ['Audit report', 'A report on your account: which content drives comments, how your automations perform, delivery and response times, and what to fix next.'],
};

// ---------------- Constants ----------------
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

let subtab = 'comment', trigger = 'comment', leadsTab = 'segments', leadSeg = 'all';
const leadQuery = { q: '', sort: 'recent' };

// ---------------- Routing ----------------
const parts = () => location.hash.slice(1).split('/');
const page = () => { const p = parts()[0]; return ['home', 'leads', 'posts', 'automations', 'activity'].includes(p) ? p : p === 'settings' ? 'settings' : 'home'; };

function route() {
  const [p, sec] = parts();
  if (p === 'settings') { if (!ctx.returnHash) ctx.returnHash = '#home'; openSettings(sec || 'profile'); return; }
  if (settingsOpen()) closeSettings();
  ctx.returnHash = '#' + page();
  const v = page(), autodm = v === 'automations' || v === 'activity';
  ['home', 'leads', 'posts', 'autodm'].forEach((n) => $('#view-' + n).classList.toggle('hidden', n !== (autodm ? 'autodm' : v)));
  $('#view-automations').classList.toggle('hidden', v !== 'automations');
  $('#view-activity').classList.toggle('hidden', v !== 'activity');
  $$('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === v));
  $$('[data-side]').forEach((a) => a.classList.toggle('on', a.dataset.side === (autodm ? 'autodm' : v)));
  document.title = ({ home: 'Home', leads: 'Leads', posts: 'Posts & Reels', automations: 'AutoDM', activity: 'Activity' }[v]) + ' · flowbee.io';
  if (v === 'posts') loadMedia();
  $('#main').scrollTo?.(0, 0);
}

// ---------------- Home ----------------
function renderHome() {
  const h = new Date().getHours(), part = h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
  const first = String(ctx.user?.name || '').split(' ')[0];
  const steps = [
    { done: ctx.accounts.length > 0, t: 'Connect your Instagram account', s: 'Link a professional account so we can send DMs for you.', cta: 'Connect', run: 'connect' },
    { done: ctx.automations.length > 0, t: 'Create your first automation', s: 'Pick a trigger, a keyword and the message to send.', cta: 'Create', run: 'create' },
    { done: ctx.logs.length > 0, t: 'Test it from another account', s: 'Comment your keyword on a post and watch the DM land.', cta: 'View activity', run: 'activity' },
  ];
  const done = steps.filter((s) => s.done).length;
  const sum = (k) => ctx.automations.reduce((n, a) => n + (a.stats?.[k] || 0), 0), trig = sum('triggered'), sent = sum('sent');
  const acc = ctx.accounts[0];
  $('#view-home').innerHTML = `
    <div class="home-grid">
      <div class="home-main">
        <p class="greet">${part === 'morning' ? '🌤️' : part === 'afternoon' ? '☀️' : '🌙'} Good ${part}${first ? ', ' + esc(first) : ''}</p>
        <h1 class="hero-h">What should we <em>focus</em> on today?</h1>
        <div class="quick">
          <button class="chip-btn" data-go="create">＋ Create automation</button>
          <button class="chip-btn" data-go="leads">👥 View leads</button>
          <button class="chip-btn" data-go="activity">🕑 See activity</button>
        </div>
        <div class="stats">${[[ctx.automations.filter((a) => a.enabled).length, 'Active automations'], [trig, 'Triggered'], [trig ? Math.round((sent / trig) * 100) + '%' : '–', 'Delivered']]
          .map(([n, l]) => `<div class="card stat"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
        <div class="card box">
          <div class="steps-h"><h2>Get started</h2><span class="muted">${done} of ${steps.length} done</span></div>
          <div class="bar"><i style="width:${(done / steps.length) * 100}%"></i></div>
          ${steps.map((s) => `<div class="step ${s.done ? 'done' : ''}"><div class="tick">${s.done ? '✓' : ''}</div><div><b>${s.t}</b><small>${s.s}</small></div>
            ${s.done ? '<span class="pill ok">Done</span>' : `<button class="btn" data-step="${s.run}">${s.cta}</button>`}</div>`).join('')}
        </div>
      </div>
      <aside class="home-rail">
        <button class="card rail-card" data-go="connected"><span class="chip-ico ig">📸</span><div><b>Connected tools</b><small>${acc ? '@' + esc(acc.username) : 'Nothing connected yet'}</small></div><i>›</i></button>
        <div class="card rail-card plan-card"><span class="dot-ok"></span><div><b>Free plan</b><small>Upgrade for unlimited automations</small></div><button class="btn primary" data-go="upgrade">Upgrade ↗</button></div>
      </aside>
    </div>`;
}

// ---------------- AutoDM ----------------
function renderConnect() {
  const a = ctx.accounts[0];
  $('#connect-card').innerHTML = a
    ? `<div class="cbar"><div class="cico">📸</div><div><small>✦ Instagram connected</small><b><span class="ok-dot"></span>@${esc(a.username)} is ready to send DMs</b></div></div>`
    : `<div class="cbar"><div class="cico">📸</div><div><small>✦ Step 1</small><b>Connect your Instagram professional account to start sending DMs</b></div><button class="btn primary" data-go="connect">Connect Instagram →</button></div>`;
}
function renderAutomations() {
  const sum = (k) => ctx.automations.reduce((n, a) => n + (a.stats?.[k] || 0), 0), trig = sum('triggered'), sent = sum('sent');
  $('#stats').innerHTML = [[ctx.automations.filter((a) => a.enabled).length, 'Active automations'], [trig, 'Triggered'], [trig ? Math.round((sent / trig) * 100) + '%' : '–', 'Delivered']]
    .map(([n, l]) => `<div class="card stat"><b>${n}</b><span>${l}</span></div>`).join('');
  $$('#subtabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === subtab));
  const items = ctx.automations.filter((a) => a.trigger === subtab), T = TRIGGERS[subtab];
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
    <div class="row"><button class="switch ${a.enabled ? 'on' : ''}" data-toggle="${a.id}" aria-label="Turn ${esc(a.name)} on or off"></button>
      <button class="mini" data-del="${a.id}">Delete</button></div>
  </div>`;

function renderLogs() {
  $('#log-table').innerHTML = `<tr><th>When</th><th>Type</th><th>Automation</th><th>User</th><th>Said</th><th>Status</th></tr>` +
    (ctx.logs.map((l) => `<tr><td>${esc(fmt(l.createdAt))}</td><td>${TRIGGERS[l.type]?.label || esc(l.type)}</td><td>${esc(l.automationName)}</td><td>${esc(l.who || '')}</td>
      <td>${esc(l.input)}</td><td class="st ${l.status}">${l.status}${l.error ? ' · ' + esc(l.error) : ''}</td></tr>`).join('') ||
      `<tr><td colspan="6" class="muted">Nothing yet. Activity shows up here when someone triggers an automation.</td></tr>`);
}

// ---------------- Leads ----------------
const SEGMENTS = [
  { id: 'all', name: 'All leads', icon: '⚡', match: () => true },
  { id: 'comment', name: 'Comment leads', icon: '💬', match: (l) => l.type === 'comment' },
  { id: 'story', name: 'Story repliers', icon: '📸', match: (l) => l.type === 'story' },
  { id: 'live', name: 'Live viewers', icon: '🔴', match: (l) => l.type === 'live' },
  { id: 'dm', name: 'DM contacts', icon: '✉️', match: (l) => l.type === 'dm' },
];
function contacts(segId) {
  const seg = SEGMENTS.find((s) => s.id === segId) || SEGMENTS[0], by = new Map();
  [...ctx.logs].filter(seg.match).sort((a, b) => a.createdAt - b.createdAt).forEach((l) => {
    const k = l.who || 'unknown', e = by.get(k) || { who: k, n: 0, types: new Set() };
    e.types.add(l.type); by.set(k, { ...e, n: e.n + 1, last: l.input, auto: l.automationName, at: l.createdAt });
  });
  return [...by.values()];
}
function renderLeads() {
  const all = contacts('all');
  const segs = SEGMENTS.map((s) => ({ ...s, list: contacts(s.id) }));
  const q = leadQuery.q.toLowerCase();
  let rows = contacts(leadSeg).filter((r) => !q || `${r.who} ${r.last} ${r.auto}`.toLowerCase().includes(q));
  rows.sort(leadQuery.sort === 'messages' ? (a, b) => b.n - a.n : leadQuery.sort === 'name' ? (a, b) => a.who.localeCompare(b.who) : (a, b) => b.at - a.at);
  $('#view-leads').innerHTML = `
    <header class="top"><h1>Leads</h1></header>
    <div class="cbar"><div class="cico">👥</div><div><small>✦ Auto-captured</small><b>Everyone who triggers an automation lands here.</b><div class="muted small">Showing your most recent 100 interactions.</div></div><button class="btn primary" data-go="create">Create automation</button></div>
    <div class="pills"><button class="pill-tab ${leadsTab === 'segments' ? 'on' : ''}" data-lt="segments">Segments (${segs.length})</button><button class="pill-tab ${leadsTab === 'contacts' ? 'on' : ''}" data-lt="contacts">All Contacts (${all.length})</button></div>
    ${leadsTab === 'segments' ? `
      <div class="card table-wrap"><table><tr><th>Segment</th><th>Contacts</th><th>Last updated</th></tr>${segs.map((s) => `
        <tr class="clickable" data-seg="${s.id}"><td><span class="seg-ico">${s.icon}</span> <b>${s.name}</b> <span class="pill dyn">Dynamic</span></td><td>${s.list.length}</td><td>${s.list.length ? esc(fmt(Math.max(...s.list.map((x) => x.at)))) : '—'}</td></tr>`).join('')}</table></div>`
    : `
      <div class="toolbar"><input id="lead-q" class="tb-search" placeholder="Search contacts" value="${esc(leadQuery.q)}">
        <label class="tb-sel">Segment <select id="lead-seg">${SEGMENTS.map((s) => `<option value="${s.id}" ${s.id === leadSeg ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
        <label class="tb-sel">Sort <select id="lead-sort"><option value="recent" ${leadQuery.sort === 'recent' ? 'selected' : ''}>Most recent</option><option value="messages" ${leadQuery.sort === 'messages' ? 'selected' : ''}>Most messages</option><option value="name" ${leadQuery.sort === 'name' ? 'selected' : ''}>Name A–Z</option></select></label>
        <button class="btn" id="lead-export">⬇ Export CSV</button></div>
      <div class="card table-wrap"><table><tr><th>User</th><th>Messages</th><th>Last said</th><th>Automation</th><th>Last seen</th></tr>${rows.map((r) => `
        <tr><td><b>${esc(r.who)}</b></td><td>${r.n}</td><td>${esc(r.last)}</td><td>${esc(r.auto)}</td><td>${esc(fmt(r.at))}</td></tr>`).join('') || `<tr><td colspan="5" class="muted">${all.length ? 'No contacts match.' : 'No leads yet.'}</td></tr>`}</table></div>`}`;
}
function exportCsv() {
  const rows = contacts(leadSeg), q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  if (!rows.length) return toast('No contacts to export yet', 'info');
  const csv = ['user,messages,last_said,automation,last_seen', ...rows.map((r) => [r.who, r.n, r.last, r.auto, new Date(r.at).toISOString()].map(q).join(','))].join('\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'leads.csv' });
  a.click(); URL.revokeObjectURL(a.href); toast(`Exported ${rows.length} contacts`);
}

// ---------------- Posts & Reels ----------------
let mediaState = 'idle', postFilter = 'all';
const mediaById = (id) => ctx.media?.find((m) => m.id === id);
async function loadMedia(force = false) {
  if (!ctx.accounts.length) { renderPosts(); return; }
  if (!force && (mediaState === 'loading' || (mediaState === 'ready' && ctx.media?.length))) return;
  mediaState = 'loading'; renderPosts();
  try { ctx.media = await ctx.store.listMedia(ctx.accounts[0].igUserId || ctx.accounts[0].id); mediaState = 'ready'; }
  catch { mediaState = 'error'; }
  renderPosts(); renderPicked();
}
const ago = (t) => { const d = Math.max(1, Math.round((Date.now() - t) / 864e5)); return d === 1 ? 'Today' : d < 30 ? `${d}d ago` : fmt(t); };
const thumbHtml = (m, cls = '') => `<div class="thumb ${m.kind === 'reel' ? 'reel' : ''} ${cls}" style="${esc(bg(m.thumb))}"></div>`;
const attachedTo = (id) => ctx.automations.filter((a) => a.trigger === 'comment' && a.mediaId === id);

function renderPosts() {
  const el = $('#view-posts');
  const head = `<div class="page-h"><div><h1>Posts &amp; Reels</h1><p class="muted">Preview your content and turn any post into an automation.</p></div>
    <button class="btn" data-reload ${mediaState === 'loading' ? 'disabled' : ''}>↻ Refresh</button></div>`;
  if (!ctx.accounts.length) { el.innerHTML = head + `<div class="card empty">${ART}<h3>Connect Instagram to see your content</h3><p>Your latest posts and reels appear here with previews.</p><button class="btn primary" data-go="connect">Connect Instagram</button></div>`; return; }
  if (mediaState === 'loading' && !ctx.media?.length) { el.innerHTML = head + `<div class="card empty"><h3>Loading your posts…</h3><p>Fetching the latest from Instagram.</p></div>`; return; }
  if (mediaState === 'error') { el.innerHTML = head + `<div class="card empty"><h3>Could not load your posts</h3><p>Instagram did not respond. Try again in a moment.</p><button class="btn primary" data-reload>Try again</button></div>`; return; }
  const list = (ctx.media || []).filter((m) => postFilter === 'all' || m.kind === postFilter);
  const cnt = (k) => (ctx.media || []).filter((m) => k === 'all' || m.kind === k).length;
  el.innerHTML = head + `<div class="pills">${[['all', 'All'], ['reel', 'Reels'], ['post', 'Posts']].map(([k, l]) => `<button class="pill-tab ${postFilter === k ? 'on' : ''}" data-filter="${k}">${l} (${cnt(k)})</button>`).join('')}</div>
    ${list.length ? `<div class="post-grid">${list.map((m) => { const n = attachedTo(m.id).length; return `
      <div class="post"><button class="thumb ${m.kind === 'reel' ? 'reel' : ''}" data-pv="${esc(m.id)}" style="${esc(bg(m.thumb))}" aria-label="Preview ${m.kind}">
        <span class="tbadge">${m.kind === 'reel' ? '🎞️ Reel' : '🖼️ Post'}</span>${n ? `<span class="tauto">⚡ ${n} automation${n > 1 ? 's' : ''}</span>` : ''}${m.kind === 'reel' ? '<span class="play">▶</span>' : ''}</button>
        <div class="post-b"><div class="cap">${esc(m.caption) || '<span class="muted">No caption</span>'}</div>
          <div class="pstats"><span>❤️ ${m.likes}</span><span>💬 ${m.comments}</span><span>${ago(m.at)}</span></div>
          <div class="row"><button class="btn" data-pv="${esc(m.id)}">Preview</button><button class="btn primary" data-auto="${esc(m.id)}">Automate</button></div></div></div>`; }).join('')}</div>`
      : `<div class="card empty"><h3>No ${postFilter === 'reel' ? 'reels' : 'posts'} yet</h3><p>New content shows up here after you publish it.</p></div>`}`;
}

let ppLayer;
function openPostPreview(id) {
  const m = mediaById(id); if (!m) return;
  const att = attachedTo(id);
  $('#pp-sheet').innerHTML = `
    <button class="x plans-x" id="pp-close" aria-label="Close">✕</button>
    <div class="media ${m.kind === 'reel' ? 'reel' : ''}">${m.videoUrl ? `<video src="${esc(m.videoUrl)}" poster="${esc(m.thumb)}" controls playsinline></video>` : `<img src="${esc(m.thumb)}" alt="">`}</div>
    <div><span class="pill soon">${m.kind === 'reel' ? '🎞️ Reel' : '🖼️ Post'}</span><h2>${ago(m.at)}</h2>
      <div class="pstats" style="font-size:14px"><span>❤️ ${m.likes} likes</span><span>💬 ${m.comments} comments</span></div>
      <p class="cap-full">${esc(m.caption) || '<span class="muted">No caption</span>'}</p>
      <div class="attached"><b>Automations on this ${m.kind}</b>${att.length ? att.map((a) => `<div class="card auto"><div><h3>${esc(a.name)}</h3><div class="tags">${(a.keywords || []).map((k) => `<span class="tag k">${esc(k)}</span>`).join('') || '<span class="tag">any text</span>'}<span class="tag">${a.stats?.sent || 0} sent</span></div></div><span class="pill ${a.enabled ? 'ok' : 'soon'}">${a.enabled ? 'On' : 'Paused'}</span></div>`).join('') : `<p class="muted small">None yet. Reply to everyone who comments a keyword.</p>`}</div>
      <div class="row"><button class="btn primary" id="pp-auto">⚡ Automate this ${m.kind}</button>${m.permalink && m.permalink !== '#' ? `<a class="btn" href="${esc(m.permalink)}" target="_blank" rel="noopener">Open on Instagram ↗</a>` : ''}</div></div>`;
  ppLayer = openLayer($('#post-preview'));
  $('#pp-close').onclick = () => ppLayer.close();
  $('#pp-auto').onclick = () => { ppLayer.close(); openCreate('comment', id); };
}

let pickLayer;
async function openPicker() {
  await loadMedia();
  const cur = form().mediaId.value, list = ctx.media || [];
  $('#picker-sheet').innerHTML = `<button class="x plans-x" id="pick-close" aria-label="Close">✕</button>
    <div class="picker-h"><h2>Choose a post or reel</h2></div><p class="muted">The automation will only run on the content you pick.</p>
    ${list.length ? `<div class="pick-grid">${list.map((m) => `<button type="button" class="pick ${m.id === cur ? 'on' : ''}" data-pick="${esc(m.id)}">${thumbHtml(m)}<small>${m.kind === 'reel' ? '🎞️' : '🖼️'} ${esc(m.caption || 'No caption')}</small></button>`).join('')}</div>`
      : '<div class="card empty"><h3>No content found</h3><p>You can still run on any post.</p></div>'}
    <div class="row end"><button type="button" class="btn" id="pick-any">Use any post</button></div>`;
  pickLayer = openLayer($('#picker'));
  $('#pick-close').onclick = () => pickLayer.close();
  $('#pick-any').onclick = () => { form().mediaId.value = ''; renderPicked(); pickLayer.close(); };
  $('#picker-sheet').onclick = (e) => { const b = e.target.closest('[data-pick]'); if (b) { form().mediaId.value = b.dataset.pick; renderPicked(); pickLayer.close(); } };
}
function renderPicked() {
  const id = form().mediaId.value, m = id && mediaById(id);
  $('#picked').innerHTML = id
    ? `<div class="mini-th" style="${m ? esc(bg(m.thumb)) : ''}">${m ? '' : '🎞️'}</div><div class="meta"><b>${m ? (m.kind === 'reel' ? 'Reel' : 'Post') : 'Selected content'}</b><span>${esc(m?.caption || id)}</span></div><button type="button" class="btn" data-pick-open>Change</button>`
    : `<div class="mini-th">🌐</div><div class="meta"><b>Any post or reel</b><span>Runs on every post you publish</span></div><button type="button" class="btn" data-pick-open>Choose post</button>`;
}

// ---------------- Sidebar user ----------------
function renderUser() {
  const u = ctx.user || {};
  $('#user-card').innerHTML = `<span class="avatar-s">${u.photo ? `<img src="${esc(u.photo)}" alt="">` : esc(initials(u.name))}</span><span class="uname"><b>${esc(u.name || 'Account')}</b><small>${ctx.store.demo ? 'Demo mode' : 'Free plan'}</small></span><i>⚙</i>`;
}

// ---------------- Create automation modal ----------------
const form = () => $('#form');
const parseButtons = (s) => s.split('\n').map((l) => l.split('|').map((x) => x.trim()))
  .filter(([t, u]) => t && /^https?:\/\/\S+$/i.test(u || '')).slice(0, 3).map(([title, url]) => ({ title: title.slice(0, 20), url }));
function preview() {
  const f = form(), kw = f.keywords.value.split(',')[0].trim();
  $('#pv-dm').textContent = f.dmMessage.value.replace(/\{\{\s*name\s*\}\}/g, 'asha.k');
  $('#pv-btns').innerHTML = parseButtons(f.buttons.value).map((b) => `<div class="pv-btn">${esc(b.title)}</div>`).join('');
  $('#pv-trigger').textContent = kw || ({ dm: 'Hi', story: '🔥🔥', live: 'link', comment: 'Nice post!' }[trigger]);
  $('#pv-user').textContent = ctx.accounts[0]?.username || 'your_account';
}
function setTrigger(t) {
  trigger = t;
  $$('#seg-trigger button').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
  $('#media-field').classList.toggle('hidden', t !== 'comment');
  $('#reply-field').classList.toggle('hidden', t !== 'comment');
  preview();
}
let createLayer;
function openCreate(t = subtab, mediaId = '') {
  form().reset(); form().mediaId.value = mediaId; renderPicked(); setTrigger(t); preview();
  createLayer = openLayer($('#modal'));
  form().name.focus();
}
ctx.openCreate = () => openCreate(subtab);

async function submit(e) {
  e.preventDefault();
  if (!ctx.accounts.length) {
    if (await ask({ title: 'Connect Instagram first', text: 'Link your Instagram professional account so automations have somewhere to send from.', ok: 'Connect Instagram', icon: '📸' })) ctx.store.connect();
    return;
  }
  const f = form(), lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  await ctx.store.saveAutomation({
    igUserId: ctx.accounts[0].igUserId || ctx.accounts[0].id,
    name: f.name.value.trim(), trigger,
    mediaId: trigger === 'comment' ? f.mediaId.value.trim() : '',
    keywords: f.keywords.value.split(',').map((k) => k.trim()).filter(Boolean),
    matchType: f.matchType.value, dmMessage: f.dmMessage.value.trim(), buttons: parseButtons(f.buttons.value),
    publicReplies: trigger === 'comment' ? lines(f.publicReplies.value) : [],
    enabled: true,
  });
  subtab = trigger; createLayer.close(); location.hash = '#automations'; renderAutomations(); toast('Automation created and turned on');
}

// ---------------- Wiring ----------------
const actions = {
  create: () => openCreate(subtab), leads: () => (location.hash = '#leads'), activity: () => (location.hash = '#activity'),
  connected: () => (location.hash = '#settings/connected'), upgrade: openPlans, connect: () => ctx.store.connect(),
};
function wire() {
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) return actions[g.dataset.go]?.();
    const s = e.target.closest('[data-step]'); if (s) return actions[s.dataset.step]?.();
  });
  $('#btn-new').onclick = () => openCreate(subtab);
  $('#btn-cancel').onclick = () => createLayer.close();
  $('#btn-close').onclick = () => createLayer.close();
  $('#form').addEventListener('input', preview);
  $('#form').addEventListener('submit', submit);
  $$('#seg-trigger button').forEach((b) => (b.onclick = () => setTrigger(b.dataset.v)));
  $('#subtabs').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { subtab = b.dataset.t; renderAutomations(); } });
  $('#tab-body').addEventListener('click', (e) => {
    if (e.target.closest('[data-setup]')) return openCreate(subtab);
    const t = e.target.closest('[data-toggle]'), d = e.target.closest('[data-del]');
    if (t) { const on = !t.classList.contains('on'); ctx.store.setEnabled(t.dataset.toggle, on); toast(on ? 'Automation turned on' : 'Automation paused', 'info'); }
    if (d) {
      const a = ctx.automations.find((x) => x.id === d.dataset.del);
      ask({ title: 'Delete this automation?', text: `“${a?.name || 'This automation'}” will stop replying immediately. This can’t be undone.`, ok: 'Delete', danger: true })
        .then((yes) => { if (yes) { ctx.store.remove(d.dataset.del); toast('Automation deleted'); } });
    }
  });
  $('#view-leads').addEventListener('click', (e) => {
    const lt = e.target.closest('[data-lt]'); if (lt) { leadsTab = lt.dataset.lt; renderLeads(); }
    const sg = e.target.closest('[data-seg]'); if (sg) { leadSeg = sg.dataset.seg; leadsTab = 'contacts'; renderLeads(); }
    if (e.target.id === 'lead-export') exportCsv();
  });
  $('#view-leads').addEventListener('input', (e) => {
    if (e.target.id === 'lead-q') { leadQuery.q = e.target.value; const pos = e.target.selectionStart; renderLeads(); const i = $('#lead-q'); i.focus(); i.setSelectionRange(pos, pos); }
  });
  $('#view-leads').addEventListener('change', (e) => {
    if (e.target.id === 'lead-seg') { leadSeg = e.target.value; renderLeads(); }
    if (e.target.id === 'lead-sort') { leadQuery.sort = e.target.value; renderLeads(); }
  });
  $('#picked').addEventListener('click', (e) => { if (e.target.closest('[data-pick-open]')) openPicker(); });
  $('#view-posts').addEventListener('click', (e) => {
    const pv = e.target.closest('[data-pv]'), au = e.target.closest('[data-auto]'), f = e.target.closest('[data-filter]');
    if (pv) openPostPreview(pv.dataset.pv);
    if (au) openCreate('comment', au.dataset.auto);
    if (f) { postFilter = f.dataset.filter; renderPosts(); }
    if (e.target.closest('[data-reload]')) loadMedia(true);
  });
  $('#side-nav').addEventListener('click', (e) => {
    const s = e.target.closest('[data-soon]'); if (!s) return;
    const [name, text] = SOON[s.dataset.soon];
    ask({ title: `${name} is coming soon`, text, ok: 'Got it', cancel: '', icon: '🚧' });
  });
  $('#user-card').onclick = () => (location.hash = '#settings/profile');
  $('#btn-upgrade').onclick = openPlans;
  window.addEventListener('hashchange', route);
  initSettings(); initPalette();
}

function renderAll() { renderHome(); if (page() === 'posts') renderPosts(); renderConnect(); renderAutomations(); renderLogs(); renderLeads(); renderUser(); if (settingsOpen()) renderSettings(); }

async function main() {
  const store = ctx.store = firebaseConfig ? await makeFirebaseStore() : makeDemoStore();
  $('#btn-signin').onclick = () => store.signIn();
  let started = false;
  store.onAuth((user) => {
    $('#login').classList.toggle('hidden', !!user);
    $('#app').classList.toggle('hidden', !user);
    if (!user || started) return;
    started = true; ctx.user = user;
    $('#mode-badge').textContent = store.demo ? 'Demo mode · local only' : 'Live';
    wire();
    store.watchAccounts((l) => { ctx.accounts = l; renderAll(); });
    store.watchAutomations((l) => { ctx.automations = l; renderAll(); });
    store.watchLogs((l) => { ctx.logs = l; renderAll(); });
    store.watchPrefs((p) => { ctx.prefs = p; if (settingsOpen()) renderSettings(); });
    renderAll(); route();
    if (new URLSearchParams(location.search).get('connect') === 'error') toast('Instagram connection failed. Please try again.', 'error');
  });
}
main();
