// Indoor positioning from phone sensors (PDR = pedestrian dead reckoning), same rules and numbers as the
// Android app. Pure math, no DOM: app.js feeds sensor samples in, pdr.test.js checks the numbers in Node.
// Plan directions: 0 = up (-y), 90 = right (+x), clockwise. Points are [x, y] in plan pixels.
'use strict';
const PDR = (() => {
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = d => { const r = ((d + 180) % 360 + 360) % 360 - 180; return r === -180 ? 180 : r; }; // (-180, 180]
  const norm = d => ((d % 360) + 360) % 360;                                                         // [0, 360)

  // Every constant of the algorithm, in one place. The backend serves them (GET /api/floors -> positioning.pdr)
  // so the Android app uses the same numbers. Meaning of each: at the function that uses it, below.
  const DEFAULTS = {
    step: { MIN_GAP: 0.28, MAX_GAP: 1.6, MIN_PEAK: 0.9, MIN_LEN: 0.35, MAX_LEN: 0.95 },
    learner: { MIN_LEG_M: 4, GAIN: 0.5, MIN_RATIO: 0.7, MAX_RATIO: 1.4, MIN_K: 0.3, MAX_K: 0.7 },
    // ROUTE_GATE_DEG: the caller pulls the heading to the route line only when they differ by less than this
    fusion: { WARMUP: 8, COMPASS_GAIN: 0.02, GATE_DEG: 25, RELOCK: 120, ROUTE_GAIN: 0.1, ROUTE_GATE_DEG: 20 },
    // BACK_DEG: heading this far from the route = walking back the way the user came (the dot slides back)
    tracker: { AXIS_SNAP_DEG: 20, MIN_TURN: 35, TURN_TOL: 35, SNAP_M: 8, MERGE_M: 3, OFF_ROUTE_DEG: 45, OFF_ROUTE_M: 4, OVERSHOOT_M: 10, BACK_DEG: 135 }
  };

  // Phone heading (degrees clockwise from north) from W3C alpha/beta/gamma (earth frame x = east, y = north).
  // Uses the top edge when the phone lies flat and the back when it stands upright, like the app.
  function azimuth(alpha, beta, gamma) {
    const a = rad(alpha), b = rad(beta), g = rad(gamma);
    const cZ = Math.cos(a), sZ = Math.sin(a), cX = Math.cos(b), sX = Math.sin(b), cY = Math.cos(g), sY = Math.sin(g);
    const top = [-cX * sZ, cZ * cX], back = [-(cY * sZ * sX + cZ * sY), -(sZ * sY - cZ * cY * sX)];
    const v = top[0] ** 2 + top[1] ** 2 >= back[0] ** 2 + back[1] ** 2 ? top : back;
    return norm(deg(Math.atan2(v[0], v[1])));
  }

  // Step detection on the acceleration magnitude: peak above an adaptive threshold, then a valley, = 1 step.
  // A lone step (a shake) is held back and only counted once a second one follows within MAX_GAP.
  // k = step length knob: length = k * (peak - valley)^0.25 metres. setK() changes it (per-user learning).
  // knobs: optional overrides of DEFAULTS.step (experiments/denoise tunes them), the app passes none.
  function stepDetector(k, knobs = {}) {
    const { MIN_GAP, MAX_GAP, MIN_PEAK, MIN_LEN, MAX_LEN } = { ...DEFAULTS.step, ...knobs };
    let lastT = 0, smooth = NaN, base = NaN, phase = 0, peak = 0, valley = 0;
    let typicalPeak = 2, lastStep = 0, held = null, walking = false;

    function accept(t, peakH, amp) {
      const gap = t - lastStep;
      if (gap < MIN_GAP) return [];
      lastStep = t;
      const len = clamp(k * Math.max(amp, 0) ** 0.25, MIN_LEN, MAX_LEN);
      if (!walking) {
        if (held == null || gap > MAX_GAP) { held = len; return []; }
        walking = true;
        const first = held;
        held = null;
        typicalPeak += (peakH - typicalPeak) * 0.25;
        return [first, len];
      }
      typicalPeak += (peakH - typicalPeak) * 0.25;
      return [len];
    }

    // t in seconds, acceleration including gravity in m/s². Returns the step lengths (m) found in this sample.
    function onSample(t, ax, ay, az) {
      const mag = Math.sqrt(ax * ax + ay * ay + az * az);
      if (Number.isNaN(smooth)) { smooth = base = mag; lastT = t; return []; }
      const dt = clamp(t - lastT, 0.001, 0.2);
      lastT = t;
      smooth += (mag - smooth) * dt / (0.016 + dt); // ~10 Hz low-pass
      base += (mag - base) * dt / (1.5 + dt);       // gravity + slow drift
      const s = smooth - base;
      if (walking && t - lastStep > MAX_GAP) { walking = false; held = null; }
      if (!walking && t - lastStep > 3 * MAX_GAP) typicalPeak += (2 - typicalPeak) * dt;
      const thr = clamp(typicalPeak * 0.4, MIN_PEAK, 2.5);
      if (phase === 0) { if (s > thr) { phase = 1; peak = valley = s; } }
      else if (phase === 1) { peak = Math.max(peak, s); if (s < -thr * 0.4) { phase = 2; valley = s; } }
      else { valley = Math.min(valley, s); if (s > 0) { phase = 0; return accept(t, peak, peak - valley); } }
      return [];
    }
    return { onSample, setK: v => { k = v; } };
  }

  // Per-user step length. At every corner the tracker knows the real length of the leg just walked (route px
  // -> metres) and the length counted from steps. k moves part of the way toward real / counted, so one bad
  // leg cannot throw it far. Short legs say little and are skipped.
  function stepLearner(k) {
    const { MIN_LEG_M, GAIN, MIN_RATIO, MAX_RATIO, MIN_K, MAX_K } = DEFAULTS.learner;
    let legs = 0;
    return {
      get k() { return k; },
      get legs() { return legs; },
      // returns true when k changed
      onLeg(realM, countedM) {
        if (!(realM >= MIN_LEG_M) || !(countedM > 0)) return false;
        const ratio = clamp(realM / countedM, MIN_RATIO, MAX_RATIO);
        k = clamp(k * ratio ** GAIN, MIN_K, MAX_K);
        legs++;
        return true;
      }
    };
  }

  // Gyro yaw (smooth, relative) + compass (absolute, noisy): heading = yaw + offset. Indoors the compass is
  // bent by steel and machines (13 to 96 µT measured on site, Earth is ~40), so it is filtered three ways:
  //  1. warm-up: the first WARMUP compass samples are averaged to set the offset fast;
  //  2. then the compass only nudges the offset (COMPASS_GAIN), the route line does most of the work (alignTo);
  //  3. gate: a compass sample that disagrees with the gyro by more than GATE_DEG is a magnetic disturbance
  //     (the compass turned, the gyro did not) and is dropped. If it keeps disagreeing for RELOCK samples,
  //     the gyro is the one that drifted: warm up again from the compass.
  // update() is called at ~4 Hz. planNorth = compass reading when facing the TOP of the plan (measured on site).
  // knobs: optional overrides of DEFAULTS.fusion (experiments/denoise tunes them), the app passes none.
  function headingFusion(planNorth, knobs = {}) {
    const { WARMUP, COMPASS_GAIN, GATE_DEG, RELOCK, ROUTE_GAIN } = { ...DEFAULTS.fusion, ...knobs }; // RELOCK: 30 s at 4 Hz; phone gyros drift only a few degrees per minute
    let offset = null, n = 0, disagree = 0, dropped = 0;
    return {
      update(compass, yaw) {
        if (yaw == null) return compass == null ? null : norm(compass - planNorth);
        if (compass != null) {
          const target = wrap(compass - planNorth - yaw), err = offset == null ? 0 : wrap(target - offset);
          if (offset == null || n < WARMUP) { n++; offset = (offset ?? target) + err / n; disagree = 0; }
          else if (Math.abs(err) > GATE_DEG) { dropped++; if (++disagree >= RELOCK) { n = 0; disagree = 0; } }
          else { offset += err * COMPASS_GAIN; disagree = 0; }
        }
        return offset == null ? null : norm(yaw + offset);
      },
      alignTo(lineDeg, yaw) {
        if (yaw != null && offset != null) offset += wrap(lineDeg - yaw - offset) * ROUTE_GAIN;
      },
      get dropped() { return dropped; } // compass samples thrown away as disturbances (shown in the 📡 line)
    };
  }

  // Corridors of a floor plan run along its x and y axes. Within AXIS_SNAP_DEG of one, walk exactly along it.
  const { AXIS_SNAP_DEG } = DEFAULTS.tracker;
  function snapToAxis(h) {
    const a = Math.round(h / 90) * 90;
    return Math.abs(wrap(h - a)) <= AXIS_SNAP_DEG ? norm(a) : h;
  }

  // ---------------------------------------------------------------- route geometry
  const headingOf = (a, b) => deg(Math.atan2(b[0] - a[0], a[1] - b[1]));
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

  // Point d px along the polyline, clamped at the end.
  function pointAlong(pts, d) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = dist(a, b);
      if (d < L) return { p: [a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L], atEnd: false };
      d -= L;
    }
    return { p: pts[pts.length - 1].slice(), atEnd: true };
  }

  // Direction of the polyline piece that contains distance d (past the end: the last piece).
  function directionAt(pts, d) {
    let last = null;
    for (let i = 1; i < pts.length; i++) {
      const L = dist(pts[i - 1], pts[i]);
      if (!L) continue;
      last = norm(headingOf(pts[i - 1], pts[i]));
      if (d < L) return last;
      d -= L;
    }
    return last;
  }

  const { MIN_TURN, TURN_TOL, SNAP_M, MERGE_M, OFF_ROUTE_DEG, OFF_ROUTE_M, OVERSHOOT_M, BACK_DEG } = DEFAULTS.tracker;

  // Turns along the polyline: { dist, turn } (turn > 0 = right). Vertices closer than mergePx are merged.
  function cornersOf(pts, mergePx) {
    const q = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    const out = [];
    let d = 0;
    for (let i = 1; i + 1 < q.length; i++) {
      d += dist(q[i - 1], q[i]);
      const turn = wrap(headingOf(q[i], q[i + 1]) - headingOf(q[i - 1], q[i])), prev = out[out.length - 1];
      if (prev && d - prev.dist < mergePx) prev.turn = wrap(prev.turn + turn);
      else out.push({ dist: d, turn });
    }
    return out.filter(c => Math.abs(c.turn) >= MIN_TURN);
  }

  // Follows the user along the route line: the dot slides on the line, waits at a corner until the user
  // turns, slides back when the user walks back the same corridor, and leaves the line (free walking,
  // corridors only) when the user clearly goes another way.
  // plan = /api/route result; walkable(floorId, [x, y]) = true in a corridor.
  // Scale per floor and per axis (plan.assumptions.pxPerM[floor] = [sx, sy]); old servers send only metersPerPx.
  function tracker(plan, walkable) {
    const segs = plan.segments, a = plan.assumptions;
    let segment, walkedPx, walking, corners, nextCorner, legRef, offMeters, overshootPx, free, legStartPx, legM;
    let cornerPx, backward; // cornerPx: where the last corner passed is (the dot slides back no further)
    const pts = () => segs[segment].pts, floor = () => segs[segment].floor;
    const scale = () => (a.pxPerM && a.pxPerM[floor()]) || [1 / a.metersPerPx, 1 / a.metersPerPx];
    // plan px per metre when walking in plan direction h (degrees)
    const ppm = h => { const [sx, sy] = scale(); return Math.hypot(sx * Math.sin(rad(h)), sy * Math.cos(rad(h))); };
    const ppmAt = d => ppm(directionAt(pts(), d) ?? 0);
    const meanPpm = () => (scale()[0] + scale()[1]) / 2;
    // metres along the route between two distances (px), piece by piece
    function metersAlong(from, to) {
      let m = 0, d = 0;
      for (let i = 1; i < pts().length; i++) {
        const p = pts()[i - 1], q = pts()[i], L = dist(p, q), lo = Math.max(from, d), hi = Math.min(to, d + L);
        if (hi > lo) m += (hi - lo) / ppm(headingOf(p, q));
        d += L;
      }
      return m;
    }

    // Route step -> segment. With a transfer: 0 = walk seg 0, 1 = at the shaft (steps do not move), 2 = walk seg 1.
    function goToStep(step) {
      const atShaft = !!plan.transfer && step === 1;
      segment = plan.transfer && step >= 2 ? 1 : 0;
      walking = !atShaft;
      walkedPx = atShaft ? Infinity : 0;
      corners = cornersOf(pts(), MERGE_M * meanPpm());
      nextCorner = 0;
      legRef = directionAt(pts(), walkedPx) ?? 0;
      offMeters = 0; overshootPx = 0; free = null;
      legStartPx = 0; legM = 0; cornerPx = 0; backward = false;
    }

    // Walk from a point, in small sub-steps; blocked by a room, slide along its wall. Already inside a room
    // (e.g. the start), any move is allowed so the dot can get out.
    function move(from, h, meters) {
      const n = Math.max(1, Math.floor(meters / 0.25)), [sx, sy] = scale();
      const dx = meters * sx * Math.sin(rad(h)) / n, dy = -meters * sy * Math.cos(rad(h)) / n;
      let p = from;
      for (let i = 0; i < n; i++) {
        const stuck = !walkable(floor(), p);
        p = [[p[0] + dx, p[1] + dy], [p[0] + dx, p[1]], [p[0], p[1] + dy]].find(c => stuck || walkable(floor(), c)) || p;
      }
      return p;
    }

    function leaveRoute(heading) {
      const turnedAway = offMeters >= OFF_ROUTE_M;
      const back = ppmAt(walkedPx - 1e-6); // px per metre on the piece the dot is on
      const replay = turnedAway ? offMeters : overshootPx / back;
      const departPx = turnedAway ? Math.max(0, walkedPx - offMeters * back) : walkedPx;
      free = move(pointAlong(pts(), departPx).p, snapToAxis(heading), replay); // redo the off-route part from where it began
    }

    // One step of `meters`; heading = fused heading in plan degrees, or null when unknown.
    // Returns { realM, countedM } when a corner closes a leg (feed it to stepLearner), else null.
    function onWalked(meters, heading) {
      if (!walking || meters <= 0) return null;
      // off the route: walk along the corridor axis when the heading is close to one (compass noise)
      if (free) { if (heading != null) free = move(free, snapToAxis(heading), meters); return null; }
      let target = walkedPx + meters * ppmAt(walkedPx), leg = null;
      // a U-turn the route itself makes (a 180° corner just ahead) is not walking back
      const c0 = corners[nextCorner], atCorner = heading != null && c0 && Math.abs(wrap(wrap(heading - legRef) - c0.turn)) <= TURN_TOL
        && c0.dist - walkedPx <= SNAP_M * ppmAt(walkedPx);
      const turnedBack = heading != null && !atCorner && Math.abs(wrap(heading - legRef)) >= BACK_DEG;
      if (turnedBack) {
        // walking back the same corridor: slide back along the line, not forward. This leg no longer teaches
        // the step length. Past the last corner the user goes elsewhere: wait there, then free walking.
        backward = true; overshootPx = 0; legStartPx = Infinity;
        const back = walkedPx - meters * ppmAt(walkedPx - 1e-6);
        if (back >= cornerPx) { walkedPx = back; offMeters = 0; return null; }
        offMeters += Math.max(0, (cornerPx - back) / ppmAt(walkedPx - 1e-6));
        walkedPx = cornerPx;
        if (offMeters >= OFF_ROUTE_M) free = move(pointAlong(pts(), cornerPx).p, snapToAxis(heading), offMeters);
        return null;
      }
      backward = false;
      if (heading != null) {
        const turned = wrap(heading - legRef), c = corners[nextCorner];
        if (c && Math.abs(wrap(turned - c.turn)) <= TURN_TOL && c.dist - walkedPx <= SNAP_M * ppmAt(walkedPx)) {
          // turned at the corner: the leg since the last corner is done; jump to the corner and keep going
          if (Number.isFinite(legStartPx)) leg = { realM: metersAlong(legStartPx, c.dist), countedM: legM };
          legStartPx = cornerPx = c.dist; legM = 0;
          target = c.dist + meters * ppmAt(c.dist);
          nextCorner++;
          legRef = directionAt(pts(), target) ?? heading;
          offMeters = 0; overshootPx = 0;
        } else {
          if (c && target > c.dist) { overshootPx += target - c.dist; target = c.dist; } // not turned yet: wait at the corner
          if (Math.abs(turned) < 20) legRef += turned * 0.2; // follow the measured heading while walking straight
          offMeters = Math.abs(turned) > OFF_ROUTE_DEG ? offMeters + meters : 0;
          if (offMeters >= OFF_ROUTE_M || overshootPx / ppmAt(target - 1e-6) >= OVERSHOOT_M) { walkedPx = target; leaveRoute(heading); return null; }
        }
      } else {
        // no heading: corners passed blindly must not hold the dot back once a heading shows up.
        // The leg is then unknown, so the next corner does not teach the step length.
        while (corners[nextCorner] && corners[nextCorner].dist < target) { cornerPx = corners[nextCorner].dist; nextCorner++; legStartPx = Infinity; }
      }
      legM += meters;
      walkedPx = target;
      return leg;
    }

    function state() {
      if (free) return { floor: floor(), pos: free, offRoute: true, arrived: false, backward: false, segment };
      const a = pointAlong(pts(), walkedPx);
      // for voice guidance (null at a shaft): the next turn (deg, > 0 = right) and how far it is, how far the
      // end of this segment is. turnIndex counts the turns of this segment, so a cue is said once per turn.
      const onLine = walking && Number.isFinite(walkedPx), c = onLine ? corners[nextCorner] : null;
      return {
        floor: floor(), pos: a.p, offRoute: false, arrived: a.atEnd && segment === segs.length - 1, backward,
        segment, turnIndex: nextCorner, nextTurn: c ? c.turn : null,
        metersToTurn: c ? metersAlong(walkedPx, c.dist) : null, metersToEnd: onLine ? metersAlong(walkedPx, Infinity) : null
      };
    }

    const lineHeading = () => (walking && !free ? directionAt(pts(), walkedPx) : null);
    // Direction of the piece the dot is on. While the dot waits at a corner it stays on the old piece,
    // so a heading-up map turns when the user turns, not before.
    const courseHeading = () => (walking && !free ? directionAt(pts(), Math.max(0, walkedPx - 1e-6)) : null);

    goToStep(0);
    return { goToStep, onWalked, state, lineHeading, courseHeading };
  }

  return { DEFAULTS, azimuth, wrap, norm, stepDetector, stepLearner, headingFusion, snapToAxis, tracker };
})();
if (typeof module === 'object') module.exports = PDR;
