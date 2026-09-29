# Output schema: `<floor_id>.json`

One file per floor. Built by `scripts/build.py`. The app (Kotlin / Jetpack Compose) reads this
file to draw the floor and to route between rooms.

## Contents
- [Example](#example)
- [Fields](#fields)
- [Coordinate system](#coordinate-system)
- [Navigation contract](#navigation-contract)
- [Multiple floors](#multiple-floors)
- [Source file `<stem>.src.json`](#source-file-stemsrcjson)

## Example

```json
{"floor_id": "tang-2", "floor_name": "Tầng 2", "width": 1592, "height": 682, "frame": [20, 20, 1572, 662],
 "rooms": [
  {"id": 0, "name": "KHU VỰC PHÒNG MỔ", "name_en": "OPERATING ROOM", "color": "#1f5f63", "text_color": "#ffffff", "polygon": [[22, 22], [130, 22], [130, 658], [22, 658]], "label_at": [76, 316]},
  {"id": 11, "name": "THANG BỘ 4", "name_en": "STAIRCASE 4", "kind": "stair", "color": "#e89a3c", "text_color": "#222222", "polygon": [[192, 562], [250, 562], [250, 658], [192, 658]]}
 ],
 "labels": [
  {"name": "KHU KHÁM THEO YÊU CẦU", "name_en": "ON-DEMAND CLINIC", "at": [995, 541], "w": 110, "h": 60}
 ],
 "walkways": []
}
```

## Fields

| Field | Type | Meaning |
|---|---|---|
| `floor_id` | string | Stable id of the floor, e.g. `tang-2`. |
| `floor_name` | string | Display name, e.g. `Tầng 2`. |
| `width`, `height` | int | Size of the map canvas in map units (px of the corrected image). After `register.py`: the shared building canvas, identical on every floor. |
| `level` | int, after `register.py` | Floor number used for stacking (from the trailing digits of `floor_id`). |
| `registration` | object, after `register.py` | How this floor was placed: `reference` floor id, `scale` `[sx, sy]` and `offset` `[tx, ty]` applied to the `build.py` coordinates, `links` used, `rms` / `max_residual` in units. |
| `frame` | `[x0, y0, x1, y1]` | Outline of the printed map frame (for drawing/fitting). Not a wall: the 40-unit margin between it and the canvas edge is the corridor around the outside of the building and is walkable. |
| `rooms[]` | list | Every colored block on the map, in reading order. |
| `rooms[].id` | int | Index in `rooms`, unique within the floor. |
| `rooms[].name` | string | Vietnamese name exactly as printed on the map. Empty for unnamed blocks. |
| `rooms[].name_en` | string | English line printed under it (may be empty). |
| `rooms[].kind` | string, optional | `stair` or `elevator` for vertical connectors. Absent for ordinary rooms. |
| `rooms[].link` | string, optional | Same value on every floor for the same stair/elevator shaft, e.g. `"stair-1"`. |
| `rooms[].color` | `#rrggbb` | Fill color close to the printed map. |
| `rooms[].text_color` | `#rrggbb` | Readable text color on that fill (white on dark, dark on light). |
| `rooms[].polygon` | `[[x, y], ...]` | Clockwise on screen (y down). Every edge exactly horizontal or vertical. Usually 4 points; L-shapes have 6+. |
| `rooms[].label_at` | `[x, y]`, optional | Where to center the name for non-rectangular rooms. Default: bounding-box center. |
| `labels[]` | list | Area captions printed on the map that are not rooms (halls, departments). `at` = center, `w`/`h` = box to fit the text in. |
| `walkways[]` | list | Rare, usually empty. Explicit walkable strips `rect` = `[x0, y0, x1, y1]` that override rooms and the passage-width rule. Only for a real, clearly marked route that is not free space on the map. Never use one to open a gap between rooms. |

## Coordinate system

- Origin top-left, x right, y down, units = px of the perspective-corrected image.
- To draw in Compose: `scale = min(canvasWidth / width, canvasHeight / height)` and multiply every
  coordinate. Aspect ratio is preserved, so shapes never distort.
- Neighbouring rooms are exactly 3 units apart (the white wall line on the map).
- Walls are aligned across the whole floor: rooms that line up on the printed map share the exact same x or y.

## Navigation contract

The map has no door data, so the app treats **free space** (the whole canvas outside every room,
including the margin around the building) as walkable, plus `walkways`. This is the setup the
preview mockup used; keep it so routes match:

1. Grid with `CELL = 4` units over the whole canvas (`width` × `height`). A cell is blocked only if
   its center is inside a room polygon grown by `INFLATE = 3` units. Growing by 3 closes the 3-unit
   wall gaps. Do **not** block cells outside `frame`: that margin is the outer corridor, and
   blocking it cuts off every room that is only reachable from the outside edge.
2. **Minimum passage width** `MIN_PASSAGE = 20` units: morphological opening of the free cells with a
   square of `2 * floor(MIN_PASSAGE / CELL / 2) + 1` = 5 cells (erode, then dilate; outside the
   canvas counts as blocked, which is why `build.py` leaves a 40-unit margin — wide enough to survive). Free space narrower than that is a leftover gap between two rooms, not a
   corridor, and must not be walkable — otherwise A* happily threads the route through it and the
   drawn path hugs room walls in odd ways. Real corridors on these maps are ≥ 26 units wide and come
   back at full width after the opening. Then set cells inside any `walkways` rect to free.
3. A room is "reached" at any free cell within `INFLATE + REACH` (`REACH = 8`) of its outline.
4. A* with 8 neighbours, octile heuristic, no diagonal corner cutting. Multi-source (all cells of the
   start room) and multi-goal (all cells of the target room). Heuristic = octile distance to the
   bounding box of the goal cells; it never overestimates.
5. Smooth the grid path: from each kept point, jump to the farthest later point with a clear straight line.
6. Rooms boxed in by other rooms touch no corridor. `build.py` warns about them
   (`WARN unreachable`). The app should retry with a larger `REACH` (30, 60, 100) and tell the
   user it is routing to the nearest corridor point; if that also fails, say no route exists
   rather than draw one through walls.

Tuning: the fix for a route squeezing between rooms is `MIN_PASSAGE` (step 2), not the A*
heuristic or costs — A* only searches the grid it is given.

A* over this grid is the right tool: the walkable area is "all free space", not a corridor graph,
and the grid is small (~70k cells per floor), so a route takes a few ms. Dijkstra gives the same
path but explores more cells.

## Multiple floors

- One JSON per floor. Keep `floor_id` unique.
- Mark stairs/elevators with `kind` and give the same shaft the same `link` on every floor.
- Run `register.py` on all floors of a building. Afterwards every floor uses one coordinate
  system: same `width`/`height`, and a shaft's room center is at (nearly) the same x, y on every
  floor it reaches (`registration.max_residual` says how nearly). So the app can:
  - stack floors directly (same transform for every floor, only a vertical offset per `level`);
  - draw a connector as a vertical line between the two centers of the same `link`;
  - route across floors: route to a connector room with that `link` on the start floor, then from
    the room with the same `link` on the target floor.
- Registration uses a separate scale per axis (printed floor maps are rarely drawn to one scale),
  so one floor's proportions may change a little; angles don't — walls stay horizontal/vertical.
  Distances in units are comparable between floors only roughly; don't use them as meters.

## Source file `<stem>.src.json`

Input of `build.py`. Written by `draft.py`, then corrected by hand. **Photo pixel coordinates.**

```json
{"image": "tang-2.png", "floor_id": "tang-2", "floor_name": "Tầng 2",
 "frame_corners": [[33, 28], [1583, 10], [1577, 679], [23, 642]],
 "rooms": [
  {"name": "KHU VỰC PHÒNG MỔ", "name_en": "OPERATING ROOM", "polygon": [[30, 28], [130, 28], [130, 642], [30, 642]], "label_at": [80, 312]},
  {"name": "THANG BỘ 4", "name_en": "STAIRCASE 4", "kind": "stair", "link": "stair-4", "rect": [192, 557, 250, 644]}
 ],
 "labels": [{"name": "KHU KHÁM THEO YÊU CẦU", "name_en": "ON-DEMAND CLINIC", "at": [985, 545], "w": 110, "h": 60}],
 "walkways": []
}
```

- `frame_corners`: the four corners of the map frame **as seen in the photo**, order TL, TR, BR, BL.
  Pick corners of things that are one straight line on the real map: the outer edge of the leftmost
  and rightmost room columns, the top and bottom room rows.
- `rooms[].rect`: `[x0, y0, x1, y1]` shorthand for a rectangle; use `polygon` only for L/U/step
  shapes. The output always has `polygon`.
- `rooms[].polygon`: rectilinear, any winding (build fixes it). Small slants are snapped automatically.
- `labels[].w` / `h`: text box in photo px; build warps the whole box, so it stays in the same free space.
- `color` / `text_color` are optional; missing colors are sampled from the photo.
- Any extra room key (e.g. `kind`, `link`) is copied to the output unchanged.
