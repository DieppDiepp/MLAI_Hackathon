// Run: node src/web/gl.test.js. Geometry builders of gl.js (no WebGL needed).
'use strict';
const assert = require('node:assert');
const MapGL = require('./gl.js');

// route ribbon: total length, whole vertices, distance along the route grows to the end
const out = [];
const len = MapGL.ribbon(out, [[0, 0], [30, 40], [30, 100]], 2, 4.5, [0, 0, 1, 1], -1, false, true);
assert.strictEqual(len, 110);
assert.strictEqual(out.length % MapGL.STRIDE, 0);
const dists = out.filter((_, i) => i % MapGL.STRIDE === MapGL.STRIDE - 1);
assert.strictEqual(Math.max(...dists), 110);
assert.strictEqual(Math.min(...dists), 0);

// floor mesh: one batch per floor, whole triangles, every room id present
global.earcut = flat => (flat.length === 8 ? [0, 1, 2, 0, 2, 3] : []); // rectangles only, enough here
const rooms = [{ polygon: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { polygon: [[20, 0], [30, 0], [30, 10], [20, 10]] }];
const mesh = MapGL.floorMesh({ data: { rooms } }, [0, 0, 30, 10]);
assert.strictEqual(mesh.length % (MapGL.STRIDE * 3), 0);
const ids = new Set(mesh.filter((_, i) => i % MapGL.STRIDE === 9));
assert.ok(ids.has(0) && ids.has(1) && ids.has(-2));

// The tower must also render when the CDN triangulator is unavailable.
delete global.earcut;
for (const f of require('../backend/data/thap-b.json').floors) {
  const detail = MapGL.floorMesh(f, f.data.frame);
  assert.ok(detail.length > 0 && detail.every(Number.isFinite));
  assert.strictEqual(detail.length % (MapGL.STRIDE * 3), 0);
}
console.log('gl.test.js ok');
