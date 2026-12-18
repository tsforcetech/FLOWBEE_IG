const { onRequest, onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');
const { matches, render, pickReply } = require('./lib/match');
const { buildMessage } = require('./lib/payload');
const { classifyMessage } = require('./lib/route');

admin.initializeApp();
const db = admin.firestore();
const { FieldValue, Timestamp } = admin.firestore;

// Config (set with `firebase functions:secrets:set` / .env — see README)
const IG_APP_ID = defineString('IG_APP_ID');
const APP_URL = defineString('APP_URL'); // e.g. https://your-project.web.app
const IG_APP_SECRET = defineSecret('IG_APP_SECRET');
const IG_VERIFY_TOKEN = defineSecret('IG_VERIFY_TOKEN');

const GRAPH = 'https://graph.instagram.com/v21.0';
const SCOPES = [
  'instagram_business_basic',
  'instagram_business_manage_messages',
  'instagram_business_manage_comments',
].join(',');

const redirectUri = () => `${APP_URL.value()}/api/ig/callback`;
const hmac = (data) => crypto.createHmac('sha256', IG_APP_SECRET.value()).update(data).digest('hex');

// ---------- 1. Connect Instagram (OAuth) ----------
exports.getConnectUrl = onCall({ secrets: [IG_APP_SECRET] }, (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const payload = `${req.auth.uid}.${Date.now()}`;
  const state = `${payload}.${hmac(payload)}`;
  const q = new URLSearchParams({
    client_id: IG_APP_ID.value(),
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES,
    state,
  });
  return { url: `https://www.instagram.com/oauth/authorize?${q}` };
});

exports.igCallback = onRequest({ secrets: [IG_APP_SECRET] }, async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code || !state) return res.redirect(`${APP_URL.value()}/?connect=cancelled`);
    const [uid, ts, sig] = String(state).split('.');
    const ok = sig && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(hmac(`${uid}.${ts}`)));
    if (!ok || Date.now() - Number(ts) > 15 * 60 * 1000) return res.status(400).send('Invalid or expired state');

    // short-lived token
    const form = new URLSearchParams({
      client_id: IG_APP_ID.value(),
      client_secret: IG_APP_SECRET.value(),
      grant_type: 'authorization_code',
      redirect_uri: redirectUri(),
      code: String(code).replace(/#_$/, ''),
    });
    const short = await (await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form })).json();
    const shortToken = short.access_token || short.data?.[0]?.access_token;
    if (!shortToken) throw new Error('Token exchange failed: ' + JSON.stringify(short));

    // long-lived token (60 days)
    const long = await (await fetch(
      `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${IG_APP_SECRET.value()}&access_token=${shortToken}`
    )).json();
    if (!long.access_token) throw new Error('Long-lived exchange failed: ' + JSON.stringify(long));

    const me = await (await fetch(`${GRAPH}/me?fields=user_id,username,profile_picture_url,account_type&access_token=${long.access_token}`)).json();
    const igUserId = String(me.user_id || short.user_id);

    await db.doc(`accounts/${igUserId}`).set({
      ownerUid: uid, igUserId, username: me.username, picture: me.profile_picture_url || null,
      accountType: me.account_type || null, connectedAt: FieldValue.serverTimestamp(),
    });
    await db.doc(`secrets/${igUserId}`).set({
      accessToken: long.access_token,
      expiresAt: Timestamp.fromMillis(Date.now() + (long.expires_in || 5184000) * 1000),
    });

    // subscribe this account to webhook events
    await fetch(`${GRAPH}/me/subscribed_apps?subscribed_fields=comments,live_comments,messages&access_token=${long.access_token}`, { method: 'POST' });
    res.redirect(`${APP_URL.value()}/?connect=ok`);
  } catch (e) {
    console.error(e);
    res.redirect(`${APP_URL.value()}/?connect=error`);
  }
});

// ---------- 2. Webhook ----------
exports.webhook = onRequest({ secrets: [IG_APP_SECRET, IG_VERIFY_TOKEN] }, async (req, res) => {
  if (req.method === 'GET') {
    if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === IG_VERIFY_TOKEN.value()) {
      return res.status(200).send(req.query['hub.challenge']);
    }
    return res.sendStatus(403);
  }
  if (req.method !== 'POST') return res.sendStatus(405);

  const expected = 'sha256=' + crypto.createHmac('sha256', IG_APP_SECRET.value()).update(req.rawBody).digest('hex');
  const got = String(req.get('x-hub-signature-256') || '');
  if (got.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    return res.sendStatus(401);
  }

  try {
    for (const entry of req.body.entry || []) {
      const igId = String(entry.id);
      for (const ch of entry.changes || []) {
        if (ch.field === 'comments') await handleComment(igId, ch.value, 'comment');
        if (ch.field === 'live_comments') await handleComment(igId, ch.value, 'live');
      }
      for (const m of entry.messaging || []) {
        await handleDm(igId, m);
      }
    }
  } catch (e) {
    console.error('webhook error', e); // still 200 so Meta doesn't retry-storm
  }
  res.sendStatus(200);
});

async function getAutomations(igId, trigger) {
  const snap = await db.collection('automations')
    .where('igUserId', '==', igId).where('enabled', '==', true).where('trigger', '==', trigger).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// returns true the first time an event id is seen
async function firstSeen(key) {
  try { await db.doc(`processed/${key}`).create({ at: FieldValue.serverTimestamp() }); return true; }
  catch (e) { if (e.code === 6) return false; throw e; }
}

async function handleComment(igId, c, trigger = 'comment') {
  if (!c?.id || !c.text) return;
  if (String(c.from?.id) === igId) return; // ignore our own public replies (avoids loops)
  if (!(await firstSeen(`${trigger}_${c.id}`))) return;

  const auto = (await getAutomations(igId, trigger)).find((a) =>
    (trigger === 'live' || !a.mediaId || a.mediaId === c.media?.id) && matches(c.text, a.keywords, a.matchType));
  if (!auto) return;

  const token = await tokenFor(igId);
  const vars = { name: c.from?.username || '', username: c.from?.username || '' };
  const result = await send(token, { comment_id: c.id }, buildMessage(auto, vars));
  await log(auto, igId, trigger, c.from?.username, result, c.text);

  const reply = pickReply(auto.publicReplies);
  if (trigger === 'comment' && reply && result.ok) {
    await fetch(`${GRAPH}/${c.id}/replies?message=${encodeURIComponent(render(reply, vars))}&access_token=${token}`, { method: 'POST' })
      .catch((e) => console.error('public reply failed', e));
  }
}

async function handleDm(igId, m) {
  const text = m.message?.text;
  if (!text || m.message.is_echo || String(m.sender?.id) === igId) return;
  if (!(await firstSeen(`m_${m.message.mid}`))) return;

  const kind = classifyMessage(m); // 'dm' or 'story'
  const auto = (await getAutomations(igId, kind)).find((a) => matches(text, a.keywords, a.matchType));
  if (!auto) return;

  const token = await tokenFor(igId);
  const result = await send(token, { id: m.sender.id }, buildMessage(auto, {}));
  await log(auto, igId, kind, m.sender.id, result, text);
}

async function tokenFor(igId) {
  const s = await db.doc(`secrets/${igId}`).get();
  if (!s.exists) throw new Error(`No token for ${igId}`);
  return s.data().accessToken;
}

async function send(token, recipient, message) {
  const r = await fetch(`${GRAPH}/me/messages?access_token=${token}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient, message }),
  });
  const body = await r.json().catch(() => ({}));
  return r.ok ? { ok: true } : { ok: false, error: body.error?.message || `HTTP ${r.status}` };
}

async function log(auto, igId, type, who, result, input) {
  await db.collection('logs').add({
    ownerUid: auto.ownerUid, igUserId: igId, automationId: auto.id, automationName: auto.name,
    type, who: who || null, input: String(input).slice(0, 200),
    status: result.ok ? 'sent' : 'failed', error: result.error || null,
    createdAt: FieldValue.serverTimestamp(),
  });
  await db.doc(`automations/${auto.id}`).update({
    'stats.triggered': FieldValue.increment(1),
    ...(result.ok ? { 'stats.sent': FieldValue.increment(1) } : {}),
  });
}

// ---------- 3. Account management ----------
exports.disconnectInstagram = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const id = String(req.data?.igUserId || '');
  const acc = await db.doc(`accounts/${id}`).get();
  if (!acc.exists || acc.data().ownerUid !== req.auth.uid) throw new HttpsError('permission-denied', 'Not your account');

  // best effort: stop Meta sending us events for this account
  try {
    const t = (await db.doc(`secrets/${id}`).get()).data()?.accessToken;
    if (t) await fetch(`${GRAPH}/me/subscribed_apps?access_token=${t}`, { method: 'DELETE' });
  } catch (e) { console.error('unsubscribe failed', e); }

  const batch = db.batch();
  const autos = await db.collection('automations').where('igUserId', '==', id).get();
  autos.forEach((d) => batch.update(d.ref, { enabled: false }));
  batch.delete(db.doc(`accounts/${id}`));
  batch.delete(db.doc(`secrets/${id}`));
  await batch.commit();
  return { ok: true, paused: autos.size };
});

exports.revokeSessions = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  await admin.auth().revokeRefreshTokens(req.auth.uid);
  return { ok: true };
});

// ---------- 4. Posts & Reels ----------
exports.listMedia = onCall(async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first');
  const id = String(req.data?.igUserId || '');
  const acc = await db.doc(`accounts/${id}`).get();
  if (!acc.exists || acc.data().ownerUid !== req.auth.uid) throw new HttpsError('permission-denied', 'Not your account');
  const token = (await db.doc(`secrets/${id}`).get()).data()?.accessToken;
  if (!token) throw new HttpsError('failed-precondition', 'Reconnect Instagram');
  const fields = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count';
  const r = await fetch(`${GRAPH}/me/media?fields=${fields}&limit=30&access_token=${token}`);
  const body = await r.json();
  if (!r.ok) throw new HttpsError('unavailable', body.error?.message || 'Instagram error');
  const items = (body.data || []).map((m) => ({
    id: m.id,
    kind: m.media_product_type === 'REELS' || m.media_type === 'VIDEO' ? 'reel' : 'post',
    caption: m.caption || '',
    thumb: m.thumbnail_url || m.media_url || '',
    videoUrl: m.media_type === 'VIDEO' ? m.media_url || '' : '',
    permalink: m.permalink || '',
    likes: m.like_count ?? 0,
    comments: m.comments_count ?? 0,
    at: m.timestamp ? Date.parse(m.timestamp) : 0,
  }));
  return { items };
});
