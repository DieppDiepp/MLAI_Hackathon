"""Bước 6 and 9: compare every method's latest run on one split with the baseline, apply the decision rule.

uv run python -m experiments.denoise.compare --split test

Per method (latest run folder in artifacts/<name>/ whose config split matches and whose walks equal the
baseline's): main metric = pooled p75 of mark errors. Gain % = (baseline - method) / baseline * 100.
95% CI of the gain by paired bootstrap over walks (same walks drawn for both). Rule (chốt trước khi chạy):
  pass = gain >= --min_gain AND CI low > 0 AND no secondary metric worse than baseline by > --max_worse %.
Runs on code with uncommitted changes (-dirty) are flagged: do not report them as final numbers.
Saved: artifacts/compare/<run>/comparison.csv and comparison.md (paste into the doc, mục 6).
"""
import argparse
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd

from .common.data import ROOT, load_route, read_meta
from .common.run import ARTIFACTS

SECONDARY = ["jump_p95_m", "heading_err_mean_deg", "leg_dist_err_pct", "step_count_err_pct", "off_route_events"]


def latest_runs(split: str) -> dict:
    found = {}
    for d in sorted(ARTIFACTS.glob("*/*/config.json")):
        cfg = json.loads(d.read_text(encoding="utf8"))
        name = d.parent.parent.name
        if cfg["split"] == split and (d.parent / "errors.csv").exists() and not name.startswith("tune_"):
            found[name] = (d.parent, cfg)  # sorted by time stamp: the last one wins
    return found


def p75(errs: pd.DataFrame, walks) -> float:
    return float(np.percentile(np.concatenate([errs.err_m[errs.walk == w] for w in walks]), 75))


def compare(split: str, min_gain: float, max_worse: float, boot: int, seed: int):
    runs = latest_runs(split)
    if "baseline" not in runs:
        raise SystemExit(f"No baseline run on '{split}'. Run: uv run python -m experiments.denoise.baseline.run --split {split}")
    bdir, bcfg = runs.pop("baseline")
    paths = [Path(w) if Path(w).is_absolute() else ROOT / w for w in bcfg["walks"]]
    unmeasured = sorted({m["route"] for m in map(read_meta, paths) if load_route(m["route"]).get("lengths_measured") is False})
    be, bm = pd.read_csv(bdir / "errors.csv"), pd.read_csv(bdir / "metrics.csv")
    walks = sorted(bm.walk)
    rng = np.random.default_rng(seed)
    draws = [rng.choice(walks, len(walks)) for _ in range(boot)]
    b_p75 = p75(be, walks)
    rows = [{"method": "baseline", "p75_m": b_p75, "gain_pct": 0.0, "ci_low": np.nan, "ci_high": np.nan,
             **{c: bm[c].mean() for c in SECONDARY + ["cost_us_per_sample"]}, "worse": "", "pass": "",
             "dirty": bcfg["dirty"], "run": bdir.name}]
    for name, (d, cfg) in sorted(runs.items()):
        m, e = pd.read_csv(d / "metrics.csv"), pd.read_csv(d / "errors.csv")
        if d.name[:15] < bdir.name[:15]:  # older than the baseline run: may use another route or older code
            print(f"skip {name}: its latest run is older than the baseline run, rerun it")
            continue
        if sorted(m.walk) != walks:
            print(f"skip {name}: walks differ from the baseline run, rerun both on the same split")
            continue
        g = (b_p75 - p75(e, walks)) / b_p75 * 100 if b_p75 else np.nan
        bs = [(p75(be, w) - p75(e, w)) / p75(be, w) * 100 for w in draws if p75(be, w) > 0]
        lo, hi = np.percentile(bs, [2.5, 97.5]) if bs else (np.nan, np.nan)
        worse = [c for c in SECONDARY if c in m and bm[c].mean() > 0 and
                 (m[c].mean() - bm[c].mean()) / bm[c].mean() * 100 > max_worse]
        rows.append({"method": name, "p75_m": p75(e, walks), "gain_pct": g, "ci_low": lo, "ci_high": hi,
                     **{c: m[c].mean() if c in m else np.nan for c in SECONDARY + ["cost_us_per_sample"]},
                     "worse": " ".join(worse), "pass": bool(g >= min_gain and lo > 0 and not worse),
                     "dirty": cfg["dirty"], "run": d.name})
    df = pd.DataFrame(rows)
    if unmeasured:  # mark positions are estimates, not tape measures: position gains decide nothing
        df["pass"] = df["pass"].map(lambda v: "" if v == "" else "n/a")
    out = ARTIFACTS / "compare" / f"{time.strftime('%Y%m%d-%H%M%S')}_{split}"
    out.mkdir(parents=True)
    df.to_csv(out / "comparison.csv", index=False)
    head = (f"Split `{split}`, {len(walks)} walks, {len(be)} marks. Rule: gain >= {min_gain}%, CI low > 0, "
            f"no secondary metric worse by > {max_worse}%. Bootstrap {boot} draws over walks, seed {seed}.\n"
            + (f"WARNING: route lengths not measured ({', '.join(unmeasured)}): p75_m, gain, leg_dist_err are "
               "indicative only, pass = n/a. Heading and turn columns are valid.\n" if unmeasured else "")
            + ("WARNING: fewer than 5 walks, the CI means nothing.\n" if len(walks) < 5 else "") + "\n")
    r = df.round(3).map(lambda v: "" if pd.isna(v) else str(v))
    md = "\n".join(["| " + " | ".join(r.columns) + " |", "|" + "---|" * len(r.columns)] +
                   ["| " + " | ".join(v) + " |" for v in r.to_numpy()])
    (out / "comparison.md").write_text(head + md + "\n", encoding="utf8")
    print(head + df.round(3).to_string(index=False), f"\n-> {out}")
    if df.dirty.any():
        print("WARNING: some runs are -dirty (uncommitted code). Commit, rerun, then report.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--split", default="test", choices=["tune", "test"])
    ap.add_argument("--min_gain", type=float, default=10.0)
    ap.add_argument("--max_worse", type=float, default=10.0)
    ap.add_argument("--boot", type=int, default=2000)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    compare(a.split, a.min_gain, a.max_worse, a.boot, a.seed)
