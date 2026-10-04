// RoNIN positioning mode: the phone streams raw motion samples over WebSocket /api/ronin, the server runs the RoNIN
// ResNet (Herath et al., ICRA 2020; models/ronin_resnet.onnx, exported by experiments/denoise/ronin/export_onnx.py)
// and sends back the walking velocity every CHUNK_S seconds. Same pipeline as experiment E6 (ronin/run.py):
// gyro + acceleration rotated into a gravity-aligned frame, 200 Hz, windows of 200 samples every 10, averaged
// per chunk. The frame's yaw is the phone's relative orientation; the client turns it to north with the compass.
//   client -> server: {type:'imu', s:[[t, ax, ay, az, ra, rb, rg, alpha, beta, gamma], ...]}
//     t seconds, a = accelerationIncludingGravity (m/s²), r = rotationRate alpha/beta/gamma (deg/s),
//     alpha/beta/gamma = deviceorientation (deg, relative)
//   server -> client: {type:'v', t, v:[x, y]}  velocity (m/s) in that frame, x = its "east", y = its "north"
// Model license: SFU, non-commercial research only (experiments/denoise/ronin/pretrained/LICENSE.txt).
// ponytail: no gyro bias removal (E6 removes it from a still start); the OS gyro is already calibrated on phones.
const path = require('path');
const { WebSocketServer } = require('ws');

const HZ = 200, WINDOW = 200, STRIDE = 10, CHUNK_S = 0.5;
const MAX_GAP_S = 0.5;     // a longer pause in the samples (page hidden) restarts the stream
const MODEL = path.join(__dirname, 'models', 'ronin_resnet.onnx');

// W3C deviceorientation: device -> frame rotation R = Rz(alpha) Rx(beta) Ry(gamma). Row-major 3x3.
function rotation(alpha, beta, gamma) {
  const r = d => d * Math.PI / 180, [a, b, g] = [r(alpha), r(beta), r(gamma)];
  const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  return [
    cA * cG - sA * sB * sG, -sA * cB, cA * sG + sA * sB * cG,
    sA * cG + cA * sB * sG, cA * cB, sA * sG - cA * sB * cG,
    -cB * sG, sB, cB * cG
  ];
}
const apply = (R, x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];

// One raw sample -> [t, gyro x y z (rad/s), acc x y z (m/s²)] in the frame. rotationRate alpha/beta/gamma are
// the rates around device z/x/y, so the gyro vector is [beta, gamma, alpha].
function toFrame([t, ax, ay, az, ra, rb, rg, alpha, beta, gamma]) {
  const R = rotation(alpha, beta, gamma), k = Math.PI / 180;
  return [t, ...apply(R, rb * k, rg * k, ra * k), ...apply(R, ax, ay, az)];
}

// Per-connection stream. predict(Float32Array of n windows, n) -> Promise<Float32Array of n*2>.
// onVelocity(t, x, y) gets one velocity per CHUNK_S, about 1.5 s after it happened (the window looks 1 s ahead).
function createStream(predict, onVelocity) {
  let rows = [], next = null, accSign = 0, busy = false;

  // Linear interpolation of channel c at time t; i = a moving index into rows (times only grow).
  function at(t, c, i) {
    while (i.v + 1 < rows.length - 1 && rows[i.v + 1][0] <= t) i.v++;
    const a = rows[i.v], b = rows[i.v + 1], f = (t - a[0]) / (b[0] - a[0] || 1);
    return a[c] + (b[c] - a[c]) * Math.min(1, Math.max(0, f));
  }

  async function drain() {
    if (busy) return;
    busy = true;
    try {
      const n = CHUNK_S * HZ / STRIDE, span = ((n - 1) * STRIDE + WINDOW) / HZ;
      while (next != null && rows.length > 1 && rows[rows.length - 1][0] >= next + span) {
        // browsers disagree on the sign of accelerationIncludingGravity (iOS is flipped): gravity must point up
        if (!accSign) accSign = rows.reduce((s, r) => s + r[6], 0) >= 0 ? 1 : -1;
        const x = new Float32Array(n * 6 * WINDOW), i = { v: 0 };
        for (let w = 0; w < n; w++) {
          for (let j = 0; j < WINDOW; j++) {
            const t = next + (w * STRIDE + j) / HZ;
            for (let c = 0; c < 6; c++) x[(w * 6 + c) * WINDOW + j] = at(t, c + 1, i) * (c >= 3 ? accSign : 1);
          }
          i.v = 0;
        }
        const start = next, v = await predict(x, n);
        if (next !== start) continue;                                     // stream restarted meanwhile
        let vx = 0, vy = 0;
        for (let w = 0; w < n; w++) { vx += v[2 * w] / n; vy += v[2 * w + 1] / n; }
        next += CHUNK_S;
        onVelocity(next, vx, vy);
        rows = rows.filter(r => r[0] >= next - 0.1);
      }
    } finally { busy = false; }
  }

  return {
    push(samples) {
      for (const s of samples) {
        const last = rows[rows.length - 1];
        if (last && s[0] <= last[0]) continue;                          // out of order or repeated
        if (last && s[0] - last[0] > MAX_GAP_S) { rows = []; next = null; }
        rows.push(toFrame(s));
        if (next == null) next = s[0];
      }
      return drain();
    }
  };
}

// Untrusted input: only arrays of 10 finite numbers, at most 400 per message (2 s at 200 Hz).
const clean = m => (m && m.type === 'imu' && Array.isArray(m.s) ? m.s.slice(0, 400)
  .filter(r => Array.isArray(r) && r.length === 10 && r.every(Number.isFinite)) : []);

let session = null; // the model, loaded on the first connection
function predictor() {
  session = session || require('onnxruntime-node').InferenceSession.create(MODEL);
  return async (x, n) => {
    const ort = require('onnxruntime-node'), s = await session;
    return (await s.run({ x: new ort.Tensor('float32', x, [n, 6, WINDOW]) })).v.data;
  };
}

// WebSocket /api/ronin (under /api/: the VPS proxy, Caddy, forwards only /api/* and /live to Node). noServer + own upgrade check: two path-based ws servers on one http server would reject
// each other's upgrades (see live.js).
function attachRonin(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname === '/api/ronin') wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws));
  });
  wss.on('connection', ws => {
    const send = (t, x, y) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'v', t, v: [x, y] })); };
    const stream = createStream(predictor(), send);
    ws.on('message', raw => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      stream.push(clean(m)).catch(e => { console.error('ronin:', e.message); ws.close(1011, 'model error'); });
    });
  });
}

module.exports = { attachRonin, createStream, rotation, toFrame, CHUNK_S };
