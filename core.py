"""
core.py — NarrAlign algorithm core
All bioinformatics algorithms ported from the original K-drama notebook.

Public API
----------
TOKENS              : list of valid token characters
TOKEN_NAMES         : dict mapping token -> human-readable name
BLOSUM_KDRAMA_FULL  : substitution scoring matrix (dict)
DRAMAS_RAW          : built-in dataset of 20 K-dramas
RATINGS             : MDL viewer ratings for the 20 dramas

normalize(seq, windows)             -> str
sub_score(a, b)                     -> float
needleman_wunsch(seq1, seq2, ...)   -> (a1, a2, score, M, X, Y)
align_profiles(p1, p2, ...)         -> list[str]
neighbor_joining(dist_matrix, names)-> list[tuple]
progressive_msa(dramas_dict, merges)-> (aligned_names, aligned_seqs)
build_distance_matrix(dramas_dict)  -> (score_matrix, distance_matrix)
run_pipeline(dramas_dict, ...)      -> dict
conservation(aligned_seqs)         -> (raw, dominant, corrected, background, col_counts)
"""

import numpy as np
from collections import Counter


# ── Token alphabet ────────────────────────────────────────────────────────────

TOKENS = ["M", "C", "B", "R", "F", "S", "T", "E"]

TOKEN_NAMES = {
    "M": "Misunderstanding",
    "C": "Confession/Romance",
    "B": "Breakup",
    "R": "Reunion",
    "F": "Family conflict",
    "S": "2nd lead exits",
    "T": "Twist/Secret",
    "E": "Filler/Setup",
}


# ── Substitution matrix (from notebook: "BLOSUM-kDrama") ─────────────────────
# Semantically informed: M↔F=+1 (both conflict), C↔R=+1 (both romantic),
# B↔T=+1 (both loss/separation). match=+2, unrelated mismatch=-1.

BLOSUM_KDRAMA_FULL = {}
_RAW_SCORES = {
    ("M", "M"): 2,  ("M", "C"): -1, ("M", "B"): -1, ("M", "R"): -1,
    ("M", "F"): 1,  ("M", "S"): -1, ("M", "T"): -1, ("M", "E"): -1,
    ("C", "C"): 2,  ("C", "B"): -1, ("C", "R"):  1, ("C", "F"): -1,
    ("C", "S"): -1, ("C", "T"): -1, ("C", "E"): -1,
    ("B", "B"): 2,  ("B", "R"): -1, ("B", "F"): -1, ("B", "S"): -1,
    ("B", "T"):  1, ("B", "E"): -1,
    ("R", "R"): 2,  ("R", "F"): -1, ("R", "S"): -1, ("R", "T"): -1,
    ("R", "E"): -1,
    ("F", "F"): 2,  ("F", "S"): -1, ("F", "T"): -1, ("F", "E"): -1,
    ("S", "S"): 2,  ("S", "T"): -1, ("S", "E"): -1,
    ("T", "T"): 2,  ("T", "E"): -1,
    ("E", "E"): 2,
}
for (_a, _b), _v in _RAW_SCORES.items():
    BLOSUM_KDRAMA_FULL[(_a, _b)] = _v
    BLOSUM_KDRAMA_FULL[(_b, _a)] = _v


# ── Built-in dataset (from notebook) ─────────────────────────────────────────

DRAMAS_RAW = {
    "CrashLandingOnYou":     "MMMCFSMSTRFFCFBR",
    "Goblin":                "MMTMMMMFBRTTBRCR",
    "MyLoveFromTheStar":     "MMMFMMFCTMBSTFCTMTMR",
    "DescendantsOfTheSun":   "MBRFMFFCCFFEFBR",
    "BusinessProposal":      "MMMMTMCCMFBR",
    "HometownChaChaCha":     "MEMMMSSMCCEMTBRC",
    "WhatWrongSecretaryKim": "MMMMSMMCMETMETMCC",
    "StrongGirlBongSoon":    "MSMFMSMCFCFFFFMTFC",
    "ItsOkayNotOkay":        "MMEMMMMMMMCCTMFR",
    "Reply1988":             "EMEBMSMEMMSMECTCER",
    "SecretGarden":          "MMTMMMFMMFFCFFBRRCET",
    "IHearYourVoice":        "MMFMMFBRMTCFTFFMFC",
    "Pinocchio":             "MMMMFFMCTTFBTMFFFFRTC",
    "WTwoWorldsApart":       "MMTTFFCBMRFFFFFR",
    "MyIDGangnamBeauty":     "MTFMEMMFCBMCMTMC",
    "StartUp":               "MMMFMSETMBBERMSC",
    "Vincenzo":              "MMFFMMFTMMMFMFEFCBFR",
    "TheKingEternalMonarch": "MMMTMCFFMFTFEFBR",
    "OurBlues":              "MMBEMFFFMFCMRTCMEFFMR",
    "TwentyFiveTwentyOne":   "MMFMBRFRREMCCFBB",
}

RATINGS = {
    "CrashLandingOnYou":     9.0,
    "Goblin":                9.0,
    "MyLoveFromTheStar":     8.7,
    "DescendantsOfTheSun":   8.6,
    "BusinessProposal":      8.5,
    "HometownChaChaCha":     8.7,
    "WhatWrongSecretaryKim": 8.7,
    "StrongGirlBongSoon":    8.4,
    "ItsOkayNotOkay":        9.0,
    "Reply1988":             9.2,
    "SecretGarden":          8.4,
    "IHearYourVoice":        8.8,
    "Pinocchio":             8.5,
    "WTwoWorldsApart":       8.8,
    "MyIDGangnamBeauty":     8.1,
    "StartUp":               8.2,
    "Vincenzo":              9.0,
    "TheKingEternalMonarch": 8.3,
    "OurBlues":              8.9,
    "TwentyFiveTwentyOne":   8.9,
}


# ── Core algorithms ───────────────────────────────────────────────────────────

def sub_score(a, b, matrix=None):
    """
    Return the substitution score for aligning token a with token b.
    Uses BLOSUM_KDRAMA_FULL by default; pass a custom matrix dict to override.
    """
    m = matrix if matrix is not None else BLOSUM_KDRAMA_FULL
    return m.get((a, b), -1)


def normalize(seq, windows=10):
    """
    Compress a variable-length raw sequence into a fixed number of windows.

    Each window takes the most common non-filler (non-E) token in that slice.
    If the entire window is E, the window is assigned E.

    This ensures sequences of different episode counts (e.g. 12-ep vs 20-ep)
    are comparable before alignment.

    Parameters
    ----------
    seq     : str  Raw token sequence, e.g. "MMMCFSBR"
    windows : int  Number of equal windows to divide into (default 10)

    Returns
    -------
    str  Compressed sequence of length `windows`
    """
    n = len(seq)
    result = []
    for i in range(windows):
        start  = int(i * n / windows)
        end    = int((i + 1) * n / windows)
        window = seq[start:end]
        non_e  = [t for t in window if t != "E"]
        result.append(Counter(non_e).most_common(1)[0][0] if non_e else "E")
    return "".join(result)


def needleman_wunsch(seq1, seq2, gap_open=-2, gap_extend=-0.5, matrix=None):
    """
    Global pairwise alignment with affine gap penalties (Needleman-Wunsch).

    Uses three DP matrices:
      M[i][j] — best score when seq1[i] aligns to seq2[j]  (match/mismatch)
      X[i][j] — best score with a gap in seq2 (seq1 advances, seq2 gapped)
      Y[i][j] — best score with a gap in seq1 (seq2 advances, seq1 gapped)

    Parameters
    ----------
    seq1, seq2  : str   Token sequences to align
    gap_open    : float Penalty for opening a gap (default -2)
    gap_extend  : float Penalty for extending a gap (default -0.5)
    matrix      : dict  Optional custom substitution matrix

    Returns
    -------
    aligned1 : str   Aligned version of seq1 (may contain '-' gap chars)
    aligned2 : str   Aligned version of seq2
    score    : float Optimal alignment score
    M, X, Y  : np.ndarray  DP matrices (needed by align_profiles)
    """
    m, n    = len(seq1), len(seq2)
    NEG_INF = float("-inf")

    M = np.full((m + 1, n + 1), NEG_INF)
    X = np.full((m + 1, n + 1), NEG_INF)
    Y = np.full((m + 1, n + 1), NEG_INF)

    M[0][0] = 0
    for i in range(1, m + 1):
        X[i][0] = gap_open + (i - 1) * gap_extend
    for j in range(1, n + 1):
        Y[0][j] = gap_open + (j - 1) * gap_extend

    for i in range(1, m + 1):
        for j in range(1, n + 1):
            s       = sub_score(seq1[i - 1], seq2[j - 1], matrix)
            M[i][j] = s + max(M[i-1][j-1], X[i-1][j-1], Y[i-1][j-1])
            X[i][j] = max(M[i-1][j] + gap_open, X[i-1][j] + gap_extend)
            Y[i][j] = max(M[i][j-1] + gap_open, Y[i][j-1] + gap_extend)

    final = max(M[m][n], X[m][n], Y[m][n])

    # Traceback
    aligned1, aligned2 = [], []
    i, j  = m, n
    state = int(np.argmax([M[m][n], X[m][n], Y[m][n]]))

    while i > 0 or j > 0:
        if state == 0:
            aligned1.append(seq1[i - 1])
            aligned2.append(seq2[j - 1])
            state = int(np.argmax([M[i-1][j-1], X[i-1][j-1], Y[i-1][j-1]]))
            i -= 1; j -= 1
        elif state == 1:
            aligned1.append(seq1[i - 1])
            aligned2.append("-")
            state = 0 if M[i-1][j] + gap_open >= X[i-1][j] + gap_extend else 1
            i -= 1
        else:
            aligned1.append("-")
            aligned2.append(seq2[j - 1])
            state = 0 if M[i][j-1] + gap_open >= Y[i][j-1] + gap_extend else 2
            j -= 1

    return (
        "".join(reversed(aligned1)),
        "".join(reversed(aligned2)),
        final,
        M, X, Y,
    )


def align_profiles(profile1, profile2, gap_open=-2, gap_extend=-0.5, matrix=None):
    """
    Align two sequence profiles (groups of already-aligned sequences).

    Used inside progressive_msa to merge two clusters guided by the NJ tree.
    Each profile is a list of strings all of the same length (gaps included).

    Aligns the consensus of each profile using Needleman-Wunsch, then applies
    the resulting path to every individual sequence in both profiles.

    Parameters
    ----------
    profile1, profile2 : list[str]  Groups of aligned sequences
    gap_open, gap_extend, matrix    Passed through to needleman_wunsch

    Returns
    -------
    list[str]  All sequences from both profiles, re-aligned to each other
    """
    def consensus(col):
        non_gap = [c for c in col if c != "-"]
        return Counter(non_gap).most_common(1)[0][0] if non_gap else "E"

    cons1 = [consensus([seq[i] for seq in profile1]) for i in range(len(profile1[0]))]
    cons2 = [consensus([seq[i] for seq in profile2]) for i in range(len(profile2[0]))]

    _, _, _, M, X, Y = needleman_wunsch(
        "".join(cons1), "".join(cons2), gap_open, gap_extend, matrix
    )

    # Traceback to get alignment path
    path  = []
    i, j  = len(cons1), len(cons2)
    state = int(np.argmax([M[i][j], X[i][j], Y[i][j]]))

    while i > 0 or j > 0:
        if state == 0:
            path.append(("M", i - 1, j - 1))
            state = int(np.argmax([M[i-1][j-1], X[i-1][j-1], Y[i-1][j-1]]))
            i -= 1; j -= 1
        elif state == 1:
            path.append(("G1", i - 1, None))
            state = 0 if M[i-1][j] + gap_open >= X[i-1][j] + gap_extend else 1
            i -= 1
        else:
            path.append(("G2", None, j - 1))
            state = 0 if M[i][j-1] + gap_open >= Y[i][j-1] + gap_extend else 2
            j -= 1
    path.reverse()

    # Apply path to every sequence in both profiles
    new_profile = []
    for is_p1, seqs in [(True, profile1), (False, profile2)]:
        for seq in seqs:
            new_seq = []
            for op, pi, qi in path:
                if op == "M":
                    new_seq.append(seq[pi] if is_p1 else seq[qi])
                elif op == "G1":
                    new_seq.append(seq[pi] if is_p1 else "-")
                else:
                    new_seq.append("-" if is_p1 else seq[qi])
            new_profile.append("".join(new_seq))

    return new_profile


def neighbor_joining(dist_matrix, names):
    """
    Neighbor-Joining algorithm — builds a guide tree from pairwise distances.

    Returns a list of merge steps in the order they should be performed for
    progressive MSA.  Each step is (label_i, label_j, distance).

    Parameters
    ----------
    dist_matrix : np.ndarray  Square distance matrix (N×N)
    names       : list[str]   Names corresponding to rows/columns

    Returns
    -------
    list[tuple]  Ordered merge steps: [(name_a, name_b, dist), ...]
    """
    D      = dist_matrix.copy().tolist()
    labels = list(names)
    merges = []

    while len(labels) > 2:
        n        = len(labels)
        Q        = np.zeros((n, n))
        row_sums = [sum(D[i]) for i in range(n)]

        for i in range(n):
            for j in range(n):
                if i != j:
                    Q[i][j] = (n - 2) * D[i][j] - row_sums[i] - row_sums[j]

        min_val  = float("inf")
        min_i, min_j = 0, 1
        for i in range(n):
            for j in range(i + 1, n):
                if Q[i][j] < min_val:
                    min_val  = Q[i][j]
                    min_i, min_j = i, j

        merge_dist = D[min_i][min_j]
        new_label  = f"({labels[min_i]}+{labels[min_j]})"
        merges.append((labels[min_i], labels[min_j], round(merge_dist, 3)))

        new_dists = []
        for k in range(n):
            if k != min_i and k != min_j:
                new_dists.append(
                    (D[min_i][k] + D[min_j][k] - D[min_i][min_j]) / 2
                )

        keep  = [k for k in range(n) if k not in (min_i, min_j)]
        new_D = []
        for i, ki in enumerate(keep):
            row = [D[ki][kj] for _, kj in enumerate(keep)]
            row.append(new_dists[i])
            new_D.append(row)
        new_D.append(new_dists + [0.0])

        D      = new_D
        labels = [labels[k] for k in keep] + [new_label]

    if len(labels) == 2:
        merges.append((labels[0], labels[1], round(D[0][1], 3)))

    return merges


def progressive_msa(dramas_dict, merges):
    """
    Build a Multiple Sequence Alignment by following the NJ guide tree.

    Each drama starts as its own single-sequence profile.  Merges combine
    profiles using profile-to-profile alignment guided by their consensuses.

    Parameters
    ----------
    dramas_dict : dict  {name: normalized_sequence}
    merges      : list  Merge steps from neighbor_joining()

    Returns
    -------
    aligned_names : list[str]  Drama names in original order
    aligned_seqs  : list[str]  Aligned sequences (same length, gaps as '-')
    """
    profiles = {name: [(name, seq)] for name, seq in dramas_dict.items()}

    def find_profile(target_name):
        for key, seqs in profiles.items():
            for orig_name, _ in seqs:
                if orig_name == target_name:
                    return key
        return None

    for step, (a, b, _) in enumerate(merges):
        def extract_name(label):
            return label.replace("(", "").replace(")", "").split("+")[0].strip()

        name_a = extract_name(a)
        name_b = extract_name(b)
        key_a  = find_profile(name_a)
        key_b  = find_profile(name_b)

        if key_a is None or key_b is None or key_a == key_b:
            continue

        prof_a   = [seq for _, seq in profiles[key_a]]
        prof_b   = [seq for _, seq in profiles[key_b]]
        names_a  = [n   for n, _  in profiles[key_a]]
        names_b  = [n   for n, _  in profiles[key_b]]

        merged_seqs = align_profiles(prof_a, prof_b)
        new_key     = f"merge_{step}"
        profiles[new_key] = list(zip(names_a + names_b, merged_seqs))
        del profiles[key_a]
        del profiles[key_b]

    final_profile  = list(profiles.values())[0]
    name_to_aligned = {n: s for n, s in final_profile}
    aligned_names  = list(dramas_dict.keys())
    aligned_seqs   = [name_to_aligned[n] for n in aligned_names]
    return aligned_names, aligned_seqs


def build_distance_matrix(dramas_dict, gap_open=-2, gap_extend=-0.5, matrix=None):
    """
    Compute pairwise NW alignment scores and convert to a distance matrix.

    distance(i, j) = 1 - score(i, j) / max(score(i,i), score(j,j))

    Parameters
    ----------
    dramas_dict        : dict  {name: normalized_sequence}
    gap_open, gap_extend, matrix  Passed through to needleman_wunsch

    Returns
    -------
    score_matrix    : np.ndarray  Raw alignment scores (N×N)
    distance_matrix : np.ndarray  Normalised distances in [0, 1]  (N×N)
    """
    names = list(dramas_dict.keys())
    seqs  = list(dramas_dict.values())
    N     = len(names)

    score_matrix = np.zeros((N, N))
    for i in range(N):
        _, _, sc, *_ = needleman_wunsch(seqs[i], seqs[i], gap_open, gap_extend, matrix)
        score_matrix[i][i] = sc
        for j in range(i + 1, N):
            _, _, sc, *_ = needleman_wunsch(seqs[i], seqs[j], gap_open, gap_extend, matrix)
            score_matrix[i][j] = sc
            score_matrix[j][i] = sc

    distance_matrix = np.zeros((N, N))
    for i in range(N):
        for j in range(N):
            mx = max(score_matrix[i][i], score_matrix[j][j])
            if mx > 0:
                distance_matrix[i][j] = 1 - score_matrix[i][j] / mx

    return score_matrix, distance_matrix


def run_pipeline(dramas_raw, windows=10, gap_open=-2, gap_extend=-0.5, matrix=None):
    """
    Full pipeline: normalize → pairwise scoring → NJ guide tree → progressive MSA.

    Parameters
    ----------
    dramas_raw         : dict  {name: raw_sequence}
    windows            : int   Normalization window count (default 10)
    gap_open           : float Gap open penalty
    gap_extend         : float Gap extend penalty
    matrix             : dict  Optional custom substitution matrix

    Returns
    -------
    dict with keys:
        dramas          – normalized sequences
        names           – aligned drama names (original order)
        aligned         – aligned sequences (with gap chars)
        score_matrix    – N×N raw NW scores
        distance_matrix – N×N normalized distances
        merges          – NJ merge steps
    """
    dramas = {name: normalize(seq, windows) for name, seq in dramas_raw.items()}
    score_matrix, distance_matrix = build_distance_matrix(
        dramas, gap_open, gap_extend, matrix
    )
    names  = list(dramas.keys())
    merges = neighbor_joining(distance_matrix, names)
    aligned_names, aligned_seqs = progressive_msa(dramas, merges)

    return {
        "dramas":          dramas,
        "names":           aligned_names,
        "aligned":         aligned_seqs,
        "score_matrix":    score_matrix,
        "distance_matrix": distance_matrix,
        "merges":          merges,
    }


def conservation(aligned_seqs):
    """
    Compute conservation statistics across an MSA.

    For each alignment position:
      - raw frequency  = fraction of non-gap sequences showing the dominant token
      - background freq = global frequency of that token across the whole alignment
      - corrected score = raw_frequency - background_frequency
        (positive means the token appears MORE than expected by chance)

    Parameters
    ----------
    aligned_seqs : list[str]  All sequences from the MSA (same length)

    Returns
    -------
    raw_conservation   : list[float]   Per-position raw frequency of dominant token
    dominant_token     : list[str]     Most common token per position
    corrected_scores   : list[float]   Background-corrected conservation scores
    background         : dict          Global token frequencies (excluding gaps)
    position_counts    : list[Counter] Raw token counts per alignment column
    """
    aln_len = len(aligned_seqs[0])
    n_seqs  = len(aligned_seqs)

    # Per-column token counts
    position_counts = []
    for pos in range(aln_len):
        col = [seq[pos] for seq in aligned_seqs]
        position_counts.append(Counter(col))

    # Global background frequencies (ignore gaps)
    all_tokens  = [t for seq in aligned_seqs for t in seq if t != "-"]
    total_tokens = len(all_tokens)
    background  = {tok: all_tokens.count(tok) / total_tokens for tok in TOKENS}

    raw_conservation = []
    dominant_token   = []
    corrected_scores = []

    for counts in position_counts:
        non_gap = {k: v for k, v in counts.items() if k != "-"}
        total   = sum(non_gap.values())

        if not non_gap or total == 0:
            raw_conservation.append(0)
            corrected_scores.append(0)
            dominant_token.append("-")
            continue

        top_tok, top_count = Counter(non_gap).most_common(1)[0]
        raw_freq  = top_count / n_seqs
        bg_freq   = background.get(top_tok, 0)

        raw_conservation.append(raw_freq)
        corrected_scores.append(raw_freq - bg_freq)
        dominant_token.append(top_tok)

    return raw_conservation, dominant_token, corrected_scores, background, position_counts