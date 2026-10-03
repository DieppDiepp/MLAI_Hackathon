"""Register floor maps into one building frame and copy them to the backend (src/backend/data/).

Why not plain register.py: it fits each floor against the stair/elevator centers of the LOWEST
floor already placed, so adding tang-1 makes tang-3 hang off tang-1 instead of tang-2. Each Hoan My
board is drawn differently (stair-1 to elevator-AB is 132 px on floor 1, 194 px on floor 2), so
chaining adds error. Here every floor is fitted straight onto the reference floor's shafts, using
register.py's own fit/transform (the SWE skill folder stays untouched).

Usage:
  uv run python generate_map_pipeline/tools/sync_backend.py <floor.json> ... [--ref tang-2] [--out src/backend/data]
  inputs: build.py outputs (with you_are_here added), e.g. runs/hoanmy_thuduc/tang-1_claude/tang-1.json
"""
import argparse
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import extras  # noqa: E402  (also puts the skill scripts on sys.path)
from build import check  # noqa: E402
from register import MAX_RESIDUAL, fit, link_centers, transform  # noqa: E402

HEAD = ["floor_id", "floor_name", "level", "width", "height", "frame", "registration"]


def register_to_ref(floors, ref_id):
    """Fit every floor onto the reference floor's shafts. Returns floors in the shared frame."""
    ref = next(d for d in floors if d["floor_id"] == ref_id)
    known = link_centers(ref)
    placed, info = {}, {}
    for d in floors:
        if d is ref:
            placed[ref_id] = np.array([1.0, 1.0, 0.0, 0.0])
            info[ref_id] = {"reference": ref_id, "links": [], "rms": 0.0, "max_residual": 0.0}
            continue
        own = link_centers(d)
        shared = sorted(set(own) & set(known))
        if len(shared) < 2:
            raise SystemExit(f"{d['floor_id']}: needs >= 2 stairs/elevators shared with {ref_id}")
        P, Q = np.array([own[k] for k in shared]), np.array([known[k] for k in shared])
        M = fit(P, Q)
        res = np.linalg.norm(P * M[:2] + M[2:] - Q, axis=1)
        placed[d["floor_id"]] = M
        info[d["floor_id"]] = {"reference": ref_id, "links": shared,
                               "rms": round(float(np.sqrt((res ** 2).mean())), 1),
                               "max_residual": round(float(res.max()), 1)}
        print(f"{d['floor_id']}: sx={M[0]:.3f} sy={M[1]:.3f} via {len(shared)} shafts, rms {info[d['floor_id']]['rms']}")
        for k, r in zip(shared, res):
            print(f"    {k:18s} off by {r:5.1f}{'  <-- check this link' if r > MAX_RESIDUAL else ''}")

    # One canvas for all floors, shifted to start at (0, 0) (same as register.py).
    boxes = [np.array([[0, 0], [d["width"], d["height"]]], float) * placed[d["floor_id"]][:2]
             + placed[d["floor_id"]][2:] for d in floors]
    lo, hi = np.min([b.min(0) for b in boxes], axis=0), np.max([b.max(0) for b in boxes], axis=0)
    shift, (W, H) = -lo, (int(np.ceil(v)) for v in hi - lo)

    out = []
    for d in floors:
        M = placed[d["floor_id"]]
        r = transform(d, M, shift)
        r["width"], r["height"] = W, H
        r["registration"] = {**info[d["floor_id"]], "scale": [round(float(M[0]), 4), round(float(M[1]), 4)],
                             "offset": [round(float(M[2] + shift[0]), 1), round(float(M[3] + shift[1]), 1)]}
        r = {**{k: r[k] for k in HEAD}, **{k: v for k, v in r.items() if k not in HEAD}}
        out.append(extras.register_extras(r, d))  # re-map you_are_here / scale into the shared frame
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("floors", nargs="+")
    ap.add_argument("--ref", default="tang-2")
    ap.add_argument("--out", default=str(extras.REPO / "src" / "backend" / "data"))
    a = ap.parse_args()
    floors = [extras.load_json(p) for p in a.floors]
    for i, d in enumerate(floors):
        m = re.search(r"(b?)(\d+)\s*$", d["floor_id"], re.I)  # tang-b1 (basement) -> level -1, same as server.js
        d["level"] = (-1 if m.group(1) else 1) * int(m.group(2)) if m else i
    floors.sort(key=lambda d: d["level"])
    for r in register_to_ref(floors, a.ref):
        path = Path(a.out) / f"{r['floor_id']}.json"
        extras.dump_json(path, r, one_per_line=extras.ROOMS_ONE_PER_LINE)
        print(f"-> {path}  (level {r['level']}, canvas {r['width']}x{r['height']})")
        for w in check(r)[0]:
            print("   WARN", w)


if __name__ == "__main__":
    main()
