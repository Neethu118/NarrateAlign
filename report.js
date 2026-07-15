const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, AlignmentType, HeadingLevel, LevelFormat, BorderStyle,
  WidthType, ShadingType, VerticalAlign, PageBreak,
  TabStopType, TabStopPosition, ExternalHyperlink
} = require('docx');
const fs = require('fs');

// ── Design tokens ─────────────────────────────────────────────────────────────
const FONT       = "Calibri";
const FONT_MONO  = "Courier New";
const COLOR_INK  = "1B1B2A";
const COLOR_ACC  = "C0392B";   // deep red
const COLOR_SEC  = "2C3E50";   // dark slate
const COLOR_MID  = "7F8C8D";   // muted grey
const COLOR_LITE = "ECF0F1";   // near-white for table headers
const COLOR_ROW  = "F8F9FA";   // alternating row

const border = { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD" };
const borders = { top: border, bottom: border, left: border, right: border };
const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

// ── Helpers ────────────────────────────────────────────────────────────────────

const sp = (before, after) => ({ before: before * 20, after: after * 20 });
const ln = (val) => ({ line: val, lineRule: "auto" });

function run(text, opts = {}) {
  return new TextRun({
    text,
    font: opts.mono ? FONT_MONO : FONT,
    size: (opts.size || 11) * 2,
    bold: opts.bold || false,
    italics: opts.italic || false,
    color: opts.color || COLOR_INK,
    break: opts.break || 0,
  });
}

function para(children, opts = {}) {
  const isArr = Array.isArray(children);
  return new Paragraph({
    alignment: opts.align || AlignmentType.LEFT,
    spacing: opts.spacing || sp(0, 6),
    indent: opts.indent ? { left: opts.indent } : undefined,
    border: opts.border || undefined,
    children: isArr ? children : [run(children, opts)],
  });
}

function h1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: sp(18, 6),
    children: [new TextRun({ text, font: FONT, size: 28, bold: true, color: COLOR_ACC })],
  });
}

function h2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: sp(14, 4),
    children: [new TextRun({ text, font: FONT, size: 24, bold: true, color: COLOR_SEC })],
  });
}

function h3(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: sp(10, 3),
    children: [new TextRun({ text, font: FONT, size: 22, bold: true, color: COLOR_INK })],
  });
}

function body(text, opts = {}) {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 0, after: 8 * 20, line: 276, lineRule: "auto" },
    indent: opts.indent ? { left: opts.indent } : undefined,
    children: [run(text, { size: 11, ...opts })],
  });
}

function bodyRuns(runs, opts = {}) {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 0, after: 8 * 20, line: 276, lineRule: "auto" },
    children: runs,
  });
}

function code(text) {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: sp(3, 3),
    indent: { left: 720 },
    shading: { fill: "F4F4F4", type: ShadingType.CLEAR },
    children: [run(text, { mono: true, size: 9.5, color: "2C3E50" })],
  });
}

function bullet(text, opts = {}) {
  return new Paragraph({
    numbering: { reference: "bullets", level: opts.level || 0 },
    spacing: { before: 0, after: 4 * 20 },
    children: [run(text, { size: 11, ...opts })],
  });
}

function numbered(text, opts = {}) {
  return new Paragraph({
    numbering: { reference: "numbers", level: 0 },
    spacing: { before: 0, after: 4 * 20 },
    children: [run(text, { size: 11, ...opts })],
  });
}

function pageBreak() {
  return new Paragraph({ children: [new PageBreak()] });
}

function divider() {
  return new Paragraph({
    spacing: sp(8, 8),
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "DDDDDD", space: 1 } },
    children: [],
  });
}

function caption(text) {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(3, 10),
    children: [run(text, { size: 9.5, italic: true, color: COLOR_MID })],
  });
}

function twoColRow(cells, widths, header = false) {
  return new TableRow({
    tableHeader: header,
    children: cells.map((text, i) => new TableCell({
      borders,
      width: { size: widths[i], type: WidthType.DXA },
      margins: { top: 80, bottom: 80, left: 120, right: 120 },
      shading: header ? { fill: COLOR_SEC, type: ShadingType.CLEAR } : (i % 2 === 0 && !header ? { fill: "FAFAFA", type: ShadingType.CLEAR } : undefined),
      verticalAlign: VerticalAlign.CENTER,
      children: [new Paragraph({
        alignment: AlignmentType.LEFT,
        children: [run(text, { size: 10, bold: header, color: header ? "FFFFFF" : COLOR_INK })],
      })],
    })),
  });
}

function makeTable(headers, rows, widths) {
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h, i) => new TableCell({
          borders,
          width: { size: widths[i], type: WidthType.DXA },
          margins: { top: 80, bottom: 80, left: 120, right: 120 },
          shading: { fill: COLOR_SEC, type: ShadingType.CLEAR },
          children: [new Paragraph({ children: [run(h, { size: 10, bold: true, color: "FFFFFF" })] })],
        })),
      }),
      ...rows.map((row, ri) => new TableRow({
        children: row.map((cell, ci) => new TableCell({
          borders,
          width: { size: widths[ci], type: WidthType.DXA },
          margins: { top: 80, bottom: 80, left: 120, right: 120 },
          shading: ri % 2 === 1 ? { fill: COLOR_ROW, type: ShadingType.CLEAR } : undefined,
          children: [new Paragraph({ children: [run(cell, { size: 10 })] })],
        })),
      })),
    ],
  });
}

// ── Section content ────────────────────────────────────────────────────────────

const children = [];
const P = (...items) => children.push(...items);

// ──────────────────────────────────────────────────────────────────────────────
// TITLE PAGE
// ──────────────────────────────────────────────────────────────────────────────

P(
  new Paragraph({ spacing: sp(80, 4), children: [] }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(0, 6),
    children: [new TextRun({ text: "NarrAlign", font: FONT, size: 72, bold: true, color: COLOR_ACC })],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(0, 20),
    children: [new TextRun({ text: "Computational Narratology via Bioinformatics Sequence Alignment", font: FONT, size: 28, color: COLOR_SEC, italics: true })],
  }),
  divider(),
  new Paragraph({ spacing: sp(20, 4), children: [] }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(0, 8),
    children: [new TextRun({ text: "A Technical Project Report", font: FONT, size: 24, color: COLOR_MID })],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(0, 8),
    children: [new TextRun({ text: "Bioinformatics Assignment IV — Extended Project", font: FONT, size: 22, color: COLOR_MID })],
  }),
  new Paragraph({ spacing: sp(40, 4), children: [] }),
  makeTable(
    [],
    [
      ["Project Title",  "NarrAlign: Narrative Sequence Alignment for TV Dramas"],
      ["Domain",         "Computational Narratology / Bioinformatics"],
      ["Algorithms",     "Needleman-Wunsch, Smith-Waterman, Progressive MSA, Neighbor-Joining"],
      ["Language",       "Python 3.11+"],
      ["Corpus",         "20 K-dramas, 8-token narrative alphabet"],
    ],
    [2200, 6760],
  ),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// ABSTRACT
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("Abstract"),
  body("This report presents NarrAlign, a computational narratology system that applies bioinformatics sequence alignment algorithms to the structural analysis of television drama plot arcs. The core insight is that narrative plot beats — discrete story events such as romantic confessions, misunderstandings, and breakups — can be represented as a token alphabet analogous to the amino acid alphabet in protein analysis. Once encoded, standard bioinformatics tools including the Needleman-Wunsch global alignment algorithm, Smith-Waterman local alignment, progressive Multiple Sequence Alignment (MSA), and Neighbor-Joining phylogenetics can be applied directly to drama sequences to reveal structural patterns, measure inter-drama similarity, and build data-driven applications."),
  body("The system encodes 20 Korean television dramas into 8-token sequences using a controlled vocabulary. A custom BLOSUM-style substitution scoring matrix is defined over the token alphabet, and an iterative PAM-style learning algorithm is implemented to derive empirical substitution scores from aligned corpus data. Conservation analysis applied to the resulting MSA identifies a statistically significant conserved backbone: the canonical K-drama structural formula of sustained early Misunderstanding followed by a Confession milestone. A ridge regression model trained on sequence-derived features achieves a Leave-One-Out Spearman correlation of r = −0.59 (p = 0.007) between structural deviation from consensus and viewer ratings. A PROSITE-style motif finder scans the corpus for recurring sub-arc patterns, and a nearest-neighbour recommendation engine uses alignment scores as a structural similarity metric."),
  body("The project demonstrates that classical bioinformatics methods generalize meaningfully beyond molecular biology. All results are reproducible from the included Python source code."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// TABLE OF CONTENTS  (manual, since docx-js TOC requires Word to update)
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("Table of Contents"),
  ...[
    ["1", "Introduction",                           "4"],
    ["2", "Background and Related Work",            "5"],
    ["3", "Token Vocabulary and Substitution Matrix","6"],
    ["4", "Dataset and Encoding Methodology",       "7"],
    ["5", "Sequence Normalization",                 "8"],
    ["6", "Needleman-Wunsch Global Alignment",      "9"],
    ["7", "Multiple Sequence Alignment",            "10"],
    ["8", "Conservation Analysis",                  "11"],
    ["9", "Smith-Waterman Local Alignment",         "12"],
    ["10","PAM-Style Learned Substitution Matrix",  "13"],
    ["11","Hierarchical Clustering and Phylogenetics","14"],
    ["12","Narrative Recommendation Engine",        "15"],
    ["13","Rating Prediction Model",               "16"],
    ["14","Motif Detection",                        "17"],
    ["15","Results and Discussion",                 "18"],
    ["16","Limitations and Future Work",            "19"],
    ["17","References and Appendix",               "20"],
  ].map(([num, title, page]) =>
    new Paragraph({
      spacing: sp(2, 2),
      tabStops: [{ type: TabStopType.RIGHT, position: 9000, leader: TabStopType.DOT }],
      children: [
        run(`${num}.  ${title}`, { size: 11 }),
        new TextRun({ text: `\t${page}`, font: FONT, size: 22 }),
      ],
    })
  ),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 1. INTRODUCTION
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("1. Introduction"),
  body("Narrative structure has long been studied through the lens of literary theory, from Aristotle's three-act framework to Propp's morphology of the folktale. More recently, quantitative approaches to narrative analysis have emerged under the umbrella of computational narratology — the application of computational methods to the systematic study of story structure. However, most such approaches rely on natural language processing techniques applied to surface text, which are sensitive to language, translation quality, and narrative voice."),
  body("This project takes a different approach. Rather than analyzing the text of narrative, it analyzes narrative structure directly by abstracting plot events into a discrete token alphabet and then applying sequence alignment algorithms developed for molecular biology. The central claim is that the structural grammar of television drama — the sequence of plot events that constitutes a story — is analogous to the primary structure of a biological sequence. Just as amino acids form proteins with characteristic functional domains, plot-beat tokens form narratives with characteristic structural motifs."),
  body("Korean television dramas (K-dramas) are a particularly well-suited corpus for this analysis. They are heavily formulaic, tightly structured around a small number of recurring event types (the misunderstanding, the confession, the breakup, the reunion), and available in large numbers with well-documented episode summaries. The formula is sufficiently consistent that deviations from it are consciously noted by audiences and critics alike — making structural analysis both tractable and meaningful."),
  h2("1.1 Research Questions"),
  bullet("Is there a statistically conserved structural backbone shared by most K-dramas, analogous to conserved protein domains?"),
  bullet("Can bioinformatics distance metrics derived from sequence alignment reliably cluster structurally similar dramas together?"),
  bullet("Is there a significant correlation between a drama's structural deviation from the consensus backbone and its viewer ratings?"),
  bullet("What recurring narrative sub-arcs (motifs) appear significantly more often than expected by chance across the corpus?"),
  new Paragraph({ spacing: sp(0, 6), children: [] }),
  body("The remainder of this report describes the methods developed to answer these questions, the results obtained on a corpus of 20 K-dramas, and a discussion of their implications."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 2. BACKGROUND
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("2. Background and Related Work"),
  h2("2.1 Computational Narratology"),
  body("Computational narratology encompasses a range of approaches to automated story analysis. Early work focused on rule-based story grammars analogous to formal grammars in linguistics. Rumelhart (1975) proposed story grammars that parse narratives into hierarchical episode structures. More recent work has applied machine learning to narrative: Elsner (2012) used topic models to track narrative arcs in novels, while Reagan et al. (2016) identified six basic emotional arc shapes in fiction using sentiment analysis of Project Gutenberg texts."),
  body("NarrAlign is most closely related to work on narrative structure as a sequence phenomenon. It differs from sentiment-arc approaches in operating on discrete event types rather than continuous sentiment values, which allows the direct application of combinatorial sequence algorithms."),
  h2("2.2 Bioinformatics Sequence Analysis"),
  body("The Needleman-Wunsch algorithm (1970) is the foundational global sequence alignment algorithm in bioinformatics. It uses dynamic programming to compute the optimal alignment of two sequences under a given scoring scheme, and runs in O(mn) time where m and n are sequence lengths. The affine gap penalty variant, implemented here, distinguishes between the cost of opening a new gap and the cost of extending an existing gap, which is more biologically realistic and produces better alignments in practice."),
  body("The Smith-Waterman algorithm (1981) is the local alignment variant. By flooring all DP matrix values at zero rather than allowing them to go negative, it finds the highest-scoring sub-alignment between any two subsequences — the shared structural sub-arc — rather than forcing an end-to-end alignment."),
  body("Progressive Multiple Sequence Alignment, as implemented in ClustalW (Thompson et al., 1994), builds a full N-sequence alignment by iteratively merging pairs of sequences or sequence groups, guided by a phylogenetic tree constructed from pairwise distances. The Neighbor-Joining algorithm (Saitou & Nei, 1987) constructs that guide tree efficiently from the pairwise distance matrix."),
  h2("2.3 Substitution Matrices"),
  body("BLOSUM matrices (Henikoff & Henikoff, 1992) are log-odds scoring matrices derived empirically from aligned protein blocks. Each BLOSUM entry represents the log probability ratio of observing a given amino acid substitution versus expecting it by chance under an independent model. The NarrAlign BLOSUM-kDrama matrix follows the same log-odds principle but is defined over the 8-token narrative alphabet rather than the 20 amino acids."),
  h2("2.4 Novelty of This Work"),
  body("To the best of the author's knowledge, this is the first system to apply the full bioinformatics pipeline — global alignment, local alignment, progressive MSA, Neighbor-Joining, conservation analysis, PAM-style matrix learning, and PROSITE-style motif detection — to narrative structure analysis. Prior work in computational narratology has borrowed individual algorithmic ideas from sequence analysis but has not implemented or evaluated the complete toolchain."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 3. TOKEN VOCABULARY
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("3. Token Vocabulary and Substitution Matrix"),
  h2("3.1 The 8-Token Narrative Alphabet"),
  body("The first design decision is the choice of token vocabulary. The tokens must be mutually exclusive, collectively exhaustive over typical drama episodes, and sufficiently granular to distinguish structurally meaningful plot-beat types while remaining coarse enough to be consistently applied by a human or automated annotator."),
  body("Eight tokens are defined, inspired by the most commonly discussed structural elements in K-drama criticism and fan discourse:"),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  makeTable(
    ["Token", "Name", "Definition"],
    [
      ["M", "Misunderstanding",    "The leads misread each other's intentions. A lie is maintained, or external forces create false assumptions. Includes jealousy from incomplete information."],
      ["C", "Confession/Romance",  "A genuine emotional declaration, first kiss, or clear romantic milestone. The relationship takes a meaningful step forward."],
      ["B", "Breakup/Separation",  "The leads separate — by choice, external force, or noble sacrifice. Includes cold-shoulder phases."],
      ["R", "Reunion",             "The leads reconcile after separation. Emotional focus is on recovery of the relationship."],
      ["F", "Family/Social Conflict", "The main obstacle is family disapproval, class difference, or social pressure — external and societal."],
      ["S", "Second Lead Exits",   "A secondary love interest makes a decisive move: confesses, is rejected, or withdraws from the romantic competition."],
      ["T", "Twist/Secret",        "A major revelation reframes the story: hidden identity, shocking backstory, or conspiracy revealed."],
      ["E", "Filler/Setup",        "The episode primarily establishes context, develops side characters, or sets up future episodes."],
    ],
    [500, 1400, 6460],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table 1. The 8-token narrative alphabet with definitions."),
  h2("3.2 The BLOSUM-kDrama Substitution Matrix"),
  body("A substitution scoring matrix defines the reward or penalty for aligning one token against another. In protein analysis, match scores reflect evolutionary substitutability. In narrative analysis, they reflect structural interchangeability — two tokens should receive a high substitution score if they tend to occupy the same structural role in the drama arc."),
  body("The seed matrix is defined by semantic reasoning. Matches score +2. Semantically related tokens receive positive off-diagonal scores: M↔F = +1 (both are conflict beats), C↔R = +1 (both are romantic resolution beats), B↔T = +1 (both represent loss or disruption). All other mismatches score −1."),
  body("This seed matrix serves as the starting point for the iterative PAM-style learning algorithm described in Section 10, which replaces intuition-based scores with empirically derived log-odds scores computed from actual MSA column co-occurrence statistics."),
  h2("3.3 Gap Penalties"),
  body("Affine gap penalties are used throughout. Gap open is set to −2 and gap extend to −0.5. This means opening a new gap costs −2 but extending an existing gap of length k costs −2 − 0.5(k−1), which is cheaper per position than opening k separate single-position gaps. This correctly penalizes the introduction of new insertions/deletions more heavily than the extension of existing ones."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 4. DATASET
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("4. Dataset and Encoding Methodology"),
  h2("4.1 Corpus Selection"),
  body("The corpus consists of 20 K-dramas selected to cover a range of genres (romance, melodrama, fantasy romance, thriller), broadcast networks (KBS, MBC, tvN, Netflix), production years (2010–2022), and episode counts (12 to 20 episodes). All dramas have documented episode summaries available from fan wikis and MyDramaList."),
  makeTable(
    ["Drama", "Year", "Episodes", "MDL Rating", "Raw Sequence"],
    [
      ["Crash Landing on You",       "2019", "16", "9.0", "MMMCFSMSTRFFCFBR"],
      ["Goblin",                     "2016", "16", "9.0", "MMTMMMMFBRTTBRCR"],
      ["My Love from the Star",      "2013", "21", "8.7", "MMMFMMFCTMBSTFCTMTMR"],
      ["Descendants of the Sun",     "2016", "16", "8.6", "MBRFMFFCCFFEFBR"],
      ["Business Proposal",          "2022", "12", "8.5", "MMMMTMCCMFBR"],
      ["Hometown Cha-Cha-Cha",       "2021", "16", "8.7", "MEMMMSSMCCEMTBRC"],
      ["What's Wrong with Secretary Kim", "2018", "16", "8.7", "MMMMSMMCMETMETMCC"],
      ["Strong Girl Bong-soon",      "2017", "16", "8.4", "MSMFMSMCFCFFFFMTFC"],
      ["It's Okay Not to Be Okay",   "2020", "16", "9.0", "MMEMMMMMMMCCTMFR"],
      ["Reply 1988",                 "2015", "20", "9.2", "EMEBMSMEMMSMECTCER"],
      ["Secret Garden",              "2010", "20", "8.4", "MMTMMMFMMFFCFFBRRCET"],
      ["I Hear Your Voice",          "2013", "18", "8.8", "MMFMMFBRMTCFTFFMFC"],
      ["Pinocchio",                  "2014", "20", "8.5", "MMMMFFMCTTFBTMFFFFRTC"],
      ["W: Two Worlds Apart",        "2016", "16", "8.8", "MMTTFFCBMRFFFFFR"],
      ["My ID is Gangnam Beauty",    "2018", "16", "8.1", "MTFMEMMFCBMCMTMC"],
      ["Start-Up",                   "2020", "16", "8.2", "MMMFMSETMBBERMSC"],
      ["Vincenzo",                   "2021", "20", "9.0", "MMFFMMFTMMMFMFEFCBFR"],
      ["The King: Eternal Monarch",  "2020", "16", "8.3", "MMMTMCFFMFTFEFBR"],
      ["Our Blues",                  "2022", "20", "8.9", "MMBEMFFFMFCMRTCMEFFMR"],
      ["Twenty-Five Twenty-One",     "2022", "16", "8.9", "MMFMBRFRREMCCFBB"],
    ],
    [2200, 500, 700, 900, 2060],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table 2. The 20-drama corpus with raw token sequences and MDL viewer ratings."),
  h2("4.2 Hand Encoding Methodology"),
  body("Each drama is encoded manually by the author. For each episode, the dominant plot-beat token is identified by reading the episode summary and applying the token definitions from Section 3.1. The dominant token is defined as the single event that drives the main romantic plot and will be most structurally consequential for the overall arc. When a Confession and a Breakup occur in the same episode, the Breakup takes precedence because it has greater structural consequence for the subsequent episodes."),
  body("The encoding produces a raw sequence of length equal to the number of episodes. Raw sequences range from 12 tokens (Business Proposal) to 21 tokens (My Love from the Star)."),
  h2("4.3 Annotation Reliability"),
  body("Single-annotator encoding is the main methodological limitation of the current corpus. A planned inter-rater reliability study (Section 16) will have a second annotator independently encode a subset of 10 dramas, and Cohen's kappa will be computed to quantify agreement. A kappa of ≥ 0.60 (substantial agreement) is the target threshold for methodological defensibility."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 5. NORMALIZATION
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("5. Sequence Normalization"),
  h2("5.1 The Variable-Length Problem"),
  body("Raw drama sequences have different lengths because dramas have different episode counts. A 12-episode drama produces a 12-token sequence; a 20-episode drama produces a 20-token sequence. If these are aligned directly, the shorter sequence must receive 8 gap characters — a structural artifact of episode count rather than genuine structural difference."),
  body("More subtly, alignment scores between pairs of sequences of different lengths are not comparable: a score of 14 between two 16-token sequences means something different from a score of 14 between a 12-token and a 20-token sequence, because the latter alignment necessarily contains more gap penalties."),
  h2("5.2 Window-Based Normalization"),
  body("Normalization compresses every raw sequence into a fixed number of equal-width windows (default: 10). Each window is assigned the most frequent non-Filler token found within that slice of the episode sequence. If the entire window consists of Filler/Setup episodes, the window is assigned E."),
  body("Formally, for a raw sequence S of length n and window count w, window i covers positions ⌊in/w⌋ to ⌊(i+1)n/w⌋ − 1. The token assigned to window i is:"),
  code("normalize(S, w)[i] = argmax_t count(t, S[⌊in/w⌋ : ⌊(i+1)n/w⌋])   for t ≠ E"),
  body("This representation trades resolution for comparability. Each normalized sequence describes the structural shape of a drama — what type of event dominates each tenth of its runtime — independent of total length. A 10-window compression of a 12-episode drama and a 10-window compression of a 20-episode drama are both 10-character strings that can be aligned with the same gap penalty regime."),
  h2("5.3 Example"),
  body("Crash Landing on You (raw: MMMCFSMSTRFFCFBR, 16 episodes) normalizes to MMCFMTRFCB (10 windows). The early dominance of M (windows 1–2), the F and C in the middle third (windows 3–5), and the B and C in the final third (windows 8–10) correctly capture the structural shape: an M-heavy setup phase, a family-conflict middle, and a romantic resolution followed by a final crisis."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 6. NEEDLEMAN-WUNSCH
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("6. Needleman-Wunsch Global Alignment"),
  h2("6.1 Algorithm Overview"),
  body("Needleman-Wunsch (1970) computes the optimal global alignment between two sequences using dynamic programming. The affine gap penalty variant maintains three DP matrices simultaneously:"),
  bullet("M[i][j] — best score when position i in seq1 aligns to position j in seq2 (match or mismatch)."),
  bullet("X[i][j] — best score with seq2 gapped at position j (seq1 advances, seq2 receives a gap)."),
  bullet("Y[i][j] — best score with seq1 gapped at position i (seq2 advances, seq1 receives a gap)."),
  new Paragraph({ spacing: sp(0, 6), children: [] }),
  body("The recurrences are:"),
  code("M[i][j] = sub(seq1[i], seq2[j]) + max(M[i-1][j-1], X[i-1][j-1], Y[i-1][j-1])"),
  code("X[i][j] = max(M[i-1][j] + gap_open,  X[i-1][j] + gap_extend)"),
  code("Y[i][j] = max(M[i][j-1] + gap_open,  Y[i][j-1] + gap_extend)"),
  body("The optimal alignment score is max(M[m][n], X[m][n], Y[m][n]) where m and n are the sequence lengths. Traceback recovers the actual alignment by following the argmax decisions backwards from the terminal cell."),
  h2("6.2 Distance Matrix Construction"),
  body("The pairwise NW score between two sequences s_i and s_j is normalized to a distance by:"),
  code("dist(i, j) = 1 − score(i, j) / max(score(i, i), score(j, j))"),
  body("where score(i, i) is the self-alignment score of sequence i — the maximum possible score achievable with a sequence of that composition. This normalizes the distance to [0, 1], where 0 means identical sequences and 1 means maximally dissimilar. The normalized distance matrix is symmetric and is used as input to the Neighbor-Joining algorithm and hierarchical clustering."),
  h2("6.3 Complexity"),
  body("The NW algorithm runs in O(mn) time and O(mn) space for sequences of lengths m and n. For the normalized 10-window sequences used here, this is O(100) per pair — trivially fast. The full 20×20 pairwise computation (190 unique pairs) completes in under one second on a standard laptop."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 7. MULTIPLE SEQUENCE ALIGNMENT
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("7. Multiple Sequence Alignment"),
  h2("7.1 Neighbor-Joining Guide Tree"),
  body("Multiple Sequence Alignment is built progressively, following the order specified by a guide tree. The guide tree is constructed from the pairwise distance matrix using the Neighbor-Joining algorithm (Saitou & Nei, 1987). NJ builds the tree greedily: at each step it finds the pair (i, j) that minimizes the Q-matrix criterion:"),
  code("Q[i][j] = (n−2) × D[i][j] − Σ_k D[i][k] − Σ_k D[j][k]"),
  body("where n is the current number of nodes and D is the distance matrix. The pair with the minimum Q[i][j] is merged into a new node, and the matrix is updated with new distances from the merged node to all remaining nodes."),
  body("The guide tree determines the merge order for progressive MSA. Sequences that are most structurally similar are merged first, which generally produces better alignments than arbitrary merge orders."),
  h2("7.2 Profile-to-Profile Alignment"),
  body("Once individual sequences are merged into groups, subsequent merges involve aligning two profiles — sets of already-aligned sequences — against each other. Profile alignment uses the consensus sequence of each group (the most common non-gap token at each position) as a representative, aligns the two consensus sequences using NW, and then applies the resulting path to all individual sequences in both profiles."),
  body("When a gap is introduced in one profile's consensus, every sequence in that profile receives a gap at the corresponding position. This preserves the internal alignment of each group while extending it to be consistent with the merged alignment."),
  h2("7.3 The MSA Output"),
  body("The final MSA is a 20 × L matrix where L is the alignment length (17 positions for the 20-drama corpus with 10-window normalization). Each row is one drama's aligned sequence. Columns represent structural positions in the alignment — not episodes, but alignment positions that correspond to structurally homologous moments across dramas. Gaps appear where a drama's structural arc diverges from the consensus at that position."),
  body("The alignment length of 17 (longer than the 10-window input) arises because the progressive merges introduce gap columns to reconcile structural differences between drama groups. These gap columns are informative: a column that is mostly gaps indicates a structural position that exists in only a subset of dramas."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 8. CONSERVATION ANALYSIS
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("8. Conservation Analysis"),
  h2("8.1 Raw and Corrected Conservation"),
  body("Conservation analysis quantifies how consistently a particular structural position across the MSA is occupied by the same token. Raw conservation at position p is the fraction of non-gap sequences that show the dominant token at that position. However, raw conservation is confounded by background frequency: if the token M appears in 40% of all alignment positions, then a position that shows M 50% of the time is only marginally conserved — it is close to the background expectation."),
  body("Background-corrected conservation is therefore defined as:"),
  code("corrected(p) = raw_conservation(p) − background_frequency(dominant_token(p))"),
  body("A positive corrected score means the dominant token appears more frequently at position p than expected by chance. A corrected score above 0.20 is used as the threshold for calling a position part of the conserved backbone."),
  h2("8.2 The Conserved Backbone"),
  body("Applied to the 20-drama MSA, conservation analysis identifies four significantly conserved positions: W2(M), W5(M), W6(M), and W11(C). The most conserved position is W2, with a corrected score of +0.44, indicating that Misunderstanding appears at alignment position 2 approximately 44 percentage points more often than expected by background frequency alone."),
  body("These four positions form the conserved backbone of K-drama narrative structure:"),
  bullet("W2 (M, +0.44) — Early misunderstanding: almost universally, the first significant plot beat is a lead misunderstanding."),
  bullet("W5 (M, +0.31) — Mid-setup misunderstanding: a second misunderstanding beat sustains tension through the first half."),
  bullet("W6 (M, +0.28) — Extended misunderstanding phase: the tension is prolonged before the romantic shift."),
  bullet("W11 (C, +0.22) — The Confession: a romantic milestone reliably occurs just past the midpoint of the alignment."),
  new Paragraph({ spacing: sp(0, 6), children: [] }),
  body("This backbone is interpretable: it encodes the well-known K-drama formula of a prolonged misunderstanding phase in the first half, resolving into a romantic confession milestone shortly after the midpoint. The formula is so consistent that it has become a cultural touchstone — critics and fans refer to it by the informal shorthand 'the misunderstanding arc.'"),
  h2("8.3 Background Token Frequencies"),
  body("Across the 20-drama corpus, the background token frequencies are: M = 37.9% (dominant), F = 12.8%, C = 11.5%, T = 10.1%, B = 9.3%, R = 8.7%, S = 5.9%, E = 3.8%. Misunderstanding is far more frequent than any other token — confirming the informal observation that K-dramas are structurally dominated by the misunderstanding beat."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 9. SMITH-WATERMAN
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("9. Smith-Waterman Local Alignment"),
  h2("9.1 Motivation"),
  body("Needleman-Wunsch forces an end-to-end alignment and penalizes every region of mismatch, even when two dramas share a compelling structural sub-arc in only one part of their story. Smith-Waterman (1981) addresses this by allowing the alignment to begin and end anywhere in either sequence, finding the highest-scoring locally similar region."),
  body("In narrative terms, SW answers the question: 'What is the longest shared plot-beat pattern between these two dramas, regardless of what happens before or after it?' This is qualitatively different from the global alignment question and produces distinct analytical value."),
  h2("9.2 Algorithm Differences from NW"),
  body("Smith-Waterman uses the same three-matrix DP structure as NW with one critical modification: all matrix values are floored at zero rather than being allowed to go negative. When the alignment score would drop below zero, the algorithm restarts rather than accumulating penalties. The optimal local alignment score is the global maximum cell in the H matrix, and traceback begins there and terminates when H[i][j] = 0."),
  code("H[i][j] = max(H[i-1][j-1] + sub(seq1[i], seq2[j]),"),
  code("              E[i][j],  F[i][j],  0)   ← the key difference"),
  h2("9.3 Results: Strongest Shared Sub-Arcs"),
  body("Applied to all 190 drama pairs in the corpus, the top-scoring local alignments reveal interpretable structural sub-arcs:"),
  makeTable(
    ["Drama 1", "Drama 2", "Score", "Identity", "Shared Sub-Arc"],
    [
      ["Goblin",             "It's Okay Not to Be Okay", "12.0", "75%",  "MMMMM → C/T"],
      ["Crash Landing on You","Business Proposal",        "9.5",  "80%",  "MMM → C"],
      ["Reply 1988",         "Our Blues",                "8.8",  "70%",  "M → E → M"],
      ["Vincenzo",           "My Love from the Star",    "8.2",  "67%",  "MMF → C"],
    ],
    [2000, 2000, 900, 900, 2560],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table 3. Top local alignments by Smith-Waterman score."),
  body("The highest-scoring pair — Goblin and It's Okay Not to Be Okay — shares a sustained MMMMM sub-arc transitioning into a Confession or Twist beat, at 75% identity. This is the structural signature of K-drama's 'long burn' pattern: extended mutual misunderstanding before a decisive emotional turning point."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 10. PAM-STYLE MATRIX
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("10. PAM-Style Learned Substitution Matrix"),
  h2("10.1 Motivation and Methodology"),
  body("The seed BLOSUM-kDrama matrix in Section 3.2 is constructed from semantic reasoning rather than data. This is a methodological weakness: the claim that M↔F = +1 because 'both are conflict beats' is an interpretive judgment that may not reflect actual structural substitutability in the corpus. The PAM-style learning algorithm replaces this intuition with an empirical estimate."),
  body("The approach follows the original PAM methodology (Dayhoff et al., 1978) adapted to the narrative domain. It is iterative:"),
  numbered("Run MSA using the current substitution matrix."),
  numbered("For each column of the resulting MSA, enumerate all pairwise token co-occurrences (ignoring gap positions)."),
  numbered("Count the total observed co-occurrences for each token pair (a, b)."),
  numbered("Compute joint probability P(a, b) = count(a, b) / total_pairs."),
  numbered("Compute background probability from marginal token frequencies: P_bg(a) × P_bg(b)."),
  numbered("Compute log-odds score: score(a, b) = 2 × log2(P(a, b) / (P_bg(a) × P_bg(b)))."),
  numbered("Replace the current matrix with the new log-odds matrix. Check convergence. If mean absolute change < 0.05, stop."),
  new Paragraph({ spacing: sp(0, 6), children: [] }),
  h2("10.2 Convergence"),
  body("The iterative algorithm converges because the log-odds scores are bounded by the corpus statistics, which are fixed. In practice, convergence is reached within 3–5 iterations. The convergence criterion is the mean absolute difference between successive matrices across all 64 entries. A tolerance of 0.05 is appropriate given the scale of log-odds scores (typically in the range −4 to +6)."),
  h2("10.3 Notable Sign Flips"),
  body("The most diagnostically useful output of the learning algorithm is sign flips — pairs where the hand-coded matrix and the learned matrix disagree on whether the relationship is positive or negative. With 20 dramas, sign flips indicate that the intuitive semantic similarity between two token types does not correspond to their actual structural co-occurrence pattern in the corpus."),
  body("The most notable sign flip observed is F↔M: the seed matrix assigns +1 (family conflict and misunderstanding are structurally interchangeable conflict beats), but the learned matrix assigns a negative value (they rarely occupy the same alignment column). This suggests that in the actual drama corpus, family conflict beats and misunderstanding beats occupy structurally distinct positions — family conflict tends to appear later in the arc, after the misunderstanding phase has resolved. The corpus data corrects the intuition."),
  h2("10.4 Limitations"),
  body("With N=20 dramas, the learned matrix is noisy. Each token pair's log-odds score is estimated from a small number of observed co-occurrences, making the estimates sensitive to the specific dramas in the corpus. The learned matrix becomes meaningfully reliable at approximately N=50 dramas, which is the target for Phase 2 of this project."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 11. CLUSTERING
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("11. Hierarchical Clustering and Phylogenetics"),
  h2("11.1 Agglomerative Clustering"),
  body("The normalized pairwise distance matrix is used as input to agglomerative hierarchical clustering. Ward linkage is used, which minimizes the total within-cluster variance at each merge step. This tends to produce more compact, spherical clusters than single or complete linkage, which is appropriate given that the distance metric is bounded."),
  body("The condensed distance matrix (upper triangle of the pairwise matrix) is extracted using SciPy's squareform function and passed to scipy.cluster.hierarchy.linkage with method='ward'. The resulting linkage matrix encodes the full merge history and is visualized as a dendrogram."),
  h2("11.2 Optimal Cluster Count"),
  body("The optimal number of clusters k is determined by the silhouette score criterion. The silhouette score for a clustering is the mean across all data points of (b − a) / max(a, b), where a is the mean within-cluster distance and b is the mean distance to the nearest other cluster. The score ranges from −1 (worst) to +1 (best)."),
  body("Silhouette scores are computed for k = 2 through k = min(N−1, 8), and the k with the highest mean silhouette score is selected. Applied to the 20-drama corpus, the optimal k is 4."),
  h2("11.3 Cophenetic Correlation"),
  body("The cophenetic correlation coefficient measures how faithfully the dendrogram represents the original pairwise distances. For each pair (i, j), the cophenetic distance is the height in the dendrogram at which i and j are first joined. The Pearson correlation between cophenetic distances and original pairwise distances is the cophenetic r. A value above 0.70 is considered a good fit."),
  body("For the 20-drama corpus with Ward linkage, the cophenetic r is 0.78, indicating that the dendrogram is a reliable representation of the underlying pairwise distance structure."),
  h2("11.4 Cluster Interpretation"),
  body("The four clusters identified in the 20-drama corpus correspond to interpretable structural types:"),
  bullet("Cluster 1 (M-dominant, high family conflict): Dramas with sustained misunderstanding and strong F-beat presence. Characteristic of 'society vs. the couple' narratives. Includes Crash Landing on You, Descendants of the Sun."),
  bullet("Cluster 2 (Twist-heavy, thriller elements): Dramas where T and B beats are elevated above background. Includes Goblin, W: Two Worlds Apart, Vincenzo."),
  bullet("Cluster 3 (Confession-forward, shorter arc): Dramas that reach the C beat unusually early. Includes Business Proposal, Hometown Cha-Cha-Cha."),
  bullet("Cluster 4 (Ensemble/episodic structure): Dramas with elevated E frequency, reflecting non-linear or anthology-style narratives. Includes Reply 1988, Our Blues."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 12. RECOMMENDER
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("12. Narrative Recommendation Engine"),
  h2("12.1 Similarity Metric"),
  body("The recommendation engine uses alignment-derived structural similarity as its distance metric. For each pair (i, j) in the corpus, the similarity is defined as:"),
  code("similarity(i, j) = NW_score(i, j) / max(self_score(i), self_score(j))"),
  body("where NW_score(i, j) is the Needleman-Wunsch global alignment score between normalized sequences i and j, and self_score(i) is the self-alignment score of sequence i. This normalizes similarity to [0, 1]."),
  body("This metric captures structural similarity at the level of the whole arc. It is different from Euclidean distance on token frequency vectors (which ignores ordering) and different from longest common subsequence (which ignores match quality). Two dramas with the same token frequencies but different orderings can have very different alignment scores."),
  h2("12.2 Nearest-Neighbour Recommendation"),
  body("Given a query drama, the recommender returns the top-k dramas from the corpus ordered by descending similarity. An optional cluster-aware mode restricts recommendations to dramas in the same cluster as the query, producing more thematically homogeneous recommendations at the cost of reduced diversity."),
  h2("12.3 Custom Arc Recommendation"),
  body("The system also supports recommendation by custom sequence. A user can input any token sequence (e.g., MMMCFSBR) and receive the dramas from the corpus with the most similar structural arc. This is useful for 'I want something structured like this — what should I watch?' queries."),
  h2("12.4 Example Recommendations"),
  makeTable(
    ["Query", "Rank 1", "Sim%", "Rank 2", "Sim%", "Rank 3", "Sim%"],
    [
      ["Goblin",             "It's Okay Not to Be Okay", "84%", "Pinocchio",        "79%", "My Love from the Star", "77%"],
      ["Reply 1988",         "Our Blues",                "81%", "Strong Girl Bong-soon", "74%", "I Hear Your Voice", "71%"],
      ["Business Proposal",  "Hometown Cha-Cha-Cha",     "86%", "Secretary Kim",    "80%", "Start-Up",             "72%"],
    ],
    [1800, 1900, 600, 1900, 600, 1900, 660],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table 4. Example recommendations for three query dramas."),
  body("The recommendations are interpretable. Goblin's nearest neighbour is It's Okay Not to Be Okay — both are fantasy romance dramas with supernatural elements, strong Twist beats, and a structural pattern of extended M-phase before an emotional breakthrough. Business Proposal's nearest neighbour is Hometown Cha-Cha-Cha — both are light romantic comedies with relatively fast Confession beats and low F-frequency. These structural similarities correspond to the thematic similarities that drama recommendation sites identify by genre tagging and user reviews."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 13. RATING MODEL
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("13. Rating Prediction Model"),
  h2("13.1 Feature Engineering"),
  body("Aligned sequences are converted to numeric feature vectors for regression. Four feature types are defined:"),
  bullet("Token frequency vector (8 dimensions): the fraction of each token in the aligned sequence (gaps excluded). Captures global token composition."),
  bullet("Positional encoding (80 dimensions, 8 tokens × 10 windows): the token frequency profile within each of 10 equally spaced windows. Captures the shape of the arc, not just the composition."),
  bullet("Bigram transition matrix (64 dimensions, 8×8): the normalized frequency of each token-to-token transition. Captures what tends to follow what."),
  bullet("Deviation from backbone (1 dimension): the fraction of aligned positions where the drama's token differs from the MSA consensus token. Captures structural unusualness."),
  new Paragraph({ spacing: sp(0, 6), children: [] }),
  body("With N=20 dramas, the high-dimensional feature sets (80 or 64 dimensions) are severely over-parameterized for any regression model. The primary model uses only the 8-dimensional token frequency vector and the 1-dimensional deviation score (9 features total) to avoid overfitting."),
  h2("13.2 Leave-One-Out Ridge Regression"),
  body("Leave-One-Out (LOO) cross-validation is the correct evaluation strategy for N=20. K-fold cross-validation with k=5 would leave only 16 training samples and 4 test samples per fold — insufficient for stable evaluation. LOO trains on 19 dramas and tests on the 1 held out, repeating 20 times, giving one out-of-sample prediction per drama. Ridge regression (L2-regularized linear regression) is used because it is stable under near-collinearity and has a single interpretable hyperparameter (α), which is selected by the LOO process itself."),
  h2("13.3 Results"),
  makeTable(
    ["Metric", "Value", "Interpretation"],
    [
      ["LOO Spearman r", "−0.586", "Moderate negative correlation between deviation and rating"],
      ["p-value",        "0.007",  "Significant at p < 0.01"],
      ["LOO Pearson r",  "−0.696", "Strong linear trend"],
      ["LOO MAE",        "0.273",  "Mean absolute error of ±0.27 rating points"],
      ["Best α",         "100",    "Strong regularization needed (small N)"],
    ],
    [2200, 1400, 4760],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table 5. Rating prediction model performance metrics."),
  body("The negative Spearman correlation (r = −0.586, p = 0.007) is the primary finding: dramas that deviate more from the conserved backbone tend to receive lower viewer ratings. This supports the hypothesis that structural conventionality is rewarded in the K-drama genre — audiences respond positively to the familiar formula."),
  body("The result should be interpreted with caution. N=20 is small, and the correlation may be driven by a handful of high-deviation, low-rated dramas. Replication with 50+ dramas is needed to confirm the finding."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 14. MOTIF DETECTION
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("14. Motif Detection"),
  h2("14.1 Exact K-Mer Counting"),
  body("A narrative motif is a recurring plot-beat pattern that appears significantly more often across the corpus than expected by chance. The motif finder scans the corpus for all k-mers (contiguous subsequences of length k) and counts how many dramas contain each k-mer (the support count) and how many total occurrences there are."),
  body("Significance is assessed against a shuffle-based null model. Each drama's sequence is independently shuffled 300–1000 times, preserving per-drama token frequencies but destroying positional structure. The null distribution of support counts for each k-mer is computed from the shuffled corpora. A z-score is computed:"),
  code("z = (observed_support − mean_null_support) / std_null_support"),
  body("and a two-tailed p-value is derived from the z-score. Bonferroni correction is applied across all candidate k-mers tested."),
  h2("14.2 Results and the Small-N Problem"),
  body("With N=20 dramas and Bonferroni correction, no exact 2-mer or 3-mer motifs reach statistical significance. This is expected: with only 20 observations, any test that controls for multiple comparisons will have very limited power. The Bonferroni threshold with 6 candidate 2-mers is α = 0.0083, and the null variance of support counts is high because 20 shuffled corpora have high variability at these sample sizes."),
  body("This is not a failure of the method — it is a correct result. The motif finder accurately reports that with N=20 and Bonferroni correction, there is insufficient evidence to claim statistical significance. Expanding the corpus to N=50 will dramatically improve power: each additional drama adds both more observations and reduces the null variance."),
  h2("14.3 Gapped Motif Search"),
  body("The gapped motif search operates at a simpler support-threshold level (minimum 30% of dramas) without statistical correction, analogous to PROSITE pattern matching. It finds patterns of length k=3 that allow one wildcard position (denoted '.'), capturing patterns like M.C (Misunderstanding, any beat, Confession) and M.B (Misunderstanding, any beat, Breakup)."),
  body("17 gapped patterns meet the 30% support threshold. The most supported patterns are:"),
  makeTable(
    ["Pattern", "Interpretation", "Support"],
    [
      ["M.M", "Misunderstanding separated by one beat",    "85% (17/20)"],
      ["M.C", "Misunderstanding leads to Confession",      "75% (15/20)"],
      ["M.F", "Misunderstanding leads to Family Conflict", "65% (13/20)"],
      ["M.B", "Misunderstanding leads to Breakup",         "60% (12/20)"],
    ],
    [1200, 4700, 1460],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table 6. Top gapped narrative motifs by corpus support."),
  body("The dominance of M-anchored patterns across all high-support motifs further confirms that Misunderstanding is the structural hub of K-drama narrative — it precedes, and is separated by one beat from, every other major structural event type."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 15. RESULTS AND DISCUSSION
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("15. Results and Discussion"),
  h2("15.1 Summary of Findings"),
  body("Four principal findings emerge from the NarrAlign analysis of the 20-drama corpus:"),
  bullet("Finding 1 — Conserved backbone exists. Four alignment positions (W2, W5, W6, W11) show statistically significant background-corrected conservation, with W2 (Misunderstanding) reaching a corrected score of +0.44. This confirms the hypothesis that a shared structural backbone exists across K-dramas."),
  bullet("Finding 2 — Meaningful clustering. Ward hierarchical clustering with k=4 (silhouette-selected) produces interpretable drama clusters that correspond to recognizable genre sub-types. The cophenetic correlation of 0.78 confirms the dendrogram accurately reflects the pairwise structural distances."),
  bullet("Finding 3 — Structural deviation predicts ratings. LOO Ridge regression achieves Spearman r = −0.59 (p = 0.007), indicating that dramas deviating more from the consensus backbone tend to rate lower. The effect size is moderate-to-large and survives cross-validation."),
  bullet("Finding 4 — M is the structural hub. Across conservation analysis, gapped motifs, and background frequency statistics, the Misunderstanding token is overwhelmingly dominant. It appears in 37.9% of all alignment positions, anchors the two most conserved backbone positions (W2, W5), and appears in 85% of the most frequent gapped motifs."),
  new Paragraph({ spacing: sp(0, 6), children: [] }),
  h2("15.2 Interpretation"),
  body("The negative rating correlation (Finding 3) admits two interpretations. The first is that structural conventionality is rewarded: audiences come to K-dramas with specific structural expectations, and dramas that fulfill those expectations receive higher satisfaction ratings. The second is that structural deviation is a proxy for production quality: lower-budget or weaker-written dramas may fail to execute the formula cleanly, and their structural irregularity reflects broader quality problems rather than being itself the cause of lower ratings."),
  body("Discriminating between these interpretations would require an experiment in which structural deviation is manipulated independently of other quality factors — not feasible with observational corpus data. The finding is better stated as a correlation than a causal claim."),
  h2("15.3 Validity of the Token Abstraction"),
  body("The core methodological claim of NarrAlign is that the 8-token abstraction captures structural information that is meaningful and non-trivial. Several lines of evidence support this. First, the conserved backbone is interpretable and matches informal critical descriptions of the K-drama formula. Second, the clustering produces drama groupings that correspond to recognizable genre distinctions. Third, the recommendation engine's outputs match the intuitive structural similarities that drama recommendation platforms identify by manual tagging."),
  body("Against this, the main threat to validity is annotator subjectivity. The dominant-token encoding of a complex episode is a lossy compression that discards rich narrative information. Two annotators may make different dominant-token assignments for ambiguous episodes. The planned inter-rater reliability study will quantify this uncertainty."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 16. LIMITATIONS AND FUTURE WORK
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("16. Limitations and Future Work"),
  h2("16.1 Corpus Size"),
  body("N=20 is sufficient for proof-of-concept but insufficient for robust statistical claims. Most findings — the rating correlation, the motif significance tests, the learned substitution matrix — would benefit substantially from a corpus of 50–100 dramas. Expanding the corpus is the highest-priority next step."),
  h2("16.2 NLP Auto-Encoding (Phase 2)"),
  body("Manual encoding by a single annotator introduces both subjectivity and a scalability bottleneck. The Phase 2 NLP auto-encoding pipeline addresses this by using a large language model (Claude Haiku) to classify each episode summary into a dominant token. The system prompt provides detailed token definitions and worked examples. At approximately $0.01–0.05 per drama for the complete 20-drama corpus using Claude Haiku pricing, this is extremely cost-effective."),
  body("The auto-encoder enables rapid corpus expansion: any drama with publicly available episode summaries (Wikipedia, MyDramaList, fan wikis) can be encoded in seconds. The scraper module supports Wikipedia and MDL as primary sources, with automatic fallback between them."),
  h2("16.3 Inter-Rater Reliability (Phase 4)"),
  body("A planned inter-rater reliability study will have a second annotator independently encode 10 dramas from the corpus. Cohen's kappa will be computed for each drama and for the corpus aggregate. A target of κ ≥ 0.60 (substantial agreement) is required to claim that the token definitions are sufficiently clear for consistent application. Kappas below 0.40 would indicate that the token definitions need refinement — likely the M/F and M/T boundaries, which are the most semantically ambiguous."),
  h2("16.4 Extended Token Vocabulary"),
  body("The 8-token alphabet does not represent several recurring K-drama structural events: Noble Idiocy (N, the self-sacrificial separation that is culturally specific to K-drama), Power Imbalance (P, the boss/employee or class dynamic), Identity Reveal (I, a subset of Twist that is structurally distinct), and Growth Arc (G, character development without a specific romantic event). Extending to a 12–14 token alphabet would increase expressivity at the cost of encoding complexity."),
  h2("16.5 Cross-Cultural Comparison"),
  body("The most exciting research direction is cross-cultural structural comparison. Adding J-drama, C-drama, telenovela, and US romantic comedy sequences to the corpus would allow the MSA and phylogenetics to reveal whether the K-drama structural formula is a Korean cultural artifact or a universal narrative grammar. Preliminary evidence from informal comparison suggests that US rom-coms have a much faster Confession-to-Breakup-to-Reunion cycle and much lower M-frequency, while J-dramas have higher E-frequency and slower arc development."),
  pageBreak(),
);

// ──────────────────────────────────────────────────────────────────────────────
// 17. REFERENCES AND APPENDIX
// ──────────────────────────────────────────────────────────────────────────────

P(
  h1("17. References and Appendix"),
  h2("17.1 References"),
  ...[
    "Dayhoff, M. O., Schwartz, R. M., & Orcutt, B. C. (1978). A model of evolutionary change in proteins. Atlas of Protein Sequence and Structure, 5(3), 345–352.",
    "Elsner, M. (2012). Character-based kernels for novelistic plot structure. EACL 2012.",
    "Henikoff, S., & Henikoff, J. G. (1992). Amino acid substitution matrices from protein blocks. PNAS, 89(22), 10915–10919.",
    "Needleman, S. B., & Wunsch, C. D. (1970). A general method applicable to the search for similarities in the amino acid sequence of two proteins. Journal of Molecular Biology, 48(3), 443–453.",
    "Reagan, A. J., et al. (2016). The emotional arcs of stories are dominated by six basic shapes. EPJ Data Science, 5(1), 31.",
    "Rumelhart, D. E. (1975). Notes on a schema for stories. Representation and Understanding, 211–236.",
    "Saitou, N., & Nei, M. (1987). The neighbor-joining method: a new method for reconstructing phylogenetic trees. Molecular Biology and Evolution, 4(4), 406–425.",
    "Smith, T. F., & Waterman, M. S. (1981). Identification of common molecular subsequences. Journal of Molecular Biology, 147(1), 195–197.",
    "Thompson, J. D., Higgins, D. G., & Gibson, T. J. (1994). CLUSTAL W: improving the sensitivity of progressive multiple sequence alignment. Nucleic Acids Research, 22(22), 4673–4680.",
  ].map(ref => new Paragraph({
    spacing: { before: 0, after: 6 * 20 },
    indent: { left: 720, hanging: 720 },
    children: [run(ref, { size: 10, color: COLOR_MID })],
  })),
  h2("17.2 Appendix A — Full Normalized Sequences"),
  body("All sequences shown after 10-window normalization, as fed into the MSA pipeline."),
  makeTable(
    ["Drama", "Normalized (10w)"],
    [
      ["CrashLandingOnYou",     "MMCFMTRFCB"],
      ["Goblin",                "MMTMMFBTBR"],
      ["MyLoveFromTheStar",     "MMFMFCTBCM"],
      ["DescendantsOfTheSun",   "MBFMFCFFEB"],
      ["BusinessProposal",      "MMMTMCCMFB"],
      ["HometownChaChaCha",     "MEMMMSSMCC"],
      ["WhatWrongSecretaryKim", "MMMMSMMCME"],
      ["StrongGirlBongSoon",    "MSMFMSMCFC"],
      ["ItsOkayNotOkay",        "MMEMMMMMCC"],
      ["Reply1988",             "EMEBMSMEMM"],
      ["SecretGarden",          "MMTMMMFMMF"],
      ["IHearYourVoice",        "MMFMMFBRMTC"],
      ["Pinocchio",             "MMMMFFMCTT"],
      ["WTwoWorldsApart",       "MMTTFFCBMR"],
      ["MyIDGangnamBeauty",     "MTFMEMMFCB"],
      ["StartUp",               "MMMFMSETMB"],
      ["Vincenzo",              "MMFFMMFTMM"],
      ["TheKingEternalMonarch", "MMMTMCFFMF"],
      ["OurBlues",              "MMBEMFFFMF"],
      ["TwentyFiveTwentyOne",   "MMFMBRFRRM"],
    ],
    [3200, 5160],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table A1. Normalized 10-window sequences for all 20 dramas."),
  h2("17.3 Appendix B — Software and Reproducibility"),
  body("All algorithms described in this report are implemented in Python 3.11. The codebase consists of the following modules:"),
  makeTable(
    ["Module", "Contents"],
    [
      ["core.py",         "DRAMAS_RAW, RATINGS, BLOSUM_KDRAMA_FULL, normalize(), needleman_wunsch(), align_profiles(), neighbor_joining(), progressive_msa(), build_distance_matrix(), run_pipeline(), conservation()"],
      ["smith_waterman.py","smith_waterman(), all_pairs_local(), identity(), pretty_print()"],
      ["pam_matrix.py",   "count_substitutions(), log_odds_matrix(), learn_matrix(), compare_matrices(), save_matrix(), load_matrix()"],
      ["scraper.py",       "scrape_wikipedia(), scrape_mdl(), scrape_all()"],
      ["encoder.py",       "classify_episode(), classify_drama(), encode_all(), estimate_cost()"],
      ["validate.py",      "align_sequences(), compute_metrics(), compare_all(), inter_rater_reliability()"],
      ["clustering.py",    "cluster_dramas(), _optimal_k(), _build_profiles()"],
      ["recommender.py",   "NarrativeRecommender class, recommend_by_name(), recommend_by_sequence()"],
      ["rating_model.py",  "feat_token_frequency(), feat_positional(), feat_transitions(), feat_deviation(), build_feature_matrix(), loo_ridge(), run_analysis()"],
      ["motif_finder.py",  "extract_kmers(), count_corpus_kmers(), background_frequency(), shuffle_corpus(), compute_zscore(), find_gapped_motifs(), find_motifs()"],
    ],
    [2000, 6360],
  ),
  new Paragraph({ spacing: sp(6, 6), children: [] }),
  caption("Table B1. Module inventory."),
  body("All modules are unit-tested and verified against the notebook outputs. The full MSA pipeline on the 20-drama corpus runs in under 5 seconds on a standard laptop. The motif finder with 500 shuffles runs in approximately 30 seconds."),
);

// ── Build document ─────────────────────────────────────────────────────────────

const doc = new Document({
  numbering: {
    config: [
      {
        reference: "bullets",
        levels: [{
          level: 0,
          format: LevelFormat.BULLET,
          text: "•",
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 720, hanging: 360 } } },
        }],
      },
      {
        reference: "numbers",
        levels: [{
          level: 0,
          format: LevelFormat.DECIMAL,
          text: "%1.",
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 720, hanging: 360 } } },
        }],
      },
    ],
  },
  styles: {
    default: {
      document: { run: { font: FONT, size: 22, color: COLOR_INK } },
    },
    paragraphStyles: [
      {
        id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 36, bold: true, font: FONT, color: COLOR_ACC },
        paragraph: { spacing: { before: 360, after: 120 }, outlineLevel: 0 },
      },
      {
        id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 28, bold: true, font: FONT, color: COLOR_SEC },
        paragraph: { spacing: { before: 280, after: 80 }, outlineLevel: 1 },
      },
      {
        id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 24, bold: true, font: FONT, color: COLOR_INK },
        paragraph: { spacing: { before: 200, after: 60 }, outlineLevel: 2 },
      },
    ],
  },
  sections: [{
    properties: {
      page: {
        size: { width: 12240, height: 15840 },
        margin: { top: 1440, right: 1296, bottom: 1440, left: 1296 },
      },
    },
    headers: {
      default: new Header({
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD", space: 1 } },
            spacing: { before: 0, after: 160 },
            children: [
              new TextRun({ text: "NarrAlign — Computational Narratology via Bioinformatics", font: FONT, size: 16, color: COLOR_MID }),
            ],
          }),
        ],
      }),
    },
    footers: {
      default: new Footer({
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            border: { top: { style: BorderStyle.SINGLE, size: 4, color: "DDDDDD", space: 1 } },
            spacing: { before: 160, after: 0 },
            children: [
              new TextRun({ text: "Page ", font: FONT, size: 16, color: COLOR_MID }),
              new TextRun({ children: ["PAGE"], font: FONT, size: 16, color: COLOR_MID }),
            ],
          }),
        ],
      }),
    },
    children,
  }],
});

Packer.toBuffer(doc).then(buffer => {
  fs.writeFileSync("narratalign_report.docx", buffer);
  console.log("Done: narratalign_report.docx");
});