"""E5: detect magnetic disturbance first, then fuse the heading without the disturbed compass samples.

uv run python -m experiments.denoise.mag_detect.run --split tune

Fidelity: OUR OWN rule-based detector, NOT paper A2's CNN + SVM (needs labelled training data we do not have).
Detector = rule on field strength and dip angle against the still period at the start of the walk.
ponytail: rule only; the paper (A2) uses CNN + SVM. Train one only if this rule beats E0 but misses
disturbances that are visible in the data, and keep leave-one-walk-out validation.
"""
import sys

import numpy as np

from ..common.data import web_inputs, resample, WEB_HZ
from ..common.run import main, replay, timed
from ..kalman.run import DEFAULTS as KF, heading_ekf

NAME = "mag_detect"
DEFAULTS = {"field_ut": 10.0, "dip_deg": 10.0, "still_s": 8.0}


def grid(p):
    return {"field_ut": [5.0, 10.0, 20.0], "dip_deg": [5.0, 10.0, 20.0]}


def disturbed(s, field_ut, dip_deg, still_s):
    w = resample(s, WEB_HZ)
    m, g = w[["magx", "magy", "magz"]].to_numpy(), w[["gravx", "gravy", "gravz"]].to_numpy()
    field = np.linalg.norm(m, axis=1)
    dip = np.degrees(np.arcsin(np.einsum("ij,ij->i", m, -g) / field / np.linalg.norm(g, axis=1)))
    ref = w.t < w.t.iloc[0] + still_s  # the 10 s standing still at the start (bước 3)
    return (np.abs(field - np.median(field[ref])) > field_ut) | (np.abs(dip - np.median(dip[ref])) > dip_deg)


def track(walk, out, **p):
    kf = {k: KF[k] for k in ("q_heading", "q_bias", "r_compass", "gate")}
    with timed(out):
        mask = disturbed(walk.s, **p)
        h = heading_ekf(web_inputs(walk.s), walk.route["north_deg"], **kf, use_compass=~mask)
    tr = replay(walk, out, heading=h)
    tr.attrs["extra"] = {"disturbed_pct": float(mask.mean() * 100)}
    return tr


if __name__ == "__main__":
    main(sys.modules[__name__])
