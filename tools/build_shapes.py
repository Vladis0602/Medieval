"""Build draft province polygons for a map from map/<id>/shapes_src.json, and check them against the neighbour list.

Method (no GIS libraries needed: numpy + scipy + matplotlib):
  1. Rasterise the land polygons (the real coastline from tools/import_coast.py) on an equal-scale grid;
     a seat on the water's edge gets a little land around it.
  2. Each land pixel goes to the nearest seed: province seats + extraSeeds, plus offMap seeds for land outside the map.
     Then the real regional units of map/<id>/regions_src.json (tools/import_regions.py, D-080) are applied: a unit
     lying almost wholly in one province goes to it whole, a shared unit is split by nearest seed, and the file's
     "assign" section overrides both.
  3. Trace the borders between regions once, split them at junctions, smooth and simplify each piece once,
     and build every province's rings from those shared pieces (neighbours share exact vertices).
  4. Report: provinces that touch on the shapes vs the neighbour list (land/pass links must touch; straits needn't).

Usage (repo root):  python3 tools/build_shapes.py europe_full [--write] [--report-json PATH] [--units-json PATH]
Outputs: docs/maps/<id>/shapes-preview.png (raster preview) and, with --write, polygons in map.json.
--report-json also writes the report as JSON (used by the shapes editor, tools/shapes_server.py).
--units-json writes, for every regional unit, its province shares and where it went (to choose "assign" overrides).
"""
import json, math, os, sys
from cut_map import refuse_cut
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

mid = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else "europe_full"
refuse_cut(mid)
WRITE = "--write" in sys.argv
REPORT_JSON = sys.argv[sys.argv.index("--report-json") + 1] if "--report-json" in sys.argv else None
UNITS_JSON = sys.argv[sys.argv.index("--units-json") + 1] if "--units-json" in sys.argv else None
MAP = f"map/{mid}/map.json"
SRC = json.load(open(f"map/{mid}/shapes_src.json", encoding="utf-8"))
m = json.load(open(MAP, encoding="utf-8"))
scen_path = sorted(p for p in os.listdir(f"map/{mid}") if p.startswith("scenario-"))[0]
scen = json.load(open(f"map/{mid}/{scen_path}", encoding="utf-8"))
P = m["provinces"]
fr = SRC["frame"]
kx = math.cos(math.radians((fr["latMin"] + fr["latMax"]) / 2))
dy = fr["pixelDeg"]; dx = dy / kx
lons = np.arange(fr["lonMin"] + dx / 2, fr["lonMax"], dx)
lats = np.arange(fr["latMax"] - dy / 2, fr["latMin"], -dy)
LON, LAT = np.meshgrid(lons, lats)
pts = np.column_stack([LON.ravel(), LAT.ravel()])

# Pixel counts below were tuned at pixelDeg 0.025; they scale with the grid so a finer grid keeps the
# same ground lengths and areas.
PX_SCALE = 0.025 / dy


def rasterize(poly):
    """Pixels whose centre lies inside the polygon (even-odd scanline fill; fast for long coastlines)."""
    out = np.zeros(LON.shape, bool)
    r0, c0, sub = rasterize_window(poly)
    out[r0:r0 + sub.shape[0], c0:c0 + sub.shape[1]] = sub
    return out


def rasterize_window(poly):
    """Like rasterize(), on the polygon's bounding window only: (first row, first column, mask)."""
    v = np.array(poly, float)
    r0 = max(0, int((fr["latMax"] - v[:, 1].max()) / dy) - 1); r1 = min(len(lats), int((fr["latMax"] - v[:, 1].min()) / dy) + 2)
    c0 = max(0, int((v[:, 0].min() - fr["lonMin"]) / dx) - 1); c1 = min(len(lons), int((v[:, 0].max() - fr["lonMin"]) / dx) + 2)
    if r1 <= r0 or c1 <= c0: return 0, 0, np.zeros((0, 0), bool)
    w = np.roll(v, -1, axis=0)
    rows_c = (fr["latMax"] - v[:, 1]) / dy - 0.5; rows_n = (fr["latMax"] - w[:, 1]) / dy - 0.5  # row index space
    lo = np.ceil(np.minimum(rows_c, rows_n)).astype(int); hi = np.ceil(np.maximum(rows_c, rows_n)).astype(int)  # rows [lo, hi)
    lo = np.clip(lo, r0, r1); hi = np.clip(hi, r0, r1)
    n = hi - lo
    keep = n > 0
    e = np.repeat(np.nonzero(keep)[0], n[keep])
    r = np.concatenate([np.arange(a, b) for a, b in zip(lo[keep], hi[keep])]) if keep.any() else np.zeros(0, int)
    t = (r - rows_c[e]) / (rows_n[e] - rows_c[e])
    x = v[e, 0] + t * (w[e, 0] - v[e, 0])
    col = np.clip(np.ceil((x - fr["lonMin"]) / dx - 0.5).astype(int), c0, c1)
    toggle = np.zeros((r1 - r0, c1 - c0 + 1), np.int32)
    np.add.at(toggle, (r - r0, col - c0), 1)
    return r0, c0, (np.cumsum(toggle, axis=1)[:, :-1] % 2) == 1


# 1. land mask
land = np.zeros(LON.shape, bool)
for name, poly in SRC["land"].items():
    land |= rasterize(poly)

# 1a. straits the coastline data has closed (the Bosporus, D-250): water along a line, wide enough to see and to sail through
CHANNEL_KM = 2.6
for line in SRC.get("channels", {}).values():
    for (x0, y0), (x1, y1) in zip(line, line[1:]):
        ux, uy = (x1 - x0) * kx, y1 - y0
        t = np.clip(((LON - x0) * kx * ux + (LAT - y0) * uy) / (ux * ux + uy * uy), 0, 1)
        land &= np.hypot((LON - x0) * kx - t * ux, LAT - y0 - t * uy) * 111.2 > CHANNEL_KM

# 1b. a seat on the water's edge (Venice in its lagoon, a harbour town where the simplified coast runs
# just inland) gets a little land around it, so every province keeps its city.
SEAT_RADIUS_PX = max(1, round(1 * PX_SCALE))
seats_on_water = []
rr, cc = np.ogrid[:land.shape[0], :land.shape[1]]
for p in P:
    r = int((fr["latMax"] - p["lat"]) / dy); c = int((p["lon"] - fr["lonMin"]) / dx)
    disc = (rr - r) ** 2 + (cc - c) ** 2 <= SEAT_RADIUS_PX ** 2  # a seat closer than this to the sea would end up on the coastline
    if not land[disc].all():
        land |= disc
        seats_on_water.append(p["id"])

# 2. nearest seed
seeds, owner = [], []
pid_index = {p["id"]: i for i, p in enumerate(P)}
for i, p in enumerate(P):
    seeds.append([p["lon"], p["lat"]]); owner.append(i)
    for s in SRC["extraSeeds"].get(p["id"], []):
        seeds.append(s); owner.append(i)
void_names = list(SRC["offMap"])
for k, name in enumerate(void_names):
    for s in SRC["offMap"][name]:
        seeds.append(s); owner.append(-(k + 2))  # -1 = sea
seeds = np.array(seeds, float); owner = np.array(owner)
tree = cKDTree(np.column_stack([seeds[:, 0] * kx, seeds[:, 1]]))
_, idx = tree.query(np.column_stack([pts[:, 0] * kx, pts[:, 1]]))
label = owner[idx].reshape(LON.shape)
label[~land] = -1

# 2a. real regional units (tools/import_regions.py, D-080): a unit lying almost wholly in one province
# goes to it whole, so the border follows the unit's real outline; a unit shared by provinces is split
# between them by nearest seed (minor shares are dropped). A unit holding a seat always keeps that
# province. map/<id>/regions_src.json "assign" overrides: code -> province id | "offmap:<area>" | [ids].
WHOLE_SHARE = 0.65   # give the unit whole to its main province from this share up
MIN_SHARE = 0.2      # in a split unit, provinces with less than this share lose their part
REG_PATH = f"map/{mid}/regions_src.json"
REG = json.load(open(REG_PATH, encoding="utf-8")) if os.path.isfile(REG_PATH) else None
region_stats = {"units": 0, "whole": 0, "split": 0, "assigned": 0}
unit_log = []  # per unit: code, name, shares before, decision (for --units-json)
if REG:
    def target_label(t):
        if t.startswith("offmap:"): return -(void_names.index(t[7:]) + 2)
        return pid_index[t]
    codes = list(REG["regions"])
    regid = np.full(label.shape, -1, np.int32)
    for k, code in enumerate(codes):
        for ring in REG["regions"][code]["rings"]:
            r0, c0, sub = rasterize_window(ring)
            win = (slice(r0, r0 + sub.shape[0]), slice(c0, c0 + sub.shape[1]))
            regid[win][sub & land[win]] = k
    seat_px = {}
    for i, p in enumerate(P):
        r = int((fr["latMax"] - p["lat"]) / dy); c = int((p["lon"] - fr["lonMin"]) / dx)
        if 0 <= r < label.shape[0] and 0 <= c < label.shape[1] and regid[r, c] >= 0:
            seat_px.setdefault(int(regid[r, c]), set()).add(i)
    seed_xy = np.column_stack([seeds[:, 0] * kx, seeds[:, 1]])
    order = np.argsort(regid.ravel(), kind="stable"); flat = regid.ravel()[order]
    starts = np.searchsorted(flat, np.arange(len(codes) + 1))
    lab = label.ravel()
    for k, code in enumerate(codes):
        pix = order[starts[k]:starts[k + 1]]
        if not len(pix): continue
        region_stats["units"] += 1
        vals, counts = np.unique(lab[pix], return_counts=True)
        share = dict(zip(vals.tolist(), (counts / counts.sum()).tolist()))
        seated = seat_px.get(k, set())
        forced = REG.get("assign", {}).get(code)
        if forced is not None:
            region_stats["assigned"] += 1
            allowed = {target_label(t) for t in ([forced] if isinstance(forced, str) else forced)} | seated
        else:
            top = max(share, key=share.get)
            allowed = {top} if share[top] >= WHOLE_SHARE else {v for v, s in share.items() if s >= MIN_SHARE}
            allowed |= seated
        unit_log.append((code, share, sorted(allowed), forced is not None))
        if len(allowed) == 1:
            lab[pix] = next(iter(allowed)); region_stats["whole"] += 1; continue
        region_stats["split"] += 1
        keep = np.isin(owner, list(allowed))
        _, j = cKDTree(seed_xy[keep]).query(np.column_stack([pts[pix, 0] * kx, pts[pix, 1]]))
        lab[pix] = owner[keep][j]
    label = lab.reshape(label.shape)

# 2b. stray fragments: a small detached piece of a region that touches other land (nearest-seed
# artefacts, e.g. a few pixels of Zara on the Italian coast) joins the land it touches most.
# Pieces surrounded only by sea are real islands and stay.
MIN_FRAGMENT_PX = 12 * PX_SCALE ** 2
for region in [int(v) for v in np.unique(label) if v != -1]:
    comps, n = ndimage.label(label == region)
    if n <= 1: continue
    sizes = np.bincount(comps.ravel())[1:]
    main = int(np.argmax(sizes)) + 1
    for k in range(1, n + 1):
        if k == main or sizes[k - 1] >= MIN_FRAGMENT_PX: continue
        piece = comps == k
        rim = ndimage.binary_dilation(piece) & ~piece
        around = label[rim]; around = around[(around != -1) & (around != region)]
        if around.size: label[piece] = np.bincount(around - around.min()).argmax() + around.min()

# 2c. no part of a province lies inside or between others (D-264). The body of a province is its largest
# piece, and the one with its seat (Rügen: the coast and the island). Any other piece on land shared with a neighbour joins that
# neighbour, however real the exclave was (Treviño, Ademuz, the Asian shore of Constantinople). An island
# that only brushes the next coast stays, and gets water between. Last, an inland part that hangs on
# its province by a thin neck and lies mostly between others joins the neighbour it touches most,
# unless it keeps two provinces apart that are no neighbours (Cumania at the Iron Gates).
ISLAND_TOUCH = 0.15              # up to this share of its outline on foreign land, a piece is an island
NECK_KM, NECK_FOREIGN, NECK_SEA = 25, 0.5, 0.35
KM_PX = dy * 111.2
seat_at = {i: (int((fr["latMax"] - p["lat"]) / dy), int((p["lon"] - fr["lonMin"]) / dx)) for i, p in enumerate(P)}
joined = []


def window(region, pad=8):
    """The region's bounding window, a little wider, as slices."""
    rows, cols = np.nonzero((label == region).any(axis=1))[0], np.nonzero((label == region).any(axis=0))[0]
    return (slice(max(0, rows[0] - pad), rows[-1] + 1 + pad), slice(max(0, cols[0] - pad), cols[-1] + 1 + pad))


def body_of(comps, region, win):
    """The numbers of the largest piece and of the one that holds the seat."""
    body = {int(np.argmax(np.bincount(comps.ravel())[1:])) + 1}
    if region in seat_at:
        r, c = seat_at[region]
        body.add(int(comps[r - win[0].start, c - win[1].start]))
    return body


def most_touched(around):
    vals, counts = np.unique(around, return_counts=True)
    return int(vals[np.argmax(counts)])


def give(win, piece, region, to):
    r, c = np.nonzero(piece)
    where = (round(float(lats[win[0].start + int(r.mean())]), 2), round(float(lons[win[1].start + int(c.mean())]), 2))
    joined.append((region, to, round(piece.sum() * KM_PX ** 2), where))
    label[win][piece] = to


def detached_pieces():
    """(size, region, window, piece) of every piece apart from its body with foreign land beside it, largest first."""
    out = []
    for region in [int(v) for v in np.unique(label) if v != -1]:
        win = window(region, 2)
        comps, n = ndimage.label(label[win] == region)
        body = body_of(comps, region, win) if n > 1 else ()
        for k in range(1, n + 1) if n > 1 else ():
            piece = comps == k
            if k not in body and (label[win][ndimage.binary_dilation(piece) & ~piece] != -1).any():
                out.append((int(piece.sum()), region, win, piece))
    return sorted(out, key=lambda x: -x[0])


def hanging_piece(region):
    """An inland part of a province on a thin neck, mostly between others: (window, piece), or None."""
    win = window(region)
    L = label[win]; own = L == region
    for R in range(2, round(NECK_KM / KM_PX / 2) + 1):
        y, x = np.ogrid[-R:R + 1, -R:R + 1]; disc = y * y + x * x <= R * R
        comps, n = ndimage.label(ndimage.binary_erosion(own | (L == -1), disc) & own)
        if n < 2: continue
        body = body_of(comps, region, win)
        for k in range(1, n + 1):
            piece = ndimage.binary_dilation(comps == k, disc) & own
            r, c = seat_at[region]
            if k in body or piece.sum() * KM_PX ** 2 < 150 or piece[r - win[0].start, c - win[1].start]: continue
            around = L[ndimage.binary_dilation(piece) & ~piece]
            neck = (around == region).sum() * KM_PX
            foreign = ((around != region) & (around != -1)).sum() / max(1, (around != -1).sum())
            if neck <= NECK_KM and foreign >= NECK_FOREIGN and (around == -1).mean() < NECK_SEA: return win, piece
    return None


def clear_detached():
    for _ in range(20):
        pieces, changed = detached_pieces(), set()
        if not pieces: return
        for _, region, win, piece in pieces:
            rim = ndimage.binary_dilation(piece) & ~piece
            around = label[win][rim]; land_beside = around[around != -1]
            if changed & {region, *land_beside.tolist()}: continue  # look again in the next round
            if land_beside.size > ISLAND_TOUCH * around.size:
                to = most_touched(land_beside)
                give(win, piece, region, to); changed |= {region, to}; continue
            foreign = rim & (label[win] != -1)  # an island: water where it brushes the coast
            label[win][piece & ndimage.binary_dilation(foreign, np.ones((3, 3)))] = -1
            changed.add(region)
    raise SystemExit("build_shapes: the detached pieces don't settle")


clear_detached()
for i in range(len(P)):
    found = hanging_piece(i)
    if found:
        win, piece = found
        around = label[win][ndimage.binary_dilation(piece) & ~piece]
        to = most_touched(around[(around != i) & (around != -1)])
        linked = {n["id"] for n in P[to]["neighbors"]} if to >= 0 else set()
        if to < 0 or all(v in (to, i) or P[v]["id"] in linked for v in np.unique(around[around >= 0]).tolist()): give(win, piece, i, to)
clear_detached()
land = label != -1
region_name = lambda v: P[v]["name"] if v >= 0 else "off-map " + void_names[-v - 2]
print(f"parts of provinces that joined a neighbour: {len(joined)}")
for a, b, km2, at in joined: print(f"  {region_name(a)} → {region_name(b)}: {km2} km² at {at}")

if UNITS_JSON:
    lname = lambda v: P[v]["id"] if v >= 0 else ("sea" if v == -1 else "offmap:" + void_names[-v - 2])
    json.dump([{"code": c, "name": REG["regions"][c]["name"], "country": REG["regions"][c]["country"],
                "shares": {lname(v): round(x, 3) for v, x in sorted(sh.items(), key=lambda kv: -kv[1])},
                "to": [lname(v) for v in al], "byHand": hand} for c, sh, al, hand in unit_log],
              open(UNITS_JSON, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# seats on land and owning their own pixel?
problems = []
for i, p in enumerate(P):
    r = int((fr["latMax"] - p["lat"]) / dy); c = int((p["lon"] - fr["lonMin"]) / dx)
    r = min(max(r, 0), label.shape[0] - 1); c = min(max(c, 0), label.shape[1] - 1)
    if not land[r, c]:
        problems.append(f"seat of {p['id']} ({p['seat']}) falls in the sea on this coastline")
    n = int((label == i).sum())
    if n < 40 * PX_SCALE ** 2:
        problems.append(f"{p['id']} is tiny ({n} px)")

# 3. adjacency from shapes
touch = {}
for a, b in ((label[:, :-1], label[:, 1:]), (label[:-1, :], label[1:, :])):
    mask = (a != b) & (a >= 0) & (b >= 0)
    for x, y in zip(a[mask], b[mask]):
        k = (min(x, y), max(x, y)); touch[k] = touch.get(k, 0) + 1
MIN_TOUCH = 3 * PX_SCALE
shape_adj = {k for k, v in touch.items() if v >= MIN_TOUCH}
data_adj, straits = set(), set()
for i, p in enumerate(P):
    for n in p["neighbors"]:
        j = pid_index[n["id"]]; k = (min(i, j), max(i, j))
        (straits if n["link"] == "strait" else data_adj).add(k)
name = lambda i: P[i]["name"]
missing = sorted(data_adj - shape_adj)
extra = sorted(shape_adj - data_adj - straits)
print(f"grid {label.shape[1]}×{label.shape[0]} px, {int(land.sum())} land px, {len(seeds)} seeds")
if REG: print(f"regional units: {region_stats['units']} ({region_stats['whole']} whole, {region_stats['split']} split, {region_stats['assigned']} assigned by hand)")
if seats_on_water: print("seats on the water's edge (land added around the seat):", ", ".join(seats_on_water))
for pr in problems: print("PROBLEM:", pr)
print(f"\nNeighbour links (land/pass) not touching on the shapes: {len(missing)}")
for a, b in missing: print(f"  {name(a)} — {name(b)}  (touch {touch.get((a, b), 0)} px)")
print(f"\nProvinces touching on the shapes but not linked in data: {len(extra)}")
for a, b in extra: print(f"  {name(a)} — {name(b)}  ({touch[(a, b)]} px)")

# preview (raster)
colors = {r["id"]: r["color"] for r in scen["realms"]}
owners = {pid: st["owner"] for pid, st in scen["provinces"].items()}
def hex2rgb(h): return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
img = np.zeros(label.shape + (3,))
img[label == -1] = hex2rgb("#a9c6d6")
for k in range(len(void_names)): img[label == -(k + 2)] = hex2rgb("#d9d2c0")
for i, p in enumerate(P):
    c = colors.get(owners[p["id"]], "#9a9a9a")
    rgb = np.array(hex2rgb(c)) * 0.55 + np.array(hex2rgb("#f3e9d2")) * 0.45
    img[label == i] = rgb
border = np.zeros(label.shape, bool)
border[:, :-1] |= label[:, :-1] != label[:, 1:]; border[:-1, :] |= label[:-1, :] != label[1:, :]
img[border & (label >= 0)] = hex2rgb("#3b2f1e")
fig = plt.figure(figsize=(label.shape[1] / 60, label.shape[0] / 60), dpi=100)
ax = fig.add_axes([0, 0, 1, 1]); ax.imshow(img, interpolation="nearest"); ax.axis("off")
for i, p in enumerate(P):
    r = (fr["latMax"] - p["lat"]) / dy; c = (p["lon"] - fr["lonMin"]) / dx
    ax.plot(c, r, "o", ms=3, color="#2b2116")
    ax.text(c + 4, r + 3, p["name"], fontsize=7, color="#2b2116")
os.makedirs(f"docs/maps/{mid}", exist_ok=True)
fig.savefig(f"docs/maps/{mid}/shapes-preview.png"); plt.close(fig)
print(f"\nwrote docs/maps/{mid}/shapes-preview.png")

# 4. polygons with shared borders (topology)
# Every border is traced once along pixel edges and split into arcs at junctions (where three
# regions meet, or two touch diagonally). Each arc is smoothed and simplified once and used, in
# opposite directions, by the regions on both sides, so neighbouring provinces share exactly the
# same vertices: no gaps or overlaps, and the renderer can find realm borders and coasts by
# matching edges. Simplification works in pixel units (the grid is equal-scale).
SIMPLIFY_PX = 0.8         # Douglas-Peucker tolerance in pixels on coasts (0.8 px = 0.01 deg of latitude at pixelDeg 0.0125)
INLAND_SIMPLIFY_PX = 1.6  # coarser on borders between two land regions: they need less detail than coasts
SEA = -1


def dp(points, tol):
    """Douglas-Peucker simplification of an open polyline (endpoints kept)."""
    if len(points) < 3: return points
    a, b = np.array(points[0]), np.array(points[-1])
    ab = b - a; L = np.hypot(*ab)
    d = [abs(ab[0] * (q[1] - a[1]) - ab[1] * (q[0] - a[0])) / L if L else math.hypot(q[0] - a[0], q[1] - a[1]) for q in points[1:-1]]
    k = int(np.argmax(d)) + 1
    if d[k - 1] > tol:
        return dp(points[:k + 1], tol)[:-1] + dp(points[k:], tol)
    return [points[0], points[-1]]


def simplify_open(points, tol=SIMPLIFY_PX):
    """Simplify an arc between two junctions. Keeps one interior point if it has any, so a ring
    made of two arcs between the same junctions never collapses to a line."""
    out = dp(points, tol)
    if len(out) == 2 and len(points) > 2:
        a = np.array(points[0], float)
        k = max(range(1, len(points) - 1), key=lambda i: np.hypot(*(np.array(points[i]) - a)))
        out = [points[0], points[k], points[-1]]
    return out


def smooth_open(arc):
    """Midpoints of the pixel-edge staircase (like marching squares); junction ends stay put."""
    mids = [((x0 + x1) / 2, (y0 + y1) / 2) for (x0, y0), (x1, y1) in zip(arc, arc[1:])]
    return [arc[0]] + mids + [arc[-1]]


def smooth_loop(ring):
    return [((x0 + x1) / 2, (y0 + y1) / 2) for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1])]


def simplify_loop(ring, tol=SIMPLIFY_PX):
    """Simplify a closed ring with no junction: split at the point farthest from the start."""
    a = ring[0]
    k = max(range(len(ring)), key=lambda i: (ring[i][0] - a[0]) ** 2 + (ring[i][1] - a[1]) ** 2)
    out = simplify_open(ring[:k + 1], tol)[:-1] + simplify_open(ring[k:] + [ring[0]], tol)[:-1]
    return out if len(out) >= 3 else ring


Lp = np.pad(label, 1, constant_values=SEA)
Hp, Wp = Lp.shape
# Junctions: grid corners (row, col) whose four pixels hold 3+ labels, or 2 labels on a diagonal.
q = [Lp[:-1, :-1], Lp[:-1, 1:], Lp[1:, :-1], Lp[1:, 1:]]  # TL, TR, BL, BR around corner (i+1, j+1)
distinct = 1 + (q[1] != q[0]) + ((q[2] != q[0]) & (q[2] != q[1])) + ((q[3] != q[0]) & (q[3] != q[1]) & (q[3] != q[2]))
diagonal = (q[0] == q[3]) & (q[1] == q[2]) & (q[0] != q[1])
jr, jc = np.nonzero((distinct >= 3) | diagonal)
junction = set(zip((jr + 1).tolist(), (jc + 1).tolist()))

# Directed pixel edges with the region on the left: (from corner, to corner), corners as (row, col).
out_edges = {}  # region -> {from corner: [to corners]}
for (dr, dc), mk in (((-1, 0), lambda r, c: ((r, c + 1), (r, c))),       # top edge, heading west
                     ((1, 0), lambda r, c: ((r + 1, c), (r + 1, c + 1))),  # bottom edge, heading east
                     ((0, -1), lambda r, c: ((r, c), (r + 1, c))),         # left edge, heading south
                     ((0, 1), lambda r, c: ((r + 1, c + 1), (r, c + 1)))):  # right edge, heading north
    inner = Lp[1:-1, 1:-1]
    other = Lp[1 + dr:Hp - 1 + dr, 1 + dc:Wp - 1 + dc]
    rr, cc = np.nonzero((inner != other) & (inner != SEA))
    for r, c in zip((rr + 1).tolist(), (cc + 1).tolist()):
        a, b = mk(r, c)
        out_edges.setdefault(int(Lp[r, c]), {}).setdefault(a, []).append(b)


def turn_rank(prev, cur, nxt):
    """0 = left turn, 1 = straight, 2 = right (rows grow downward). Left first keeps diagonal touches apart."""
    d1 = (cur[0] - prev[0], cur[1] - prev[1]); d2 = (nxt[0] - cur[0], nxt[1] - cur[1])
    cross = d1[1] * d2[0] - d1[0] * d2[1]
    return 1 if cross == 0 else (0 if cross > 0 else 2)


def trace_rings(edges):
    rings = []
    while edges:
        start = next(iter(edges))
        ring, prev, cur = [start], None, start
        while True:
            options = edges[cur]
            nxt = options[0] if prev is None or len(options) == 1 else min(options, key=lambda n: turn_rank(prev, cur, n))
            options.remove(nxt)
            if not options: del edges[cur]
            if nxt == start: break
            ring.append(nxt); prev, cur = cur, nxt
        rings.append(ring)
    return rings


arcs = {}  # canonical vertex tuple -> simplified list


def right_side(a, b):
    """Label of the pixel to the right of the directed pixel edge a -> b (corners as padded (row, col))."""
    if a[0] == b[0]: r, c = (a[0] - 1, b[1]) if b[1] < a[1] else (a[0], a[1])   # heading west / east
    else: r, c = (a[0], a[1] - 1) if b[0] > a[0] else (b[0], b[1])               # heading south / north
    return int(Lp[r, c])


def shared(seq, loop):
    """Simplify a border piece once; the neighbour gets the same vertices reversed. Coasts keep more
    detail than borders between two land regions."""
    tol = SIMPLIFY_PX if right_side(seq[0], seq[1]) == SEA else INLAND_SIMPLIFY_PX
    if loop:
        rots = []
        for r in (seq, seq[::-1]):
            k = r.index(min(r)); rots.append(tuple(r[k:] + r[:k]))
        key = min(rots); flipped = key != rots[0]
        if key not in arcs: arcs[key] = simplify_loop(smooth_loop(list(key)), tol)
        return arcs[key][::-1] if flipped else arcs[key]
    fwd, rev = tuple(seq), tuple(seq[::-1])
    key = min(fwd, rev)
    if key not in arcs: arcs[key] = simplify_open(smooth_open(list(key)), tol)
    return arcs[key] if key == fwd else arcs[key][::-1]


def to_lonlat(pt):
    r, c = pt  # padded corner coordinates
    return [round(fr["lonMin"] + (c - 1) * dx, 3), round(fr["latMax"] - (r - 1) * dy, 3)]


def region_rings(region):
    out = []
    for ring in trace_rings(out_edges.get(region, {})):
        cuts = [i for i, v in enumerate(ring) if v in junction]
        if not cuts:
            pts = shared(ring, loop=True)
        else:
            ring = ring[cuts[0]:] + ring[:cuts[0]]
            cuts = [i for i, v in enumerate(ring) if v in junction] + [len(ring)]
            closed = ring + [ring[0]]
            pts = []
            for a, b in zip(cuts, cuts[1:]):
                pts += shared(closed[a:b + 1], loop=False)[:-1]
        if len(pts) >= 3: out.append([to_lonlat(p) for p in pts])
    return out


def border_report(polys):
    """Province pairs that share at least one edge of the vector shapes (must equal the pixel adjacency)."""
    seen = {}
    for i, rings in polys.items():
        for ring in rings:
            for a, b in zip(ring, ring[1:] + ring[:1]):
                seen.setdefault(tuple(sorted((tuple(a), tuple(b)))), set()).add(i)
    pairs = {tuple(sorted(v)) for v in seen.values() if len(v) == 2}
    over = sum(1 for v in seen.values() if len(v) > 2)
    return pairs, over


polys = {i: region_rings(i) for i in range(len(P))}
offmap_polys = {n: region_rings(-(k + 2)) for k, n in enumerate(void_names)}
vec_pairs, over = border_report({**polys, **{-(k + 2): offmap_polys[n] for k, n in enumerate(void_names)}})
vec_pairs = {k for k in vec_pairs if k[0] >= 0 and k[1] >= 0}
pix_pairs = {k for k in touch}
print(f"\nShared borders: {len(vec_pairs)} province pairs share edges; pixel-touching pairs without a shared edge: "
      f"{len(pix_pairs - vec_pairs)}; shared edges without touching pixels: {len(vec_pairs - pix_pairs)}; edges used 3+ times: {over}")
print(f"vertices {sum(len(r) for rs in polys.values() for r in rs)} in {sum(len(rs) for rs in polys.values())} rings")

if REPORT_JSON:
    pid = lambda i: P[i]["id"]
    report = {
        "mapId": mid, "wrote": WRITE,
        "grid": [int(label.shape[1]), int(label.shape[0])], "landPx": int(land.sum()), "seeds": len(seeds),
        "problems": problems,
        "missing": [{"a": pid(a), "b": pid(b), "touchPx": touch.get((a, b), 0)} for a, b in missing],
        "extra": [{"a": pid(a), "b": pid(b), "touchPx": touch[(a, b)]} for a, b in extra],
        "sharedPairs": len(vec_pairs), "pixelOnly": len(pix_pairs - vec_pairs), "vectorOnly": len(vec_pairs - pix_pairs),
        "edgesOver": over,
        "vertices": sum(len(r) for rs in polys.values() for r in rs), "rings": sum(len(rs) for rs in polys.values()),
    }
    json.dump(report, open(REPORT_JSON, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

if WRITE:
    for i, p in enumerate(P):
        p["polygon"] = polys[i]
    m["background"] = {"notes": "Generated by tools/build_shapes.py: off-map land shown for context; everything else is sea.",
                       "frame": fr, "offMap": offmap_polys}
    m["shapesGenerated"] = {"tool": "tools/build_shapes.py", "source": f"map/{mid}/shapes_src.json",
                            "notes": "Real coastline (tools/import_coast.py) and real regional units (tools/import_regions.py, regions_src.json), split by nearest seed where a unit is shared. Refine with extraSeeds in the shapes editor and 'assign' in regions_src.json."}
    json.dump(m, open(MAP, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote polygons into {MAP}")

# 5. SVG from the polygons (what the game's renderer will draw)
mm = json.load(open(MAP, encoding="utf-8"))
if "background" in mm:
    W = 1400; H = int(W * (fr["latMax"] - fr["latMin"]) / ((fr["lonMax"] - fr["lonMin"]) * kx))
    sx = W / ((fr["lonMax"] - fr["lonMin"]) * kx)
    pt = lambda q: f"{(q[0] - fr['lonMin']) * kx * sx:.1f},{(fr['latMax'] - q[1]) * sx:.1f}"
    path = lambda rings: " ".join("M" + " L".join(pt(q) for q in r) + " Z" for r in rings)
    esc = lambda t: t.replace("&", "&amp;")
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="Georgia, serif">',
           f'<rect width="{W}" height="{H}" fill="#a9c6d6"/>']
    for n, rings in mm["background"]["offMap"].items():
        out.append(f'<path d="{path(rings)}" fill="#d9d2c0" stroke="#c4bba5" stroke-width="0.8" fill-rule="evenodd"/>')
    for p in mm["provinces"]:
        c = colors.get(owners[p["id"]], "#9a9a9a")
        out.append(f'<path d="{path(p["polygon"])}" fill="{c}" fill-opacity="0.55" stroke="#3b2f1e" stroke-width="1.1" stroke-linejoin="round" fill-rule="evenodd"><title>{esc(p["name"])}</title></path>')
    for p in mm["provinces"]:
        x, y = pt([p["lon"], p["lat"]]).split(",")
        cap = scen["provinces"][p["id"]].get("capital")
        out.append(f'<circle cx="{x}" cy="{y}" r="{4 if cap else 2.5}" fill="#2b2116"/>')
        out.append(f'<text x="{float(x)+5:.1f}" y="{float(y)+4:.1f}" font-size="11" fill="#2b2116">{esc(p["name"])}</text>')
    out.append("</svg>")
    open(f"docs/maps/{mid}/map-shapes.svg", "w", encoding="utf-8").write("\n".join(out))
    sizes = sorted((len(json.dumps(p["polygon"])), p["id"]) for p in mm["provinces"])
    print(f"wrote docs/maps/{mid}/map-shapes.svg · polygon data {sum(s for s, _ in sizes)/1024:.0f} KB · vertices {sum(len(r) for p in mm['provinces'] for r in p['polygon'])}")
