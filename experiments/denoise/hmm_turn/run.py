"""E1: turn detection, threshold vs 2-state HMM (straight / turning) on the gyro yaw rate (paper C4).

uv run python -m experiments.denoise.hmm_turn.run --split tune --detector hmm
uv run python -m experiments.denoise.hmm_turn.run --split tune --detector thr

How it plugs into the tracker: while the detector says "straight", the heading handed to PDR.tracker is held
at the running mean of the E0 fused heading since the straight part began; while "turning" it passes through.
So small wobbles cannot look like a turn, and a real turn reaches the tracker unchanged.
Both detectors are causal (online forward filter, trailing smoothing): usable in realtime.
Input heading = E0's fusion with the route pull switched off (first replay, ROUTE_GAIN 0); the second replay
adds the standard route pull once (common/replay.js), like every other method. Fold into pdr.js only if E1 wins.

Fidelity: OUR OWN detectors, not the paper's algorithm. Park et al. (arXiv 2309.01405) group steps into blocks
with a band-pass filter, quantise the walking direction into 8 sectors of 45° and use transition / emission
tables learned on their 159 walks (their Tables I, II); their turn rule ("P(stay) < 0.5") is not specified well
enough to reproduce. So E1 tests "HMM / threshold turn detection" as an idea, not their numbers.

Extra columns in metrics.csv, scored like the paper: turn_missed (corner marks with no detected turn within
tol_s), turn_false (detected turns with no corner mark). Corner marks = route marks with "corner": true.
"""
import sys

import numpy as np
import pandas as pd

from ..common.data import web_inputs
from ..common.run import main, replay, timed

NAME = "hmm_turn_{detector}"
DEFAULTS = {"detector": "hmm", "thr_dps": 30.0, "smooth_s": 0.5, "turn_dps": 60.0, "stay": 0.995, "tol_s": 2.0}


def grid(p):
    if p["detector"] == "thr":
        return {"thr_dps": [20.0, 30.0, 45.0], "smooth_s": [0.25, 0.5, 1.0]}
    return {"turn_dps": [40.0, 60.0, 90.0], "stay": [0.99, 0.995, 0.999], "smooth_s": [0.25, 0.5, 1.0]}


def yaw_rate(w: pd.DataFrame, smooth_s):
    hz = 1 / np.median(np.diff(w.t))
    r = pd.Series(np.gradient(w.yaw.to_numpy(), w.t)).rolling(max(1, int(smooth_s * hz)), min_periods=1).mean()
    return np.abs(r.to_numpy())


def hmm_turning(x, mu, sd, stay):
    """Online 2-state HMM, Gaussian emissions on |rate|: True where P(turning | data so far) > 0.5."""
    A = np.array([[stay, 1 - stay], [1 - stay, stay]])
    loglik = -0.5 * ((x[:, None] - mu) / sd) ** 2 - np.log(sd)
    p, out = np.array([0.5, 0.5]), np.empty(len(x), bool)
    for i in range(len(x)):
        lp = np.log(A.T @ p) + loglik[i]
        p = np.exp(lp - lp.max()); p /= p.sum()
        out[i] = p[1] > 0.5
    return out


def turning_flags(w, detector, thr_dps, smooth_s, turn_dps, stay):
    if detector not in ("hmm", "thr"):
        raise SystemExit(f"--detector must be hmm or thr, got {detector}")
    rate = yaw_rate(w, smooth_s)
    if detector == "thr":
        return rate > thr_dps
    return hmm_turning(rate, np.array([5.0, turn_dps]), np.array([10.0, 30.0]), stay)


def turn_rates(events, corners, tol):
    hit = [any(abs(e - c) <= tol for e in events) for c in corners]
    real = [any(abs(e - c) <= tol for c in corners) for e in events]
    return (1 - np.mean(hit) if len(corners) else np.nan), (1 - np.mean(real) if len(events) else 0.0)


def clean_heading(fused: pd.DataFrame, t_flag, flag) -> pd.DataFrame:
    """Hold the running circular mean of the heading while straight; pass it through while turning."""
    turning = flag[np.clip(np.searchsorted(t_flag, fused.t, side="right") - 1, 0, len(flag) - 1)]
    out, acc = [], 0j
    for h, turn in zip(fused.heading, turning):
        if np.isnan(h):
            out.append(np.nan); continue
        acc = 0j if turn else acc + np.exp(1j * np.radians(h))
        out.append(h if turn else np.degrees(np.angle(acc)) % 360)
    return pd.DataFrame({"t": fused.t, "heading": out})


def track(walk, out, tol_s, **p):
    replay(walk, out, knobs={"fusion": {"ROUTE_GAIN": 0.0}})  # E0 fusion without the route pull
    fused = pd.read_csv(out / "fused.csv")
    with timed(out):
        w = web_inputs(walk.s)
        flag = turning_flags(w, **p)
        h = clean_heading(fused, w.t.to_numpy(), flag)
    tr = replay(walk, out, heading=h)
    t = w.t.to_numpy()
    events = t[np.diff(np.r_[0, flag.astype(int)]) == 1]
    corners = walk.marks_t[[m.get("corner", False) for m in walk.route["marks"]]]
    missed, false = turn_rates(events, corners, tol_s)
    tr.attrs["extra"] = {"turn_missed": missed, "turn_false": false}
    return tr


if __name__ == "__main__":
    main(sys.modules[__name__])
