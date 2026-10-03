// Meter scale of each floor plan. The printed boards are not to scale and are stretched differently along
// x and y, so the scale is per axis: pxPerM = [plan px per metre along x, along y].
// Source, best first: the floor file's own `scale.px_per_m` (survey pipeline), else the building size
// measured on Google Maps mapped onto the extent of the rooms on that floor.

// Hoan My Thu Duc, measured on Google Maps by Nguyen on 2026-10-03: ~80 m along the plan's x axis,
// ~50 m along its y axis. About 10 % error (roof edges, rounding).
const BUILDING_M = [80, 50];

function roomsExtent(data) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of data.rooms) for (const [x, y] of r.polygon) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x1 - x0, y1 - y0];
}

// [sx, sy] for one floor's data, rounded to 0.01 px/m.
function pxPerM(data, buildingM = BUILDING_M) {
  const own = data.scale && data.scale.px_per_m;
  if (Array.isArray(own) && own.length === 2 && own[0] > 0 && own[1] > 0) return own;
  const [w, h] = roomsExtent(data);
  return [Math.round(w / buildingM[0] * 100) / 100, Math.round(h / buildingM[1] * 100) / 100];
}

// Length in metres of a polyline in plan px.
function polylineMeters(pts, [sx, sy]) {
  let m = 0;
  for (let i = 1; i < pts.length; i++) m += Math.hypot((pts[i][0] - pts[i - 1][0]) / sx, (pts[i][1] - pts[i - 1][1]) / sy);
  return m;
}

module.exports = { BUILDING_M, pxPerM, polylineMeters };
