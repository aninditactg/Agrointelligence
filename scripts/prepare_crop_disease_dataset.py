#!/usr/bin/env python3
"""Automatically download and prepare a 100-image crop disease dataset.

10 genuine labeled leaf photographs per class (total 100), from verified public
datasets hosted on GitHub (no authentication, selective file downloads only):

  rice_healthy        <- ai-agriculture-circuits-and-systems/rice_leaf_disease_classification
  rice_brown_spot     <- ai-agriculture-circuits-and-systems/rice_leaf_disease_classification
  tomato_healthy      <- spMohanty/PlantVillage-Dataset
  tomato_early_blight <- spMohanty/PlantVillage-Dataset
  potato_healthy      <- spMohanty/PlantVillage-Dataset
  potato_late_blight  <- spMohanty/PlantVillage-Dataset
  maize_healthy       <- spMohanty/PlantVillage-Dataset
  maize_common_rust   <- spMohanty/PlantVillage-Dataset
  chili_healthy       <- ulfa03/Chili-Leaf-Disease-Dataset
  chili_leaf_curl     <- ulfa03/Chili-Leaf-Disease-Dataset

Run:  python scripts/prepare_crop_disease_dataset.py
Outputs under datasets/crop_disease_100/ and datasets/crop_disease_100.zip.
"""
from __future__ import annotations

import csv
import hashlib
import json
import os
import urllib.parse
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "datasets" / "crop_disease_100"
MANIFEST = OUT / "dataset_manifest.csv"
SUMMARY = OUT / "dataset_summary.json"
ATTR = OUT / "SOURCE_ATTRIBUTION.md"
ZIP_PATH = ROOT / "datasets" / "crop_disease_100.zip"
TARGET_PER_CLASS = 10

API = "https://api.github.com/repos"
HEADERS = {"User-Agent": "AgroIntelligence-dataset-prep/1.0", "Accept": "application/vnd.github+json"}

RICE_REPO = "ai-agriculture-circuits-and-systems/rice_leaf_disease_classification"
PV_REPO = "spMohanty/PlantVillage-Dataset"
CHILI_REPO = "ulfa03/Chili-Leaf-Disease-Dataset"

# (folder, crop, disease, label, repo, directory_in_repo)
CLASSES = [
    ("rice_healthy", "rice", "healthy", "healthy", RICE_REPO, "rice_leaves/healthy_rice_leaf/images"),
    ("rice_brown_spot", "rice", "brown_spot", "brown_spot", RICE_REPO, "rice_leaves/brown_spot/images"),
    ("tomato_healthy", "tomato", "healthy", "healthy", PV_REPO, "raw/color/Tomato___healthy"),
    ("tomato_early_blight", "tomato", "early_blight", "early_blight", PV_REPO, "raw/color/Tomato___Early_blight"),
    ("potato_healthy", "potato", "healthy", "healthy", PV_REPO, "raw/color/Potato___healthy"),
    ("potato_late_blight", "potato", "late_blight", "late_blight", PV_REPO, "raw/color/Potato___Late_blight"),
    ("maize_healthy", "maize", "healthy", "healthy", PV_REPO, "raw/color/Corn_(maize)___healthy"),
    ("maize_common_rust", "maize", "common_rust", "common_rust", PV_REPO, "raw/color/Corn_(maize)___Common_rust_"),
    ("chili_healthy", "chili", "healthy", "healthy", CHILI_REPO, "Healthy Leaf"),
    ("chili_leaf_curl", "chili", "leaf_curl", "leaf_curl", CHILI_REPO, "Leaf Curl"),
]


def http_get(url: str, timeout: int = 60) -> bytes:
    req = Request(url, headers=HEADERS)
    with urlopen(req, timeout=timeout) as resp:
        return resp.read()


def list_repo_images(repo: str, directory: str) -> list[dict]:
    quoted = urllib.parse.quote(directory, safe="/")
    url = f"{API}/{repo}/contents/{quoted}"
    items = json.loads(http_get(url, timeout=30).decode("utf-8"))
    if not isinstance(items, list):
        raise RuntimeError(f"GitHub API error for {repo}/{directory}: {items.get('message', 'unknown')}")
    return sorted(
        [it for it in items if it.get("type") == "file" and it.get("name", "").lower().endswith((".jpg", ".jpeg", ".png"))],
        key=lambda x: x["name"],
    )


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_image(data: bytes, filename: str) -> tuple[bool, str]:
    lower = filename.lower()
    if len(data) < 1024:
        return False, "too_small"
    if lower.endswith((".jpg", ".jpeg")):
        return (data[:3] == b"\xff\xd8\xff" and b"\xff\xd9" in data[-64:]), "bad_jpeg"
    if lower.endswith(".png"):
        return (data[:8] == b"\x89PNG\r\n\x1a\n" and data[-8:] == b"IEND\xaeB`\x82"), "bad_png"
    return False, "unsupported_extension"


def download_class(folder: str, repo: str, directory: str, seen_hashes: set[str]) -> list[dict]:
    out_dir = OUT / folder
    out_dir.mkdir(parents=True, exist_ok=True)
    # Clean stale files so repeated runs are deterministic.
    for old in out_dir.iterdir():
        if old.is_file():
            old.unlink()

    candidates = list_repo_images(repo, directory)
    picked: list[dict] = []
    for item in candidates:
        if len(picked) >= TARGET_PER_CLASS:
            break
        url = item.get("download_url")
        if not url:
            continue
        try:
            data = http_get(url)
        except Exception as exc:
            print(f"  WARN download failed {item['name']}: {exc}")
            continue
        ok, reason = validate_image(data, item["name"])
        if not ok:
            print(f"  WARN invalid image {item['name']}: {reason}")
            continue
        digest = sha256_bytes(data)
        if digest in seen_hashes:
            print(f"  WARN duplicate hash {item['name']}")
            continue
        seen_hashes.add(digest)
        ext = os.path.splitext(item["name"])[1].lower()
        filename = f"{folder}_{len(picked) + 1:02d}{ext}"
        (out_dir / filename).write_bytes(data)
        picked.append({
            "filename": f"{folder}/{filename}",
            "source_url": url,
            "sha256": digest,
            "bytes": len(data),
            "original_name": item["name"],
        })
        print(f"  OK {folder} {len(picked):2d}/{TARGET_PER_CLASS} <- {item['name']}")
    return picked


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    manifest_rows: list[dict] = []
    summary: dict = {
        "dataset": "crop_disease_100",
        "target_per_class": TARGET_PER_CLASS,
        "target_total": TARGET_PER_CLASS * len(CLASSES),
        "total": 0,
        "status": "incomplete",
        "duplicate_sha256_count": 0,
        "classes": {},
    }
    seen_hashes: set[str] = set()

    for folder, crop, disease, label, repo, directory in CLASSES:
        print(f"[{folder}] {repo}/{directory}")
        picked = download_class(folder, repo, directory, seen_hashes)
        for row in picked:
            manifest_rows.append({
                "filename": row["filename"],
                "crop": crop,
                "disease": disease,
                "label": label,
                "source_url": row["source_url"],
                "sha256": row["sha256"],
            })
        summary["classes"][folder] = {
            "count": len(picked),
            "crop": crop,
            "disease": disease,
            "label": label,
            "source_repo": repo,
            "source_directory": directory,
            "status": "ok" if len(picked) == TARGET_PER_CLASS else "incomplete",
        }

    summary["total"] = len(manifest_rows)
    summary["status"] = "complete" if len(manifest_rows) == summary["target_total"] else "partial"
    summary["duplicate_sha256_count"] = summary["target_total"] - len(seen_hashes)

    with MANIFEST.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["filename", "crop", "disease", "label", "source_url", "sha256"],
        )
        writer.writeheader()
        writer.writerows(manifest_rows)

    SUMMARY.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    ATTR.write_text(f"""# Crop Disease 100 — Source Attribution

Deterministically selected genuine leaf photographs (10 per class, 100 total).
No AI-generated images, no random web/Google images. Selective file downloads only.

## Sources

| Classes | Repository | Directory | License / Terms |
| --- | --- | --- | --- |
| `rice_healthy`, `rice_brown_spot` | [ai-agriculture-circuits-and-systems/rice_leaf_disease_classification](https://github.com/ai-agriculture-circuits-and-systems/rice_leaf_disease_classification) | `rice_leaves/healthy_rice_leaf/images`, `rice_leaves/brown_spot/images` | CC BY 4.0 (see repo LICENSE) |
| `tomato_healthy`, `tomato_early_blight`, `potato_healthy`, `potato_late_blight`, `maize_healthy`, `maize_common_rust` | [PlantVillage-Dataset (spMohanty)](https://github.com/spMohanty/PlantVillage-Dataset) | `raw/color/Tomato___healthy`, `raw/color/Tomato___Early_blight`, `raw/color/Potato___healthy`, `raw/color/Potato___Late_blight`, `raw/color/Corn_(maize)___healthy`, `raw/color/Corn_(maize)___Common_rust_` | PlantVillage / repository terms; cite Hughes & Salathe, 2015 (PlantVillage) |
| `chili_healthy`, `chili_leaf_curl` | [ulfa03/Chili-Leaf-Disease-Dataset](https://github.com/ulfa03/Chili-Leaf-Disease-Dataset) | `Healthy Leaf`, `Leaf Curl` | Repo README states images were collected from Kaggle/Roboflow; no explicit license file — verify upstream license before redistribution |

## Validation
- JPEG magic bytes (`FF D8 FF`) and EOI (`FF D9`) or PNG signature/IEND checked for every image.
- SHA-256 computed for every image; duplicates rejected globally across all 10 classes.
- Exact source URL and SHA-256 recorded per file in `dataset_manifest.csv`.
- Deterministic selection: GitHub API file list sorted by filename, first 10 valid unique images per class.

## Reproduce
```
python scripts/prepare_crop_disease_dataset.py
```
Raw images and `crop_disease_100.zip` are generated artifacts and are kept out of Git.
""", encoding="utf-8")

    if ZIP_PATH.exists():
        ZIP_PATH.unlink()
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(OUT.rglob("*")):
            if path.is_file():
                zf.write(path, path.relative_to(OUT.parent))

    print(f"\nTotal: {summary['total']}/{summary['target_total']}  status={summary['status']}")
    print(f"Manifest: {MANIFEST}")
    print(f"Summary:  {SUMMARY}")
    print(f"Zip:      {ZIP_PATH}")


if __name__ == "__main__":
    main()
