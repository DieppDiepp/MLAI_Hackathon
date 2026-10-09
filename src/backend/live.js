// Realtime channel between patients (map app) and doctors (crm.html), over one WebSocket path: /live.
//   patient: /live?role=patient&id=<session id>  sends {type:'state', ...} and {type:'help'}
//   doctor:  /live?role=doctor                   sends {type:'ack'|'done', id}
// Server -> doctor: {type:'snapshot', patients}, {type:'patient', patient}, {type:'gone', id}
// Server -> patient: {type:'help', status: null|'open'|'coming'|'done'}
// ponytail: state lives in memory, lost on restart; no auth on the doctor role (demo only).
const { WebSocketServer } = require('ws');

const patients = new Map(); // id -> { id, state, help, online, updatedAt, ws }
const doctors = new Set();

const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const view = p => ({ id: p.id, state: p.state, help: p.help, online: p.online, updatedAt: p.updatedAt });
const toDoctors = msg => doctors.forEach(ws => send(ws, msg));
const publish = p => toDoctors({ type: 'patient', patient: view(p) });

// Patient input is untrusted: keep only known fields with sane types and sizes.
const target = t => (t && typeof t.floor === 'string' && Number.isInteger(t.id) ? { floor: t.floor.slice(0, 40), id: t.id } : null);
const spot = p => (p && typeof p.floor === 'string' && Number.isFinite(p.x) && Number.isFinite(p.y)
  ? { floor: p.floor.slice(0, 40), x: p.x, y: p.y } : null);
const cleanState = s => ({
  ticket: String(s.ticket || '').replace(/\D/g, '').slice(0, 6), // queue number typed by the patient, '' = none
  from: target(s.from), to: target(s.to), at: target(s.at), pos: spot(s.pos),
  // walking direction from the phone sensors, degrees on the floor plan: 0 = up, 90 = right (clockwise)
  heading: Number.isFinite(s.heading) ? ((s.heading % 360) + 360) % 360 : null,
  nav: !!s.nav,
  step: Number.isInteger(s.step) ? s.step : 0,
  steps: Number.isInteger(s.steps) ? s.steps : 0,
  title: String(s.title || '').slice(0, 200)
});

function onPatient(ws, id) {
  const p = patients.get(id) || { id, state: null, help: null };
  patients.set(id, Object.assign(p, { ws, online: true, updatedAt: Date.now() }));
  send(ws, { type: 'help', status: p.help });

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'state') p.state = cleanState(m);
    else if (m.type === 'help' && !p.help) p.help = 'open';
    else return;
    p.updatedAt = Date.now();
    publish(p);
    if (m.type === 'help') send(ws, { type: 'help', status: p.help });
  });

  ws.on('close', () => {
    if (p.ws !== ws) return; // a newer connection (page reload) already took over
    // Keep a patient with an open help request so the doctor does not lose it.
    if (p.help) { p.online = false; p.ws = null; publish(p); }
    else { patients.delete(id); toDoctors({ type: 'gone', id }); }
  });
  publish(p);
}

function onDoctor(ws) {
  doctors.add(ws);
  send(ws, { type: 'snapshot', patients: [...patients.values()].map(view) });
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const p = patients.get(m.id);
    if (!p) return;
    if (m.type === 'ack' && p.help === 'open') {
      p.help = 'coming';
      send(p.ws, { type: 'help', status: 'coming' });
    } else if (m.type === 'done' && p.help) {
      p.help = null;
      send(p.ws, { type: 'help', status: 'done' });
      if (!p.online) { patients.delete(p.id); return toDoctors({ type: 'gone', id: p.id }); }
    } else return;
    publish(p);
  });
  ws.on('close', () => doctors.delete(ws));
}

function attachLive(server) {
  // noServer + own path check, so other WebSocket paths (ronin.js) can share the http server
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname === '/live') wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url, 'http://x').searchParams;
    const id = (q.get('id') || '').slice(0, 64);
    if (q.get('role') === 'doctor') onDoctor(ws);
    else if (q.get('role') === 'patient' && id) onPatient(ws, id);
    else ws.close(1008, 'bad role');
  });
}

module.exports = { attachLive };
