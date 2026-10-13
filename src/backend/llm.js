// Model calls of the hospital assistant: OpenAI Responses API over REST (no SDK).
// One place to change provider: chat.js only calls hasKey(), askJson() and searchJson(); tts.js calls speech().
// Env (src/backend/.env, never committed): OPENAI_API_KEY, optional OPENAI_MODEL and OPENAI_REASONING.
// Read at call time, because server.js loads .env after the modules are required.
const URL = 'https://api.openai.com/v1/responses';
const TIMEOUT_MS = 20000, SEARCH_TIMEOUT_MS = 45000;

const hasKey = () => !!process.env.OPENAI_API_KEY;

// Request body shared by both calls: strict structured output, fastest reasoning, nothing stored at OpenAI.
function request({ instructions, messages, schema, name }) {
  return {
    model: process.env.OPENAI_MODEL || 'gpt-6-luna',
    reasoning: { effort: process.env.OPENAI_REASONING || 'none' }, // 'none' = fastest answer
    instructions,
    input: messages,
    text: { format: { type: 'json_schema', name, schema, strict: true } },
    store: false // do not keep patient questions on OpenAI's side
  };
}

const post = (body, timeout) => fetch(URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(timeout)
});

// The JSON text of the model's message, or an error when it refused or said nothing.
function messageJson(output) {
  const msg = (output || []).find(o => o.type === 'message');
  const part = msg && msg.content.find(c => c.type === 'output_text');
  if (!part) throw new Error(msg && msg.content.some(c => c.type === 'refusal') ? 'refused' : 'no answer');
  return JSON.parse(part.text);
}

// Sends the system prompt and the turns ({ role: 'user' | 'assistant', content }) and returns the model's JSON,
// forced to match `schema`. Throws on HTTP errors, refusals or a missing answer.
async function askJson({ instructions, messages, schema, name = 'answer' }) {
  const r = await post(request({ instructions, messages, schema, name }), TIMEOUT_MS);
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status);
  return messageJson(j.output);
}

// Same as askJson, but the model may search the web (OpenAI's hosted web_search tool) before answering.
// Streams the answer so the caller sees each search as it happens:
//   onSearch({ id, state: 'run' })                                 a search started
//   onSearch({ id, state: 'done', kind, queries, urls })            kind: 'search' | 'open_page' | 'find_in_page'
// Returns { json, cited: [{ url, title }] }: cited = the pages the answer quotes (url_citation annotations).
async function searchJson({ instructions, messages, schema, name = 'answer', onSearch = () => {} }) {
  const r = await post({
    ...request({ instructions, messages, schema, name }),
    stream: true,
    tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'VN', city: 'Ho Chi Minh City' } }],
    include: ['web_search_call.action.sources']
  }, SEARCH_TIMEOUT_MS);
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error((j.error && j.error.message) || 'HTTP ' + r.status);
  }
  let text = null;
  const cited = [];
  for await (const e of sseEvents(r.body)) {
    const item = e.item;
    if (e.type === 'response.output_item.added' && item.type === 'web_search_call') onSearch({ id: item.id, state: 'run' });
    else if (e.type === 'response.output_item.done' && item.type === 'web_search_call') {
      const a = item.action || {};
      onSearch({ id: item.id, state: 'done', kind: a.type || 'search',
        queries: a.queries || (a.query ? [a.query] : []),
        urls: a.sources ? a.sources.map(s => s.url).filter(Boolean) : a.url ? [a.url] : [] });
    } else if (e.type === 'response.output_text.annotation.added' && e.annotation.type === 'url_citation') {
      if (!cited.some(c => c.url === e.annotation.url)) cited.push({ url: e.annotation.url, title: e.annotation.title || '' });
    } else if (e.type === 'response.output_text.done') text = e.text;
    else if (e.type === 'response.failed' || e.type === 'error') {
      throw new Error((e.response && e.response.error && e.response.error.message) || e.message || 'stream failed');
    }
  }
  if (text === null) throw new Error('no answer');
  return { json: JSON.parse(text), cited };
}

// Text to speech: { model, voice, input, instructions? } -> the raw fetch Response (mp3 body, streamed).
const speech = (params, signal) => fetch('https://api.openai.com/v1/audio/speech', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
  body: JSON.stringify({ response_format: 'mp3', ...params }),
  signal
});

// Parses a server-sent-events body into the JSON of each `data:` block.
async function* sseEvents(body) {
  const dec = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const data = buf.slice(0, i).split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
      buf = buf.slice(i + 2);
      if (data && data !== '[DONE]') yield JSON.parse(data);
    }
  }
}

module.exports = { hasKey, askJson, searchJson, speech, sseEvents };
