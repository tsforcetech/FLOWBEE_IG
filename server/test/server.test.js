// Server tests that need no Firebase: webhook verification, signature check, auth, CORS.
process.env.IG_APP_SECRET = 'testsecret'; process.env.IG_VERIFY_TOKEN = 'verify123'; process.env.IG_APP_ID = '1';
process.env.API_URL = 'http://x'; process.env.ALLOWED_ORIGINS = 'https://ok.example';
const assert = require('assert'), crypto = require('crypto'), { createApp } = require('../app');
const app = createApp(); app.verifyToken = async (t) => { if (t !== 'good') throw new Error('bad'); return { uid: 'u1' }; };
const srv = app.listen(0, async () => {
  const base = `http://127.0.0.1:${srv.address().port}`, sign = (b) => 'sha256=' + crypto.createHmac('sha256', 'testsecret').update(b).digest('hex');
  try {
    let r = await fetch(`${base}/api/webhook?hub.mode=subscribe&hub.verify_token=verify123&hub.challenge=42`); assert.equal(await r.text(), '42');
    r = await fetch(`${base}/api/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42`); assert.equal(r.status, 403);
    const body = JSON.stringify({ entry: [] });
    r = await fetch(`${base}/api/webhook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body }); assert.equal(r.status, 401);
    r = await fetch(`${base}/api/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' }, body }); assert.equal(r.status, 401);
    r = await fetch(`${base}/api/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(body) }, body }); assert.equal(r.status, 200);
    r = await fetch(`${base}/api/connect-url`, { method: 'POST' }); assert.equal(r.status, 401);
    r = await fetch(`${base}/api/connect-url`, { method: 'POST', headers: { authorization: 'Bearer bad' } }); assert.equal(r.status, 401);
    r = await fetch(`${base}/api/connect-url`, { method: 'POST', headers: { authorization: 'Bearer good' } });
    const { url } = await r.json(); assert.ok(url.startsWith('https://www.instagram.com/oauth/authorize?') && url.includes('redirect_uri=http%3A%2F%2Fx%2Fapi%2Fig%2Fcallback'));
    r = await fetch(`${base}/api/ig/callback?code=a&state=u1.1.bad`); assert.equal(r.status, 400);
    r = await fetch(`${base}/api/connect-url`, { method: 'OPTIONS', headers: { origin: 'https://ok.example' } }); assert.equal(r.headers.get('access-control-allow-origin'), 'https://ok.example');
    r = await fetch(`${base}/api/connect-url`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }); assert.equal(r.headers.get('access-control-allow-origin'), null);
    console.log('server tests passed');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { srv.close(); }
});
