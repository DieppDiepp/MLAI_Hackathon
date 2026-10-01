// Lối Khám web server: serves the static client and a small JSON API.
// Run: npm install && npm start  ->  http://localhost:3000
const path = require('path');
const fs = require('fs');
const express = require('express');
const { createRouter } = require('./routing');

const PORT = process.env.PORT || 3000;

// Floor JSON has no real scale yet (px_per_m is still open in io_spec.md).
// Rough assumption until it does: 1 plan pixel ~ 0.08 m.
const METERS_PER_PX = 0.08;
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
}));

const router = createRouter(FLOORS);
const app = express();

app.use(express.static(path.join(__dirname, 'public')));

// All floors with their full map data. The client draws from this.
app.get('/api/floors', (req, res) => {
  res.json({
    hospital: HOSPITAL,
    floors: FLOORS.map(({ id, level, name, name_en, data }) => ({ id, level, name, name_en, data }))
  });
});

// Parse "tang-2:48" into { floor, id } and check that the room exists.
function parseTarget(value) {
  const m = /^([\w-]+):(\d+)$/.exec(value || '');
  if (!m) return null;
  const floor = FLOORS.find(f => f.id === m[1]);
  const id = Number(m[2]);
  if (!floor || !floor.data || !floor.data.rooms[id]) return null;
  return { floor: floor.id, id };
}

// GET /api/route?from=tang-2:48&to=tang-3:4&pref=any|elevator|stair
app.get('/api/route', (req, res) => {
  const from = parseTarget(req.query.from);
  const to = parseTarget(req.query.to);
  const pref = ['any', 'elevator', 'stair'].includes(req.query.pref) ? req.query.pref : 'any';
  if (!from || !to) return res.status(400).json({ error: 'bad-request', message: 'from/to must look like tang-2:48' });

  const t0 = Date.now();
  const r = router.route(from, to, pref);
  if (r.error) return res.json({ error: r.error });

  const meters = r.length * METERS_PER_PX;
  const transfers = r.transfer ? 1 : 0;
  res.json({
    from, to, pref,
    meters: Math.round(meters),
    minutes: Math.max(1, Math.ceil((meters / WALK_SPEED_MPS + transfers * FLOOR_CHANGE_SEC) / 60)),
    segments: r.segments.map(s => ({
      floor: s.floor,
      meters: Math.round(s.length * METERS_PER_PX),
      pts: s.pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])
    })),
    transfer: r.transfer,
    // shared with the client so "remaining time" during navigation uses the same numbers
    assumptions: { metersPerPx: METERS_PER_PX, walkSpeedMps: WALK_SPEED_MPS, floorChangeSec: FLOOR_CHANGE_SEC },
    computeMs: Date.now() - t0
  });
});

app.listen(PORT, () => console.log(`Lối Khám web: http://localhost:${PORT}`));
