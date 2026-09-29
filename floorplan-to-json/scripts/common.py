"""Shared helpers for the floorplan-to-json scripts."""
import json
from pathlib import Path

import cv2
import numpy as np


def imread(path):
    """cv2.imread that also works with non-ASCII Windows paths."""
    im = cv2.imdecode(np.fromfile(str(path), np.uint8), cv2.IMREAD_COLOR)
    if im is None:
        raise SystemExit(f"cannot read image {path}")
    return im


def imwrite(path, img):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    cv2.imencode(Path(path).suffix or ".png", img)[1].tofile(str(path))


def load_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def dump_json(path, data, one_per_line=()):
    """Pretty enough to diff by hand: listed keys get one item per line."""
    head = {k: v for k, v in data.items() if k not in one_per_line}
    txt = json.dumps(head, ensure_ascii=False)[:-1]
    for key in one_per_line:
        items = data.get(key, [])
        body = ",\n  ".join(json.dumps(x, ensure_ascii=False) for x in items)
        txt += f',\n "{key}": [' + (f"\n  {body}\n ]" if items else "]")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(txt + "\n}\n", encoding="utf-8")
    json.loads(Path(path).read_text(encoding="utf-8"))  # sanity: still valid JSON


def signed_area(pts):
    """> 0 = clockwise on screen (y axis points down)."""
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1])) / 2


def edges(pts):
    """Rectilinear polygon, clockwise on screen. Yields (i, kind, value, lo, hi) for edge i -> i+1.
    kind: T/B = top/bottom wall (value = y), L/R = left/right wall (value = x)."""
    n = len(pts)
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
        if x0 == x1:
            yield i, "R" if y1 > y0 else "L", x0, min(y0, y1), max(y0, y1)
        else:
            yield i, "T" if x1 > x0 else "B", y0, min(x0, x1), max(x0, x1)


def from_edges(pts, value):
    """Rebuild vertices from one coordinate per edge: vertex i = intersection of edge i-1 and edge i."""
    kinds = {i: k for i, k, *_ in edges(pts)}
    n = len(pts)
    out = []
    for i in range(n):
        a, b = (i - 1) % n, i
        out.append([value[a], value[b]] if kinds[a] in "LR" else [value[b], value[a]])
    return out


def simplify(p):
    """Drop repeated vertices and vertices in the middle of a straight wall (left after snapping)."""
    p = [list(v) for v in p]
    changed = True
    while changed and len(p) > 4:
        changed = False
        for i in range(len(p)):
            a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
            if a == b or (a[0] == b[0] == c[0]) or (a[1] == b[1] == c[1]):
                del p[i]
                changed = True
                break
    return p


def orthogonalize(p):
    """Snap a roughly rectilinear polygon to exact horizontal/vertical edges.
    Returns None if it can't be made alternating H/V (caller keeps the raw polygon)."""
    p = [tuple(map(float, v)) for v in p]
    horiz = lambda a, b: abs(b[0] - a[0]) >= abs(b[1] - a[1])
    changed = True
    while changed and len(p) > 4:  # drop vertices between two edges of the same direction
        changed = False
        for i in range(len(p)):
            if horiz(p[i - 1], p[i]) == horiz(p[i], p[(i + 1) % len(p)]):
                del p[i]
                changed = True
                break
    n = len(p)
    if n < 4 or n % 2:
        return None
    hs = [horiz(p[i], p[(i + 1) % n]) for i in range(n)]
    if any(hs[i] == hs[i - 1] for i in range(n)):
        return None
    level = [(p[i][1] + p[(i + 1) % n][1]) / 2 if hs[i] else (p[i][0] + p[(i + 1) % n][0]) / 2 for i in range(n)]
    out = []
    for i in range(n):
        x, y = (level[i - 1], level[i]) if hs[i] else (level[i], level[i - 1])
        out.append([round(x), round(y)])
    if signed_area(out) < 0:
        out.reverse()
    return out


if __name__ == "__main__":  # self-check
    assert orthogonalize([[0, 0], [100, 1], [101, 50], [50, 49], [49, 100], [1, 101]]) == \
        [[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]]
    assert orthogonalize([[0, 0], [50, 0], [100, 1], [100, 50], [0, 50]]) == [[0, 0], [100, 0], [100, 50], [0, 50]]
    sq = [[0, 0], [10, 0], [10, 10], [0, 10]]
    assert signed_area(sq) > 0
    assert from_edges(sq, {i: v for i, _, v, *_ in edges(sq)}) == sq
    print("ok")
