"""E7: tune pdr.js knobs with RL (REINFORCE) vs grid search, same number of evaluations each.

uv run python -m experiments.denoise.rl.run --levels 3            # search on tune (3^4 = 81 evaluations each)
uv run python -m experiments.denoise.rl.run --levels 3 --final true   # then the best of each, once on test

One evaluation = replay every tune walk with one knob set, reward = -pooled p75 mark error (main metric).
Knobs reach pdr.js through its optional `knobs` argument (headingFusion, stepDetector); defaults = the app.
REINFORCE: Gaussian policy over the knobs scaled to [0, 1], one-step episodes, batch-mean baseline.
Saved in the run folder: trials.csv (every evaluation), best.json, and with --final true two test runs
(artifacts/rl_grid/..., artifacts/rl_reinforce/...) with the same metrics as every other method.
"""
import itertools
import json
import sys

import numpy as np
import pandas as pd

from ..common.data import load_split
from ..common.metrics import summarize
from ..common.run import evaluate, new_run, parse, replay, score_walks

DEFAULTS = {"levels": 3, "batch": 9, "lr": 0.5, "sigma": 0.2, "seed": 0, "final": False}
# (group, knob, low, high); app defaults: COMPASS_GAIN 0.02, GATE_DEG 25, ROUTE_GAIN 0.1, MIN_PEAK 0.9
SPACE = [("fusion", "COMPASS_GAIN", 0.005, 0.1), ("fusion", "GATE_DEG", 10.0, 45.0),
         ("fusion", "ROUTE_GAIN", 0.02, 0.3), ("step", "MIN_PEAK", 0.5, 1.5)]


def knobs_of(u) -> dict:
    k = {}
    for (g, name, lo, hi), x in zip(SPACE, np.clip(u, 0, 1)):
        k.setdefault(g, {})[name] = float(lo + x * (hi - lo))
    return k


def make_objective(walks, scratch, log):
    def f(u, algo):
        per_walk, errs = score_walks(walks, scratch, lambda w, out: replay(w, out, knobs=knobs_of(u)))
        p75 = summarize(per_walk, errs.err_m.to_numpy())["pos_err_p75_m"]
        k = knobs_of(u)
        log.append({"algo": algo, **{n: k[g][n] for g, n, _, _ in SPACE}, "p75": p75})
        return p75
    return f


def grid(f, levels):
    pts = [np.array(p) for p in itertools.product(np.linspace(0, 1, levels), repeat=len(SPACE))]
    scores = [f(u, "grid") for u in pts]
    return pts[int(np.argmin(scores))], min(scores)


def reinforce(f, budget, batch, lr, sigma, seed):
    rng, mu, best = np.random.default_rng(seed), np.full(len(SPACE), 0.5), (None, np.inf)
    for _ in range(budget // batch):
        x = np.clip(mu + sigma * rng.standard_normal((batch, len(SPACE))), 0, 1)
        r = -np.array([f(u, "reinforce") for u in x])  # reward = -p75
        i = r.argmax()
        if -r[i] < best[1]:
            best = (x[i], -r[i])
        adv = (r - r.mean()) / (r.std() + 1e-9)
        mu = np.clip(mu + lr * (adv[:, None] * (x - mu)).mean(0) / sigma, 0, 1)
        sigma *= 0.9
    return best


if __name__ == "__main__":
    _, params = parse(sys.modules[__name__])
    final = params.pop("final")
    walks = load_split("tune")
    run, log = new_run("rl", params, "tune", walks), []
    f = make_objective(walks, run / "search", log)
    budget = params["levels"] ** len(SPACE)
    g_u, g_p75 = grid(f, params["levels"])
    r_u, r_p75 = reinforce(f, budget, params["batch"], params["lr"], params["sigma"], params["seed"])
    pd.DataFrame(log).to_csv(run / "trials.csv", index=False)
    best = {"grid": {"knobs": knobs_of(g_u), "tune_p75": g_p75}, "reinforce": {"knobs": knobs_of(r_u), "tune_p75": r_p75},
            "budget_each": budget}
    (run / "best.json").write_text(json.dumps(best, indent=2), encoding="utf8")
    print(json.dumps(best, indent=2), f"\n-> {run}")
    if final:
        for algo, u in (("grid", g_u), ("reinforce", r_u)):
            evaluate(f"rl_{algo}", "test", best[algo]["knobs"], lambda w, out, u=u: replay(w, out, knobs=knobs_of(u)))
