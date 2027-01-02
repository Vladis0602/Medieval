"""Draw the land picture of a map: ui/assets/maps/<id>/land.webp (D-245).

Light and shadow of the real mountains, stains in the paper and lines along the coasts, on a transparent
ground: the game lays it over the realm colours, so it never changes during a match. land.json
beside it says which shapes it was drawn for; validate_map.py refuses an outdated picture.

Heights: Terrain Tiles (Mapzen/Tilezen, on AWS), downloaded once into a cache folder outside the
repo. The sources to credit are in ui/assets/maps/CREDITS.md.

A made-up map (`madeUp` in map.json, D-281) has no real heights: they follow the terrain of its provinces.

Needs numpy, scipy and Pillow (dev only). Run it after every change to the shapes of a map:
  python3 tools/build_land.py europe_full --write
"""
import argparse, hashlib, io, json, math, os, sys, tempfile, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
ZOOM = 6
MAP_WIDTH = 1400       # ui/map/projection.js
PX_PER_UNIT = 1.5        # picture pixels per map unit
COAST_LINES = [(1.6, .50), (3.7, .36), (6.4, .24), (9.8, .14)]  # distance in map units, strength
SHADOW, LIGHT, SEA_INK = (62, 38, 18), (255, 246, 220), (38, 82, 84)


def shapes_hash(m):
    """What the picture depends on: the frame and every shape."""
    bg = m.get("background") or {}
    data = [bg.get("frame"), bg.get("offMap"), [[p["id"], p.get("polygon")] for p in m["provinces"]]]
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()[:16]


def projection(frame):
    """Same as createProjection in ui/map/projection.js."""
    kx = math.cos(math.radians(frame.get("scaleLat", (frame["latMin"] + frame["latMax"]) / 2)))
    s = MAP_WIDTH / ((frame["lonMax"] - frame["lonMin"]) * kx)
    return kx, s, round((frame["latMax"] - frame["latMin"]) * s)


def heights(frame, lons, lats):
    """Metres above the sea for every pixel, from the tiles that cover the frame."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage
    n = 2 ** ZOOM
    tx = lambda lon: (np.asarray(lon) + 180) / 360 * n
    ty = lambda lat: (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    x0, x1 = int(tx(frame["lonMin"])), int(tx(frame["lonMax"]))
    y0, y1 = int(ty(frame["latMax"])), int(ty(frame["latMin"]))
    cache = os.path.join(tempfile.gettempdir(), "medieval-heights")
    os.makedirs(cache, exist_ok=True)
    grid = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            f = os.path.join(cache, f"{ZOOM}-{x}-{y}.png")
            if not os.path.exists(f):
                data = urllib.request.urlopen(TILES.format(z=ZOOM, x=x, y=y), timeout=60).read()
                with open(f, "wb") as out: out.write(data)
            r, g, b = np.asarray(Image.open(f).convert("RGB")).astype(float).transpose(2, 0, 1)
            grid[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = r * 256 + g + b / 256 - 32768
    gx, gy = np.meshgrid((tx(lons) - x0) * 256 - .5, (ty(lats) - y0) * 256 - .5)
    return ndimage.map_coordinates(grid, [gy, gx], order=1, mode="nearest").clip(0)


def made_up_heights(m, at, w, h):
    """Heights for a made-up land: ridges in the mountains, soft hills, flat plains; blurred over the borders."""
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage
    metres = {"mountains": 1900, "hills": 620, "forest": 260, "steppe": 170, "plains": 110, "marsh": 20}   # looks only
    base = Image.new("F", (w, h)); pen = ImageDraw.Draw(base)
    for p in m["provinces"]:
        for ring in p["polygon"]: pen.polygon([at(*q) for q in ring], fill=metres[p["terrain"]])
    rough = ndimage.gaussian_filter(np.asarray(base), 14)
    rng = np.random.default_rng(int(hashlib.sha256(m["id"].encode()).hexdigest()[:8], 16)); ridge = np.zeros((h, w))
    for cell, k in ((64, .5), (32, .3), (16, .15), (8, .08)):      # ridges: noise folded at zero
        n = ndimage.zoom(rng.standard_normal((h // cell + 4, w // cell + 4)), cell, order=3)[:h, :w]
        ridge += k * (1 - np.abs(n) / 1.2).clip(0)
    return rough * (.35 + 1.1 * ridge)


def draw(m):
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage
    frame = m["background"]["frame"]
    kx, s, height = projection(frame)
    w, h = round(MAP_WIDTH * PX_PER_UNIT), round(height * PX_PER_UNIT)
    at = lambda lon, lat: ((lon - frame["lonMin"]) * kx * s * PX_PER_UNIT, (frame["latMax"] - lat) * s * PX_PER_UNIT)
    mask = Image.new("L", (w, h))
    pen = ImageDraw.Draw(mask)
    for rings in [p["polygon"] for p in m["provinces"] if p.get("polygon")] + list((m["background"].get("offMap") or {}).values()):
        for ring in rings:
            pen.polygon([at(*q) for q in ring], fill=255)
    land = np.asarray(mask) > 0

    lons = frame["lonMin"] + (np.arange(w) + .5) / (kx * s * PX_PER_UNIT)
    lats = frame["latMax"] - (np.arange(h) + .5) / (s * PX_PER_UNIT)
    z = ndimage.gaussian_filter(made_up_heights(m, at, w, h) if m.get("madeUp") else heights(frame, lons, lats), 1)
    metres = 111320 / (s * PX_PER_UNIT)  # per pixel
    def lit(z, steep):  # light from the upper left, 0 on flat land
        gy, gx = np.gradient(z * steep / metres)
        return ((gx + gy) / math.sqrt(2) + 1) / np.sqrt(gx ** 2 + gy ** 2 + 1) / math.sqrt(2) - math.sqrt(.5)
    relief = .75 * lit(z, 11) + .55 * lit(ndimage.gaussian_filter(z, 5), 16)

    rng = np.random.default_rng(1200)
    cloud = sum(ndimage.zoom(rng.standard_normal((h // c + 3, w // c + 3)), c, order=3)[:h, :w] * k for c, k in ((160, .6), (60, .3), (24, .2)))
    tone = np.where(land, relief * 1.25 + .06 * cloud, .05 * cloud)
    alpha = np.where(tone < 0, -tone * .95, tone * .8).clip(0, .62)
    rgb = np.where(tone[..., None] < 0, np.array(SHADOW), np.array(LIGHT)).astype(float)

    far = ndimage.distance_transform_edt(~land) / PX_PER_UNIT
    wobble = .35 * ndimage.gaussian_filter(rng.standard_normal((h, w)), 9) * 16
    line = sum(np.exp(-((far + wobble * .5 - d) / .42) ** 2) * k for d, k in COAST_LINES) * ~land
    rgb = rgb * (1 - line[..., None]).clip(0) + np.array(SEA_INK) * line[..., None].clip(0, 1)
    alpha = np.maximum(alpha, line)
    return Image.fromarray(np.dstack([rgb.clip(0, 255), alpha * 255]).astype("uint8"), "RGBA")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("map")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    with open(os.path.join(ROOT, "map", a.map, "map.json"), encoding="utf8") as f: m = json.load(f)
    if not (m.get("background") or {}).get("frame"): sys.exit(f"{a.map}: no background.frame")
    img = draw(m)
    buf = io.BytesIO()
    img.save(buf, "WEBP", quality=30, alpha_quality=45, method=6)
    print(f"{a.map}: {img.width} x {img.height}, {len(buf.getvalue()) // 1024} KB")
    if not a.write: return
    out = os.path.join(ROOT, "ui", "assets", "maps", a.map)
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "land.webp"), "wb") as f: f.write(buf.getvalue())
    with open(os.path.join(out, "land.json"), "w", encoding="utf8", newline="\n") as f:
        json.dump({"notes": "Generated by tools/build_land.py; shapes: what land.webp was drawn for.", "shapes": shapes_hash(m)}, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main()
