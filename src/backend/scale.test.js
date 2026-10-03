// Run: npm test. Per-axis meter scale of the floor plans.
const test = require('node:test');
const assert = require('node:assert');
const { pxPerM, polylineMeters } = require('./scale');

const square = { rooms: [{ polygon: [[100, 50], [900, 50], [900, 550], [100, 550]] }] }; // 800 x 500 px

test('building size is mapped onto the rooms extent, per axis', () => {
  assert.deepStrictEqual(pxPerM(square, [80, 50]), [10, 10]);
  assert.deepStrictEqual(pxPerM(square, [40, 50]), [20, 10]);
});

test("the floor file's own scale wins", () => {
  assert.deepStrictEqual(pxPerM({ ...square, scale: { px_per_m: [12, 9] } }, [80, 50]), [12, 9]);
});

test('polyline length uses each axis scale', () => {
  assert.strictEqual(polylineMeters([[0, 0], [200, 0], [200, 90]], [20, 10]), 10 + 9);
  assert.strictEqual(polylineMeters([[0, 0], [30, 40]], [1, 1]), 50);
});
