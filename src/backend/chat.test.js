// Run: npm test. The model's answer is untrusted: only real named rooms become routes, "nearest" picks the
// closest room with the same name. Gemini is replaced by a fake fetch, so no key and no network.
const test = require('node:test');
const assert = require('node:assert');
const { createChat } = require('./chat');

const floors = [{ id: 'tang-2', name: 'Tầng 2', data: { rooms: [
  { name: 'QUẦY ĐĂNG KÝ', polygon: [] }, { name: 'VỆ SINH', polygon: [] }, { name: '401', polygon: [] }, { name: 'VỆ SINH', polygon: [] }
] } }];
// fake router: the route length is 100 m to room 1 and 10 m to room 3
const router = { route: (from, to) => ({ segments: [{ floor: 'tang-2', pts: [[0, 0], [to.id === 1 ? 100 : 10, 0]] }] }) };
const chat = createChat({ floors, router, scaleOf: () => [1, 1], hospital: { name: 'BV', name_en: 'H' } });

async function ask(modelJson, body = {}) {
  process.env.GEMINI_API_KEY = 'test';
  global.fetch = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(modelJson) }] } }] }) });
  let out;
  const res = { status: () => res, json: j => { out = j; } };
  await chat.handle({ ip: Math.random(), body: { messages: [{ role: 'user', text: 'hi' }], from: { floor: 'tang-2', id: 0 }, ...body } }, res);
  return out;
}

test('route to a real room passes through', async () => {
  assert.deepStrictEqual((await ask({ reply: 'ok', action: 'route', target: 'tang-2:1' })).action, { type: 'route', to: { floor: 'tang-2', id: 1 } });
});

test('made-up or unnamed rooms are dropped', async () => {
  assert.strictEqual((await ask({ reply: 'ok', action: 'route', target: 'tang-9:1' })).action, null);
  assert.strictEqual((await ask({ reply: 'ok', action: 'route', target: 'tang-2:2' })).action, null);
});

test('nearest picks the closest room with the same name', async () => {
  const out = await ask({ reply: 'ok', action: 'route', target: 'tang-2:1', nearest: true });
  assert.deepStrictEqual(out.action.to, { floor: 'tang-2', id: 3 });
});

test('help action and a missing user message', async () => {
  assert.deepStrictEqual((await ask({ reply: 'stay', action: 'help' })).action, { type: 'help' });
  assert.deepStrictEqual(await ask({ reply: 'x', action: 'none' }, { messages: [] }), { error: 'bad-request' });
});
