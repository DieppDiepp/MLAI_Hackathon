"""Run every method with its default params on one split, then compare.py. RL (rl/run.py) and tuning
(tune.py) are separate because they take much longer.

uv run python -m experiments.denoise.run_all --split test
uv run --extra ronin python -m experiments.denoise.run_all --split test --ronin true   # + E6

A method that fails is reported and skipped; the others still run.
"""
import argparse
import subprocess
import sys

from .common.data import ROOT

RUNS = [["baseline"], ["hmm_turn", "--detector", "hmm"], ["hmm_turn", "--detector", "thr"], ["particle_filter"],
        ["step_ema"], ["kalman", "--algo", "ekf"], ["kalman", "--algo", "vqf"], ["mag_detect"]]

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--split", default="test", choices=["tune", "test"])
    ap.add_argument("--ronin", default="false", choices=["true", "false"])
    ap.add_argument("--ronin_weights", default="", help="default: the ResNet .pt under <RONIN_DIR>/pretrained")
    a = ap.parse_args()
    runs = RUNS + ([["ronin", "--weights", a.ronin_weights]] if a.ronin == "true" or a.ronin_weights else [])
    failed = []
    for m, *args in runs:
        print(f"\n===== {m} {' '.join(args)}")
        r = subprocess.run([sys.executable, "-m", f"experiments.denoise.{m}.run", "--split", a.split, *args], cwd=ROOT)
        if r.returncode:
            failed.append(f"{m} {' '.join(args)}")
    subprocess.run([sys.executable, "-m", "experiments.denoise.compare", "--split", a.split], cwd=ROOT)
    if failed:
        sys.exit(f"FAILED: {failed}")
