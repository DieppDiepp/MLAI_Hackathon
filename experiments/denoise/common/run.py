"""Shared run loop: one artifact folder per run, replay each walk, score it, save everything.

Every method folder has a run.py module with the same shape, so main(), tune.py and run_all.py treat them alike:
    NAME       artifact folder name, may use params: "kalman_{algo}"
    DEFAULTS   params and their default values (each becomes a --<name> CLI option)
    grid(p)    {param: [values]} that tune.py searches, given the fixed params p (may be empty)
    track(walk, out, **params) -> track DataFrame (see common/metrics.py)

Artifact layout: experiments/denoise/artifacts/<name>/<YYYYmmdd-HHMMSS>_<git sha>[-dirty]/
    config.json   method, params, split, walk list, git commit (+ dirty flag): enough to rerun it
    metrics.csv   one row per walk, same columns for every method (common/metrics.py)
    errors.csv    every mark error (walk, mark, err_m), used by compare.py
    summary.json  pooled numbers for _context/05_research/giam_nhieu_dinh_vi.md, mục 6
    walks/<walk>/ inputs.csv, route.json, overrides, track.csv, fused.csv, timing.json
"""
import argparse
import json
import os
import subprocess
import time
from contextlib import contextmanager
from pathlib import Path

import numpy as np
import pandas as pd

from .data import HERE, ROOT, load_split, web_inputs
from .metrics import summarize, walk_metrics

REPLAY = Path(__file__).with_name("replay.js")
ARTIFACTS = HERE / "artifacts"


def _git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()


def new_run(name: str, params: dict, split: str, walks) -> Path:
    sha, dirty = _git("rev-parse", "--short", "HEAD"), bool(_git("status", "--porcelain"))
    stamp = time.strftime("%Y%m%d-%H%M%S")
    run = ARTIFACTS / name / f"{stamp}_{sha}{'-dirty' if dirty else ''}"
    while run.exists():  # two runs in the same second
        run = run.with_name(run.name + "x")
    run.mkdir(parents=True)
    (run / "config.json").write_text(json.dumps({
        "method": name, "params": params, "split": split,
        "walks": [str(w.dir.relative_to(ROOT) if w.dir.is_relative_to(ROOT) else w.dir) for w in walks],
        "git": sha, "dirty": dirty}, indent=2, ensure_ascii=False), encoding="utf8")
    return run


@contextmanager
def timed(out: Path):
    """Adds the Python time of a method's own computation to out/py_timing.json (cost metric)."""
    out.mkdir(parents=True, exist_ok=True)
    f, t = out / "py_timing.json", time.perf_counter()
    yield
    prev = json.loads(f.read_text())["py_ms"] if f.exists() else 0.0
    f.write_text(json.dumps({"py_ms": prev + (time.perf_counter() - t) * 1000}))


def replay(walk, out: Path, heading=None, steps=None, patch=None, params=None, knobs=None) -> pd.DataFrame:
    """Run src/web/pdr.js on this walk. heading: DataFrame t,heading (plan deg); steps: DataFrame t,len (m);
    knobs: {"fusion": {...}, "step": {...}} constant overrides."""
    out.mkdir(parents=True, exist_ok=True)
    if not (out / "inputs.csv").exists():  # same walk, same inputs: reuse across repeated replays
        web_inputs(walk.s).to_csv(out / "inputs.csv", index=False)
    (out / "route.json").write_text(json.dumps(walk.route), encoding="utf8")
    for name, df in (("heading", heading), ("steps", steps)):
        f = out / f"{name}.csv"
        if df is not None:
            df.to_csv(f, index=False)
        elif f.exists():
            f.unlink()  # a reused folder must not keep an override from an earlier replay
    env = {**os.environ, "PATCH_PARAMS": json.dumps(params or {}), "KNOBS": json.dumps(knobs or {})}
    subprocess.run(["node", str(REPLAY), str(out), *([str(patch)] if patch else [])], check=True, env=env)
    return pd.read_csv(out / "track.csv")


def score_walks(walks, run: Path, track_fn) -> tuple[pd.DataFrame, pd.DataFrame]:
    """-> per-walk metrics, and every mark error (walk, mark, err_m)."""
    rows, errs = [], []
    for w in walks:
        out = run / "walks" / w.name
        (out / "py_timing.json").unlink(missing_ok=True)
        track = track_fn(w, out)
        track.to_csv(out / "track.csv", index=False)
        m, err = walk_metrics(track, w, out)
        rows.append({"walk": w.name, **m})
        errs += [{"walk": w.name, "mark": i, "err_m": e} for i, e in enumerate(err)]
    return pd.DataFrame(rows), pd.DataFrame(errs)


def evaluate(name: str, split: str, params: dict, track_fn, walks=None) -> dict:
    """track_fn(walk, out_dir) -> track DataFrame. Scores every walk of the split and saves the run."""
    walks = walks or load_split(split)
    run = new_run(name, params, split, walks)
    per_walk, errs = score_walks(walks, run, track_fn)
    per_walk.to_csv(run / "metrics.csv", index=False)
    errs.to_csv(run / "errors.csv", index=False)
    summary = summarize(per_walk, errs.err_m.to_numpy())
    (run / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf8")
    print(per_walk.round(2).to_string(index=False), "\n", json.dumps(summary, indent=2), f"\n-> {run}")
    return summary


def method_name(mod, params) -> str:
    return mod.NAME.format(**params)


def parse(mod, argv=None):
    """--split tune|test plus one --<param> per DEFAULTS entry (booleans: --x true|false)."""
    p = argparse.ArgumentParser(description=mod.__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--split", default="tune", choices=["tune", "test"])
    for k, v in mod.DEFAULTS.items():
        p.add_argument(f"--{k}", default=v, type=(lambda s: s.lower() == "true") if isinstance(v, bool) else type(v))
    a = vars(p.parse_args(argv))
    return a.pop("split"), a


def main(mod, argv=None):
    split, params = parse(mod, argv)
    return evaluate(method_name(mod, params), split, params, lambda w, out: mod.track(w, out, **params))
