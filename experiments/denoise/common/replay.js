// Replays one walk through src/web/pdr.js, wired exactly like src/web/app.js (same step -> tracker ->
// learner -> alignTo order, same 4 Hz heading fusion).
// Usage: node replay.js <walk run dir> [patch.js]
// Reads from the dir: inputs.csv (t,ax,ay,az,compass,yaw), route.json, and optionally
//   heading.csv (t,heading in plan degrees): replaces the heading fusion. It gets the same route pull as the
//     fusion (fusion.alignTo: same gate and gain), so no method loses the route help E0 has,
//   steps.csv (t,len in metres): replaces the step detector.
// patch.js exports parts of PDR to swap in (e.g. { stepLearner }); it reads its knobs from env PATCH_PARAMS.
// env KNOBS = {"fusion": {...}, "step": {...}}: constant overrides for headingFusion / stepDetector (E7).
//   KNOBS.free = true: no route help at all (RoNIN paper setup): no tracker snapping, no route pull; the dot is
//   plain dead reckoning from the route start. Only for the RoNIN ablation (ronin/ablation.py).
// Writes track.csv (one row per step), fused.csv (heading in use, 4 Hz), timing.json (loop time, cost metric).
'use strict';
const fs = require('fs'), path = require('path');
const PDR = { ...require('../../../src/web/pdr.js') };
const [dir, patch] = process.argv.slice(2);
if (patch) Object.assign(PDR, require(path.resolve(patch)));

const csv = f => {
  const p = path.join(dir, f);
  if (!fs.existsSync(p)) return null;
  const [head, ...rows] = fs.readFileSync(p, 'utf8').trim().split(/\r?\n/);
  const keys = head.split(',');
  return rows.map(r => Object.fromEntries(r.split(',').map((v, i) => [keys[i], v === '' ? null : Number(v)])));
};
const route = JSON.parse(fs.readFileSync(path.join(dir, 'route.json'), 'utf8'));
const inputs = csv('inputs.csv'), headingIn = csv('heading.csv'), stepsIn = csv('steps.csv');

// Route in metres = plan px with 1 px per metre. Corridors = everywhere outside route.rooms polygons.
const plan = { segments: [{ floor: 'f', pts: route.pts_m }], transfer: null, assumptions: { metersPerPx: 1 } };
const inside = (poly, [x, y]) => poly.reduce((c, a, i) => {
  const b = poly[(i + 1) % poly.length];
  return (a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0] ? !c : c;
}, false);
const walkable = (_, p) => !(route.rooms || []).some(r => inside(r, p));

const STEP_K = route.step_k ?? 0.45; // app.js start value
const knobs = JSON.parse(process.env.KNOBS || '{}');
const fusion = PDR.headingFusion(route.north_deg, knobs.fusion), detector = PDR.stepDetector(STEP_K, knobs.step);
const learner = PDR.stepLearner(STEP_K), tracker = PDR.tracker(plan, walkable);
let heading = null, yaw = null, nextFuse = inputs[0].t, hi = 0, si = 0;
// route pull for an override heading, mirrors headingFusion.alignTo (ROUTE_GAIN, applied under the same 20° gate)
const ROUTE_GAIN = (knobs.fusion && knobs.fusion.ROUTE_GAIN) ?? 0.1;
let routeOffset = 0;
const FREE = !!knobs.free;
let freePos = route.pts_m[0].slice();
const out = ['t,x,y,heading,step_len,k,off_route'], fused = ['t,heading'];

function onStep(t, len) {
  if (FREE) { // plan directions: 0 = up (-y), 90 = right (+x); route metres = plan px
    if (heading != null) { const r = heading * Math.PI / 180; freePos = [freePos[0] + len * Math.sin(r), freePos[1] - len * Math.cos(r)]; }
    out.push([t, freePos[0], freePos[1], heading ?? '', len, learner.k, 0].join(','));
    return;
  }
  const leg = tracker.onWalked(len, heading);
  if (leg && learner.onLeg(leg.realM, leg.countedM)) detector.setK(learner.k);
  const line = tracker.lineHeading();
  if (line != null && heading != null && Math.abs(PDR.wrap(heading - line)) < PDR.DEFAULTS.fusion.ROUTE_GATE_DEG) {
    if (headingIn) routeOffset += PDR.wrap(line - heading) * ROUTE_GAIN;
    else fusion.alignTo(line, yaw);
  }
  const s = tracker.state();
  out.push([t, s.pos[0], s.pos[1], heading ?? '', len, learner.k, s.offRoute ? 1 : 0].join(','));
}

const t0 = process.hrtime.bigint();
for (const r of inputs) {
  yaw = r.yaw;
  if (r.t >= nextFuse) {
    nextFuse += 0.25;
    if (headingIn) { while (hi + 1 < headingIn.length && headingIn[hi + 1].t <= r.t) hi++; heading = headingIn[hi].heading == null ? null : PDR.norm(headingIn[hi].heading + routeOffset); }
    else heading = fusion.update(r.compass, r.yaw);
    fused.push(`${r.t},${heading ?? ''}`);
  }
  if (stepsIn) { while (si < stepsIn.length && stepsIn[si].t <= r.t) { onStep(stepsIn[si].t, stepsIn[si].len); si++; } }
  else for (const len of detector.onSample(r.t, r.ax, r.ay, r.az)) onStep(r.t, len);
}
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
fs.writeFileSync(path.join(dir, 'track.csv'), out.join('\n') + '\n');
fs.writeFileSync(path.join(dir, 'fused.csv'), fused.join('\n') + '\n');
fs.writeFileSync(path.join(dir, 'timing.json'), JSON.stringify({ pdr_ms: ms, samples: inputs.length }));
