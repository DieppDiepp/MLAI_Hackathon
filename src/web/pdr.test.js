// Run: node src/web/pdr.test.js. Plain asserts over pdr.js, same cases as the Android app.
// mpp = 0.065 so one 0.65 m step = 10 plan px.
'use strict';
const assert = require('node:assert');
const PDR = require('./pdr.js');

const STEP = 0.65, mpp = 0.065;
const near = (p, x, y, tol = 0.01) => assert.ok(Math.abs(p[0] - x) <= tol && Math.abs(p[1] - y) <= tol, `got ${p}, want ${x},${y}`);
const plan = (...segs) => ({
  segments: segs.map((pts, i) => ({ floor: 'f' + i, pts })),
  transfer: segs.length > 1 ? { kind: 'elevator' } : null,
  assumptions: { metersPerPx: mpp }
});
const walk = (t, n, heading) => { for (let i = 0; i < n; i++) t.onWalked(STEP, heading); return t.state(); };
const L = [[0, 0], [100, 0], [100, 100]];
const open = () => true;

// along the line without a heading
let t = PDR.tracker(plan(L), open);
near(walk(t, 15, null).pos, 100, 50);
let s = walk(t, 20, null);
near(s.pos, 100, 100); assert.ok(s.arrived);

// waits at the corner until the user turns
t = PDR.tracker(plan(L), open);
near(walk(t, 15, 90).pos, 100, 0);
near(walk(t, 1, 180).pos, 100, 10);

// early turn within SNAP_M snaps to the corner
t = PDR.tracker(plan(L), open);
near(walk(t, 5, 95).pos, 50, 0);
near(walk(t, 1, 178).pos, 100, 10);

// a turn far from the corner does not snap
t = PDR.tracker(plan([[0, 0], [300, 0], [300, 100]]), open);
walk(t, 1, 90);
near(walk(t, 1, 180).pos, 20, 0);
near(walk(t, 1, 0).pos, 30, 0);

// turning away for OFF_ROUTE_M leaves the route, replayed from where the turn began
t = PDR.tracker(plan([[0, 0], [300, 0]]), open);
walk(t, 2, 90);
s = walk(t, 7, 180);
assert.ok(s.offRoute); near(s.pos, 20, 70);
near(walk(t, 1, 180).pos, 20, 80);

// walking back the same corridor: the dot slides back, it does not keep going toward the destination
t = PDR.tracker(plan([[0, 0], [300, 0]]), open);
walk(t, 5, 90);
s = walk(t, 2, 270);
near(s.pos, 30, 0); assert.ok(s.backward && !s.offRoute);
s = walk(t, 1, 90);                              // forward again
near(s.pos, 40, 0); assert.ok(!s.backward);
// a U-turn the route makes is a corner, not walking back
t = PDR.tracker(plan([[0, 0], [100, 0], [0, 0]]), open);
walk(t, 10, 90);
s = walk(t, 3, 270);
near(s.pos, 70, 0); assert.ok(!s.backward && !s.offRoute);
// back past the route start: waits there, then leaves the route the way the user walks
t = PDR.tracker(plan([[0, 0], [300, 0]]), open);
walk(t, 3, 90);
near(walk(t, 4, 270).pos, 0, 0);
s = walk(t, 7, 270);
assert.ok(s.offRoute && s.pos[0] < -30, `got ${s.pos}`);
// after a corner the dot slides back no further than that corner
t = PDR.tracker(plan(L), open);
walk(t, 10, 90); walk(t, 3, 180);                // turned at the corner, 30 px down the second piece
near(walk(t, 2, 0).pos, 100, 10);
near(walk(t, 2, 0).pos, 100, 0); assert.ok(!t.state().offRoute);

// free walking stays in corridors and slides along walls
t = PDR.tracker(plan([[0, 0], [300, 0]]), (f, p) => p[1] < 50);
walk(t, 2, 90);
s = walk(t, 12, 225);
assert.ok(s.offRoute && s.pos[1] < 50 && s.pos[0] < 20, `got ${s.pos}`);

// walking straight past a corner for OVERSHOOT_M leaves the route
t = PDR.tracker(plan(L), open);
s = walk(t, 26, 90);
assert.ok(s.offRoute && s.pos[0] > 150, `got ${s.pos}`);

// transfer: walk seg 0, stand at the shaft, then walk seg 1 from its start
t = PDR.tracker(plan([[0, 0], [100, 0]], [[0, 0], [0, 100]]), open);
near(walk(t, 10, 90).pos, 100, 0);
t.goToStep(1);
s = walk(t, 5, 90);
near(s.pos, 100, 0); assert.strictEqual(s.floor, 'f0');
t.goToStep(2);
near(t.state().pos, 0, 0);
s = walk(t, 1, 180);
near(s.pos, 0, 10); assert.strictEqual(s.floor, 'f1');

// per-axis scale: x = 20 px/m, y = 10 px/m, so one 0.65 m step = 13 px across, 6.5 px down
const plan2 = { segments: [{ floor: 'f0', pts: L }], transfer: null, assumptions: { metersPerPx: 1, pxPerM: { f0: [20, 10] } } };
t = PDR.tracker(plan2, open);
near(walk(t, 2, 90).pos, 26, 0);
t = PDR.tracker(plan2, open);
walk(t, 7, 90);                                  // 91 px, the corner is at 100
let leg = t.onWalked(STEP, 180);                 // turns within SNAP_M: the leg 0 -> 100 px (5 m) is closed
assert.ok(leg && Math.abs(leg.realM - 5) < 1e-9 && Math.abs(leg.countedM - 7 * STEP) < 1e-9, JSON.stringify(leg));
near(t.state().pos, 100, 6.5);

// course heading: stays on the old piece while the dot waits at the corner, turns once the user turns
t = PDR.tracker(plan(L), open);
walk(t, 12, 90);
assert.strictEqual(t.courseHeading(), 90);
walk(t, 1, 180);
assert.strictEqual(t.courseHeading(), 180);

// step learner: moves k toward real / counted, ignores short legs, clamps outliers
const sl = PDR.stepLearner(0.45);
assert.strictEqual(sl.onLeg(2, 3), false);       // too short
assert.ok(sl.onLeg(12, 10));                     // the user walked 20% more than counted
assert.ok(Math.abs(sl.k - 0.45 * Math.sqrt(1.2)) < 1e-9 && sl.legs === 1);
const k1 = sl.k;
sl.onLeg(100, 10);                               // absurd leg: ratio clamped to 1.4
assert.ok(Math.abs(sl.k - k1 * Math.sqrt(1.4)) < 1e-9);

// heading fusion
const hf = PDR.headingFusion(30);
assert.strictEqual(hf.update(100, 10), 70);
assert.strictEqual(hf.update(100, 40), 85);      // warm-up: offset = mean of the first compass samples (60, 30)
let h;
for (let i = 0; i < 200; i++) h = hf.update(130, 40);
assert.ok(Math.abs(h - 100) < 0.1, `got ${h}`);  // slow on purpose: the compass only nudges
// magnetic disturbance: the compass swings 60° while the gyro holds still -> dropped, heading stays
for (let i = 0; i < 10; i++) h = hf.update(190, 40);
assert.ok(Math.abs(h - 100) < 0.1 && hf.dropped === 10, `got ${h}, dropped ${hf.dropped}`);
// it keeps disagreeing for RELOCK samples: the gyro drifted, so warm up again from the compass
for (let i = 0; i < 130; i++) h = hf.update(190, 40);
assert.ok(Math.abs(h - 160) < 0.5, `got ${h}`);

// corridor axes: close to an axis -> exactly on it
assert.strictEqual(PDR.snapToAxis(95), 90);
assert.strictEqual(PDR.snapToAxis(350), 0);
assert.strictEqual(PDR.snapToAxis(135), 135);
t = PDR.tracker(plan([[0, 0], [300, 0]]), open);
walk(t, 2, 90);
s = walk(t, 7, 180);
assert.ok(s.offRoute);
near(walk(t, 1, 170).pos, 20, 80);               // off the route, 170° walks straight down the corridor

// step detector at 50 Hz
const count = f => {
  const d = PDR.stepDetector(0.45), lens = [];
  for (let i = 0; i <= 250; i++) { const t = i / 50; lens.push(...d.onSample(t, 0, 0, 9.81 + f(t))); }
  return lens;
};
const lens = count(t => 3 * Math.sin(2 * Math.PI * 2 * t));
assert.ok(lens.length >= 8 && lens.length <= 10, `steps ${lens.length}`);
assert.ok(lens.every(l => l >= 0.5 && l <= 0.85), `lengths ${lens}`);
assert.strictEqual(count(t => 6 * Math.exp(-((t - 2) ** 2) / 0.005)).length, 0);
assert.strictEqual(count(t => 0.1 * Math.sin(2 * Math.PI * 7 * t)).length, 0);

// azimuth: flat phone, top edge to north / west
assert.ok(Math.abs(PDR.azimuth(0, 0, 0)) < 1e-9);
assert.ok(Math.abs(PDR.azimuth(90, 0, 0) - 270) < 1e-9);

console.log('pdr ok');
