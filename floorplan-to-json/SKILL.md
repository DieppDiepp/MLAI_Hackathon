---
name: floorplan-to-json
description: Turn a photo or image (PNG/JPG) of a colored indoor floor-plan / building directory map (hospital, mall, office, campus floor, "sơ đồ tầng", "bản đồ tầng") into a clean JSON of room polygons with exact names, colors and walkable-area data for drawing the map and routing between rooms in an app (e.g. Kotlin Jetpack Compose, Android, iOS, web). Use this whenever the user gives a floor-map image and wants polygons, room coordinates, a vector map, map data for indoor navigation / wayfinding / "dẫn đường" / "tìm đường", or asks to "extract polygon", "số hoá sơ đồ", "dựng map từ ảnh", even if they don't say JSON.
---

# Floor plan image → map JSON

Input: one image of a floor map made of flat colored room blocks with printed names
(often a slightly skewed phone photo). Output: `<floor_id>.json` — rooms as axis-aligned polygons,
Vietnamese + English names exactly as printed, colors, area captions, walkways. Schema and the
navigation rules the app must follow: `references/schema.md` (read it before step 2).

No HTML/UI is produced; the consumer app renders the JSON itself.

Finished examples live in `examples/` — for each floor: `<id>.png` (input photo), `<id>.src.json`
(hand-checked source, the target quality for step 2), `<id>.json` (output), `<id>.preview.png`.
`tang-2`: dense colored blocks, L-shaped rooms, rooms boxed in by other rooms. `tang-3`: pale rooms,
numbered patient-room rows, outline-only corridors, strong keystone (uses the `rect` shorthand).
`examples/building/`: both floors after step 4, in one shared coordinate system.

## Why the workflow looks like this

Automatic segmentation alone gets ~80% of rooms roughly right: pale rooms close to the background
color vanish, same-colored neighbours merge, text blobs become fake rooms, and it cannot read names.
So: a script drafts, **you correct by eye on zoomed gridded crops** (this is where quality comes
from), and a second script does the geometry that humans are bad at — perspective correction,
exact alignment, equal spacing, validation. For a building with several floors, a third script lines
the floors up on their shared stairs and elevators.

## Setup

Python ≥ 3.10 with `opencv-python` and `numpy` (`scripts/requirements.txt`). Reuse an existing
virtual env if the project has one; otherwise create one next to the image:

```
python -m venv .venv
.venv/Scripts/python -m pip install -r <skill>/scripts/requirements.txt     # Windows
.venv/bin/python -m pip install -r <skill>/scripts/requirements.txt         # macOS/Linux
```

Run scripts from anywhere; pass paths explicitly. Scripts print UTF-8 names — on Windows set
`PYTHONIOENCODING=utf-8` if the console complains.

## Step 1 — automatic draft

```
python <skill>/scripts/draft.py <image> [--out DIR]
```

Writes `<stem>.src.json` (photo pixel coordinates, names empty) and `debug/<stem>/`
(`1_gaps`, `2_detext`, `3_quantized`, `4_rooms`, `5_overlay`). Look at `5_overlay.png` next to the
original to see what the draft got and missed.

## Step 2 — correct by eye (the important part)

```
python <skill>/scripts/crops.py <image> --src <stem>.src.json            # all tiles
python <skill>/scripts/crops.py <image> --src <stem>.src.json --region X0 Y0 X1 Y1   # one zoom box
```

Tiles are zoomed with a grid in **original image pixels** (grey every 10, green every 50, red +
number every 100) and show the draft polygons in red with their index. Tiles on the last row/column
overlap their neighbour so every tile has the same zoom. Read every tile, then rewrite `rooms` in
`<stem>.src.json`.

The red draft outlines cover small print. To read names, zoom the same box **without** `--src`
(`--region` on a strip of ~300–550 px width); tiny English lines usually need a box ≤ 200 px wide.

- **One entry per colored (filled) block**, including unnamed blocks, toilets, stairs, elevators,
  small kiosks/desks, numbered patient rooms. Skip arrows, icons, the legend/"CHÚ THÍCH | NOTE"
  panel, "you are here" markers, and **areas drawn only as a thin white outline with no fill**
  (corridors, lobbies, back-of-house) — those are walkable free space.
- **Shape**: `"rect": [x0, y0, x1, y1]` for rectangles (most rooms), or `"polygon"` with only the
  corners for L/U/step shapes (6 or 8 points, clockwise). Take the outer edge of the fill; ignore
  rounded corners, drop shadows and notches smaller than ~8 px (they get snapped away anyway).
- **Coordinates as seen in the photo.** Don't straighten the skew yourself — `build.py` does that
  from `frame_corners`. Just be consistent: neighbours separated by a thin white line are ~3 px
  apart; blocks that visibly share a wall use the same coordinate.
- **Names verbatim** with full Vietnamese diacritics: `name` = the bold Vietnamese line,
  `name_en` = the English line under it. Keep abbreviations and case as printed (`P. KHÁM TIỀN MÊ`,
  `Waiting Area`). Rooms labelled only by a number get that number as `name` (`"301"`, `"07"`) and
  `name_en: ""`. If unreadable, zoom with `--region`; if still unreadable, leave `""` and report it —
  don't fill in a guess from another floor, the app would show it as fact.
- **Same caption twice** (a department name printed in two places) → two `labels` entries.
- **Stairs/elevators**: add `"kind": "stair"` / `"elevator"` and a `"link"` id that will match the
  same shaft on other floors (e.g. `THANG BỘ 1` → `"stair-1"`, `THANG MÁY` E/F → `"elevator-EF"`).
- **L-shaped / notched rooms**: add `"label_at": [x, y]` inside the widest bar so the name fits.
- **Nested blocks** (a desk printed on top of a bigger room): keep both; the smaller one after the
  bigger one.
- `frame_corners`: TL, TR, BR, BL of the map frame in the photo. Find a long column of rooms on the
  left and on the right whose outer edge is one straight wall on the real map, read two points on
  each edge, and extend those lines to the top and bottom of the building. The x of a "vertical"
  edge drifting 10–30 px from top to bottom is normal (keystone); that drift is exactly what these
  corners correct. The frame may extend past the last room into empty space. The frame is not a
  wall: `build.py` adds a 40-unit margin around it that counts as the outer corridor, so rooms on
  the edge of the building stay reachable from outside.
- `labels`: area captions printed in free space (department names, halls), with a box `w`/`h` that
  stays inside the free space.
- `walkways`: normally leave `[]`. The walkable area is the free space between rooms, and any free
  strip narrower than 20 units (a leftover gap between two blocks) is blocked on purpose — routes
  threaded through such gaps look broken. Don't add a walkway to "open" a gap or to connect a
  wing that the map shows sealed off; a dashed evacuation arrow printed across a block is not a
  corridor. Add one only if the user confirms a real passage the drawing doesn't show as free space.
- Fill `floor_id` (short, ascii, unique per floor, e.g. `tang-2`) and `floor_name` (`Tầng 2`).

Typical misses of the draft: beige/cream toilets and pale grey/blue rooms, rows of same-color
rooms merged in pairs (patient-room rows especially), rooms split by big text, fake blobs from
icons. Work tile by tile and save the file as you go — floors have 50–100 rooms. For a row of equal
rooms, read each room's left/right edge; `build.py` evens out sizes that differ by < 6 %.

## Step 3 — build and validate

```
python <skill>/scripts/build.py <stem>.src.json [--image IMG] [--out DIR]
```

Writes `<floor_id>.json` and `<floor_id>.preview.png` (rooms + ids over the perspective-corrected
photo). Then:

1. Open the preview. Every block of the map should have a red outline that hugs it. Fix `src`
   and rebuild if not.
2. Read the warnings:
   - `WARN overlap` — fine only for nested blocks printed that way; otherwise fix the coordinates.
   - `WARN unreachable` — the room touches no corridor at least 20 units wide. First check the
     coordinates: two blocks read a few px too close can close a real corridor (a corridor on the
     photo is ≥ ~25 px wide). If the room is genuinely boxed in or its wing is sealed on the map,
     leave it and list it in the report; the app falls back to the nearest corridor point or says
     there is no route. Ask the user before adding a `walkways` entry.
   - `collapsed after snapping` — two walls of one room are closer than 8 px; recheck that room.
3. Rebuild until the preview is right and only acceptable warnings remain.

## Step 4 — several floors: one shared coordinate system

Each floor comes out of `build.py` in its own coordinates, so floor 2 and floor 3 don't line up. When
the user has (or will have) more than one floor of the same building, register them:

```
python <skill>/scripts/register.py <floor>.json <floor>.json ... [--ref FLOOR_ID] [--out building]
```

It fits every floor onto the others through the centers of stairs/elevators with the same `link`
(needs ≥ 2 shared shafts per floor, spread in x and y), then writes all floors into one canvas under
`--out`: same `width`/`height`, a stair sits at the same x, y on every floor, plus `level` and
`registration` (scale, offset, links used, residuals). Scale is fitted separately in x and y
because printed floor maps are often not drawn to the same scale; there is no rotation or shear, so
walls stay horizontal/vertical and rooms stay rectangles.

- Inputs are the plain `build.py` outputs; rerun `register.py` on all floors whenever one floor is
  rebuilt or a floor is added (it refuses files that are already registered).
- Read the residual per shaft. A few px to ~15 px is normal. A shaft flagged `<-- check this link`
  usually has the wrong `link` id (e.g. two different stairs both called `stair-1`): fix the id in
  that floor's `src.json`, rebuild, register again.
- `level` = trailing number of `floor_id` (`tang-3` → 3). The lowest level is the reference.
- "cannot place …" = that floor shares fewer than 2 `link`s with the others; check the stair and
  elevator names/links on both floors before giving up.

## Deliver

Give the user the path of `<floor_id>.json` (or the `building/` folder for several floors) and a
short report: room count, rooms with unreadable names (if any), remaining warnings and why they are
acceptable, and for several floors the registration residuals. Keep `<stem>.src.json` next to it —
it's the editable source; rerun `build.py` (and `register.py`) after any change.
