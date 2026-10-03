"""Additions on top of the SWE skill `floorplan-to-json/` (not modified, only imported).

1. "You are here" point: Codex writes it in <stem>.src.json (photo px); we map it into the
   build.py output (corrected px) and, for a building, into the register.py output.
2. Layer-1 checks: rule-based checks that build.py does not do (names, stair/elevator links,
   you-are-here position, room count vs draft, links shared across floors).
3. Meter scale per floor, from measurements (Google Maps, walk, floor tiles) in the config.
4. Crop check: is a proposed crop of the phone photo exactly the map area?

Output stays the skill schema (references/schema.md) plus two OPTIONAL top-level keys:
    "you_are_here": {"at": [x, y], "label_at": [x, y] | null}
    "scale": {"px_per_m": [sx, sy], "source": "gmaps", "error_pct": 10, "refs": 2}
Apps that don't know the keys simply ignore them; every existing key is unchanged.
"""
import re
import sys
from pathlib import Path

import cv2
import numpy as np

REPO = Path(__file__).resolve().parents[1]
SKILL = REPO / "floorplan-to-json"
sys.path.insert(0, str(SKILL / "scripts"))

from build import homography, warp_pt  # noqa: E402  (SWE skill)
from common import dump_json, load_json  # noqa: E402,F401  (re-exported for run.py)
from common import imread as load_image, imwrite as save_image  # noqa: E402,F401

ROOMS_ONE_PER_LINE = ("rooms", "labels", "walkways")
LINK_RE = re.compile(r"^(stair-[a-z0-9-]+|elevator-[A-Z]+)$")
MAX_RESIDUAL = 25  # same threshold as register.py
INFO_KINDS = {"empty_name", "no_you_are_here"}  # reported, but not sent to Codex refine
AXIS_RATIO = 4      # a reference segment counts for one axis if it is 4x longer along it than across
DEFAULT_ERROR_PCT = 10


# ---------- you are here ----------
def add_you_are_here(src, built):
    """Warp src['you_are_here'] (photo px) into build.py coordinates. Returns the new floor dict."""
    yah = src.get("you_are_here")
    if not yah:
        return built
    Hm = homography(src["frame_corners"])[0]
    to_map = lambda p: [int(round(v)) for v in warp_pt(Hm, p)] if p else None
    out = {k: v for k, v in built.items() if k not in ("rooms", "labels", "walkways")}
    out["you_are_here"] = {"at": to_map(yah["at"]), "label_at": to_map(yah.get("label_at"))}
    out.update({k: built[k] for k in ROOMS_ONE_PER_LINE if k in built})
    return out


def register_extras(registered, built):
    """register.py copies unknown top-level keys unchanged, so re-map ours with its scale/offset."""
    sx, sy = registered["registration"]["scale"]
    tx, ty = registered["registration"]["offset"]
    yah = built.get("you_are_here")
    if yah:
        move = lambda p: [int(round(sx * p[0] + tx)), int(round(sy * p[1] + ty))] if p else None
        registered["you_are_here"] = {"at": move(yah["at"]), "label_at": move(yah.get("label_at"))}
    if built.get("scale"):  # map px were stretched by (sx, sy), so px per meter stretch the same way
        px = built["scale"]["px_per_m"]
        registered["scale"] = {**built["scale"], "px_per_m": [round(px[0] * sx, 3), round(px[1] * sy, 3)]}
    return registered


# ---------- preview marks ----------
LABEL_COLOR = (200, 90, 0)  # BGR blue: area captions (labels[]), build.py draws only rooms in red
YAH_COLOR = (0, 170, 0)     # BGR green: you-are-here pin tip


def mark_preview(img, floor):
    """Draw what build.py's preview leaves out: labels[] boxes and the you-are-here point. Returns img."""
    for i, lb in enumerate(floor.get("labels", [])):
        (x, y), w, h = lb["at"], lb.get("w", 0), lb.get("h", 0)
        cv2.rectangle(img, (x - w // 2, y - h // 2), (x + w // 2, y + h // 2), LABEL_COLOR, 2)
        cv2.putText(img, f"L{i}", (x - w // 2, y - h // 2 - 4), 0, 0.45, LABEL_COLOR, 1, cv2.LINE_AA)
    if (floor.get("you_are_here") or {}).get("at"):
        cv2.circle(img, tuple(floor["you_are_here"]["at"]), 7, YAH_COLOR, 3)
    return img


# ---------- layer-1 checks ----------
def inside_room(floor, pt):
    """Index of the first room polygon containing pt, or None."""
    for i, r in enumerate(floor["rooms"]):
        if cv2.pointPolygonTest(np.array(r["polygon"], np.int32), (float(pt[0]), float(pt[1])), False) >= 0:
            return i
    return None


def check_floor(floor, draft_count=None):
    """Checks on one build.py output. Returns a list of error dicts (empty = pass)."""
    errs = []
    add = lambda kind, detail, room_id=None: errs.append({"room_id": room_id, "kind": kind, "detail": detail})
    seen_links = {}
    for r in floor["rooms"]:
        name, kind, link = r.get("name", ""), r.get("kind"), r.get("link")
        up = name.upper()
        if not name.strip():
            add("empty_name", "room has no name (fine only for an unnamed colored block)", r["id"])
        if ("THANG MÁY" in up or "THANG KHÁCH" in up) and kind != "elevator":
            add("wrong_kind_or_link", f"{name!r} looks like an elevator but kind={kind!r}", r["id"])
        if "THANG BỘ" in up and kind != "stair":
            add("wrong_kind_or_link", f"{name!r} looks like a stair but kind={kind!r}", r["id"])
        if kind in ("stair", "elevator"):
            if not link:
                add("wrong_kind_or_link", f"{kind} without link", r["id"])
            elif not LINK_RE.match(link) or not link.startswith(kind):
                add("wrong_kind_or_link", f"link {link!r} breaks the naming rule (stair-<n>, elevator-<DOOR LETTERS>)", r["id"])
            elif link in seen_links:
                add("wrong_kind_or_link", f"link {link!r} also used by room #{seen_links[link]}", r["id"])
            if link:
                seen_links.setdefault(link, r["id"])
    yah = floor.get("you_are_here")
    if not yah or not yah.get("at"):
        add("no_you_are_here", "no you_are_here: the app asks the user where they stand")  # optional
    else:
        x, y = yah["at"]
        if not (0 <= x < floor["width"] and 0 <= y < floor["height"]):
            add("you_are_here", f"point {yah['at']} is outside the canvas")
        elif (i := inside_room(floor, yah["at"])) is not None:
            add("you_are_here", f"point {yah['at']} is inside room #{i}; it must be in free (walkable) space", i)
    if draft_count and len(floor["rooms"]) < 0.8 * draft_count:
        add("count", f"{len(floor['rooms'])} rooms but the automatic draft found {draft_count}; rooms may be missing")
    return errs


def check_building(floors):
    """Checks across registered floors: every link should appear on >= 2 floors."""
    errs = []
    if len(floors) < 2:
        return errs
    where = {}
    for f in floors:
        for r in f["rooms"]:
            if r.get("link"):
                where.setdefault(r["link"], []).append(f["floor_id"])
        reg = f.get("registration", {})
        if reg.get("max_residual", 0) > MAX_RESIDUAL:
            errs.append({"floor_id": f["floor_id"], "kind": "registration",
                         "detail": f"max residual {reg['max_residual']} > {MAX_RESIDUAL}: a shared link is probably wrong"})
    for link, fl in sorted(where.items()):
        if len(fl) == 1:
            errs.append({"floor_id": fl[0], "kind": "wrong_kind_or_link",
                         "detail": f"link {link!r} exists only on {fl[0]}; same shaft named differently on another floor?"})
    return errs


# ---------- meter scale (optional key, filled from survey measurements) ----------
SOURCE_ERROR_PCT = {"tiles": 3, "walk": 5, "gmaps": 10}  # rough default error of each kind of measurement
SOURCE_RANK = ["tiles", "walk", "gmaps"]               # better sources first


def _anchor(floor, a):
    """A point given as [x, y] or as a stair/elevator link id (center of that room)."""
    if isinstance(a, str):
        p = next((np.array(r["polygon"], float) for r in floor["rooms"] if r.get("link") == a), None)
        if p is None:
            raise ValueError(f"scale ref: no room with link {a!r}")
        return (p.min(0) + p.max(0)) / 2
    return np.array(a, float)


def compute_scale(floor, refs):
    """px_per_m per axis from measured references. Printed maps are often not to scale, so x and y differ.

    refs: [{"span": "frame_width" | "frame_height", "meters": m, "source": "gmaps"},
           {"from": "stair-1" | [x, y], "to": ..., "meters": m, "source": "walk"}]
    Returns {"px_per_m": [sx, sy], "source", "error_pct", "refs"} or None.
    """
    est = {0: [], 1: []}  # axis -> [(source, px_per_m)]
    x0, y0, x1, y1 = floor["frame"]
    for r in refs or []:
        src, m = r.get("source", "gmaps"), float(r["meters"])
        if r.get("span") == "frame_width":
            est[0].append((src, (x1 - x0) / m))
        elif r.get("span") == "frame_height":
            est[1].append((src, (y1 - y0) / m))
        else:
            dx, dy = np.abs(_anchor(floor, r["to"]) - _anchor(floor, r["from"]))
            if dx >= AXIS_RATIO * dy:
                est[0].append((src, dx / m))
            elif dy >= AXIS_RATIO * dx:
                est[1].append((src, dy / m))
            # diagonal segments mix both axes; skipped on purpose
    out, used = [], []
    for ax in (0, 1):
        if not est[ax]:
            out.append(None)
            continue
        best = min(SOURCE_RANK.index(s) if s in SOURCE_RANK else 99 for s, _ in est[ax])
        vals = [v for s, v in est[ax] if (SOURCE_RANK.index(s) if s in SOURCE_RANK else 99) == best]
        src = SOURCE_RANK[best] if best < 99 else "other"
        spread = (max(vals) - min(vals)) / np.mean(vals) * 50 if len(vals) > 1 else 0
        out.append(float(np.mean(vals)))
        used.append((src, max(SOURCE_ERROR_PCT.get(src, DEFAULT_ERROR_PCT), spread)))
    if out == [None, None]:
        return None
    err = max(e for _, e in used)
    if None in out:  # one axis unknown: assume the same scale, with double the error
        out = [v if v is not None else next(o for o in out if o is not None) for v in out]
        err *= 2
    return {"px_per_m": [round(out[0], 3), round(out[1], 3)], "source": "+".join(sorted({s for s, _ in used})),
            "error_pct": round(err, 1), "refs": len(refs)}


def add_scale(floor, refs):
    """Add the optional `scale` key (before `rooms`, so the file stays readable). No refs -> unchanged."""
    sc = compute_scale(floor, refs)
    if not sc:
        return floor
    out = {k: v for k, v in floor.items() if k not in ROOMS_ONE_PER_LINE}
    out["scale"] = sc
    out.update({k: floor[k] for k in ROOMS_ONE_PER_LINE if k in floor})
    return out


def route_meters(points, scale):
    """Length in meters of a polyline in map px, using the per-axis scale."""
    sx, sy = scale["px_per_m"]
    d = np.diff(np.array(points, float), axis=0)
    return float(np.hypot(d[:, 0] / sx, d[:, 1] / sy).sum())


# ---------- crop check (validates a crop box proposed by Codex or typed in the config) ----------
CROP_STRIP = 0.02    # depth of the band checked along each edge, fraction of the crop WIDTH. draft.py samples
                     # the background 20..28 px inside the edge of a 1600-px-wide image (1.75 %), so the
                     # whole band must be plain background or draft.py takes a room color as background
CROP_MATCH = 0.85    # share of strip pixels that must be close to the common background color
CROP_DIST = 14       # Lab distance counted as "same color"
CROP_CONTENT = 0.15  # share of the crop that must differ from the background (the rooms)


def check_crop(img, box):
    """True if all four edges of the crop are plain map background (nothing cut, no wall/logo/other board)
    and the inside has colored blocks. Returns (ok, reason)."""
    H, W = img.shape[:2]
    x0, y0, x1, y1 = box
    if not (0 <= x0 < x1 <= W and 0 <= y0 < y1 <= H) or (x1 - x0) < 0.2 * W or (y1 - y0) < 0.2 * H:
        return False, f"box {box} is outside the photo or too small"
    lab = cv2.cvtColor(cv2.medianBlur(img[y0:y1, x0:x1], 5), cv2.COLOR_BGR2LAB).astype(np.float32)
    h, w = lab.shape[:2]
    t = max(3, int(CROP_STRIP * w))
    strips = {"top": lab[:t], "bottom": lab[-t:], "left": lab[:, :t], "right": lab[:, -t:]}
    bg = np.median(np.concatenate([s.reshape(-1, 3) for s in strips.values()]), axis=0)
    for side, s in strips.items():
        share = float((np.linalg.norm(s - bg, axis=2) < CROP_DIST).mean())
        if share < CROP_MATCH:
            return False, f"{side} edge is not plain background ({share:.0%} matches): it cuts a room or includes wall/logo"
    content = float((np.linalg.norm(lab - bg, axis=2) >= CROP_DIST).mean())
    if content < CROP_CONTENT:
        return False, f"only {content:.0%} of the crop differs from the background: no map inside?"
    return True, "ok"


CROP_NUDGE = (0, 20, 40, 60, 80, 100)  # px (full photo) to grow a proposed box on every side


def nudge_crop(img, box):
    """A model reads the box off a downscaled overview, so an edge can land a few px on the map's thin
    frame line. Grow the box outward step by step until check_crop accepts it. Returns (box, reason)."""
    H, W = img.shape[:2]
    why = ""
    for d in CROP_NUDGE:
        b = [max(0, box[0] - d), max(0, box[1] - d), min(W, box[2] + d), min(H, box[3] + d)]
        ok, why = check_crop(img, b)
        if ok:
            return b, f"ok after growing {d} px"
    return None, why
