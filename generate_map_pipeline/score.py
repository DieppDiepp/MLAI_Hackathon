"""Compare a generated <stem>.src.json with a hand-checked ground truth of the same photo.

Both files use photo pixel coordinates, so rooms are matched by overlap (IoU) directly.

Usage: uv run python generate_map_pipeline/score.py <pred.src.json> <gt.src.json> [--align GT_IMG PRED_IMG]
Prints a JSON report: room recall/precision, name accuracy, link accuracy, you-are-here error.

--align: the ground truth was drawn on another crop of the same board (e.g. the SWE example image).
Its coordinates are moved onto the prediction image with a SIFT feature-match homography first.
"""
import argparse
import json
import unicodedata

import cv2
import numpy as np
from scipy.optimize import linear_sum_assignment

IOU_MIN = 0.5


def polygon(room):
    if "polygon" in room:
        return np.array(room["polygon"], np.int32)
    x0, y0, x1, y1 = room["rect"]
    return np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], np.int32)


def masks(rooms, shape):
    out = []
    for r in rooms:
        m = np.zeros(shape, np.uint8)
        cv2.fillPoly(m, [polygon(r)], 1)
        out.append(m.astype(bool))
    return out


def norm(s):
    """Compare names ignoring case and extra spaces, but NOT diacritics (they matter in Vietnamese)."""
    return " ".join(unicodedata.normalize("NFC", s or "").upper().split())


def align(gt, gt_img, pred_img):
    """Map every coordinate of gt (drawn on gt_img) onto pred_img. Returns (new gt, inlier count)."""
    a, b = (cv2.cvtColor(cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_COLOR), cv2.COLOR_BGR2GRAY)
            for p in (gt_img, pred_img))
    sift = cv2.SIFT_create(8000)
    ka, da = sift.detectAndCompute(a, None)
    kb, db = sift.detectAndCompute(b, None)
    pairs = [m for m, n in cv2.BFMatcher().knnMatch(da, db, k=2) if m.distance < 0.75 * n.distance]
    H, inl = cv2.findHomography(np.float32([ka[m.queryIdx].pt for m in pairs]),
                                np.float32([kb[m.trainIdx].pt for m in pairs]), cv2.RANSAC, 3.0)
    move = lambda pts: cv2.perspectiveTransform(np.float32([pts]), H)[0].round().astype(int).tolist()
    out = {**gt, "rooms": []}
    for r in gt["rooms"]:
        pts = polygon(r).tolist()  # read before dropping the "rect" shorthand
        r = {k: v for k, v in r.items() if k != "rect"}
        r["polygon"] = move(pts)
        out["rooms"].append(r)
    if gt.get("you_are_here"):
        out["you_are_here"] = {"at": move([gt["you_are_here"]["at"]])[0]}
    return out, int(inl.sum())


def score(pred, gt):
    pts = np.concatenate([polygon(r) for r in pred["rooms"] + gt["rooms"]])
    shape = (int(pts[:, 1].max()) + 2, int(pts[:, 0].max()) + 2)
    P, G = masks(pred["rooms"], shape), masks(gt["rooms"], shape)
    iou = np.zeros((len(G), len(P)))
    for i, g in enumerate(G):
        for j, p in enumerate(P):
            inter = (g & p).sum()
            if inter:
                iou[i, j] = inter / (g | p).sum()
    gi, pj = linear_sum_assignment(-iou)
    pairs = [(i, j) for i, j in zip(gi, pj) if iou[i, j] >= IOU_MIN]
    names_ok = [norm(gt["rooms"][i]["name"]) == norm(pred["rooms"][j].get("name")) for i, j in pairs]
    names_en_ok = [norm(gt["rooms"][i].get("name_en")) == norm(pred["rooms"][j].get("name_en")) for i, j in pairs]
    gt_links = [(i, j) for i, j in pairs if gt["rooms"][i].get("link")]
    links_ok = [gt["rooms"][i]["link"] == pred["rooms"][j].get("link") for i, j in gt_links]
    rep = {
        "gt_rooms": len(G), "pred_rooms": len(P), "matched": len(pairs),
        "recall": round(len(pairs) / max(1, len(G)), 3),
        "precision": round(len(pairs) / max(1, len(P)), 3),
        "mean_iou": round(float(np.mean([iou[i, j] for i, j in pairs])) if pairs else 0.0, 3),
        "name_acc": round(sum(names_ok) / max(1, len(pairs)), 3),
        "name_en_acc": round(sum(names_en_ok) / max(1, len(pairs)), 3),
        "link_acc": round(sum(links_ok) / max(1, len(gt_links)), 3),
        "missed_gt": [gt["rooms"][i]["name"] for i in range(len(G)) if i not in {a for a, _ in pairs}],
        "wrong_names": [[gt["rooms"][i]["name"], pred["rooms"][j].get("name")]
                        for (i, j), ok in zip(pairs, names_ok) if not ok],
    }
    g_yah, p_yah = gt.get("you_are_here"), pred.get("you_are_here")
    if g_yah:
        rep["yah_error_px"] = (round(float(np.hypot(*np.subtract(g_yah["at"], p_yah["at"]))), 1)
                               if p_yah and p_yah.get("at") else None)
    return rep


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("pred")
    ap.add_argument("gt")
    ap.add_argument("--align", nargs=2, metavar=("GT_IMG", "PRED_IMG"))
    a = ap.parse_args()
    load = lambda p: json.load(open(p, encoding="utf-8"))
    gt = load(a.gt)
    extra = {}
    if a.align:
        gt, extra["align_inliers"] = align(gt, *a.align)
    print(json.dumps({**extra, **score(load(a.pred), gt)}, ensure_ascii=False, indent=1))
