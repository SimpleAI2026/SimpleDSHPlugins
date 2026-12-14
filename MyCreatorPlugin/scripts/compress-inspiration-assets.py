#!/usr/bin/env python3
"""Compress cached inspiration originals into <=100KB WebP assets."""
from __future__ import annotations

import io
import json
import os
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CACHE_ENV = os.environ.get("MYCREATOR_INSPIRATION_CACHE", ".cache/inspiration-originals")
CACHE = Path(CACHE_ENV)
if not CACHE.is_absolute():
    CACHE = ROOT / CACHE
ASSETS = ROOT / "assets" / "inspiration"
MAX_BYTES = 100 * 1024
SOURCES = [
    ("awesome-gpt-image-2", ROOT / "src/host/inspiration/data/awesome-gpt-image-2.json"),
    ("handraw-style", ROOT / "src/host/inspiration/data/handraw-style.json"),
]

QUALITIES = (80, 70, 60, 50, 40, 30)
DIMENSIONS = (1280, 1024, 896, 768, 640, 512, 448, 384, 320, 256, 192)
WORKERS = max(1, min(8, os.cpu_count() or 4))


def output_path(assets_root: Path, source_id: str, image: str) -> Path:
    relative = image.lstrip("/")
    if not relative.startswith("images/") or ".." in relative:
        raise ValueError(f"unsafe image path: {image}")
    return assets_root / source_id / Path(relative).with_suffix(".webp")


def encode(im: Image.Image, max_dim: int, quality: int) -> bytes:
    candidate = im.copy()
    if max(candidate.size) > max_dim:
        candidate.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    candidate.save(buffer, "WEBP", quality=quality, method=4)
    return buffer.getvalue()


def compress_one(args: tuple[str, str, str]) -> dict:
    source_id, image, src_text = args
    src = Path(src_text)
    dst = output_path(ASSETS, source_id, image)
    try:
        if not src.exists():
            raise FileNotFoundError(src)
        with Image.open(src) as opened:
            opened.load()
            im = ImageOps.exif_transpose(opened)
            has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
            if has_alpha:
                im = im.convert("RGBA")
            else:
                im = im.convert("RGB")
            base_dim = min(max(im.size), 1280)
            dimensions = [base_dim] + [d for d in DIMENSIONS if d < base_dim]
            chosen = None
            for dim in dimensions:
                for quality in QUALITIES:
                    data = encode(im, dim, quality)
                    if len(data) <= MAX_BYTES:
                        chosen = (data, quality, dim)
                        break
                if chosen is not None:
                    break
            if chosen is None:
                raise RuntimeError(f"unable to compress below {MAX_BYTES} bytes")
            data, quality, dim = chosen
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(data)
            return {"ok": True, "source": source_id, "size": len(data), "quality": quality, "dim": dim}
    except Exception as error:  # noqa: BLE001 - per-image reporting
        return {"ok": False, "source": source_id, "image": image, "error": str(error)}


def main() -> int:
    if not CACHE.exists():
        print(f"Cache directory not found: {CACHE}", file=sys.stderr)
        print("Run npm run assets:inspiration:download first.", file=sys.stderr)
        return 1
    if ASSETS.exists():
        shutil.rmtree(ASSETS)
    tasks = []
    for source_id, data_path in SOURCES:
        document = json.loads(data_path.read_text(encoding="utf-8"))
        for item in document.get("cases") or []:
            image = item.get("image")
            if not isinstance(image, str):
                continue
            src = CACHE / source_id / image.lstrip("/")
            tasks.append((source_id, image, str(src)))
    total_bytes = 0
    count = 0
    max_bytes = 0
    failures = []
    per_source: dict[str, int] = {}
    print(f"compressing {len(tasks)} images with {WORKERS} worker(s)...", flush=True)
    with ProcessPoolExecutor(max_workers=WORKERS) as pool:
        futures = [pool.submit(compress_one, task) for task in tasks]
        for future in as_completed(futures):
            result = future.result()
            if not result["ok"]:
                failures.append(f"{result['source']} {result.get('image')}: {result.get('error')}")
                continue
            count += 1
            total_bytes += result["size"]
            max_bytes = max(max_bytes, result["size"])
            per_source[result["source"]] = per_source.get(result["source"], 0) + 1
            if count % 100 == 0:
                print(f"compressed {count}/{len(tasks)} images (latest {result['size']} bytes, q={result['quality']}, dim={result['dim']})", flush=True)
    for source_id, source_count in per_source.items():
        print(f"{source_id}: {source_count} compressed WebP assets")
    print(f"total: {count} files, {total_bytes / 1024 / 1024:.1f}MB, max {max_bytes} bytes")
    if failures:
        print(f"\n{len(failures)} image(s) failed:", file=sys.stderr)
        for failure in failures:
            print(failure, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
