// End-to-end webhook flow with an in-memory Firestore and a mocked Instagram API.
process.env.IG_APP_SECRET = 's'; process.env.IG_VERIFY_TOKEN = 'v';
const assert = require('assert'), crypto = require('crypto'), { createApp, _setDb } = require('../app');
const store = new Map(), added = [], updates = [];
store.set('automations/a1', { ownerUid: 'u1', igUserId: '99', name: 'Guide', trigger: 'comment', mediaId: '', keywords: ['guide'], matchType: 'contains', dmMessage: 'Hi {{name}}!', buttons: [{ title: 'Get', url: 'https://x.io' }], publicReplies: ['Check DMs'], enabled: true });
store.set('secrets/99', { accessToken: 'TOK' });
const snap = (id, d) => ({ id, exists: d !== undefined, data: () => d });
const fake = {
  doc: (p) => ({ get: async () => snap(p.split('/')[1], store.get(p)), create: async (d) => { if (store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } store.set(p, d); }, update: async (u) => updates.push([p, u]) }),
  collection: (c) => { const f = []; const q = { where: (k, _o, v) => (f.push([k, v]), q), get: async () => ({ docs: [...store].filter(([p, d]) => p.startsWith(c + '/') && f.every(([k, v]) => d[k] === v)).map(([p, d]) => snap(p.split('/')[1], d)) }), add: async (d) => added.push(d) }; return q; },
};
_setDb(fake);
const calls = []; const realFetch = global.fetch;
global.fetch = async (url, opt) => { if (String(url).startsWith('http://127.0.0.1')) return realFetch(url, opt); calls.push([String(url), opt?.body && JSON.parse(opt.body)]); return { ok: true, status: 200, json: async () => ({}) }; };
const srv = createApp().listen(0, async () => {
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = async (obj) => { const b = JSON.stringify(obj); return realFetch(`${base}/api/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', 's').update(b).digest('hex') }, body: b }); };
  try {
    const ev = { entry: [{ id: '99', changes: [{ field: 'comments', value: { id: 'c1', text: 'send me the GUIDE', from: { id: '5', username: 'asha' }, media: { id: 'm1' } } }] }] };
    assert.equal((await post(ev)).status, 200); await new Promise((r) => setTimeout(r, 200));
    const dm = calls.find(([u]) => u.includes('/me/messages'));
    assert.ok(dm, 'DM sent'); assert.deepEqual(dm[1].recipient, { comment_id: 'c1' }); assert.ok(JSON.stringify(dm[1].message).includes('Hi asha!'));
    assert.ok(calls.some(([u]) => u.includes('/c1/replies')), 'public reply sent');
    assert.equal(added.length, 1); assert.equal(added[0].status, 'sent'); assert.equal(added[0].ownerUid, 'u1');
    assert.ok(updates.some(([p]) => p === 'automations/a1'), 'stats updated');
    const n = calls.length; await post(ev); await new Promise((r) => setTimeout(r, 200)); assert.equal(calls.length, n, 'duplicate event ignored');
    await post({ entry: [{ id: '99', changes: [{ field: 'comments', value: { id: 'c2', text: 'hello', from: { id: '6', username: 'b' } } }] }] }); await new Promise((r) => setTimeout(r, 200));
    assert.equal(added.length, 1, 'non-matching comment ignored');
    console.log('flow test passed');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { srv.close(); }
});
