// Run: npm test. The model's answer is untrusted: only real named rooms become routes, "nearest" picks the
// closest room with the same name, only real boards become sources. The model API is replaced by a fake fetch,
// so no key and no network. These tests pin the /api/chat contract (request, response, errors, stream events)
// so a provider or flow change cannot break the web app or the Android app.
const test = require('node:test');
const assert = require('node:assert');
const { createChat } = require('./chat');

const KEY_ENV = 'OPENAI_API_KEY';
const floors = [{ id: 'tang-2', name: 'Tầng 2', data: { rooms: [
  { name: 'QUẦY ĐĂNG KÝ', polygon: [] }, { name: 'VỆ SINH', polygon: [] }, { name: '401', polygon: [] }, { name: 'VỆ SINH', polygon: [] }
] } }];
const boards = [{ title: 'Nội quy bệnh viện', text: 'Giờ thăm bệnh: Chiều 16:00 đến 20:00' }];
// fake router: the route length is 100 m to room 1 and 10 m to room 3
const router = { route: (from, to) => ({ segments: [{ floor: 'tang-2', pts: [[0, 0], [to.id === 1 ? 100 : 10, 0]] }] }) };
const chat = createChat({ floors, router, scaleOf: () => [1, 1], hospital: { name: 'BV', name_en: 'H' }, boards });

// OpenAI Responses API shapes: a plain answer, and a streamed answer with web searches.
const modelReply = json => ({ output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(json) }] }] });
const sse = events => [Buffer.from(events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''))];
const searchStream = json => sse([
  { type: 'response.created' },
  { type: 'response.output_item.added', item: { id: 'ws_1', type: 'web_search_call' } },
  { type: 'response.output_item.done', item: { id: 'ws_1', type: 'web_search_call', action: { type: 'search', queries: ['giờ thăm bệnh Hoàn Mỹ'],
    sources: [{ type: 'url', url: 'https://hoanmy.com/a' }, { type: 'url', url: 'https://www.hoanmy.com/b' }, { type: 'url', url: 'https://other.vn/c' }] } } },
  { type: 'response.output_item.added', item: { id: 'ws_2', type: 'web_search_call' } },
  { type: 'response.output_item.done', item: { id: 'ws_2', type: 'web_search_call', action: { type: 'open_page', url: 'https://hoanmy.com/a' } } },
  { type: 'response.output_text.annotation.added', annotation: { type: 'url_citation', url: 'https://hoanmy.com/a', title: 'Hoàn Mỹ' } },
  { type: 'response.output_text.done', text: JSON.stringify(json) },
  { type: 'response.completed' }
]);

// Calls chat.handle like express would. The fake model answers `intent` to the classifier, `modelJson` to the
// answer call. Returns { status, body, events, calls }: events = parsed SSE when streaming, calls = requests sent.
async function call(body, { intent = 'route', modelJson = { reply: 'ok', action: 'none' }, fetchImpl, ip = Math.random(), key = 'test' } = {}) {
  if (key) process.env[KEY_ENV] = key; else delete process.env[KEY_ENV];
  const calls = [];
  global.fetch = fetchImpl || (async (url, opts) => {
    const sent = { url, ...opts, body: JSON.parse(opts.body) };
    calls.push(sent);
    if (sent.body.text.format.name === 'intent') return { ok: true, json: async () => modelReply({ intent }) };
    if (sent.body.stream) return { ok: true, body: searchStream(modelJson) };
    return { ok: true, json: async () => modelReply(modelJson) };
  });
  const out = { status: 200, raw: '' };
  const res = {
    status: s => { out.status = s; return res; }, json: j => { out.body = j; },
    writeHead: (s, h) => { out.status = s; out.headers = h; }, write: t => { out.raw += t; }, end: () => { out.ended = true; }
  };
  await chat.handle({ ip, body }, res);
  out.events = out.raw.split('\n\n').filter(Boolean).map(b => ({ event: /^event: (.+)$/m.exec(b)[1], data: JSON.parse(/^data: (.+)$/m.exec(b)[1]) }));
  const answers = calls.filter(c => c.body.text.format.name !== 'intent'); // the last answer call (not the classifier)
  return { ...out, calls, sent: answers[answers.length - 1] };
}
const ask = (modelJson, body = {}) => call({ messages: [{ role: 'user', text: 'hi' }], from: { floor: 'tang-2', id: 0 }, ...body }, { modelJson }).then(r => r.body);

test('route to a real room passes through', async () => {
  assert.deepStrictEqual(await ask({ reply: 'ok', action: 'route', target: 'tang-2:1' }),
    { reply: 'ok', action: { type: 'route', to: { floor: 'tang-2', id: 1 } }, sources: [] });
});

test('made-up or unnamed rooms are dropped', async () => {
  assert.strictEqual((await ask({ reply: 'ok', action: 'route', target: 'tang-9:1' })).action, null);
  assert.strictEqual((await ask({ reply: 'ok', action: 'route', target: 'tang-2:2' })).action, null);
  assert.strictEqual((await ask({ reply: 'ok', action: 'route', target: 'nonsense' })).action, null);
});

test('nearest picks the closest room with the same name', async () => {
  const out = await ask({ reply: 'ok', action: 'route', target: 'tang-2:1', nearest: true });
  assert.deepStrictEqual(out.action.to, { floor: 'tang-2', id: 3 });
});

test('nearest without a known location keeps the model pick', async () => {
  const out = await ask({ reply: 'ok', action: 'route', target: 'tang-2:1', nearest: true }, { from: null });
  assert.deepStrictEqual(out.action.to, { floor: 'tang-2', id: 1 });
});

test('help action and a missing user message', async () => {
  assert.deepStrictEqual((await ask({ reply: 'stay', action: 'help' })).action, { type: 'help' });
  assert.deepStrictEqual(await ask({ reply: 'x', action: 'none' }, { messages: [] }), { error: 'bad-request' });
  assert.deepStrictEqual(await ask({ reply: 'x', action: 'none' }, { messages: [{ role: 'model', text: 'hello' }] }), { error: 'bad-request' });
});

test('long replies are cut to 600 characters', async () => {
  assert.strictEqual((await ask({ reply: 'a'.repeat(900), action: 'none' })).reply.length, 600);
});

test('errors: no key 503, model failure 502, rate limit 429', async () => {
  const body = { messages: [{ role: 'user', text: 'hi' }] };
  assert.strictEqual((await call(body, { key: null })).status, 503);
  assert.strictEqual((await call(body, { fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'boom' } }) }) })).status, 502);
  assert.strictEqual((await call(body, { fetchImpl: async () => { throw new Error('network'); } })).status, 502);
  assert.strictEqual((await call(body, { fetchImpl: async () => ({ ok: true, json: async () => ({ output: [] }) }) })).status, 502);
  const codes = [];
  for (let i = 0; i < 13; i++) codes.push((await call(body, { ip: 'same-ip' })).status);
  assert.deepStrictEqual([codes[11], codes[12]], [200, 429]);
});

test('only the last 10 turns are sent, each cut to 500 characters, with roles kept', async () => {
  const messages = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'model' : 'user', text: 'x'.repeat(800) + i }));
  messages.push({ role: 'user', text: 'last' });
  const { sent, calls } = await call({ messages, lang: 'en' });
  const turns = sent.body.input;
  assert.strictEqual(turns.length, 10);
  assert.ok(turns.every(t => t.content.length <= 500));
  assert.deepStrictEqual(turns.slice(-2).map(t => t.role), ['assistant', 'user']);
  assert.strictEqual(turns[turns.length - 1].content, 'last');
  assert.strictEqual(calls.find(c => c.body.text.format.name === 'intent').body.input.length, 4); // the classifier only needs the last few turns
});

test('the prompt holds the room catalog, the user location and the language', async () => {
  const { sent } = await call({ messages: [{ role: 'user', text: 'hi' }], from: { floor: 'tang-2', id: 0 }, lang: 'en' });
  const prompt = sent.body.instructions;
  assert.match(prompt, /tang-2:0 \| Tầng 2 \| QUẦY ĐĂNG KÝ/);
  assert.doesNotMatch(prompt, /tang-2:2 \|/); // rooms named only by a number are not in the catalog
  assert.match(prompt, /The user is now at: tang-2:0/);
  assert.match(prompt, /Answer in English/);
  assert.doesNotMatch(prompt, /Giờ thăm bệnh/); // boards only go to info questions
  assert.match(sent.headers.Authorization, /^Bearer test$/);
});

test('info question: boards in the prompt, web search allowed, sources checked, markdown dropped', async () => {
  const modelJson = { reply: 'Chiều 16:00 đến 20:00 ([hoanmy.com](https://hoanmy.com/a)). **Hết giờ** lúc 21:00.', action: 'none', target: null, nearest: null, source: 'nội quy bệnh viện' };
  const { body, sent } = await call({ messages: [{ role: 'user', text: 'giờ thăm bệnh?' }] }, { intent: 'info', modelJson });
  assert.match(sent.body.instructions, /=== Nội quy bệnh viện ===\nGiờ thăm bệnh/);
  assert.deepStrictEqual(sent.body.tools.map(t => t.type), ['web_search']);
  assert.strictEqual(body.reply, 'Chiều 16:00 đến 20:00. Hết giờ lúc 21:00.');
  assert.deepStrictEqual(body.sources, [
    { type: 'board', title: 'Nội quy bệnh viện' },
    { type: 'web', title: 'Hoàn Mỹ', url: 'https://hoanmy.com/a', domain: 'hoanmy.com' }
  ]);
  const fake = await call({ messages: [{ role: 'user', text: 'x' }] }, { intent: 'info', modelJson: { ...modelJson, source: 'Bảng bịa' } });
  assert.deepStrictEqual(fake.body.sources.map(s => s.type), ['web']);
});

test('info answer without citations shows the pages the search went through', async () => {
  const fetchImpl = async (url, opts) => {
    const b = JSON.parse(opts.body);
    if (b.text.format.name === 'intent') return { ok: true, json: async () => modelReply({ intent: 'info' }) };
    if (!b.stream) return { ok: true, json: async () => modelReply({ reply: 'x', action: 'none' }) };
    const json = { reply: 'Tổng đài 028', action: 'none', target: null, nearest: null, source: null };
    return { ok: true, body: sse([
      { type: 'response.output_item.done', item: { id: 'ws_1', type: 'web_search_call', action: { type: 'search', query: 'q', sources: [{ url: 'https://hoanmy.com/a' }, { url: 'https://hoanmy.com/b' }, { url: 'https://x.vn/' }] } } },
      { type: 'response.output_text.done', text: JSON.stringify(json) }]) };
  };
  const { body } = await call({ messages: [{ role: 'user', text: 'x' }] }, { fetchImpl });
  assert.deepStrictEqual(body.sources.map(s => s.domain), ['hoanmy.com', 'x.vn']);
});

test('info question can also route', async () => {
  const { body } = await call({ messages: [{ role: 'user', text: 'x' }] }, { intent: 'info', modelJson: { reply: 'ok', action: 'route', target: 'tang-2:0', nearest: null, source: null } });
  assert.deepStrictEqual(body.action, { type: 'route', to: { floor: 'tang-2', id: 0 } });
});

test('classifier failure falls back to the wayfinding flow', async () => {
  const fetchImpl = async (url, opts) => {
    const b = JSON.parse(opts.body);
    if (b.text.format.name === 'intent') return { ok: false, status: 500, json: async () => ({ error: { message: 'down' } }) };
    return { ok: true, json: async () => modelReply({ reply: 'ok', action: 'route', target: 'tang-2:1' }) };
  };
  const { body } = await call({ messages: [{ role: 'user', text: 'x' }] }, { fetchImpl });
  assert.deepStrictEqual(body.action, { type: 'route', to: { floor: 'tang-2', id: 1 } });
});

test('stream: steps while working, then the answer', async () => {
  const modelJson = { reply: 'ok', action: 'none', target: null, nearest: null, source: 'Nội quy bệnh viện' };
  const { events, headers, ended } = await call({ messages: [{ role: 'user', text: 'x' }], stream: true }, { intent: 'info', modelJson });
  assert.match(headers['Content-Type'], /^text\/event-stream/);
  assert.ok(ended);
  assert.deepStrictEqual(events.map(e => e.event === 'step' ? `${e.data.id}:${e.data.state}` : e.event),
    ['classify:run', 'classify:done', 'boards:done', 'web-1:run', 'web-1:done', 'web-2:run', 'web-2:done', 'answer']);
  assert.strictEqual(events[1].data.intent, 'info');
  assert.deepStrictEqual(events[4].data.sites.map(s => s.domain), ['hoanmy.com', 'other.vn']); // one per site
  assert.match(events[4].data.title, /giờ thăm bệnh Hoàn Mỹ/);
  assert.match(events[6].data.title, /hoanmy\.com/);
  assert.strictEqual(events[7].data.sources[0].title, 'Nội quy bệnh viện');
});

test('stream: wayfinding steps, nearest step, and an error event when the model fails', async () => {
  const ok = await call({ messages: [{ role: 'user', text: 'x' }], from: { floor: 'tang-2', id: 0 }, stream: true },
    { modelJson: { reply: 'ok', action: 'route', target: 'tang-2:1', nearest: true } });
  assert.deepStrictEqual(ok.events.map(e => e.event === 'step' ? `${e.data.id}:${e.data.state}` : e.event),
    ['classify:run', 'classify:done', 'rooms:run', 'rooms:done', 'nearest:done', 'answer']);
  assert.match(ok.events[2].data.title, /3 phòng/); // the catalog size: rooms with a real name (not "401")
  const bad = await call({ messages: [{ role: 'user', text: 'x' }], stream: true }, { fetchImpl: async () => { throw new Error('network'); } });
  assert.deepStrictEqual(bad.events.slice(-1), [{ event: 'error', data: { error: 'model-failed' } }]);
  assert.ok(bad.ended);
});
