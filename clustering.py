"""
clustering.py — Hierarchical clustering and phylogenetic analysis

Takes the pairwise distance matrix from core.py and applies:
  1. Agglomerative clustering (UPGMA / Ward) to group structurally similar dramas
  2. Dendrogram visualization (true phylogenetic tree, not just NJ guide tree)
  3. Silhouette analysis to find the optimal number of clusters
  4. Cluster profiling — what token patterns define each cluster?

Usage
-----
    python clustering.py                         # cluster all 20 built-in dramas
    python clustering.py --k 4                   # force 4 clusters
    python clustering.py --encoded encoded.json  # use auto-encoded sequences
    python clustering.py --plot dendrogram.png   # save figure

Output
------
    cluster_report.json   Cluster assignments + profiles
    Prints summary to stdout
"""

import json
import argparse
from collections import Counter
from pathlib import Path

import numpy as np
from scipy.cluster.hierarchy import (
    linkage, dendrogram, fcluster, cophenet
)
from scipy.spatial.distance import squareform
from scipy.stats import spearmanr
from sklearn.metrics import silhouette_score
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches

from core import (
    TOKENS, TOKEN_NAMES, DRAMAS_RAW, RATINGS,
    run_pipeline, conservation,
)


# ── Token colours (consistent across all plots) ───────────────────────────────

TOKEN_COLORS = {
    "M": "#E24B4A", "C": "#F0997B", "B": "#7B5EA7", "R": "#1D9E75",
    "F": "#EF9F27", "S": "#378ADD", "T": "#D4537E", "E": "#B4B2A9",
}

CLUSTER_PALETTE = [
    "#E24B4A", "#378ADD", "#1D9E75", "#EF9F27",
    "#7B5EA7", "#D4537E", "#F0997B", "#B4B2A9",
]


# ── Main clustering pipeline ──────────────────────────────────────────────────

def cluster_dramas(dramas_raw=None, ratings=None, windows=10,
                   method="ward", k=None, out_plot=None):
    """
    Full clustering pipeline.

    Parameters
    ----------
    dramas_raw : dict   {name: raw_sequence}   default: DRAMAS_RAW
    ratings    : dict   {name: float}          default: RATINGS
    windows    : int    Normalisation windows
    method     : str    Linkage method: 'ward', 'average' (UPGMA), 'complete'
    k          : int    Force this many clusters (None = auto via silhouette)
    out_plot   : str    Path to save dendrogram PNG (None = show interactively)

    Returns
    -------
    dict  Full clustering results
    """
    dramas_raw = dramas_raw or DRAMAS_RAW
    ratings    = ratings    or RATINGS

    print("Running MSA pipeline...")
    result = run_pipeline(dramas_raw, windows=windows)
    names        = result["names"]
    aligned_seqs = result["aligned"]
    dist_matrix  = result["distance_matrix"]
    N            = len(names)

    # ── 1. Hierarchical clustering ────────────────────────────────────────────
    condensed = squareform(dist_matrix, checks=False)
    Z         = linkage(condensed, method=method)

    # Cophenetic correlation — measures how faithfully the dendrogram
    # represents the original pairwise distances. > 0.7 is good.
    coph_r, _ = cophenet(Z, condensed)
    print(f"Cophenetic correlation : {coph_r:.3f}  "
          f"({'good' if coph_r > 0.7 else 'moderate'})")

    # ── 2. Find optimal k via silhouette score ────────────────────────────────
    if k is None:
        k = _optimal_k(Z, dist_matrix, N)
        print(f"Optimal clusters (silhouette) : k={k}")
    else:
        print(f"Using forced k={k}")

    labels = fcluster(Z, k, criterion="maxclust")   # 1-indexed

    # ── 3. Cluster profiles ───────────────────────────────────────────────────
    profiles = _build_profiles(names, aligned_seqs, labels, ratings, k)

    # ── 4. Plots ──────────────────────────────────────────────────────────────
    fig = _plot_dendrogram(Z, names, labels, k, method, coph_r)
    if out_plot:
        fig.savefig(out_plot, dpi=150, bbox_inches="tight")
        print(f"Dendrogram saved to {out_plot}")
    else:
        fig.savefig("dendrogram.png", dpi=150, bbox_inches="tight")

    fig2 = _plot_cluster_heatmap(profiles, k, aligned_seqs, labels, names)
    fig2.savefig("cluster_heatmap.png", dpi=150, bbox_inches="tight")

    return {
        "names":             names,
        "labels":            labels.tolist(),
        "k":                 k,
        "method":            method,
        "cophenetic_r":      round(coph_r, 4),
        "profiles":          profiles,
        "distance_matrix":   dist_matrix.tolist(),
        "linkage_matrix":    Z.tolist(),
    }


# ── Silhouette optimisation ───────────────────────────────────────────────────

def _optimal_k(Z, dist_matrix, N, k_min=2, k_max=None):
    """Find k that maximises mean silhouette score."""
    k_max = k_max or min(N - 1, 8)
    best_k, best_score = 2, -1

    for k in range(k_min, k_max + 1):
        labels = fcluster(Z, k, criterion="maxclust")
        if len(set(labels)) < 2:
            continue
        score = silhouette_score(dist_matrix, labels, metric="precomputed")
        if score > best_score:
            best_score, best_k = score, k

    print(f"  Silhouette scores tried k={k_min}..{k_max}, best k={best_k} "
          f"(score={best_score:.3f})")
    return best_k


# ── Cluster profiles ──────────────────────────────────────────────────────────

def _build_profiles(names, aligned_seqs, labels, ratings, k):
    """
    For each cluster, compute:
      - member list
      - dominant token at each alignment position
      - average rating
      - characteristic tokens (more frequent than corpus background)
    """
    # Corpus-wide background frequencies
    all_toks = [t for s in aligned_seqs for t in s if t != "-"]
    bg = {t: all_toks.count(t) / len(all_toks) for t in TOKENS}

    profiles = {}
    for c in range(1, k + 1):
        idxs    = [i for i, lbl in enumerate(labels) if lbl == c]
        members = [names[i] for i in idxs]
        seqs    = [aligned_seqs[i] for i in idxs]

        # Dominant token per position for this cluster
        aln_len = len(seqs[0])
        dominant = []
        for pos in range(aln_len):
            col     = [s[pos] for s in seqs if s[pos] != "-"]
            dominant.append(Counter(col).most_common(1)[0][0] if col else "-")

        # Token frequency profile (excluding gaps)
        tok_freq = Counter(t for s in seqs for t in s if t != "-")
        total    = sum(tok_freq.values())
        freq     = {t: tok_freq.get(t, 0) / total for t in TOKENS}

        # Characteristic tokens: freq > 1.5× background
        char_toks = sorted(
            [t for t in TOKENS if freq.get(t, 0) > 1.5 * bg.get(t, 0)],
            key=lambda t: -freq.get(t, 0)
        )

        # Average rating
        cluster_ratings = [ratings[n] for n in members if n in ratings]
        avg_rating = round(sum(cluster_ratings) / len(cluster_ratings), 2) \
                     if cluster_ratings else None

        profiles[c] = {
            "members":          members,
            "size":             len(members),
            "dominant_arc":     "".join(dominant),
            "characteristic_tokens": char_toks,
            "token_frequencies": {t: round(v, 3) for t, v in freq.items()},
            "avg_rating":       avg_rating,
        }

    return profiles


# ── Dendrogram plot ───────────────────────────────────────────────────────────

def _plot_dendrogram(Z, names, labels, k, method, coph_r):
    short = [n[:18] for n in names]
    # Map each leaf to its cluster colour
    name_to_label = dict(zip(names, labels))
    label_colors  = {
        name: CLUSTER_PALETTE[(name_to_label[name] - 1) % len(CLUSTER_PALETTE)]
        for name in names
    }

    fig, ax = plt.subplots(figsize=(14, 6))
    ddata = dendrogram(
        Z,
        labels=short,
        ax=ax,
        color_threshold=0,
        above_threshold_color="#AAAAAA",
        leaf_rotation=45,
    )

    # Recolour leaf labels by cluster
    for lbl_obj, lbl_text in zip(ax.get_xticklabels(), ddata["ivl"]):
        # find original name
        orig = next((n for n in names if n[:18] == lbl_text), lbl_text)
        lbl_obj.set_color(label_colors.get(orig, "#333"))
        lbl_obj.set_fontsize(9)

    ax.set_title(
        f"Narrative phylogenetic tree — {k} clusters  "
        f"(cophenetic r={coph_r:.3f}, linkage={method})",
        fontsize=12, fontweight="bold"
    )
    ax.set_ylabel("Distance", fontsize=10)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)

    # Cluster legend
    patches = [
        mpatches.Patch(color=CLUSTER_PALETTE[i % len(CLUSTER_PALETTE)],
                       label=f"Cluster {i+1}")
        for i in range(k)
    ]
    ax.legend(handles=patches, loc="upper right", fontsize=9)
    fig.tight_layout()
    return fig


# ── Cluster heatmap ───────────────────────────────────────────────────────────

def _plot_cluster_heatmap(profiles, k, aligned_seqs, labels, names):
    """
    Show each cluster's token frequency profile as a coloured bar chart.
    Each row = one token, each column = one cluster.
    """
    fig, axes = plt.subplots(1, k, figsize=(4 * k, 5), sharey=True)
    if k == 1:
        axes = [axes]

    for c, ax in enumerate(axes, 1):
        prof = profiles[c]
        freqs = [prof["token_frequencies"].get(t, 0) for t in TOKENS]
        colors = [TOKEN_COLORS[t] for t in TOKENS]
        bars = ax.barh(TOKENS, freqs, color=colors, edgecolor="white", linewidth=0.5)
        ax.set_title(
            f"Cluster {c}  (n={prof['size']})\n"
            f"avg rating: {prof['avg_rating'] or 'N/A'}\n"
            f"chars: {' '.join(prof['characteristic_tokens']) or '—'}",
            fontsize=9
        )
        ax.set_xlim(0, 0.6)
        ax.axvline(0.125, color="gray", linestyle="--", linewidth=0.7,
                   alpha=0.5, label="background (uniform)")
        ax.set_xlabel("Token frequency", fontsize=8)
        for bar, freq in zip(bars, freqs):
            if freq > 0.05:
                ax.text(freq + 0.01, bar.get_y() + bar.get_height() / 2,
                        f"{freq:.0%}", va="center", fontsize=7)

    fig.suptitle("Cluster token frequency profiles", fontsize=12, fontweight="bold")
    fig.tight_layout()
    return fig


# ── Print summary ─────────────────────────────────────────────────────────────

def print_summary(results):
    print(f"\n{'='*60}")
    print(f"  CLUSTERING RESULTS  (k={results['k']}, method={results['method']})")
    print(f"  Cophenetic r = {results['cophenetic_r']}")
    print(f"{'='*60}")
    for c, prof in results["profiles"].items():
        print(f"\n  Cluster {c}  (n={prof['size']}, avg rating={prof['avg_rating']})")
        print(f"  Arc     : {prof['dominant_arc']}")
        print(f"  Chars   : {' '.join(prof['characteristic_tokens']) or '—'}")
        print(f"  Members :")
        for m in prof["members"]:
            print(f"    • {m}")
    print()


# ── CLI ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Cluster drama narrative sequences")
    parser.add_argument("--encoded", type=str, default=None,
                        help="Auto-encoded JSON from encoder.py (default: built-in)")
    parser.add_argument("--k",       type=int, default=None,
                        help="Number of clusters (default: auto)")
    parser.add_argument("--method",  type=str, default="ward",
                        choices=["ward","average","complete","single"],
                        help="Linkage method (default: ward)")
    parser.add_argument("--plot",    type=str, default="dendrogram.png",
                        help="Output path for dendrogram PNG")
    parser.add_argument("--out",     type=str, default="cluster_report.json",
                        help="Output path for JSON report")
    args = parser.parse_args()

    dramas = DRAMAS_RAW
    if args.encoded:
        with open(args.encoded) as f:
            dramas = {k: v for k, v in json.load(f).items() if v}

    results = cluster_dramas(
        dramas_raw=dramas,
        method=args.method,
        k=args.k,
        out_plot=args.plot,
    )
    print_summary(results)

    with open(args.out, "w") as f:
        json.dump(results, f, indent=2, default=lambda x: x.tolist()
                  if hasattr(x, "tolist") else x)
    print(f"Report saved to {args.out}")