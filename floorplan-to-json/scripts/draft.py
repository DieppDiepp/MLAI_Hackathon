"""Step 1: automatic draft of room polygons from a colored floor-plan image.

Every room on these maps is a flat-colored block. Wipe text/icons, quantize colors (k-means),
drop background-like clusters, split each color cluster into rooms, snap outlines to
horizontal/vertical edges. The draft is rough on purpose: pale rooms near the background
color get missed and some neighbours merge. Claude fixes it by eye in step 2.

Usage: python draft.py <image.png> [--out DIR]
  -> DIR/<stem>.src.json        draft source file (photo pixel coords, names empty)
  -> DIR/debug/<stem>/*.png     1_gaps 2_detext 3_quantized 4_rooms 5_overlay
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from common import dump_json, imread, imwrite, orthogonalize

# Pixel sizes below are for a ~1600px-wide photo and scale with image width.
REF_W = 1600
MEDIAN = 7        # blur that wipes leftover text, keeps blocks (odd)
K = 16            # number of color clusters
BG_DIST = 14      # cluster closer than this to background color (Lab, tint x2) = background
GAP_TOPHAT = 12   # how much lighter a gap line is than its neighbours
GAP_LEN = 40      # min length of a gap line (text strokes are shorter)
MERGE = 12        # clusters closer than this are the same room color
CLOSE = 15        # fills text/icon holes inside a room
OPEN = 5          # removes bridges/specks per cluster
MIN_AREA = 400    # smallest room, px^2
MIN_THICK = 7     # room must contain a disk of this radius (drops halos/lines)
COMPACT_MIN = 0.1 # 4*pi*area/perimeter^2; rectangles >= ~0.3, halo rings ~0.04
FILL_MIN = 0.6    # room's own color must cover this share of its area
TEXT_MED = 21     # window for text removal; bigger than a text stroke
TEXT_DEV = 30     # pixel this far from that median = text/icon
EPS = 0.01        # approxPolyDP tolerance, fraction of perimeter


def odd(n):
    n = max(1, int(round(n)))
    return n if n % 2 else n + 1


def segment(im):
    """Return (room contours, dict of debug images)."""
    s = im.shape[1] / REF_W
    H, W = im.shape[:2]
    dbg = {}

    # Thin light lines between touching rooms: white top-hat, keep only long straight runs.
    gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    k = odd(9 * s)
    th = (cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, np.ones((k, k), np.uint8)) > GAP_TOPHAT).astype(np.uint8)
    L = max(3, int(GAP_LEN * s))
    gaps = (cv2.morphologyEx(th, cv2.MORPH_OPEN, np.ones((1, L), np.uint8))
            | cv2.morphologyEx(th, cv2.MORPH_OPEN, np.ones((L, 1), np.uint8)))
    gaps = cv2.dilate(gaps, np.ones((3, 3), np.uint8))
    dbg["1_gaps"] = 255 - gaps * 255

    # Wipe text/icons: pixels far from a big-window median (but not gap lines) take the median value.
    big = cv2.medianBlur(im, odd(TEXT_MED * s))
    text = (np.abs(im.astype(np.int16) - big).max(axis=2) > TEXT_DEV).astype(np.uint8)
    text[gaps > 0] = 0
    text = cv2.dilate(text, np.ones((3, 3), np.uint8))
    clean = np.where(text[..., None] > 0, big, im)
    dbg["2_detext"] = clean

    blur = cv2.medianBlur(clean, odd(MEDIAN * s))
    lab = cv2.cvtColor(blur, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab[..., 1:] = (lab[..., 1:] - 128) * 2  # weight tint: pale rooms differ from background mostly by hue

    cv2.setRNGSeed(0)
    _, lbl, cen = cv2.kmeans(lab.reshape(-1, 3), K, None,
                             (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3, cv2.KMEANS_PP_CENTERS)
    lbl = lbl.reshape(H, W).copy()
    # One room color can land in two near-identical clusters (lighting); merge them.
    root = list(range(K))
    for a in range(K):
        for b in range(a):
            if np.linalg.norm(cen[a] - cen[b]) < MERGE:
                root[a] = root[b]
                break
    lbl = np.array(root)[lbl]
    cen = cen[root]

    # Background color = median of a strip just inside the photo edge (edge itself has vignette).
    m, w = int(20 * s), max(1, int(8 * s))
    strip = np.concatenate([lab[m:m + w].reshape(-1, 3), lab[-m - w:-m].reshape(-1, 3),
                            lab[:, m:m + w].reshape(-1, 3), lab[:, -m - w:-m].reshape(-1, 3)])
    bg = np.median(strip, axis=0)
    is_bg = (np.linalg.norm(cen - bg, axis=1) < BG_DIST) | (cen[:, 0] > bg[0])  # bg, or lighter (white gaps/text)

    vis = cen.copy()
    vis[:, 1:] = vis[:, 1:] / 2 + 128
    q = cv2.cvtColor(vis[lbl].clip(0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    q[is_bg[lbl]] = 255
    dbg["3_quantized"] = q

    rooms = []
    ok, ck = odd(OPEN * s), odd(CLOSE * s)
    for c in range(K):
        if is_bg[c]:
            continue
        raw = (lbl == c).astype(np.uint8)
        if not raw.any():
            continue  # merged into another cluster
        mk = cv2.morphologyEx(raw, cv2.MORPH_CLOSE, np.ones((ck, ck), np.uint8))  # fill text/icons
        mk[gaps > 0] = 0  # re-split rooms the close just bridged
        mk = cv2.morphologyEx(mk, cv2.MORPH_OPEN, np.ones((ok, ok), np.uint8))
        for cnt in cv2.findContours(mk, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]:
            area = cv2.contourArea(cnt)
            if area < MIN_AREA * s * s:
                continue
            if 4 * np.pi * area / cv2.arcLength(cnt, True) ** 2 < COMPACT_MIN:
                continue  # long thin ring: shadow/halo around another room
            f = np.zeros((H, W), np.uint8)
            cv2.drawContours(f, [cnt], -1, 1, -1)  # filled: text holes inside the room disappear
            if cv2.distanceTransform(f, cv2.DIST_L2, 3).max() < MIN_THICK * s:
                continue
            if (raw & f).sum() < FILL_MIN * f.sum():
                continue  # mostly other colors inside: leftover text blob, not a room
            rooms.append(cnt)

    fill = np.full_like(im, 255)
    rng = np.random.default_rng(1)
    for cnt in rooms:
        cv2.drawContours(fill, [cnt], -1, rng.integers(0, 230, 3).tolist(), -1)
    dbg["4_rooms"] = fill
    return rooms, dbg


def to_polygon(cnt):
    p = cv2.approxPolyDP(cnt, EPS * cv2.arcLength(cnt, True), True).reshape(-1, 2)
    return orthogonalize(p) or p.tolist()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--out", default=None, help="output folder (default: next to the image)")
    a = ap.parse_args()
    src = Path(a.image)
    out = Path(a.out) if a.out else src.parent
    im = imread(src)
    cnts, dbg = segment(im)
    polys = [to_polygon(c) for c in cnts]
    polys.sort(key=lambda p: (min(y for _, y in p) // 40, min(x for x, _ in p)))  # reading order

    over = im.copy()
    for i, p in enumerate(polys):
        cv2.polylines(over, [np.array(p)], True, (0, 0, 255), 2)
        cv2.putText(over, str(i), tuple(np.array(p).mean(0).astype(int)), 0, 0.5, (0, 0, 0), 2)
    dbg["5_overlay"] = over
    dfolder = out / "debug" / src.stem
    dfolder.mkdir(parents=True, exist_ok=True)
    for name, img in dbg.items():
        imwrite(dfolder / f"{name}.png", img)

    H, W = im.shape[:2]
    draft = {
        "image": src.name,
        "floor_id": src.stem,
        "floor_name": "",
        "frame_corners": [[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]],  # TL, TR, BR, BL: fix in step 2
        "rooms": [{"name": "", "name_en": "",
                   **({"rect": [min(x for x, _ in p), min(y for _, y in p), max(x for x, _ in p), max(y for _, y in p)]}
                      if len(p) == 4 else {"polygon": p})} for p in polys],
        "labels": [],
        "walkways": [],
    }
    dst = out / f"{src.stem}.src.json"
    dump_json(dst, draft, one_per_line=("rooms", "labels", "walkways"))
    print(f"{len(polys)} draft rooms -> {dst}\ndebug -> {dfolder}")
