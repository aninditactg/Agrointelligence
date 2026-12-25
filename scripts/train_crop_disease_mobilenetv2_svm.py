#!/usr/bin/env python3
"""Train MobileNetV2 (ImageNet weights, frozen) feature extractor + SVM classifier.

Requires: tensorflow, scikit-learn, Pillow, numpy, joblib
  pip install tensorflow scikit-learn Pillow numpy joblib

Dataset: datasets/crop_disease_100 (run scripts/prepare_crop_disease_dataset.py first).
The split is deterministic and stratified (random_state=42, test_size=0.3).
Metrics printed are genuine held-out test metrics on the 100-image prototype set.
"""
from __future__ import annotations

import csv
import json
import random
from pathlib import Path

import numpy as np
from PIL import Image
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
import joblib

SEED = 42
DATASET_DIR = Path(__file__).resolve().parents[1] / "datasets" / "crop_disease_100"
MODEL_DIR = Path(__file__).resolve().parents[1] / "models" / "crop_disease"
IMG_SIZE = 224

np.random.seed(SEED)
random.seed(SEED)


def load_dataset():
    manifest = DATASET_DIR / "dataset_manifest.csv"
    if not manifest.exists():
        raise FileNotFoundError(f"Dataset manifest missing: {manifest}. Run scripts/prepare_crop_disease_dataset.py first.")
    rows = list(csv.DictReader(manifest.open(encoding="utf-8")))
    if not rows:
        raise ValueError("Manifest has no rows")

    import tensorflow as tf
    tf.random.set_seed(SEED)
    preprocess = tf.keras.applications.mobilenet_v2.preprocess_input
    model = tf.keras.applications.MobileNetV2(
        input_shape=(IMG_SIZE, IMG_SIZE, 3),
        include_top=False,
        weights="imagenet",
        pooling="avg",
    )
    model.trainable = False

    paths, labels = [], []
    for row in rows:
        p = DATASET_DIR / row["filename"]
        if not p.exists():
            raise FileNotFoundError(p)
        paths.append(str(p))
        labels.append(row["label"])

    features = []
    for batch_start in range(0, len(paths), 16):
        batch = []
        for p in paths[batch_start:batch_start + 16]:
            with Image.open(p) as im:
                rgb = im.convert("RGB").resize((IMG_SIZE, IMG_SIZE), Image.Resampling.BILINEAR)
                batch.append(np.asarray(rgb, dtype=np.float32))
        arr = preprocess(np.stack(batch, axis=0))
        features.append(model.predict(arr, batch_size=16, verbose=0))
    X = np.concatenate(features, axis=0)
    return X, np.array(labels), sorted(set(labels)), rows


def main():
    X, y, classes, rows = load_dataset()
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.3, stratify=y, random_state=SEED, shuffle=True
    )
    scaler = StandardScaler().fit(X_train)
    clf = SVC(kernel="linear", C=1.0, probability=True, random_state=SEED)
    clf.fit(scaler.transform(X_train), y_train)

    probs = clf.predict_proba(scaler.transform(X_test))
    preds = clf.classes_[np.argmax(probs, axis=1)]
    conf = np.max(probs, axis=1)

    metrics = {
        "model": "MobileNetV2 (ImageNet, frozen) + StandardScaler + SVC(linear, probability=True)",
        "seed": SEED,
        "image_size": IMG_SIZE,
        "samples_total": len(y),
        "train_samples": len(y_train),
        "test_samples": len(y_test),
        "test_accuracy": float(accuracy_score(y_test, preds)),
        "mean_top_confidence": float(np.mean(conf)),
        "stratified": True,
        "classification_report": classification_report(y_test, preds, zero_division=0, output_dict=True),
        "confusion_matrix": {
            "labels": list(clf.classes_),
            "matrix": confusion_matrix(y_test, preds, labels=list(clf.classes_)).tolist(),
        },
        "note": "Prototype trained on 10 images/class; metrics are genuine held-out results with very low statistical power.",
    }

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump({"scaler": scaler, "classifier": clf, "classes": list(clf.classes_), "image_size": IMG_SIZE},
                MODEL_DIR / "mobilenetv2_svm.joblib")
    (MODEL_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print(json.dumps({k: v for k, v in metrics.items() if k not in ("classification_report", "confusion_matrix")}, indent=2))
    print(classification_report(y_test, preds, zero_division=0))
    print(f"Saved model to {MODEL_DIR / 'mobilenetv2_svm.joblib'}")


if __name__ == "__main__":
    main()
