// flowbee.io Instagram DM automation — API + webhook server (Express). Firestore via firebase-admin.
const express = require('express');
const crypto = require('crypto');
const admin = require('firebase-admin');
const { matches, render, pickReply } = require('./lib/match');
const { buildMessage } = require('./lib/payload');
const { classifyMessage } = require('./lib/route');

const GRAPH = 'https://graph.instagram.com/v21.0';
const SCOPES = ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments'].join(',');
const env = (k) => process.env[k] || '';
const strip = (u) => String(u || '').replace(/\/+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let _db;
const db = () => (_db ||= (admin.apps.length ? admin : (admin.initializeApp({ projectId: env('FIREBASE_PROJECT_ID') || undefined }), admin)).firestore());
const { FieldValue, Timestamp } = admin.firestore;

const hmac = (data) => crypto.createHmac('sha256', env('IG_APP_SECRET')).update(data).digest('hex');
const safeEq = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const redirectUri = () => `${strip(env('API_URL'))}/api/ig/callback`;
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => { console.error(e); res.status(500).json({ error: 'Server error' }); });

function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

  // ---- CORS for the web app (browser -> API) ----
  app.use((req, res, next) => {
    const allowed = env('ALLOWED_ORIGINS').split(',').map((x) => x.trim()).filter(Boolean);
    const origin = req.get('origin');
    if (origin && allowed.includes(origin)) {
      res.set({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Max-Age': '600' });
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // ---- Firebase login required for user endpoints ----
  const needUser = async (req, res, next) => {
    const m = /^Bearer (.+)$/.exec(req.get('authorization') || '');
    if (!m) return res.status(401).json({ error: 'Sign in first' });
    try { req.uid = (await (app.verifyToken || ((t) => admin.auth().verifyIdToken(t)))(m[1])).uid; next(); }
    catch { res.status(401).json({ error: 'Session expired. Sign in again.' }); }
  };
  const ownAccount = async (req, res) => {
    const id = String(req.body?.igUserId || '');
    const acc = id && (await db().doc(`accounts/${id}`).get());
    if (!acc || !acc.exists || acc.data().ownerUid !== req.uid) { res.status(403).json({ error: 'Not your account' }); return null; }
    return id;
  };

  app.get('/health', (_req, res) => res.json({ ok: true }));

  // ---------- 1. Connect Instagram (OAuth) ----------
  app.post('/api/connect-url', needUser, (req, res) => {
    const payload = `${req.uid}.${Date.now()}`;
    const q = new URLSearchParams({ client_id: env('IG_APP_ID'), redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES, state: `${payload}.${hmac(payload)}` });
    res.json({ url: `https://www.instagram.com/oauth/authorize?${q}` });
  });

  app.get('/api/ig/callback', wrap(async (req, res) => {
    const back = (s) => res.redirect(`${strip(env('APP_URL'))}/?connect=${s}`);
    try {
      const { code, state } = req.query;
      if (!code || !state) return back('cancelled');
      const [uid, ts, sig] = String(state).split('.');
      if (!sig || !safeEq(sig, hmac(`${uid}.${ts}`)) || Date.now() - Number(ts) > 15 * 60 * 1000) return res.status(400).send('Invalid or expired state');

      const form = new URLSearchParams({ client_id: env('IG_APP_ID'), client_secret: env('IG_APP_SECRET'), grant_type: 'authorization_code', redirect_uri: redirectUri(), code: String(code).replace(/#_$/, '') });
      const short = await (await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form })).json();
      const shortToken = short.access_token || short.data?.[0]?.access_token;
      if (!shortToken) throw new Error('Token exchange failed: ' + JSON.stringify(short));
      const long = await (await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${env('IG_APP_SECRET')}&access_token=${shortToken}`)).json();
      if (!long.access_token) throw new Error('Long-lived exchange failed: ' + JSON.stringify(long));
      const me = await (await fetch(`${GRAPH}/me?fields=user_id,username,profile_picture_url,account_type&access_token=${long.access_token}`)).json();
      const igUserId = String(me.user_id || short.user_id);

      await db().doc(`accounts/${igUserId}`).set({ ownerUid: uid, igUserId, username: me.username, picture: me.profile_picture_url || null, accountType: me.account_type || null, connectedAt: FieldValue.serverTimestamp() });
      await db().doc(`secrets/${igUserId}`).set({ accessToken: long.access_token, expiresAt: Timestamp.fromMillis(Date.now() + (long.expires_in || 5184000) * 1000) });
      await fetch(`${GRAPH}/me/subscribed_apps?subscribed_fields=comments,live_comments,messages&access_token=${long.access_token}`, { method: 'POST' });
      back('ok');
    } catch (e) { console.error(e); back('error'); }
  }));

  // ---------- 2. Webhook ----------
  app.get('/api/webhook', (req, res) => {
    if (req.query['hub.mode'] === 'subscribe' && env('IG_VERIFY_TOKEN') && safeEq(req.query['hub.verify_token'] || '', env('IG_VERIFY_TOKEN'))) return res.status(200).send(String(req.query['hub.challenge']));
    res.sendStatus(403);
  });
  app.post('/api/webhook', wrap(async (req, res) => {
    const expected = 'sha256=' + crypto.createHmac('sha256', env('IG_APP_SECRET')).update(req.rawBody || '').digest('hex');
    if (!env('IG_APP_SECRET') || !safeEq(req.get('x-hub-signature-256') || '', expected)) return res.sendStatus(401);
    res.sendStatus(200); // answer fast; process afterwards (Meta retries slow responses)
    try {
      for (const entry of req.body.entry || []) {
        const igId = String(entry.id);
        for (const ch of entry.changes || []) {
          if (ch.field === 'comments') await handleComment(igId, ch.value, 'comment');
          if (ch.field === 'live_comments') await handleComment(igId, ch.value, 'live');
        }
        for (const m of entry.messaging || []) await handleDm(igId, m);
      }
    } catch (e) { console.error('webhook error', e); }
  }));

  // ---------- 3. Account management ----------
  app.post('/api/disconnect', needUser, wrap(async (req, res) => {
    const id = await ownAccount(req, res); if (!id) return;
    try { const t = (await db().doc(`secrets/${id}`).get()).data()?.accessToken; if (t) await fetch(`${GRAPH}/me/subscribed_apps?access_token=${t}`, { method: 'DELETE' }); }
    catch (e) { console.error('unsubscribe failed', e); }
    const batch = db().batch(), autos = await db().collection('automations').where('igUserId', '==', id).get();
    autos.forEach((d) => batch.update(d.ref, { enabled: false }));
    batch.delete(db().doc(`accounts/${id}`)); batch.delete(db().doc(`secrets/${id}`));
    await batch.commit();
    res.json({ ok: true, paused: autos.size });
  }));
  app.post('/api/revoke', needUser, wrap(async (req, res) => { await admin.auth().revokeRefreshTokens(req.uid); res.json({ ok: true }); }));

  // ---------- 4. Posts & Reels ----------
  app.post('/api/media', needUser, wrap(async (req, res) => {
    const id = await ownAccount(req, res); if (!id) return;
    const token = (await db().doc(`secrets/${id}`).get()).data()?.accessToken;
    if (!token) return res.status(412).json({ error: 'Reconnect Instagram' });
    const fields = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count';
    const r = await fetch(`${GRAPH}/me/media?fields=${fields}&limit=30&access_token=${token}`), body = await r.json();
    if (!r.ok) return res.status(502).json({ error: body.error?.message || 'Instagram error' });
    res.json({ items: (body.data || []).map((m) => ({
      id: m.id, kind: m.media_product_type === 'REELS' || m.media_type === 'VIDEO' ? 'reel' : 'post', caption: m.caption || '',
      thumb: m.thumbnail_url || m.media_url || '', videoUrl: m.media_type === 'VIDEO' ? m.media_url || '' : '', permalink: m.permalink || '',
      likes: m.like_count ?? 0, comments: m.comments_count ?? 0, at: m.timestamp ? Date.parse(m.timestamp) : 0 })) });
  }));

  return app;
}

// ---------- webhook handlers ----------
async function getAutomations(igId, trigger) {
  const snap = await db().collection('automations').where('igUserId', '==', igId).where('enabled', '==', true).where('trigger', '==', trigger).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function firstSeen(key) {
  try { await db().doc(`processed/${key}`).create({ at: FieldValue.serverTimestamp() }); return true; }
  catch (e) { if (e.code === 6) return false; throw e; }
}
async function handleComment(igId, c, trigger = 'comment') {
  if (!c?.id || !c.text) return;
  if (String(c.from?.id) === igId) return;
  if (!(await firstSeen(`${trigger}_${c.id}`))) return;
  const auto = (await getAutomations(igId, trigger)).find((a) => (trigger === 'live' || !a.mediaId || a.mediaId === c.media?.id) && matches(c.text, a.keywords, a.matchType));
  if (!auto) return;
  const token = await tokenFor(igId), vars = { name: c.from?.username || '', username: c.from?.username || '' };
  const result = await send(token, { comment_id: c.id }, buildMessage(auto, vars));
  await log(auto, igId, trigger, c.from?.username, result, c.text);
  const reply = pickReply(auto.publicReplies);
  if (trigger === 'comment' && reply && result.ok) {
    await fetch(`${GRAPH}/${c.id}/replies?message=${encodeURIComponent(render(reply, vars))}&access_token=${token}`, { method: 'POST' }).catch((e) => console.error('public reply failed', e));
  }
}
async function handleDm(igId, m) {
  const text = m.message?.text;
  if (!text || m.message.is_echo || String(m.sender?.id) === igId) return;
  if (!(await firstSeen(`m_${m.message.mid}`))) return;
  const kind = classifyMessage(m);
  const auto = (await getAutomations(igId, kind)).find((a) => matches(text, a.keywords, a.matchType));
  if (!auto) return;
  const result = await send(await tokenFor(igId), { id: m.sender.id }, buildMessage(auto, {}));
  await log(auto, igId, kind, m.sender.id, result, text);
}
async function tokenFor(igId) {
  const s = await db().doc(`secrets/${igId}`).get();
  if (!s.exists) throw new Error(`No token for ${igId}`);
  return s.data().accessToken;
}
// Retries network errors / 5xx / rate limits with backoff. Client errors (bad user, window closed) fail immediately.
async function send(token, recipient, message, tries = 3) {
  let last = { ok: false, error: 'unknown' };
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${GRAPH}/me/messages?access_token=${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipient, message }) });
      const body = await r.json().catch(() => ({}));
      if (r.ok) return { ok: true };
      last = { ok: false, error: body.error?.message || `HTTP ${r.status}` };
      if (r.status < 500 && r.status !== 429 && ![4, 17, 32, 613].includes(body.error?.code)) return last;
    } catch (e) { last = { ok: false, error: 'Network error: ' + e.message }; }
    await sleep(1000 * 2 ** i);
  }
  return last;
}
async function log(auto, igId, type, who, result, input) {
  await db().collection('logs').add({ ownerUid: auto.ownerUid, igUserId: igId, automationId: auto.id, automationName: auto.name, type, who: who || null, input: String(input).slice(0, 200), status: result.ok ? 'sent' : 'failed', error: result.error || null, createdAt: FieldValue.serverTimestamp() });
  await db().doc(`automations/${auto.id}`).update({ 'stats.triggered': FieldValue.increment(1), ...(result.ok ? { 'stats.sent': FieldValue.increment(1) } : {}) });
}

// ---------- token refresh (long-lived tokens last 60 days; refresh any that expire within 15) ----------
async function refreshTokens() {
  const soon = Timestamp.fromMillis(Date.now() + 15 * 864e5), snap = await db().collection('secrets').where('expiresAt', '<', soon).get();
  for (const d of snap.docs) {
    try {
      const r = await fetch(`${GRAPH.replace('/v21.0', '')}/refresh_access_token?grant_type=ig_refresh_token&access_token=${d.data().accessToken}`), b = await r.json();
      if (!b.access_token) throw new Error(JSON.stringify(b));
      await d.ref.update({ accessToken: b.access_token, expiresAt: Timestamp.fromMillis(Date.now() + (b.expires_in || 5184000) * 1000) });
      console.log('refreshed token for', d.id);
    } catch (e) { console.error('token refresh failed for', d.id, e.message); }
  }
}

module.exports = { createApp, refreshTokens, send, _setDb: (d) => { _db = d; } };
