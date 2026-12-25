"""Long-lived Python inference worker for the 10-class crop disease model.

Loads the ONNX backbone and scikit-learn classifier once at startup.
stdin accepts one JSON request per line: {"id", "path", "crop"}
stdout emits one JSON response per line with genuine model scores.
"""
import json
import sys
import time
import pathlib
import joblib
import numpy as np
import onnxruntime as ort
from common import *

d = pathlib.Path(sys.argv[1])
meta = json.loads((d / "metadata.json").read_text(encoding="utf-8"))
art = joblib.load(d / "classifier.joblib")
opt = ort.SessionOptions()
opt.intra_op_num_threads = 1
sess = ort.InferenceSession(str(d / "backbone.onnx"), opt, providers=["CPUExecutionProvider"])
CLASSES = [str(c) for c in art["model"].classes_]


def softmax(x):
    e = np.exp(np.asarray(x, dtype=np.float64) - np.max(x))
    return e / e.sum()


def predict(path, crop):
    im = load(path)
    if min(im.size) < 128:
        return {"status": "poor_quality", "reason": "too_small"}
    if not 35 <= brightness(im) <= 225:
        return {"status": "poor_quality", "reason": "exposure"}
    if sharpness(im) < meta["min_sharpness"]:
        return {"status": "poor_quality", "reason": "blurry"}

    f = sess.run(None, {"image": tensor(im)})[0]
    n = f / np.linalg.norm(f)
    if float((art["train"] @ n[0]).max()) < meta["min_similarity"]:
        return {"status": "unsupported"}
    s, score_type = scores_of(art["model"], f)
    order = np.argsort(s)[::-1]
    top = CLASSES[int(order[0])]
    scores = {CLASSES[i]: round(float(s[i]), 4) for i in order}
    if score_type == "probability":
        confidence = round(float(s[order[0]]), 4)
    elif score_type == "knn_nearest_cosine_similarity":
        confidence = round(max(0.0, float(s[order[0]])), 4)
    else:
        confidence = round(float(softmax(s)[int(order[0])]), 4)
    margin = round(float(s[order[0]] - s[order[1]]), 4)
    if top.split("___")[0] != crop:
        return {"status": "crop_mismatch", "label": top, "score": confidence,
                "margin": margin, "scores": scores, "score_type": score_type}
    status = "uncertain" if margin < meta["min_margin"] else "ok"
    return {
        "status": status,
        "label": top,
        "healthy": top.endswith("healthy"),
        "score": confidence,
        "margin": margin,
        "scores": scores,
        "score_type": score_type,
    }


for line in sys.stdin:
    q = json.loads(line)
    t = time.time()
    try:
        r = predict(q["path"], q["crop"])
    except Exception:
        r = {"error": "BAD_IMAGE"}
    r.update(id=q["id"], latency_ms=round((time.time() - t) * 1000))
    print(json.dumps(r), flush=True)
