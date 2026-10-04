// Positioning constants shared by every client (web src/web/app.js, Android app), served in GET /api/floors
// as `positioning`. Change a number here (or in src/web/pdr.js for the algorithm) and both clients follow.
// Hospital constants live here; the PDR algorithm constants come from src/web/pdr.js (PDR.DEFAULTS), its only copy.
const PDR = require('../web/pdr.js');
const { CHUNK_S } = require('./ronin');

module.exports = {
  // compass reading (degrees) when facing the TOP of the floor plans; all floors share one frame (tang-2).
  // Measured at Hoan My Thu Duc on 2026-10-03.
  plan_north_deg: 300,
  // starting step length factor: step = step_k * (acceleration swing)^0.25 metres, then learned per user
  step_k: 0.45,
  // off the route: ask a new route after every_m metres off it, or after pause_ms without a step;
  // at most one request per min_gap_ms
  reroute: { every_m: 10, pause_ms: 2000, min_gap_ms: 5000 },
  // RoNIN mode (WebSocket /api/ronin, see ronin.js): one pseudo step per velocity of at least min_speed_mps,
  // length = speed * chunk_s; north from the circular mean of the first warmup_samples compass readings (4 Hz)
  ronin: { chunk_s: CHUNK_S, min_speed_mps: 0.2, warmup_samples: 8 },
  // algorithm constants, names as in pdr.js: step detector, step learner, heading fusion, route tracker
  pdr: PDR.DEFAULTS
};
