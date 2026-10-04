"""E0: the current system (src/web/pdr.js as it is). Every other experiment is compared to this run.

uv run python -m experiments.denoise.baseline.run --split tune
"""
import sys

from ..common.run import main, replay

NAME = "baseline"
DEFAULTS = {}


def grid(p):
    return {}


def track(walk, out):
    return replay(walk, out)


if __name__ == "__main__":
    main(sys.modules[__name__])
