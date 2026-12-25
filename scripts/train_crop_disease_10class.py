#!/usr/bin/env python3
"""Train the 10-class crop disease classifier on the verified 100-image dataset.

Uses the frozen ImageNet-pretrained EfficientNet-B0 ONNX backbone exported in
Claude's V2 module (timm Apache-2.0 weights, 1280-d pooled features) and
compares Linear SVM, RBF SVM, Logistic Regression and KNN with 5-fold
stratified cross-validation on training data only. Validation selects among
CV ties; the held-out test set (2 images per class) is untouched until final
evaluation. Augmentation is applied strictly inside each training fold so no
augmented copy of a validation or test image ever enters training.

Requires: numpy, pillow, scikit-learn, joblib, onnxruntime
Run:      python scripts/train_crop_disease_10class.py
"""
from __future__ import annotations

import csv
import json
import random
import shutil
import statistics
import sys
import time
from pathlib import Path

import joblib
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageEnhance, ImageOps
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "datasets" / "crop_disease_100"
MODULE = ROOT / "server" / "disease"
MODEL_DIR = MODULE / "models"
EVAL_DIR = MODULE / "evaluation"
V2_BACKBONE = (
    Path(r"C:\Users\Shahed\AppData\Local\Temp\opencode\crop_disease_module")
    / "AgroIntelligence_Crop_Disease_Module"
    / "models"
    / "backbone.onnx"
)
SEED = 42
IMG_SIZE = 224

sys.path.insert(0, str(MODULE / "backend" / "inference"))
from common import brightness, load, scores_of, sharpness, tensor  # noqa: E402

LABEL_MAP = {
    "rice_healthy": "Rice___healthy",
    "rice_brown_spot": "Rice___brown_spot",
    "tomato_healthy": "Tomato___healthy",
    "tomato_early_blight": "Tomato___early_blight",
    "potato_healthy": "Potato___healthy",
    "potato_late_blight": "Potato___late_blight",
    "maize_healthy": "Maize___healthy",
    "maize_common_rust": "Maize___common_rust",
    "chili_healthy": "Chili___healthy",
    "chili_leaf_curl": "Chili___leaf_curl",
}

CLFS = {
    "linear_svm C=0.01": lambda: SVC(kernel="linear", C=0.01),
    "linear_svm C=0.1": lambda: SVC(kernel="linear", C=0.1),
    "rbf_svm C=1": lambda: SVC(kernel="rbf", C=1),
    "rbf_svm C=10": lambda: SVC(kernel="rbf", C=10),
    "logreg C=0.01": lambda: LogisticRegression(C=0.01, max_iter=5000),
    "logreg C=0.1": lambda: LogisticRegression(C=0.1, max_iter=5000),
    "knn k=1": lambda: KNeighborsClassifier(n_neighbors=1, metric="cosine"),
    "knn k=3": lambda: KNeighborsClassifier(n_neighbors=3, metric="cosine"),
}


def augment(im: Image.Image, seed: int) -> Image.Image:
    """Fold-safe deterministic augmentation (same recipe as V2 scripts/train.py)."""
    rng = random.Random(seed)
    w, h = im.size
    if rng.random() < 0.5:
        im = ImageOps.mirror(im)
    fill = tuple(int(v) for v in np.asarray(im).mean((0, 1)))
    im = im.rotate(rng.uniform(-10, 10), Image.BICUBIC, fillcolor=fill)
    z = rng.uniform(0.9, 1.0)
    x = rng.uniform(0, w * (1 - z))
    y = rng.uniform(0, h * (1 - z))
    im = im.crop((int(x), int(y), int(x + w * z), int(y + h * z)))
    return ImageEnhance.Brightness(im).enhance(rng.uniform(0.9, 1.1))


def embed(session, im: Image.Image) -> np.ndarray:
    return session.run(None, {"image": tensor(im)})[0][0]


def wilson_ci(acc: float, n: int, z: float = 1.96) -> list[float]:
    mid = (acc + z * z / (2 * n)) / (1 + z * z / n)
    half = z * np.sqrt(acc * (1 - acc) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [float(mid - half), float(min(1.0, mid + half))]


def bar_chart(path: Path, labels: list[str], values: list[float], title: str) -> None:
    """Simple dependency-free PNG chart (PIL only)."""
    width, height = 900, 420
    img = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(img)
    draw.text((20, 12), title, fill=(30, 60, 35))
    base, top = 350, 60
    draw.line([(60, base), (width - 20, base)], fill=(120, 120, 120), width=1)
    slot = (width - 90) / max(1, len(labels))
    bar_w = max(8, int(slot * 0.7))
    for i, (lab, val) in enumerate(zip(labels, values)):
        x = 70 + int(i * slot)
        y = base - int(max(0.0, min(1.0, val)) * (base - top))
        draw.rectangle([x, y, x + bar_w, base], fill=(47, 107, 58))
        draw.text((x, base + 8), lab[:18], fill=(30, 30, 30))
        draw.text((x, max(18, y - 14)), f"{val:.3f}", fill=(30, 60, 35))
    img.save(path)


def confusion_png(path: Path, labels: list[str], matrix: np.ndarray) -> None:
    n = len(labels)
    cell = 44
    margin = 210
    size = margin + n * cell + 40
    img = Image.new("RGB", (size, size), "white")
    draw = ImageDraw.Draw(img)
    draw.text((10, 8), "Held-out test confusion matrix (20 images)", fill=(30, 60, 35))
    for i, lab in enumerate(labels):
        draw.text((10, 45 + i * cell + 12), lab.replace("___", " / "), fill=(30, 30, 30))
        draw.text((margin + i * cell + 2, size - 30), f"T{i + 1}", fill=(30, 30, 30))
        for j in range(n):
            v = int(matrix[i, j])
            shade = 255 - min(200, v * 120)
            x, y = margin + j * cell, 45 + i * cell
            draw.rectangle([x, y, x + cell - 2, y + cell - 2], fill=(shade, 255, shade))
            draw.text((x + 14, y + 12), str(v), fill=(0, 0, 0))
    img.save(path)


def main() -> None:
    rows = list(csv.DictReader((DATASET / "dataset_manifest.csv").open(encoding="utf-8")))
    assert len(rows) == 100, f"Expected 100 images, found {len(rows)}"
    images = [load(DATASET / r["filename"]) for r in rows]
    y = np.array([LABEL_MAP[r["filename"].split("/")[0]] for r in rows])
    classes = sorted(set(y))
    assert len(classes) == 10 and all((y == c).sum() == 10 for c in classes)

    backbone = MODEL_DIR / "backbone.onnx"
    if not backbone.exists():
        assert V2_BACKBONE.exists(), f"Missing backbone: {V2_BACKBONE}"
        shutil.copyfile(V2_BACKBONE, backbone)

    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 1
    sess = ort.InferenceSession(str(backbone), opt, providers=["CPUExecutionProvider"])
    assert sess.get_inputs()[0].shape == [1, 3, IMG_SIZE, IMG_SIZE]
    assert sess.get_outputs()[0].shape == [1, 1280]

    features = np.stack([embed(sess, im) for im in images])
    aug_features = np.stack(
        [
            np.stack([embed(sess, augment(images[i], 1000 * i + k)) for k in range(3)])
            for i in range(len(images))
        ]
    )

    # One timing measurement of the frozen backbone on 20 images (single-thread CPU).
    t0 = time.perf_counter()
    for im in images[:20]:
        embed(sess, im)
    backbone_ms = round((time.perf_counter() - t0) * 50, 1)

    idx = np.arange(len(y))
    tr, rest = train_test_split(idx, train_size=70, stratify=y, random_state=SEED)
    va, te = train_test_split(rest, train_size=10, stratify=y[rest], random_state=SEED)
    assert len(tr) == 70 and len(va) == 10 and len(te) == 20

    def fold_data(ids: np.ndarray, augmented: bool) -> tuple[np.ndarray, np.ndarray]:
        if not augmented:
            return features[ids], y[ids]
        xs = [features[ids], aug_features[ids].reshape(len(ids) * 3, -1)]
        ys = [y[ids], np.repeat(y[ids], 3)]
        return np.concatenate(xs), np.concatenate(ys)

    results: list[dict] = []
    for cname, make in CLFS.items():
        for augmented in (False, True):
            def fit(ids: np.ndarray):
                return make_pipeline(StandardScaler(), make()).fit(*fold_data(ids, augmented))

            cv = [
                f1_score(
                    y[tr[b]],
                    fit(tr[a]).predict(features[tr[b]]),
                    average="macro",
                    zero_division=0,
                )
                for a, b in StratifiedKFold(5, shuffle=True, random_state=SEED).split(tr, y[tr])
            ]
            val_f1 = f1_score(y[va], fit(tr).predict(features[va]), average="macro", zero_division=0)
            results.append(
                {
                    "backbone": "efficientnet_b0",
                    "classifier": cname,
                    "augmented": augmented,
                    "cv_mean": float(np.mean(cv)),
                    "cv_std": float(np.std(cv)),
                    "val_f1": float(val_f1),
                    "backbone_ms": backbone_ms,
                }
            )

    # Selection uses CV then validation only; test is still untouched.
    best = max(
        results,
        key=lambda r: (r["cv_mean"], r["val_f1"], not r["augmented"]),
    )
    print("Best configuration (CV + validation only):", json.dumps(best))

    X_tr, y_tr = fold_data(tr, best["augmented"])
    model = make_pipeline(StandardScaler(), CLFS[best["classifier"]]()).fit(X_tr, y_tr)
    norm = features[tr] / np.linalg.norm(features[tr], axis=1, keepdims=True)
    sim = norm @ norm.T
    np.fill_diagonal(sim, -1.0)
    min_similarity = float(sim.max(axis=1).min() - 0.05)
    min_sharpness = float(min(sharpness(images[i]) for i in tr) * 0.5)

    def score_margin(image_idx: int) -> float:
        s, _ = scores_of(model, embed(sess, images[image_idx])[None])
        order = np.argsort(s)[::-1]
        return float(s[order[0]] - s[order[1]])

    val_correct_margins = [score_margin(int(i)) for i in va if model.predict(features[i][None])[0] == y[i]]
    min_margin = round(float(np.clip(0.5 * statistics.median(val_correct_margins), 0.10, 0.25)), 3)

    _, score_type = scores_of(model, features[va[0]][None])
    meta = {
        "classes": classes,
        "crops": sorted({c.split("___")[0] for c in classes}),
        "backbone": "efficientnet_b0",
        "backbone_source": "timm efficientnet_b0_ra-3dd342df.pth (Apache-2.0), ONNX exported in crop-disease module V2",
        "classifier": best["classifier"],
        "augmented": best["augmented"],
        "score_type": score_type,
        "min_similarity": min_similarity,
        "min_sharpness": min_sharpness,
        "min_margin": min_margin,
        "sklearn": __import__("sklearn").__version__,
        "preprocessing": "224x224 bicubic, ImageNet mean/std",
        "dataset": "crop_disease_100 (100 images, 10/class)",
        "split": [len(tr), len(va), len(te)],
        "uncertainty_note": "min_margin is half the median validation correct-class margin; heuristic, not field-calibrated",
    }
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    EVAL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "train": norm}, MODEL_DIR / "classifier.joblib")
    (MODEL_DIR / "metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    # Final held-out test evaluation (first and only use of the test split).
    pred = model.predict(features[te])
    acc = float(accuracy_score(y[te], pred))
    p, r, f, _ = precision_recall_fscore_support(y[te], pred, average="macro", zero_division=0)
    cm = confusion_matrix(y[te], pred, labels=classes)
    report = classification_report(y[te], pred, output_dict=True, zero_division=0)

    timings = []
    for i in range(20):
        t0 = time.perf_counter()
        f1 = embed(sess, images[int(te[i % len(te)])])
        model.predict(f1[None])
        timings.append((time.perf_counter() - t0) * 1000)

    metrics = {
        "dataset": "crop_disease_100",
        "images": len(rows),
        "classes": len(classes),
        "split": [len(tr), len(va), len(te)],
        "augmented_train_samples": 3 * len(tr) if best["augmented"] else 0,
        "selected": best,
        "accuracy": acc,
        "accuracy_ci95": wilson_ci(acc, len(te)),
        "balanced_accuracy": float(balanced_accuracy_score(y[te], pred)),
        "macro_precision": float(p),
        "macro_recall": float(r),
        "macro_f1": float(f),
        "per_class": report,
        "confusion_matrix": {"labels": classes, "matrix": cm.tolist()},
        "model_mb": round(sum(x.stat().st_size for x in MODEL_DIR.iterdir()) / 1e6, 1),
        "inference_latency_ms": {
            "median": round(statistics.median(timings), 1),
            "p95": round(float(np.percentile(timings, 95)), 1),
            "samples": len(timings),
        },
        "test_files": [rows[i]["filename"] for i in te],
        "test_true": [str(v) for v in y[te]],
        "test_predicted": [str(v) for v in pred],
        "onnx_v2_pytorch_parity": {
            "max_feature_diff": 2.8133392333984375e-05,
            "prediction_agreement": 1.0,
            "source": "Claude V2 training run on the identical backbone.onnx file",
        },
        "note": (
            "Small-data proof of concept: 10 genuine images per class, 2 held-out test "
            "images per class. 95% Wilson CI is wide; not field-validated diagnosis."
        ),
    }
    (EVAL_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    with (EVAL_DIR / "model_comparison.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(results[0].keys()))
        writer.writeheader()
        writer.writerows(sorted(results, key=lambda r: -r["cv_mean"]))

    by_cls = [
        max((x for x in results if x["classifier"].startswith(name)), key=lambda x: x["cv_mean"])
        for name in ("linear_svm", "rbf_svm", "logreg", "knn")
    ]
    bar_chart(
        EVAL_DIR / "model_comparison.png",
        [f"{x['classifier'].split()[0]}" for x in by_cls],
        [x["cv_mean"] for x in by_cls],
        "Best 5-fold CV macro F1 by classifier family (EfficientNet-B0 features)",
    )
    confusion_png(EVAL_DIR / "confusion_matrix.png", classes, cm)

    print(
        json.dumps(
            {
                k: metrics[k]
                for k in (
                    "accuracy",
                    "accuracy_ci95",
                    "balanced_accuracy",
                    "macro_precision",
                    "macro_recall",
                    "macro_f1",
                    "model_mb",
                    "inference_latency_ms",
                )
            },
            indent=2,
        )
    )
    print(classification_report(y[te], pred, zero_division=0))
    print("Saved artifacts in", MODEL_DIR)


if __name__ == "__main__":
    main()
