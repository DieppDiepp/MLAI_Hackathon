"""RoNIN ablation: how much of E6's result comes from our route help, our compass start and the gyro bias removal.

uv run --extra ronin python -m experiments.denoise.ronin.ablation --split test

Variants (all on the same walks, same model):
  snap_compass         E6 as in the app: route tracker + route pull, north from the compass, gyro bias removed
  free_compass         RoNIN paper setup: plain dead reckoning, no route help at all
  snap_route           north from the route's first leg instead of the compass (no compass at all)
  free_route           both
  snap_compass_nobias  no gyro bias removal (what the web and backend do today)
  free_compass_nobias
Not run: "walls only" (blocked by walls, no route snapping): the KTX routes have no wall geometry.
Each variant is a normal run in artifacts/ronin_<variant>/; the table goes to artifacts/ronin_ablation/<run>/.
"""
import argparse
import json

import pandas as pd

from ..common.data import ROOT
from ..common.run import evaluate
from . import run as ronin

ART = ROOT / "experiments" / "denoise" / "artifacts"

VARIANTS = {
    "snap_compass": {},
    "free_compass": {"free": True},
    "snap_route": {"north_from": "route"},
    "free_route": {"north_from": "route", "free": True},
    "snap_compass_nobias": {"still_s": 0.0},
    "free_compass_nobias": {"still_s": 0.0, "free": True},
}


def main(split):
    rows = []
    for name, extra in VARIANTS.items():
        p = {**ronin.DEFAULTS, **extra}
        evaluate(f"ronin_{name}", split, p, lambda w, o, p=p: ronin.track(w, o, **p))
        run = sorted((ART / f"ronin_{name}").iterdir())[-1]  # the run evaluate() just wrote
        errs = pd.read_csv(run / "errors.csv")
        per_mark = errs.groupby("mark").err_m.mean()  # mark 0 = start, then corners / turnaround, last = end
        s = json.loads((run / "summary.json").read_text(encoding="utf8"))
        rows.append({"variant": name, **{f"err_mark{m}_m": round(v, 2) for m, v in per_mark.items()},
                     "pos_err_p75_m": round(s["pos_err_p75_m"], 2), "leg_dist_err_pct": round(s["mean_leg_dist_err_pct"], 1),
                     "heading_err_deg": round(s["mean_heading_err_mean_deg"], 2), "off_route": s["mean_off_route_events"]})
    df = pd.DataFrame(rows)
    out = ART / "ronin_ablation" / run.name
    out.mkdir(parents=True, exist_ok=True)
    df.to_csv(out / "ablation.csv", index=False)
    print(df.to_string(index=False))
    print(f"-> {out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--split", default="test")
    main(ap.parse_args().split)
