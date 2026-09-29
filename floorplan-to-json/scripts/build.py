"""Step 3: turn the hand-checked <stem>.src.json (photo pixel coords) into the final map JSON.

  1. perspective-correct: frame_corners (map frame as seen in the photo) -> true rectangle
  2. every wall exactly horizontal/vertical; same-side walls within SNAP px share one line
  3. facing walls of neighbouring rooms exactly GAP px apart
  4. rooms stacked in a row/column with near-equal sizes get equal sizes
  5. fill missing colors from the photo, pick readable text color
  6. validate: overlaps, rooms the walkable area can't reach -> printed as warnings

Usage: python build.py <stem>.src.json [--image IMG] [--out DIR]
  -> DIR/<floor_id>.json           final map (schema: references/schema.md)
  -> DIR/<floor_id>.preview.png    rooms + ids drawn on the corrected photo (for checking only)
"""
import argparse
from pathlib import Path

import cv2
import numpy as np

from common import dump_json, edges, from_edges, imread, imwrite, load_json, orthogonalize, signed_area, simplify

PAD = 40      # margin around the corrected map frame, px: the corridor around the outside of the building.
              # Must stay > MIN_PASSAGE + INFLATE or the passage-width rule closes it.
SNAP = 8      # same-side walls closer than this become one line
GAP = 3       # wall gap between neighbouring rooms
SAME = 0.06   # neighbours in a row/column whose sizes differ < 6% get equal size
# Walkable-grid check (mirrors the navigation reference in references/schema.md)
CELL, INFLATE, REACH = 4, 3, 8
MIN_PASSAGE = 20  # free space narrower than this is a gap between rooms, not a corridor


# ---------- 1. perspective ----------
def homography(corners):
    tl, tr, br, bl = np.float32(corners)
    w = (np.linalg.norm(tr - tl) + np.linalg.norm(br - bl)) / 2
    h = (np.linalg.norm(bl - tl) + np.linalg.norm(br - tr)) / 2
    dst = np.float32([[PAD, PAD], [PAD + w, PAD], [PAD + w, PAD + h], [PAD, PAD + h]])
    return cv2.getPerspectiveTransform(np.float32(corners), dst), int(round(w + 2 * PAD)), int(round(h + 2 * PAD)), \
        [PAD, PAD, int(round(PAD + w)), int(round(PAD + h))]


def warp_pt(Hm, pt):
    return cv2.perspectiveTransform(np.float32([[pt]]), Hm)[0, 0]


def rectify(Hm, pts):
    """Warp vertices, then each wall takes one coordinate (mean of its warped ends)."""
    w = [warp_pt(Hm, p) for p in pts]
    n = len(pts)
    val = {i: int(round((w[i][0] + w[(i + 1) % n][0]) / 2 if k in "LR" else (w[i][1] + w[(i + 1) % n][1]) / 2))
           for i, k, *_ in edges(pts)}
    return from_edges(pts, val)


# ---------- 2-3. snap walls ----------
def cluster(vals):
    """value -> median of its group; a group spans at most SNAP (no chaining)."""
    vals = sorted(set(vals))
    out, grp = {}, [vals[0]]
    for v in vals[1:] + [None]:
        if v is not None and v - grp[0] <= SNAP:
            grp.append(v)
            continue
        m = int(round(float(np.median(grp))))
        out.update({g: m for g in grp})
        if v is not None:
            grp = [v]
    return out


def regularize(polys):
    E = [(r, i, k, v, lo, hi) for r, p in enumerate(polys) for i, k, v, lo, hi in edges(p)]
    kind = {(r, i): k for r, i, k, *_ in E}
    new = {}
    for side in "LRTB":
        m = cluster([v for _, _, k, v, _, _ in E if k == side])
        for r, i, k, v, _, _ in E:
            if k == side:
                new[r, i] = m[v]
    for a, b in (("R", "L"), ("B", "T")):  # facing walls -> exactly GAP apart (move the right/bottom room)
        for r1, i1, k1, _, lo1, hi1 in E:
            if k1 != a:
                continue
            for r2, i2, k2, _, lo2, hi2 in E:
                if k2 == b and r2 != r1 and min(hi1, hi2) - max(lo1, lo2) > 5 \
                        and -SNAP <= new[r2, i2] - new[r1, i1] <= 3 * GAP:
                    old, target = new[r2, i2], new[r1, i1] + GAP
                    for key in [key for key in new if new[key] == old and kind[key] == b]:
                        new[key] = target
    return [from_edges(p, {i: new[r, i] for i, *_ in edges(p)}) for r, p in enumerate(polys)]


# ---------- 4. equal sizes ----------
def equalize(polys):
    box = {r: [min(x for x, _ in p), min(y for _, y in p), max(x for x, _ in p), max(y for _, y in p)]
           for r, p in enumerate(polys) if len(p) == 4}
    for ax in (0, 1):  # 0: rooms side by side in a row, 1: stacked in a column
        o = 1 - ax
        lines = {}
        for r, b in box.items():
            lines.setdefault((b[o], b[o + 2]), []).append(r)
        for rs in lines.values():
            rs.sort(key=lambda r: box[r][ax])
            run = [rs[0]]
            for r in rs[1:] + [None]:
                if r is not None and box[r][ax] - box[run[-1]][ax + 2] <= 2 * GAP:
                    run.append(r)
                    continue
                sizes = [box[q][ax + 2] - box[q][ax] for q in run]
                if len(run) > 1 and max(sizes) - min(sizes) < SAME * np.mean(sizes):
                    start, end = box[run[0]][ax], box[run[-1]][ax + 2]
                    size = (end - start - GAP * (len(run) - 1)) / len(run)
                    for j, q in enumerate(run):
                        box[q][ax] = round(start + j * (size + GAP))
                        box[q][ax + 2] = round(start + j * (size + GAP) + size)
                if r is not None:
                    run = [r]
    out = list(polys)
    for r, (x0, y0, x1, y1) in box.items():
        out[r] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    return out


# ---------- 5. colors ----------
def sample_color(photo, poly):
    m = np.zeros(photo.shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array(poly, np.int32)], 1)
    m = cv2.erode(m, np.ones((7, 7), np.uint8))  # stay off the edges
    px = photo[m > 0]
    if not len(px):
        return "#cccccc"
    b, g, r = np.median(px, axis=0).astype(int)
    return f"#{r:02x}{g:02x}{b:02x}"


def text_color(hex_color):
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return "#ffffff" if 0.299 * r + 0.587 * g + 0.114 * b < 140 else "#222222"


# ---------- 6. checks ----------
def check(data):
    W, H = data["width"], data["height"]
    masks, warn = [], []
    for rm in data["rooms"]:
        m = np.zeros((H, W), np.uint8)
        cv2.fillPoly(m, [np.array(rm["polygon"], np.int32)], 1)
        masks.append(m)
    for a in range(len(masks)):
        for b in range(a):
            o = int((masks[a] & masks[b]).sum())
            if o > 20:
                warn.append(f"overlap {o}px: #{b} {data['rooms'][b]['name']!r} <-> #{a} {data['rooms'][a]['name']!r}")
    # walkable grid, same rules as the app
    occ = np.zeros((H, W), np.uint8)
    for rm in data["rooms"]:
        p = np.array(rm["polygon"], np.int32)
        cv2.fillPoly(occ, [p], 1)
        cv2.polylines(occ, [p], True, 1, 2 * INFLATE)
    gy, gx = np.mgrid[0:H // CELL, 0:W // CELL]
    cy, cx = gy * CELL + CELL // 2, gx * CELL + CELL // 2
    free = occ[cy, cx] == 0  # only rooms block; the margin around the frame is a corridor
    k = 2 * (MIN_PASSAGE // CELL // 2) + 1  # opening: narrow gaps vanish, wide corridors keep full width
    free = cv2.morphologyEx(free.astype(np.uint8), cv2.MORPH_OPEN, np.ones((k, k), np.uint8),
                            borderType=cv2.BORDER_CONSTANT, borderValue=0).astype(bool)
    for w in data["walkways"]:  # explicit routes drawn over rooms stay walkable
        x0, y0, x1, y1 = w["rect"]
        free |= (cx >= x0) & (cx <= x1) & (cy >= y0) & (cy <= y1)
    _, lbl = cv2.connectedComponents(free.astype(np.uint8), connectivity=4)
    touch = []
    for rm in data["rooms"]:
        ring = np.zeros((H, W), np.uint8)
        cv2.polylines(ring, [np.array(rm["polygon"], np.int32)], True, 1, 2 * (INFLATE + REACH))
        touch.append(set(lbl[ring[cy, cx].astype(bool) & free].tolist()))
    counts = {}
    for t in touch:
        for c in t:
            counts[c] = counts.get(c, 0) + 1
    main = max(counts, key=counts.get) if counts else None  # the corridor network most rooms open onto
    bad = [i for i, t in enumerate(touch) if main not in t]
    for i in bad:
        warn.append(f"unreachable: #{i} {data['rooms'][i]['name']!r} (no corridor >= {MIN_PASSAGE} wide touches it: boxed in, sealed wing, or walls read too close)")
    return warn, bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--image", help="photo (default: 'image' field of src, next to src)")
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    srcp = Path(a.src)
    src = load_json(srcp)
    img = Path(a.image) if a.image else srcp.parent / src["image"]
    out = Path(a.out) if a.out else srcp.parent
    photo = imread(img)

    polys = []
    for i, r in enumerate(src["rooms"]):
        if "rect" in r and "polygon" not in r:  # shorthand for plain rectangles
            x0, y0, x1, y1 = r["rect"]
            r["polygon"] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
        if "polygon" not in r:
            raise SystemExit(f"room #{i} {r.get('name')!r}: needs 'rect' or 'polygon'")
        p = [list(map(int, v)) for v in r["polygon"]]
        if any(p[j][0] != p[j - 1][0] and p[j][1] != p[j - 1][1] for j in range(len(p))):
            fixed = orthogonalize(p)
            if not fixed:
                raise SystemExit(f"room #{i} {r.get('name')!r}: polygon is not rectilinear: {p}")
            print(f"note: room #{i} {r.get('name')!r} snapped to horizontal/vertical edges")
            p = fixed
        if signed_area(p) < 0:
            p.reverse()
        polys.append(p)

    Hm, W, H, frame = homography(src["frame_corners"])
    polys = [simplify(p) for p in equalize(regularize([rectify(Hm, p) for p in polys]))]
    warped = cv2.warpPerspective(cv2.medianBlur(photo, 5), Hm, (W, H))

    rooms = []
    for i, (r, p) in enumerate(zip(src["rooms"], polys)):
        if len(p) < 4 or signed_area(p) <= 0 or any(hi <= lo for *_, lo, hi in edges(p)):
            raise SystemExit(f"room #{i} {r.get('name')!r} collapsed after snapping (walls closer than SNAP?): {p}")
        color = r.get("color") or sample_color(warped, p)
        room = {"id": i, "name": r.get("name", ""), "name_en": r.get("name_en", "")}
        room.update({k: v for k, v in r.items() if k not in ("name", "name_en", "polygon", "rect", "color", "text_color", "label_at")})
        room.update({"color": color, "text_color": r.get("text_color") or text_color(color), "polygon": p})
        if r.get("label_at"):
            room["label_at"] = [int(v) for v in warp_pt(Hm, r["label_at"])]
        rooms.append(room)

    def rect(rc):
        (x0, y0), (x1, y1) = warp_pt(Hm, rc[:2]), warp_pt(Hm, rc[2:])
        return [int(min(x0, x1)), int(min(y0, y1)), int(max(x0, x1)), int(max(y0, y1))]

    def label(lb):  # center and text box are given in photo px: warp the box, not just the center
        cx, cy, w, h = *lb["at"], lb.get("w", 120), lb.get("h", 30)
        x0, y0, x1, y1 = rect([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2])
        return {**lb, "at": [(x0 + x1) // 2, (y0 + y1) // 2], "w": x1 - x0, "h": y1 - y0}

    data = {
        "floor_id": src.get("floor_id") or img.stem,
        "floor_name": src.get("floor_name", ""),
        "width": W, "height": H, "frame": frame,
        "rooms": rooms,
        "labels": [label(lb) for lb in src.get("labels", [])],
        "walkways": [{**w, "rect": rect(w["rect"])} for w in src.get("walkways", [])],
    }
    warn, bad = check(data)
    dst = out / f"{data['floor_id']}.json"
    dump_json(dst, data, one_per_line=("rooms", "labels", "walkways"))

    prev = cv2.warpPerspective(photo, Hm, (W, H))
    for rm in rooms:
        p = np.array(rm["polygon"], np.int32)
        cv2.polylines(prev, [p], True, (255, 0, 255) if rm["id"] in bad else (0, 0, 255), 2)
        cv2.putText(prev, str(rm["id"]), tuple(p.min(0) + 4), 0, 0.45, (0, 0, 160), 1, cv2.LINE_AA)
    for w in data["walkways"]:
        cv2.rectangle(prev, tuple(w["rect"][:2]), tuple(w["rect"][2:]), (0, 160, 0), 2)
    imwrite(out / f"{data['floor_id']}.preview.png", prev)

    print(f"{len(rooms)} rooms -> {dst}")
    print(f"preview -> {out / (data['floor_id'] + '.preview.png')}")
    for w in warn:
        print("WARN", w)


if __name__ == "__main__":
    main()
