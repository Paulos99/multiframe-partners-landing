#!/usr/bin/env python3
"""Первая страница PDF → webp-миниатюра и превью. Картинки уменьшаются тем же путём."""
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
FILES = ROOT / "assets" / "files"
THUMBS = FILES / "thumbs"
THUMB_MAX = 480
PREVIEW_MAX = 1600
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


def save_webp(im: Image.Image, path: Path, max_side: int, quality: int) -> None:
    im = im.convert("RGB")
    w, h = im.size
    scale = min(1.0, max_side / max(w, h))
    if scale < 1:
        im = im.resize((round(w * scale), round(h * scale)), Image.Resampling.LANCZOS)
    im.save(path, "WEBP", quality=quality, method=6)


def write_pair(im: Image.Image, stem: str) -> None:
    save_webp(im, THUMBS / f"{stem}.webp", THUMB_MAX, 80)
    save_webp(im, THUMBS / f"{stem}-lg.webp", PREVIEW_MAX, 82)


def main() -> int:
    THUMBS.mkdir(parents=True, exist_ok=True)
    pdfs = sorted(FILES.glob("*.pdf"))
    images = [
        p for p in sorted(FILES.iterdir())
        if p.is_file() and p.suffix.lower() in IMAGE_EXT
    ]
    if not pdfs and not images:
        print("no source files", file=sys.stderr)
        return 1
    for pdf in pdfs:
        tmp = THUMBS / f"_tmp_{pdf.stem}"
        subprocess.check_call(
            [
                "pdftoppm",
                "-f", "1",
                "-l", "1",
                "-singlefile",
                "-png",
                "-scale-to", str(PREVIEW_MAX),
                str(pdf),
                str(tmp),
            ]
        )
        png = Path(str(tmp) + ".png")
        with Image.open(png) as im:
            im.load()
            write_pair(im, pdf.stem)
        png.unlink(missing_ok=True)
        print("pdf", pdf.name)
    for img_path in images:
        with Image.open(img_path) as im:
            im.load()
            write_pair(im, img_path.stem)
        print("image", img_path.name)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
