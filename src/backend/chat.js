// Hospital assistant: POST /api/chat, answered by an OpenAI model (llm.js, REST, no SDK).
// Model calls per question (the wayfinding answer runs in parallel with step 1 to save time):
//   1. classify: route (where is / how to get to a place), info (hours, rules, insurance...), help (lost), other.
//   2. answer:   route/help/other -> the room catalog only (~365 named rooms).
//                info -> the catalog plus the hospital's notice boards (data/info/*.md), and the model may
//                search the web (OpenAI web_search) when the boards do not answer.
// The answer is JSON: a short reply plus one action the web app runs (a route to a room, or the "I am lost" request).
// With photos of service slips (images: up to 4 data URLs), the classifier is skipped: slip.js reads them and
// plans the visit (action type 'plan').
// Request:  { messages: [{ role: 'user' | 'model', text }], from: { floor, id } | null, lang: 'vi' | 'en', stream?: true,
//             images?: ['data:image/jpeg;base64,...'] }
// Response: { reply, action: { type: 'route', to: { floor, id } } | { type: 'help' } | { type: 'plan', ... } | null,
//             sources: [{ type: 'board', title } | { type: 'web', title, url, domain }] }
// With stream: true the response is server-sent events instead: `step` events while working (shown as the
// "thinking" steps in the chat), then one `answer` event with the JSON above, or one `error` event.
// ponytail: in-memory per-IP rate limit, lost on restart; enough for a demo on one server.
const { polylineMeters } = require('./scale');
const llm = require('./llm');
const { createSlip } = require('./slip');

const MAX_TURNS = 10, MAX_TEXT = 500, MAX_REPLY = 600, MAX_SITES = 5, MAX_CITED = 4;
const MAX_IMAGES = 4, MAX_IMAGE_CHARS = 3e6; // the web app shrinks photos to ~300 kB before sending
const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const RATE = { perMin: 12, hits: new Map() }; // ip -> timestamps of the last minute

// Strict structured output: every key is required, optional ones are nullable.
const SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string', description: 'Short answer shown and read aloud to the user, 1-2 sentences.' },
    action: { type: 'string', enum: ['none', 'route', 'help'] },
    target: { type: ['string', 'null'], description: 'Room id from the catalog, like "tang-3:4". Only when action is route, else null.' },
    nearest: { type: ['boolean', 'null'], description: 'True when any room with that name will do (toilet, elevator...): the server picks the closest one.' }
  },
  required: ['reply', 'action', 'target', 'nearest'],
  additionalProperties: false
};
const INFO_SCHEMA = {
  ...SCHEMA,
  properties: { ...SCHEMA.properties, source: { type: ['string', 'null'], description: 'Exact title of the notice board the answer comes from, or null.' } },
  required: [...SCHEMA.required, 'source']
};
const INTENTS = ['route', 'info', 'help', 'other'];
const INTENT_SCHEMA = { type: 'object', properties: { intent: { type: 'string', enum: INTENTS } }, required: ['intent'], additionalProperties: false };
const CLASSIFY_PROMPT = [
  'Classify the LAST user message of a chat with the assistant of a hospital indoor-map app. Earlier turns are context only.',
  'route: where is a place, how to get somewhere, wants to go to a room, department, toilet, elevator, cashier.',
  'info: a question about the hospital that is not only a location: opening or visiting hours, rules, insurance, fees, procedures, patient rights, phone number, services, waiting time for results.',
  'help: the user is lost, scared, or asks for staff to come.',
  'other: greetings, thanks, medical questions (symptoms, drugs), anything else.',
  'If the message asks both where something is and an info question, answer info.'
].join('\n');

const named = r => r.name && !/^\d+$/.test(r.name);
const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
const domainOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; } };
// The app shows sources itself: drop markdown links "([site](url))", bare links and bold marks from the reply.
const plain = s => String(s || '').replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/https?:\/\/\S+/g, '').replace(/\*\*/g, '').replace(/[ \t]+\n/g, '\n').trim();

// boards: [{ title, text }] read from data/info/*.md by server.js; may be empty.
// queue: simulated queues for slip plans (data/queue_sim.json); walk: walking speed and floor change time.
function createChat({ floors, router, scaleOf, hospital, boards = [], queue = { kinds: [] }, walk }) {
  const floorOf = id => floors.find(f => f.id === id);
  const roomAt = t => { const f = t && floorOf(t.floor); return f && f.data ? f.data.rooms[t.id] : null; };

  // Built per request: CRM renames (rooms.js) change room names at runtime.
  function catalog() {
    const lines = [];
    for (const f of floors) if (f.data) f.data.rooms.forEach((r, i) => {
      if (named(r)) lines.push(`${f.id}:${i} | ${f.name} | ${r.name}${r.name_en ? ' | ' + r.name_en : ''}`);
    });
    return lines;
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
      catalog().join('\n')
    ].join('\n');
  }

  const slip = createSlip({ floors, router, scaleOf, polylineMeters, hospital, catalog, queue, walk });

  // Info questions: the same rules plus the notice boards, which win over anything found on the web.
  function infoPrompt(from, lang) {
    return [
      systemPrompt(from, lang),
      '',
      'This question is about hospital information. Answer from the notice boards below first and quote times, numbers and rules exactly; set source to the title of the board you used.',
      'The boards only cover opening hours of the clinics, visiting hours, hospital rules and patient rights.',
      `For anything else (insurance, prices, phone numbers, services, doctors, test result times...) you MUST call web_search before answering (prefer the official site hoanmy.com, about ${hospital.name_en}), and set source to null. If the web and a board disagree, trust the board.`,
      'If you still cannot find it, say so and suggest the registration desk. Up to 3 short sentences, plain text: no markdown, no links or URLs (the app shows the sources).',
      'If the user also wants to go somewhere, also set action "route" as above.',
      '',
      'Notice boards on the hospital walls (transcribed from photos):',
      ...boards.map(b => `=== ${b.title} ===\n${b.text}`)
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

  // Runs the two model calls. step(id, state, title, extra) reports progress; ids are stable so the client
  // can turn a 'run' step into 'done'.
  async function answer({ messages, from, lang, step }) {
    const T = (vi, en) => (lang === 'en' ? en : vi);

    step('classify', 'run', T('Đang hiểu câu hỏi', 'Understanding the question'));
    // The wayfinding answer starts together with the classifier (saves ~1.5 s); dropped if the question is info.
    const wayfinding = llm.askJson({ instructions: systemPrompt(from, lang), messages, schema: SCHEMA, name: 'assistant_reply' });
    wayfinding.catch(() => {}); // awaited below only when used
    let intent = 'route'; // classifier down: fall back to the wayfinding flow, which also handles help and refusals
    try {
      intent = (await llm.askJson({ instructions: CLASSIFY_PROMPT, messages: messages.slice(-4), schema: INTENT_SCHEMA, name: 'intent' })).intent;
    } catch (e) { console.warn('chat: classify failed, using route:', e.message); }
    if (!INTENTS.includes(intent)) intent = 'route';
    step('classify', 'done', {
      route: T('Câu hỏi về đường đi', 'A wayfinding question'), info: T('Câu hỏi về thông tin bệnh viện', 'A question about the hospital'),
      help: T('Bạn cần hỗ trợ', 'You need help'), other: T('Câu hỏi chung', 'A general question')
    }[intent], { intent });

    const rooms = catalog().length;
    let out, cited = [];
    const seen = []; // web pages the search went through: shown as sources when the answer cites none
    if (intent === 'info') {
      if (boards.length) step('boards', 'done', T(`Đã đọc ${boards.length} bảng thông tin dán tại bệnh viện`, `Read ${boards.length} notice boards of the hospital`),
        { detail: boards.map(b => b.title).join(' · ') });
      const ids = {};
      const r = await llm.searchJson({
        instructions: infoPrompt(from, lang), messages, schema: INFO_SCHEMA, name: 'info_reply',
        onSearch: s => {
          const id = ids[s.id] || (ids[s.id] = 'web-' + (Object.keys(ids).length + 1));
          if (s.state === 'run') return step(id, 'run', T('Đang tìm trên web', 'Searching the web'));
          const sites = [...new Map(s.urls.map(u => [domainOf(u), { url: u, domain: domainOf(u) }])).values()].filter(x => x.domain).slice(0, MAX_SITES);
          seen.push(...s.urls);
          const title = s.kind === 'search'
            ? (s.queries[0] ? T(`Đã tìm “${s.queries[0]}”`, `Searched “${s.queries[0]}”`) : T('Đã tìm trên web', 'Searched the web'))
            : T(`Đã đọc trang ${sites[0] ? sites[0].domain : ''}`, `Read ${sites[0] ? sites[0].domain : 'a page'}`);
          step(id, 'done', title, { sites });
        }
      });
      out = r.json; cited = r.cited;
    } else {
      step('rooms', 'run', T(`Đang tra ${rooms} phòng trên bản đồ`, `Looking through ${rooms} rooms on the map`));
      out = await wayfinding;
      step('rooms', 'done', T(`Đã tra ${rooms} phòng trên bản đồ`, `Looked through ${rooms} rooms on the map`));
    }

    // The model's room id is untrusted: keep it only if it is a real named room.
    let action = null;
    const m = /^([\w-]+):(\d+)$/.exec(out.target || '');
    const pick = m && { floor: m[1], id: Number(m[2]) };
    if (out.action === 'route' && pick && roomAt(pick) && named(roomAt(pick))) {
      const to = out.nearest && from ? closest(from, pick) : pick;
      if (out.nearest && from) step('nearest', 'done', T(`Chọn ${roomAt(to).name} gần bạn nhất`, `Picked the ${roomAt(to).name_en || roomAt(to).name} nearest to you`));
      action = { type: 'route', to };
    } else if (out.action === 'help') action = { type: 'help' };

    // Sources: the board the model names (only a real one) and the web pages its answer cites.
    const sources = [];
    const board = out.source && boards.find(b => norm(b.title) === norm(out.source));
    if (board) sources.push({ type: 'board', title: board.title });
    const web = cited.length ? cited : !board ? [...new Set(seen)].map(url => ({ url, title: '' })) : [];
    for (const c of web) {
      const domain = domainOf(c.url);
      if (domain && sources.filter(s => s.type === 'web').length < MAX_CITED && !sources.some(s => s.domain === domain)) sources.push({ type: 'web', title: c.title || domain, url: c.url, domain });
    }
    return { reply: plain(out.reply).slice(0, MAX_REPLY), action, sources };
  }

  async function handle(req, res) {
    if (!llm.hasKey()) return res.status(503).json({ error: 'no-key', message: 'OPENAI_API_KEY is not set on the server' });
    if (limited(req.ip)) return res.status(429).json({ error: 'rate-limited' });

    const b = req.body || {};
    const messages = (Array.isArray(b.messages) ? b.messages : []).slice(-MAX_TURNS)
      .filter(m => m && typeof m.text === 'string' && m.text.trim())
      .map(m => ({ role: m.role === 'model' ? 'assistant' : 'user', content: m.text.slice(0, MAX_TEXT) }));
    if (!messages.length || messages[messages.length - 1].role !== 'user') return res.status(400).json({ error: 'bad-request' });
    const from = b.from && roomAt(b.from) ? { floor: b.from.floor, id: b.from.id } : null;
    const lang = b.lang === 'en' ? 'en' : 'vi';
    const stream = b.stream === true;
    const images = Array.isArray(b.images) ? b.images.filter(u => typeof u === 'string' && u.length <= MAX_IMAGE_CHARS && IMAGE.test(u)).slice(0, MAX_IMAGES) : [];
    if (Array.isArray(b.images) && b.images.length && !images.length) return res.status(400).json({ error: 'bad-image' });

    if (stream) res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
    const send = (event, data) => { if (stream) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    const step = (id, state, title, extra = {}) => send('step', { id, state, title, ...extra });
    try {
      const result = images.length
        ? await slip.answer({ images, note: messages[messages.length - 1].content, from, lang, step })
        : await answer({ messages, from, lang, step });
      if (!stream) return res.json(result);
      send('answer', result);
    } catch (e) {
      console.warn('chat: model failed:', e.message);
      if (!stream) return res.status(502).json({ error: 'model-failed' });
      send('error', { error: 'model-failed' });
    }
    res.end();
  }

  return { handle };
}

module.exports = { createChat };
