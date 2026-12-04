# NarrAlign

**What if a K-drama were a genome?**

NarrAlign explores whether K-dramas share a measurable narrative skeleton. Each episode of a drama is encoded as one letter from an eight-letter plot-beat alphabet, transforming an entire drama into a short *narrative genome*.

Using techniques from bioinformatics and sequence analysis, the project investigates similarities between dramas through global alignment, progressive multiple sequence alignment, conservation scoring, hierarchical clustering, motif discovery, and regression.

## 🌐 Explore NarrAlign

**Experience the project through its interactive website!**

### [Visit NarrAlign — Live Interactive Website](https://narratealign.netlify.app/)

Explore the narrative sequences, compare dramas, and interact with the visualizations and analytical results.

## About This Repository

This README documents the project's underlying ideas, methodology, findings, and limitations.


## Contents

1. [Research question](#research-question)
2. [Data and encoding](#data-and-encoding)
3. [Methods](#methods)
4. [Findings](#findings)
5. [Limitations](#limitations)
6. [Future directions](#future-directions)
7. [Repository layout](#repository-layout)
8. [Reproducing the results](#reproducing-the-results)
9. [Interactive site](#interactive-site)

---

## Research question

K-dramas are often described as formulaic: misunderstanding, confession, obstacle,
separation, reunion. NarrAlign turns that impression into questions that can be tested:

- Is there a **conserved structure**, meaning story positions where the same beat
  appears across dramas far more often than chance?
- Do dramas fall into **structural families**, and how well does a tree describe the
  distances between them?
- Can we **recommend** dramas by structure alone, regardless of cast or genre?
- Does narrative structure **predict viewer ratings**?
- Which **short beat patterns** recur across the corpus?

Biology faces the same kind of problem: noisy, variable-length sequences from which
shared structure must be inferred. Its methods transfer directly.

## Data and encoding

### The alphabet

Each episode is assigned its single dominant plot beat.

| Token | Beat                  | Token | Beat            |
|-------|-----------------------|-------|-----------------|
| `M`   | Misunderstanding      | `F`   | Family conflict |
| `C`   | Confession / romance  | `S`   | 2nd lead exits  |
| `B`   | Breakup / separation  | `T`   | Twist / secret  |
| `R`   | Reunion               | `E`   | Filler / setup  |

Example: *Crash Landing on You* (16 episodes) → `MMMCFSMSTRFFCFBR`.

### Corpus

20 dramas with their MyDramaList viewer ratings (8.1 to 9.2). Each drama was coded
individually by an LLM, one drama at a time. No human second annotator was used, and
agreement has not been measured (see [Limitations](#limitations)).

### Normalisation

Dramas have 12 to 20 episodes, so raw sequences cannot be compared position by
position. Each sequence is compressed to **10 windows**. Every window takes its most
common non-filler token (`E` only if the entire window is `E`). Windowing makes dramas
of different lengths comparable and keeps alignment cheap. The cost is that fine
detail inside a window is lost.

## Methods

### 1. Substitution scoring

Alignment needs a score for pairing one beat with another. NarrAlign uses a hand-designed
matrix, "BLOSUM-kDrama", in the spirit of protein substitution matrices:

| Pair                              | Score |
|-----------------------------------|-------|
| identical tokens                  | +2    |
| M↔F (both conflict)               | +1    |
| C↔R (both romantic)               | +1    |
| B↔T (both loss or separation)     | +1    |
| any other mismatch                | −1    |

The three +1 pairs encode the assumption that some beats are narratively "close".
That assumption is a modelling choice, not something learned from the data.

### 2. Pairwise alignment

Needleman-Wunsch global alignment with **affine gap penalties** (Gotoh's formulation):
gap open = −2, gap extend = −0.5. Three dynamic-programming matrices track a
match/mismatch state and two gap states. Long gaps are cheaper than many separate gaps,
which suits dramas that stretch one phase (say, a long misunderstanding arc) and
compress another.

### 3. Distance and similarity

For every pair of dramas, the alignment score is normalised by the larger self-score:

```
similarity(i, j) = score(i, j) / max(score(i, i), score(j, j))
distance(i, j)   = 1 − similarity(i, j)
```

This gives a symmetric N×N distance matrix used for clustering, and the similarity matrix
used for recommendation.

### 4. Guide tree and progressive multiple sequence alignment

Aligning all 20 sequences at once is intractable, so the standard progressive strategy is
used:

1. Build a **neighbour-joining** guide tree from the distance matrix.
2. Merge sequences along the tree. Once merged, groups are aligned as **profiles**
   (profile-to-profile alignment) rather than as single sequences.

The result is an MSA in which each column is a comparable story position across all
dramas. Gaps push the 10-window sequences to **17 alignment columns**.

### 5. Conservation and the narrative backbone

For each alignment column:

```
raw(col)       = count of the dominant token / number of sequences   (gaps count in the denominator)
background(t)  = frequency of token t over all non-gap characters in the alignment
corrected(col) = raw(col) − background(dominant token)
```

Subtracting the background matters because `M` makes up about 41% of all tokens. A
column that is 55% `M` is not impressive when `M` is already 41% of everything.
Columns with corrected score > 0.20 form the **backbone**.

### 6. Hierarchical clustering

Ward linkage is applied to the distance matrix. The number of clusters k is chosen by the
**silhouette score** over k = 2 to 8. The dendrogram's faithfulness to the original
distances is measured with the **cophenetic correlation**. Each cluster is profiled by
its member dramas, dominant arc, characteristic tokens and mean rating.

### 7. Recommendation

For a query drama, the other dramas are ranked by similarity (section 3). Each result also
reports the **longest shared run** of identical tokens at the same positions, and a
plain-language label such as "very similar overall arc".

### 8. Rating prediction

- **Features:** the 8 token frequencies plus a **deviation** score, which is the fraction
  of non-gap positions where a drama differs from the MSA consensus.
- **Model:** ridge regression. The regularisation strength α comes from
  {0.01, 0.1, 1, 10, 100}, chosen by leave-one-out MAE.
- **Validation:** **leave-one-out cross-validation**, because with N = 20 any train/test
  split would be unreliable.
- **Reported:** Spearman and Pearson correlation of LOO predictions with true ratings,
  mean absolute error, and per-feature Spearman correlations as a baseline.

### 9. Motif discovery

Motifs are short beat patterns that recur across dramas, like PROSITE patterns in protein
biology.

- **Exact k-mers** (k = 2, 3). Candidates must appear in at least 30% of dramas.
  *Support* is the number of dramas containing the pattern.
- **Null model.** Each drama's tokens are shuffled (300 shuffles), which preserves each
  drama's composition and length while destroying order.
- **Statistic.** z = (observed support − null mean) / null standard deviation, with a
  two-tailed normal p-value.
- **Multiple testing.** Bonferroni correction over all candidates.
- **Gapped motifs** (k = 3 with one wildcard, e.g. `MM.`) are reported using a support
  threshold (30%) and are *not* tested against the shuffle null.

### 10. Supporting modules (not used in the displayed results)

- `pam_matrix.py` learns a substitution matrix from aligned data by iterating
  align → count substitutions → log-odds scores → re-align, as in PAM-style approaches.
- `smith_waterman.py` performs local alignment to find the best shared sub-arc between two
  dramas.

## Findings

These are the results of the pipeline on the current 20 dramas.

- **A conserved backbone exists.** Four positions pass the 0.20 threshold: `M` at W2,
  W5 and W6, and `C` at W11. In plain terms, the pipeline finds repeated early
  misunderstandings followed by a mid-to-late confession. W2 is the most conserved
  position (44 percentage points above background).
- **Clustering is only moderately supported.** The cophenetic correlation is 0.49,
  and silhouette selected k = 8, the largest value it was allowed to try. That points to
  weak, continuous structure rather than cleanly separated families.
- **No exact motif survives correction.** Zero 2-mers and zero 3-mers pass Bonferroni at
  N = 20. The most widespread gapped patterns are `MM.` (16 of 20 dramas) and `M.M`
  (15 of 20). Because `M` is so common, these are partly expected from its base rate, and
  gapped patterns were not tested against a null.
- **No reliable rating signal.** The leave-one-out Spearman correlation is −0.59
  (p = 0.007) with MAE ≈ 0.27 rating points. A negative leave-one-out correlation is a
  known artifact of leave-one-out on small samples, not evidence that deviating from the
  backbone lowers ratings. No single feature correlates significantly with ratings
  (strongest |ρ| ≈ 0.29, p ≈ 0.22). The honest reading is "structure alone does not predict
  rating at this sample size."

## Limitations

- **Labels come from one LLM and are unvalidated.** The 20 dramas were each coded by an
  LLM, one at a time. There is no second annotator, no inter-rater agreement and no
  test of stability across prompts or re-runs.
- **One token per episode is coarse.** Episodes contain several beats, and the label
  captures only the dominant one. Normalisation to 10 windows discards more detail.
- **Small corpus.** With 20 dramas, statistical power is low, no exact motifs pass
  correction, and the rating model cannot find a signal.
- **A designed substitution matrix.** The +1 "related beat" pairs are assumptions. Results
  were not tested against alternative matrices.
- **No sensitivity analysis yet.** Window count, gap penalties and the 0.20 backbone
  threshold are fixed.
- **Slightly optimistic model selection.** α is chosen by leave-one-out MAE and then the
  same leave-one-out predictions are reported, so the model-selection step is not nested.
- **Selection bias.** The corpus is 20 popular, highly rated dramas (8.1 to 9.2), so
  rating variance is small and generalisation to the wider genre is unknown.
- **Ratings are a noisy target.** They depend on cast, marketing, release period and
  audience, not only on plot structure.

## Future directions

### Strengthen the data
- **Expand the corpus to 50+ dramas.** This is the biggest single improvement, since it
  gives exact motifs a chance of surviving correction and gives the rating model enough
  data to say something.
- **Validate the encoding.** Have humans code a subset and report Cohen's kappa against the
  LLM labels, and test stability across models, prompts and repeated runs.
- **Automate encoding.** `scraper.py` and `encoder.py` are included for this but have not
  yet been run. Check their output against existing labels before adding dramas.
- **Richer beat resolution.** Allow more than one beat per episode or use scene-level
  coding, and extend the alphabet (extra tokens such as noble idiocy and death/illness
  are already sketched in `smith_waterman.py`).

### Deepen the analysis
- **Learn the substitution matrix** with `pam_matrix.py` and compare alignments.
- **Sensitivity checks** on window count, gap penalties, backbone threshold and k.
- **Local alignment** with `smith_waterman.py` to surface shared sub-arcs.
- **A more defensible rating analysis.** Use nested cross-validation, permutation tests,
  effect sizes with confidence intervals, and controls for year, channel and genre.
- **Test gapped motifs against the shuffle null** so they are comparable to exact ones.
- **Genre and era comparison.** Do romance, thriller and historical dramas have different
  backbones?

### Improve the tooling
- Custom-arc search that actually runs the alignment on a user-supplied sequence.
- Live re-analysis on a user-selected subset through a small backend.
- A drawn dendrogram, since the linkage data is already exported.

### Write it up
- A short technical report once the corpus is larger and the encoding validated.

## Repository layout

```
.
├── core.py              # alphabet, substitution matrix, dataset, normalisation,
│                        #   Needleman-Wunsch, neighbour joining, progressive MSA, conservation
├── clustering.py        # Ward / UPGMA clustering, silhouette, cluster profiles, dendrogram
├── recommender.py       # similarity-based recommender (by name, by sequence, same cluster)
├── rating_model.py      # features, ridge regression, leave-one-out validation
├── motif_finder.py      # exact and gapped motif discovery, shuffle-based significance
├── pam_matrix.py        # learns a substitution matrix from alignments (not used in results)
├── smith_waterman.py    # local alignment (not used in results)
├── encoder.py           # planned: LLM episode-summary → token classifier (not yet run)
├── scraper.py           # planned: episode-summary scraper (not yet run)
├── validate.py          # planned: agreement metrics, Cohen's kappa
├── precompute.py        # runs the full pipeline, writes frontend/src/data.json
└── frontend/            # React + Vite site that visualises data.json
```

## Reproducing the results

Requires Python 3.10+.

```bash
pip install numpy scipy scikit-learn matplotlib
python precompute.py          # runs everything and writes frontend/src/data.json
```

Each module also runs on its own:

```bash
python clustering.py --k 4 --plot dendrogram.png
python recommender.py --drama Goblin --top 5
python recommender.py --seq "MMMCFSBR"
python rating_model.py --predict "MMMCFSBR"
python motif_finder.py --k 3 --min-support 0.4
```

The random shuffles in the motif test are seeded, so results are reproducible.

## Interactive site

Live demo: **<add your deployed link here>**

The site (React, Vite, Tailwind, Recharts) lets you pick any dramas and view the alignment,
conservation, clustering, recommendations, rating model and motifs for just those
dramas. All statistics are computed once on the full corpus, and your selection decides
which dramas are displayed. To run it locally:

```bash
cd frontend
npm install
npm run dev
```

## Author

Neethu D · IISER Thiruvananthapuram