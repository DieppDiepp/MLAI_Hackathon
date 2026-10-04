"""Bước 8: tune one method's params on the tune split (grid search, same budget for every method), then
optionally run the best params once on the test split.

uv run python -m experiments.denoise.tune kalman --algo ekf
uv run python -m experiments.denoise.tune hmm_turn --detector thr --final true
uv run python -m experiments.denoise.tune step_ema --budget 27 --final true

Fixed params (e.g. --algo, --detector) go after the method name, like the method's own run.py.
The grid comes from the method's grid(p). Larger than --budget: a seeded random subset, the defaults always in.
Saved: artifacts/tune_<name>/<run>/trials.csv, best.json; with --final: artifacts/<name>_tuned/<run>/ (test).
"""
import argparse
import importlib
import itertools
import json
import random

import pandas as pd

from .common.data import load_split
from .common.metrics import summarize
from .common.run import evaluate, method_name, new_run, parse, score_walks

METHODS = ["baseline", "hmm_turn", "particle_filter", "step_ema", "kalman", "mag_detect", "ronin"]


def trials(grid: dict, defaults: dict, budget: int, seed: int) -> list[dict]:
    keys = list(grid)
    combos = [dict(zip(keys, v)) for v in itertools.product(*grid.values())]
    base = {k: defaults[k] for k in keys}
    rest = [c for c in combos if c != base]
    random.Random(seed).shuffle(rest)
    return [base] + rest[:max(0, budget - 1)]


def run(method: str, argv: list[str], budget: int, seed: int, final: bool):
    mod = importlib.import_module(f"experiments.denoise.{method}.run")
    _, fixed = parse(mod, argv)
    grid = mod.grid(fixed)
    if not grid:
        raise SystemExit(f"{method}: nothing to tune")
    walks = load_split("tune")
    name = method_name(mod, fixed)
    out = new_run(f"tune_{name}", {"fixed": fixed, "grid": grid, "budget": budget, "seed": seed}, "tune", walks)
    log = []
    for i, t in enumerate(trials(grid, fixed, budget, seed)):
        p = {**fixed, **t}
        per_walk, errs = score_walks(walks, out / "search", lambda w, o: mod.track(w, o, **p))
        s = summarize(per_walk, errs.err_m.to_numpy())
        log.append({**t, **s})
        print(f"[{i + 1}] {t} -> p75 {s['pos_err_p75_m']:.3f} m")
    df = pd.DataFrame(log)
    df.to_csv(out / "trials.csv", index=False)
    best = {**fixed, **{k: df.iloc[df.pos_err_p75_m.idxmin()][k] for k in grid}}
    best = {k: type(fixed[k])(v) for k, v in best.items()}  # numpy scalars -> plain types
    (out / "best.json").write_text(json.dumps({"params": best, "tune_p75": float(df.pos_err_p75_m.min()),
                                              "trials": len(df)}, indent=2), encoding="utf8")
    print(f"best {best}\n-> {out}")
    if final:
        evaluate(f"{name}_tuned", "test", best, lambda w, o: mod.track(w, o, **best))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("method", choices=METHODS)
    ap.add_argument("--budget", type=int, default=27)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--final", default="false", choices=["true", "false"])
    a, rest = ap.parse_known_args()
    run(a.method, rest, a.budget, a.seed, a.final == "true")
