"""Draws the Mac installer window background (build/background.tiff, normal + Retina).

Run on a Mac:  python3 scripts/make-dmg-background.py   (needs Pillow; uses macOS's tiffutil)
The window is 640 x 420 points, but Finder counts its title bar in that, so only about the top 390 points
are visible: keep everything above that. Icon positions in electron-builder.yml match this drawing:
Distill.app (170, 120), Applications (470, 120), Read Me.html (320, 290).
"""

import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 640, 420
BG = (247, 248, 250)
ACCENT = (23, 71, 201)
TEXT = (84, 91, 102)
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "build"


def font(size: int) -> ImageFont.FreeTypeFont:
    for path in ("/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Helvetica.ttc"):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    raise SystemExit("No system font found")


def draw(scale: int) -> Image.Image:
    s = scale
    img = Image.new("RGB", (W * s, H * s), BG)
    d = ImageDraw.Draw(img)
    # Arrow from the app to the Applications folder.
    y = 115 * s
    d.line([(250 * s, y), (382 * s, y)], fill=ACCENT, width=6 * s)
    d.polygon([(392 * s, y), (374 * s, y - 13 * s), (374 * s, y + 13 * s)], fill=ACCENT)
    # One plain instruction.
    msg = "Drag Distill into the Applications folder"
    f = font(17 * s)
    w = d.textlength(msg, font=f)
    d.text(((W * s - w) / 2, 198 * s), msg, font=f, fill=TEXT)
    # A thin divider above the read-me.
    d.line([(200 * s, 234 * s), (440 * s, 234 * s)], fill=(217, 221, 227), width=1 * s)
    return img


def main() -> None:
    one, two = OUT / "background.png", OUT / "background@2x.png"
    draw(1).save(one)
    draw(2).save(two)
    subprocess.run(
        ["tiffutil", "-cathidpicheck", str(one), str(two), "-out", str(OUT / "background.tiff")],
        check=True,
    )
    one.unlink()
    two.unlink()
    print("wrote", OUT / "background.tiff")


if __name__ == "__main__":
    main()
