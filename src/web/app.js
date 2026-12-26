// Lối Khám web client.
// Draws the floors (3D stack "Tất cả" or one 2D floor), asks the server for routes (/api/route),
// and renders the side panel (search, route, steps, turn-by-turn). No framework, no build step.
'use strict';

// ---------------------------------------------------------------- constants
const GAP = 1110;            // vertical distance between floors in the 3D stack (plan pixels)
const DUR = 550;            // 3D <-> 2D transition length, ms
const ISO = { tilt: 57, spin: -21 };
let DEFAULT_FROM = null, DEFAULT_TO = null;
// Heading-up camera during directions, like Google Maps: the route ahead points up the screen.
const FOLLOW = { tilt: 33, zoom: 2.7, dotY: 0.7, ms: 300 }; // tilt (deg), zoom x fit, dot height (0 top, 1 bottom), smoothing time

// ---------------------------------------------------------------- state
const S = {
  hospital: null, floors: [],
  view: 'all',              // 'all' = 3D stack, otherwise a floor id shown in 2D
  from: DEFAULT_FROM, to: DEFAULT_TO, pref: 'any',
  plan: null, steps: [], loading: false,
  sel: null,                // room tapped on the map: { floor, id }
  search: null,             // { field: 'from' | 'to', q }
  chat: false,              // the assistant chat fills the panel (assistant.js)
  nav: false, step: 0,
  follow: false,            // directions: camera follows the dot, heading-up. A pan stops it, "recenter" resumes
  followZoom: FOLLOW.zoom,  // follow zoom as a multiple of the floor fit (pinch changes it)
  course: null,             // last route direction under the dot (plan degrees), the camera turns to it
  lang: (() => { try { return localStorage.getItem('loi-kham.lang') === 'en' ? 'en' : 'vi'; } catch { return 'vi'; } })(),
  live: false,              // true once the user picked a place: from then on the doctor CRM sees them
  help: null,               // "I am lost" request: null | 'sending' | 'open' | 'coming' | 'done'
  ticket: (() => { try { return sessionStorage.ticket || ''; } catch { return ''; } })(), // queue number, the CRM shows it instead of the random id
  cam: null, fit: 1, anim: false, userMoved: false,
  iso: { ...ISO },
  pdr: null,                // PDR.tracker while directions run: moves the blue dot step by step
  heading: null,            // walking heading in plan degrees (0 = up), moves the dot; null = unknown
  facing: null,             // where the phone points, drawn as the cone; = heading except in RoNIN mode
  walked: { n: 0, m: 0 },   // steps and metres since directions started (shown to calibrate the knobs)
  voice: (() => { try { return localStorage.voiceOn !== '0'; } catch { return true; } })() // spoken cues + vibration
};
let PW = 1795, PH = 734;    // plan size, read from the data
let animTimer = 0, routeSeq = 0, overlayQueued = false;

const $ = id => document.getElementById(id);
const el = {
  panel: $('panel'), body: $('panel-body'), map: $('map'), overlay: $('overlay'),
  lines: $('overlay-lines'), items: $('overlay-items'), rail: $('rail'),
  empty: $('empty-card'), status: $('map-status'), lang: $('lang-btn'), hospital: $('hospital-name'),
  recenter: $('recenter-btn'), top: $('topbar'), canvas: $('gl-map')
};
const scene = TowerScene.create(el.canvas);
const inBuilding = TowerScene.indoor;

// ---------------------------------------------------------------- text helpers
const T = (vi, en) => (S.lang === 'vi' ? vi : en);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// sentence(), isShaft() and roomTitle() come from names.js, shared with crm.html.
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

const floorOf = id => S.floors.find(f => f.id === id);
const floorName = id => { const f = floorOf(id); return !f ? '' : inBuilding(f) ? T(f.name, f.name_en) : T('Sân ngoài trời','Courtyard'); };
const roomOf = t => { const f = t && floorOf(t.floor); return f && f.data ? f.data.rooms[t.id] : null; };
const roomName = r => (r ? roomTitle(r, S.lang) || T('Không tên', 'Unnamed') : '');

const roomIcon = r => (r && r.kind === 'elevator' ? 'elevator' : r && r.kind === 'stair' ? 'stairs' : 'meeting_room');
// A target is a room { floor, id } or a spot the user tapped in a corridor { floor, x, y } (plan pixels).
const isPoint = t => !!t && t.x != null;
const sameTarget = (a, b) => a && b && a.floor === b.floor && a.id === b.id && a.x === b.x && a.y === b.y;
const targetArg = t => (isPoint(t) ? `${t.floor}@${t.x},${t.y}` : `${t.floor}:${t.id}`);
function edgeDist(poly, x, y) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i], dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
function insidePolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Closest named room to a spot, so a spot can be described as "near X". Returns a room target.
function nearestRoom(t) {
  const f = floorOf(t.floor);
  let best = null, bd = Infinity;
  if (f && f.data) f.data.rooms.forEach((r, i) => {
    if (!r.name || /^\d+$/.test(r.name)) return;
    const d = edgeDist(r.polygon, t.x, t.y);
    if (d < bd) { bd = d; best = { floor: t.floor, id: i }; }
  });
  return best;
}
const placeName = t => (isPoint(t) ? T('Gần ', 'Near ') + roomName(roomOf(nearestRoom(t))) : roomName(roomOf(t)));
const onRoute = id => !!(S.plan && !S.plan.error && S.plan.segments.some(s => s.floor === id));
const bbox = poly => {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const center = poly => { const [a, b, c, d] = bbox(poly); return [(a + c) / 2, (b + d) / 2]; };
const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

// ---------------------------------------------------------------- API
async function api(url) {
  const r = await fetch(url);
  if (!r.ok && r.status !== 400) throw new Error('HTTP ' + r.status);
  return r.json();
}

function languageChrome() {
  document.documentElement.lang = S.lang;
  document.title = 'Lối Khám · ' + T('Bản đồ bệnh viện', 'Hospital map');
  el.lang.textContent = S.lang.toUpperCase();
  el.lang.title = T('Chuyển sang tiếng Anh', 'Switch to Vietnamese');
  el.lang.setAttribute('aria-label', el.lang.title);
  for (const [action, label] of [
    ['toggle-sheet', T('Thu gọn / mở rộng', 'Collapse or expand')],
    ['chat', T('Trợ lý', 'Assistant')],
    ['recenter', T('Căn giữa', 'Recenter')],
    ['ar-close', T('Đóng camera', 'Close camera')]
  ]) document.querySelector('[data-action="' + action + '"]').setAttribute('aria-label', label);
  if (!el.status.hidden) el.status.textContent = S.floors.length ? '' :
    T('Đang tải sơ đồ…', 'Loading map…');
}

function compactLanguageButton() {
  return `<button class="icon-btn lang-btn compact-lang" data-action="lang" aria-label="${esc(el.lang.title)}">${S.lang.toUpperCase()}</button>`;
}

async function loadFloors() {
  languageChrome();
  try {
    const res = await api(API_BASE + '/api/floors');
    S.hospital = res.hospital;
    S.from = DEFAULT_FROM = res.hospital.from;
    S.to = DEFAULT_TO = res.hospital.to;
    initPositioning(res.positioning);
    S.floors = res.floors.sort((a, b) => a.level - b.level);
    const first = S.floors.find(f => f.data);
    if (first) { PW = first.data.width; PH = first.data.height; }
    el.status.hidden = true;
    scene.setFloors(S.floors.map(f => ({ id: f.id, data: f.data, frame: frameOf(f) })), PW, PH);
    renderAll();
    go('all', false);
    updateRoute(false);
  } catch (e) {
    el.status.textContent = T('Không tải được dữ liệu bản đồ: ', 'Could not load map: ') + e.message;
  }
}

// keepNav: directions stay on screen while the new route loads (off-route reroute from the blue dot).
async function updateRoute(focus = true, keepNav = false) {
  const seq = ++routeSeq;
  if (!keepNav) { S.plan = null; S.steps = []; S.nav = false; }
  if (!S.from || !S.to) { S.loading = false; renderAll(); return; }
  S.loading = true;
  renderAll();
  try {
    const q = new URLSearchParams({ from: targetArg(S.from), to: targetArg(S.to), pref: S.pref });
    const plan = await api(API_BASE + '/api/route?' + q);
    if (seq !== routeSeq) return; // a newer request replaced this one
    S.plan = TowerScene.displayedRoute(plan,S.hospital.revision);
  } catch (e) {
    if (seq !== routeSeq) return;
    S.plan = { error: 'network' };
  }
  S.loading = false;
  S.steps = buildSteps();
  if (keepNav) { S.nav = !S.plan.error; S.step = 0; if (S.nav) pdrStart('rerouted'); }
  renderAll();
  if (focus && S.plan && !S.plan.error && !keepNav)
    go(S.plan.transfer ? 'all' : S.plan.segments[0].floor);
}

// Route from the server -> 1 step (same floor) or 3 steps (walk, change floor, walk).
function buildSteps() {
  const p = S.plan;
  if (!p || p.error) return [];
  const m = v => v + ' m';
  const dest = placeName(S.to);
  const walk = T('Đi tới ', 'Walk to ');
  if (!p.transfer) {
    const s = p.segments[0];
    return [{ kind: 'dest', icon: 'flag', title: walk + dest, sub: `${floorName(s.floor)} · ${m(s.meters)}`, view: s.floor, meters: s.meters }];
  }
  const [s1, s2] = p.segments;
  const shaft = roomName(roomOf(p.transfer.a));
  const up = floorOf(s2.floor).level > floorOf(s1.floor).level;
  return [
    { kind: 'walk', icon: p.transfer.kind==='stair'?'stairs':'elevator', title: T('Đến ','Go to ') + shaft, sub: (up?T('Đi lên ','Go up to '):T('Đi xuống ','Go down to '))+floorName(s2.floor).toLocaleLowerCase(S.lang), view: s1.floor, meters: s1.meters },
    {
      kind: 'shaft', icon: p.transfer.kind === 'elevator' ? 'elevator' : 'stairs',
      title: (up ? T('Lên ', 'Go up to ') : T('Xuống ', 'Go down to ')) + floorName(s2.floor),
      sub: T('Bằng ', 'Via ') + shaft, view: s1.floor, meters: 0, transfer: true // the shaft on the floor the user stands on
    },
    { kind: 'dest', icon: 'flag', title: walk + dest, sub: `${floorName(s2.floor)} · ${m(s2.meters)}`, view: s2.floor, meters: s2.meters }
  ];
}

function remainingMinutes(fromStep) {
  if (!fromStep && S.plan?.minutes) return S.plan.minutes;
  const a = S.plan && S.plan.assumptions;
  if (!a) return 1;
  const rest = S.steps.slice(fromStep);
  const sec = rest.reduce((s, x) => s + x.meters, 0) / a.walkSpeedMps + rest.filter(x => x.transfer).length * a.floorChangeSec;
  return Math.max(1, Math.ceil(sec / 60));
}

// ---------------------------------------------------------------- camera
// One orthographic camera for both views. 3D: tilted + spun stack. 2D: tilt 0, plan rotated 90°
// on portrait screens so the wide plan fills a phone. Switching views animates every field.
function zOf(i, view) {
  if(!inBuilding(S.floors[i]) || (view!=='all' && !inBuilding(floorOf(view))))return 0;
  if(view!=='all')return (i-S.floors.findIndex(f=>f.id===view))*GAP;
  const indoor = S.floors.filter(inBuilding);
  return (indoor.indexOf(S.floors[i])-(indoor.length-1)/2)*GAP;
}
function proj1(x, y, z, tilt, spin) {
  const a = spin * Math.PI / 180, t = tilt * Math.PI / 180, qx = x - PW / 2, qy = PH / 2 - y;
  const rx = qx * Math.cos(a) - qy * Math.sin(a), ry = qx * Math.sin(a) + qy * Math.cos(a);
  return [rx, ry * Math.cos(t) - z * Math.sin(t)];
}
function mapSize() { return { w: el.map.clientWidth, h: el.map.clientHeight }; }
function project(p, z, cam = S.cam) {
  const { w, h } = mapSize(), [vx, vy] = proj1(p[0], p[1], z, cam.tilt, cam.spin);
  return [w / 2 + cam.tx + cam.s * vx, h / 2 + cam.ty + cam.s * vy];
}
function insets() {
  const bottom = isMobile() && !el.panel.classList.contains('full') ? el.panel.offsetHeight + 12 : 20;
  return { top: S.nav ? 98 : 42 + topHeight(), bottom, left: 16, right: isMobile() ? 52 : 74 };
}
// Phones: the From / To bar floats over the top of the map; the map chrome and the camera start below it.
const topHeight = () => (isMobile() && !el.top.hidden ? el.top.offsetHeight + 8 : 0);
// CSS sizes for the map chrome: below the top bar, above the bottom sheet (the floor rail scrolls if short)
function setChromeVars() {
  const root = document.documentElement.style;
  root.setProperty('--top-h', `${topHeight()}px`);
  root.setProperty('--sheet-h', `${isMobile() && !el.panel.classList.contains('full') ? el.panel.offsetHeight : 0}px`);
}
const frameOf = f => (f && f.data ? f.data.frame : [60, 40, PW - 60, PH - 40]);
const corners = fr => [[fr[0], fr[1]], [fr[2], fr[1]], [fr[2], fr[3]], [fr[0], fr[3]]];

function camFor(view) {
  const { w, h } = mapSize(), ins = insets(), pts = [];
  let tilt, spin;
  if (view === 'all') {
    tilt = S.iso.tilt; spin = S.iso.spin;
    S.floors.forEach((f, i) => inBuilding(f) && corners(frameOf(f)).forEach(p => pts.push(proj1(p[0], p[1], zOf(i, 'all'), tilt, spin))));
  } else {
    tilt = 40; spin = h>w ? -60 : -10;
    corners(frameOf(floorOf(view))).forEach(p => pts.push(proj1(p[0], p[1], 0, tilt, spin)));
  }
  const segment = S.plan?.segments?.find(s=>s.floor===view);
  if (segment && (isMobile() || S.nav || S.chat)) {
    const line = segment.pts, a=line[0], b=line.at(-1);
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const portrait = w < h;
    tilt = 33;
    spin = Math.abs(dx)>=Math.abs(dy) ? (dx>0?-61:119) : (dy>0?28:-152);
    if (!portrait && !S.chat) spin=dx>=0?-12:168;
    if (S.chat && Chat.log.at(-1)?.action?.pendingReview && line.length>1) {
      const [u,v]=proj1(...b,0,tilt,-61),s=Math.min(w/620,1.55);
      return {s,tilt,spin:-61,tx:-s*u,ty:(h-ins.bottom)*.75-h/2-s*v};
    }
    if (S.chat && S.to?.floor===view && line.length>1) {
      const tail=line.at(-2);
      spin=Math.atan2(tail[1]-b[1], b[0]-tail[0])*180/Math.PI-62;
      const s=Math.min(w/440, (h-ins.bottom)/300, 2.3);
      const [u,v]=proj1(...b,0,tilt,spin);
      return {s,tilt,spin,tx:w*.096-s*u,ty:(h-ins.bottom)*.58-h/2-s*v};
    }
    pts.length=0;
    for (const [x,y] of line)pts.push(proj1(x,y,0,tilt,spin));
    ins.top+=isMobile()?128:75; ins.bottom+=50; ins.left+=34; ins.right+=20;
  }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
  const aw = Math.max(1, w - ins.left - ins.right), ah = Math.max(1, h - ins.top - ins.bottom);
  const s = Math.min(2.1,aw / Math.max(1,bx1-bx0), ah / Math.max(1,by1-by0));
  const cx = ins.left + aw / 2, cy = ins.top + ah / 2;
  return { s, tilt, spin, tx: cx - w / 2 - s * (bx0 + bx1) / 2, ty: cy - h / 2 - s * (by0 + by1) / 2 };
}

function go(view, animate = true) {
  if (!S.floors.length) return;
  S.view = view;
  S.cam = camFor(view);
  S.fit = S.cam.s;
  if (isMobile() && S.nav) S.followZoom = 1.25;
  S.userMoved = false;
  S.anim = animate;
  clearTimeout(animTimer);
  applyCamera();
  renderChrome();
  if (animate) animTimer = setTimeout(() => { S.anim = false; applyCamera(); }, DUR + 60);
}

// ---------------------------------------------------------------- follow camera (directions)
// While directions run on a 2D floor, the camera eases toward: zoomed in, tilted, spun so the route piece
// under the dot points up, and the dot low on the screen so more of the way ahead shows. Spin, zoom and tilt
// ease; the dot slides from where it is on screen to its anchor, so nothing jumps.
const following = () => S.nav && S.follow && S.view !== 'all';

function followTarget() {
  if (S.walked.n === 0) return null;
  if (!following() || S.anim || !S.pdr || !S.cam) return null;
  const me = userPos();
  if (!me || me.floor !== S.view) return null;
  const course = S.pdr.courseHeading();
  if (course != null) S.course = course; // off the route or at a shaft: keep the last direction
  if (S.course == null) return null;
  const { w, h } = mapSize(), ins = insets();
  return {
    pos: me.pos, s: S.fit * S.followZoom, tilt: FOLLOW.tilt, spin: S.course - 180,
    anchor: [ins.left + (w - ins.left - ins.right) / 2, ins.top + (h - ins.top - ins.bottom) * FOLLOW.dotY]
  };
}

let followLast = 0;
function followStep(now) {
  const dt = Math.min(100, now - (followLast || now));
  followLast = now;
  const g = followTarget();
  if (g) {
    const c = S.cam, k = 1 - Math.exp(-dt / FOLLOW.ms), { w, h } = mapSize();
    const from = project(g.pos, 0, c);
    const s = c.s + (g.s - c.s) * k, tilt = c.tilt + (g.tilt - c.tilt) * k, spin = c.spin + PDR.wrap(g.spin - c.spin) * k;
    const to = [from[0] + (g.anchor[0] - from[0]) * k, from[1] + (g.anchor[1] - from[1]) * k];
    const [vx, vy] = proj1(g.pos[0], g.pos[1], 0, tilt, spin);
    const next = { s, tilt, spin, tx: to[0] - w / 2 - s * vx, ty: to[1] - h / 2 - s * vy };
    const still = Math.abs(next.s - c.s) < c.s * 1e-4 && Math.abs(next.tilt - c.tilt) < 0.02 && Math.abs(PDR.wrap(next.spin - c.spin)) < 0.02
      && Math.abs(next.tx - c.tx) < 0.2 && Math.abs(next.ty - c.ty) < 0.2;
    if (!still) { S.cam = next; applyCamera(); }
  }
}
function followTick(now) { followStep(now); requestAnimationFrame(followTick); }
requestAnimationFrame(followTick);
// fallback: rAF is paused in background tabs/iframes (same reason as queueOverlay)
setInterval(() => { if (performance.now() - followLast > 200) followStep(performance.now()); }, 100);

function setCam(cam) {
  S.cam = cam;
  if (S.view === 'all') S.iso = { tilt: cam.tilt, spin: cam.spin };
  S.userMoved = true;
  S.anim = false;
  clearTimeout(animTimer);
  applyCamera();
}

function zoomAbout(cam, factor, P) {
  const { w, h } = mapSize();
  const s = Math.max(S.fit * 0.6, Math.min(S.fit * 7, cam.s * factor)), r = s / cam.s;
  return { ...cam, s, tx: P[0] - w / 2 - r * (P[0] - w / 2 - cam.tx), ty: P[1] - h / 2 - r * (P[1] - h / 2 - cam.ty) };
}

function drawFloors() { glRoute(); glRequest(); }
function applyCamera() { if (S.cam) glCamera(); }

// Render only when the view or route changes.
const glView = { shown: null, tween: null, plan: undefined, raf: 0 };
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
const glTarget = () => ({
  cam: S.cam,
  z: S.floors.map((f, i) => zOf(i, S.view)),
  a: S.floors.map(f => ((S.view === 'all' ? inBuilding(f) : S.view === f.id) ? 1 : 0))
});
function glCamera() {
  if (!S.anim) glView.tween = null;
  if (S.anim && glView.shown) glView.tween = { ...glView.shown, t0: performance.now() };
  el.overlay.classList.toggle('hidden', S.anim);
  glRequest();
  queueOverlay();
}
function glRequest() { if (!glView.raf) glView.raf = requestAnimationFrame(glFrame); }
function glFrame(now) {
  glView.raf = 0;
  if (!S.cam) return;
  const to = glTarget(), tw = glView.tween;
  let cur = to;
  if (tw) {
    const k = Math.min(1, (now - tw.t0) / DUR), e = easeInOut(k), L = (a, b) => (a == null ? b : a + (b - a) * e);
    cur = {
      cam: Object.fromEntries(Object.keys(to.cam).map(n => [n, L(tw.cam[n], to.cam[n])])),
      z: to.z.map((z, i) => L(tw.z[i], z)), a: to.a.map((a, i) => L(tw.a[i], a))
    };
    if (k >= 1) glView.tween = null;
  }
  glView.shown = cur;
  const { w, h } = mapSize(), id = (t, f) => (t && !isPoint(t) && t.floor === f ? t.id : -9);
  scene.render(cur.cam, S.floors.map((f, i) => ({
    z: cur.z[i], alpha: cur.a[i], onRoute: S.view === 'all' && onRoute(f.id), hl: [id(S.sel, f.id), id(S.to, f.id), id(S.from, f.id)]
  })), { w, h, raise: 1.6, xray: S.view !== 'all' });
  if (glView.tween) glRequest();
}
// The route geometry is rebuilt only when the route itself changes.
function glRoute() {
  if (glView.plan === S.plan) return;
  glView.plan = S.plan;
  const p = S.plan;
  if (!p || p.error) return scene.setRoute(null);
  scene.setRoute(p);
}

// ---------------------------------------------------------------- overlay (labels, pins, floor tags)
function queueOverlay() {
  if (overlayQueued) return;
  overlayQueued = true;
  const run = () => { if (!overlayQueued) return; overlayQueued = false; renderOverlay(); };
  requestAnimationFrame(run);
  setTimeout(run, 50); // fallback: rAF is paused in background tabs/iframes
}

function renderOverlay() {
  const cam = S.cam;
  if (!cam || S.anim) { patchItems([]); el.lines.innerHTML = ''; return; }
  const { w, h } = mapSize(), is3d = S.view === 'all';
  el.overlay.classList.toggle('stack',is3d);
  const zf = id => zOf(S.floors.findIndex(f => f.id === id), S.view);
  const P = (p, z) => project(p, z);
  const items = [], lines = []; // items: [html without position, left px, top px]
  const zRoom = floorOf(S.view)?.data?.relief ? 0 : scene?.ROOM_H || 0;

  if (is3d) {
    // floor tags at the left-most corner of each plate
    for (const f of S.floors.filter(inBuilding)) {
      const lm = corners(frameOf(f)).map(p => P(p, zf(f.id))).reduce((a, b) => (a[0] < b[0] ? a : b));
      const cls = ['floor-tag', onRoute(f.id) ? 'on-route' : '', f.data ? '' : 'todo'].join(' ');
      const text = f.data?.relief ? floorName(f.id) : f.data ? T(`${f.data.rooms.length} phòng`, `${f.data.rooms.length} rooms`) : T('Chưa có sơ đồ', 'No map yet');
      items.push([`<div class="${cls}" data-floor="${f.id}"><i>${esc(f.short || f.level)}</i>${esc(text)}</div>`, Math.max(8, lm[0] - 4), lm[1] - 10]);
    }
    // The courtyard has no surveyed registration. Join matching shafts, independent of array order.
    const shafts=new Map();
    for(const f of S.floors.filter(inBuilding))for(const room of f.data.rooms.filter(r=>r.link)){
      const end=P(room.center,zf(f.id)), start=shafts.get(room.link);
      shafts.set(room.link,end);
      if(!start)continue;
      const active=S.plan?.transfer?.link===room.link;
      const xy=`x1="${start[0]}" y1="${start[1]}" x2="${end[0]}" y2="${end[1]}"`;
      lines.push(`<g class="shaft-bridge" stroke-linecap="round">
        <line ${xy} stroke="#096de82b" stroke-width="23"/>
        <line ${xy} stroke="white" stroke-width="11"/>
        <line ${xy} stroke="${active?'#106de8':'#6694b7'}" stroke-width="6" stroke-dasharray="9 8"/>
      </g>`);
      items.push([`<div class="bridge-caption">${esc(roomName(room))}<small>${T('Nối tầng suy luận','Inferred link')}</small></div>`,(start[0]+end[0])/2,(start[1]+end[1])/2]);
    }
  }

  const p = S.plan, visible = id => is3d ? inBuilding(floorOf(id)) : S.view === id;
  if (p && !p.error) {
    const s0 = p.segments[0], sl = p.segments[p.segments.length - 1];
    if (p.transfer) {
      const ra = roomOf(p.transfer.a), rb = roomOf(p.transfer.b);
      const a = P(center(ra.polygon), zf(s0.floor)), b = P(center(rb.polygon), zf(sl.floor));
      if (visible(s0.floor) && !(S.nav&&S.step===1)) items.push([`<div class="pin-shaft"><svg viewBox="0 0 24 24"><path d="M3 20H9V14H15V8H21V3" stroke="white" stroke-width="3" fill="none" stroke-linejoin="round"/></svg></div>`, a[0], a[1]]);
      if (visible(sl.floor) && !(S.nav&&S.step===2)) items.push([`<div class="pin-shaft"><svg viewBox="0 0 24 24"><path d="M3 20H9V14H15V8H21V3" stroke="white" stroke-width="3" fill="none" stroke-linejoin="round"/></svg></div>`, b[0], b[1]]);
    }
    if (visible(sl.floor)) { const q = P(sl.pts[sl.pts.length - 1], zf(sl.floor)); items.push(['<div class="map-destination"></div>', q[0], q[1]]); }
  }
  const me = userPos(); // the one blue dot, with a heading cone when the heading is known
  if (me && visible(me.floor)) {
    const z = zf(me.floor), c = P(me.pos, z);
    if (S.facing != null) {
      // project a point 30 px ahead on the plan, so the cone follows the plan's rotation on screen (phone, 3D)
      const hr = S.facing * Math.PI / 180, q = P([me.pos[0] + 30 * Math.sin(hr), me.pos[1] - 30 * Math.cos(hr)], z);
      const a = Math.atan2(q[0] - c[0], c[1] - q[1]), r = 48, half = 32 * Math.PI / 180;
      const at = t => `${c[0] + r * Math.sin(t)},${c[1] - r * Math.cos(t)}`;
      lines.push(`<defs><radialGradient id="cone-g" gradientUnits="userSpaceOnUse" cx="${c[0]}" cy="${c[1]}" r="${r}"><stop offset="0" stop-color="#1a73e8" stop-opacity=".5"></stop><stop offset="1" stop-color="#1a73e8" stop-opacity="0"></stop></radialGradient></defs>
        <path d="M${c[0]},${c[1]} L${at(a - half)} A${r},${r} 0 0 1 ${at(a + half)} Z" fill="url(#cone-g)"></path>`);
    }
    items.push(['<div class="pin-me"></div>', c[0], c[1]]);
  }
  if (isPoint(S.sel) && visible(S.sel.floor)) {
    const q = P([S.sel.x, S.sel.y], zf(S.sel.floor)); items.push(['<span class="ms fill pin-end" style="color:var(--blue)">location_on</span>', q[0], q[1]]);
  }

  if (!is3d && floorOf(S.view)?.data?.relief) {
    const f = floorOf(S.view);
    const priority = new Map();
    if (S.to?.floor===f.id) priority.set(S.to.id,'destination');
    if (!S.nav && S.from?.floor===f.id) priority.set(S.from.id,'origin');
    if (p?.transfer)for(const t of [p.transfer.a,p.transfer.b])if(t.floor===f.id)priority.set(t.id,'stairs');
    if (S.sel?.floor===f.id) priority.set(S.sel.id,'origin');
    const occupied=items.map(([,x,y])=>[x,y,32,42]);
    const review=Chat.log.at(-1)?.action?.pendingReview;
    if(isMobile() && S.nav)occupied.push([w/2,54,w,112],[w/2,h-80,w,160]);
    if(isMobile() && S.nav && f.id==='g1'){
      const tags={'g-bo':[null,-78],'g-cho-a':['Sảnh chờ',-40],'g-tiep':['Tiếp nhận',45],'g-day18':['Dãy khám',-38]};
      for(const r of f.data.rooms.filter(r=>tags[r.zoneId])){
        const [x,y]=P(r.zoneId==='g-tiep'?[1272,467]:r.center,0);
        const [title,dy]=tags[r.zoneId];
        if(x<40||x>w-40||y+dy<125||y+dy>h-185)continue;
        const tag={id:r.id,label:title&&S.lang==='vi'&&r.name.startsWith(title.split(' ')[0])?title:roomName(r),dy,tone:isShaft(r)?'stairs':''};
        items.push([landmarkTag(tag,esc),x,y+dy]);
      }
    }else{
      if(!inBuilding(f)){
        const header=el.map.querySelector(".area-header").getBoundingClientRect();
        const top=header.bottom-el.map.getBoundingClientRect().top;
        occupied.push([w/2,top/2,w,top]);
        // Keep the second surveyed patch identifiable, even at the overview scale.
        const crossing=f.data.rooms.find(r=>r.zoneId==='bang');
        if(crossing&&!priority.has(crossing.id))priority.set(crossing.id,'outside');
      }
      const points=landmarks(f,q=>P(q,0),w,h,priority,occupied,S.lang);
      for(const pt of points.filter(t=>!S.chat||(review?t.tone==='stairs'||f.data.rooms[t.id].zoneId==='g-cho-a':t.tone==='destination')).slice(0,isMobile()?5:11)){
        if(S.chat&&pt.tone==='destination'&&Chat.log.at(-1)?.action?.alias)pt.label=Chat.log.at(-1).action.alias;
        items.push([landmarkTag(pt,esc),pt.x,pt.y]);
      }
    }
  } else if (!is3d) {
    const f = floorOf(S.view);
    if (f && f.data) {
      // font grows a little with zoom; a label is drawn only if it fits inside its room
      const fs = Math.max(10, Math.min(14, Math.round(10 + (cam.s / S.fit - 1) * 2.2)));
      const box = (x0, y0, x1, y1, z = 0) => {
        const c = corners([x0, y0, x1, y1]).map(q => P(q, z)), xs = c.map(q => q[0]), ys = c.map(q => q[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      };
      const put = (text, cx, cy, bw, bh, color, area) => {
        if (bw < 26 || bh < fs + 2 || cx < -40 || cy < -40 || cx > w + 40 || cy > h + 40) return;
        const lh = fs * 1.15, maxLines = Math.min(3, Math.floor((bh - 2) / lh)), cw = fs * (area ? 0.62 : 0.55);
        let n = 1, cur = 0;
        for (const word of text.split(' ')) {
          const L = word.length * cw;
          if (L > bw - 4) return;               // never break inside a word: hide instead
          if (cur && cur + cw + L > bw - 4) { n++; cur = L; } else cur += (cur ? cw : 0) + L;
        }
        if (n > maxLines) return;
        items.push([`<div class="lbl${area ? ' area' : ''}" style="width:${bw - 4}px;font-size:${area ? fs - 1 : fs}px;line-height:${lh}px${area ? '' : ';color:' + esc(color)}">${esc(text)}</div>`, cx, cy]);
      };
      for (const r of f.data.rooms) {
        if (!r.name) continue;
        const b = box(...bbox(r.polygon), zRoom);
        const c = r.label_at ? P(r.label_at, zRoom) : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        const bw = r.label_at ? 2 * Math.min(c[0] - b[0], b[2] - c[0]) : b[2] - b[0];
        const bh = r.label_at ? 2 * Math.min(c[1] - b[1], b[3] - c[1]) : b[3] - b[1];
        put(roomName(r), c[0], c[1], bw, bh, r.text_color || '#1f1f1f', false);
      }
      for (const a of f.data.labels || []) {
        const b = box(a.at[0] - a.w / 2, a.at[1] - a.h / 2, a.at[0] + a.w / 2, a.at[1] + a.h / 2), c = P(a.at, 0);
        put(sentence(S.lang === 'en' && a.name_en ? a.name_en : a.name), c[0], c[1], b[2] - b[0], b[3] - b[1], '', true);
      }
    }
  }
  el.lines.innerHTML = lines.join('');
  patchItems(items);
}

// Overlay items keep their DOM node while their content is unchanged; a camera move then only sets
// left/top instead of re-parsing every label (the follow camera moves every frame).
const itemNodes = new Map(); // html -> node
function patchItems(items) {
  const keep = new Set();
  for (const [html, x, y] of items) {
    let n = itemNodes.get(html);
    if (!n || keep.has(n)) {
      const t = document.createElement('template');
      t.innerHTML = html;
      n = t.content.firstElementChild;
      if (!itemNodes.has(html)) itemNodes.set(html, n);
      el.items.appendChild(n);
    }
    keep.add(n);
    n.style.left = x + 'px';
    n.style.top = y + 'px';
  }
  for (const [html, n] of itemNodes) if (!keep.has(n)) { n.remove(); itemNodes.delete(html); }
  for (const n of [...el.items.children]) if (!keep.has(n)) n.remove(); // duplicates of one html
}

// ---------------------------------------------------------------- map chrome (rail, empty card)
// The two surveys have no shared origin. Each preview fits its own frame.
function renderArea(view) {
  const outdoor = S.floors.find(f=>!inBuilding(f));
  const outside = !!outdoor && view===outdoor.id;
  const indoorFloors=S.floors.filter(inBuilding).reverse();
  const badge=$('floor-badge'), switcher=$('area-switch');
  el.map.classList.toggle('outdoors',outside);
  const routeArea=S.plan?.segments?.[0]?.floor;
  document.body.classList.toggle('other-area',!!routeArea && inBuilding(floorOf(routeArea))===outside);
  el.rail.hidden=outside;
  const heading=outside?floorName(view):view==='all'?T('Tháp B · Trong nhà','Tower B · Indoors'):floorName(view);
  const detail=outside?T('Chưa khảo sát lối vào tháp','Entrance not surveyed'):
    view==='all'?indoorFloors.map(f=>floorName(f.id)).join(' · '):T('Trong nhà','Indoors');
  badge.innerHTML=`<span class="ms" aria-hidden="true">${outside?'park':'apartment'}</span><div><b>${esc(heading)}</b><small>${esc(detail)}</small></div>`;
  const preview=outside?indoorFloors[0]:outdoor;
  switcher.hidden=!preview;
  if(!preview)return;
  switcher.dataset.arg=outside?'all':preview.id;
  const [x,y,u,v]=preview.data.frame;
  const title=outside?T('Tháp B · 3D','Tower B · 3D'):floorName(preview.id);
  const label=document.body.classList.contains('other-area')?T('Xem lại tuyến','Show route'):
    outside?T('Về trong nhà','Show indoors'):T('Mở bản đồ sân','Open courtyard');
  switcher.setAttribute('aria-label',label+' · '+title);
  switcher.innerHTML=`<svg viewBox="${x} ${y} ${u-x} ${v-y}" aria-hidden="true">
    ${preview.data.rooms.map(r=>`<polygon points="${r.polygon.map(([px,py])=>[px,y+v-py]).join(' ')}"/>`).join('')}
    </svg><div><b><span class="ms" aria-hidden="true">${outside?'apartment':'park'}</span>${esc(title)}</b><small>${esc(label)}</small></div><span class="ms" aria-hidden="true">chevron_right</span>`;
}
function renderChrome() {
  const v = S.view;
  renderArea(v);
  const btn = (key, inner, cls, label) => `<button class="${cls}" data-action="view" data-arg="${key}" aria-label="${esc(label)}">${inner}</button>`;
  el.rail.innerHTML = [btn('all', '<span class="ms">view_in_ar</span>', v === 'all' ? 'on' : '', T('Trong nhà (3D)', 'Indoor floors (3D)'))]
    .concat(S.floors.filter(inBuilding).reverse().map(f => btn(f.id,
      `${esc(f.short || f.level)}${onRoute(f.id) ? '<span class="dot"></span>' : ''}`,
      [v === f.id ? 'on' : '', f.data ? '' : 'dim'].join(' '), floorName(f.id))))
    .join('');

  const cur = floorOf(v);
  // directions with the camera let go: the recenter button turns blue and means "follow me again"
  const resume = S.nav && !S.follow && v !== 'all';
  el.recenter.classList.toggle('resume', resume);
  el.recenter.innerHTML = `<span class="ms${resume ? ' fill' : ''}">${resume ? 'navigation' : 'center_focus_strong'}</span>`;
  el.recenter.setAttribute('aria-label', resume ? T('Về giữa', 'Re-center') : T('Căn giữa', 'Center'));

  const empty = cur && !cur.data;
  el.empty.hidden = !empty;
  if (empty) {
    el.empty.innerHTML = `<span class="ms">construction</span>
      <b>${esc(T(`${floorName(v)} chưa có sơ đồ`, `${floorName(v)} has no map yet`))}</b>
      <span>${esc(T('Dữ liệu tầng này đang được cập nhật.', 'This floor is still being mapped.'))}</span>
      <button class="btn" data-action="view" data-arg="all">${esc(T('Xem tất cả tầng', 'View all floors'))}</button>`;
  }
}

// ---------------------------------------------------------------- panel
function renderPanel() {
  document.getElementById('demo-flag').textContent = T('Mô phỏng', 'Demo');
  el.hospital.textContent = S.hospital ? T(S.hospital.name, S.hospital.name_en) : '';
  document.body.classList.toggle('guiding', S.nav && !S.chat && !S.search);
  el.panel.classList.toggle('full', !!S.search);
  el.panel.classList.toggle('chatting', !!S.chat);
  el.top.hidden = !!S.search || S.nav || S.chat;
  if (!el.top.hidden) el.top.innerHTML = routeFormHtml();
  setChromeVars();
  if (S.search) return renderSearch();
  if (S.chat) { renderChat(); return liveSync(); } // chat can send the help request: keep the live link

  const html = [];
  if (S.sel) html.push(roomCardHtml());
  if (S.nav) html.push(navHtml());
  else {
    if (S.to) html.push(routeHtml());
    else html.push(idleHtml());
  }
  if (S.from) html.push(helpHtml());
  el.body.innerHTML = html.join('');
  liveSync();
}

function helpHtml() {
  const msg = {
    sending: T('Đang gửi yêu cầu hỗ trợ…', 'Sending your request…'),
    open: T('Đã gửi yêu cầu. Nhân viên sẽ tới chỗ bạn.', 'Request sent. Staff will come to you.'),
    coming: T('Nhân viên đang tới hỗ trợ bạn.', 'A staff member is on the way.'),
    done: T('Yêu cầu hỗ trợ đã xong.', 'Your help request is closed.')
  }[S.help];
  const ticket = `<label class="ticket-row">${esc(T('Số thứ tự khám', 'Queue number'))}
    <input id="ticket-input" inputmode="numeric" maxlength="6" placeholder="${esc(T('VD: 25', 'e.g. 25'))}" value="${esc(S.ticket)}"></label>`;
  const row = msg ? `<div class="help-row"><span class="ms">support_agent</span><div>${esc(msg)}</div></div>` : '';
  if (S.help && S.help !== 'done') return ticket + row;
  return ticket + row + `<button class="btn btn-danger" data-action="help"><span class="ms md">sos</span>${esc(T('Tôi bị lạc', 'I am lost'))}</button>`;
}

function idleHtml() {
  return `<div class="hint">${esc(T('Chọn điểm đến ở ô phía trên. Hoặc mở một tầng, chạm vào phòng hoặc chỗ bạn đang đứng trên bản đồ.',
    'Pick a destination in the box above. Or open a floor and tap a room or the spot where you stand.'))}</div>
    <button class="chat-promo" data-action="chat"><span class="chat-avatar"><span class="ms">assistant_navigation</span></span>
      <span><b>${esc(T('Hỏi trợ lý', 'Ask the assistant'))}</b><small>${esc(T('“Chỗ chụp X-quang ở đâu?”', '“Where is the X-ray room?”'))}</small></span><span class="ms chat-promo-mic">mic</span></button>`;
}

// Elevator / stairs choice. Desktop: under From / To. Phones: in the bottom sheet, to keep the top bar short.
function prefChipsHtml() {
  const prefs = [['any', T('Nhanh nhất', 'Fastest'), 'bolt'], ['elevator', T('Chỉ thang máy', 'Elevator only'), 'accessible'], ['stair', T('Chỉ thang bộ', 'Stairs only'), 'stairs']];
  return `<div class="chips">${prefs.map(([k, label, icon]) => `<button class="chip${S.pref === k ? ' on' : ''}" data-action="pref" data-arg="${k}"><span class="ms sm">${icon}</span>${esc(label)}</button>`).join('')}</div>`;
}

// From / To fields, swap and close.
function routeFormHtml() {
  const field = (key, label, t, empty) => `<button class="route-field" data-action="search" data-arg="${key}">
      <small>${esc(label)}${t ? ' · ' + esc(floorName(t.floor)) : ''}</small>
      <span class="${t ? '' : 'placeholder'}">${esc(t ? placeName(t) : empty)}</span></button>`;
  return `<div class="route-card">
      <div class="route-rail"><div class="dot-start"></div><div class="dash"></div><span class="ms fill sm">location_on</span></div>
      <div class="route-fields">${field('from', T('Từ', 'From'), S.from, T('Bạn đang ở đâu?', 'Where are you now?'))}${field('to', T('Đến', 'To'), S.to, T('Bạn muốn đến đâu?', 'Where do you want to go?'))}</div>
      <div class="route-actions">${S.to ? `
        <button class="icon-btn" data-action="clear-route" aria-label="${esc(T('Đóng lộ trình', 'Close route'))}"><span class="ms">close</span></button>
        <button class="icon-btn" data-action="swap" aria-label="${esc(T('Đổi chiều', 'Swap'))}"><span class="ms" style="color:var(--ink)">swap_vert</span></button>` : ''}
      </div>
    </div>
    ${S.to && !isMobile() ? prefChipsHtml() : ''}`;
}

function routeWarnings(p) {
  const gaps = p.gaps || [];
  const note = T('Khoảng cách ước tính. Chưa kiểm chứng thực địa.', 'Estimated distances. Not field verified.');
  if (!gaps.length) return '<div class="twin-note">' + note + '</div>';
  const items = gaps.map(g => {
    if (g.link && p.transfer) {
      const {a,b} = p.transfer;
      return roomName(roomOf(a)) + ' · ' + floorName(a.floor) + ' ↔ ' + floorName(b.floor);
    }
    const rooms = floorOf(g.floor).data.rooms;
    const label = id => roomName(rooms.find(r => r.zoneId === id));
    return floorName(g.floor) + ' · ' + label(g.from) + ' → ' + label(g.to);
  });
  return '<details class="twin-note"><summary>' + gaps.length + T(' lối nối suy luận', ' inferred links')
    + '</summary>' + items.map(item => '<div>' + esc(item) + '</div>').join('') + note + '</details>';
}

function routeHtml() {
  let result = '';
  const p = S.plan;
  if (S.loading) result = `<div class="loading-row"><div class="spinner"></div>${esc(T('Đang tìm đường…', 'Finding a route…'))}</div>`;
  else if (p && p.error) {
    const shaft = S.pref === 'elevator' ? T('thang máy', 'elevator') : S.pref === 'stair' ? T('thang bộ', 'stairs') : T('thang', 'stairs or elevator');
    const msg = p.error==='revision'
      ? T('Bản đồ trên máy chủ đã thay đổi. Tải lại trang để dùng bản mới.', 'The map has changed. Reload to use the latest revision.')
      : [S.from.floor,S.to.floor].some(id=>!inBuilding(floorOf(id))) && p.error!=='network'
      ? T('Chưa có lối nối được khảo sát giữa hai khu vực này. Chọn điểm trong cùng khu hoặc bắt đầu từ lối vào trong nhà.', 'These areas have no surveyed connection. Select a point in the same area.')
      : p.error === 'no-shaft'
      ? T(`Không có ${shaft} nối ${floorName(S.from.floor)} với ${floorName(S.to.floor)}. Thử chọn “Nhanh nhất”.`, `No ${shaft} connects ${floorName(S.from.floor)} and ${floorName(S.to.floor)}. Try “Fastest”.`)
      : p.error === 'network' ? T('Không kết nối được máy chủ.', 'Could not reach the server.')
      : T('Điểm này nằm ngoài mạng đường đi. Hãy chọn lại một phòng hoặc hành lang có màu.', 'Select a room or a mapped corridor.');
    result = `<div class="error-row"><span class="ms">error</span><div>${esc(msg)}</div></div>`;
  } else if (p) {
    const via = p.transfer ? T('qua ', 'via ') + roomName(roomOf(p.transfer.a)) : T('cùng tầng', 'same floor');
    result = `<div class="route-scope">${esc(inBuilding(floorOf(p.segments[0].floor))?T('Tuyến đang chọn nằm trong Tháp B.','Selected route is indoors.'):T('Tuyến đang chọn nằm ở sân ngoài trời.','Selected route is outdoors.'))}</div><div class="summary"><b>${p.minutes} ${esc(T('phút', 'min'))}</b><span>≈ ${p.meters} m · ${esc(via)}</span></div>
      ${routeWarnings(p)}
      <button class="btn btn-primary" data-action="start-nav"><span class="ms fill md">navigation</span>${esc(T('Bắt đầu chỉ đường', 'Start directions'))}</button>
      <div class="section-label">${esc(T('Các bước', 'Steps'))}</div>
      ${stepsHtml(-1)}`;
  }
  return (isMobile() ? prefChipsHtml() : '') + result;
}

function stepsHtml(current) {
  return `<div class="steps">${S.steps.map((s, i) => `<button class="step${i === current ? ' current' : ''}" data-action="focus-step" data-arg="${i}">
      <div class="step-icon ${s.kind}"><span class="ms md">${s.icon}</span></div>
      <div class="step-text"><b>${esc(s.title)}</b><span>${esc(s.sub)}</span></div>
      <span class="ms md go">map</span></button>`).join('')}</div>`;
}

function roomCardHtml() {
  const spot = isPoint(S.sel), r = spot ? null : roomOf(S.sel);
  if (!spot && !r) return '';
  const title = spot ? T('Vị trí đã chọn', 'Selected spot') : roomName(r);
  const alt = spot ? placeName(S.sel) : '';
  return `<div class="room-card">
      <div class="room-head">
        <div class="swatch" style="background:${spot ? 'var(--blue)' : esc(r.color || '#90a4ae')}"></div>
        <div class="room-title"><b>${esc(title)}</b>${alt ? `<span>${esc(alt)}</span>` : ''}
          <div class="tags"><span class="tag">${esc(floorName(S.sel.floor))}</span>${isShaft(r) ? `<span class="tag green">${esc(T('Nối tầng suy luận', 'Inferred transfer'))}</span>` : ''}</div>
        </div>
        <button class="icon-btn" data-action="close-room" aria-label="${esc(T('Đóng', 'Close'))}"><span class="ms md">close</span></button>
      </div>
      ${r?.alerts?.length ? '<div class="twin-note">' + r.alerts.map(a => esc(T(a.message, a.message_en || a.message))).join("<br>") + "</div>" : ""}
      <div class="btn-row">${spot
        ? `<button class="btn btn-primary" data-action="route-from-room"><span class="ms md">my_location</span>${esc(T('Tôi đang ở đây', 'I am here'))}</button>
           <button class="btn btn-outline" data-action="route-to-room"><span class="ms md">directions</span>${esc(T('Đến đây', 'Go here'))}</button>`
        : `<button class="btn btn-primary" data-action="route-to-room"><span class="ms md">directions</span>${esc(T('Đến đây', 'Go here'))}</button>
           <button class="btn btn-outline" data-action="route-from-room"><span class="ms md">trip_origin</span>${esc(T('Đi từ đây', 'Start here'))}</button>`}
      </div>
    </div>`;
}

function navHtml() {
  const s = S.steps[S.step] || {}, last = S.step >= S.steps.length - 1;
  return `<div class="nav-banner"><div class="bubble"><span class="ms lg">${s.icon || 'navigation'}</span></div>
      <div><b>${esc(s.title)}</b><span>${esc(s.sub)}</span></div></div>
    <div class="nav-progress">
      <div><small>${esc(T(`Bước ${S.step + 1}/${S.steps.length}`, `Step ${S.step + 1} of ${S.steps.length}`))}</small>
        <b>${esc(T(`Còn ~${remainingMinutes(S.step)} phút`, `~${remainingMinutes(S.step)} min left`))}</b></div>
      ${compactLanguageButton()}
      <button class="icon-btn voice-btn${S.voice ? ' on' : ''}" data-action="voice" aria-pressed="${S.voice}"
        aria-label="${esc(S.voice ? T('Tắt hướng dẫn bằng giọng nói', 'Turn voice guidance off') : T('Bật hướng dẫn bằng giọng nói', 'Turn voice guidance on'))}"><span class="ms">${S.voice ? 'volume_up' : 'volume_off'}</span></button>
      ${navigator.mediaDevices?.getUserMedia ? `<button class="icon-btn" data-action="ar" aria-label="${esc(T('Chỉ đường bằng camera', 'Camera directions'))}"><span class="ms">photo_camera</span></button>` : ''}
      <button class="btn btn-danger" data-action="exit-nav">${esc(T('Thoát', 'Exit'))}</button>
    </div>
    <div class="progress">${S.steps.map((_, i) => `<i class="${i <= S.step ? 'on' : ''}"></i>`).join('')}</div>
    ${offRoute() ? `<div class="help-row"><span class="ms">alt_route</span><div>${esc(T(
      'Bạn đang đi khác tuyến, đang tìm đường mới từ chỗ bạn. Chạm vào chỗ bạn đứng trên bản đồ nếu chấm bị lệch.',
      'You left the route; finding a new one from where you are. Tap where you stand on the map if the dot is off.'))}</div></div>` : ''}
    ${S.pdr && S.pdr.state().backward ? `<div class="help-row"><span class="ms">u_turn_left</span><div>${esc(T(
      'Bạn đang đi ngược chiều. Quay lại theo đường màu xanh để tới nơi.',
      'You are walking the wrong way. Turn around and follow the blue line.'))}</div></div>` : ''}
    <div class="hint" id="pdr-line">${esc(pdrText())}</div>
    <div class="hint">${esc(T('Từ', 'From'))} <b>${esc(placeName(S.from))}</b> <a href="#" data-action="search" data-arg="from">${esc(T('Đổi', 'Change'))}</a>
      · ${esc(T('Đến', 'To'))} <b>${esc(placeName(S.to))}</b> <a href="#" data-action="search" data-arg="to">${esc(T('Đổi', 'Change'))}</a></div>
    <div class="btn-row">
      <button class="btn btn-outline" data-action="prev-step" ${S.step > 0 ? '' : 'disabled'} style="flex:0 0 48px;padding:0"><span class="ms">arrow_back</span></button>
      <button class="btn btn-primary" data-action="next-step">${esc(last ? T('Đã đến nơi', 'Arrived') : T('Bước tiếp theo', 'Next step'))}<span class="ms md">${last ? 'check' : 'arrow_forward'}</span></button>
    </div>
    ${stepsHtml(S.step)}`;
}

// Search keeps its input element between keystrokes; only the result list is re-rendered.
function renderSearch() {
  let input = el.body.querySelector('#search-input');
  if (!input || input.lang !== S.lang) {
    el.body.innerHTML = `<div class="search-head">
        <button class="icon-btn" data-action="close-search" aria-label="${esc(T('Quay lại', 'Back'))}"><span class="ms" style="color:var(--ink)">arrow_back</span></button>
        <div class="search-box"><input id="search-input" lang="${S.lang}" autocomplete="off"><button class="icon-btn" data-action="clear-query" aria-label="${esc(T('Xóa', 'Clear'))}"><span class="ms md">close</span></button></div>
      </div>
      <div class="chips" id="quick-chips"></div>
      <div class="chips wrap floors" id="floor-chips"></div>
      <div class="section-label" id="results-label"></div>
      <div class="results" id="results"></div>`;
    input = el.body.querySelector('#search-input');
    input.value = S.search.q;
    setTimeout(() => input.focus(), 0);
  }
  input.placeholder = S.search.field === 'from' ? T('Bạn đang ở đâu?', 'Where are you now?') : T('Bạn muốn đến đâu?', 'Where do you want to go?');
  const quick = [[T('Thang máy', 'Elevator'), 'elevator', T('thang may','elevator')], [T('Vệ sinh', 'Toilet'), 'wc', T('ve sinh','toilet')], [T('Khám', 'Clinic'), 'stethoscope', T('kham','clinic')], [T('Quầy', 'Counter'), 'support_agent', T('quay','counter')], [T('Cách ly', 'Isolation'), 'shield', T('cach ly','isolation')]];
  el.body.querySelector('#quick-chips').innerHTML = quick.map(([label, icon, term]) =>
    `<button class="chip square${norm(S.search.q) === term ? ' on' : ''}" data-action="quick" data-arg="${term}"><span class="ms sm">${icon}</span>${esc(label)}</button>`).join('');
  // one chip per mapped floor: browse a floor without scrolling the whole hospital or typing
  const floors = [[null, T('Tất cả khu vực', 'All areas'), T('Tất cả khu vực', 'All areas')]]
    .concat(S.floors.filter(f=>f.data).sort((a,b)=>Number(inBuilding(b))-Number(inBuilding(a))).map(f => [f.id, inBuilding(f)?f.short || String(f.level):floorName(f.id), floorName(f.id)]));
  el.body.querySelector('#floor-chips').innerHTML = floors.map(([id, label, name]) =>
    `<button class="chip square${S.search.floor === id ? ' on' : ''}" data-action="search-floor" data-arg="${id || ''}" aria-label="${esc(name)}">${id ? '' : '<span class="ms sm">layers</span>'}${esc(label)}</button>`).join('');
  const results = searchRooms(S.search.q, S.search.floor);
  const where = S.search.floor ? floorName(S.search.floor) + ' · ' : '';
  el.body.querySelector('#results-label').textContent = where + (S.search.q.trim() || S.search.floor ? T(`${results.length} kết quả`, `${results.length} results`) : T('Tất cả phòng & khoa', 'All rooms & departments'));
  el.body.querySelector('#results').innerHTML = results.length ? results.map(({ f, r, i }) => `<button class="result" data-action="pick" data-arg="${f.id}:${i}">
      <div class="swatch" style="background:${esc(r.color || '#90a4ae')}"><span class="ms sm">${roomIcon(r)}</span></div>
      <div class="result-text"><b>${esc(roomName(r))}</b></div>
      <span class="tag">${esc(floorName(f.id))}</span></button>`).join('')
    : `<div class="hint" style="padding:12px 16px">${esc(T('Không tìm thấy phòng phù hợp.', 'No matching rooms.'))}</div>`;
}

// Accent-insensitive search over Vietnamese and English names ("phong kham" finds "PHÒNG KHÁM").
function searchRooms(q, floor = null) {
  const nq = norm(q).trim(), all = [];
  const num = r => /^\d+$/.test(r.name);  // inpatient rooms ("401") and bed numbers: only found by typing the number
  for (const f of S.floors) if (f.data && (!floor || f.id === floor)) f.data.rooms.forEach((r, i) => { if (r.name) all.push({ f, r, i }); });
  if (!nq) return all.filter(x => !isShaft(x.r) && !num(x.r));
  const nqNum = nq.replace(/^(phong|p\.?|room)\s*/, '');
  return all.filter(({ r }) => num(r) ? r.name === nqNum : norm(r.name).includes(nq) || norm(r.name_en).includes(nq))
    .sort((a, b) => (norm(b.r.name).startsWith(nq) ? 1 : 0) - (norm(a.r.name).startsWith(nq) ? 1 : 0))
    .slice(0, 60);
}

// ---------------------------------------------------------------- live (realtime to the doctor CRM, see live.js)
// Opens a WebSocket on the first place the user picks, then sends the state again after every change.
const newId = () => Math.random().toString(36).slice(2, 10);
const LIVE_ID = (() => { try { return sessionStorage.liveId || (sessionStorage.liveId = newId()); } catch { return newId(); } })();
let liveWs = null, liveLast = '';

function liveState() {
  // "at" is the last landmark passed (start room, then the shaft). A tapped spot is sent as its nearest
  // room, so the CRM can name it.
  const room = t => (isPoint(t) ? nearestRoom(t) : t);
  let at = S.from;
  if (S.nav && S.plan && S.plan.transfer && S.step > 0) at = S.step === 1 ? S.plan.transfer.a : S.plan.transfer.b;
  const s = S.nav ? S.steps[S.step] : null;
  // pos = the blue dot of this map, so the CRM dot lands on the same spot
  const me = userPos();
  return {
    type: 'state', ticket: S.ticket, from: room(S.from), to: room(S.to), at: room(at),
    pos: me && { floor: me.floor, x: Math.round(me.pos[0]), y: Math.round(me.pos[1]) },
    nav: S.nav, step: S.step, steps: S.steps.length, title: s ? s.title : ''
  };
}

function liveSync() {
  if (!S.live) return;
  if (!liveWs) return liveConnect();
  const msg = JSON.stringify(liveState());
  if (liveWs.readyState !== WebSocket.OPEN || msg === liveLast) return;
  liveLast = msg;
  liveWs.send(msg);
}

function liveConnect() {
  const ws = liveWs = new WebSocket(`${WS_BASE}/live?role=patient&id=${LIVE_ID}`);
  ws.onopen = () => { liveLast = ''; liveSync(); if (S.help === 'sending') ws.send('{"type":"help"}'); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type !== 'help' || (m.status === null && S.help === 'sending')) return;
    S.help = m.status;
    renderPanel();
  };
  ws.onclose = () => { liveWs = null; setTimeout(liveSync, 2000); }; // reconnect; the server keeps open requests
}

// ---------------------------------------------------------------- indoor position (phone sensors, math in pdr.js)
// No GPS. Steps from the accelerometer, heading from gyro + compass. The blue dot moves only during directions;
// floors change only with the step buttons (no barometer on the web).
const sensor = { compass: null, yaw: null, raw: null, ori: null, asked: false };
// RoNIN mode state, see the RoNIN section below
const ronin = { on: (() => { try { return localStorage.posMode === 'ronin'; } catch { return false; } })(),
  ws: null, batch: [], warm: [], offset: null, route: 0, raw: null };
// Positioning constants come from the server (GET /api/floors -> positioning, src/backend/positioning.js), shared
// with the Android app. Until they arrive the sensors are ignored.
let POS = null, fusion = null, detector = null, learner = null;
function initPositioning(p) {
  POS = p;
  // the step length factor this phone learned last time (per user, kept in the browser)
  const savedK = (() => { try { const k = Number(localStorage.stepK); return k > 0 ? k : p.step_k; } catch { return p.step_k; } })();
  fusion = PDR.headingFusion(p.plan_north_deg); detector = PDR.stepDetector(savedK); learner = PDR.stepLearner(savedK);
}
let drawnHeading = null, lastStepAt = 0, offRouteMeters = 0, lastReroute = 0, wakeLock = null, wakeLockAsked = false;

// Where the blue dot is: tracked during directions, else the start of the route, else the starting place.
function userPos() {
  if (S.nav && S.pdr) { const st = S.pdr.state(); return { floor: st.floor, pos: st.pos }; }
  if (S.plan && !S.plan.error) { const s0 = S.plan.segments[0]; return { floor: s0.floor, pos: s0.pts[0] }; }
  if (!S.from) return null;
  if (isPoint(S.from)) return { floor: S.from.floor, pos: [S.from.x, S.from.y] };
  const r = roomOf(S.from);
  return r ? { floor: S.from.floor, pos: center(r.polygon) } : null;
}
const offRoute = () => !!(S.nav && S.pdr && S.pdr.state().offRoute);
// Corridor = inside the floor frame and outside every room.
const walkable = (id, p) => insideFrame(id, p) && floorOf(id).data.rooms.some(r => insidePolygon(r.polygon, p[0], p[1]));
// cue: what to say as directions (re)start, 'start' or 'rerouted'
function pdrStart(cue) { S.pdr = PDR.tracker(S.plan, walkable); offRouteMeters = 0; cues.reset(Date.now()); announce(cue); }
const pdrText = () => !POS ? '' : (ronin.on ? `RoNIN${ronin.ws?.readyState === 1 ? '' : ` (${T('mất kết nối', 'offline')})`} · ` : '') + `📡 ${sensor.compass == null ? '—' : Math.round(sensor.compass)}° · ${S.walked.n} ${T('bước', 'steps')} · ${S.walked.m.toFixed(1)} m`
  + (S.walked.n ? ` · ~${(S.walked.m / S.walked.n).toFixed(2)} m/${T('bước', 'step')}` : '')
  + ` · k ${learner.k.toFixed(2)}${learner.legs ? ` (${T('học', 'learned')} ${learner.legs})` : ''}`
  + (fusion.dropped ? ` · ${T('lọc nhiễu từ', 'magnetic noise dropped')} ${fusion.dropped}` : '');
function showPdrText() { const n = $('pdr-line'); if (n) n.textContent = pdrText(); }

// iOS asks for permission, only inside a click. Denied: directions still work, the dot stays at the start.
function askSensors() {
  if (sensor.asked) return;
  sensor.asked = true;
  (async () => {
    try {
      if (typeof window.DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission();
      if (typeof window.DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission();
    } catch { /* denied */ }
  })();
}

// New route from where the user is, without leaving directions.
function rerouteFrom(t) { S.from = t; S.live = true; offRouteMeters = 0; updateRoute(false, true); }

function onStep(len) {
  S.walked.n++; S.walked.m += len; lastStepAt = Date.now();
  if (S.nav && S.pdr) {
    const was = S.pdr.state();
    const leg = S.pdr.onWalked(len, S.heading);
    // a corner closed a leg of known length: learn this user's step length from it
    if (leg && !ronin.on && learner.onLeg(leg.realM, leg.countedM)) { // RoNIN steps are not this user's steps
      detector.setK(learner.k);
      try { localStorage.stepK = learner.k.toFixed(3); } catch { /* private mode: learn for this visit only */ }
    }
    const line = S.pdr.lineHeading();
    if (line != null && S.heading != null && Math.abs(PDR.wrap(S.heading - line)) < POS.pdr.fusion.ROUTE_GATE_DEG) {
      if (ronin.on) ronin.route += PDR.wrap(line - S.heading) * POS.pdr.fusion.ROUTE_GAIN;
      else fusion.alignTo(line, sensor.yaw);
    }
    const now = S.pdr.state(), off = now.offRoute;
    if (off) offRouteMeters += len;
    const cue = cues.onState(now, endCue(now.segment), Date.now());
    if (cue) say(cue);
    if (off !== was.offRoute || now.backward !== was.backward) renderPanel(); else liveSync(); // renderPanel syncs too
    queueOverlay();
  }
  showPdrText();
}

window.addEventListener('devicemotion', e => {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null || !POS) return;
  if (ronin.on) { // raw samples go to the server instead of the step detector
    const r = e.rotationRate;
    if (r && r.alpha != null && sensor.ori) ronin.batch.push([e.timeStamp / 1000, a.x, a.y, a.z, r.alpha, r.beta, r.gamma, ...sensor.ori]);
    return;
  }
  for (const len of detector.onSample(e.timeStamp / 1000, a.x, a.y, a.z)) onStep(len);
});
// Relative orientation (Chrome Android, iOS) -> continuous gyro yaw. A jump > 90° is the switch between
// the top-edge and back axes in PDR.azimuth, not a real turn: skip it.
window.addEventListener('deviceorientation', e => {
  if (e.webkitCompassHeading != null) sensor.compass = e.webkitCompassHeading; // iOS compass
  if (e.alpha == null) return;
  sensor.ori = [e.alpha, e.beta, e.gamma];
  const raw = PDR.azimuth(e.alpha, e.beta, e.gamma);
  if (sensor.raw == null) sensor.yaw = raw;
  else { const d = PDR.wrap(raw - sensor.raw); if (Math.abs(d) <= 90) sensor.yaw += d; }
  sensor.raw = raw;
});
window.addEventListener('deviceorientationabsolute', e => { // Android Chrome compass
  if (e.alpha != null) sensor.compass = PDR.azimuth(e.alpha, e.beta, e.gamma);
});

// ---------------------------------------------------------------- voice guidance (rules and clips in voice.js)
const cues = Voice.cueDetector(), speaker = Voice.player();
const say = cue => { if (S.voice) speaker.play(cue, S.lang); };
function announce(cue) { const t = Date.now(); cues.said(cue, t); say(cue); }
// What to say near the end of route segment i: "almost there", or which shaft to take.
function endCue(i) {
  const p = S.plan;
  if (!p || p.error || i >= p.segments.length - 1) return 'arriving';
  const up = floorOf(p.segments[i + 1].floor).level > floorOf(p.segments[i].floor).level;
  return (p.transfer.kind === 'elevator' ? 'elevator_' : 'stairs_') + (up ? 'up' : 'down');
}

// ---------------------------------------------------------------- RoNIN mode (model on the server, src/backend/ronin.js)
// Baseline = steps + gyro/compass fusion above. RoNIN = the server's RoNIN network turns raw motion into walking
// velocity, one pseudo step per velocity (same as experiment E6 in experiments/denoise/ronin). Its frame is the
// phone's relative orientation, without north: the compass over the first 2 s turns it, then only the route pulls
// it (same gain and gate as fusion.alignTo). The map button switches modes, the choice stays in the browser.
function roninReset() { Object.assign(ronin, { batch: [], warm: [], offset: null, route: 0, raw: null }); }
function roninConnect() {
  if (!ronin.on || ronin.ws) return;
  const ws = ronin.ws = new WebSocket(`${window.WS_BASE}/api/ronin`);
  ws.onmessage = e => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    const [x, y] = m.v || [], speed = Math.hypot(x, y);
    if (!ronin.on || !POS || !(speed >= POS.ronin.min_speed_mps) || ronin.offset == null) return; // standing, or no north yet
    ronin.raw = PDR.norm(Math.atan2(x, y) * 180 / Math.PI + ronin.offset - POS.plan_north_deg);
    S.heading = PDR.norm(ronin.raw + ronin.route);
    onStep(speed * POS.ronin.chunk_s);
  };
  ws.onopen = showPdrText;
  ws.onclose = () => { ronin.ws = null; showPdrText(); if (ronin.on) setTimeout(roninConnect, 2000); };
}
// 4 Hz: send the samples, learn north. Returns the RoNIN heading (plan degrees) or null before the first one.
function roninTick() {
  if (ronin.ws?.readyState === 1 && ronin.batch.length) ronin.ws.send(JSON.stringify({ type: 'imu', s: ronin.batch }));
  ronin.batch = [];
  if (ronin.offset == null && sensor.compass != null && sensor.raw != null) {
    ronin.warm.push(PDR.wrap(sensor.compass - sensor.raw) * Math.PI / 180);
    if (ronin.warm.length >= POS.ronin.warmup_samples) { // circular mean
      const sum = ronin.warm.reduce(([c, s], a) => [c + Math.cos(a), s + Math.sin(a)], [0, 0]);
      ronin.offset = Math.atan2(sum[1], sum[0]) * 180 / Math.PI;
    }
  }
  return ronin.raw == null ? null : PDR.norm(ronin.raw + ronin.route);
}
function renderMode() {
  const b = $('mode-btn');
  b.textContent = ronin.on ? 'RoNIN' : 'Baseline';
  b.classList.toggle('resume', ronin.on);
  b.setAttribute('aria-label', T('Đổi cách định vị', 'Switch positioning mode'));
}
function toggleMode() {
  ronin.on = !ronin.on;
  try { localStorage.posMode = ronin.on ? 'ronin' : 'baseline'; } catch { /* private mode */ }
  roninReset();
  askSensors();
  if (ronin.on) roninConnect(); else if (ronin.ws) ronin.ws.close();
  renderMode();
  showPdrText();
}
renderMode();
roninConnect();

// 4 Hz: fuse the heading, keep the screen on during directions, reroute when off the route.
setInterval(() => {
  if (!POS) return;
  const fused = fusion.update(sensor.compass, sensor.yaw);
  S.heading = ronin.on ? roninTick() ?? fused : fused;
  // RoNIN gives the walking direction only while walking. The cone shows where the phone points: its relative
  // orientation turned by the same north offset (and route correction), so it turns while the user stands still.
  S.facing = ronin.on && ronin.offset != null && sensor.raw != null
    ? PDR.norm(sensor.raw + ronin.offset - POS.plan_north_deg + ronin.route) : S.heading;
  if ((S.facing == null) !== (drawnHeading == null) || (S.facing != null && Math.abs(PDR.wrap(S.facing - drawnHeading)) >= 2)) {
    drawnHeading = S.facing;
    queueOverlay();
  }
  showPdrText();
  arRender();
  // the browser drops the wake lock when the page is hidden; ask again once visible
  if (S.nav && !wakeLock && !wakeLockAsked && document.visibilityState === 'visible' && navigator.wakeLock) {
    wakeLockAsked = true;
    navigator.wakeLock.request('screen').then(l => { wakeLock = l; l.onrelease = () => { wakeLock = null; }; })
      .catch(() => {}).finally(() => { wakeLockAsked = false; });
  }
  if (!S.nav && wakeLock) wakeLock.release();
  const now = Date.now();
  if (offRoute() && !S.loading && offRouteMeters > 0 && now - lastReroute >= POS.reroute.min_gap_ms
      && (offRouteMeters >= POS.reroute.every_m || now - lastStepAt >= POS.reroute.pause_ms)) {
    const st = S.pdr.state();
    lastReroute = now;
    rerouteFrom({ floor: st.floor, x: Math.round(st.pos[0]), y: Math.round(st.pos[1]) });
  }
}, 250);

function renderAll() {
  if (!S.floors.length) return;
  drawFloors();
  renderChrome();
  renderPanel();
  queueOverlay();
}

// ---------------------------------------------------------------- actions
// A place changed. Mid-directions: restart directions on the new route instead of dropping out.
function reroute() {
  const resume = S.nav;
  updateRoute(true).then(() => { if (resume) actions['start-nav'](); });
}

const actions = {
  view: v => {
    if (S.view === v) return;
    if(S.sel){ S.sel=null; renderPanel(); }
    $('map-hint').hidden=true;
    go(v);
  },
  mode: () => toggleMode(),
  recenter: () => {
    if (S.nav && S.view !== 'all') { S.follow = true; S.userMoved = false; if (!S.walked.n) go(S.view); else renderChrome(); } // follow the dot again
    else go(S.view);
  },
  lang: () => {
    speaker.stop();
    if (S.chat) chatHush();
    $('map-hint').hidden = true;
    const draft = $('chat-input')?.value;
    S.lang = S.lang === 'vi' ? 'en' : 'vi';
    try { localStorage.setItem('loi-kham.lang', S.lang); } catch { /* private browser */ }
    languageChrome();
    S.steps = buildSteps();
    renderAll();
    if (draft && $('chat-input')) $('chat-input').value = draft;
  },
  'toggle-sheet': () => { el.panel.classList.toggle('collapsed'); },
  search: field => { S.search = { field, q: '', floor: null }; el.panel.classList.remove('collapsed'); el.body.innerHTML = ''; renderPanel(); },
  'close-search': () => { S.search = null; el.body.innerHTML = ''; renderPanel(); refitSoon(); },
  'clear-query': () => { S.search.q = ''; const i = $('search-input'); i.value = ''; i.focus(); renderSearch(); },
  'search-floor': id => { S.search.floor = id || null; renderSearch(); },
  quick: term => { S.search.q = term; $('search-input').value = term; renderSearch(); },
  help: () => {
    S.live = true; S.help = 'sending';
    if (liveWs && liveWs.readyState === WebSocket.OPEN) liveWs.send('{"type":"help"}');
    renderPanel(); // connects first if needed; onopen then sends the request
  },
  pick: arg => {
    const [floor, id] = arg.split(':');
    const t = { floor, id: Number(id) };
    if (S.search.field === 'from') S.from = t; else S.to = t;
    S.live = true;
    if (!S.from) S.from = DEFAULT_FROM;
    S.search = null; S.sel = null;
    el.body.innerHTML = '';
    reroute();
  },
  swap: () => { if (S.from && S.to) { [S.from, S.to] = [S.to, S.from]; updateRoute(true); } },
  'clear-route': () => { S.to = null; routeSeq++; updateRoute(false); },
  pref: k => { if (S.pref !== k) { S.pref = k; updateRoute(true); } },
  'focus-step': i => { const s = S.steps[Number(i)]; if (s) { if (S.nav) { S.step = Number(i); S.pdr.goToStep(S.step); cues.reset(Date.now()); renderPanel(); } go(s.view); } },
  'start-nav': () => {
    if (!S.steps.length) return;
    askSensors();
    S.live = true; S.nav = true; S.step = 0; S.sel = null; S.walked = { n: 0, m: 0 };
    S.follow = true; S.followZoom = FOLLOW.zoom; S.course = null;
    pdrStart('start');
    renderAll(); go(S.steps[0].view);
  },
  'next-step': () => {
    if (S.step >= S.steps.length - 1) return actions['exit-nav']();
    S.step++; S.pdr.goToStep(S.step); cues.reset(Date.now()); renderPanel(); renderChrome(); go(S.steps[S.step].view);
  },
  'prev-step': () => { if (S.step > 0) { S.step--; S.pdr.goToStep(S.step); cues.reset(Date.now()); renderPanel(); renderChrome(); go(S.steps[S.step].view); } },
  'exit-nav': () => { speaker.stop(); S.nav = false; S.follow = false; S.course = null; S.step = 0; renderAll(); go(S.view); },
  // speaker button: voice guidance (and its vibration) on / off, remembered in this browser
  voice: () => {
    S.voice = !S.voice;
    try { localStorage.voiceOn = S.voice ? '1' : '0'; } catch { /* private mode */ }
    if (!S.voice) speaker.stop();
    renderPanel();
  },
  'close-room': () => { S.sel = null; renderAll(); },
  'route-to-room': () => {
    const t = S.sel;
    S.live = true;
    S.sel = null; S.to = t;
    if (!S.from || sameTarget(S.from, t)) { S.from = sameTarget(DEFAULT_FROM, t) ? null : DEFAULT_FROM; }
    if (!S.from) return actions.search('from');
    reroute();
  },
  'route-from-room': () => {
    const t = S.sel;
    S.live = true;
    S.sel = null; S.from = t;
    if (!S.to || sameTarget(S.to, t)) { S.to = null; renderAll(); return actions.search('to'); }
    reroute();
  }
};

Object.assign(actions, chatActions, arActions); // assistant chat (assistant.js), camera arrow (ar.js)

document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (!b || b.disabled) return;
  e.preventDefault();
  const fn = actions[b.dataset.action];
  if (fn) fn(b.dataset.arg);
});
el.body.addEventListener('input', e => {
  if (e.target.id === 'search-input') { S.search.q = e.target.value; renderSearch(); }
  if (e.target.id === 'ticket-input') {
    S.ticket = e.target.value = e.target.value.replace(/\D/g, '');
    try { sessionStorage.ticket = S.ticket; } catch { /* private mode: keep it in memory only */ }
    liveSync();
  }
});
el.body.addEventListener('keydown', e => {
  if (e.target.id === 'search-input' && e.key === 'Enter') {
    const first = el.body.querySelector('.result');
    if (first) first.click();
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (S.search) actions['close-search']();
  else if (S.chat) actions['close-chat']();
  else if (S.nav) actions['exit-nav']();
  else if (S.sel) actions['close-room']();
});

// ---------------------------------------------------------------- gestures
// 3D: drag = orbit, pinch/wheel = zoom, tap a floor = open it.
// 2D: drag = pan, pinch/wheel = zoom, tap a room = room card, tap elsewhere = close card.
const ptrs = new Map();
let drag = null, pinch = null;
const local = e => { const r = el.map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

el.map.addEventListener('pointerdown', e => {
  if (!S.cam || e.target.closest('.map-chrome')) return;
  const p = local(e);
  ptrs.set(e.pointerId, p);
  if (ptrs.size === 1) drag = { x0: p[0], y0: p[1], moved: 0, target: e.target, cam: { ...S.cam } };
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    pinch = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], cam: { ...S.cam } };
    if (drag) drag.moved = 99;
  }
});
window.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const p = local(e);
  ptrs.set(e.pointerId, p);
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const c = zoomAbout(pinch.cam, d / pinch.d0, pinch.m0);
    if (following() && S.walked.n) { S.followZoom = c.s / S.fit; return; } // following: a pinch only changes the zoom
    c.tx += m[0] - pinch.m0[0]; c.ty += m[1] - pinch.m0[1];
    return setCam(c);
  }
  if (!drag) return;
  const dx = p[0] - drag.x0, dy = p[1] - drag.y0;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  if (drag.moved < 6) return;
  const c = { ...drag.cam };
  if (S.view === 'all') { c.spin = drag.cam.spin + dx * 0.3; c.tilt = Math.max(28, Math.min(78, drag.cam.tilt - dy * 0.25)); }
  else { c.tx += dx; c.ty += dy; }
  if (following()) { S.follow = false; renderChrome(); } // the user looks around: stop following until "recenter"
  setCam(c);
});
const endPointer = e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (ptrs.size === 1) { const [p] = [...ptrs.values()]; drag = { x0: p[0], y0: p[1], moved: 99, cam: { ...S.cam } }; }
  else if (ptrs.size === 0) { const d = drag; drag = null; if (d && d.moved < 6) tap(d.target, [d.x0, d.y0]); }
};
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
el.map.addEventListener('wheel', e => {
  if (!S.cam) return;
  e.preventDefault();
  const c = zoomAbout(S.cam, Math.exp(-e.deltaY * 0.0022), local(e));
  if (following() && S.walked.n) S.followZoom = c.s / S.fit;
  else setCam(c);
}, { passive: false });

let hintTimer;
function tap(target, at) {
  $('map-hint').hidden=true;
  if (!target || !target.closest) return;
  let fe = target.closest('[data-floor]')?.dataset.floor, re = target.closest('[data-room]')?.dataset.room;
  if (target === el.canvas) ({ fe, re } = glPick(at));
  if (S.view === 'all') { if (fe) go(fe); return; }
  if (offRoute()) { // the dot left the route: a tap = "I am here", find the way again from there
    const spot = unproject(at);
    if (re != null) rerouteFrom({ floor: S.view, id: Number(re) });
    else if (walkable(S.view, spot)) rerouteFrom({ floor: S.view, x: Math.round(spot[0]), y: Math.round(spot[1]) });
    return;
  }
  if (re != null) {
    S.sel = { floor: S.view, id: Number(re) };
    S.search = null;
    el.panel.classList.remove('collapsed');
    renderAll();
  } else if (insideFrame(S.view, unproject(at))) {
    at=unproject(at);
    const near = nearestRoom({floor:S.view,x:at[0],y:at[1]});
    const room=roomOf(near);
    // Never emit a floor@x,y request for a blank patch of the bounding box.
    S.sel = room && edgeDist(room.polygon,...at) <= 96 ? near : null;
    const hint=$('map-hint');
    hint.textContent=S.sel
      ? T('Ngoài lối đi. Xác nhận điểm gần nhất: ','Outside the mapped area. Confirm nearest point: ')+roomName(room)
      : T('Chưa khảo sát vị trí này. Hãy chọn vùng có màu.','Unmapped location. Select a coloured area.');
    hint.hidden=false;
    clearTimeout(hintTimer); hintTimer=setTimeout(()=>hint.hidden=true,4100);
    if(S.sel) el.panel.classList.remove('collapsed');
    renderAll();
  } else if (S.sel) {
    S.sel = null;
    renderAll();
  }
}

// Canvas tap -> { fe: floor id } in the 3D stack (top floor first, it is nearest), { re: room index } in 2D
// (tested on the rendered surface of each room).
function glPick(at) {
  if (S.view === 'all') {
    for (let i = S.floors.length - 1; i >= 0; i--) {
      const f = S.floors[i];
      if (!inBuilding(f)) continue;
      const [x,y] = unproject(at,zOf(i,'all'));
      if (f.data.rooms.some(r=>insidePolygon(r.polygon,x,y))) return { fe: f.id };
    }
    return {};
  }
  const f = floorOf(S.view), [x, y] = unproject(at, f?.data?.relief ? 0 : scene.ROOM_H);
  const i = f && f.data ? f.data.rooms.findIndex(r => insidePolygon(r.polygon, x, y)) : -1;
  return i >= 0 ? { re: i } : {};
}

// Screen point (map-local px) -> plan pixels on the plane at height z (the floor in 2D is at z = 0,
// tilted while following during directions).
function unproject([sx, sy], z = 0) {
  const { w, h } = mapSize(), cam = S.cam, a = cam.spin * Math.PI / 180, t = cam.tilt * Math.PI / 180;
  const vx = (sx - w / 2 - cam.tx) / cam.s, vy = ((sy - h / 2 - cam.ty) / cam.s + z * Math.sin(t)) / Math.cos(t);
  return [vx * Math.cos(a) + vy * Math.sin(a) + PW / 2, vx * Math.sin(a) - vy * Math.cos(a) + PH / 2];
}
const insideFrame = (id, [x, y]) => { const f = floorOf(id), fr = frameOf(f); return !!(f && f.data) && x >= fr[0] && x <= fr[2] && y >= fr[1] && y <= fr[3]; };

// ---------------------------------------------------------------- layout changes
let refitTimer = 0;
function refitSoon() {
  clearTimeout(refitTimer);
  refitTimer = setTimeout(() => { if (!S.userMoved && !S.anim && !following()) go(S.view, false); }, 240);
}
// While following, the follow camera re-anchors on its own; a refit would zoom out for a moment.
let wasMobile = isMobile();
window.addEventListener('resize', () => { if (isMobile() !== wasMobile) { wasMobile = isMobile(); if (S.floors.length) renderPanel(); } });
window.addEventListener('resize', () => { if (S.cam && !following()) { clearTimeout(refitTimer); refitTimer = setTimeout(() => go(S.view, false), 120); } });
// On phones the bottom sheet changes height with its content; keep the map fitted above it.
const sheetObserver = new ResizeObserver(() => { setChromeVars(); if (isMobile() && S.cam) refitSoon(); });
sheetObserver.observe(el.panel);
sheetObserver.observe(el.top);

// Phones: drag the bottom sheet by its handle or its brand row. The sheet follows the finger; on release it
// snaps to collapsed (dragged down more than SHEET_SNAP_PX) or open (dragged up). Buttons in the brand row
// still work: a drag only starts after SHEET_SLOP_PX of movement. A plain tap on the handle still toggles.
const SHEET_SNAP_PX = 40, SHEET_SLOP_PX = 6, SHEET_MIN_PX = 76;
let sheetDrag = null, sheetDragEnd = 0;
el.panel.addEventListener('pointerdown', e => {
  if (e.target.closest('.brand button')) return;
  if (!isMobile() || el.panel.classList.contains('full') || !e.target.closest('.sheet-handle, .brand')) return;
  sheetDrag = { id: e.pointerId, y: e.clientY, h: el.panel.offsetHeight, moved: false };
});
window.addEventListener('pointermove', e => {
  if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
  const dy = e.clientY - sheetDrag.y;
  if (!sheetDrag.moved && Math.abs(dy) < SHEET_SLOP_PX) return;
  sheetDrag.moved = true;
  el.panel.style.transition = 'none';
  el.panel.style.maxHeight = `${Math.max(SHEET_MIN_PX, Math.min(innerHeight * 0.9, sheetDrag.h - dy))}px`;
});
const endSheetDrag = e => {
  if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
  const { moved, y } = sheetDrag, dy = e.clientY - y;
  sheetDrag = null;
  if (!moved) return;
  sheetDragEnd = Date.now(); // the click that follows a drag must not toggle the sheet back
  el.panel.style.transition = el.panel.style.maxHeight = '';
  if (dy > SHEET_SNAP_PX) el.panel.classList.add('collapsed');
  else if (dy < -SHEET_SNAP_PX) el.panel.classList.remove('collapsed');
};
window.addEventListener('pointerup', endSheetDrag);
window.addEventListener('pointercancel', endSheetDrag);
// a drag that ends on a button of the brand row (language, assistant) must not press it
el.panel.addEventListener('click', e => { if (Date.now() - sheetDragEnd < 300) { e.stopPropagation(); e.preventDefault(); } }, true);

loadFloors();
