// Lối Khám backend: JSON API (floors, routes) and the realtime WebSocket /live. No UI here.
// Run: npm install && npm start  ->  http://localhost:3000/api/floors
const path = require('path');
const fs = require('fs');
const express = require('express');
const { createRouter } = require('./routing');
const { attachLive } = require('./live');
const { pxPerM, polylineMeters } = require('./scale');

const PORT = process.env.PORT || 3000;

// Meter scale: per floor and per axis, see scale.js (Google Maps building size until the survey adds
// `scale.px_per_m` to the floor files).
const WALK_SPEED_MPS = 1.1;     // average walking speed in m/s
const FLOOR_CHANGE_SEC = 40;    // waiting for and riding an elevator / taking the stairs

const HOSPITAL = { name: 'Bệnh viện Hoàn Mỹ Thủ Đức', name_en: 'Hoan My Thu Duc Hospital' };

// Bottom to top. file = null means the floor exists but has no map yet.
const FLOORS = [
  { id: 'tang-1', level: 1, name: 'Tầng 1', name_en: 'Floor 1', file: null },
  { id: 'tang-2', level: 2, name: 'Tầng 2', name_en: 'Floor 2', file: 'tang-2.json' },
  { id: 'tang-3', level: 3, name: 'Tầng 3', name_en: 'Floor 3', file: 'tang-3.json' }
].map(f => ({
  ...f,
  data: f.file ? JSON.parse(fs.readFileSync(path.join(__dirname, 'data', f.file), 'utf8')) : null
})).map(f => ({ ...f, pxPerM: f.data ? pxPerM(f.data) : null }));
const scaleOf = id => FLOORS.find(f => f.id === id).pxPerM;

const router = createRouter(FLOORS);
const app = express();

// Clients (web in src/web, Android app) live on other origins. The API is public and read-only.
app.use((req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); next(); });

// All floors with their full map data. The client draws from this.
app.get('/api/floors', (req, res) => {
  res.json({
    hospital: HOSPITAL,
    floors: FLOORS.map(({ id, level, name, name_en, data }) => ({ id, level, name, name_en, data }))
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

const server = app.listen(PORT, () => console.log(`Lối Khám backend: http://localhost:${PORT}  ·  WebSocket: ws://localhost:${PORT}/live`));
attachLive(server);
