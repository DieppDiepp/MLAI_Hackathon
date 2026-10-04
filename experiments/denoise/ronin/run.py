"""E6: RoNIN ResNet (Herath et al., ICRA 2020, paper C6), pretrained, offline.

uv run --extra ronin python -m experiments.denoise.ronin.run --split tune     # checkpoint found in <RONIN_DIR>/pretrained

Setup, once:
1. git clone https://github.com/Sachini/ronin somewhere OUTSIDE this repo (GPL-3.0: do not copy its code here),
   set env RONIN_DIR to that folder. Without RONIN_DIR, a 'ronin' folder next to this repo is used
   (C:/workspace/ronin here). Only source/model_resnet1d.py is imported (needs torch only).
2. Download the pretrained models (not the dataset) from https://doi.org/10.20383/102.0543 and unpack them into
   <RONIN_DIR>/pretrained/. The ResNet checkpoint is found there; --weights <path> overrides.

Pipeline, matched to RoNIN's source (data_glob_speed.py GlobSpeedSequence, data_utils.select_orientation_source):
- orientation WITHOUT magnetometer, like RoNIN's Android game rotation vector: VQF 6D (gyro + accelerometer);
- gyro bias removed, like RoNIN's imu_init_gyro_bias: mean gyro over the still start (still_s seconds);
- gyro + acceleration (incl. gravity) rotated into that gravity-aligned frame, 200 Hz, windows of 200 samples;
- network -> 2D velocity in that frame (its yaw is arbitrary).
Absolute heading: RoNIN's own evaluation takes the start orientation from the ground truth (init_rotor,
data_glob_speed.py lines 52-58). The app has no ground truth, so here the frame is turned once with the same
information E0 gets: the compass over the first 2 s (E0's warm-up = 8 compass samples at 4 Hz). After that
the compass is not used. Then every chunk_s seconds one pseudo step (len = |v| * chunk_s, heading = direction
of v) goes through common/replay.py, with the same route pull as every other method.
Not reproduced: RoNIN's per-device accelerometer scale/bias calibration (not available for our phones).
Notes: each prediction uses the next window_s seconds (training convention), so it lags ~1 s in realtime;
step-count error is not scored (pseudo steps); RoNIN was trained on 200 Hz phones, phyphox gives ~100 Hz.
"""
import os
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

from ..common.data import ROOT, resample, web_inputs
from ..common.run import main, replay, timed

NAME = "ronin"
RONIN_DIR = os.environ.get("RONIN_DIR") or str(ROOT.parent / "ronin")
DEFAULTS = {"weights": "", "window": 200, "stride": 10, "chunk_s": 0.5, "still_s": 8.0, "warmup_s": 2.0}


def grid(p):
    return {"chunk_s": [0.25, 0.5, 1.0], "stride": [5, 10, 20]}
HZ = 200.0


def quat_rotate(q, v):
    """Rotate device vectors v (N,3) into the earth frame with unit quaternions q (N,4) [w, x, y, z]."""
    w, u = q[:, :1], q[:, 1:]
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


def features(s: pd.DataFrame, still_s):
    """-> t, features (N, 6) in the 6D frame, and the quaternions (to find the frame's yaw)."""
    from vqf import VQF
    r = resample(s, HZ)
    c = lambda p: np.ascontiguousarray(r[[p + a for a in "xyz"]].to_numpy())
    gyro, acc = c("gyro"), c("la") + c("grav")
    gyro = np.ascontiguousarray(gyro - gyro[r.t < r.t.iloc[0] + still_s].mean(0))
    q = VQF(1 / HZ).updateBatch(gyro, acc, c("mag"))["quat6D"]  # gravity-aligned, yaw arbitrary, no magnetometer
    return r.t.to_numpy(), np.hstack([quat_rotate(q, gyro), quat_rotate(q, acc)]).astype(np.float32), q


def frame_yaw(t, q, web, warmup_s):
    """Compass heading of the 6D frame's +y axis: compass minus the phone's heading in that frame, averaged over
    the first warmup_s seconds (same top-edge / back axis choice as the compass in web_inputs)."""
    head = []
    for axis in ([0, 1, 0], [0, 0, -1]):
        v = quat_rotate(q, np.tile(axis, (len(q), 1)).astype(float))
        head.append((np.degrees(np.arctan2(v[:, 0], v[:, 1])), np.hypot(v[:, 0], v[:, 1])))
    phone = np.where(head[0][1] >= head[1][1], head[0][0], head[1][0])
    w = web.t < web.t.iloc[0] + warmup_s
    diff = np.radians(web.compass[w].to_numpy()) - np.interp(web.t[w], t, np.unwrap(np.radians(phone)))
    return float(np.degrees(np.angle(np.exp(1j * diff).mean())))


@lru_cache
def load_model(weights: str, window: int):
    """-> predict((B, 6, window) array) -> (B, 2) m/s. Loaded once per process."""
    if not os.path.isfile(os.path.join(RONIN_DIR, "source", "model_resnet1d.py")):
        raise SystemExit(f"RoNIN code not found in {RONIN_DIR}: clone it there or set env RONIN_DIR (top of ronin/run.py).")
    if not weights:  # default: the one ResNet checkpoint under <RONIN_DIR>/pretrained
        found = [str(p) for p in Path(RONIN_DIR, "pretrained").rglob("*.pt") if "resnet" in str(p).lower()]
        if len(found) != 1:
            raise SystemExit(f"Need exactly one ResNet .pt under {RONIN_DIR}/pretrained, found {found}. "
                             "Pass --weights <path> to pick one.")
        weights = found[0]
    if not os.path.isfile(weights):
        raise SystemExit(f"RoNIN checkpoint not found: '{weights}'. Pass --weights <path to the ResNet .pt>.")
    import torch
    sys.path.insert(0, os.path.join(RONIN_DIR, "source"))
    from model_resnet1d import BasicBlock1D, FCOutputModule, ResNet1D  # RoNIN resnet18, as in ronin_resnet.get_model
    net = ResNet1D(6, 2, BasicBlock1D, [2, 2, 2, 2], base_plane=64, output_block=FCOutputModule, kernel_size=3,
                   fc_dim=512, in_dim=window // 32 + 1, dropout=0.5, trans_planes=128)
    net.load_state_dict(torch.load(weights, map_location="cpu")["model_state_dict"])
    net.eval()

    def predict(x: np.ndarray) -> np.ndarray:  # (B, 6, window) -> (B, 2) m/s
        with torch.no_grad():
            return net(torch.from_numpy(x)).numpy()
    return predict


def velocities(t, feat, predict, window, stride, batch=512):
    starts = np.arange(0, len(feat) - window, stride)
    v = np.concatenate([predict(np.stack([feat[i:i + window].T for i in starts[b:b + batch]]))
                        for b in range(0, len(starts), batch)]) if len(starts) else np.zeros((0, 2))
    return t[starts], v


def pseudo_steps(t, v, north_deg, chunk_s, yaw0=0.0):
    """Velocity samples -> one step every chunk_s: (steps t,len) and (heading t,heading in plan degrees)."""
    if not len(t):
        return pd.DataFrame(columns=["t", "len"]), pd.DataFrame(columns=["t", "heading"])
    b = ((t - t[0]) // chunk_s).astype(int)
    df = pd.DataFrame({"b": b, "t": t, "e": v[:, 0], "n": v[:, 1]}).groupby("b").agg({"t": "last", "e": "mean", "n": "mean"})
    df = df[np.hypot(df.e, df.n) > 0.2]  # standing still: no step
    heading = (np.degrees(np.arctan2(df.e, df.n)) + yaw0 - north_deg) % 360
    return (pd.DataFrame({"t": df.t, "len": np.hypot(df.e, df.n) * chunk_s}),
            pd.DataFrame({"t": df.t, "heading": heading}))


def track(walk, out, weights, window, stride, chunk_s, still_s, warmup_s):
    predict = load_model(weights, window)
    with timed(out):
        t, feat, q = features(walk.s, still_s)
        yaw0 = frame_yaw(t, q, web_inputs(walk.s), warmup_s)
        st, h = pseudo_steps(*velocities(t, feat, predict, window, stride), walk.route["north_deg"], chunk_s, yaw0)
    tr = replay(walk, out, heading=h, steps=st)
    tr.attrs["synthetic_steps"] = True
    return tr


if __name__ == "__main__":
    main(sys.modules[__name__])
