"""Tests for extras.py and score.py. No Codex call, no credit.

Fixture: tests/fixtures/tang-2.gt.src.json = the SWE hand-checked tang-2 source
(floorplan-to-json/examples/tang-2.src.json) + our you_are_here + our elevator link rule.
"""
import copy
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import extras  # noqa: E402
import score  # noqa: E402

GT = HERE / "fixtures" / "tang-2.gt.src.json"
IMAGE = extras.SKILL / "examples" / "tang-2.png"
EXAMPLES = extras.SKILL / "examples"


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    """Run the SWE build.py on the ground truth, then add you_are_here."""
    out = tmp_path_factory.mktemp("build")
    subprocess.run([sys.executable, str(extras.SKILL / "scripts" / "build.py"), str(GT), "--image", str(IMAGE),
                    "--out", str(out)], check=True, capture_output=True, env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    src = extras.load_json(GT)
    return extras.add_you_are_here(src, extras.load_json(out / "tang-2.json"))


def test_you_are_here_lands_in_corridor_next_to_stair_1(built):
    x, y = built["you_are_here"]["at"]
    assert extras.inside_room(built, (x, y)) is None
    rooms = {r.get("link"): r["polygon"] for r in built["rooms"] if r.get("link")}
    stair_right = max(p[0] for p in rooms["stair-1"])
    elevator_left = min(p[0] for p in rooms["elevator-AB"])
    assert stair_right < x < elevator_left  # the pin sits between Staircase 1 and the visitor elevator


def test_ground_truth_passes_layer1(built):
    errs = [e for e in extras.check_floor(built) if e["kind"] != "empty_name"]
    assert errs == []


def test_layer1_flags_bad_link_and_yah_inside_room(built):
    bad = copy.deepcopy(built)
    for r in bad["rooms"]:
        if r.get("link") == "elevator-AB":
            r["link"] = "elevator-visitor"
    bad["you_are_here"]["at"] = [int(v) for v in bad["rooms"][0]["polygon"][0]]  # a corner of room 0
    kinds = [e["kind"] for e in extras.check_floor(bad)]
    assert "wrong_kind_or_link" in kinds and "you_are_here" in kinds


def test_missing_yah_is_only_info_but_low_count_is_error(built):
    bad = {k: v for k, v in built.items() if k != "you_are_here"}
    kinds = [e["kind"] for e in extras.check_floor(bad, draft_count=200)]
    assert "no_you_are_here" in kinds and "no_you_are_here" in extras.INFO_KINDS  # optional: user picks a spot
    assert "count" in kinds and "you_are_here" not in kinds


def test_building_check_catches_swe_example_link_mismatch():
    """SWE examples: visitor elevator is `elevator-visitor` on tang-2 but `elevator-AB` on tang-3."""
    floors = [extras.load_json(p) for p in sorted((EXAMPLES / "building").glob("*.json"))]
    details = " ".join(e["detail"] for e in extras.check_building(floors))
    assert "elevator-visitor" in details and "elevator-AB" in details


def test_register_moves_you_are_here_and_scale():
    built = {"you_are_here": {"at": [100, 50], "label_at": None},
             "scale": {"px_per_m": [10.0, 10.0], "source": "gmaps", "error_pct": 10, "refs": 1}}
    reg = extras.register_extras({"registration": {"scale": [2.0, 0.5], "offset": [10, 20]}}, built)
    assert reg["you_are_here"]["at"] == [210, 45]
    assert reg["scale"]["px_per_m"] == [20.0, 5.0]  # 1 m stays 1 m after the floor is stretched


# ---------- meter scale ----------
def test_scale_per_axis_and_best_source(built):
    x0, y0, x1, y1 = built["frame"]
    refs = [{"span": "frame_width", "meters": (x1 - x0) / 20, "source": "gmaps"},   # 20 px/m by Google Maps
            {"span": "frame_height", "meters": (y1 - y0) / 25, "source": "gmaps"},  # 25 px/m: not drawn to scale
            {"from": [100, 300], "to": [300, 305], "meters": 10, "source": "walk"}]  # 20 px/m walked, horizontal
    sc = extras.compute_scale(built, refs)
    assert sc["px_per_m"] == [20.0, 25.0]
    assert sc["source"] == "gmaps+walk" and sc["error_pct"] == 10


def test_scale_from_stair_links_and_one_axis(built):
    # stair-2 -> stair-1 is not axis-aligned: skipped; a pure vertical walk sets y, x copies it with 2x error
    refs = [{"from": "stair-2", "to": "stair-1", "meters": 30, "source": "walk"},
            {"from": [500, 100], "to": [500, 400], "meters": 15, "source": "walk"}]
    sc = extras.compute_scale(built, refs)
    assert sc["px_per_m"] == [20.0, 20.0] and sc["error_pct"] == 10
    assert extras.compute_scale(built, []) is None and extras.add_scale(built, []) is built


def test_route_meters():
    sc = {"px_per_m": [20.0, 10.0]}
    assert extras.route_meters([[0, 0], [200, 0], [200, 50]], sc) == pytest.approx(15.0)


def test_mark_preview_draws_label_box_and_yah():
    import numpy as np
    img = np.full((200, 300, 3), 255, np.uint8)
    floor = {"labels": [{"name": "KHOA X", "at": [150, 100], "w": 100, "h": 40}],
             "you_are_here": {"at": [20, 20]}}
    extras.mark_preview(img, floor)
    assert tuple(img[80, 150]) == extras.LABEL_COLOR   # top edge of the label box
    assert tuple(img[100, 150]) == (255, 255, 255)     # box is an outline, text stays visible
    assert tuple(img[20, 27]) == extras.YAH_COLOR      # you-are-here ring


# ---------- crop check on the real photo (skipped when raw data is not downloaded) ----------
PHOTO = extras.REPO / "data" / "hoanmy_thuduc" / "inbox" / "T2" / "IMG_2582.jpg"
GOOD_CROP = [610, 1470, 5215, 3550]  # read by hand on IMG_2582.jpg


@pytest.mark.skipif(not PHOTO.exists(), reason="raw photo not in data/")
@pytest.mark.parametrize("box, ok", [
    (GOOD_CROP, True),
    ([0, 0, 5712, 4284], False),         # whole photo: wall, logo, next board
    ([700, 1470, 5215, 3550], False),    # left edge cuts the operating-room block
    ([610, 1000, 5215, 3550], False),    # top edge in the title area
    ([610, 1470, 5215, 3800], False),    # bottom edge through the legend
    ([1500, 1600, 4000, 3000], False),   # too tight, cuts rooms
    ([678, 1571, 5212, 3499], False),    # top edge 25 px above the rooms: draft.py lost 27 pale rooms
])
def test_check_crop(box, ok):
    assert extras.check_crop(extras.load_image(PHOTO), box)[0] is ok


def test_score_perfect_on_itself():
    gt = extras.load_json(GT)
    rep = score.score(gt, gt)
    assert rep["recall"] == rep["precision"] == rep["name_acc"] == rep["link_acc"] == 1.0
    assert rep["yah_error_px"] == 0


def test_score_detects_errors():
    gt = extras.load_json(GT)
    pred = copy.deepcopy(gt)
    pred["rooms"][1]["name"] = "TO KIEM SOAT NHIEM KHUAN"  # diacritics lost
    del pred["rooms"][5]                                     # one room missed
    pred["you_are_here"]["at"] = [1107, 348]                 # 30 px off
    rep = score.score(pred, gt)
    assert rep["matched"] == len(gt["rooms"]) - 1
    assert rep["wrong_names"] == [["TỔ KIỂM SOÁT NHIỄM KHUẨN", "TO KIEM SOAT NHIEM KHUAN"]]
    assert rep["yah_error_px"] == 30.0
    json.dumps(rep, ensure_ascii=False)  # report is serialisable


@pytest.mark.skipif(not PHOTO.exists(), reason="raw photo not in data/")
def test_nudge_fixes_codex_box_on_frame_line():
    """Boxes Codex (gpt-5.6-luna, low) returned on 2026-10-01: edges on the thin frame line or too close to
    the top room row (draft.py then samples a room color as background and drops pale rooms)."""
    im = extras.load_image(PHOTO)
    for codex_box in ([678, 1571, 5176, 3570], [678, 1571, 5212, 3499]):  # two runs, two answers
        assert extras.check_crop(im, codex_box)[0] is False
        box, why = extras.nudge_crop(im, codex_box)
        assert box and extras.check_crop(im, box)[0] and box[0] >= codex_box[0] - 100


def test_leak_guard_catches_answer_key_reads():
    """On 2026-10-01 Codex copied floorplan-to-json/examples/tang-2.src.json instead of reading the photo."""
    import run
    ev = lambda c: json.dumps({"type": "item.completed", "item": {"type": "command_execution", "command": c}})
    events = "\n".join([
        ev(r'powershell -Command "Get-Content D:\Git\MLAI_Hackathon\floorplan-to-json\examples\tang-2.src.json"'),
        ev("cat D:/Git/MLAI_Hackathon/generate_map_pipeline/tests/fixtures/tang-2.gt.src.json"),
        ev(r"type D:\Git\MLAI_Hackathon\generate_map_pipeline\maps\hoanmy_thuduc\floors\tang-2.json"),
        ev("Get-Content D:/Git/MLAI_Hackathon/floorplan-to-json/SKILL.md"),  # allowed
        "not json",
    ])
    cmds = run.commands_run(events)
    assert len(cmds) == 4 and len(run.leaked(cmds)) == 3
