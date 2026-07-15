"""
smith_waterman.py
Local alignment of narrative sequences using Smith-Waterman algorithm.
Finds the best-scoring shared sub-arc between two dramas.
"""

import numpy as np
from collections import Counter


# ── Token system (same as main project) ──────────────────────────────────────

TOKEN_INFO = {
    "M": "Misunderstanding",
    "C": "Confession/Romance",
    "B": "Breakup",
    "R": "Reunion",
    "F": "Family conflict",
    "S": "2nd lead exits",
    "T": "Twist/Secret",
    "E": "Filler/Setup",
    "N": "Noble idiocy",      # Phase-1 additions
    "P": "Power imbalance",
    "J": "Jealousy",
    "D": "Death/Illness",
    "I": "Identity reveal",
    "G": "Growth arc",
}

# Substitution matrix — same logic as your BLOSUM-kDrama
# Positive: tokens that commonly substitute each other
# Negative: tokens that rarely co-occur in the same structural role
SCORE_MATRIX = {}
_raw = {
    ("M","M"): 2, ("M","C"):-1, ("M","B"):-1, ("M","R"):-1, ("M","F"): 1,
    ("M","S"):-1, ("M","T"):-1, ("M","E"):-1, ("M","N"): 1, ("M","J"): 1,
    ("M","P"): 1, ("M","D"):-1, ("M","I"):-1, ("M","G"):-1,
    ("C","C"): 2, ("C","B"):-1, ("C","R"): 1, ("C","F"):-1, ("C","S"):-1,
    ("C","T"):-1, ("C","E"):-1, ("C","N"):-1, ("C","J"):-1, ("C","P"):-1,
    ("C","D"):-1, ("C","I"):-1, ("C","G"): 1,
    ("B","B"): 2, ("B","R"):-1, ("B","F"):-1, ("B","S"):-1, ("B","T"): 1,
    ("B","E"):-1, ("B","N"): 1, ("B","J"):-1, ("B","P"):-1, ("B","D"):-1,
    ("B","I"):-1, ("B","G"):-1,
    ("R","R"): 2, ("R","F"):-1, ("R","S"):-1, ("R","T"):-1, ("R","E"):-1,
    ("R","N"):-1, ("R","J"):-1, ("R","P"):-1, ("R","D"):-1, ("R","I"):-1,
    ("R","G"): 1,
    ("F","F"): 2, ("F","S"):-1, ("F","T"):-1, ("F","E"):-1, ("F","N"):-1,
    ("F","J"):-1, ("F","P"): 1, ("F","D"):-1, ("F","I"):-1, ("F","G"):-1,
    ("S","S"): 2, ("S","T"):-1, ("S","E"):-1, ("S","N"): 1, ("S","J"): 1,
    ("S","P"):-1, ("S","D"):-1, ("S","I"):-1, ("S","G"):-1,
    ("T","T"): 2, ("T","E"):-1, ("T","N"):-1, ("T","J"):-1, ("T","P"):-1,
    ("T","D"): 1, ("T","I"): 1, ("T","G"):-1,
    ("E","E"): 2, ("E","N"):-1, ("E","J"):-1, ("E","P"):-1, ("E","D"):-1,
    ("E","I"):-1, ("E","G"):-1,
    ("N","N"): 2, ("N","J"):-1, ("N","P"):-1, ("N","D"): 1, ("N","I"):-1,
    ("N","G"):-1,
    ("P","P"): 2, ("P","J"): 1, ("P","D"):-1, ("P","I"): 1, ("P","G"):-1,
    ("J","J"): 2, ("J","D"):-1, ("J","I"):-1, ("J","G"):-1,
    ("D","D"): 2, ("D","I"):-1, ("D","G"):-1,
    ("I","I"): 2, ("I","G"):-1,
    ("G","G"): 2,
}
for (a, b), v in _raw.items():
    SCORE_MATRIX[(a, b)] = v
    SCORE_MATRIX[(b, a)] = v


def sub_score(a, b):
    return SCORE_MATRIX.get((a, b), -1)


# ── Core Smith-Waterman ───────────────────────────────────────────────────────

def smith_waterman(seq1, seq2, gap_open=-2, gap_extend=-0.5):
    """
    Local alignment of two narrative sequences.

    Key difference from Needleman-Wunsch:
      - Matrix initialized to 0 (not -inf)
      - Negative scores are floored to 0
      - Traceback starts at the global maximum cell, not bottom-right corner
      - Traceback stops when it hits a 0 cell

    Returns
    -------
    aligned1, aligned2 : str
        The locally aligned sub-sequences (may be shorter than inputs).
    score : float
        The alignment score of the best local sub-arc.
    start1, start2 : int
        0-based start positions in seq1, seq2 where the sub-arc begins.
    end1, end2 : int
        0-based end positions (exclusive) in seq1, seq2.
    H : np.ndarray
        Full DP score matrix (useful for visualization).
    """
    m, n = len(seq1), len(seq2)

    # Three matrices: match/mismatch (H), gap in seq2 (E), gap in seq1 (F)
    H = np.zeros((m + 1, n + 1))   # best score ending here
    E = np.zeros((m + 1, n + 1))   # gap open/extend in seq2 direction
    F = np.zeros((m + 1, n + 1))   # gap open/extend in seq1 direction

    # Track the global maximum for traceback start
    max_score = 0.0
    max_i, max_j = 0, 0

    for i in range(1, m + 1):
        for j in range(1, n + 1):
            s = sub_score(seq1[i - 1], seq2[j - 1])

            E[i][j] = max(H[i - 1][j] + gap_open,
                          E[i - 1][j] + gap_extend,
                          0)
            F[i][j] = max(H[i][j - 1] + gap_open,
                          F[i][j - 1] + gap_extend,
                          0)
            H[i][j] = max(H[i - 1][j - 1] + s,  # match/mismatch
                          E[i][j],                 # gap in seq2
                          F[i][j],                 # gap in seq1
                          0)                       # ← SW key: floor at 0

            if H[i][j] >= max_score:
                max_score = H[i][j]
                max_i, max_j = i, j

    # ── Traceback ────────────────────────────────────────────────────────────
    aligned1, aligned2 = [], []
    i, j = max_i, max_j
    end1, end2 = i, j  # exclusive end positions in original sequences

    while i > 0 and j > 0 and H[i][j] > 0:
        current = H[i][j]
        diag    = H[i - 1][j - 1]
        up      = E[i - 1][j]
        left    = F[i][j - 1]

        if current == diag + sub_score(seq1[i - 1], seq2[j - 1]):
            aligned1.append(seq1[i - 1])
            aligned2.append(seq2[j - 1])
            i -= 1; j -= 1
        elif current == up + gap_extend or current == H[i - 1][j] + gap_open:
            aligned1.append(seq1[i - 1])
            aligned2.append("-")
            i -= 1
        else:
            aligned1.append("-")
            aligned2.append(seq2[j - 1])
            j -= 1

    aligned1 = "".join(reversed(aligned1))
    aligned2 = "".join(reversed(aligned2))

    start1, start2 = i, j  # where the sub-arc begins (0-based, in original seq)

    return aligned1, aligned2, max_score, start1, start2, end1, end2, H


# ── Helpers ───────────────────────────────────────────────────────────────────

def normalize(seq, windows=10):
    """Compress a variable-length sequence into fixed-length windows."""
    n = len(seq)
    result = []
    for i in range(windows):
        start = int(i * n / windows)
        end   = int((i + 1) * n / windows)
        window = seq[start:end]
        non_e  = [t for t in window if t != "E"]
        result.append(Counter(non_e).most_common(1)[0][0] if non_e else "E")
    return "".join(result)


def identity(aligned1, aligned2):
    """Fraction of aligned positions that are identical (gaps excluded)."""
    matches = total = 0
    for a, b in zip(aligned1, aligned2):
        if a == "-" or b == "-":
            continue
        total += 1
        if a == b:
            matches += 1
    return matches / total if total > 0 else 0.0


def pretty_print(name1, name2, aligned1, aligned2,
                 score, start1, start2, end1, end2):
    """Print a readable alignment block, BLAST-style."""
    width = 60
    mid = "".join("|" if a == b and a != "-" else " "
                  for a, b in zip(aligned1, aligned2))
    ident = identity(aligned1, aligned2)

    print(f"\n{'='*65}")
    print(f"  Local alignment: {name1}  ↔  {name2}")
    print(f"  Score : {score:.1f}   Identity : {ident:.0%}   "
          f"Length : {len(aligned1)}")
    print(f"  {name1[:20]:<20} positions {start1+1}–{end1}")
    print(f"  {name2[:20]:<20} positions {start2+1}–{end2}")
    print(f"{'='*65}")
    for chunk in range(0, len(aligned1), width):
        a1_chunk = aligned1[chunk:chunk+width]
        md_chunk = mid[chunk:chunk+width]
        a2_chunk = aligned2[chunk:chunk+width]
        p1 = start1 + chunk + 1
        p2 = start2 + chunk + 1
        print(f"  {name1[:12]:<12} {p1:>3}  {a1_chunk}")
        print(f"  {'':12}      {md_chunk}")
        print(f"  {name2[:12]:<12} {p2:>3}  {a2_chunk}")
        print()


def all_pairs_local(dramas_dict, windows=10, gap_open=-2, gap_extend=-0.5,
                    min_score=4.0):
    """
    Run SW on every pair of dramas. Returns a sorted list of results.
    Useful for finding the strongest shared sub-arcs across a corpus.
    """
    normalized = {name: normalize(seq, windows)
                  for name, seq in dramas_dict.items()}
    names = list(normalized.keys())
    results = []

    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            n1, n2 = names[i], names[j]
            s1, s2 = normalized[n1], normalized[n2]
            a1, a2, score, st1, st2, en1, en2, _ = smith_waterman(
                s1, s2, gap_open, gap_extend
            )
            if score >= min_score:
                results.append({
                    "drama_1":  n1,
                    "drama_2":  n2,
                    "score":    score,
                    "identity": identity(a1, a2),
                    "sub_arc_1": a1,
                    "sub_arc_2": a2,
                    "start_1":  st1,
                    "end_1":    en1,
                    "start_2":  st2,
                    "end_2":    en2,
                })

    results.sort(key=lambda x: x["score"], reverse=True)
    return results


# ── Demo ──────────────────────────────────────────────────────────────────────

if __name__ == "__main__":

    DRAMAS = {
        "CrashLandingOnYou":     "MMMCFSMSTRFFCFBR",
        "Goblin":                "MMTMMMMFBRTTBRCR",
        "MyLoveFromTheStar":     "MMMFMMFCTMBSTFCTMTMR",
        "DescendantsOfTheSun":   "MBRFMFFCCFFEFBR",
        "BusinessProposal":      "MMMMTMCCMFBR",
        "ItsOkayNotOkay":        "MMEMMMMMMMCCTMFR",
        "Reply1988":             "EMEBMSMEMMSMECTCER",
    }

    # ── 1. Single pair alignment ──────────────────────────────────────────────
    print("\n── SINGLE PAIR: CrashLanding vs Goblin ─────────────────────────")
    s1 = normalize(DRAMAS["CrashLandingOnYou"],  windows=10)
    s2 = normalize(DRAMAS["Goblin"],             windows=10)
    a1, a2, score, st1, st2, en1, en2, H = smith_waterman(s1, s2)
    pretty_print("CrashLanding", "Goblin", a1, a2, score, st1, st2, en1, en2)

    # ── 2. Compare SW vs NW on the same pair ─────────────────────────────────
    print("\n── SW vs NW comparison ─────────────────────────────────────────")
    from core import needleman_wunsch  # reuse from your main file
    nw1, nw2, nw_score, *_ = needleman_wunsch(s1, s2)
    sw_id = identity(a1, a2)
    nw_id = identity(nw1, nw2)
    print(f"  NW (global) : score={nw_score:.1f}  identity={nw_id:.0%}  "
          f"length={len(nw1)}")
    print(f"  SW (local)  : score={score:.1f}  identity={sw_id:.0%}  "
          f"length={len(a1)}  (shared sub-arc only)")
    print(f"\n  SW finds the BEST sub-arc at positions {st1+1}–{en1} / "
          f"{st2+1}–{en2}")
    print(f"  Sub-arc 1: {a1}")
    print(f"  Sub-arc 2: {a2}")

    # ── 3. All-pairs scan ────────────────────────────────────────────────────
    print("\n── ALL-PAIRS LOCAL ALIGNMENT (top 5 shared sub-arcs) ───────────")
    results = all_pairs_local(DRAMAS, windows=10, min_score=4.0)
    for r in results[:5]:
        print(f"  {r['drama_1'][:22]:<22} ↔ {r['drama_2'][:22]:<22} "
              f"score={r['score']:.1f}  id={r['identity']:.0%}  "
              f"arc={r['sub_arc_1']} / {r['sub_arc_2']}")

    # ── 4. DP matrix snapshot ────────────────────────────────────────────────
    print("\n── DP MATRIX (CrashLanding vs Goblin, first 6×6) ───────────────")
    print("     " + "  ".join(f"{c:>4}" for c in [""] + list(s2[:6])))
    for i, row_label in enumerate([""] + list(s1[:6])):
        row = [f"{H[i][j]:>4.1f}" for j in range(7)]
        print(f"  {row_label:>1} " + "  ".join(row))
    print("\n  (zeros = local alignment restarted here — no global penalty)")