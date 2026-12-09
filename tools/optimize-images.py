#!/usr/bin/env python3
"""Make web-sized WebP copies of a new photo for images/.

The site only serves WebP. stories.json points at images/<name>.webp, and the smaller copies
images/<name>-480.webp and images/<name>-800.webp are used in the srcset.
The JPG or PNG you start from is only a source: it is not needed in the repo afterwards.

Adding a new photo:
  1. Put the photo in any folder OUTSIDE the repo, e.g. ~/pepper-photos/new-photo.jpg
  2. python3 tools/optimize-images.py ~/pepper-photos/new-photo.jpg
     -> writes images/new-photo.webp (max 1200 px wide), images/new-photo-480.webp and
        images/new-photo-800.webp (each only if the photo is wider than that)
  3. In stories.json use  "image": "images/new-photo.webp"  and add an imageAlt in English and French.
  4. node tools/prerender.js

Needs Pillow (pip install pillow). Copies that already exist are skipped; add --force to redo them.
Usage: python3 tools/optimize-images.py [--force] PHOTO [PHOTO ...]
       python3 tools/optimize-images.py            (no photo given: redo every JPG/PNG in images/)
"""
import pathlib
import sys

from PIL import Image, ImageOps

IMAGES = pathlib.Path(__file__).resolve().parent.parent / "images"
MAX_WIDTH = 1200
VARIANTS = (480, 800)
QUALITY = 78

args = [a for a in sys.argv[1:] if a != "--force"]
force = "--force" in sys.argv
sources = [pathlib.Path(a) for a in args] or [
    p for p in sorted(IMAGES.iterdir()) if p.suffix.lower() in (".jpg", ".jpeg", ".png") and not p.stem.startswith("og")
]

for src in sources:
    img = ImageOps.exif_transpose(Image.open(src))
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGB")
    jobs = [(src.stem, min(img.width, MAX_WIDTH))]
    jobs += [(f"{src.stem}-{w}", w) for w in VARIANTS if w < min(img.width, MAX_WIDTH)]
    for name, width in jobs:
        out = IMAGES / f"{name}.webp"
        if out.exists() and not force:
            print(f"skip {out.name} (exists, use --force)")
            continue
        copy = img if width == img.width else img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
        copy.save(out, "WEBP", quality=QUALITY, method=6)
        print(f"wrote images/{out.name}: {copy.width}x{copy.height}, {out.stat().st_size // 1024} KB")
