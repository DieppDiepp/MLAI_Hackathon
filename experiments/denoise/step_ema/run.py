"""E3: step length factor k as an exponential moving average of per-leg estimates.

Fidelity: OUR OWN variant, inspired by paper B2 (Sensors 2026, "Linear + EMA"). B2 adapts the Weinberg
coefficient at every step with a motion-state classifier trained on 23 people; we have no such training data,
so only the update rule of our corner-based learner changes. B2's numbers do not transfer to this variant.

uv run python -m experiments.denoise.step_ema.run --split tune --alpha 0.3

Note: the current PDR.stepLearner already moves k part of the way (k *= ratio^0.5), i.e. an EMA in log space.
So E3 mostly tests the gain and linear vs log update. If it lands within noise of E0, drop it.
"""
import sys
from pathlib import Path

from ..common.run import main, replay

NAME = "step_ema"
DEFAULTS = {"alpha": 0.3}
PATCH = Path(__file__).with_name("learner_ema.js")


def grid(p):
    return {"alpha": [0.1, 0.2, 0.3, 0.5, 0.7, 0.9]}


def track(walk, out, alpha):
    return replay(walk, out, patch=PATCH, params={"alpha": alpha})


if __name__ == "__main__":
    main(sys.modules[__name__])
