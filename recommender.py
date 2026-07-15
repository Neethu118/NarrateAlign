"""
recommender.py — Narrative similarity recommendation engine

Given a drama (or a custom sequence), finds the most structurally
similar dramas in the corpus using alignment-score-based distances.

Three recommendation modes:
  1. By name     — "find me dramas like Goblin"
  2. By sequence — "find dramas matching this custom arc MMCFBR..."
  3. Cluster-aware — recommend from same cluster only

Usage
-----
    python recommender.py --drama Goblin
    python recommender.py --drama Goblin --top 5
    python recommender.py --seq "MMMCFSBR"
    python recommender.py --drama Goblin --same-cluster
    python recommender.py --encoded encoded.json --drama Goblin
"""

import json
import argparse

import numpy as np
from scipy.stats import spearmanr

from core import (
    TOKENS, TOKEN_NAMES, DRAMAS_RAW, RATINGS,
    normalize, needleman_wunsch, run_pipeline,
)


# ── Core recommender ──────────────────────────────────────────────────────────

class NarrativeRecommender:
    """
    Nearest-neighbour recommender built on NW alignment scores.

    The key insight: alignment score / self-alignment score gives a
    normalised similarity in [0, 1].  1 = identical structure.
    We recommend the dramas with the highest similarity to the query.

    Parameters
    ----------
    dramas_raw : dict   {name: raw_sequence}
    ratings    : dict   {name: float}          optional
    windows    : int    Normalisation windows (default 10)
    """

    def __init__(self, dramas_raw=None, ratings=None, windows=10):
        self.dramas_raw = dramas_raw or DRAMAS_RAW
        self.ratings    = ratings    or RATINGS
        self.windows    = windows

        print("Building recommender index...")
        result = run_pipeline(self.dramas_raw, windows=windows)
        self.names          = result["names"]
        self.normalized     = result["dramas"]
        self.score_matrix   = result["score_matrix"]
        self.distance_matrix= result["distance_matrix"]
        self.aligned_seqs   = result["aligned"]
        self.cluster_labels = None   # set by attach_clusters()

        # Precompute self-alignment scores for normalisation
        self._self_scores = np.diag(self.score_matrix)
        print(f"Index built: {len(self.names)} dramas")

    def attach_clusters(self, labels):
        """Attach cluster labels from clustering.py for cluster-aware recs."""
        self.cluster_labels = {name: lbl
                               for name, lbl in zip(self.names, labels)}

    # ── Recommend by name ─────────────────────────────────────────────────────

    def recommend_by_name(self, drama_name, top_n=5, same_cluster=False,
                          exclude_self=True):
        """
        Recommend dramas most similar to a named drama in the corpus.

        Parameters
        ----------
        drama_name    : str   Must be a key in self.dramas_raw
        top_n         : int   Number of recommendations
        same_cluster  : bool  Restrict to dramas in the same cluster
        exclude_self  : bool  Exclude the query drama from results

        Returns
        -------
        list[dict]  Ranked recommendations with scores and explanations
        """
        if drama_name not in self.names:
            raise ValueError(
                f"{drama_name!r} not in corpus. "
                f"Available: {self.names}"
            )

        idx  = self.names.index(drama_name)
        sims = self._similarity_row(idx)

        return self._rank(
            sims,
            query_name=drama_name,
            query_idx=idx,
            top_n=top_n,
            same_cluster=same_cluster,
            exclude_self=exclude_self,
        )

    # ── Recommend by custom sequence ──────────────────────────────────────────

    def recommend_by_sequence(self, raw_seq, top_n=5, seq_name="Custom"):
        """
        Recommend dramas most similar to a custom token sequence.

        Useful for: "I have this specific arc in mind, what should I watch?"

        Parameters
        ----------
        raw_seq  : str   Raw token sequence e.g. "MMMCFSBR"
        top_n    : int   Number of recommendations

        Returns
        -------
        list[dict]  Ranked recommendations
        """
        norm_query = normalize(raw_seq, self.windows)

        # Compute self-score for the query
        _, _, self_score, *_ = needleman_wunsch(norm_query, norm_query)

        sims = []
        for name, norm_seq in self.normalized.items():
            _, _, sc, *_ = needleman_wunsch(norm_query, norm_seq)
            max_sc = max(self_score, self._self_scores[self.names.index(name)])
            sim = sc / max_sc if max_sc > 0 else 0.0
            sims.append((name, sim))

        sims.sort(key=lambda x: -x[1])
        return self._format_results(sims[:top_n], seq_name, norm_query)

    # ── Internal helpers ──────────────────────────────────────────────────────

    def _similarity_row(self, idx):
        """Return (name, similarity) list for one drama index."""
        sims = []
        for j, name in enumerate(self.names):
            max_sc = max(self._self_scores[idx], self._self_scores[j])
            sim = self.score_matrix[idx][j] / max_sc if max_sc > 0 else 0.0
            sims.append((name, sim))
        return sims

    def _rank(self, sims, query_name, query_idx, top_n,
              same_cluster, exclude_self):
        filtered = []
        for name, sim in sims:
            if exclude_self and name == query_name:
                continue
            if same_cluster and self.cluster_labels:
                q_cluster = self.cluster_labels.get(query_name)
                if self.cluster_labels.get(name) != q_cluster:
                    continue
            filtered.append((name, sim))

        filtered.sort(key=lambda x: -x[1])
        query_norm = self.normalized.get(query_name, "")
        return self._format_results(filtered[:top_n], query_name, query_norm)

    def _format_results(self, ranked, query_name, query_norm):
        results = []
        for rank, (name, sim) in enumerate(ranked, 1):
            norm_seq   = self.normalized.get(name, "")
            shared_arc = self._shared_arc(query_norm, norm_seq)
            results.append({
                "rank":       rank,
                "drama":      name,
                "similarity": round(sim, 4),
                "pct":        f"{sim:.0%}",
                "rating":     self.ratings.get(name),
                "cluster":    self.cluster_labels.get(name) if self.cluster_labels else None,
                "shared_arc": shared_arc,
                "why":        self._explain(name, sim, shared_arc),
            })
        return results

    def _shared_arc(self, seq_a, seq_b):
        """Find the longest run of identical tokens between two normalized seqs."""
        if not seq_a or not seq_b:
            return ""
        min_len = min(len(seq_a), len(seq_b))
        best_start, best_len = 0, 0
        for i in range(min_len):
            run = 0
            while i + run < min_len and seq_a[i+run] == seq_b[i+run]:
                run += 1
            if run > best_len:
                best_len, best_start = run, i
        return seq_a[best_start:best_start+best_len] if best_len > 1 else ""

    def _explain(self, name, sim, shared_arc):
        if sim >= 0.85:
            return f"Nearly identical narrative structure"
        if sim >= 0.70:
            return f"Very similar overall arc" + (
                f", shares sub-arc '{shared_arc}'" if shared_arc else "")
        if sim >= 0.55:
            return f"Moderately similar" + (
                f", common segment '{shared_arc}'" if shared_arc else "")
        return f"Loosely similar structure"

    # ── Similarity matrix ─────────────────────────────────────────────────────

    def similarity_matrix(self):
        """Return full N×N similarity matrix."""
        N    = len(self.names)
        sims = np.zeros((N, N))
        for i in range(N):
            for j in range(N):
                max_sc = max(self._self_scores[i], self._self_scores[j])
                sims[i][j] = self.score_matrix[i][j] / max_sc if max_sc > 0 else 0
        return sims

    # ── Print helper ──────────────────────────────────────────────────────────

    def print_recommendations(self, recs, query):
        print(f"\n{'='*55}")
        print(f"  Recommendations for: {query}")
        print(f"{'='*55}")
        print(f"  {'Rank':<5} {'Drama':<28} {'Sim':>6} {'Rating':>7}  Why")
        print("  " + "─"*52)
        for r in recs:
            cluster_str = f"[C{r['cluster']}]" if r["cluster"] else ""
            print(
                f"  {r['rank']:<5} {r['drama'][:26]:<28} "
                f"{r['pct']:>6} {str(r['rating'] or '—'):>7}  "
                f"{r['why']}  {cluster_str}"
            )
        print()


# ── CLI ───────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Narrative drama recommender")
    parser.add_argument("--drama",        type=str,  default=None)
    parser.add_argument("--seq",          type=str,  default=None,
                        help="Custom token sequence e.g. MMMCFSBR")
    parser.add_argument("--top",          type=int,  default=5)
    parser.add_argument("--same-cluster", action="store_true")
    parser.add_argument("--encoded",      type=str,  default=None)
    args = parser.parse_args()

    dramas = DRAMAS_RAW
    if args.encoded:
        with open(args.encoded) as f:
            dramas = {k: v for k, v in json.load(f).items() if v}

    rec = NarrativeRecommender(dramas_raw=dramas)

    if args.seq:
        results = rec.recommend_by_sequence(args.seq, top_n=args.top)
        rec.print_recommendations(results, f"custom arc '{args.seq}'")

    elif args.drama:
        results = rec.recommend_by_name(
            args.drama, top_n=args.top, same_cluster=args.same_cluster
        )
        rec.print_recommendations(results, args.drama)

    else:
        # Demo: recommend for every drama, print top-1
        print("\nTop-1 nearest neighbour for each drama:")
        print(f"  {'Drama':<28} {'Nearest':<28} {'Sim':>6}")
        print("  " + "─"*64)
        for name in rec.names:
            recs = rec.recommend_by_name(name, top_n=1)
            if recs:
                r = recs[0]
                print(f"  {name[:26]:<28} {r['drama'][:26]:<28} {r['pct']:>6}")