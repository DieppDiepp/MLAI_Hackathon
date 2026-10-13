// Run: npm test. Service slip photos through POST /api/chat (chat.js -> slip.js) with a fake model: no key, no
// network, no real slip (the photos of real slips hold personal data and stay out of git).
const test = require('node:test');
const assert = require('node:assert');
const { createChat } = require('./chat');

const box = (x, y) => [[x, y], [x + 40, y], [x + 40, y + 40], [x, y + 40]];
const floors = [{ id: 'tang-1', name: 'Tầng 1', name_en: 'Floor 1', level: 1, data: { rooms: [
  { name: 'QUẦY ĐĂNG KÝ KHÁM', polygon: box(0, 0) },          // 0: where the user stands
  { name: 'PHÒNG LẤY MẪU XÉT NGHIỆM', polygon: box(500, 0) },  // 1
  { name: 'PHÒNG SIÊU ÂM 1', polygon: box(100, 300) },         // 2
  { name: 'PHÒNG SIÊU ÂM 2', polygon: box(160, 300) },         // 3: same area as 2
  { name: 'PHÒNG SIÊU ÂM 1', polygon: box(1500, 900) },        // 4: same name, far away: another area
  { name: 'QUẦY THU NGÂN', polygon: box(50, 50) },             // 5
  { name: '106', polygon: box(900, 900) }                      // 6: numbered rooms are not in the catalog
] } }];
// fake router: straight line between room corners, 1 px = 1 m
const router = { route: (a, b) => {
  const p = t => floors[0].data.rooms[t.id].polygon[0];
  return { segments: [{ floor: 'tang-1', pts: [p(a), p(b)] }] };
} };
const queue = require('./data/queue_sim.json');
const chat = createChat({ floors, router, scaleOf: () => [1, 1], hospital: { name: 'BV', name_en: 'H' }, queue });

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const modelReply = json => ({ output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(json) }] }] });

async function call(slip, body = {}) {
  process.env.OPENAI_API_KEY = 'test';
  const calls = [];
  global.fetch = async (url, opts) => { const b = JSON.parse(opts.body); calls.push(b); return { ok: true, json: async () => modelReply(slip) }; };
  const out = { status: 200, raw: '' };
  const res = { status: s => { out.status = s; return res; }, json: j => { out.body = j; },
    writeHead: s => { out.status = s; }, write: t => { out.raw += t; }, end: () => {} };
  await chat.handle({ ip: Math.random(), body: { messages: [{ role: 'user', text: 'đi đâu trước?' }], from: { floor: 'tang-1', id: 0 }, images: [IMG, IMG], ...body } }, res);
  out.events = out.raw.split('\n\n').filter(Boolean).map(b => ({ event: /^event: (.+)$/m.exec(b)[1], data: JSON.parse(/^data: (.+)$/m.exec(b)[1]) }));
  return { ...out, calls };
}
const slip = (stations, return_to = 'Phòng khám 106') => ({ stations, return_to });
const lab = { place: 'Phòng lấy mẫu tầng 1 - Tầng 1', services: ['CRP'], paid: true, target: 'tang-1:1' };
const us = { place: 'Khu siêu âm CĐHA - Tầng 1', services: ['Siêu âm ổ bụng'], paid: true, target: 'tang-1:2' };

test('photos go straight to the slip reader with the images, not to the classifier', async () => {
  const { calls, body } = await call(slip([lab]));
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].text.format.name, 'service_slip');
  assert.deepStrictEqual(calls[0].input[0].content.map(c => c.type), ['input_text', 'input_image', 'input_image']);
  assert.match(calls[0].instructions, /Never output personal data/);
  assert.match(calls[0].instructions, /tang-1:1 \| Tầng 1 \| PHÒNG LẤY MẪU XÉT NGHIỆM/);
  assert.strictEqual(body.action.type, 'plan');
  assert.strictEqual(body.action.simulated, true);
});

test('plan: lab first (slow result), ultrasound in the least busy room of its area, back to the slip room', async () => {
  const { body } = await call(slip([us, lab]));
  const stops = body.action.stops;
  assert.deepStrictEqual(stops.map(s => s.kind), ['lab', 'ultrasound']);
  assert.ok([2, 3].includes(stops[1].to.id)); // ultrasound 1 or 2 of the same area, never the far room 4
  assert.strictEqual(body.action.back, 'Phòng khám 106');
  assert.ok(body.action.readyAt >= stops[0].resultAt);
  assert.match(body.reply, /^Bạn nên tới Phòng lấy mẫu xét nghiệm trước/);
  assert.match(body.reply, /quay lại Phòng khám 106/);
});

test('an unpaid slip adds the cashier first', async () => {
  const { body } = await call(slip([{ ...us, paid: false }]));
  assert.deepStrictEqual(body.action.stops.map(s => s.kind), ['cashier', 'ultrasound']);
  assert.match(body.reply, /đóng tiền/);
});

test('made-up rooms are dropped and named; no slip in the photo; no room at all', async () => {
  const some = await call(slip([lab, { place: 'Phòng bí ẩn', services: [], paid: true, target: 'tang-9:1' }, { ...us, target: 'tang-1:6' }]));
  assert.deepStrictEqual(some.body.action.stops.map(s => s.kind), ['lab']);
  assert.match(some.body.reply, /chưa thấy Phòng bí ẩn, Khu siêu âm CĐHA/);
  const none = await call(slip([]));
  assert.deepStrictEqual([none.body.action, /chưa đọc được phiếu/.test(none.body.reply)], [null, true]);
  const lost = await call(slip([{ ...lab, target: null }]));
  assert.strictEqual(lost.body.action, null);
});

test('stream: slip steps then the plan; bad images are refused', async () => {
  const { events } = await call(slip([us, lab]), { stream: true });
  assert.deepStrictEqual(events.map(e => e.event === 'step' ? `${e.data.id}:${e.data.state}` : e.event),
    ['slip:run', 'slip:done', 'rooms:done', 'queue:done', 'order:done', 'answer']);
  assert.match(events[3].data.title, /giả lập/);
  assert.match(events[3].data.detail, /vắng nhất trong 2 phòng/);
  const bad = await call(slip([lab]), { images: ['https://example.com/a.jpg'] });
  assert.deepStrictEqual([bad.status, bad.body], [400, { error: 'bad-image' }]);
});
