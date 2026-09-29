"""Step 2 helper: zoomed tiles with a coordinate grid, so Claude can read room corners and names.

Grid: thin line every 10 px, green every 50 px, red + label every 100 px, all in ORIGINAL image
pixels, so any coordinate read off a tile is directly usable in <stem>.src.json.
With --src, the polygons of that file are drawn on top (red, with room index) to spot errors.

Usage:
  python crops.py <image.png> [--src X.src.json] [--out DIR]            # whole image in tiles
  python crops.py <image.png> --region x0 y0 x1 y1 [--src ...] [--out]  # one zoom box
  -> DIR/crops/<stem>_tile_<row>_<col>.png  or  DIR/crops/<stem>_zoom_<x0>_<y0>.png
"""
import argparse
from pathlib import Path

import cv2
import numpy as np

from common import imread, imwrite, load_json

TILE_W = 540    # tile size in image px before zoom
TILE_H = 360
ZOOM_W = 1400   # zoomed tile width in px (readable, not too big to view)


def annotate(im, src):
    g = im.copy()
    if src:
        for i, r in enumerate(src["rooms"]):
            if "polygon" in r:
                p = np.array(r["polygon"], np.int32)
            else:
                x0, y0, x1, y1 = r["rect"]
                p = np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], np.int32)
            cv2.polylines(g, [p], True, (0, 0, 255), 2)
            cv2.putText(g, str(i), tuple(p.min(0) + 4), 0, 0.45, (0, 0, 180), 1, cv2.LINE_AA)
        for w in src.get("walkways", []):
            x0, y0, x1, y1 = w["rect"]
            cv2.rectangle(g, (x0, y0), (x1, y1), (255, 0, 255), 1)
        fc = src.get("frame_corners")
        if fc:
            cv2.polylines(g, [np.array(fc, np.int32)], True, (255, 0, 0), 1)
    return g


def zoom(g, x0, y0, x1, y1):
    c = g[y0:y1, x0:x1]
    f = ZOOM_W / max(1, x1 - x0)
    c = cv2.resize(c, None, fx=f, fy=f, interpolation=cv2.INTER_CUBIC)
    for x in range((x0 // 10 + 1) * 10, x1, 10):
        X = int((x - x0) * f)
        col = (0, 0, 255) if x % 100 == 0 else (0, 170, 0) if x % 50 == 0 else (160, 160, 160)
        cv2.line(c, (X, 0), (X, c.shape[0]), col, 1 if x % 50 else 1)
        if x % 50 == 0:
            cv2.putText(c, str(x), (X + 2, 14), 0, 0.45, col, 1, cv2.LINE_AA)
    for y in range((y0 // 10 + 1) * 10, y1, 10):
        Y = int((y - y0) * f)
        col = (0, 0, 255) if y % 100 == 0 else (0, 170, 0) if y % 50 == 0 else (160, 160, 160)
        cv2.line(c, (0, Y), (c.shape[1], Y), col, 1)
        if y % 50 == 0:
            cv2.putText(c, str(y), (2, Y - 3), 0, 0.45, col, 1, cv2.LINE_AA)
    return c


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--src", help="draw polygons of this .src.json")
    ap.add_argument("--region", nargs=4, type=int, metavar=("X0", "Y0", "X1", "Y1"))
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    img = Path(a.image)
    out = (Path(a.out) if a.out else img.parent) / "crops"
    im = imread(img)
    H, W = im.shape[:2]
    g = annotate(im, load_json(a.src) if a.src else None)
    if a.region:
        x0, y0, x1, y1 = a.region
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
        p = out / f"{img.stem}_zoom_{x0}_{y0}.png"
        imwrite(p, zoom(g, x0, y0, x1, y1))
        print(p)
    else:
        # Full-size tiles only: the last row/column is shifted back to overlap its neighbour, so every
        # tile has the same zoom (a thin leftover strip zoomed to ZOOM_W would be unreadable).
        starts = lambda n, t: sorted({min(v, max(0, n - t)) for v in range(0, n, t)})
        for r, y0 in enumerate(starts(H, TILE_H)):
            for c, x0 in enumerate(starts(W, TILE_W)):
                p = out / f"{img.stem}_tile_{r}_{c}.png"
                imwrite(p, zoom(g, x0, y0, min(W, x0 + TILE_W), min(H, y0 + TILE_H)))
                print(p)
