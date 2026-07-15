"""
pam_matrix.py
Learns a substitution scoring matrix from aligned narrative sequences,
analogous to PAM matrices in protein bioinformatics.

Pipeline
--------
1. Seed with hand-coded matrix
2. Run MSA  →  get aligned columns
3. Count observed substitutions
4. Compute background frequencies
5. Compute log-odds scores
6. Replace matrix, re-run MSA
7. Repeat until convergence
"""

import numpy as np
from collections import Counter, defaultdict
from math import log2
import json


# ── Token alphabet ────────────────────────────────────────────────────────────

TOKENS = ["M", "C", "B", "R", "F", "S", "T", "E"]


# ── Seed matrix (hand-coded, used only for iteration 1) ──────────────────────

SEED_MATRIX = {}
_raw = {
    ("M","M"):2, ("M","C"):-1,("M","B"):-1,("M","R"):-1,("M","F"): 1,
    ("M","S"):-1,("M","T"):-1,("M","E"):-1,
    ("C","C"):2, ("C","B"):-1,("C","R"): 1,("C","F"):-1,("C","S"):-1,
    ("C","T"):-1,("C","E"):-1,
    ("B","B"):2, ("B","R"):-1,("B","F"):-1,("B","S"):-1,("B","T"): 1,
    ("B","E"):-1,
    ("R","R"):2, ("R","F"):-1,("R","S"):-1,("R","T"):-1,("R","E"):-1,
    ("F","F"):2, ("F","S"):-1,("F","T"):-1,("F","E"):-1,
    ("S","S"):2, ("S","T"):-1,("S","E"):-1,
    ("T","T"):2, ("T","E"):-1,
    ("E","E"):2,
}
for (a, b), v in _raw.items():
    SEED_MATRIX[(a, b)] = v
    SEED_MATRIX[(b, a)] = v


# ── Step 1: Count substitutions from an MSA ───────────────────────────────────

def count_substitutions(aligned_seqs, pseudocount=0.5):
    """
    Scan every column of an MSA.
    For each pair of sequences at that column, record what token is
    aligned to what — these are the observed substitutions.

    Gap columns are skipped entirely (same as PAM methodology).

    Parameters
    ----------
    aligned_seqs : list of str
        The aligned sequences (all same length, gaps as '-').
    pseudocount : float
        Added to every cell to avoid log(0). Laplace smoothing.

    Returns
    -------
    counts : dict  {(tok_i, tok_j): float}
        Symmetric observed count matrix.
    background : dict  {tok: float}
        Background frequency of each token (from ungapped columns).
    """
    counts = defaultdict(float)
    token_totals = Counter()

    aln_len = len(aligned_seqs[0])
    n_seqs  = len(aligned_seqs)

    for pos in range(aln_len):
        col = [seq[pos] for seq in aligned_seqs]

        # Skip columns that are majority gaps
        non_gap = [t for t in col if t != "-"]
        if len(non_gap) < 2:
            continue

        # Count every pair in this column
        for i in range(len(non_gap)):
            for j in range(i + 1, len(non_gap)):
                a, b = non_gap[i], non_gap[j]
                counts[(a, b)] += 1
                counts[(b, a)] += 1     # symmetric

            token_totals[non_gap[i]] += 1

    # Apply pseudocount (Laplace smoothing)
    for a in TOKENS:
        for b in TOKENS:
            counts[(a, b)] += pseudocount

    # Background frequency: fraction of each token in aligned columns
    total_tokens = sum(token_totals.values())
    background = {}
    for tok in TOKENS:
        background[tok] = (token_totals[tok] + pseudocount) / (
            total_tokens + pseudocount * len(TOKENS)
        )

    return dict(counts), background


# ── Step 2: Compute log-odds scoring matrix ───────────────────────────────────

def log_odds_matrix(counts, background, scale=2.0):
    """
    Convert observed substitution counts to log-odds scores.

    Score(a, b) = scale * log2( P(a,b) / (P(a) * P(b)) )

    - Positive score: a and b appear together MORE than expected by chance
      → they are structurally interchangeable (good substitution)
    - Negative score: a and b appear together LESS than expected
      → they occupy structurally different roles

    This is exactly the PAM/BLOSUM logic, applied to plot tokens.

    Parameters
    ----------
    counts : dict
        From count_substitutions().
    background : dict
        Background frequencies from count_substitutions().
    scale : float
        Multiplier before rounding. 2.0 gives half-bit units (like BLOSUM).

    Returns
    -------
    matrix : dict  {(tok_i, tok_j): float}
        Scoring matrix, rounded to 1 decimal place.
    """
    # Normalize counts to get joint probabilities P(a, b)
    total_pairs = sum(counts.values())
    joint = {pair: cnt / total_pairs for pair, cnt in counts.items()}

    matrix = {}
    for a in TOKENS:
        for b in TOKENS:
            p_ab    = joint.get((a, b), 1e-9)
            p_a     = background.get(a, 1e-9)
            p_b     = background.get(b, 1e-9)
            expected = p_a * p_b
            if expected > 0 and p_ab > 0:
                score = scale * log2(p_ab / expected)
            else:
                score = -4.0   # floor for unseen pairs
            matrix[(a, b)] = round(score, 1)

    return matrix


# ── Step 3: Convergence check ─────────────────────────────────────────────────

def matrix_distance(mat_a, mat_b):
    """
    Mean absolute difference between two scoring matrices.
    Used to decide whether to keep iterating.
    """
    diffs = []
    for a in TOKENS:
        for b in TOKENS:
            diffs.append(abs(mat_a.get((a,b), 0) - mat_b.get((a,b), 0)))
    return sum(diffs) / len(diffs)


# ── Step 4: Full iterative learning loop ─────────────────────────────────────

def learn_matrix(dramas_dict, n_iterations=5, tol=0.05,
                 windows=10, gap_open=-2, gap_extend=-0.5,
                 pseudocount=0.5, scale=2.0, verbose=True):
    """
    Iteratively learn a substitution matrix from the drama corpus.

    Each iteration:
      - Uses current matrix to run MSA
      - Counts substitutions from the resulting alignment
      - Computes new log-odds matrix
      - Checks convergence

    Parameters
    ----------
    dramas_dict : dict  {name: raw_sequence}
    n_iterations : int  Max iterations.
    tol : float         Stop if mean matrix change < tol.
    verbose : bool      Print progress each iteration.

    Returns
    -------
    learned_matrix : dict
    history : list of dicts with per-iteration diagnostics
    """
    # Import here to avoid circular dependency with app.py
    from core import needleman_wunsch, normalize, neighbor_joining, progressive_msa

    def align_all(matrix):
        """Run full MSA pipeline with a given scoring matrix."""
        # Monkey-patch the global sub_score used inside needleman_wunsch
        import core
        _orig = core.BLOSUM_KDRAMA_FULL.copy()
        core.BLOSUM_KDRAMA_FULL.update(matrix)

        dramas = {name: normalize(seq, windows)
                  for name, seq in dramas_dict.items()}
        names  = list(dramas.keys())
        seqs   = list(dramas.values())
        N      = len(names)

        score_matrix = np.zeros((N, N))
        for i in range(N):
            for j in range(i + 1, N):
                _, _, sc, *_ = needleman_wunsch(seqs[i], seqs[j],
                                                gap_open, gap_extend)
                score_matrix[i][j] = sc
                score_matrix[j][i] = sc
            _, _, sc, *_ = needleman_wunsch(seqs[i], seqs[i],
                                            gap_open, gap_extend)
            score_matrix[i][i] = sc

        dist = np.zeros((N, N))
        for i in range(N):
            for j in range(N):
                mx = max(score_matrix[i][i], score_matrix[j][j])
                dist[i][j] = 1 - (score_matrix[i][j] / mx) if mx > 0 else 1.0

        merges = neighbor_joining(dist, names)
        _, aligned_seqs = progressive_msa(dramas, merges)

        # Restore original matrix
        core.BLOSUM_KDRAMA_FULL.clear()
        core.BLOSUM_KDRAMA_FULL.update(_orig)

        return aligned_seqs

    current_matrix = SEED_MATRIX.copy()
    history = []

    for iteration in range(1, n_iterations + 1):
        if verbose:
            print(f"\n── Iteration {iteration} ────────────────────────────")

        # Run MSA with current matrix
        aligned_seqs = align_all(current_matrix)

        # Count substitutions from this alignment
        counts, background = count_substitutions(aligned_seqs, pseudocount)

        # Compute new log-odds matrix
        new_matrix = log_odds_matrix(counts, background, scale)

        # Convergence check
        delta = matrix_distance(current_matrix, new_matrix)

        if verbose:
            print(f"  Aligned length : {len(aligned_seqs[0])} positions")
            print(f"  Matrix delta   : {delta:.4f}")
            _print_matrix_diff(current_matrix, new_matrix)

        history.append({
            "iteration":  iteration,
            "delta":      delta,
            "matrix":     new_matrix.copy(),
            "background": background.copy(),
        })

        current_matrix = new_matrix

        if delta < tol:
            if verbose:
                print(f"\n  ✓ Converged at iteration {iteration} "
                      f"(delta {delta:.4f} < tol {tol})")
            break
    else:
        if verbose:
            print(f"\n  ⚠ Reached max iterations ({n_iterations}) "
                  f"without convergence (final delta {delta:.4f})")

    return current_matrix, history


# ── Utilities ─────────────────────────────────────────────────────────────────

def _print_matrix_diff(old, new):
    """Print which pairs changed most between iterations."""
    changes = []
    for a in TOKENS:
        for b in TOKENS:
            if b < a: continue
            diff = new.get((a,b),0) - old.get((a,b),0)
            if abs(diff) > 0.3:
                changes.append((abs(diff), a, b, old.get((a,b),0), new.get((a,b),0)))
    changes.sort(reverse=True)
    for _, a, b, old_v, new_v in changes[:8]:
        arrow = "↑" if new_v > old_v else "↓"
        print(f"    {a}↔{b}  {old_v:+.1f} → {new_v:+.1f}  {arrow}")


def print_matrix(matrix, title="Scoring matrix"):
    """Pretty-print the full 8×8 matrix."""
    print(f"\n{title}")
    print("    " + "  ".join(f"{t:>5}" for t in TOKENS))
    print("   " + "──────"*len(TOKENS))
    for a in TOKENS:
        row = "  ".join(f"{matrix.get((a,b),0):>5.1f}" for b in TOKENS)
        print(f"  {a} │ {row}")


def save_matrix(matrix, background, path="learned_matrix.json"):
    """Save matrix and background frequencies to JSON."""
    data = {
        "matrix":     {f"{a},{b}": v for (a,b),v in matrix.items()},
        "background": background,
        "tokens":     TOKENS,
    }
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"Saved to {path}")


def load_matrix(path="learned_matrix.json"):
    """Load a previously saved matrix."""
    with open(path) as f:
        data = json.load(f)
    matrix = {tuple(k.split(",")): v for k,v in data["matrix"].items()}
    return matrix, data["background"]


def compare_matrices(seed, learned):
    """
    Side-by-side comparison: which pairs changed sign or magnitude?
    Useful for understanding what the corpus taught us vs. our intuition.
    """
    print("\n── Seed vs Learned — notable changes ───────────────────────────")
    print(f"  {'Pair':<6} {'Seed':>6} {'Learned':>8} {'Change':>8}  Interpretation")
    print("  " + "─"*62)
    rows = []
    for a in TOKENS:
        for b in TOKENS:
            if b < a: continue
            s = seed.get((a,b), 0)
            l = learned.get((a,b), 0)
            rows.append((abs(l-s), a, b, s, l))
    rows.sort(reverse=True)
    for _, a, b, s, l in rows[:12]:
        delta = l - s
        sign_flip = "(sign flip!)" if s * l < 0 else ""
        interp = _interpret_change(a, b, s, l)
        print(f"  {a}↔{b:<4} {s:>6.1f} {l:>8.1f} {delta:>+8.1f}  {interp} {sign_flip}")


def _interpret_change(a, b, old, new):
    names = {
        "M":"Misunderstanding", "C":"Confession", "B":"Breakup",
        "R":"Reunion",          "F":"FamilyConflict", "S":"2ndLead",
        "T":"Twist",            "E":"Filler",
    }
    na, nb = names.get(a,a), names.get(b,b)
    if abs(new) > abs(old) and new > 0:
        return f"{na} & {nb} co-occur MORE than expected"
    elif abs(new) > abs(old) and new < 0:
        return f"{na} & {nb} rarely appear in same role"
    elif abs(new) < abs(old):
        return f"weaker signal than intuition suggested"
    return ""


# ── Standalone test (no MSA needed) ──────────────────────────────────────────

def _test_without_msa():
    """
    Test count_substitutions and log_odds_matrix using a fake
    hand-aligned corpus, so we can verify the math without running
    the full MSA pipeline.
    """
    print("── Testing substitution counting ────────────────────────────────")

    # Fake aligned MSA (as if MSA had already been run)
    fake_alignment = [
        "MMMCFSBR",
        "MMMC-SBR",
        "MMMCFSBR",
        "MMTCFSBR",
        "MMMCFMBR",
    ]

    counts, bg = count_substitutions(fake_alignment, pseudocount=0.1)

    print("\n  Background frequencies:")
    for tok in TOKENS:
        print(f"    {tok}: {bg.get(tok,0):.3f}")

    learned = log_odds_matrix(counts, bg, scale=2.0)

    print_matrix(SEED_MATRIX,  "\n  Seed matrix (hand-coded):")
    print_matrix(learned,       "\n  Learned matrix (from fake alignment):")
    compare_matrices(SEED_MATRIX, learned)

    # Verify symmetry
    asymmetric = [(a,b) for a in TOKENS for b in TOKENS
                  if abs(learned.get((a,b),0) - learned.get((b,a),0)) > 0.01]
    print(f"\n  Symmetry check: {'✓ symmetric' if not asymmetric else f'✗ {asymmetric}'}")

    # Verify diagonal dominance (match > mismatch on average)
    diag_mean   = np.mean([learned[(t,t)] for t in TOKENS])
    offdiag_mean= np.mean([learned[(a,b)] for a in TOKENS for b in TOKENS if a!=b])
    print(f"  Diagonal mean : {diag_mean:.2f}  (should be > off-diagonal)")
    print(f"  Off-diag mean : {offdiag_mean:.2f}")
    assert diag_mean > offdiag_mean, "Diagonal should dominate!"
    print("  ✓ Diagonal dominance confirmed\n")

    save_matrix(learned, bg, "/tmp/test_matrix.json")
    loaded, loaded_bg = load_matrix("/tmp/test_matrix.json")
    print(f"  Save/load: ✓  ({len(loaded)} entries)")

    return learned, bg


if __name__ == "__main__":
    learned, bg = _test_without_msa()

    print("\n── How to use with your full pipeline ───────────────────────────")
    print("""
  from pam_matrix import learn_matrix, save_matrix, compare_matrices, SEED_MATRIX

  # Run the iterative learning loop (needs app.py in same directory)
  learned_matrix, history = learn_matrix(
      dramas_dict,        # your {name: sequence} dict
      n_iterations=5,
      tol=0.05,
      verbose=True,
  )

  # Inspect what changed
  compare_matrices(SEED_MATRIX, learned_matrix)

  # Save for reuse
  save_matrix(learned_matrix, history[-1]['background'], 'kdrama_matrix.json')

  # Convergence plot — delta per iteration
  deltas = [h['delta'] for h in history]
  print('Deltas:', deltas)
    """)