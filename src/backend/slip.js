// Service slip photos ("phiếu chỉ định dịch vụ") -> a visit plan. Used by chat.js when the user sends photos.
//   1. The model reads the photos: each place group printed on the slip, its services, the paid stamp,
//      the room on the map where it is done (from the room catalog), and where to go back with the results.
//      It is told to ignore personal fields; photos are not stored (store: false at OpenAI, nothing on disk here).
//   2. The server checks every room id, swaps a busy room for a free one of the same kind next door
//      (ultrasound 1, 2, 3...), adds the cashier first when a slip is not paid, and orders the stops (visit.js).
// Queues are simulated (data/queue_sim.json), so the plan says so.
const llm = require('./llm');
const { createVisit } = require('./visit');

const NEAR_PX = 400; // rooms of the same kind closer than this (plan pixels) count as one area, e.g. ultrasound 1, 2, 3
const TZ = 'Asia/Ho_Chi_Minh';

const SLIP_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['stations', 'return_to'],
  properties: {
    stations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['place', 'services', 'paid', 'target'],
        properties: {
          place: { type: 'string', description: 'The place group row exactly as printed, e.g. "Khu siêu âm CĐHA - Tầng 1".' },
          services: { type: 'array', items: { type: 'string' }, description: 'Service lines of this group exactly as printed.' },
          paid: { type: 'boolean', description: 'True when the slip of this group has a "Đã thu tiền" (paid) stamp.' },
          target: { type: ['string', 'null'], description: 'Room id from the catalog where this group is done, like "tang-1:89", or null.' }
        }
      }
    },
    return_to: { type: ['string', 'null'], description: 'The room after "Khoa:" exactly as printed (where the patient goes back with the results), or null.' }
  }
};

const named = r => r.name && !/^\d+$/.test(r.name);
const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
const center = r => r.polygon.reduce((a, [x, y]) => [a[0] + x / r.polygon.length, a[1] + y / r.polygon.length], [0, 0]);
const pretty = s => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s); // "PHÒNG LẤY MẪU" -> "Phòng lấy mẫu"

// queue: data/queue_sim.json. walk: walking speed and floor change time, the same numbers as GET /api/route.
function createSlip({ floors, router, scaleOf, polylineMeters, hospital, catalog, queue, walk = { speedMps: 1.1, floorChangeSec: 40 } }) {
  const visit = createVisit({ kinds: queue.kinds });
  const floorOf = id => floors.find(f => f.id === id);
  const roomAt = t => { const f = t && floorOf(t.floor); return f && f.data ? f.data.rooms[t.id] : null; };
  const key = t => `${t.floor}:${t.id}`;

  function walkMin(a, b) {
    if (key(a) === key(b)) return 0;
    const r = router.route(a, b, 'any');
    if (r.error) return 30; // no path found: count it as far, it still shows on the map
    const m = r.segments.reduce((s, seg) => s + polylineMeters(seg.pts, scaleOf(seg.floor)), 0);
    return (m / walk.speedMps + (r.transfer ? walk.floorChangeSec : 0)) / 60;
  }

  function prompt() {
    return [
      `You read hospital service slips ("phiếu chỉ định dịch vụ") of ${hospital.name}. The photos may show one or more slips.`,
      'For each place group row printed in the service table (a row such as "Khu siêu âm CĐHA - Tầng 1" or "Phòng lấy mẫu tầng 1 - Tầng 1"):',
      '- place and services: copy the Vietnamese text exactly as printed, do not translate;',
      '- paid: true when that slip has a "Đã thu tiền" stamp;',
      '- target: the room id from the catalog where this group is done (match by meaning and floor; for an area with several rooms, any one of them), or null if none fits.',
      'return_to: the room after "Khoa:" exactly as printed, or null.',
      'Never output personal data: names, dates of birth, addresses, phone numbers, diagnoses, codes. Some of it may be blurred: ignore it.',
      'If the photos do not show a service slip, return an empty stations list.',
      '',
      'Room catalog (id | floor | name | English name):',
      catalog().join('\n')
    ].join('\n');
  }

  // A real named room from the model's id, then the least busy room of the same kind in the same area.
  function resolve(st, from, now) {
    const m = /^([\w-]+):(\d+)$/.exec(st.target || '');
    const pick = m && { floor: m[1], id: Number(m[2]) };
    if (!pick || !roomAt(pick) || !named(roomAt(pick))) return null;
    const room = roomAt(pick), kind = visit.kindOf(room.name, st.place);
    const base = norm(room.name).replace(/[\s\d]+$/, ''), [cx, cy] = center(room);
    const area = floorOf(pick.floor).data.rooms
      .map((r, i) => ({ r, to: { floor: pick.floor, id: i } }))
      .filter(({ r }) => named(r) && norm(r.name).replace(/[\s\d]+$/, '') === base && Math.hypot(center(r)[0] - cx, center(r)[1] - cy) < NEAR_PX)
      .map(({ to }) => ({ to, waiting: visit.waiting(kind, key(to), now) }));
    const cost = c => c.waiting * kind.perPatientMin + (from ? walkMin(from, c.to) : 0);
    const best = area.reduce((b, c) => (cost(c) < cost(b) ? c : b), area[0]);
    return { to: best.to, kind, waiting: best.waiting, areaSize: area.length, place: st.place, services: st.services, paid: st.paid };
  }

  // The cashier closest to the user (any floor), for slips that are not paid yet.
  function cashier(from, now) {
    let best = null;
    for (const f of floors) if (f.data) f.data.rooms.forEach((r, i) => {
      if (!named(r) || visit.kindOf(r.name).kind !== 'cashier') return;
      const to = { floor: f.id, id: i }, w = from ? walkMin(from, to) : Math.abs(f.level);
      if (!best || w < best.w) best = { to, w };
    });
    if (!best) return null;
    const kind = visit.kindOf(roomAt(best.to).name);
    return { to: best.to, kind, waiting: visit.waiting(kind, key(best.to), now), first: true, cashier: true, place: '', services: [] };
  }

  async function answer({ images, note, from, lang, step, now = Date.now() }) {
    const T = (vi, en) => (lang === 'en' ? en : vi);
    const name = t => pretty(lang === 'en' ? roomAt(t).name_en || roomAt(t).name : roomAt(t).name);
    const clock = ms => new Date(ms).toLocaleTimeString(lang === 'en' ? 'en-GB' : 'vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: TZ });

    step('slip', 'run', T('Đang đọc phiếu chỉ định', 'Reading the service slip'));
    const read = await llm.askJson({
      instructions: prompt(), schema: SLIP_SCHEMA, name: 'service_slip',
      messages: [{ role: 'user', content: [{ type: 'input_text', text: note || 'Đọc phiếu chỉ định.' }, ...images.map(url => ({ type: 'input_image', image_url: url }))] }]
    });
    const stations = Array.isArray(read.stations) ? read.stations.filter(s => s && s.place) : [];
    step('slip', 'done', T(`Đọc được ${stations.length} nơi cần đến`, `Found ${stations.length} place${stations.length === 1 ? '' : 's'} to visit`),
      { detail: stations.map(s => s.place).join(' · ') });
    if (!stations.length) {
      return { reply: T('Mình chưa đọc được phiếu chỉ định trong ảnh. Bạn chụp lại rõ phần bảng dịch vụ nhé.', 'I could not read a service slip in the photo. Please take it again with the service table in focus.'), action: null, sources: [] };
    }

    // Rooms on the map; two groups in the same room become one stop.
    const stops = [], missing = [];
    for (const st of stations) {
      const s = resolve(st, from, now);
      if (!s) { missing.push(st.place); continue; }
      const same = stops.find(x => key(x.to) === key(s.to));
      if (same) { same.services.push(...s.services); same.paid = same.paid && s.paid; } else stops.push(s);
    }
    if (stops.some(s => !s.paid)) { const c = cashier(from, now); if (c) stops.unshift(c); }
    step('rooms', 'done', T(`Tìm thấy ${stops.length} phòng trên bản đồ`, `Found ${stops.length} room${stops.length === 1 ? '' : 's'} on the map`),
      { detail: [...stops.map(s => `${name(s.to)} (${floorOf(s.to.floor).name})`), ...missing.map(p => T(`không thấy: ${p}`, `not found: ${p}`))].join(' · ') });
    if (!stops.length) {
      return { reply: T(`Mình chưa tìm thấy ${missing.join(', ')} trên bản đồ. Bạn hỏi quầy đăng ký giúp mình nhé.`, `I could not find ${missing.join(', ')} on the map. Please ask the registration desk.`), action: null, sources: [] };
    }

    step('queue', 'done', T('Đã xem hàng chờ (số liệu giả lập)', 'Checked the queues (simulated numbers)'), {
      detail: stops.map(s => `${name(s.to)}: ${s.waiting} ${T('người', s.waiting === 1 ? 'person' : 'people')}${s.areaSize > 1 ? T(`, vắng nhất trong ${s.areaSize} phòng`, `, least busy of ${s.areaSize} rooms`) : ''}`).join(' · ')
    });
    const plan = visit.order(stops, walkMin, from);
    step('order', 'done', plan.tried > 1 ? T(`Đã thử ${plan.tried} thứ tự, chọn cách có đủ kết quả sớm nhất`, `Tried ${plan.tried} orders, picked the one with all results soonest`)
      : T('Đã tính thời gian chờ', 'Estimated the waiting time'));

    const at = m => now + m * 60000;
    const ordered = plan.stops;
    const first = ordered[0];
    // Short on purpose: it is read aloud, and the plan card shows queues, times and services.
    const why = first.cashier ? T(' để đóng tiền', ' to pay first')
      : ordered.length > 1 && first.kind.resultMin >= 30 ? T(` vì kết quả cần khoảng ${first.kind.resultMin} phút`, `: its result takes about ${first.kind.resultMin} min`)
      : ordered.length > 1 ? T(' vì đang vắng', ': it is the least busy') : '';
    const then = ordered.slice(1).map(s => name(s.to));
    const reply = [
      ordered.length > 1 ? T(`Bạn nên tới ${name(first.to)} trước${why}, sau đó ${then.join(', rồi ')}.`, `Go to ${name(first.to)} first${why}, then ${then.join(', then ')}.`)
        : T(`Bạn tới ${name(first.to)} (${floorOf(first.to.floor).name})${why}.`, `Go to ${name(first.to)} (${floorOf(first.to.floor).name_en})${why}.`),
      T(`Khoảng ${clock(at(plan.readyMin))} có đủ kết quả${read.return_to ? `, bạn quay lại ${read.return_to}` : ''}.`,
        `All results should be ready around ${clock(at(plan.readyMin))}${read.return_to ? `; then go back to ${read.return_to}` : ''}.`),
      missing.length ? T(`Mình chưa thấy ${missing.join(', ')} trên bản đồ, bạn hỏi quầy đăng ký nhé.`, `${missing.join(', ')} is not on the map; please ask the registration desk.`) : ''
    ].filter(Boolean).join(' ');

    return {
      reply,
      action: {
        type: 'plan', simulated: true, back: read.return_to || null, readyAt: at(plan.readyMin),
        stops: ordered.map(s => ({
          to: s.to, place: s.place, services: s.services, kind: s.kind.kind, label: T(s.kind.label, s.kind.label_en),
          waiting: s.waiting, walkMin: s.walkMin, waitMin: s.waitMin, doneAt: at(s.doneMin), resultAt: at(s.readyMin)
        }))
      },
      sources: []
    };
  }

  return { answer };
}

module.exports = { createSlip };
