// Makes a route file (routes/<id>.json, metres) for one floor of the hospital map, with the same routing
// engine and metre scale as the backend, and prints the walking guide: which marks to double-tap, where.
//
//   node experiments/denoise/routes/make_route.js --list tang-4                 rooms of a floor: id, name
//   node experiments/denoise/routes/make_route.js <id> <from> <to> [--north 300] [--pref any|elevator|stair]
//     from / to: tang-4:12 (room id), tang-4@512,300 (plan pixels), tang-4@here (the "Bạn ở đây" pin)
//
// Marks = start, every corner where the route turns >= MIN_TURN degrees, end. One floor per route file.
// The metre scale comes from src/backend/scale.js (about 10 % error until the survey measures it), so the
// mark positions carry that error too.
'use strict';
const fs = require('fs'), path = require('path');
const BACKEND = path.join(__dirname, '../../../src/backend');
const { createRouter } = require(path.join(BACKEND, 'routing'));
const { pxPerM } = require(path.join(BACKEND, 'scale'));

const MIN_TURN = 35, MERGE_M = 3, SIMPLIFY_M = 0.5, PLAN_NORTH_DEG = 300; // north: src/web/app.js, measured on site

const DATA = path.join(BACKEND, 'data');
const FLOORS = fs.readdirSync(DATA).filter(f => /^tang-b?\d+\.json$/.test(f))
  .map(f => ({ id: f.slice(0, -5), data: JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) }));
const floorOf = id => FLOORS.find(f => f.id === id) || die(`no floor ${id}. Floors: ${FLOORS.map(f => f.id).join(', ')}`);
function die(msg) { console.error(msg); process.exit(1); }

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i < 0 ? def : args.splice(i, 2)[1]; };

if (args[0] === '--list') {
  for (const r of floorOf(args[1]).data.rooms) console.log(`${args[1]}:${r.id}\t${r.name}${r.name_en ? ' / ' + r.name_en : ''}`);
  process.exit(0);
}

const north = Number(opt('--north', PLAN_NORTH_DEG)), pref = opt('--pref', 'any');
const [id, fromArg, toArg] = args;
if (!id || !fromArg || !toArg) die('usage: make_route.js <id> <from> <to> [--north 300] [--pref any]   (or --list <floor>)');

function target(v) {
  const room = /^([\w-]+):(\d+)$/.exec(v), spot = /^([\w-]+)@(here|(\d+(?:\.\d+)?),(\d+(?:\.\d+)?))$/.exec(v);
  if (room) {
    const f = floorOf(room[1]);
    if (!f.data.rooms[+room[2]]) die(`no room ${v}, see --list ${room[1]}`);
    return { floor: f.id, id: +room[2] };
  }
  if (!spot) die(`bad target ${v}: use tang-4:12, tang-4@512,300 or tang-4@here`);
  const f = floorOf(spot[1]);
  const at = spot[2] === 'here' ? f.data.you_are_here && f.data.you_are_here.at : [+spot[3], +spot[4]];
  if (!at) die(`${f.id} has no "you are here" pin`);
  return { floor: f.id, x: at[0], y: at[1] };
}

const from = target(fromArg), to = target(toArg);
if (from.floor !== to.floor) die('one floor per route file: walk each floor as its own route');
const r = createRouter(FLOORS.map(f => ({ ...f, pxPerM: pxPerM(f.data) }))).route(from, to, pref);
if (r.error) die(`routing failed: ${r.error}`);

const [sx, sy] = pxPerM(floorOf(from.floor).data);
const toM = ([x, y]) => [x / sx, y / sy];
const round = p => p.map(v => Math.round(v * 100) / 100);

// Ramer-Douglas-Peucker: the A* grid path has many tiny steps, keep its shape within SIMPLIFY_M.
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
  let best = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L;
    if (d > best) { best = d; at = i; }
  }
  return best <= tol ? [a, b] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

const heading = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI; // plan degrees, 0 = up
const wrap = d => ((d + 540) % 360) - 180;
const pts = simplify(r.segments[0].pts.map(toM), SIMPLIFY_M);

// corners: turns >= MIN_TURN, turns closer than MERGE_M merged into one (like PDR.tracker)
const marks = [{ name: 'start', xy: round(pts[0]) }];
let along = 0, lastCorner = -Infinity, turn = 0, pending = null;
for (let i = 1; i < pts.length; i++) {
  along += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (i === pts.length - 1) break;
  const t = wrap(heading(pts[i], pts[i + 1]) - heading(pts[i - 1], pts[i]));
  if (pending && along - pending.along < MERGE_M) { pending.turn = wrap(pending.turn + t); continue; }
  if (pending && Math.abs(pending.turn) >= MIN_TURN) marks.push(pending.mark(pending));
  pending = { along, turn: t, xy: pts[i], mark: p => ({ name: `corner`, xy: round(p.xy), corner: true, turn: Math.round(p.turn), at_m: Math.round(p.along * 10) / 10 }) };
}
if (pending && Math.abs(pending.turn) >= MIN_TURN) marks.push(pending.mark(pending));
marks.push({ name: 'end', xy: round(pts[pts.length - 1]), at_m: Math.round(along * 10) / 10 });

const floor = floorOf(from.floor).data;
const route = {
  id, note: `${from.floor}: ${fromArg} -> ${toArg}, made by make_route.js`, floor: from.floor,
  north_deg: north, px_per_m: [sx, sy],
  pts_m: pts.map(round), marks,
  rooms: floor.rooms.map(rm => rm.polygon.map(p => round(toM(p))))
};
const file = path.join(__dirname, `${id}.json`);
fs.writeFileSync(file, JSON.stringify(route, null, 1) + '\n');

console.log(`-> ${file}\n${Math.round(along)} m, ${marks.length} marks. Double-tap the phone at each mark:`);
marks.forEach((m, i) => console.log(`  ${i}. ${m.name === 'start' ? 'start (stand still 10 s first)' : m.name === 'end'
  ? `end, after ${m.at_m} m` : `corner after ${m.at_m} m, turn ${m.turn > 0 ? 'right' : 'left'} ${Math.abs(m.turn)}°`}`));
