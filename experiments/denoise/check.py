"""Bước 4: check freshly recorded walks before using them. Run it right after copying the files.

uv run python -m experiments.denoise.check data/hoanmy_thuduc/floors/T4/walks/walk01      # one or more folders
uv run python -m experiments.denoise.check                                                # every walk in splits.json

Prints, per walk: sensors found and their real rates, duration, standing-still check at the start, magnetic
field level, marks found vs marks of the route, step count. Saves a plot (acceleration with the marks, yaw,
field strength) to artifacts/check/<walk>.png to read mark times by eye when taps are missed.
Exit code 1 when any walk has a problem, with the fix to apply in route.txt.
"""
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from .common.data import ROOT, SENSORS, TAP_HEIGHT, load_route, load_sensors, mark_times, read_meta, split_paths, tap_signal, web_inputs
from .common.run import ARTIFACTS


def rates(d: Path) -> dict:
    out = {}
    for k, test in SENSORS.items():
        f = next((f for f in sorted(d.glob("*.csv")) if test(f.name.lower())), None)
        if f:
            t = np.loadtxt(f, delimiter=",", skiprows=1, usecols=0)
            out[f.name] = round(len(t) / (t[-1] - t[0]), 1) if len(t) > 1 else 0
    return out


def check(d: Path) -> list[str]:
    problems = []
    print(f"\n=== {d}")
    try:
        meta = read_meta(d)
        route = load_route(meta.get("route", "?"))
        s = load_sensors(d)
    except (FileNotFoundError, KeyError) as e:
        return [str(e)]
    print("sensors (Hz):", rates(d))
    print(f"duration {s.t.iloc[-1] - s.t.iloc[0]:.0f} s, route {meta['route']}, {len(route['marks'])} marks")
    still = s[s.t < s.t.iloc[0] + 8]
    gyro = np.linalg.norm(still[["gyrox", "gyroy", "gyroz"]].to_numpy(), axis=1).mean()
    print(f"first 8 s: mean gyro {gyro:.3f} rad/s" + ("  (OK, still)" if gyro < 0.1 else "  (NOT still)"))
    if gyro >= 0.1:
        problems.append("phone not still in the first 8 s: mag_detect reference is off (stand still 10 s next time)")
    field = np.linalg.norm(s[["magx", "magy", "magz"]].to_numpy(), axis=1)
    print(f"magnetic field: median {np.median(field):.0f} µT, range {field.min():.0f} to {field.max():.0f} µT (Earth ~40)")
    marks = mark_times(s, meta, d)
    print(f"marks found: {len(marks)} at {np.round(marks, 1).tolist()}" + (" (from marks_t)" if meta.get("marks_t") else ""))
    if len(marks) != len(route["marks"]):
        problems.append(f"{len(marks)} marks found, route has {len(route['marks'])}: read the times on the plot, "
                        "then set 'marks_t: t0, t1, ...' (or 'tap_height: <m/s²>') in route.txt")
    if meta.get("steps_counted"):
        print("steps_counted:", meta["steps_counted"])
    plot(d, s, marks, field, float(meta.get("tap_height", TAP_HEIGHT)))
    return problems


def plot(d, s, marks, field, tap_height):
    w = web_inputs(s)
    fig, ax = plt.subplots(3, 1, figsize=(14, 8), sharex=True)
    ax[0].plot(*tap_signal(d, s), lw=0.5)
    ax[0].axhline(tap_height, color="gray", ls="--", lw=0.8)
    ax[0].set_ylabel("tap spike (m/s²)")
    ax[1].plot(w.t, w.yaw, lw=0.8); ax[1].set_ylabel("gyro yaw (deg)")
    ax[2].plot(s.t, field, lw=0.8); ax[2].set_ylabel("field (µT)"); ax[2].set_xlabel("time (s)")
    for i, t in enumerate(marks):
        for a in ax:
            a.axvline(t, color="r", lw=0.8)
        ax[0].text(t, ax[0].get_ylim()[1] * 0.9, f" {i}", color="r")
    out = ARTIFACTS / "check" / f"{d.name}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.tight_layout(); fig.savefig(out, dpi=90); plt.close(fig)
    print("plot:", out)


if __name__ == "__main__":
    dirs = sys.argv[1:] or split_paths("tune") + split_paths("test")
    if not dirs:
        sys.exit("No walk given and splits.json is empty.")
    bad = {}
    for p in dirs:
        d = Path(p) if Path(p).is_absolute() else ROOT / p
        if problems := check(d):
            bad[str(d)] = problems
    print("\n" + ("ALL OK" if not bad else "PROBLEMS:"))
    for d, ps in bad.items():
        for p in ps:
            print(f"- {d}: {p}")
    sys.exit(1 if bad else 0)
