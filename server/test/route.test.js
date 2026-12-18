const assert = require('assert');
const { classifyMessage, TRIGGERS } = require('../lib/route');
assert.strictEqual(classifyMessage({ message: { text: 'hi' } }), 'dm');
assert.strictEqual(classifyMessage({ message: { text: 'hi', reply_to: { story: { id: '1', url: 'x' } } } }), 'story');
assert.strictEqual(classifyMessage({ message: { text: 'hi', reply_to: { mid: 'abc' } } }), 'dm', 'reply to a message is a normal DM');
assert.deepStrictEqual(TRIGGERS, ['comment', 'story', 'live', 'dm']);
console.log('route tests passed');
