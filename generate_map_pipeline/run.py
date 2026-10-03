"""Map pipeline driver. The SWE skill `floorplan-to-json/` does the geometry; Codex does what Claude
does in that skill (zoom, read, fix the source file) through `codex exec`.

  floor:    Codex crop -> draft.py -> Codex generate -> [build.py + layer-1 checks
            + Codex verify -> Codex refine] x rounds -> maps/<hospital>/floors/<floor_id>.json
  building: register.py on all published floors -> maps/<hospital>/building/*.json

Usage (from the repo root):
  uv run python generate_map_pipeline/run.py floor    <config.json> <floor_id> [--rounds 3] [--no-verify]
                                                      [--seed SRC.json] [--image IMG] [--dry-run]
  uv run python generate_map_pipeline/run.py building <config.json>

Work folder runs/<hospital>/<floor_id>/:
  <floor_id>.png, crop.json      cropped photo and the crop box
  draft/                         draft.py output (draft source + debug images)
  <floor_id>.src.json            source Codex edits; <floor_id>.json + .preview.png: build.py output
  stages/                        snapshot after each step, to compare steps
  codex/<step>.prompt.md|.jsonl  what Codex was asked, and everything it did (JSONL events)
  usage.jsonl                    tokens and seconds per Codex call

Codex on Windows runs commands as a restricted sandbox user that cannot start the repo's Python
(it lives under AppData). `--approve-for-me` lets Codex ask for an escalated retry and has a model
approve it, which is what a person does by hand in interactive Codex.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import cv2

import extras

REPO = extras.REPO
PIPE = REPO / "generate_map_pipeline"
SCRIPTS = extras.SKILL / "scripts"
PY = sys.executable
# Ground truth and published maps: a model that reads them copies the answer instead of reading the photo.
FORBIDDEN = ("floorplan-to-json/examples", "generate_map_pipeline/tests", "generate_map_pipeline/maps")


def sh(*args):
    """Run a skill script with this venv's Python; return stdout, fail loudly."""
    r = subprocess.run([PY, *map(str, args)], env={**os.environ, "PYTHONIOENCODING": "utf-8"},
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        raise SystemExit(f"{args[0]} failed:\n{r.stdout}\n{r.stderr}")
    return r.stdout


# ---------- codex ----------
def events(text):
    out = []
    for line in text.splitlines():
        try:
            out.append(json.loads(line))
        except json.JSONDecodeError:
            pass
    return out


def commands_run(text):
    """Shell commands the agent ran, from `codex exec --json` events."""
    return [e["item"].get("command", "") for e in events(text)
            if e.get("type") == "item.completed" and e["item"].get("type") == "command_execution"]


def leaked(cmds):
    """Commands that touched the answer key. Paths may use / or one or two backslashes."""
    return [c for c in cmds if any(f in re.sub(r"[\\/]+", "/", c).lower() for f in FORBIDDEN)]


def codex(step, prompt, work, cfg, agent=True, images=(), schema=None, dry_run=False):
    """One `codex exec` call in the floor folder. agent=True: may run commands (with escalation);
    False: read-only, answers only. Returns the final message."""
    log = work / "codex"
    log.mkdir(parents=True, exist_ok=True)
    cmd = [shutil.which("codex") or "codex", "exec", "--skip-git-repo-check", "--ephemeral", "--json",
           "-m", cfg["model"], "-c", f'model_reasoning_effort="{cfg["effort"]}"', "-C", str(work)]
    cmd += ["--approve-for-me"] if agent else ["-s", "read-only"]
    for img in images:
        cmd += ["-i", str(img)]
    if schema:
        cmd += ["--output-schema", str(schema)]
    (log / f"{step}.prompt.md").write_text(prompt, encoding="utf-8")
    if dry_run:
        print(f"[dry-run] {step}: {' '.join(cmd)}  < {log / (step + '.prompt.md')}")
        return ""
    print(f"codex {step} ({cfg['model']}, {cfg['effort']}) ...", flush=True)
    t0 = time.time()
    r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding="utf-8")  # prompt on stdin
    (log / f"{step}.jsonl").write_text(r.stdout, encoding="utf-8")
    ev = events(r.stdout)
    usage = {k: sum((e.get("usage") or {}).get(k, 0) for e in ev)
             for k in ("input_tokens", "cached_input_tokens", "output_tokens")}
    cmds = commands_run(r.stdout)
    rec = {"step": step, "model": cfg["model"], "effort": cfg["effort"], "seconds": round(time.time() - t0),
           "returncode": r.returncode, **usage, "commands": len(cmds)}
    with open(work / "usage.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")
    print(f"  {rec}")
    if r.returncode:
        raise SystemExit(f"codex {step} failed:\n{r.stderr[-2000:]}")
    if leaks := leaked(cmds):  # the model opened the answer key: the result would score well for the wrong reason
        raise SystemExit(f"codex {step} read forbidden files (answer key):\n" + "\n".join(c[:300] for c in leaks))
    msgs = [e["item"]["text"] for e in ev if e.get("type") == "item.completed" and e["item"].get("type") == "agent_message"]
    return msgs[-1] if msgs else ""


def fill(name, **kw):
    return (PIPE / "prompts" / name).read_text(encoding="utf-8").format(repo=REPO.as_posix(), python=PY, **kw)


# ---------- crop ----------
GRID_W = 1600  # width of the gridded overview Codex sees when it proposes the crop


def grid_overview(im, dst):
    """Downscaled photo with a labelled grid every 100 px (of the overview), for Codex to read a box from."""
    s = GRID_W / im.shape[1]
    g = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    for v in range(100, max(g.shape[:2]), 100):
        cv2.line(g, (v, 0), (v, g.shape[0]), (0, 0, 255), 1)
        cv2.line(g, (0, v), (g.shape[1], v), (0, 0, 255), 1)
        cv2.putText(g, str(v), (v + 3, 18), 0, 0.55, (0, 0, 255), 2)
        cv2.putText(g, str(v), (3, v - 4), 0, 0.55, (0, 0, 255), 2)
    extras.save_image(dst, g)
    return s


def find_crop(a, conf, fcfg, im, work):
    """Crop box of the map area in photo px. Config `crop` wins; otherwise Codex proposes one on a
    gridded overview and extras.nudge_crop/check_crop must accept it. Cached in <work>/crop.json."""
    if fcfg.get("crop"):
        return fcfg["crop"]
    cache = work / "crop.json"
    if cache.exists():
        return json.loads(cache.read_text())["crop"]
    s = grid_overview(im, work / "codex" / "crop_overview.png")
    rep = codex("crop", fill("crop_map.md", floor_name=fcfg["floor_name"]), work, conf["codex"]["crop"], agent=False,
                images=[work / "codex" / "crop_overview.png"], schema=PIPE / "schemas" / "crop.schema.json",
                dry_run=a.dry_run)
    if not rep:
        return None  # dry run
    r = json.loads(rep)
    box = [int(round(r[k] / s)) for k in ("x0", "y0", "x1", "y1")]
    print(f"Codex proposed crop {box}: {r['note']}")
    box, why = extras.nudge_crop(im, box)
    if not box:
        raise SystemExit(f"Codex crop rejected: {why}\nPut \"crop\": [x0, y0, x1, y1] (photo px) in the config.")
    cache.write_text(json.dumps({"crop": box, "check": why}))
    print(f"crop {box} accepted by check_crop ({why})")
    return box


def prepare_image(a, conf, fcfg, work, dst):
    """Crop the map area out of the phone photo and cap its width (skill params assume ~1600-2000 px).
    Returns False on a dry run without a crop yet."""
    im = extras.load_image(REPO / fcfg["photo"])
    box = find_crop(a, conf, fcfg, im, work)
    if box is None:
        return False
    ok, why = extras.check_crop(im, box)
    if not ok:
        raise SystemExit(f"crop {box} rejected: {why}")
    x0, y0, x1, y1 = box
    im = im[y0:y1, x0:x1]
    s = fcfg.get("max_width", 2000) / im.shape[1]
    if s < 1:
        im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    extras.save_image(dst, im)
    return True


# ---------- floor ----------
def build_and_check(work, fid, draft_count, scale_refs=None):
    """build.py + you-are-here + meter scale + layer-1 checks. Returns (floor dict, errors, build warnings)."""
    src = extras.load_json(work / f"{fid}.src.json")
    log = sh(SCRIPTS / "build.py", work / f"{fid}.src.json", "--out", work)
    warns = [l[5:] for l in log.splitlines() if l.startswith("WARN ")]
    floor = extras.add_you_are_here(src, extras.load_json(work / f"{fid}.json"))
    floor = extras.add_scale(floor, scale_refs)
    extras.dump_json(work / f"{fid}.json", floor, one_per_line=extras.ROOMS_ONE_PER_LINE)
    prev = work / f"{fid}.preview.png"  # add labels[] boxes and you-are-here for reviewers
    extras.save_image(prev, extras.mark_preview(extras.load_image(prev), floor))
    errs = [e for e in extras.check_floor(floor, draft_count) if e["kind"] not in extras.INFO_KINDS]
    return floor, errs, warns


def rooms_table(floor):
    return "\n".join(f"{r['id']:>3} | {r['name']} | {r['name_en']} | {r.get('kind', '')} | {r.get('link', '')}"
                     for r in floor["rooms"])


def snap(work, src_name, tag):
    (work / "stages").mkdir(exist_ok=True)
    shutil.copy(work / src_name, work / "stages" / f"{tag}{Path(src_name).suffix}")


def run_floor(a, conf):
    fid = a.floor_id
    fcfg = conf["floors"][fid]
    work = PIPE / "runs" / conf["hospital_id"] / fid
    work.mkdir(parents=True, exist_ok=True)
    img = work / f"{fid}.png"
    if a.image:
        shutil.copy(a.image, img)
    elif not img.exists() and not prepare_image(a, conf, fcfg, work, img):
        print("[dry-run] the next steps need the crop; run without --dry-run (crop costs one small Codex call)")
        return
    src = work / f"{fid}.src.json"
    names = dict(floor_id=fid, floor_name=fcfg["floor_name"], image=img.name)
    gen = conf["codex"]["generate"]

    if a.seed:
        shutil.copy(a.seed, src)
        draft_count = None
    else:
        if not (work / "draft" / f"{fid}.src.json").exists():
            print(sh(SCRIPTS / "draft.py", img, "--out", work / "draft").strip())
        draft_count = len(extras.load_json(work / "draft" / f"{fid}.src.json")["rooms"])
        shutil.copy(work / "draft" / f"{fid}.src.json", src)
        print(f"  generate report: {codex('generate', fill('generate_floor.md', **names), work, gen, images=[img], dry_run=a.dry_run)}")
        if a.dry_run:
            return
        snap(work, src.name, "1_generate.src")

    open_errs = []
    for rnd in range(1, a.rounds + 1):
        floor, errs, warns = build_and_check(work, fid, draft_count, fcfg.get("scale_refs"))
        snap(work, f"{fid}.preview.png", f"r{rnd}_preview")
        print(f"round {rnd}: {len(floor['rooms'])} rooms, layer-1 errors: {len(errs)}, build warnings: {len(warns)}")
        for w in warns:
            print("  WARN", w)
        if not a.no_verify:
            before = src.read_bytes()
            rep = codex(f"verify_r{rnd}", fill("verify_floor.md", **names, rooms_table=rooms_table(floor)), work,
                        conf["codex"]["verify"], images=[img, work / f"{fid}.preview.png"],
                        schema=PIPE / "schemas" / "verify_report.schema.json")
            if src.read_bytes() != before:  # the verifier only reports; it must not edit
                src.write_bytes(before)
                print("  WARN verify edited the source file; change undone")
            errs += json.loads(rep)["errors"] if rep else []
        (work / "stages" / f"r{rnd}_errors.json").write_text(json.dumps(errs, ensure_ascii=False, indent=1), encoding="utf-8")
        for e in errs:
            print("  ERR", json.dumps(e, ensure_ascii=False))
        open_errs = errs
        if not errs or rnd == a.rounds:
            break
        print(f"  refine report: {codex(f'refine_r{rnd}', fill('refine_floor.md', **names, errors=json.dumps(errs, ensure_ascii=False, indent=1)), work, gen)}")
        snap(work, src.name, f"r{rnd}_refine.src")

    if open_errs:  # ask the team: stays open until a person fixes src.json and reruns with --seed
        (work / "open_issues.json").write_text(json.dumps(open_errs, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{len(open_errs)} issue(s) left for the team -> {work / 'open_issues.json'}")
    dst = PIPE / "maps" / conf["hospital_id"]
    for f, sub in ((f"{fid}.json", "floors"), (f"{fid}.src.json", "src"), (f"{fid}.preview.png", "preview")):
        (dst / sub).mkdir(parents=True, exist_ok=True)
        shutil.copy(work / f, dst / sub / f)
    print(f"published -> {dst / 'floors' / (fid + '.json')}")


# ---------- building ----------
def run_building(a, conf):
    dst = PIPE / "maps" / conf["hospital_id"]
    files = sorted((dst / "floors").glob("*.json"))
    tmp = PIPE / "runs" / conf["hospital_id"] / "_building"
    print(sh(SCRIPTS / "register.py", *files, "--out", tmp).strip())
    out = []
    for f in files:
        reg = extras.register_extras(extras.load_json(tmp / f.name), extras.load_json(f))
        extras.dump_json(dst / "building" / f.name, reg, one_per_line=extras.ROOMS_ONE_PER_LINE)
        out.append(reg)
    for e in extras.check_building(out):
        print("ERR", json.dumps(e, ensure_ascii=False))
    print(f"building -> {dst / 'building'}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("floor")
    f.add_argument("config")
    f.add_argument("floor_id")
    f.add_argument("--rounds", type=int, default=3)
    f.add_argument("--no-verify", action="store_true")
    f.add_argument("--dry-run", action="store_true")
    f.add_argument("--seed")
    f.add_argument("--image")
    b = sub.add_parser("building")
    b.add_argument("config")
    a = ap.parse_args()
    conf = json.loads(Path(a.config).read_text(encoding="utf-8"))
    run_floor(a, conf) if a.cmd == "floor" else run_building(a, conf)
