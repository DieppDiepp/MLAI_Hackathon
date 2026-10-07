// Indoor routing engine, ported from the browser prototype (building.html).
// Same algorithm: rasterize rooms onto a grid, open narrow gaps away, A* between room edges.
// Only change: polygons are rasterized in plain JS instead of an HTML canvas, so it runs in Node.

const { pxPerM } = require('./scale');

const CELL = 4;          // grid cell size in plan pixels
const INFLATE = 3;       // rooms grow by this many pixels before blocking
const REACH_STEPS = [8, 30, 60, 100]; // how far from a room a path may start/end, tried in order
const MIN_PASSAGE = 20;  // passages narrower than this (pixels) are treated as closed

const bbox = poly => {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

function insidePolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToPolygonEdges(poly, x, y) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

// Mark grid cells covered by the polygons, each grown by `grow` pixels. 1 = covered.
// The +0.5 mimics canvas anti-aliasing, which the original browser version relied on.
function raster(G, polys, grow) {
  const out = new Uint8Array(G.GW * G.GH), g = grow + 0.5;
  for (const poly of polys) {
    const [x0, y0, x1, y1] = bbox(poly);
    const gx0 = Math.max(0, Math.floor((x0 - g) / CELL)), gx1 = Math.min(G.GW - 1, Math.ceil((x1 + g) / CELL));
    const gy0 = Math.max(0, Math.floor((y0 - g) / CELL)), gy1 = Math.min(G.GH - 1, Math.ceil((y1 + g) / CELL));
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const i = gy * G.GW + gx;
      if (out[i]) continue;
      // sample the centre pixel of the cell, like the canvas version did
      const x = Math.min(G.W - 1, gx * CELL + (CELL >> 1)) + 0.5, y = Math.min(G.H - 1, gy * CELL + (CELL >> 1)) + 0.5;
      if (insidePolygon(poly, x, y) || distToPolygonEdges(poly, x, y) <= g) out[i] = 1;
    }
  }
  return out;
}

// Morphological opening of the free space with a (2r+1)-cell square: erode then dilate.
// Passages narrower than 2r+1 cells vanish; wide corridors come back at full width.
function closeNarrow(G, r) {
  if (r < 1) return;
  const { GW, GH } = G;
  const filter = (src, pick) => {
    const at = (a, x, y) => (x < 0 || y < 0 || x >= GW || y >= GH) ? 0 : a[y * GW + x];
    const tmp = new Uint8Array(GW * GH), out = new Uint8Array(GW * GH);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      let v = at(src, x - r, y); for (let d = -r + 1; d <= r; d++) v = pick(v, at(src, x + d, y));
      tmp[y * GW + x] = v;
    }
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      let v = at(tmp, x, y - r); for (let d = -r + 1; d <= r; d++) v = pick(v, at(tmp, x, y + d));
      out[y * GW + x] = v;
    }
    return out;
  };
  const free = G.blocked.map(b => b ? 0 : 1);
  G.blocked = filter(filter(free, Math.min), Math.max).map(f => f ? 0 : 1);
}

function buildGrid(M) {
  const G = { W: M.width, H: M.height, GW: Math.ceil(M.width / CELL), GH: Math.ceil(M.height / CELL) };
  // Only rooms block. The margin around the building frame is a corridor too.
  G.blocked = raster(G, M.rooms.map(r => r.polygon), INFLATE);
  closeNarrow(G, Math.floor(MIN_PASSAGE / CELL / 2));
  for (const w of M.walkways || []) { // explicit routes drawn over rooms stay walkable
    const [wx0, wy0, wx1, wy1] = w.rect;
    for (let gy = 0; gy < G.GH; gy++) for (let gx = 0; gx < G.GW; gx++) {
      const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
      if (x >= wx0 && x <= wx1 && y >= wy0 && y <= wy1) G.blocked[gy * G.GW + gx] = 0;
    }
  }
  G.ring = {}; // cache: "roomId:reach" -> goal cells
  return G;
}

// A* (8-neighbour, octile heuristic, many starts / many goals). Returns a list of cells or null.
function astar(G, starts, goals) {
  const { GW, GH, blocked } = G;
  if (!starts.length || !goals.length) return null;
  const goal = new Uint8Array(GW * GH);
  let gx0 = Infinity, gy0 = Infinity, gx1 = -1, gy1 = -1;
  for (const i of goals) {
    goal[i] = 1; const x = i % GW, y = (i / GW) | 0;
    gx0 = Math.min(gx0, x); gy0 = Math.min(gy0, y); gx1 = Math.max(gx1, x); gy1 = Math.max(gy1, y);
  }
  const h = i => { // octile distance to the goal cells' bounding box: never overestimates
    const x = i % GW, y = (i / GW) | 0;
    const dx = Math.max(gx0 - x, 0, x - gx1), dy = Math.max(gy0 - y, 0, y - gy1);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const g = new Float32Array(GW * GH).fill(Infinity), came = new Int32Array(GW * GH).fill(-1);
  const heap = []; // binary min-heap of [f, cell]
  const push = (f, i) => {
    heap.push([f, i]); let k = heap.length - 1;
    while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1; let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
      }
    }
    return top;
  };
  for (const s of starts) { g[s] = 0; push(h(s), s); }
  const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length) {
    const [f, i] = pop();
    if (f - h(i) > g[i] + 1e-6) continue; // stale entry
    if (goal[i]) { const path = []; for (let c = i; c !== -1; c = came[c]) path.push(c); return path.reverse(); }
    const x = i % GW, y = (i / GW) | 0;
    for (const [dx, dy, cost] of N8) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const j = ny * GW + nx;
      if (blocked[j] || (dx && dy && (blocked[y * GW + nx] || blocked[ny * GW + x]))) continue; // no corner cutting
      if (g[i] + cost < g[j]) { g[j] = g[i] + cost; came[j] = i; push(g[j] + h(j), j); }
    }
  }
  return null;
}

// Drop grid zig-zags: keep a point only when the straight line to the next one would hit a room.
function clearLine(G, a, b) {
  const [ax, ay] = a, [bx, by] = b, n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
  for (let k = 0; k <= n; k++) {
    const x = Math.round(ax + (bx - ax) * k / n), y = Math.round(ay + (by - ay) * k / n);
    if (G.blocked[y * G.GW + x]) return false;
  }
  return true;
}
function smooth(G, cells) {
  const p = cells.map(i => [i % G.GW, (i / G.GW) | 0]), out = [p[0]];
  let k = 0;
  while (k < p.length - 1) {
    let j = p.length - 1;
    while (j > k + 1 && !clearLine(G, p[k], p[j])) j--;
    out.push(p[j]); k = j;
  }
  return out.map(([x, y]) => [x * CELL + CELL / 2, y * CELL + CELL / 2]);
}

const polyLength = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

// ---- Drawing the route ----------------------------------------------------------------------------------
// A* above picks the cells. The line drawn over them is shaped here, in metres (the plans are stretched per
// axis): keep a person's radius off every wall, run corridors on their centre line, leave a room square to
// the corridor, pull the line tight across open halls, then round the corners.
const RADIUS_M = 0.4;         // default person radius; see createRouter
const STEP_M = 0.05;          // march step when moving a point away from the walls
const CORRIDOR_HALF_M = 1.5;  // a passage up to twice this wide is a corridor (centre line); wider is a hall
const ROUND_M = 0.8;          // a corner is rounded over at most this length on each side

const ptSeg = (x, y, [ax, ay, bx, by]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return [Math.hypot(x - ax - t * dx, y - ay - t * dy), ax + t * dx, ay + t * dy];
};
const side = (ax, ay, bx, by, x, y) => Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
function segSeg(p, q, w) { // distance between segment p-q and wall w, 0 when they cross
  const [ax, ay, bx, by] = w;
  if (side(ax, ay, bx, by, p[0], p[1]) * side(ax, ay, bx, by, q[0], q[1]) < 0 &&
      side(p[0], p[1], q[0], q[1], ax, ay) * side(p[0], p[1], q[0], q[1], bx, by) < 0) return 0;
  const pq = [p[0], p[1], q[0], q[1]];
  return Math.min(ptSeg(p[0], p[1], w)[0], ptSeg(q[0], q[1], w)[0], ptSeg(ax, ay, pq)[0], ptSeg(bx, by, pq)[0]);
}

// Walls (room edges and the plan border) of one floor in metres, plus the queries the shaping needs.
function shaper(f, G, radiusM) {
  const [sx, sy] = f.pxPerM || pxPerM(f.data), W = f.data.width / sx, H = f.data.height / sy;
  const walls = [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]];
  for (const { polygon: poly } of f.data.rooms) poly.forEach(([x, y], i) => {
    const [x2, y2] = poly[(i + 1) % poly.length];
    walls.push([x / sx, y / sy, x2 / sx, y2 / sy]);
  });
  // The radius must fit through the narrowest passage the grid keeps open, or it would cut rooms off.
  const r = Math.min(radiusM, (MIN_PASSAGE / 2 + INFLATE) / Math.max(sx, sy));
  const cache = new WeakMap();
  const clear = p => {
    if (!cache.has(p)) cache.set(p, Math.min(...walls.map(w => ptSeg(p[0], p[1], w)[0])));
    return cache.get(p);
  };
  // Direction that gains room fastest: away from every wall about as near as the nearest one
  // (two at a crease or in a corner), [0, 0] when they pull opposite ways (a centre line).
  const away = p => {
    const c = clear(p), near = walls.map(w => ptSeg(p[0], p[1], w)).filter(([d]) => d <= c + STEP_M / 2 && d > 0);
    const dx = near.reduce((s, [d, x]) => s + (p[0] - x) / d, 0), dy = near.reduce((s, [d, , y]) => s + (p[1] - y) / d, 0);
    const l = Math.hypot(dx, dy);
    return l < 0.5 ? [0, 0] : [dx / l, dy / l];
  };
  const blockedAt = ([x, y]) => {
    const gx = Math.floor(x * sx / CELL), gy = Math.floor(y * sy / CELL);
    return gx < 0 || gy < 0 || gx >= G.GW || gy >= G.GH || !!G.blocked[gy * G.GW + gx];
  };
  // p-q stays in the grid's free cells and at least `min` metres from every wall.
  const segOk = (p, q, min) => {
    const n = Math.ceil(Math.hypot((q[0] - p[0]) * sx, (q[1] - p[1]) * sy) / (CELL / 2));
    for (let k = 1; k < n; k++) if (blockedAt([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n])) return false;
    const x0 = Math.min(p[0], q[0]) - min, x1 = Math.max(p[0], q[0]) + min;
    const y0 = Math.min(p[1], q[1]) - min, y1 = Math.max(p[1], q[1]) + min;
    return walls.every(w => Math.max(w[0], w[2]) < x0 || Math.min(w[0], w[2]) > x1 ||
      Math.max(w[1], w[3]) < y0 || Math.min(w[1], w[3]) > y1 || segSeg(p, q, w) >= min);
  };
  // Walk p away from the walls until it is `target` from them or stops gaining room
  // (`ridge`: the centre line of a corridor, or the middle between an obstacle and the wall facing it).
  const push = (p, target) => {
    if (blockedAt(p)) return { p, ridge: true }; // a spot inside a room: leave it where it is
    for (let k = 0; k < 400 && clear(p) < target; k++) {
      const [ux, uy] = away(p);
      if (!ux && !uy) return { p, ridge: true };
      const q = [p[0] + ux * STEP_M, p[1] + uy * STEP_M];
      if (clear(q) < clear(p) + STEP_M / 4 || blockedAt(q)) return { p, ridge: true };
      p = q;
    }
    return { p, ridge: false };
  };
  return { sx, sy, r, clear, segOk, push };
}

// cells: the A* cells in plan px. a / b: the user's exact spot, or null when that end is a room (then the
// end is the cell next to the room, and the line leaves it square to the corridor). Returns plan px.
function shape(S, cells, a, b) {
  const { r, clear, segOk, push } = S, m = ([x, y]) => [x / S.sx, y / S.sy];
  // the line may go no closer to a wall than r, or than its own ends already are (an end next to a wall)
  const ok = (p, q) => segOk(p, q, Math.min(r, clear(p), clear(q)) - 1e-3);
  const centre = p => { const e = push(p, CORRIDOR_HALF_M); return e.ridge ? e.p : null; };
  const end = (p, room) => { // the end itself, out to r from the wall, and (room) onto the corridor's centre line
    const out = [p], e = push(p, r).p;
    if (e !== p) out.push(e);
    const c = room && centre(out[out.length - 1]);
    if (c && c !== out[out.length - 1] && ok(out[out.length - 1], c)) out.push(c);
    return out;
  };
  const head = end(m(a || cells[0]), !a), tail = end(m(b || cells[cells.length - 1]), !b).reverse();

  // String pulling over the cells, each first moved out to r from the walls: keep a point only when the
  // straight line past it would come closer to a wall than r (or leave the free cells).
  const chain = [head[head.length - 1], ...cells.map(c => push(m(c), r).p), tail[0]], pulled = [chain[0]];
  for (let k = 0; k < chain.length - 1;) {
    let j = chain.length - 1;
    while (j > k + 1 && !ok(chain[k], chain[j])) j--;
    pulled.push(chain[j]); k = j;
  }
  const path = [...head, ...pulled.slice(1, -1), ...tail];

  // Corners: in a corridor onto its centre line (a square turn), in a hall a little off the obstacle so
  // the rounding below has room. Kept only when both sides still pass.
  for (let i = head.length; i < path.length - tail.length; i++) {
    const p = path[i], c = centre(p) || push(p, clear(p) + r / 2).p;
    if (c !== p && ok(path[i - 1], c) && ok(c, path[i + 1])) path[i] = c;
  }
  const dedupe = l => l.filter((p, i) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > 0.02);
  const pts = dedupe(path);

  // Round each corner with a quadratic curve, shrunk until it stays r from the walls; else keep it sharp.
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, v, q] = [pts[i - 1], pts[i], pts[i + 1]];
    const la = Math.hypot(p[0] - v[0], p[1] - v[1]), lb = Math.hypot(q[0] - v[0], q[1] - v[1]);
    let arc = null;
    for (let t = Math.min(ROUND_M, la / 2, lb / 2), k = 0; k < 4 && !arc; k++, t /= 2) {
      const p0 = [v[0] + (p[0] - v[0]) * t / la, v[1] + (p[1] - v[1]) * t / la];
      const p2 = [v[0] + (q[0] - v[0]) * t / lb, v[1] + (q[1] - v[1]) * t / lb];
      const c = Array.from({ length: 7 }, (_, s) => {
        const u = s / 6, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
        return [w0 * p0[0] + w1 * v[0] + w2 * p2[0], w0 * p0[1] + w1 * v[1] + w2 * p2[1]];
      });
      if (c.every((x, s) => !s || segOk(c[s - 1], x, r - 1e-3))) arc = c;
    }
    out.push(...(arc || [v]));
  }
  out.push(pts[pts.length - 1]);
  const px = dedupe(out).map(([x, y]) => [Math.round(x * S.sx * 10) / 10, Math.round(y * S.sy * 10) / 10]);
  if (a) px[0] = [a[0], a[1]]; // exactly the spot, not its rounded copy
  if (b) px[px.length - 1] = [b[0], b[1]];
  return px;
}

/**
 * floors: [{ id, data }] sorted bottom to top. `data` is the floor JSON, or null for floors without a map.
 * Returns { route(from, to, pref) }, where from/to are { floor, id } (room index) or { floor, x, y } (a spot), and
 * pref is "any" | "elevator" | "stair".
 * Result: { segments: [{ floor, pts, length }], transfer: { link, kind, a, b } | null, length } or { error }.
 * radiusM: how far the drawn line keeps from walls (a person's radius). Capped at half the narrowest passage
 * the grid keeps open (MIN_PASSAGE), so it never closes a room off.
 */
function createRouter(floors, { radiusM = RADIUS_M } = {}) {
  const grids = new Map(), shapers = new Map(); // floor id -> grid / wall queries, built on first use
  const gridOf = f => { if (!grids.has(f.id)) grids.set(f.id, buildGrid(f.data)); return grids.get(f.id); };
  const shaperOf = f => { if (!shapers.has(f.id)) shapers.set(f.id, shaper(f, gridOf(f), radiusM)); return shapers.get(f.id); };
  const floorById = id => floors.find(f => f.id === id);
  const levelOf = f => floors.indexOf(f);

  function roomCells(f, id, reach) { // free cells hugging a room = where a path may start/end for it
    const G = gridOf(f), key = id + ':' + reach;
    if (!G.ring[key]) {
      const ring = raster(G, [f.data.rooms[id].polygon], INFLATE + reach), cells = [];
      ring.forEach((v, i) => { if (v && !G.blocked[i]) cells.push(i); });
      G.ring[key] = cells;
    }
    return G.ring[key];
  }

  function pointCells(f, x, y, reach) { // free cells within `reach` of a spot the user tapped
    const G = gridOf(f), r = reach + CELL, cells = [];
    const gx0 = Math.max(0, Math.floor((x - r) / CELL)), gx1 = Math.min(G.GW - 1, Math.floor((x + r) / CELL));
    const gy0 = Math.max(0, Math.floor((y - r) / CELL)), gy1 = Math.min(G.GH - 1, Math.floor((y + r) / CELL));
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
      const i = gy * G.GW + gx;
      if (!G.blocked[i] && Math.hypot(gx * CELL + CELL / 2 - x, gy * CELL + CELL / 2 - y) <= r) cells.push(i);
    }
    return cells;
  }

  // An end of a route is a room ({ id }) or a free spot on the plan ({ x, y }).
  const isPoint = t => t.x != null;
  const endCells = (f, t, reach) => (isPoint(t) ? pointCells(f, t.x, t.y, reach) : roomCells(f, t.id, reach));

  function routeOnFloor(f, a, b) {
    const G = gridOf(f);
    for (const reach of REACH_STEPS) {
      const cells = astar(G, endCells(f, a, reach), endCells(f, b, reach));
      if (!cells) continue;
      const pts = smooth(G, cells); // quick line, only to compare candidate routes by length
      if (isPoint(a)) pts.unshift([a.x, a.y]);
      if (isPoint(b)) pts.push([b.x, b.y]);
      return { f, a, b, cells, length: polyLength(pts) };
    }
    return null;
  }

  // The line actually drawn for a floor piece, starting / ending exactly at a spot.
  function draw(s) {
    const G = gridOf(s.f), at = t => (isPoint(t) ? [t.x, t.y] : null);
    const pts = shape(shaperOf(s.f), s.cells.map(i => [(i % G.GW) * CELL + CELL / 2, ((i / G.GW) | 0) * CELL + CELL / 2]), at(s.a), at(s.b));
    return { pts, length: polyLength(pts) };
  }

  // A shaft (stair/elevator) connects floors lo..hi if every floor in between has a room with that `link`.
  function shafts(fa, fb, pref) {
    const [lo, hi] = [levelOf(fa), levelOf(fb)].sort((x, y) => x - y);
    const span = floors.slice(lo, hi + 1);
    if (span.some(f => !f.data)) return [];
    const byLink = f => Object.fromEntries(f.data.rooms.map((r, i) => [r, i]).filter(([r]) => r.link).map(([r, i]) => [r.link, { ...r, id: i }]));
    const maps = span.map(byLink), ma = byLink(fa), mb = byLink(fb);
    return Object.keys(ma)
      .filter(link => maps.every(m => m[link]))
      .filter(link => pref === 'any' || ma[link].kind === pref)
      .map(link => ({ link, kind: ma[link].kind, a: ma[link], b: mb[link] }));
  }

  function route(from, to, pref = 'any') {
    const fa = floorById(from.floor), fb = floorById(to.floor);
    if (fa === fb) {
      const s = routeOnFloor(fa, from, to);
      if (!s) return { error: 'no-path' };
      const d = draw(s);
      return { segments: [{ floor: fa.id, ...d }], transfer: null, length: d.length };
    }
    const cands = shafts(fa, fb, pref);
    if (!cands.length) return { error: 'no-shaft' };
    let best = null;
    for (const c of cands) { // walk to the shaft, ride it, walk from it; keep the shortest total walk
      const s1 = routeOnFloor(fa, from, c.a);
      if (!s1 || (best && s1.length >= best.length)) continue;
      const s2 = routeOnFloor(fb, c.b, to);
      if (!s2) continue;
      const length = s1.length + s2.length;
      if (!best || length < best.length) {
        best = { s1, s2, length, transfer: { link: c.link, kind: c.kind, a: { floor: fa.id, id: c.a.id }, b: { floor: fb.id, id: c.b.id } } };
      }
    }
    if (!best) return { error: 'no-path' };
    const d1 = draw(best.s1), d2 = draw(best.s2);
    return { segments: [{ floor: fa.id, ...d1 }, { floor: fb.id, ...d2 }], transfer: best.transfer, length: d1.length + d2.length };
  }

  return { route };
}

module.exports = { createRouter };
