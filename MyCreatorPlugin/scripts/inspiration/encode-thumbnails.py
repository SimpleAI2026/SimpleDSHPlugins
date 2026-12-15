#!/usr/bin/env python3
"""Build-time WebP thumbnail encoder for MyCreator inspiration cases.

The Node asset pipeline resolves/downloads source images and passes a JSON job
manifest here. This helper is not part of the plugin runtime.
"""

import argparse
import hashlib
import io
import json
import os
import platform
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

try:
    import PIL
    from PIL import Image, ImageOps
except Exception as exc:  # pragma: no cover - exercised only on incomplete build machines
    print(f"encode-thumbnails.py requires Pillow (python3 -m pip install Pillow): {exc}", file=sys.stderr)
    raise SystemExit(2)

QUALITY_STEPS = (50, 45, 40, 35, 30, 25, 20, 15, 10)
METHOD = 6


def tool_versions():
    ffmpeg_version = None
    try:
        result = subprocess.run(
            ["ffmpeg", "-version"],
            check=False,
            capture_output=True,
            text=True,
            timeout=10,
        )
        first = (result.stdout or "").splitlines()
        if result.returncode == 0 and first:
            ffmpeg_version = first[0].strip()
    except (OSError, subprocess.SubprocessError):
        ffmpeg_version = None
    return {
        "python": platform.python_version(),
        "pillow": getattr(PIL, "__version__", None),
        "ffmpeg": ffmpeg_version,
    }


def _readable_image(data):
    image = Image.open(io.BytesIO(data))
    image.load()
    return image


def _normalize_image(image):
    image = ImageOps.exif_transpose(image)
    has_alpha = image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info)
    return image.convert("RGBA" if has_alpha else "RGB")


def _resize(image, max_side):
    width, height = image.size
    longest = max(width, height)
    if longest <= max_side:
        return image
    scale = max_side / longest
    return image.resize(
        (max(1, round(width * scale)), max(1, round(height * scale))),
        Image.Resampling.LANCZOS,
    )


def _encode(image, max_side, max_bytes, initial_quality):
    attempt_side = max_side
    qualities = [initial_quality] + [quality for quality in QUALITY_STEPS if quality < initial_quality]
    # Keep the requested long-side ceiling. Shrink only after the quality
    # ladder cannot meet the byte budget.
    while True:
        resized = _resize(image, attempt_side)
        for quality in qualities:
            buffer = io.BytesIO()
            resized.save(buffer, format="WEBP", quality=quality, method=METHOD)
            data = buffer.getvalue()
            if len(data) <= max_bytes:
                return data, resized.size, quality
        if attempt_side <= 40:
            break
        attempt_side = max(40, int(attempt_side * 0.85))
    return None, None, None


def _extract_video_frame(source_path):
    try:
        result = subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(source_path),
                "-frames:v",
                "1",
                "-f",
                "image2pipe",
                "-vcodec",
                "png",
                "-",
            ],
            check=False,
            capture_output=True,
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if result.returncode != 0 or not result.stdout:
        return None
    try:
        frame = Image.open(io.BytesIO(result.stdout))
        frame.load()
        return frame
    except Exception:
        return None


def process_job(job, settings):
    source = Path(job["source"])
    output = Path(job["output"])
    try:
        source_bytes = source.read_bytes()
    except OSError as exc:
        return {"id": job["id"], "status": "unavailable", "error": f"source unreadable: {exc}"}
    source_hash = hashlib.sha256(source_bytes).hexdigest()

    try:
        image = _readable_image(source_bytes)
        frame = False
    except Exception:
        image = _extract_video_frame(source)
        frame = True
        if image is None:
            return {"id": job["id"], "status": "unavailable", "error": "source is not a decodable image or video frame"}
    try:
        normalized = _normalize_image(image)
        data, size, quality = _encode(
            normalized,
            settings["maxSide"],
            settings["maxBytes"],
            settings["quality"],
        )
    except Exception as exc:
        return {"id": job["id"], "status": "error", "error": f"encode failed: {exc}", "sourceHash": source_hash}
    if data is None:
        return {
            "id": job["id"],
            "status": "error",
            "error": f"thumbnail cannot fit within {settings['maxBytes']} bytes and {settings['maxSide']}px",
            "sourceHash": source_hash,
        }
    try:
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(data)
    except OSError as exc:
        return {"id": job["id"], "status": "error", "error": f"output write failed: {exc}", "sourceHash": source_hash}
    return {
        "id": job["id"],
        "status": "ok",
        "bytes": len(data),
        "width": size[0],
        "height": size[1],
        "quality": quality,
        "sourceHash": source_hash,
        "frame": frame,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--result", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--workers", type=int, default=min(8, os.cpu_count() or 1))
    args = parser.parse_args()

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    jobs = []
    for job in manifest.get("jobs", []):
        jobs.append({**job, "output": str(Path(args.output_dir) / job["output"])})
    settings = {
        "maxSide": int(manifest.get("maxSide", 280)),
        "maxBytes": int(manifest.get("maxBytes", 20 * 1024)),
        "quality": int(manifest.get("quality", 50)),
    }
    results = []
    if jobs:
        workers = max(1, min(int(args.workers), os.cpu_count() or 1))
        with ProcessPoolExecutor(max_workers=workers) as executor:
            for result in executor.map(process_job, jobs, [settings] * len(jobs), chunksize=8):
                results.append(result)
    payload = {"tools": tool_versions(), "results": results, "settings": settings}
    Path(args.result).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    ok = sum(1 for result in results if result.get("status") == "ok")
    print(json.dumps({"jobs": len(results), "ok": ok, "failed": len(results) - ok, "settings": settings}), flush=True)


if __name__ == "__main__":
    main()
