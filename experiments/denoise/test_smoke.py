"""Smoke tests on a synthetic walk: 10 s still, 20 m north, right turn, 10 m east.
uv run pytest experiments/denoise

test_methods: every method's track() on one in-memory walk.
test_pipeline: phyphox-like CSV folders on disk -> check -> run -> tune -> compare, in a temp workspace.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd

import experiments.denoise.common.data as data
import experiments.denoise.common.run as run
from experiments.denoise import check, compare, tune
from experiments.denoise.baseline import run as baseline
from experiments.denoise.common.data import FS, Walk, find_taps, load_sensors, tap_signal, web_inputs
from experiments.denoise.common.metrics import mark_errors, walk_metrics
from experiments.denoise.common.run import replay
from experiments.denoise.hmm_turn import run as hmm
from experiments.denoise.kalman import run as kalman
from experiments.denoise.mag_detect import run as mag
from experiments.denoise.particle_filter import run as pf
from experiments.denoise.rl.run import knobs_of
from experiments.denoise.ronin import run as ronin
from experiments.denoise.step_ema import run as ema

ROUTE = {"id": "synthetic_L", "north_deg": 0, "pts_m": [[0, 0], [0, -20], [10, -20]],
         "rooms": [[[2, -5], [6, -5], [6, -15], [2, -15]]],  # one room beside the corridor (particle filter needs walls)
         "marks": [{"xy": [0, 0]}, {"xy": [0, -20], "corner": True}, {"xy": [10, -20]}]}
HERE = Path(__file__).parent


def sensors(seed=0):
    rng = np.random.default_rng(seed)
    t = np.arange(0, 42, 1 / FS)
    psi = np.radians(np.clip(t - 26.5, 0, 1) * 90)                 # heading: north, then east over 1 s
    walking = (t > 10) & (t < 36)
    laz = np.where(walking, 2.5 * np.sin(2 * np.pi * 1.8 * t), 0.0) + 0.05 * rng.standard_normal(len(t))
    for tap in (9.0, 9.3, 26.0, 26.3, 37.0, 37.3):                  # double taps = start, corner, end
        laz[np.abs(t - tap) < 0.01] = 15.0
    z = np.zeros_like(t)
    return pd.DataFrame({"t": t, "lax": z, "lay": z, "laz": laz, "gravx": z, "gravy": z, "gravz": z + 9.81,
                         "gyrox": z, "gyroy": z, "gyroz": -np.gradient(psi, t),
                         "magx": -30 * np.sin(psi), "magy": 30 * np.cos(psi), "magz": z - 20})


def synthetic_walk(tmp):
    s = sensors()
    # 10 s to 26 s at 1.8 steps/s = ~29 steps between mark 0 and mark 1
    return Walk("synthetic", tmp, {"steps_counted": "0,1,29"}, ROUTE, s, find_taps(*tap_signal(None, s)))


def ok(track, w, tol=3):
    e = mark_errors(track, w)
    assert (e < tol).all(), e


def test_methods(tmp_path, monkeypatch):
    w = synthetic_walk(tmp_path)
    assert len(w.marks_t) == 3
    web = web_inputs(w.s)
    assert abs(web.compass.iloc[0]) < 1 and abs(web.yaw.iloc[-1] - 90) < 2

    base = baseline.track(w, tmp_path / "base")
    ok(base, w)
    m, _ = walk_metrics(base, w, tmp_path / "base")
    assert m["step_count_err_pct"] < 10 and m["leg_dist_err_pct"] < 15 and m["cost_us_per_sample"] > 0, m

    for algo in ("ekf", "vqf"):
        ok(kalman.track(w, tmp_path / algo, **{**kalman.DEFAULTS, "algo": algo}), w)
    ok(mag.track(w, tmp_path / "mag", **mag.DEFAULTS), w)
    ok(ema.track(w, tmp_path / "ema", **ema.DEFAULTS), w)
    ok(replay(w, tmp_path / "knobs", knobs=knobs_of(np.full(4, 0.5))), w)
    for det in ("hmm", "thr"):
        tr = hmm.track(w, tmp_path / det, **{**hmm.DEFAULTS, "detector": det})
        ok(tr, w)
        assert tr.attrs["extra"]["turn_missed"] == 0
    ok(pf.track(w, tmp_path / "pf", **pf.DEFAULTS), w)

    # RoNIN stand-in: always 1.2 m/s north
    monkeypatch.setattr(ronin, "load_model", lambda *a: lambda x: np.tile([0.0, 1.2], (len(x), 1)))
    t, _, q = ronin.features(w.s, 8.0)
    assert abs(ronin.frame_yaw(t, q, web, 2.0)) < 5  # phone faces north at the start, compass 0
    tr = ronin.track(w, tmp_path / "ronin", **{**ronin.DEFAULTS, "weights": "fake"})
    assert tr.attrs["synthetic_steps"] and len(tr) > 10
    assert np.isnan(walk_metrics(tr, w, tmp_path / "ronin")[0]["step_count_err_pct"])


def write_walk(d: Path, s: pd.DataFrame, accelerometer_only=False, **meta):
    """phyphox-like export: one CSV per sensor, time first."""
    d.mkdir(parents=True)
    files = {"Accelerometer": "acc", "Gyroscope": "gyro", "Magnetometer": "mag"} if accelerometer_only else \
        {"Linear Acceleration": "la", "Gravity": "grav", "Gyroscope": "gyro", "Magnetometer": "mag"}
    if accelerometer_only:
        s = s.assign(accx=s.lax + s.gravx, accy=s.lay + s.gravy, accz=s.laz + s.gravz)
    for name, k in files.items():
        pd.DataFrame({"Time (s)": s.t, "X": s[k + "x"], "Y": s[k + "y"], "Z": s[k + "z"]}).to_csv(d / f"{name}.csv", index=False)
    (d / "route.txt").write_text("".join(f"{k}: {v}\n" for k, v in {"route": "synthetic_L", **meta}.items()))


def test_pipeline(tmp_path, monkeypatch):
    ws = tmp_path / "denoise"
    (ws / "routes").mkdir(parents=True)
    (ws / "routes" / "synthetic_L.json").write_text(json.dumps(ROUTE))
    monkeypatch.setattr(data, "HERE", ws)
    monkeypatch.setattr(run, "ARTIFACTS", ws / "artifacts")
    monkeypatch.setattr(compare, "ARTIFACTS", ws / "artifacts")
    monkeypatch.setattr(check, "ARTIFACTS", ws / "artifacts")

    walks = tmp_path / "data"
    write_walk(walks / "tune1", sensors(1), steps_counted="0,1,29")
    write_walk(walks / "test1", sensors(2))
    write_walk(walks / "test2", sensors(3), accelerometer_only=True)            # no linear / gravity sensor
    write_walk(walks / "test3", sensors(4), marks_t="9.0, 26.0, 37.0")          # marks typed by hand
    (ws / "splits.json").write_text(json.dumps({"tune": [str(walks / "tune1")],
                                                "test": [str(walks / n) for n in ("test1", "test2", "test3")]}))

    s2 = load_sensors(walks / "test2")
    assert np.abs(s2.gravz.iloc[1000:3000] - 9.81).max() < 0.5  # gravity rebuilt from the accelerometer
    assert check.check(walks / "test1") == [] and check.check(walks / "test2") == []

    run.main(baseline, ["--split", "test"])
    run.main(kalman, ["--split", "test", "--algo", "ekf"])
    tune.run("step_ema", [], budget=2, seed=0, final=True)
    compare.compare("test", 10.0, 10.0, 200, 0)
    out = sorted((ws / "artifacts" / "compare").glob("*"))[-1]
    table = pd.read_csv(out / "comparison.csv")
    assert set(table.method) == {"baseline", "kalman_ekf", "step_ema_tuned"}
    assert (table.p75_m < 3).all(), table


def test_make_route(tmp_path):
    script = HERE / "routes" / "make_route.js"
    r = subprocess.run(["node", str(script), "_pytest_route", "tang-4@here", "tang-4:0"], capture_output=True, text=True)
    f = HERE / "routes" / "_pytest_route.json"
    try:
        assert r.returncode == 0, r.stderr
        route = json.loads(f.read_text(encoding="utf8"))
        assert route["marks"][0]["name"] == "start" and route["marks"][-1]["name"] == "end" and route["rooms"]
    finally:
        f.unlink(missing_ok=True)
