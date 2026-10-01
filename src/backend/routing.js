// Indoor routing engine, ported from the browser prototype (building.html).
// Same algorithm: rasterize rooms onto a grid, open narrow gaps away, A* between room edges.
// Only change: polygons are rasterized in plain JS instead of an HTML canvas, so it runs in Node.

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

/**
 * floors: [{ id, data }] sorted bottom to top. `data` is the floor JSON, or null for floors without a map.
 * Returns { route(from, to, pref) }, where from/to are { floor, id } (room index) or { floor, x, y } (a spot), and
 * pref is "any" | "elevator" | "stair".
 * Result: { segments: [{ floor, pts, length }], transfer: { link, kind, a, b } | null, length } or { error }.
 */
function createRouter(floors) {
  const grids = new Map(); // floor id -> grid, built on first use
  const gridOf = f => { if (!grids.has(f.id)) grids.set(f.id, buildGrid(f.data)); return grids.get(f.id); };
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
      const pts = smooth(G, cells);
      if (isPoint(a)) pts.unshift([a.x, a.y]); // draw the line from the exact spot, not the grid cell
      if (isPoint(b)) pts.push([b.x, b.y]);
      return { pts, length: polyLength(pts) };
    }
    return null;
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
      return s ? { segments: [{ floor: fa.id, ...s }], transfer: null, length: s.length } : { error: 'no-path' };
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
        best = {
          segments: [{ floor: fa.id, ...s1 }, { floor: fb.id, ...s2 }],
          transfer: { link: c.link, kind: c.kind, a: { floor: fa.id, id: c.a.id }, b: { floor: fb.id, id: c.b.id } },
          length
        };
      }
    }
    return best || { error: 'no-path' };
  }

  return { route };
}

module.exports = { createRouter };
