"""
precompute.py — Generate a single static JSON payload for the React frontend.

Runs the full pipeline (MSA, conservation, clustering, recommender,
rating model, motif finder) once and dumps everything the UI needs.
"""

import json
import warnings
warnings.filterwarnings("ignore")

import numpy as np
from scipy.cluster.hierarchy import linkage, fcluster, cophenet
from scipy.spatial.distance import squareform

from core import (
    TOKENS, TOKEN_NAMES, BLOSUM_KDRAMA_FULL, DRAMAS_RAW, RATINGS,
    run_pipeline, conservation, normalize,
)
from clustering import _optimal_k, _build_profiles
from recommender import NarrativeRecommender
from rating_model import run_analysis
from motif_finder import find_motifs


def to_native(obj):
    """Recursively convert numpy types to native Python for JSON."""
    if isinstance(obj, dict):
        return {k: to_native(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [to_native(v) for v in obj]
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, np.floating):
        return float(obj)
    if isinstance(obj, np.ndarray):
        return to_native(obj.tolist())
    return obj


def main():
    print("Running MSA pipeline...")
    result = run_pipeline(DRAMAS_RAW, windows=10)
    names        = result["names"]
    aligned_seqs = result["aligned"]
    dist_matrix  = result["distance_matrix"]
    score_matrix = result["score_matrix"]

    raw_cons, dom_tok, corr_scores, bg, pos_counts = conservation(aligned_seqs)
    pos_counts_native = [dict(c) for c in pos_counts]

    print("Clustering...")
    cond = squareform(dist_matrix, checks=False)
    Z = linkage(cond, method="ward")
    coph_r, _ = cophenet(Z, cond)
    k = _optimal_k(Z, dist_matrix, len(names))
    labels = fcluster(Z, k, criterion="maxclust")
    profiles = _build_profiles(names, aligned_seqs, labels, RATINGS, k)

    print("Building recommender + similarity matrix...")
    rec = NarrativeRecommender()
    sim_matrix = rec.similarity_matrix()
    rec.attach_clusters(labels)

    all_recs = {}
    for name in names:
        recs = rec.recommend_by_name(name, top_n=5)
        all_recs[name] = recs

    print("Rating model...")
    rating_results = run_analysis(feature_types=("freq", "dev"))

    print("Motif finder...")
    motif_results = find_motifs(k_range=(2, 3), min_support_frac=0.30,
                                n_shuffles=300, top_n=15)

    # ── Assemble payload ──────────────────────────────────────────────────────
    payload = {
        "tokens": TOKENS,
        "tokenNames": TOKEN_NAMES,
        "substitutionMatrix": {f"{a}_{b}": v for (a, b), v in BLOSUM_KDRAMA_FULL.items()},
        "ratings": RATINGS,

        "msa": {
            "names": names,
            "raw": {n: DRAMAS_RAW[n] for n in names},
            "normalized": {n: result["dramas"][n] for n in names},
            "aligned": aligned_seqs,
            "alignmentLength": len(aligned_seqs[0]),
        },

        "conservation": {
            "raw": raw_cons,
            "dominant": dom_tok,
            "corrected": corr_scores,
            "background": bg,
            "positionCounts": pos_counts_native,
            "backbone": [
                {"position": i + 1, "token": t, "score": round(c, 3)}
                for i, (c, t) in enumerate(zip(corr_scores, dom_tok))
                if c > 0.20
            ],
        },

        "distanceMatrix": dist_matrix.tolist(),
        "scoreMatrix": score_matrix.tolist(),
        "similarityMatrix": sim_matrix.tolist(),
        "mergeOrder": [
            {"a": a, "b": b, "dist": d} for a, b, d in result["merges"]
        ],

        "clustering": {
            "k": int(k),
            "cophenetic": round(float(coph_r), 4),
            "labels": labels.tolist(),
            "linkage": Z.tolist(),
            "profiles": to_native(profiles),
        },

        "recommendations": to_native(all_recs),

        "ratingModel": {
            "spearmanTop": rating_results["spearman_top10"],
            "loo": {
                "spearman_r": rating_results["model"]["spearman_r"],
                "spearman_p": rating_results["model"]["spearman_p"],
                "pearson_r": rating_results["model"]["pearson_r"],
                "mae": rating_results["model"]["mae"],
                "loo_preds": rating_results["model"]["loo_preds"],
            },
            "predictions": rating_results["predictions"],
            "topFeatures": rating_results["top_features"],
        },

        "motifs": {
            str(k): v for k, v in motif_results.items()
            if k != "summary"
        },
    }

    payload = to_native(payload)

    out_path = "frontend/src/data.json"
    with open(out_path, "w") as f:
        json.dump(payload, f, indent=1)

    print(f"\nSaved payload to {out_path}")
    print(f"Size: {len(json.dumps(payload)) / 1024:.1f} KB")


if __name__ == "__main__":
    main()