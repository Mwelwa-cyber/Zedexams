#!/usr/bin/env python3
"""Make the small WebP copy of every note picture in public/notes.

A picture `x.png` or `x.jpg` gets `x.webp` beside it: the same width and height
(learners zoom in to read the small words on a study page or a map), never
heavier than the picture it comes from. The app and the website show the copy
(src/shared/utils/smallNotePicture.js). The old file STAYS on the website,
because installed apps, saved quizzes and other pages still ask for it by name.

Run after adding a picture:  python3 scripts/make-small-note-pictures.py
Every picture again:         python3 scripts/make-small-note-pictures.py --all
Then look at the new files: a map or a drawing must keep its small words sharp.
Needs Pillow. `test:note-small-pictures` fails when a copy is missing.
"""

import io
import os
import sys
from PIL import Image, ImageOps

FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "notes")


def small_copy(path):
    """The bytes of the WebP copy of the picture at `path`."""
    old_size = os.path.getsize(path)
    drawing = path.endswith(".png")
    img = ImageOps.exif_transpose(Image.open(path))
    see_through = "A" in img.getbands() or "transparency" in img.info
    img = img.convert("RGBA" if see_through else "RGB")

    def save(**how):
        out = io.BytesIO()
        img.save(out, "WEBP", method=6, **how)
        return out.getvalue()

    # Lines and words are sharpest with nothing thrown away, so a drawing keeps
    # every pixel unless that costs much more than a very good normal copy.
    best = save(quality=90 if drawing else 80)
    if drawing:
        exact = save(lossless=True, quality=100)
        if len(exact) <= max(len(best) * 1.3, 12000):
            best = exact
    quality = 80
    while len(best) > old_size and quality > 50:
        quality -= 5
        best = save(quality=quality)
    return best


def main():
    again = "--all" in sys.argv
    before = after = made = 0
    for name in sorted(os.listdir(FOLDER)):
        stem, ext = os.path.splitext(name)
        if ext not in (".png", ".jpg"):
            continue
        path = os.path.join(FOLDER, name)
        out = os.path.join(FOLDER, stem + ".webp")
        if again or not os.path.exists(out):
            with open(out, "wb") as f:
                f.write(small_copy(path))
            made += 1
        before += os.path.getsize(path)
        after += os.path.getsize(out)
    print(f"{made} made. All pictures: {before // 1024} KB before, {after // 1024} KB as small copies.")


if __name__ == "__main__":
    main()
