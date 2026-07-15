"""
motif_finder.py — Recurring narrative motif detection

Finds sub-sequences (plot-beat patterns) that appear significantly more
often than expected by chance across the drama corpus — the narrative
equivalent of PROSITE patterns in protein bioinformatics.

Two detection approaches:
  1. Exact k-mer counting    — fixed-length windows, fast, interpretable
  2. Gapped motif search     — allows wildcards (like PROSITE PS patterns)

Significance testing:
  - Background model: multinomial over observed token frequencies
  - z-score against 1000 random shuffles of the corpus

Usage
-----
    python motif_finder.py                     # find all significant motifs
    python motif_finder.py --k 3               # only trigrams
    python motif_finder.py --min-support 0.4   # appear in ≥40% of dramas
    python motif_finder.py --top 20            # show top 20 motifs
    python motif_finder.py --encoded encoded.json
"""

import json
import argparse
import random
import itertools
from collections import Counter, defaultdict

import numpy as np
from scipy.stats import norm as scipy_norm

from core import TOKENS, TOKEN_NAMES, DRAMAS_RAW, run_pipeline, normalize


# ── K-mer motif counting ──────────────────────────────────────────────────────

def extract_kmers(seq, k, step=1):
    """Extract all k-mers from a sequence (no gaps)."""
    clean = seq.replace("-", "")
    return [clean[i:i+k] for i in range(0, len(clean) - k + 1, step)]


def count_corpus_kmers(sequences, k):
    """
    Count how many dramas contain each k-mer (support count),
    and the total occurrences across the corpus.

    Returns
    -------
    support  : Counter  {kmer: number_of_dramas_containing_it}
    total    : Counter  {kmer: total_occurrences_across_corpus}
    """
    support = Counter()
    total   = Counter()

    for seq in sequences:
        kmers_in_seq = set(extract_kmers(seq, k))
        for km in kmers_in_seq:
            support[km] += 1
        for km in extract_kmers(seq, k):
            total[km] += 1

    return support, total


# ── Background model ──────────────────────────────────────────────────────────

def background_frequency(sequences, k):
    """
    Expected frequency of each k-mer under the null model:
    tokens are drawn independently from the corpus marginal distribution.

    P(kmer) = P(t1) × P(t2) × ... × P(tk)
    """
    all_toks = "".join(s.replace("-","") for s in sequences)
    n        = len(all_toks)
    tok_freq = {t: all_toks.count(t) / n for t in TOKENS}

    bg = {}
    for kmer in set(
        km for seq in sequences for km in extract_kmers(seq, k)
    ):
        prob = 1.0
        for tok in kmer:
            prob *= tok_freq.get(tok, 0)
        bg[kmer] = prob

    return bg, tok_freq


# ── Significance via shuffling ────────────────────────────────────────────────

def shuffle_corpus(sequences, n_shuffles=1000, seed=42):
    """
    Generate null distributions by shuffling each sequence independently.
    Preserves per-drama token frequencies but destroys positional structure.
    """
    rng = random.Random(seed)
    shuffled_corpora = []
    for _ in range(n_shuffles):
        shuffled = []
        for seq in sequences:
            clean = list(seq.replace("-", ""))
            rng.shuffle(clean)
            shuffled.append("".join(clean))
        shuffled_corpora.append(shuffled)
    return shuffled_corpora


def compute_zscore(observed_support, null_supports):
    """
    z = (observed - mean_null) / std_null
    Measures how much more frequent the motif is than under randomness.
    """
    null_arr = np.array(null_supports)
    mean_null = null_arr.mean()
    std_null  = null_arr.std()
    if std_null < 1e-9:
        return 0.0, 1.0
    z    = (observed_support - mean_null) / std_null
    pval = float(2 * (1 - scipy_norm.cdf(abs(z))))   # two-tailed
    return round(float(z), 3), round(pval, 4)


# ── Gapped motif search ───────────────────────────────────────────────────────

def find_gapped_motifs(sequences, k=3, gap_char=".", min_support_frac=0.3):
    """
    Find motifs of length k that allow one wildcard position.
    Pattern format: "M.C" means M, (any token), C.

    This is analogous to PROSITE patterns like [ST]-x-[RK].

    Returns list of (pattern, support_count, support_fraction).
    """
    n        = len(sequences)
    min_supp = int(min_support_frac * n)
    results  = []

    for gap_pos in range(k):
        # Generate all exact (k-1)-length patterns for the non-gap positions
        non_gap_positions = [i for i in range(k) if i != gap_pos]

        # Extract anchored windows
        pattern_support = defaultdict(set)
        for drama_idx, seq in enumerate(sequences):
            clean = seq.replace("-", "")
            for i in range(len(clean) - k + 1):
                window  = clean[i:i+k]
                pattern = "".join(
                    window[j] if j in non_gap_positions else gap_char
                    for j in range(k)
                )
                pattern_support[pattern].add(drama_idx)

        for pattern, drama_set in pattern_support.items():
            supp = len(drama_set)
            if supp >= min_supp:
                results.append({
                    "pattern":          pattern,
                    "support":          supp,
                    "support_fraction": round(supp / n, 3),
                    "gap_position":     gap_pos,
                    "type":             "gapped",
                })

    # Deduplicate (same pattern from different gap_pos passes)
    seen     = set()
    deduped  = []
    for r in sorted(results, key=lambda x: -x["support"]):
        if r["pattern"] not in seen:
            seen.add(r["pattern"])
            deduped.append(r)

    return deduped


# ── Full motif analysis ───────────────────────────────────────────────────────

def find_motifs(dramas_raw=None, k_range=(2, 4), min_support_frac=0.3,
                n_shuffles=500, alpha=0.05, include_gapped=True, top_n=20):
    """
    Full motif detection pipeline.

    Parameters
    ----------
    dramas_raw        : dict    {name: raw_sequence}
    k_range           : tuple   (min_k, max_k) for exact k-mer search
    min_support_frac  : float   Minimum fraction of dramas containing motif
    n_shuffles        : int     Shuffle iterations for null distribution
    alpha             : float   Significance threshold (after Bonferroni)
    include_gapped    : bool    Also run gapped motif search
    top_n             : int     Return this many top motifs per k

    Returns
    -------
    dict  {k: [motif_dicts], 'gapped': [motif_dicts], 'summary': str}
    """
    dramas_raw = dramas_raw or DRAMAS_RAW
    result     = run_pipeline(dramas_raw, windows=10)
    names      = result["names"]
    aligned    = result["aligned"]
    sequences  = [s.replace("-","") for s in aligned]
    N          = len(sequences)
    min_supp   = max(2, int(min_support_frac * N))

    print(f"Corpus: {N} dramas  |  min_support={min_supp} ({min_support_frac:.0%})")

    all_results = {}

    for k in range(k_range[0], k_range[1] + 1):
        print(f"\nSearching {k}-mers...")
        support, total = count_corpus_kmers(sequences, k)
        bg, tok_freq   = background_frequency(sequences, k)

        # Filter to minimum support
        candidates = {km: cnt for km, cnt in support.items()
                      if cnt >= min_supp}
        print(f"  Candidates (support≥{min_supp}): {len(candidates)}")

        if not candidates:
            all_results[k] = []
            continue

        # Shuffle null distributions
        print(f"  Computing null distribution ({n_shuffles} shuffles)...")
        shuffled_corpora = shuffle_corpus(sequences, n_shuffles)
        null_supports    = defaultdict(list)
        for corpus in shuffled_corpora:
            sh_support, _ = count_corpus_kmers(corpus, k)
            for km in candidates:
                null_supports[km].append(sh_support.get(km, 0))

        # Bonferroni correction
        n_tests         = len(candidates)
        alpha_corrected = alpha / n_tests if n_tests > 0 else alpha

        motifs = []
        for km, obs_supp in candidates.items():
            z, pval = compute_zscore(obs_supp, null_supports[km])
            expected_bg = bg.get(km, 0) * sum(
                max(0, len(s) - k + 1) for s in sequences
            )
            enrichment = (total[km] / expected_bg) if expected_bg > 0 else 0

            if pval < alpha_corrected:
                # Which dramas contain this motif?
                containing = [names[i] for i, seq in enumerate(sequences)
                              if km in seq]
                motifs.append({
                    "motif":            km,
                    "k":                k,
                    "support":          obs_supp,
                    "support_fraction": round(obs_supp / N, 3),
                    "total_occ":        total[km],
                    "z_score":          z,
                    "p_value":          pval,
                    "p_corrected":      round(pval * n_tests, 4),
                    "enrichment":       round(float(enrichment), 2),
                    "containing_dramas": containing,
                    "interpretation":   _interpret_motif(km),
                    "type":             "exact",
                })

        motifs.sort(key=lambda x: -x["z_score"])
        all_results[k] = motifs[:top_n]
        print(f"  Significant motifs (Bonferroni α={alpha_corrected:.4f}): "
              f"{len(motifs)}")

    # Gapped motifs
    if include_gapped:
        print(f"\nSearching gapped motifs...")
        gapped = find_gapped_motifs(sequences, k=3,
                                    min_support_frac=min_support_frac)
        # Annotate with containing dramas
        for g in gapped:
            pat = g["pattern"]
            containing = []
            for i, seq in enumerate(sequences):
                # Check if sequence matches gapped pattern
                clean = seq.replace("-","")
                matched = False
                for j in range(len(clean) - len(pat) + 1):
                    window = clean[j:j+len(pat)]
                    if all(p == "." or p == w
                           for p, w in zip(pat, window)):
                        matched = True
                        break
                if matched:
                    containing.append(names[i])
            g["containing_dramas"] = containing
            g["interpretation"]    = _interpret_gapped_motif(pat)
        all_results["gapped"] = gapped[:top_n]
        print(f"  Gapped patterns found: {len(gapped)}")

    all_results["summary"] = _summarize(all_results, k_range, include_gapped)
    return all_results


# ── Interpretation helpers ────────────────────────────────────────────────────

def _interpret_motif(kmer):
    """Convert a k-mer into a human-readable narrative description."""
    names = {
        "M": "Misunderstanding", "C": "Confession", "B": "Breakup",
        "R": "Reunion",          "F": "FamilyConflict", "S": "2ndLead",
        "T": "Twist",            "E": "Filler",
    }
    parts = " → ".join(names.get(t, t) for t in kmer)

    # Known named patterns
    known = {
        "MM":  "Sustained misunderstanding chain",
        "CB":  "Confession immediately followed by Breakup (noble idiocy trigger)",
        "BR":  "Classic Breakup-Reunion cycle",
        "CBR": "Full noble idiocy arc: Confess → Break → Reunite",
        "MC":  "Misunderstanding resolved by Confession",
        "MF":  "Misunderstanding rooted in Family conflict",
        "MMM": "Triple misunderstanding — high-tension setup phase",
        "MMC": "Standard K-drama setup: two misunderstandings then confession",
        "BCR": "Post-breakup classic: Breakup → Confession → Reunion",
    }
    label = known.get(kmer, "")
    return f"{parts}" + (f"  [{label}]" if label else "")


def _interpret_gapped_motif(pattern):
    """Interpret a gapped pattern like M.C."""
    names = {
        "M":"Misunderstanding","C":"Confession","B":"Breakup",
        "R":"Reunion","F":"FamilyConflict","S":"2ndLead","T":"Twist","E":"Filler",
    }
    parts = " → ".join(
        names.get(p, "(any)") if p != "." else "any beat"
        for p in pattern
    )
    return parts


def _summarize(results, k_range, include_gapped):
    lines = []
    total_sig = sum(
        len(results.get(k, [])) for k in range(k_range[0], k_range[1]+1)
    )
    lines.append(f"Total significant exact motifs: {total_sig}")
    if include_gapped:
        lines.append(f"Gapped patterns found: {len(results.get('gapped', []))}")
    return "\n".join(lines)


# ── Print report ──────────────────────────────────────────────────────────────

def print_report(results, k_range=(2, 4)):
    print(f"\n{'='*65}")
    print(f"  NARRATIVE MOTIF REPORT")
    print(f"{'='*65}")

    for k in range(k_range[0], k_range[1] + 1):
        motifs = results.get(k, [])
        print(f"\n  {k}-MER MOTIFS  ({len(motifs)} significant)")
        if not motifs:
            print("    (none — try lowering --min-support)")
            continue
        print(f"  {'Motif':<8} {'Support':>8} {'Frac':>6} {'Z':>7} "
              f"{'p-corr':>8}  Interpretation")
        print("  " + "─" * 62)
        for m in motifs:
            print(
                f"  {m['motif']:<8} {m['support']:>8} "
                f"{m['support_fraction']:>6.0%} {m['z_score']:>7.2f} "
                f"{m['p_corrected']:>8.4f}  {m['interpretation'][:45]}"
            )

    gapped = results.get("gapped", [])
    if gapped:
        print(f"\n  GAPPED MOTIFS (k=3, one wildcard position)")
        print(f"  {'Pattern':<10} {'Support':>8} {'Frac':>6}  Dramas")
        print("  " + "─" * 60)
        for g in gapped[:10]:
            dramas_str = ", ".join(g["containing_dramas"][:3])
            if len(g["containing_dramas"]) > 3:
                dramas_str += f" +{len(g['containing_dramas'])-3} more"
            print(f"  {g['pattern']:<10} {g['support']:>8} "
                  f"{g['support_fraction']:>6.0%}  {dramas_str}")

    print(f"\n  {results.get('summary','')}")
    print()


# ── CLI ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Narrative motif finder")
    parser.add_argument("--encoded",     type=str,   default=None)
    parser.add_argument("--k",           type=int,   default=None,
                        help="Single k value (default: 2,3,4)")
    parser.add_argument("--min-support", type=float, default=0.30,
                        help="Min fraction of dramas (default: 0.30)")
    parser.add_argument("--shuffles",    type=int,   default=500)
    parser.add_argument("--top",         type=int,   default=20)
    parser.add_argument("--no-gapped",   action="store_true")
    parser.add_argument("--out",         type=str,   default="motifs.json")
    args = parser.parse_args()

    dramas = DRAMAS_RAW
    if args.encoded:
        with open(args.encoded) as f:
            dramas = {k: v for k, v in json.load(f).items() if v}

    k_range = (args.k, args.k) if args.k else (2, 4)

    results = find_motifs(
        dramas_raw=dramas,
        k_range=k_range,
        min_support_frac=args.min_support,
        n_shuffles=args.shuffles,
        include_gapped=not args.no_gapped,
        top_n=args.top,
    )
    print_report(results, k_range)

    # Save (convert sets to lists for JSON)
    with open(args.out, "w") as f:
        json.dump(results, f, indent=2, default=str)
    print(f"Report saved to {args.out}")