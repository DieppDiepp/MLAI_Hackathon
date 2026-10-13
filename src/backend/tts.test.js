// Run: npm test. /api/tts with a fake fetch: no key, no network. Checks the request sent to OpenAI (female voice,
// text cut to 600 characters), the audio passed through, the fallback voice when the main one hangs, and errors.
const test = require('node:test');
const assert = require('node:assert');
const { Writable } = require('stream');
const { createTts } = require('./tts');

const tts = createTts({ firstByteMs: 100 });

// An mp3 response, or one that never sends audio (until the call is aborted).
const audio = bytes => new Response(Buffer.from(bytes), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
const hanging = signal => new Response(new ReadableStream({ pull: () => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted')))) }));

async function call(body, { fetchImpl, ip = Math.random(), key = 'test' } = {}) {
  if (key) process.env.OPENAI_API_KEY = key; else delete process.env.OPENAI_API_KEY;
  const sent = [];
  global.fetch = async (url, opts) => { const b = JSON.parse(opts.body); sent.push(b); return fetchImpl ? fetchImpl(b, opts.signal) : audio('ID3abc'); };
  const out = { status: 200, chunks: [] };
  const res = new Writable({ write(c, e, cb) { out.chunks.push(c); cb(); } });
  res.status = s => { out.status = s; return res; };
  res.json = j => { out.body = j; res.end(); };
  res.writeHead = (s, h) => { out.status = s; out.headers = h; };
  const done = new Promise(ok => res.on('finish', ok));
  await tts.handle({ ip, body }, res);
  await done;
  return { ...out, audio: Buffer.concat(out.chunks).toString(), sent };
}

test('reads the text with the main female voice and passes the mp3 through', async () => {
  const r = await call({ text: '  Giờ thăm bệnh  ', lang: 'vi' });
  assert.strictEqual(r.headers['Content-Type'], 'audio/mpeg');
  assert.strictEqual(r.audio, 'ID3abc');
  assert.deepStrictEqual([r.sent.length, r.sent[0].model, r.sent[0].voice, r.sent[0].input, r.sent[0].response_format], [1, 'gpt-4o-mini-tts', 'marin', 'Giờ thăm bệnh', 'mp3']);
  assert.match(r.sent[0].instructions, /tiếng Việt/);
  assert.strictEqual((await call({ text: 'a'.repeat(900) })).sent[0].input.length, 600);
});

test('main voice hangs or fails: tts-1 nova answers', async () => {
  const hang = await call({ text: 'x' }, { fetchImpl: (b, signal) => (b.model === 'tts-1' ? audio('NOVA') : hanging(signal)) });
  assert.deepStrictEqual([hang.audio, hang.sent.map(b => b.voice)], ['NOVA', ['marin', 'nova']]);
  const down = await call({ text: 'x' }, { fetchImpl: b => (b.model === 'tts-1' ? audio('NOVA') : new Response('{}', { status: 500 })) });
  assert.strictEqual(down.audio, 'NOVA');
});

test('errors: no key 503, empty text 400, both voices down 502, rate limit 429', async () => {
  assert.strictEqual((await call({ text: 'x' }, { key: null })).status, 503);
  assert.strictEqual((await call({ text: '   ' })).status, 400);
  assert.strictEqual((await call({ text: 'x' }, { fetchImpl: () => new Response('{}', { status: 500 }) })).status, 502);
  const codes = [];
  for (let i = 0; i < 31; i++) codes.push((await call({ text: 'x' }, { ip: 'same' })).status);
  assert.deepStrictEqual([codes[29], codes[30]], [200, 429]);
});
