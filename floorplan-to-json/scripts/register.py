"""Step 4 (multi-floor): put every floor into one shared building coordinate system.

Floors come from different photos/drawings, so their coordinates don't line up. Stairs and
elevators are the only things known to sit in the same place on every floor, so each floor is
fitted onto the floors already placed using the centers of rooms with the same `link`:

    x' = sx * x + tx,   y' = sy * y + ty      (least squares over the shared links)

Separate sx / sy on purpose: printed floor maps are often not drawn to the same scale (on the
tang-2 / tang-3 example the horizontal and vertical ratios differ by 40 %). There is no rotation or
shear, so every wall stays exactly horizontal/vertical and rooms stay rectangles.

Afterwards all floors are shifted into one canvas: same `width` / `height` for every floor, and a
stair on floor 2 has (almost) the same x, y as that stair on floor 3.

Usage: python register.py <floor.json> <floor.json> ... [--ref FLOOR_ID] [--out DIR]
  inputs: build.py outputs (per-floor coords). Order doesn't matter; `level` = trailing number of
          floor_id (tang-3 -> 3), else the argument order.
  -> DIR/<floor_id>.json   same schema + "level" + "registration" (default DIR: ./building)
"""
import argparse
import re
from pathlib import Path

import numpy as np

from build import check
from common import dump_json, load_json

MAX_RESIDUAL = 25  # a shared stair/elevator further off than this after fitting is probably a wrong `link`


def link_centers(d, M=None):
    """link -> center of that room's bounding box (optionally mapped by (sx, sy, tx, ty))."""
    out = {}
    for r in d["rooms"]:
        if r.get("link"):
            p = np.array(r["polygon"], float)
            c = (p.min(0) + p.max(0)) / 2
            out[r["link"]] = c if M is None else c * M[:2] + M[2:]
    return out


def fit(P, Q):
    """Per-axis least squares: Q ~ S * P + T. Returns (sx, sy, tx, ty)."""
    pm, qm = P.mean(0), Q.mean(0)
    den = ((P - pm) ** 2).sum(0)
    if (den < 1e-6).any():
        raise ValueError("shared links are all in one row/column; need spread in both x and y")
    S = ((P - pm) * (Q - qm)).sum(0) / den
    return np.array([*S, *(qm - S * pm)])


def transform(d, M, shift):
    sx, sy, tx, ty = M
    X = lambda x: int(round(sx * x + tx + shift[0]))
    Y = lambda y: int(round(sy * y + ty + shift[1]))
    out = dict(d)
    out["rooms"] = []
    for r in d["rooms"]:
        r = dict(r)
        r["polygon"] = [[X(x), Y(y)] for x, y in r["polygon"]]
        if r.get("label_at"):
            r["label_at"] = [X(r["label_at"][0]), Y(r["label_at"][1])]
        out["rooms"].append(r)
    out["labels"] = [{**lb, "at": [X(lb["at"][0]), Y(lb["at"][1])],
                      "w": int(round(lb.get("w", 120) * sx)), "h": int(round(lb.get("h", 30) * sy))}
                     for lb in d.get("labels", [])]
    rect = lambda q: [X(q[0]), Y(q[1]), X(q[2]), Y(q[3])]
    out["walkways"] = [{**w, "rect": rect(w["rect"])} for w in d.get("walkways", [])]
    out["frame"] = rect(d["frame"])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("floors", nargs="+")
    ap.add_argument("--ref", help="floor_id kept at scale 1 (default: lowest level)")
    ap.add_argument("--out", default="building")
    a = ap.parse_args()

    floors = [load_json(p) for p in a.floors]
    for i, d in enumerate(floors):
        if "registration" in d:
            raise SystemExit(f"{a.floors[i]} is already registered; pass the build.py output instead")
        m = re.search(r"(\d+)\s*$", d["floor_id"])
        d["level"] = int(m.group(1)) if m else i
    floors.sort(key=lambda d: d["level"])
    ref = next((d for d in floors if d["floor_id"] == a.ref), floors[0]) if a.ref else floors[0]

    # Place floors one by one, each against all floors already placed (so a floor can hang off any
    # neighbour that shares at least two shafts with it).
    placed = {ref["floor_id"]: np.array([1.0, 1.0, 0.0, 0.0])}
    info = {ref["floor_id"]: {"reference": ref["floor_id"], "links": [], "rms": 0.0, "max_residual": 0.0}}
    todo = [d for d in floors if d is not ref]
    while todo:
        progress = False
        for d in list(todo):
            known = {}
            for e in floors:
                if e["floor_id"] in placed:
                    known.update({k: v for k, v in link_centers(e, placed[e["floor_id"]]).items() if k not in known})
            own = link_centers(d)
            shared = sorted(set(own) & set(known))
            if len(shared) < 2:
                continue
            P = np.array([own[k] for k in shared])
            Q = np.array([known[k] for k in shared])
            try:
                M = fit(P, Q)
            except ValueError as e:
                raise SystemExit(f"{d['floor_id']}: {e}")
            res = np.linalg.norm(P * M[:2] + M[2:] - Q, axis=1)
            placed[d["floor_id"]] = M
            info[d["floor_id"]] = {"reference": ref["floor_id"], "links": shared,
                                   "rms": round(float(np.sqrt((res ** 2).mean())), 1),
                                   "max_residual": round(float(res.max()), 1)}
            print(f"{d['floor_id']}: sx={M[0]:.3f} sy={M[1]:.3f} via {len(shared)} shafts, rms {info[d['floor_id']]['rms']}")
            for k, r in zip(shared, res):
                flag = "  <-- check this link" if r > MAX_RESIDUAL else ""
                print(f"    {k:18s} off by {r:5.1f}{flag}")
            todo.remove(d)
            progress = True
        if not progress:
            names = ", ".join(d["floor_id"] for d in todo)
            raise SystemExit(f"cannot place {names}: needs >= 2 stairs/elevators with the same `link` "
                             f"as an already placed floor")

    # One canvas for all floors: union of every mapped canvas, shifted to start at (0, 0).
    boxes = []
    for d in floors:
        M = placed[d["floor_id"]]
        c = np.array([[0, 0], [d["width"], d["height"]]], float) * M[:2] + M[2:]
        boxes.append(c)
    lo = np.min([b.min(0) for b in boxes], axis=0)
    hi = np.max([b.max(0) for b in boxes], axis=0)
    shift = -lo
    W, H = (int(np.ceil(v)) for v in hi - lo)

    out = Path(a.out)
    for d in floors:
        M = placed[d["floor_id"]]
        r = transform(d, M, shift)
        r["width"], r["height"] = W, H
        r["registration"] = {**info[d["floor_id"]], "scale": [round(float(M[0]), 4), round(float(M[1]), 4)],
                             "offset": [round(float(M[2] + shift[0]), 1), round(float(M[3] + shift[1]), 1)]}
        head = ["floor_id", "floor_name", "level", "width", "height", "frame", "registration"]
        r = {**{k: r[k] for k in head}, **{k: v for k, v in r.items() if k not in head}}
        warn, _ = check(r)
        dump_json(out / f"{d['floor_id']}.json", r, one_per_line=("rooms", "labels", "walkways"))
        print(f"-> {out / (d['floor_id'] + '.json')}  (level {d['level']}, canvas {W}x{H})")
        for w in warn:
            print("   WARN", w)


if __name__ == "__main__":
    main()
