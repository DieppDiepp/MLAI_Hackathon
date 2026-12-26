// Run: npm test. Routes that start or end at a tapped corridor spot instead of a room.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createRouter } = require('./routing');

const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'hoanmy', f), 'utf8'));
const router = createRouter([
  { id: 'tang-1', data: load('tang-1.json') },
  { id: 'tang-2', data: load('tang-2.json') },
  { id: 'tang-3', data: load('tang-3.json') }
]);
const spot = { floor: 'tang-2', x: 700, y: 260 }; // corridor on floor 2

test('spot to room on the same floor starts exactly at the spot', () => {
  const r = router.route(spot, { floor: 'tang-2', id: 40 });
  assert.ok(!r.error, r.error);
  assert.deepStrictEqual(r.segments[0].pts[0], [700, 260]);
});

test('spot to room on another floor goes through a shaft', () => {
  const r = router.route(spot, { floor: 'tang-3', id: 1 });
  assert.ok(!r.error, r.error);
  assert.ok(r.transfer);
});

test('room to spot ends exactly at the spot', () => {
  const r = router.route({ floor: 'tang-2', id: 40 }, spot);
  const pts = r.segments[0].pts;
  assert.deepStrictEqual(pts[pts.length - 1], [700, 260]);
});

test('every room on floor 1 is reachable from the hospital reception', () => {
  const rooms = load('tang-1.json').rooms;
  const from = { floor: 'tang-1', id: rooms.findIndex(r => r.name === 'QUẦY ĐĂNG KÝ KHÁM') };
  rooms.forEach((r, i) => assert.ok(!router.route(from, { floor: 'tang-1', id: i }).error, `#${i} ${r.name}`));
});

// ---- Shape of the drawn line ------------------------------------------------------------------------------
// Checked in metres against the real room polygons, independently of routing.js.
const { pxPerM } = require('./scale');
const RADIUS = 0.4;
const rect = (x0, y0, x1, y1) => ({ name: '', polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const synthetic = (width, height, rooms) => ({ width, height, scale: { px_per_m: [20, 20] }, rooms }); // 1 px = 5 cm

function geometry(data) {
  const [sx, sy] = pxPerM(data), W = data.width / sx, H = data.height / sy;
  const walls = [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]];
  data.rooms.forEach(({ polygon: p }) => p.forEach(([x, y], i) => {
    const [x2, y2] = p[(i + 1) % p.length];
    walls.push([x / sx, y / sy, x2 / sx, y2 / sy]);
  }));
  return { m: ([x, y]) => [x / sx, y / sy], walls };
}
const ptSeg = ([x, y], [ax, ay, bx, by]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
const orient = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const segDist = (p, q, w) => {
  const a = [w[0], w[1]], b = [w[2], w[3]];
  if (orient(a, b, p) * orient(a, b, q) < 0 && orient(p, q, a) * orient(p, q, b) < 0) return 0;
  return Math.min(ptSeg(p, w), ptSeg(q, w), ptSeg(a, [...p, ...q]), ptSeg(b, [...p, ...q]));
};
const clearance = (g, p, q) => Math.min(...g.walls.map(w => segDist(p, q, w)));

// No segment touches a wall. From the first point that is RADIUS off the walls to the last one, every segment
// stays RADIUS off them; before / after that only the short way out from an end next to a wall.
function checkLine(data, pts, label = '') {
  const g = geometry(data), P = pts.map(g.m);
  for (let i = 1; i < P.length; i++) assert.ok(clearance(g, P[i - 1], P[i]) > 0, `${label} segment ${i} crosses a wall`);
  const ok = P.map(p => clearance(g, p, p) >= RADIUS - 0.01);
  const i0 = ok.indexOf(true), i1 = ok.lastIndexOf(true);
  assert.ok(i0 >= 0, `${label} never gets ${RADIUS} m off the walls`);
  for (let i = i0 + 1; i <= i1; i++) {
    const c = clearance(g, P[i - 1], P[i]);
    assert.ok(c >= RADIUS - 0.01, `${label} segment ${i} is ${c.toFixed(2)} m from a wall`);
  }
  return { g, P, i0, i1 };
}
const route1 = (data, from, to) => {
  const r = createRouter([{ id: 'f', data }]).route({ floor: 'f', ...from }, { floor: 'f', ...to });
  assert.ok(!r.error, r.error);
  return r.segments[0].pts;
};

test('corridor into a room with an off-centre door: centre line, through the door, no wall crossed', () => {
  // corridor y 100..148 (2.4 m); room x 400..700, y 158..358; door x 600..630 (1.5 m), off the room centre
  const data = synthetic(800, 400, [rect(0, 0, 800, 100), rect(0, 148, 400, 400), rect(400, 148, 600, 158),
    rect(630, 148, 800, 158), rect(700, 158, 800, 400), rect(400, 358, 700, 400)]);
  const pts = route1(data, { x: 60, y: 124 }, { x: 450, y: 300 });
  checkLine(data, pts);
  const along = pts.slice(1).flatMap((q, i) => Array.from({ length: 20 }, (_, k) => // points every 5 % of each segment
    [pts[i][0] + (q[0] - pts[i][0]) * k / 20, pts[i][1] + (q[1] - pts[i][1]) * k / 20]));
  const inCorridor = along.filter(([x, y]) => x > 100 && x < 560 && y > 100 && y < 148);
  assert.ok(inCorridor.length, 'no point along the corridor');
  inCorridor.forEach(([x, y]) => assert.ok(Math.abs(y - 124) <= 2, `(${x}, ${y}) off the corridor centre line`));
  const k = pts.findIndex(([, y]) => y > 153), [xa, ya] = pts[k - 1], [xb, yb] = pts[k];
  const xDoor = xa + (xb - xa) * (153 - ya) / (yb - ya);
  assert.ok(xDoor >= 606 && xDoor <= 624, `crosses the door line at x=${xDoor}`);
});

test('around an obstacle in the middle of a hall: tight, RADIUS off it', () => {
  const data = synthetic(600, 400, [rect(250, 150, 350, 250)]);
  const pts = route1(data, { x: 100, y: 200 }, { x: 500, y: 200 });
  const { i0, i1, P } = checkLine(data, pts);
  assert.strictEqual(i0, 0); assert.strictEqual(i1, P.length - 1); // open hall: the whole line keeps RADIUS
  const r = RADIUS * 20, around = 2 * Math.hypot(150 - r, 50 + r) + 100 + 2 * r; // taut string at RADIUS
  const len = pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
  assert.ok(len < around * 1.08, `length ${len.toFixed(0)} px vs taut ${around.toFixed(0)} px`);
});

test('start right next to a wall: line starts at the spot, gets RADIUS off within a step, then keeps it', () => {
  const data = synthetic(600, 400, [rect(0, 0, 600, 100)]);
  const pts = route1(data, { x: 100, y: 102 }, { x: 500, y: 300 }); // 10 cm from the wall
  assert.deepStrictEqual(pts[0], [100, 102]);
  const { P, i0 } = checkLine(data, pts);
  assert.ok(Math.hypot(P[i0][0] - P[0][0], P[i0][1] - P[0][1]) < 0.6, 'runs along the wall before leaving it');
});

test('every room on every floor is still reachable, and no drawn line crosses a wall', () => {
  const files = fs.readdirSync(path.join(__dirname, 'fixtures', 'hoanmy')).filter(f => /^tang-.*\.json$/.test(f));
  for (const file of files) {
    const data = load(file), r = createRouter([{ id: 'f', data }]);
    const hub = Math.max(0, data.rooms.findIndex(x => x.link));
    data.rooms.forEach((room, i) => {
      if (i === hub) return;
      const res = r.route({ floor: 'f', id: hub }, { floor: 'f', id: i });
      assert.ok(!res.error, `${file} #${i} ${room.name}: ${res.error}`);
      checkLine(data, res.segments[0].pts, `${file} #${i}`);
    });
  }
});
