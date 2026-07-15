"""
rating_model.py — Predict viewer ratings from narrative sequence features

Converts aligned sequences into feature vectors and trains regression models
to predict MDL viewer ratings.

Feature engineering approaches:
  1. Token frequency vector  (8 features — simple baseline)
  2. Positional encoding     (8 × windows features — captures arc shape)
  3. Transition matrix       (8×8 = 64 features — captures what follows what)
  4. Conservation deviation  (how much a drama deviates from the MSA backbone)

Models:
  - Spearman correlation (baseline, from notebook)
  - Ridge regression
  - Leave-one-out cross-validation (needed for small N=20 datasets)

Usage
-----
    python rating_model.py                       # full analysis on built-ins
    python rating_model.py --encoded encoded.json
    python rating_model.py --features all        # use all feature types
    python rating_model.py --predict "MMMCFSBR"  # predict rating for new seq
"""

import json
import argparse
import warnings
warnings.filterwarnings("ignore")

import numpy as np
from collections import Counter
from scipy.stats import spearmanr, pearsonr
from sklearn.linear_model import Ridge, Lasso
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import LeaveOneOut
from sklearn.metrics import mean_absolute_error, r2_score

from core import (
    TOKENS, DRAMAS_RAW, RATINGS,
    run_pipeline, conservation, normalize, needleman_wunsch,
)


# ── Feature extractors ────────────────────────────────────────────────────────

def feat_token_frequency(aligned_seq):
    """
    8-dim vector: fraction of each token in the aligned sequence (gaps excluded).
    Simple baseline — captures overall 'flavour' but not structure.
    """
    seq   = aligned_seq.replace("-", "")
    total = len(seq) or 1
    return np.array([seq.count(t) / total for t in TOKENS])


def feat_positional(aligned_seq, windows=10):
    """
    8 × windows matrix flattened to 80-dim vector.
    Each window records which token dominates that part of the arc.
    Captures the SHAPE of the narrative, not just composition.
    """
    seq  = aligned_seq.replace("-", "")
    n    = len(seq)
    feat = np.zeros(len(TOKENS) * windows)
    for w in range(windows):
        start = int(w * n / windows)
        end   = int((w + 1) * n / windows)
        chunk = seq[start:end]
        if not chunk:
            continue
        tok_counts = Counter(chunk)
        total      = sum(tok_counts.values())
        for ti, tok in enumerate(TOKENS):
            feat[w * len(TOKENS) + ti] = tok_counts.get(tok, 0) / total
    return feat


def feat_transitions(aligned_seq):
    """
    64-dim vector: normalised bigram transition frequencies.
    Captures what narrative beat FOLLOWS each beat.
    e.g. P(C|M) — how often Confession follows Misunderstanding.
    This is the most structurally informative feature.
    """
    seq  = aligned_seq.replace("-", "")
    mat  = np.zeros((len(TOKENS), len(TOKENS)))
    idx  = {t: i for i, t in enumerate(TOKENS)}
    for a, b in zip(seq, seq[1:]):
        if a in idx and b in idx:
            mat[idx[a]][idx[b]] += 1
    # Normalise each row
    row_sums = mat.sum(axis=1, keepdims=True)
    row_sums[row_sums == 0] = 1
    return (mat / row_sums).flatten()


def feat_deviation(aligned_seq, consensus):
    """
    Scalar: fraction of positions that differ from the MSA consensus.
    High deviation = structurally unusual drama.
    The notebook showed a Spearman correlation between this and ratings.
    """
    mismatches = total = 0
    for tok, cons_tok in zip(aligned_seq, consensus):
        if tok == "-" or cons_tok == "-":
            continue
        total += 1
        if tok != cons_tok:
            mismatches += 1
    return mismatches / total if total > 0 else 0.0


def build_feature_matrix(names, aligned_seqs, feature_types=("freq", "pos", "trans", "dev")):
    """
    Build the full feature matrix X and compute the consensus for deviation.

    Parameters
    ----------
    names         : list[str]
    aligned_seqs  : list[str]
    feature_types : tuple   subset of ('freq', 'pos', 'trans', 'dev')

    Returns
    -------
    X         : np.ndarray  (N, n_features)
    feat_names: list[str]   Human-readable feature names
    consensus : str         MSA consensus sequence
    """
    # Compute consensus
    aln_len   = len(aligned_seqs[0])
    consensus = []
    for pos in range(aln_len):
        col     = [s[pos] for s in aligned_seqs]
        non_gap = [t for t in col if t != "-"]
        consensus.append(Counter(non_gap).most_common(1)[0][0] if non_gap else "-")
    consensus = "".join(consensus)

    rows       = []
    feat_names = []

    for seq in aligned_seqs:
        feats = []
        if "freq" in feature_types:
            f = feat_token_frequency(seq)
            feats.append(f)
            if not feat_names:
                feat_names += [f"freq_{t}" for t in TOKENS]

        if "pos" in feature_types:
            f = feat_positional(seq)
            feats.append(f)
            if "pos_W0_M" not in feat_names:
                feat_names += [f"pos_W{w}_{t}"
                                for w in range(10) for t in TOKENS]

        if "trans" in feature_types:
            f = feat_transitions(seq)
            feats.append(f)
            if "trans_M_M" not in feat_names:
                feat_names += [f"trans_{a}_{b}" for a in TOKENS for b in TOKENS]

        if "dev" in feature_types:
            f = feat_deviation(seq, consensus)
            feats.append(np.array([f]))
            if "deviation" not in feat_names:
                feat_names.append("deviation")

        rows.append(np.concatenate(feats))

    return np.array(rows), feat_names, consensus


# ── Models ────────────────────────────────────────────────────────────────────

def spearman_baseline(X, y, feat_names):
    """
    Compute Spearman correlation of each feature with ratings.
    Replicates the notebook's analysis but on all features.
    Returns sorted list of (feature, rho, p_value).
    """
    results = []
    for i, fname in enumerate(feat_names):
        rho, p = spearmanr(X[:, i], y)
        results.append({"feature": fname, "rho": round(rho, 4), "p": round(p, 4)})
    results.sort(key=lambda x: -abs(x["rho"]))
    return results


def loo_ridge(X, y, alphas=(0.01, 0.1, 1, 10, 100)):
    """
    Leave-one-out cross-validated Ridge regression.

    LOO is the right choice here because N=20 is very small.
    With k-fold you'd have too few samples per fold.

    Returns best alpha, LOO predictions, and metrics.
    """
    scaler = StandardScaler()
    X_sc   = scaler.fit_transform(X)
    loo    = LeaveOneOut()

    best_alpha, best_mae = None, float("inf")
    best_preds = None

    for alpha in alphas:
        model = Ridge(alpha=alpha)
        preds = []
        for train_idx, test_idx in loo.split(X_sc):
            model.fit(X_sc[train_idx], y[train_idx])
            preds.append(model.predict(X_sc[test_idx])[0])

        mae = mean_absolute_error(y, preds)
        if mae < best_mae:
            best_mae   = mae
            best_alpha = alpha
            best_preds = np.array(preds)

    # Final model on all data
    final_model = Ridge(alpha=best_alpha)
    final_model.fit(X_sc, y)

    rho, p_rho = spearmanr(y, best_preds)
    r, p_r     = pearsonr(y, best_preds)
    mae        = mean_absolute_error(y, best_preds)

    return {
        "model":         final_model,
        "scaler":        scaler,
        "best_alpha":    best_alpha,
        "loo_preds":     best_preds.tolist(),
        "spearman_r":    round(rho, 4),
        "spearman_p":    round(p_rho, 4),
        "pearson_r":     round(r, 4),
        "mae":           round(mae, 4),
        "coefficients":  final_model.coef_.tolist(),
    }


def predict_rating(raw_seq, model_results, feature_types, consensus,
                   windows=10):
    """
    Predict the rating for a new drama sequence using the trained model.

    Parameters
    ----------
    raw_seq       : str    Raw token sequence
    model_results : dict   Output of loo_ridge()
    feature_types : tuple
    consensus     : str    MSA consensus from the training corpus

    Returns
    -------
    float  Predicted rating
    """
    norm_seq = normalize(raw_seq, windows)
    # Pad/trim to match consensus length
    aligned  = norm_seq.ljust(len(consensus), "E")[:len(consensus)]

    feats = []
    if "freq"  in feature_types: feats.append(feat_token_frequency(aligned))
    if "pos"   in feature_types: feats.append(feat_positional(aligned))
    if "trans" in feature_types: feats.append(feat_transitions(aligned))
    if "dev"   in feature_types: feats.append(np.array([feat_deviation(aligned, consensus)]))

    x  = np.concatenate(feats).reshape(1, -1)
    xs = model_results["scaler"].transform(x)
    return float(model_results["model"].predict(xs)[0])


# ── Full analysis ─────────────────────────────────────────────────────────────

def run_analysis(dramas_raw=None, ratings=None, windows=10,
                 feature_types=("freq", "dev")):
    """
    Full rating prediction analysis pipeline.

    Uses only 'freq' and 'dev' by default because with N=20 dramas,
    high-dimensional features (pos=80, trans=64) overfit severely.
    With 50+ dramas, switch to feature_types=('freq','pos','trans','dev').

    Returns
    -------
    dict  Full results including model, predictions, feature importances
    """
    dramas_raw = dramas_raw or DRAMAS_RAW
    ratings    = ratings    or RATINGS

    print("Running pipeline...")
    result       = run_pipeline(dramas_raw, windows=windows)
    names        = result["names"]
    aligned_seqs = result["aligned"]

    # Filter to dramas with ratings
    rated_idx  = [i for i, n in enumerate(names) if n in ratings]
    rated_names= [names[i] for i in rated_idx]
    rated_seqs = [aligned_seqs[i] for i in rated_idx]
    y          = np.array([ratings[n] for n in rated_names])

    print(f"Training on {len(rated_names)} dramas with ratings")

    X, feat_names, consensus = build_feature_matrix(
        rated_names, rated_seqs, feature_types
    )

    # ── Spearman baseline (replicates notebook) ───────────────────────────────
    print("\nSpearman correlations (top features):")
    spearman_results = spearman_baseline(X, y, feat_names)
    for r in spearman_results[:8]:
        sig = "*" if r["p"] < 0.05 else ""
        print(f"  {r['feature']:<20} rho={r['rho']:>+.3f}  p={r['p']:.3f} {sig}")

    # ── Ridge regression with LOO ─────────────────────────────────────────────
    print("\nLOO Ridge regression...")
    model_results = loo_ridge(X, y)
    print(f"  Best alpha       : {model_results['best_alpha']}")
    print(f"  LOO Spearman r   : {model_results['spearman_r']}  "
          f"(p={model_results['spearman_p']})")
    print(f"  LOO Pearson r    : {model_results['pearson_r']}")
    print(f"  LOO MAE          : {model_results['mae']:.3f} rating points")

    # ── Per-drama predictions ─────────────────────────────────────────────────
    predictions = []
    preds       = model_results["loo_preds"]
    for name, actual, pred in zip(rated_names, y, preds):
        predictions.append({
            "drama":  name,
            "actual": round(float(actual), 1),
            "predicted": round(float(pred), 2),
            "error": round(abs(float(actual) - float(pred)), 2),
        })
    predictions.sort(key=lambda x: x["error"])

    # ── Feature importance (absolute Ridge coefficients) ──────────────────────
    coef_abs = np.abs(model_results["coefficients"])
    top_features = sorted(
        zip(feat_names, coef_abs),
        key=lambda x: -x[1]
    )[:10]

    return {
        "n_dramas":       len(rated_names),
        "feature_types":  list(feature_types),
        "n_features":     X.shape[1],
        "spearman_top10": spearman_results[:10],
        "model":          model_results,
        "predictions":    predictions,
        "top_features":   [(f, round(float(c), 4)) for f, c in top_features],
        "consensus":      consensus,
        "rated_names":    rated_names,
    }


def print_report(results):
    print(f"\n{'='*60}")
    print(f"  RATING PREDICTION MODEL")
    print(f"  Features : {', '.join(results['feature_types'])}")
    print(f"  N dramas : {results['n_dramas']}")
    print(f"{'='*60}")

    m = results["model"]
    print(f"\n  LOO Cross-Validation")
    print(f"  Spearman r : {m['spearman_r']:>+.3f}  (p={m['spearman_p']:.3f})")
    print(f"  Pearson  r : {m['pearson_r']:>+.3f}")
    print(f"  MAE        : {m['mae']:.3f} rating points")

    rho = m["spearman_r"]
    if abs(rho) >= 0.5 and m["spearman_p"] < 0.05:
        direction = "LOWER" if rho < 0 else "HIGHER"
        print(f"\n  ✓ Significant: dramas deviating MORE from consensus "
              f"tend to rate {direction}")
    else:
        print(f"\n  ~ Not significant at p<0.05 with N={results['n_dramas']}")
        print(f"    Expand to 50+ dramas for reliable signal")

    print(f"\n  Top predictive features:")
    for fname, coef in results["top_features"][:6]:
        print(f"    {fname:<22} coef={coef:>+.4f}")

    print(f"\n  Per-drama predictions (sorted by error):")
    print(f"  {'Drama':<28} {'Actual':>7} {'Pred':>7} {'Error':>7}")
    print("  " + "─" * 52)
    for p in results["predictions"]:
        print(f"  {p['drama'][:26]:<28} {p['actual']:>7.1f} "
              f"{p['predicted']:>7.2f} {p['error']:>7.2f}")
    print()


# ── CLI ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Drama rating prediction model")
    parser.add_argument("--encoded",  type=str, default=None)
    parser.add_argument("--features", type=str, default="freq,dev",
                        help="Comma-separated: freq,pos,trans,dev")
    parser.add_argument("--predict",  type=str, default=None,
                        help="Predict rating for a custom sequence")
    parser.add_argument("--out",      type=str, default="rating_model.json")
    args = parser.parse_args()

    dramas = DRAMAS_RAW
    if args.encoded:
        with open(args.encoded) as f:
            dramas = {k: v for k, v in json.load(f).items() if v}

    feature_types = tuple(args.features.split(","))
    results = run_analysis(dramas_raw=dramas, feature_types=feature_types)
    print_report(results)

    if args.predict:
        rating = predict_rating(
            args.predict,
            results["model"],
            feature_types,
            results["consensus"],
        )
        print(f"Predicted rating for '{args.predict}': {rating:.2f}")

    # Save (strip non-serialisable model objects)
    save_results = {k: v for k, v in results.items()
                    if k not in ("model",)}
    save_results["model_metrics"] = {
        k: v for k, v in results["model"].items()
        if k not in ("model", "scaler")
    }
    with open(args.out, "w") as f:
        json.dump(save_results, f, indent=2)
    print(f"Report saved to {args.out}")