"""Scores of one track against the walk's ground truth. Definitions: _context/05_research/giam_nhieu_dinh_vi.md, bước 6.

A track is a DataFrame with one row per step: t, x, y (route metres, x right, y down), heading (plan degrees,
0 = up, clockwise; may be NaN), step_len (m), off_route (0/1). track.attrs may carry:
  synthetic_steps = True  rows are not real steps (e.g. RoNIN velocity chunks): no step-count score,
  extra = {...}           method-specific numbers, copied into metrics.csv as they are.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

wrap = lambda d: (np.asarray(d) + 180) % 360 - 180


def pos_at(track: pd.DataFrame, t: float, start) -> np.ndarray:
    """Dot position shown at time t: the last step before t, else the route start."""
    rows = track[track.t <= t]
    return np.asarray(start, float) if rows.empty else rows[["x", "y"]].iloc[-1].to_numpy(float)


def _marks(walk):
    return np.array([m["xy"] for m in walk.route["marks"]], float)


def mark_errors(track, walk) -> np.ndarray:
    est = np.array([pos_at(track, t, walk.route["pts_m"][0]) for t in walk.marks_t])
    return np.hypot(*(est - _marks(walk)).T)


def _in_leg(track, walk, i):
    return (track.t > walk.marks_t[i]) & (track.t <= walk.marks_t[i + 1])


def leg_heading_errors(track, walk, keep=0.7) -> np.ndarray:
    """Per leg between two marks: circular mean of the track heading vs the straight mark-to-mark direction.
    Only the middle `keep` share of the leg's time counts: walkers tap a little before or after turning."""
    xy, out = _marks(walk), []
    for i in range(len(xy) - 1):
        dx, dy = xy[i + 1] - xy[i]
        a, b = walk.marks_t[i], walk.marks_t[i + 1]
        pad = (b - a) * (1 - keep) / 2
        h = track.heading[(track.t > a + pad) & (track.t <= b - pad)].dropna()
        if h.empty or not (dx or dy):
            continue
        est = np.degrees(np.angle(np.exp(1j * np.radians(h)).mean()))
        out.append(abs(wrap(est - np.degrees(np.arctan2(dx, -dy)))))
    return np.array(out)


def leg_distance_errors(track, walk) -> np.ndarray:
    """Per leg: |sum of step lengths - mark-to-mark distance| / distance, in %. Legs under 2 m are skipped."""
    xy, out = _marks(walk), []
    for i in range(len(xy) - 1):
        real = np.hypot(*(xy[i + 1] - xy[i]))
        if real >= 2:
            out.append(abs(track.step_len[_in_leg(track, walk, i)].sum() - real) / real * 100)
    return np.array(out)


def step_count_errors(track, walk) -> np.ndarray:
    """route.txt 'steps_counted: a,b,n; c,d,m' = n steps counted by hand between mark a and mark b. In %."""
    spec, out = walk.meta.get("steps_counted", ""), []
    if track.attrs.get("synthetic_steps"):
        return np.array([])
    for part in filter(None, (p.strip() for p in spec.split(";"))):
        a, b, n = (int(v) for v in part.split(","))
        est = ((track.t > walk.marks_t[a]) & (track.t <= walk.marks_t[b])).sum()
        out.append(abs(est - n) / n * 100)
    return np.array(out)


def cost_us_per_sample(out: Path) -> float:
    """Loop time of the replay (JS, what the phone runs) + Python time of the method, per browser sample.
    Laptop numbers: compare methods with each other, not with a phone budget."""
    js = json.loads((out / "timing.json").read_text()) if (out / "timing.json").exists() else None
    py = json.loads((out / "py_timing.json").read_text())["py_ms"] if (out / "py_timing.json").exists() else 0.0
    return (js["pdr_ms"] + py) * 1000 / js["samples"] if js else np.nan


def _stat(a, f):
    return f(a) if len(a) else np.nan


def walk_metrics(track, walk, out: Path) -> tuple[dict, np.ndarray]:
    err = mark_errors(track, walk)
    jump = np.hypot(np.diff(track.x), np.diff(track.y))
    he, de, se = leg_heading_errors(track, walk), leg_distance_errors(track, walk), step_count_errors(track, walk)
    return {
        "marks": len(err),
        "pos_err_mean_m": err.mean(),
        "pos_err_p75_m": np.percentile(err, 75),
        "jump_p95_m": _stat(jump, lambda a: np.percentile(a, 95)),
        "off_route_events": int((np.diff(track.off_route.to_numpy()) > 0).sum()) if len(track) else 0,
        "heading_err_mean_deg": _stat(he, np.mean),
        "heading_err_p95_deg": _stat(he, lambda a: np.percentile(a, 95)),
        "leg_dist_err_pct": _stat(de, np.mean),
        "step_count_err_pct": _stat(se, np.mean),
        "cost_us_per_sample": cost_us_per_sample(out),
        "steps": len(track),
        **track.attrs.get("extra", {}),
    }, err


def summarize(per_walk: pd.DataFrame, all_err: np.ndarray) -> dict:
    """Pooled over the split. p75 of all mark errors is the main number (IPIN uses the 3rd quartile).
    Other columns: mean over walks."""
    rest = per_walk.drop(columns=["walk", "marks", "pos_err_p75_m", "pos_err_mean_m"], errors="ignore")
    return {
        "walks": len(per_walk),
        "marks": int(len(all_err)),
        "pos_err_p75_m": float(np.percentile(all_err, 75)),
        "pos_err_mean_m": float(all_err.mean()),
        **{f"mean_{c}": float(rest[c].mean()) for c in rest.select_dtypes("number").columns},
    }
