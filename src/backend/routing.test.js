// Run: npm test. Routes that start or end at a tapped corridor spot instead of a room.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createRouter } = require('./routing');

const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', f), 'utf8'));
const router = createRouter([
  { id: 'tang-1', data: null },
  { id: 'tang-2', data: load('tang-2.json') },
  { id: 'tang-3', data: load('tang-3.json') }
]);
const spot = { floor: 'tang-2', x: 700, y: 260 }; // corridor on floor 2

test('spot to room on the same floor starts exactly at the spot', () => {
  const r = router.route(spot, { floor: 'tang-2', id: 48 });
  assert.ok(!r.error, r.error);
  assert.deepStrictEqual(r.segments[0].pts[0], [700, 260]);
});

test('spot to room on another floor goes through a shaft', () => {
  const r = router.route(spot, { floor: 'tang-3', id: 4 });
  assert.ok(!r.error, r.error);
  assert.ok(r.transfer);
});

test('room to spot ends exactly at the spot', () => {
  const r = router.route({ floor: 'tang-2', id: 48 }, spot);
  const pts = r.segments[0].pts;
  assert.deepStrictEqual(pts[pts.length - 1], [700, 260]);
});
