"""Cut the pictures of the windows out of two manuscripts in the Met (D-247): ui/assets/pictures/*.webp.

    python3 tools/cut_pictures.py <folder with the pages>      (needs Pillow; dev-only)

The pages are public domain (CC0). Fetch them first, saved as <object>_<n>.jpg, from
https://storage.googleapis.com/gcs-public-data--met/<object>/<n>.jpg . Sources: docs/PICTURES.md.
"""
import sys
from pathlib import Path

from PIL import Image, ImageEnhance

APOCALYPSE, HOURS = "471869", "470306"
BANNER = 3.4  # width to height of a strip of land
# name: page, and the part of it as shares of the page's WIDTH (x0, y0, x1, y1); a strip of land needs no y1
CUTS = {
    "land-plains": (f"{APOCALYPSE}_55", (0.33, 0.425, 0.8, None)),
    "land-forest": (f"{HOURS}_156", (0.225, 0.292, 0.44, None)),
    "land-hills": (f"{APOCALYPSE}_0", (0.205, 0.525, 0.5, None)),
    "land-mountains": (f"{APOCALYPSE}_23", (0.335, 0.415, 0.81, None)),
    "land-marsh": (f"{APOCALYPSE}_5", (0.4, 0.515, 0.825, None)),
    "land-steppe": (f"{APOCALYPSE}_65", (0.47, 0.232, 0.845, None)),
    "land-capital": (f"{APOCALYPSE}_27", (0.285, 0.45, 0.73, None)),
    "battle": (f"{APOCALYPSE}_30", (0.345, 0.055, 0.875, 0.645)),
    "storm": (f"{APOCALYPSE}_68", (0.475, 0.135, 0.855, 0.69)),
    "sea": (f"{APOCALYPSE}_25", (0.275, 0.41, 0.815, 0.665)),
    "victory": (f"{APOCALYPSE}_71", (0.375, 0.262, 0.785, 0.655)),
    "defeat": (f"{APOCALYPSE}_52", (0.165, 0.27, 0.905, 0.675)),
}


def main():
    pages, out = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "ui/assets/pictures"
    Image.MAX_IMAGE_PIXELS = None
    for name, (page, (x0, y0, x1, y1)) in CUTS.items():
        im = Image.open(pages / f"{page}.jpg").convert("RGB")
        im = im.crop([int(v * im.width) for v in (x0, y0, x1, y1 or y0 + (x1 - x0) / BANNER)])
        if y1 is None:
            im = im.resize((800, int(800 / BANNER)), Image.LANCZOS)
        im.thumbnail((800, 520), Image.LANCZOS)
        ImageEnhance.Color(im).enhance(1.12).save(out / f"{name}.webp", quality=80, method=6)


if __name__ == "__main__":
    main()
