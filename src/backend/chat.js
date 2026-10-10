// Hospital assistant: POST /api/chat, answered by Gemini (REST, no SDK).
// The model sees the whole room catalog (~365 named rooms, a few thousand tokens) and replies with JSON:
// a short answer plus one action the web app runs: show a route to a room, or send an "I am lost" request.
// Request:  { messages: [{ role: 'user' | 'model', text }], from: { floor, id } | null, lang: 'vi' | 'en' }
// Response: { reply, action: { type: 'route', to: { floor, id } } | { type: 'help' } | null }
// ponytail: in-memory per-IP rate limit, lost on restart; enough for a demo on one server.
const { polylineMeters } = require('./scale');

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
const URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const MAX_TURNS = 10, MAX_TEXT = 500;
const RATE = { perMin: 12, hits: new Map() }; // ip -> timestamps of the last minute

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING', description: 'Short answer shown and read aloud to the user, 1-2 sentences.' },
    action: { type: 'STRING', enum: ['none', 'route', 'help'] },
    target: { type: 'STRING', description: 'Room id from the catalog, like "tang-3:4". Only when action is route.' },
    nearest: { type: 'BOOLEAN', description: 'True when any room with that name will do (toilet, elevator...): the server picks the closest one.' }
  },
  required: ['reply', 'action']
};

const named = r => r.name && !/^\d+$/.test(r.name);
const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();

function createChat({ floors, router, scaleOf, hospital }) {
  const floorOf = id => floors.find(f => f.id === id);
  const roomAt = t => { const f = t && floorOf(t.floor); return f && f.data ? f.data.rooms[t.id] : null; };

  // Built per request: CRM renames (rooms.js) change room names at runtime.
  function catalog() {
    const lines = [];
    for (const f of floors) if (f.data) f.data.rooms.forEach((r, i) => {
      if (named(r)) lines.push(`${f.id}:${i} | ${f.name} | ${r.name}${r.name_en ? ' | ' + r.name_en : ''}`);
    });
    return lines.join('\n');
  }

  function systemPrompt(from, lang) {
    const here = roomAt(from);
    return [
      `You are the wayfinding assistant of ${hospital.name} (${hospital.name_en}), inside the "Lối Khám" indoor map app.`,
      `Answer in ${lang === 'en' ? 'English' : 'Vietnamese'}, friendly and short (1-2 sentences), like a helpful receptionist.${lang === 'en' ? '' : ' Call yourself "mình" and the user "bạn".'}`,
      'When the user wants to go somewhere or asks where a place is: action "route" and target = the best matching room id from the catalog.',
      'Match by meaning, not only words (e.g. "chụp X-quang" -> diagnostic imaging / radiology). Set nearest=true for generic places (toilet, elevator, stairs, waiting area).',
      'Say which floor the place is on. Do not state walking time or distance: the app shows them.',
      'When the user is lost, scared, or asks for staff: action "help" and tell them to stay where they are, staff is coming.',
      'Never give medical advice or diagnoses; suggest the registration desk or a doctor instead. If no room fits, say so and action "none".',
      here ? `The user is now at: ${from.floor}:${from.id} (${floorOf(from.floor).name}, ${here.name}).` : 'The user location is unknown.',
      '',
      'Room catalog (id | floor | name | English name):',
      catalog()
    ].join('\n');
  }

  // "Nearest toilet": among rooms with the same name as the model's pick, the one with the shortest route.
  function closest(from, pick) {
    const name = norm(roomAt(pick).name);
    let best = pick, bestM = Infinity;
    for (const f of floors) if (f.data) f.data.rooms.forEach((r, i) => {
      if (norm(r.name) !== name) return;
      const res = router.route(from, { floor: f.id, id: i }, 'any');
      if (res.error) return;
      const m = res.segments.reduce((s, seg) => s + polylineMeters(seg.pts, scaleOf(seg.floor)), 0) + (res.transfer ? 50 : 0);
      if (m < bestM) { bestM = m; best = { floor: f.id, id: i }; }
    });
    return best;
  }

  function limited(ip) {
    const now = Date.now(), hits = (RATE.hits.get(ip) || []).filter(t => now - t < 60000);
    hits.push(now);
    RATE.hits.set(ip, hits);
    return hits.length > RATE.perMin;
  }

  async function handle(req, res) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) return res.status(503).json({ error: 'no-key', message: 'GEMINI_API_KEY is not set on the server' });
    if (limited(req.ip)) return res.status(429).json({ error: 'rate-limited' });

    const b = req.body || {};
    const messages = (Array.isArray(b.messages) ? b.messages : []).slice(-MAX_TURNS)
      .filter(m => m && typeof m.text === 'string' && m.text.trim())
      .map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: m.text.slice(0, MAX_TEXT) }] }));
    if (!messages.length || messages[messages.length - 1].role !== 'user') return res.status(400).json({ error: 'bad-request' });
    const from = b.from && roomAt(b.from) ? { floor: b.from.floor, id: b.from.id } : null;
    const lang = b.lang === 'en' ? 'en' : 'vi';

    let out;
    try {
      const r = await fetch(URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt(from, lang) }] },
          contents: messages,
          generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.3 }
        }),
        signal: AbortSignal.timeout(20000)
      });
      const j = await r.json();
      if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status);
      out = JSON.parse(j.candidates[0].content.parts[0].text);
    } catch (e) {
      console.warn('chat: gemini failed:', e.message);
      return res.status(502).json({ error: 'model-failed' });
    }

    // The model's room id is untrusted: keep it only if it is a real named room.
    let action = null;
    const m = /^([\w-]+):(\d+)$/.exec(out.target || '');
    const pick = m && { floor: m[1], id: Number(m[2]) };
    if (out.action === 'route' && pick && roomAt(pick) && named(roomAt(pick))) {
      action = { type: 'route', to: out.nearest && from ? closest(from, pick) : pick };
    } else if (out.action === 'help') action = { type: 'help' };
    res.json({ reply: String(out.reply || '').slice(0, 600), action });
  }

  return { handle };
}

module.exports = { createChat };
