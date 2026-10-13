// Lối Khám backend: JSON API (floors, routes) and the realtime WebSocket /live. No UI here.
// Run: npm install && npm start  ->  http://localhost:3000/api/floors
const path = require('path');
const fs = require('fs');
const express = require('express');
const { createRouter } = require('./routing');
const { attachLive } = require('./live');
const { attachRonin } = require('./ronin');
const { pxPerM, polylineMeters } = require('./scale');
const { createRooms } = require('./rooms');
const positioning = require('./positioning');
const { createChat } = require('./chat');
const { createTts } = require('./tts');

// Secrets (OPENAI_API_KEY) from src/backend/.env when it exists; never committed.
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* no .env: use the real environment */ }

const PORT = process.env.PORT || 3000;

// Meter scale: per floor and per axis, see scale.js (Google Maps building size until the survey adds
// `scale.px_per_m` to the floor files).
const WALK_SPEED_MPS = 1.1;     // average walking speed in m/s
const FLOOR_CHANGE_SEC = 40;    // waiting for and riding an elevator / taking the stairs

const HOSPITAL = { name: 'Bệnh viện Hoàn Mỹ Thủ Đức', name_en: 'Hoan My Thu Duc Hospital' };

// Every data/tang-<N>.json (or tang-b<N>.json for basements) is a floor, bottom to top by level.
// Adding a floor = dropping its registered file there (generate_map_pipeline/tools/sync_backend.py
// writes them), no code change. Basement B<N> gets level -N; `short` is the label the UI shows.
const DATA_DIR = path.join(__dirname, 'data');
const FLOORS = fs.readdirSync(DATA_DIR)
  .map(file => ({ file, m: /^tang-(b?)(\d+)\.json$/.exec(file) }))
  .filter(({ m }) => m)
  .map(({ file, m }) => {
    const short = (m[1] ? 'B' : '') + m[2];
    return { id: file.slice(0, -5), level: m[1] ? -m[2] : +m[2], short, name: `Tầng ${short}`, name_en: `Floor ${short}`,
      data: JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')) };
  })
  .sort((a, b) => a.level - b.level)
  .map(f => ({ ...f, pxPerM: pxPerM(f.data) }));
const scaleOf = id => FLOORS.find(f => f.id === id).pxPerM;

const router = createRouter(FLOORS);
// Room renames from the CRM, kept outside the floor files (see rooms.js).
const rooms = createRooms(FLOORS, path.join(DATA_DIR, 'overrides.json'));
const app = express();

// Clients (web in src/web, Android app) live on other origins. The API is public; only room names are writable.
app.use((req, res, next) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Allow-Headers': 'Content-Type' });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// All floors with their full map data, and the positioning constants (positioning.js). The client draws from this.
app.get('/api/floors', (req, res) => {
  res.json({
    hospital: HOSPITAL,
    positioning,
    floors: FLOORS.map(({ id, level, short, name, name_en, data }) => ({ id, level, short, name, name_en, data }))
  });
});

// Parse "tang-2:40" (a room) into { floor, id }, or "tang-2@512,300" (a spot on the plan, in plan pixels)
// into { floor, x, y }. Returns null when the floor, room or spot does not exist.
function parseTarget(value) {
  const room = /^([\w-]+):(\d+)$/.exec(value || ''), spot = /^([\w-]+)@(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/.exec(value || '');
  const floor = FLOORS.find(f => f.id === (room || spot || [])[1]);
  if (!floor || !floor.data) return null;
  if (room) return floor.data.rooms[Number(room[2])] ? { floor: floor.id, id: Number(room[2]) } : null;
  const x = Number(spot[2]), y = Number(spot[3]);
  return x <= floor.data.width && y <= floor.data.height ? { floor: floor.id, x, y } : null;
}

// GET /api/route?from=tang-2:40&to=tang-3:1&pref=any|elevator|stair
app.get('/api/route', (req, res) => {
  const from = parseTarget(req.query.from);
  const to = parseTarget(req.query.to);
  const pref = ['any', 'elevator', 'stair'].includes(req.query.pref) ? req.query.pref : 'any';
  if (!from || !to) return res.status(400).json({ error: 'bad-request', message: 'from/to must look like tang-2:40 (room) or tang-2@512,300 (spot)' });

  const t0 = Date.now();
  const r = router.route(from, to, pref);
  if (r.error) return res.json({ error: r.error });

  const segments = r.segments.map(s => ({
    floor: s.floor,
    meters: Math.round(polylineMeters(s.pts, scaleOf(s.floor))),
    pts: s.pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])
  }));
  const meters = segments.reduce((sum, s) => sum + s.meters, 0);
  const transfers = r.transfer ? 1 : 0;
  // pxPerM: [px per metre along x, along y] for each floor of the route. metersPerPx: one average number,
  // kept for clients that do not read pxPerM yet.
  const scales = Object.fromEntries(segments.map(s => [s.floor, scaleOf(s.floor)]));
  const [sx, sy] = scaleOf(segments[0].floor);
  res.json({
    from, to, pref,
    meters,
    minutes: Math.max(1, Math.ceil((meters / WALK_SPEED_MPS + transfers * FLOOR_CHANGE_SEC) / 60)),
    segments,
    transfer: r.transfer,
    // shared with the client so "remaining time" and the blue dot use the same numbers
    assumptions: {
      metersPerPx: Math.round(2 / (sx + sy) * 1e4) / 1e4, pxPerM: scales,
      walkSpeedMps: WALK_SPEED_MPS, floorChangeSec: FLOOR_CHANGE_SEC
    },
    computeMs: Date.now() - t0
  });
});

// PUT /api/rooms/tang-2/40/name  {"name":"Phòng siêu âm","name_en":"Ultrasound"}: rename a room.
// DELETE /api/rooms/tang-2/40/name: back to the name in the floor file. Both return the updated room.
const sendRoom = (res, r) => (r.error ? res.status(r.error === 'not-found' ? 404 : 400).json(r) : res.json(r));
app.put('/api/rooms/:floor/:id/name', express.json({ limit: '4kb' }), (req, res) =>
  sendRoom(res, rooms.rename(req.params.floor, Number(req.params.id), req.body)));
app.delete('/api/rooms/:floor/:id/name', (req, res) => sendRoom(res, rooms.reset(req.params.floor, Number(req.params.id))));

// POST /api/chat: the hospital assistant (OpenAI, llm.js), see chat.js.
// Notice boards for info questions: every data/info/*.md (title from its front matter, text after it).
const INFO_DIR = path.join(DATA_DIR, 'info');
const BOARDS = (fs.existsSync(INFO_DIR) ? fs.readdirSync(INFO_DIR) : []).filter(f => f.endsWith('.md')).map(f => {
  const md = fs.readFileSync(path.join(INFO_DIR, f), 'utf8').replace(/\r\n/g, '\n');
  const front = /^---\n([\s\S]*?)\n---\n/.exec(md);
  const title = front && /^title:\s*(.+)$/m.exec(front[1]);
  return { title: title ? title[1].trim() : f.slice(0, -3), text: (front ? md.slice(front[0].length) : md).trim() };
});
// Simulated queues for the visit plan from a service slip photo (assumptions, see the file's note).
const QUEUE = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'queue_sim.json'), 'utf8'));
const chat = createChat({ floors: FLOORS, router, scaleOf, hospital: HOSPITAL, boards: BOARDS, queue: QUEUE,
  walk: { speedMps: WALK_SPEED_MPS, floorChangeSec: FLOOR_CHANGE_SEC } });
// 8 MB: up to 4 slip photos, already shrunk by the web app
app.post('/api/chat', express.json({ limit: '8mb' }), (req, res) => chat.handle(req, res));

// POST /api/tts: the assistant's reply read aloud (OpenAI text-to-speech, female voice), see tts.js.
const tts = createTts();
app.post('/api/tts', express.json({ limit: '8kb' }), (req, res) => tts.handle(req, res));

const server = app.listen(PORT, () => console.log(`Lối Khám backend: http://localhost:${PORT}  ·  WebSocket: ws://localhost:${PORT}/live, /api/ronin`));
attachLive(server);
attachRonin(server);
