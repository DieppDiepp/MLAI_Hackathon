"""Load a phyphox walk, its ground-truth marks and the tune/test split lists.

A walk folder (under data/, see data/README.md) holds the phyphox CSV export plus route.txt:
    route: tang4_quay_401   # id of a file in experiments/denoise/routes/ (make it with routes/make_route.js)
    walker: duong
    hold: reading           # how the phone was held
    steps_counted: 0,1,31   # optional: 31 steps counted by hand between mark 0 and mark 1 (several: "a,b,n; c,d,m")
    tap_height: 8           # optional: tap spike threshold in m/s² when the default misses or over-counts taps
    marks_t: 9.0, 26.0, 37  # optional: mark times (s) read by hand from check.py's plot; replaces tap detection
Marks are double taps on the phone body, one per mark of the route, in order.
"""
import json
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.signal import butter, filtfilt, find_peaks, medfilt

# Windows consoles default to cp1252 and crash on "µT", "m/s²" or Vietnamese text: print UTF-8 everywhere.
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parents[3]  # repo root
HERE = Path(__file__).resolve().parents[1]  # experiments/denoise
FS = 100.0                                  # common resampling rate of the raw sensors (Hz)
WEB_HZ = 60.0                               # devicemotion rate most phones give the browser
# A tap on the phone body = a sharp spike of |acceleration| above its 100 ms running median. First real walk
# (Samsung SM-M146B, 2026-10-04, accelerometer at 496 Hz): taps 16 to 36 m/s², walking at most 4.3 m/s².
TAP_HEIGHT = 8.0                            # m/s², spike threshold (route.txt tap_height overrides)
TAP_GROUP_S = 1.5                           # s, spikes closer than this belong to the same mark

# column prefix -> test on the lower-case phyphox CSV file name
SENSORS = {
    "la": lambda n: "linear" in n,
    "acc": lambda n: "acceler" in n and "linear" not in n,  # "Accelerometer" (includes gravity)
    "grav": lambda n: "gravity" in n,
    "gyro": lambda n: "gyro" in n,
    "mag": lambda n: "magnet" in n,
    "p": lambda n: "pressure" in n,
}


@dataclass
class Walk:
    name: str
    dir: Path
    meta: dict
    route: dict
    s: pd.DataFrame       # raw sensors on a FS grid: t, lax.., gravx.., gyrox.., magx.., p (if recorded)
    marks_t: np.ndarray   # time of each route mark (s), same clock as s.t


def _read(d: Path, test):
    f = next((f for f in sorted(d.glob("*.csv")) if test(f.name.lower())), None)
    if f is None:
        return None
    v = pd.read_csv(f).apply(pd.to_numeric, errors="coerce").dropna().to_numpy(float)
    return v[np.r_[True, np.diff(v[:, 0]) > 0]]  # strictly increasing time for np.interp


def load_sensors(d) -> pd.DataFrame:
    """Raw sensors on one FS grid. Linear acceleration and gravity are rebuilt from the accelerometer when the
    phone did not record them (gravity = 0.3 Hz low-pass of the accelerometer)."""
    d = Path(d)
    raw = {k: _read(d, test) for k, test in SENSORS.items()}
    missing = [k for k in ("gyro", "mag") if raw[k] is None]
    if raw["la"] is None and raw["acc"] is None:
        missing.append("linear acceleration or accelerometer")
    if missing:
        found = sorted(f.name for f in d.glob("*.csv"))
        raise FileNotFoundError(f"{d}: no CSV for {missing}. Files found: {found}")
    raw = {k: v for k, v in raw.items() if v is not None}
    t = np.arange(max(v[0, 0] for v in raw.values()), min(v[-1, 0] for v in raw.values()), 1 / FS)
    cols = {"t": t}
    for k, v in raw.items():
        if v.shape[1] == 2:
            cols[k] = np.interp(t, v[:, 0], v[:, 1])
        else:
            for i, ax in enumerate("xyz"):  # extra columns (e.g. "absolute") are dropped
                cols[k + ax] = np.interp(t, v[:, 0], v[:, i + 1])
    s = pd.DataFrame(cols)
    xyz = lambda k: [k + a for a in "xyz"]
    if "gravx" not in s:
        acc = s[xyz("acc")] if "accx" in s else s[xyz("la")]  # without an accelerometer gravity cannot be rebuilt
        if "accx" not in s:
            raise FileNotFoundError(f"{d}: no gravity sensor and no accelerometer to rebuild it")
        b, a = butter(2, 0.3 / (FS / 2))
        s[xyz("grav")] = filtfilt(b, a, acc.to_numpy(), axis=0)
    if "lax" not in s:
        s[xyz("la")] = s[xyz("acc")].to_numpy() - s[xyz("grav")].to_numpy()
    return s


def tap_signal(d, s: pd.DataFrame):
    """(t, spike strength): |acceleration| minus its 100 ms running median, at the highest rate available
    (the raw Accelerometer file; resampling to FS would flatten the spikes). Steps are too slow to show up."""
    raw = _read(Path(d), SENSORS["acc"]) if d is not None else None
    if raw is not None:
        t, m = raw[:, 0], np.linalg.norm(raw[:, 1:4], axis=1)
    else:
        t, m = s.t.to_numpy(), np.linalg.norm(s[["lax", "lay", "laz"]].to_numpy(), axis=1)
    k = max(5, int(0.1 * len(t) / (t[-1] - t[0]))) | 1
    return t, np.abs(m - medfilt(m, k))


def find_taps(t, spike, height=TAP_HEIGHT, group_s=TAP_GROUP_S, min_taps=2) -> np.ndarray:
    """Marks = groups of at least min_taps spikes, each within group_s of the previous one (2 or 3 taps both
    work). Returns the first spike time of each group. A lone spike (a bump) is ignored."""
    pk, _ = find_peaks(spike, height=height, distance=max(1, int(0.1 * len(t) / (t[-1] - t[0]))))
    groups = []
    for x in t[pk]:
        if groups and x - groups[-1][-1] <= group_s:
            groups[-1].append(x)
        else:
            groups.append([x])
    return np.array([g[0] for g in groups if len(g) >= min_taps])


def resample(s: pd.DataFrame, hz: float) -> pd.DataFrame:
    t = np.arange(s.t.iloc[0], s.t.iloc[-1], 1 / hz)
    return pd.DataFrame({c: t if c == "t" else np.interp(t, s.t, s[c]) for c in s.columns})


def _unit(v):
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def web_inputs(s: pd.DataFrame, hz=WEB_HZ) -> pd.DataFrame:
    """What the browser hands pdr.js: acceleration incl. gravity (m/s²), compass azimuth (deg clockwise from
    north, tilt-compensated), continuous gyro yaw (deg, clockwise). Same top-edge / back axis choice as
    PDR.azimuth in src/web/pdr.js."""
    w = resample(s, hz)
    up = _unit(w[["gravx", "gravy", "gravz"]].to_numpy())           # Android gravity vector points up
    east = _unit(np.cross(w[["magx", "magy", "magz"]].to_numpy(), up))
    north = np.cross(up, east)
    az = []
    for axis in ([0, 1, 0], [0, 0, -1]):                              # top edge, back (camera side)
        e, n = east @ axis, north @ axis
        az.append((np.degrees(np.arctan2(e, n)) % 360, np.hypot(e, n)))
    compass = np.where(az[0][1] >= az[1][1], az[0][0], az[1][0])
    rate_cw = -np.einsum("ij,ij->i", w[["gyrox", "gyroy", "gyroz"]].to_numpy(), up)  # rad/s about up
    yaw = np.degrees(np.cumsum(rate_cw) / hz)
    acc = w[["lax", "lay", "laz"]].to_numpy() + w[["gravx", "gravy", "gravz"]].to_numpy()
    return pd.DataFrame({"t": w.t, "ax": acc[:, 0], "ay": acc[:, 1], "az": acc[:, 2], "compass": compass, "yaw": yaw})


def read_meta(d: Path) -> dict:
    f = d / "route.txt"
    if not f.exists():
        raise FileNotFoundError(f"{d}: no route.txt (see experiments/denoise/README.md, 'Dữ liệu đầu vào')")
    lines = f.read_text(encoding="utf8").splitlines()
    return {k.strip(): v.split("#")[0].strip() for k, v in (l.split(":", 1) for l in lines if ":" in l)}


def load_route(route_id: str) -> dict:
    f = HERE / "routes" / f"{route_id}.json"
    if not f.exists():
        raise FileNotFoundError(f"route '{route_id}' not found: {f}. Make it with routes/make_route.js")
    return json.loads(f.read_text(encoding="utf8"))


def mark_times(s, meta, d=None) -> np.ndarray:
    if meta.get("marks_t"):
        return np.array([float(v) for v in meta["marks_t"].split(",")])
    return find_taps(*tap_signal(d, s), height=float(meta.get("tap_height", TAP_HEIGHT)))


def load_walk(d) -> Walk:
    d = Path(d) if Path(d).is_absolute() else ROOT / d
    meta = read_meta(d)
    route, s = load_route(meta["route"]), load_sensors(d)
    marks = mark_times(s, meta, d)
    if len(marks) != len(route["marks"]):
        raise ValueError(f"{d}: {len(marks)} marks found but route {meta['route']} has {len(route['marks'])}. "
                         f"Found at (s): {np.round(marks, 1).tolist()}. Run check.py on this walk, then set "
                         "tap_height or marks_t in route.txt.")
    return Walk(d.name, d, meta, route, s, marks)


def split_paths(name: str) -> list[str]:
    return json.loads((HERE / "splits.json").read_text(encoding="utf8"))[name]


def load_split(name: str) -> list[Walk]:
    """name = 'tune' or 'test', lists in experiments/denoise/splits.json (paths relative to the repo root)."""
    paths = split_paths(name)
    shared = set(paths) & set(split_paths("test" if name == "tune" else "tune"))
    if shared:
        raise SystemExit(f"splits.json: walks in both tune and test, keep each walk in one: {sorted(shared)}")
    if not paths:
        raise SystemExit(f"splits.json: '{name}' is empty. Add walk folders first.")
    walks = [load_walk(p) for p in paths]
    names = [w.name for w in walks]
    if len(set(names)) != len(names):
        raise SystemExit(f"splits.json: two walk folders share a name, rename one: {names}")
    return walks
