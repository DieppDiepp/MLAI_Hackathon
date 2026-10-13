// POST /api/tts { text, lang } -> audio/mpeg: the assistant's reply read aloud by OpenAI text-to-speech, female voice.
// Main voice: gpt-4o-mini-tts "marin" (best quality, ~1.5 s). Measured 2026-10-12: about 1 call in 3 hung for
// 20-60 s, so when no audio arrives within FIRST_BYTE_MS the call is dropped and tts-1 "nova" (also female,
// steady ~2.5 s) answers instead. The key stays on the server; the web app never sees it.
// ponytail: in-memory per-IP rate limit, lost on restart; enough for a demo on one server.
const { Readable } = require('stream');
const llm = require('./llm');

const MAX_TEXT = 600, FIRST_BYTE_MS = 4000, FALLBACK_MS = 15000;
const RATE = { perMin: 30, hits: new Map() };
const STYLE = {
  vi: 'Nói tiếng Việt tự nhiên, giọng nữ ấm áp, rõ ràng như nhân viên lễ tân bệnh viện, tốc độ vừa phải để người lớn tuổi nghe kịp.',
  en: 'Warm, clear female voice of a friendly hospital receptionist, at a calm pace for elderly listeners.'
};

// Calls one voice. Resolves with { res, first } once the first audio bytes arrived, rejects after `wait` ms.
async function attempt(params, wait) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), wait);
  try {
    const res = await llm.speech(params, ctrl.signal);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const reader = res.body.getReader();
    const first = await reader.read(); // the timer still runs: a call that hangs before any audio is aborted
    clearTimeout(timer);
    return { reader, first };
  } catch (e) { clearTimeout(timer); throw e; }
}

// firstByteMs: how long the main voice may stay silent before the fallback takes over (tests make it short).
function createTts({ firstByteMs = FIRST_BYTE_MS } = {}) {
  function limited(ip) {
    const now = Date.now(), hits = (RATE.hits.get(ip) || []).filter(t => now - t < 60000);
    hits.push(now);
    RATE.hits.set(ip, hits);
    return hits.length > RATE.perMin;
  }

  async function handle(req, res) {
    if (!llm.hasKey()) return res.status(503).json({ error: 'no-key' });
    if (limited(req.ip)) return res.status(429).json({ error: 'rate-limited' });
    const b = req.body || {};
    const text = typeof b.text === 'string' ? b.text.trim().slice(0, MAX_TEXT) : '';
    if (!text) return res.status(400).json({ error: 'bad-request' });
    const instructions = STYLE[b.lang === 'en' ? 'en' : 'vi'];

    let got;
    try {
      got = await attempt({ model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts', voice: process.env.OPENAI_TTS_VOICE || 'marin', input: text, instructions }, firstByteMs);
    } catch (e) {
      console.warn('tts: main voice failed, using tts-1:', e.message);
      try {
        got = await attempt({ model: 'tts-1', voice: 'nova', input: text }, FALLBACK_MS); // tts-1 has no instructions
      } catch (e2) {
        console.warn('tts: fallback failed:', e2.message);
        return res.status(502).json({ error: 'tts-failed' });
      }
    }
    // Pass the audio on as it arrives.
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' });
    const { reader, first } = got;
    if (!first.done) res.write(Buffer.from(first.value));
    Readable.from((async function* () { for (;;) { const c = await reader.read(); if (c.done) return; yield Buffer.from(c.value); } })())
      .on('error', e => { console.warn('tts: stream broke:', e.message); res.end(); })
      .pipe(res);
  }

  return { handle };
}

module.exports = { createTts };
