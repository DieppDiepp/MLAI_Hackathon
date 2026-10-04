"""E2: particle filter with wall constraints (paper C1): particles that walk into a room die.

uv run python -m experiments.denoise.particle_filter.run --split tune

Input = the steps and headings of the E0 replay (same detector, same fusion), so only the position logic
changes. Walls = route "rooms" polygons in metres. The dot = weighted mean of the particles.
ponytail: no route snapping here, so compare it with E0 on the off-route walks first.
"""
import sys

import numpy as np
import pandas as pd
from matplotlib.path import Path as Poly

from ..common.run import main, replay, timed

NAME = "particle_filter"
DEFAULTS = {"n": 500, "len_sd": 0.1, "head_sd": 8.0, "seed": 0}


def grid(p):
    return {"len_sd": [0.05, 0.1, 0.2], "head_sd": [4.0, 8.0, 15.0]}


def particle_track(steps: pd.DataFrame, start, rooms, n, len_sd, head_sd, seed) -> pd.DataFrame:
    rng, walls = np.random.default_rng(seed), [Poly(r) for r in rooms]
    p, w, rows = np.tile(np.asarray(start, float), (n, 1)), np.full(n, 1 / n), []
    for s in steps.itertuples():
        if np.isnan(s.heading):
            continue
        L = s.step_len * (1 + len_sd * rng.standard_normal(n))
        h = np.radians(s.heading + head_sd * rng.standard_normal(n))
        p = p + np.c_[L * np.sin(h), -L * np.cos(h)]
        dead = np.zeros(n, bool)
        for poly in walls:
            dead |= poly.contains_points(p)
        if dead.all():  # everyone hit a wall: keep the cloud rather than lose the track
            dead[:] = False
        w = np.where(dead, 0, w); w /= w.sum()
        if 1 / (w ** 2).sum() < n / 2:  # resample when the effective size halves
            idx = rng.choice(n, n, p=w); p, w = p[idx], np.full(n, 1 / n)
        x, y = w @ p
        rows.append((s.t, x, y, s.heading, s.step_len, 0))
    return pd.DataFrame(rows, columns=["t", "x", "y", "heading", "step_len", "off_route"])


def track(walk, out, **p):
    if not walk.route.get("rooms"):
        raise SystemExit(f"particle_filter: route {walk.meta.get('route')} has no rooms (walls): the filter would be "
                         "plain dead reckoning plus noise, not the method. Skipped, not comparable on this walk.")
    steps = replay(walk, out)  # E0 steps + headings
    with timed(out):
        return particle_track(steps, walk.route["pts_m"][0], walk.route.get("rooms", []), **p)


if __name__ == "__main__":
    main(sys.modules[__name__])
