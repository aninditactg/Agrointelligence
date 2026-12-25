import numpy as np
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = 25_000_000
MEAN, STD = np.float32([.485,.456,.406]), np.float32([.229,.224,.225])

def load(src): return ImageOps.exif_transpose(Image.open(src)).convert("RGB")
def tensor(im):
    x = (np.asarray(im.resize((224,224), Image.BICUBIC), np.float32)/255 - MEAN)/STD
    return x.transpose(2,0,1)[None]
def sharpness(im):
    g = np.asarray(im.convert("L").resize((256,256)), np.float32)
    return float((4*g[1:-1,1:-1]-g[:-2,1:-1]-g[2:,1:-1]-g[1:-1,:-2]-g[1:-1,2:]).var())
def brightness(im): return float(np.asarray(im.convert("L")).mean())

def scores_of(model, f):
    """Return (per-class scores ordered as model.classes_, score_type).

    Genuine classifier outputs only: predicted probabilities for logistic
    regression, decision_function margins for linear/RBF SVM, and nearest
    per-class cosine similarity for KNN.
    """
    clf = model[-1]
    if hasattr(clf, "decision_function"):
        return model.decision_function(f)[0], "decision_function"
    if hasattr(clf, "kneighbors"):
        # KNN.predict_proba is only a 1/0 vote for k=1; use genuine
        # per-class nearest-neighbour cosine similarity instead.
        transformed = model[:-1].transform(f)
        dist, idx = clf.kneighbors(transformed, n_neighbors=len(clf._fit_X))
        scores = np.full(len(clf.classes_), -np.inf, dtype=np.float64)
        for j in range(len(dist[0])):
            c = int(clf._y[idx[0][j]])
            s = 1.0 - float(dist[0][j])
            if s > scores[c]:
                scores[c] = s
        return scores, "knn_nearest_cosine_similarity"
    if hasattr(clf, "predict_proba"):
        return model.predict_proba(f)[0], "probability"
    raise TypeError("Unsupported classifier type")
