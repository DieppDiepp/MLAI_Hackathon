"""E4: replace PDR.headingFusion with a Kalman filter (ekf) or VQF (vqf). Step detection and route tracking unchanged.

uv run python -m experiments.denoise.kalman.run --split tune --algo ekf
uv run python -m experiments.denoise.kalman.run --split tune --algo vqf

All knobs are listed; ekf uses q_* r_compass gate, vqf uses tau_*.

Fidelity: vqf = the authors' own library (Laidig & Seel), default settings, magnetic disturbance rejection on:
faithful. ekf = OUR OWN minimal Kalman filter, NOT paper A1's (A1, NAVIGATION 2024, also estimates the
magnetometer bias; we have not reproduced its equations). A loss of ekf says nothing about A1.

ekf: state [heading, gyro bias], gyro predicts, compass corrects, compass samples failing a chi-square gate are
dropped (magnetic disturbance). ponytail: no magnetometer-bias state yet (paper A1 has one), add it if ekf
beats E0 but still loses on legs flagged as disturbed.
vqf: Laidig & Seel 2023 (pip package vqf), 9D orientation, heading of the phone's top edge / back.
"""
import sys

import numpy as np
import pandas as pd

from ..common.data import FS, resample, web_inputs
from ..common.run import main, replay, timed

NAME = "kalman_{algo}"
DEFAULTS = {"algo": "ekf", "q_heading": 0.5, "q_bias": 1e-4, "r_compass": 400.0, "gate": 6.63,
            "tau_acc": 3.0, "tau_mag": 9.0}  # tau_*: VQF time constants (s), its defaults


def grid(p):
    if p["algo"] == "vqf":
        return {"tau_acc": [1.5, 3.0, 6.0], "tau_mag": [4.0, 9.0, 20.0]}
    return {"q_heading": [0.1, 0.5, 2.0], "r_compass": [100.0, 400.0, 1600.0], "gate": [3.84, 6.63, 10.83]}
wrap = lambda d: (d + 180) % 360 - 180


def heading_ekf(w: pd.DataFrame, north_deg, q_heading, q_bias, r_compass, gate, use_compass=None) -> pd.DataFrame:
    """w = web_inputs(). Units: degrees, deg/s. r_compass = compass variance (deg²), gate = chi-square(1) bound."""
    t, yaw, comp = w.t.to_numpy(), w.yaw.to_numpy(), w.compass.to_numpy() - north_deg
    use = np.ones(len(t), bool) if use_compass is None else np.asarray(use_compass)
    # start heading = circular mean of the compass over the first 2 s, gyro-compensated: the same warm-up E0
    # and RoNIN get (a single first sample can be junk: the magnetometer often reports nonsense when it starts)
    warm = t < t[0] + 2.0
    x0 = np.degrees(np.angle(np.exp(1j * np.radians(comp[warm] - (yaw[warm] - yaw[0]))).mean()))
    x, P, out = np.array([x0, 0.0]), np.diag([r_compass, 1.0]), [x0 % 360]
    for i in range(1, len(t)):
        dt = t[i] - t[i - 1]
        x = np.array([x[0] + (yaw[i] - yaw[i - 1]) - x[1] * dt, x[1]])
        F = np.array([[1, -dt], [0, 1]])
        P = F @ P @ F.T + np.diag([q_heading * dt, q_bias * dt])
        innov, S = wrap(comp[i] - x[0]), P[0, 0] + r_compass
        if use[i] and innov ** 2 / S <= gate:
            K = P[:, 0] / S
            x, P = x + K * innov, P - np.outer(K, P[0])
        out.append(x[0] % 360)
    return pd.DataFrame({"t": t, "heading": out})


def heading_vqf(s: pd.DataFrame, north_deg, tau_acc=3.0, tau_mag=9.0) -> pd.DataFrame:
    from vqf import VQF
    r = resample(s, FS)
    c = lambda p: np.ascontiguousarray(r[[p + a for a in "xyz"]].to_numpy())
    acc = c("la") + c("grav")
    q = VQF(1 / FS, tauAcc=tau_acc, tauMag=tau_mag).updateBatch(c("gyro"), acc, c("mag"))["quat9D"]  # [w, x, y, z], earth frame ENU
    w, x, y, z = q.T
    R = np.stack([[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
                  [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)]])  # first two rows (E, N)
    top, back = R[:, 1], -R[:, 2]                                              # device y, device -z
    v = np.where(np.hypot(*top) >= np.hypot(*back), top, back)
    return pd.DataFrame({"t": r.t, "heading": (np.degrees(np.arctan2(v[0], v[1])) - north_deg) % 360})


def track(walk, out, algo, q_heading, q_bias, r_compass, gate, tau_acc, tau_mag):
    north = walk.route["north_deg"]
    with timed(out):
        if algo == "vqf":
            h = heading_vqf(walk.s, north, tau_acc, tau_mag)
        elif algo == "ekf":
            h = heading_ekf(web_inputs(walk.s), north, q_heading, q_bias, r_compass, gate)
        else:
            raise SystemExit(f"--algo must be ekf or vqf, got {algo}")
    return replay(walk, out, heading=h)


if __name__ == "__main__":
    main(sys.modules[__name__])
