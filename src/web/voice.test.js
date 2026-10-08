// Run: node src/web/voice.test.js. Same cases as the Android VoiceCueDetectorTest, plus the tracker fields it reads.
'use strict';
const assert = require('node:assert');
const Voice = require('./voice.js');
const PDR = require('./pdr.js');

const st = ({ toTurn = null, deg = null, turn = 0, toEnd = 40, segment = 0, off = false, back = false, arrived = false } = {}) =>
  ({ segment, offRoute: off, backward: back, arrived, turnIndex: turn, nextTurn: deg, metersToTurn: toTurn, metersToEnd: toEnd });
const fresh = () => { const d = Voice.cueDetector(); d.reset(0); return d; };
const A = 'arriving';
let d;

// turn ahead then at the corner, once each; a slight turn says one cue
d = fresh();
assert.strictEqual(d.onState(st({ toTurn: 8, deg: 90 }), A, 1000), null);
assert.strictEqual(d.onState(st({ toTurn: 4.5, deg: 90 }), A, 2000), 'turn_right_soon');
assert.strictEqual(d.onState(st({ toTurn: 3, deg: 90 }), A, 3000), null);
assert.strictEqual(d.onState(st({ toTurn: 1, deg: 90 }), A, 4000), 'turn_right');
assert.strictEqual(d.onState(st({ toTurn: 0.5, deg: 90 }), A, 5000), null);
assert.strictEqual(d.onState(st({ toTurn: 4, deg: -30, turn: 1 }), A, 6000), 'slight_left'); // no cooldown between corners
assert.strictEqual(d.onState(st({ toTurn: 1, deg: -30, turn: 1 }), A, 7000), null);
assert.strictEqual(d.onState(st({ toTurn: 1, deg: -90, turn: 2 }), A, 7500), 'turn_left');  // already within 1.5 m

// off route, wrong way and back on route only when the state changes, with a cooldown
d = fresh();
assert.strictEqual(d.onState(st({ back: true }), A, 1000), 'wrong_way');
assert.strictEqual(d.onState(st({ back: true }), A, 2000), null);
assert.strictEqual(d.onState(st(), A, 3000), 'back_on_route');
assert.strictEqual(d.onState(st({ back: true }), A, 4000), null); // within 8 s of the last "wrong way"
assert.strictEqual(d.onState(st(), A, 5000), null);               // and of the last "back on route"
assert.strictEqual(d.onState(st({ off: true }), A, 6000), 'off_route');
assert.strictEqual(d.onState(st({ off: true }), A, 7000), null);

// end of the route says almost there, then arrived, once
d = fresh();
assert.strictEqual(d.onState(st({ toEnd: 4 }), A, 1000), 'arriving');
assert.strictEqual(d.onState(st({ toEnd: 2 }), A, 2000), null);
assert.strictEqual(d.onState(st({ toEnd: 0, arrived: true }), A, 3000), 'arrived');
assert.strictEqual(d.onState(st({ toEnd: 0, arrived: true }), A, 4000), null);

// end of the first segment names the shaft
assert.strictEqual(fresh().onState(st({ toEnd: 3 }), 'elevator_up', 1000), 'elevator_up');

// go straight every 20 s on a long leg, never close to a turn
d = fresh();
assert.strictEqual(d.onState(st({ toTurn: 30, deg: 90 }), A, 10000), null);
assert.strictEqual(d.onState(st({ toTurn: 30, deg: 90 }), A, 20000), 'go_straight');
assert.strictEqual(d.onState(st({ toTurn: 25, deg: 90 }), A, 30000), null);
assert.strictEqual(d.onState(st({ toTurn: 20, deg: 90 }), A, 40000), 'go_straight');
assert.strictEqual(d.onState(st({ toTurn: 8, deg: 90 }), A, 61000), null); // under 10 m to the turn

// tracker fields: L-shaped route, 0.1 m per px; right turn after 10 m, end 10 m later
const t = PDR.tracker({ segments: [{ floor: 'f', pts: [[0, 0], [100, 0], [100, 100]] }], transfer: null,
  assumptions: { metersPerPx: 0.1 } }, () => true);
let s = t.state();
assert.strictEqual(s.nextTurn, 90);
assert.ok(Math.abs(s.metersToTurn - 10) < 1e-6 && Math.abs(s.metersToEnd - 20) < 1e-6, JSON.stringify(s));
t.onWalked(4, 90);
s = t.state();
assert.ok(Math.abs(s.metersToTurn - 6) < 1e-6 && Math.abs(s.metersToEnd - 16) < 1e-6, JSON.stringify(s));
t.onWalked(7, 180); // turned within reach of the corner: jumps to it, then 7 m down the second leg
s = t.state();
assert.strictEqual(s.nextTurn, null);
assert.strictEqual(s.turnIndex, 1);
assert.ok(Math.abs(s.metersToEnd - 3) < 1e-6, JSON.stringify(s));

console.log('voice ok');
