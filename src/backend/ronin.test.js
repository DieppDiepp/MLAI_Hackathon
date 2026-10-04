// Run: npm test. Frame math and chunking of ronin.js, then one pass through WebSocket /api/ronin with the real model.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const WebSocket = require('ws');
const { attachRonin, createStream, rotation, toFrame } = require('./ronin');

const close = (a, b, tol = 1e-9) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tol, `${a} vs ${b}`));
// phone flat, screen up, still: 60 Hz for `secs` seconds, gravity sign as the browser reports it
const still = (secs, g = 9.81) => Array.from({ length: secs * 60 }, (_, i) => [10 + i / 60, 0, 0, g, 0, 0, 0, 0, 0, 0]);

test('device -> frame rotation follows W3C deviceorientation', () => {
  close(rotation(0, 0, 0), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  // alpha 90: the phone turned left, its top edge (device y) now points along frame -x
  const R = rotation(90, 0, 0);
  close([R[1], R[4], R[7]], [-1, 0, 0]);
  // a phone rotating around its screen normal at 90 deg/s: frame gyro z = pi/2 rad/s
  close(toFrame([0, 0, 0, 9.81, 90, 0, 0, 30, 0, 0]).slice(1), [0, 0, Math.PI / 2, 0, 0, 9.81]);
});

test('one velocity per 0.5 s, mean of 10 windows, gravity always up', async () => {
  for (const g of [9.81, -9.81]) {
    const out = [], seen = [];
    const s = createStream(async (x, n) => { seen.push(x); return Float32Array.from({ length: n * 2 }, (_, i) => i % 2 ? 2 : 1); },
      (t, vx, vy) => out.push([t, vx, vy]));
    await s.push(still(2.5, g));
    // a chunk needs 0.45 s of window starts + 1 s of window: chunks at 10.5, 11.0, 11.5 fit in 2.5 s
    assert.deepStrictEqual(out.map(o => o[0]), [10.5, 11, 11.5]);
    close(out[0].slice(1), [1, 2], 1e-6);
    assert.strictEqual(seen[0].length, 10 * 6 * 200);
    assert.ok(Math.abs(seen[0][5 * 200] - 9.81) < 1e-4); // window 0, channel 5 (acc z)
  }
});

test('WebSocket /api/ronin: a phone lying still does not walk', async () => {
  const server = http.createServer();
  attachRonin(server);
  await new Promise(r => server.listen(0, r));
  const ws = new WebSocket(`ws://localhost:${server.address().port}/api/ronin`);
  await new Promise(r => ws.on('open', r));
  const got = new Promise(r => ws.on('message', raw => r(JSON.parse(raw))));
  ws.send(JSON.stringify({ type: 'imu', s: still(2) }));
  const m = await got;
  assert.strictEqual(m.type, 'v');
  assert.ok(Math.hypot(...m.v) < 0.3, `speed ${Math.hypot(...m.v)} m/s`);
  ws.close();
  server.close();
});
