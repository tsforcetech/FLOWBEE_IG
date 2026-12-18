const assert = require('assert');
const { buildMessage, cleanButtons } = require('../lib/payload');

assert.deepStrictEqual(buildMessage({ dmMessage: 'Hi {{name}}' }, { name: 'A' }), { text: 'Hi A' });

const m = buildMessage({ dmMessage: 'Hello', buttons: [{ title: 'Get the guide', url: 'https://x.com/g' }] });
assert.strictEqual(m.attachment.payload.template_type, 'button');
assert.strictEqual(m.attachment.payload.buttons[0].type, 'web_url');

const many = cleanButtons([1, 2, 3, 4].map((i) => ({ title: 'T' + i, url: 'https://a.com/' + i })));
assert.strictEqual(many.length, 3, 'max 3 buttons');
assert.strictEqual(cleanButtons([{ title: 'x'.repeat(50), url: 'https://a.com' }])[0].title.length, 20);
assert.strictEqual(cleanButtons([{ title: 'bad', url: 'javascript:alert(1)' }]).length, 0, 'reject non-http urls');
assert.strictEqual(cleanButtons([{ title: '', url: 'https://a.com' }]).length, 0);
assert.strictEqual(buildMessage({ dmMessage: 'y'.repeat(900), buttons: [{ title: 'a', url: 'https://a.com' }] }).attachment.payload.text.length, 640);
console.log('payload tests passed');
