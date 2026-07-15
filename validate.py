"""
validate.py — Encoding validation and inter-rater reliability

Compares auto-encoded sequences against your hand-labeled sequences
from the original notebook. Computes:
  - Per-token precision, recall, F1
  - Overall accuracy
  - Cohen's kappa (the publishable number)
  - Confusion matrix

Also supports comparing two human annotators against each other,
which gives you the inter-rater reliability needed for a methodology section.

Usage
-----
    # Compare auto-encoder vs your hand labels (from core.py)
    python validate.py --auto encoded.json --hand hand_labels.json

    # Compare two human annotators
    python validate.py --rater1 annotator_a.json --rater2 annotator_b.json

    # Validate a single drama
    python validate.py --auto encoded.json --drama CrashLandingOnYou

Output
------
    validation_report.json   Full metrics
    Prints summary to stdout
"""

import json
import argparse
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from sklearn.metrics import (
    cohen_kappa_score,
    classification_report,
    confusion_matrix,
)

from core import TOKENS, DRAMAS_RAW, normalize


# ── Hand labels from the original notebook ────────────────────────────────────
# These are your original hand-encoded sequences.
# normalize() compresses them to 10 windows for a fair comparison
# against auto-encoded sequences (which are also normalized).

HAND_LABELS_RAW = DRAMAS_RAW   # the sequences you encoded by hand


# ── Alignment helper ──────────────────────────────────────────────────────────

def align_sequences(seq_a, seq_b):
    """
    Align two sequences of different lengths for token-level comparison.

    Strategy: normalize both to the same number of windows (min length).
    This is the fairest comparison because both encoder and hand-labeler
    may produce different numbers of tokens depending on how they segment.

    Returns two equal-length lists of tokens.
    """
    # Determine common window count
    windows = min(len(seq_a), len(seq_b), 10)

    # Compress both to the same window count
    def compress(seq, w):
        n = len(seq)
        result = []
        for i in range(w):
            start = int(i * n / w)
            end   = int((i + 1) * n / w)
            chunk = seq[start:end].replace("-", "")  # remove gaps
            non_e = [t for t in chunk if t != "E" and t in TOKENS]
            result.append(Counter(non_e).most_common(1)[0][0] if non_e else "E")
        return result

    a_compressed = compress(seq_a, windows)
    b_compressed = compress(seq_b, windows)
    return a_compressed, b_compressed


# ── Core metrics ──────────────────────────────────────────────────────────────

def compute_metrics(true_tokens, pred_tokens, label="auto vs hand"):
    """
    Compute full classification metrics between two token sequences.

    Parameters
    ----------
    true_tokens : list[str]   Reference (ground truth) token labels
    pred_tokens : list[str]   Predicted token labels
    label       : str         Description for report header

    Returns
    -------
    dict with keys: accuracy, kappa, per_token (dict), confusion_matrix
    """
    assert len(true_tokens) == len(pred_tokens), (
        f"Length mismatch: {len(true_tokens)} vs {len(pred_tokens)}"
    )

    # Overall accuracy
    correct  = sum(a == b for a, b in zip(true_tokens, pred_tokens))
    accuracy = correct / len(true_tokens)

    # Cohen's kappa — accounts for chance agreement
    # kappa < 0.2  : slight agreement
    # kappa 0.2–0.4: fair
    # kappa 0.4–0.6: moderate
    # kappa 0.6–0.8: substantial  ← target for publishable methodology
    # kappa > 0.8  : almost perfect
    kappa = cohen_kappa_score(true_tokens, pred_tokens)

    # Per-token precision, recall, F1
    labels_present = sorted(set(true_tokens + pred_tokens))
    report = classification_report(
        true_tokens, pred_tokens,
        labels=labels_present,
        output_dict=True,
        zero_division=0,
    )

    # Confusion matrix
    cm = confusion_matrix(true_tokens, pred_tokens, labels=labels_present)

    return {
        "label":          label,
        "n_positions":    len(true_tokens),
        "accuracy":       round(accuracy, 4),
        "kappa":          round(kappa, 4),
        "kappa_interp":   _interpret_kappa(kappa),
        "per_token":      {t: report[t] for t in labels_present if t in report},
        "confusion_matrix": cm.tolist(),
        "cm_labels":      labels_present,
    }


def _interpret_kappa(k):
    if k < 0.0:  return "poor (worse than chance)"
    if k < 0.20: return "slight"
    if k < 0.40: return "fair"
    if k < 0.60: return "moderate"
    if k < 0.80: return "substantial ✓"
    return "almost perfect ✓✓"


# ── Drama-level comparison ────────────────────────────────────────────────────

def compare_drama(drama_name, auto_seq, hand_seq):
    """
    Compare auto-encoded vs hand-encoded for one drama.

    Returns
    -------
    dict  Metrics + position-level diff
    """
    auto_compressed, hand_compressed = align_sequences(auto_seq, hand_seq)
    metrics = compute_metrics(hand_compressed, auto_compressed,
                              label=f"{drama_name}: auto vs hand")

    # Position-level diff for inspection
    diffs = []
    for i, (h, a) in enumerate(zip(hand_compressed, auto_compressed)):
        if h != a:
            diffs.append({"position": i + 1, "hand": h, "auto": a})

    metrics["diffs"] = diffs
    metrics["hand_sequence"] = "".join(hand_compressed)
    metrics["auto_sequence"] = "".join(auto_compressed)
    return metrics


def compare_all(auto_encoded, hand_encoded=None, windows=10):
    """
    Compare auto vs hand encoding across all shared dramas.

    Parameters
    ----------
    auto_encoded  : dict  {name: raw_auto_sequence}
    hand_encoded  : dict  {name: raw_hand_sequence}  (default: DRAMAS_RAW)

    Returns
    -------
    dict  {drama_name: metrics, '_corpus': aggregate_metrics}
    """
    if hand_encoded is None:
        hand_encoded = HAND_LABELS_RAW

    shared = [n for n in auto_encoded if n in hand_encoded
              and auto_encoded[n] and hand_encoded[n]]

    if not shared:
        print("No shared dramas found between auto and hand encodings.")
        return {}

    all_true, all_pred = [], []
    results = {}

    for name in shared:
        auto_seq = auto_encoded[name]
        hand_seq = hand_encoded[name]
        metrics  = compare_drama(name, auto_seq, hand_seq)
        results[name] = metrics
        all_true.extend(list(metrics["hand_sequence"]))
        all_pred.extend(list(metrics["auto_sequence"]))

    # Aggregate metrics across all dramas
    results["_corpus"] = compute_metrics(all_true, all_pred,
                                         label="Corpus-wide: auto vs hand")
    return results


# ── Inter-rater reliability (two humans) ──────────────────────────────────────

def inter_rater_reliability(rater1_encoded, rater2_encoded, shared_dramas=None):
    """
    Compute inter-rater reliability between two human annotators.

    Use this to justify your encoding methodology in a paper.
    A kappa >= 0.6 between two humans means the token definitions
    are clear enough to be applied consistently.

    Parameters
    ----------
    rater1_encoded : dict  {name: raw_sequence}
    rater2_encoded : dict  {name: raw_sequence}
    shared_dramas  : list  Subset of dramas both rated (default: all shared)

    Returns
    -------
    dict  Metrics for each drama + corpus aggregate
    """
    shared = shared_dramas or [
        n for n in rater1_encoded
        if n in rater2_encoded and rater1_encoded[n] and rater2_encoded[n]
    ]

    all_r1, all_r2 = [], []
    results = {}

    for name in shared:
        r1, r2 = align_sequences(rater1_encoded[name], rater2_encoded[name])
        metrics = compute_metrics(r1, r2, label=f"{name}: rater1 vs rater2")
        results[name] = metrics
        all_r1.extend(r1)
        all_r2.extend(r2)

    results["_corpus"] = compute_metrics(all_r1, all_r2,
                                         label="Corpus inter-rater reliability")
    return results


# ── Reporting ─────────────────────────────────────────────────────────────────

def print_report(results, mode="auto_vs_hand"):
    """Pretty-print validation results to stdout."""
    corpus = results.get("_corpus", {})
    drama_results = {k: v for k, v in results.items() if k != "_corpus"}

    title = "AUTO vs HAND" if mode == "auto_vs_hand" else "INTER-RATER RELIABILITY"
    print(f"\n{'='*60}")
    print(f"  {title}")
    print(f"{'='*60}")

    # Per-drama summary
    print(f"\n{'Drama':<28} {'Acc':>6} {'Kappa':>7}  Interpretation")
    print("  " + "─" * 56)
    for name, m in sorted(drama_results.items()):
        print(f"  {name[:26]:<26} {m['accuracy']:>6.1%} {m['kappa']:>7.3f}  "
              f"{m['kappa_interp']}")

    # Corpus aggregate
    print(f"\n  {'CORPUS TOTAL':<26} "
          f"{corpus.get('accuracy',0):>6.1%} "
          f"{corpus.get('kappa',0):>7.3f}  "
          f"{corpus.get('kappa_interp','')}")

    # Per-token breakdown
    print(f"\n{'─'*60}")
    print("  Per-token performance (corpus level):")
    print(f"  {'Token':<8} {'Name':<22} {'Prec':>6} {'Rec':>6} {'F1':>6}")
    print("  " + "─" * 52)
    token_names = {
        "M":"Misunderstanding","C":"Confession","B":"Breakup",
        "R":"Reunion","F":"FamilyConflict","S":"2ndLead",
        "T":"Twist","E":"Filler",
    }
    per_tok = corpus.get("per_token", {})
    for tok in TOKENS:
        if tok in per_tok:
            t = per_tok[tok]
            print(f"  {tok:<8} {token_names.get(tok,''):<22} "
                  f"{t['precision']:>6.1%} {t['recall']:>6.1%} "
                  f"{t['f1-score']:>6.1%}")

    # Confusion matrix
    print(f"\n{'─'*60}")
    print("  Confusion matrix (rows=true, cols=pred):")
    cm     = corpus.get("confusion_matrix", [])
    labels = corpus.get("cm_labels", [])
    if cm and labels:
        print("       " + " ".join(f"{l:>4}" for l in labels))
        for i, row in enumerate(cm):
            print(f"  {labels[i]:>4} " + " ".join(f"{v:>4}" for v in row))

    # Diffs for worst-performing drama
    if drama_results:
        worst = min(drama_results, key=lambda k: drama_results[k]["kappa"])
        w = drama_results[worst]
        print(f"\n{'─'*60}")
        print(f"  Worst agreement: {worst} (kappa={w['kappa']:.3f})")
        print(f"  Hand : {w['hand_sequence']}")
        print(f"  Auto : {w['auto_sequence']}")
        if w["diffs"]:
            print(f"  Disagreements:")
            for d in w["diffs"]:
                print(f"    Position W{d['position']}: hand={d['hand']} auto={d['auto']}")

    print(f"\n{'='*60}\n")

    # Publication guidance
    k = corpus.get("kappa", 0)
    print("  PUBLICATION GUIDANCE")
    if k >= 0.6:
        print(f"  ✓  Kappa={k:.3f} — substantial agreement.")
        print("     Your methodology section can claim the encoding scheme")
        print("     is reliable and reproducible.")
    elif k >= 0.4:
        print(f"  ~  Kappa={k:.3f} — moderate agreement.")
        print("     Consider refining token definitions for M/E ambiguity")
        print("     (the most commonly confused pair).")
    else:
        print(f"  ✗  Kappa={k:.3f} — token definitions need clarification.")
        print("     Review episodes where hand ≠ auto and tighten definitions.")


def save_report(results, path="validation_report.json"):
    """Save full metrics to JSON."""
    # Convert numpy types for JSON serialization
    def convert(obj):
        if isinstance(obj, np.integer): return int(obj)
        if isinstance(obj, np.floating): return float(obj)
        if isinstance(obj, np.ndarray):  return obj.tolist()
        return obj

    clean = json.loads(json.dumps(results, default=convert))
    with open(path, "w") as f:
        json.dump(clean, f, indent=2)
    print(f"Full report saved to {path}")


# ── CLI ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Validate narrative encodings")
    parser.add_argument("--auto",    type=str, default=None,
                        help="Auto-encoded JSON from encoder.py")
    parser.add_argument("--hand",    type=str, default=None,
                        help="Hand-labeled JSON (default: core.py DRAMAS_RAW)")
    parser.add_argument("--rater1",  type=str, default=None,
                        help="Inter-rater mode: first annotator JSON")
    parser.add_argument("--rater2",  type=str, default=None,
                        help="Inter-rater mode: second annotator JSON")
    parser.add_argument("--drama",   type=str, default=None,
                        help="Validate a single drama only")
    parser.add_argument("--out",     type=str, default="validation_report.json",
                        help="Output report path")
    args = parser.parse_args()

    # ── Inter-rater mode ──────────────────────────────────────────────────────
    if args.rater1 and args.rater2:
        with open(args.rater1) as f: r1 = json.load(f)
        with open(args.rater2) as f: r2 = json.load(f)
        if args.drama:
            r1 = {args.drama: r1[args.drama]}
            r2 = {args.drama: r2[args.drama]}
        results = inter_rater_reliability(r1, r2)
        print_report(results, mode="inter_rater")
        save_report(results, args.out)

    # ── Auto vs hand mode ─────────────────────────────────────────────────────
    elif args.auto:
        with open(args.auto) as f:
            auto = json.load(f)

        hand = None
        if args.hand:
            with open(args.hand) as f:
                hand = json.load(f)

        if args.drama:
            auto = {args.drama: auto[args.drama]}
            if hand:
                hand = {args.drama: hand[args.drama]}

        results = compare_all(auto, hand)
        print_report(results, mode="auto_vs_hand")
        save_report(results, args.out)

    else:
        parser.print_help()
        print("\nExamples:")
        print("  python validate.py --auto encoded.json")
        print("  python validate.py --auto encoded.json --hand my_labels.json")
        print("  python validate.py --rater1 alice.json --rater2 bob.json")
        print("  python validate.py --auto encoded.json --drama Goblin")