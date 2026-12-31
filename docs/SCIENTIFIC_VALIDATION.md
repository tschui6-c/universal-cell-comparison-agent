# UCCA Scientific Validation & Benchmark Specification

## 1. Validation Principles

UCCA strictly prohibits:
1. Evaluating scientific correctness solely via LLM self-assessment.
2. Fabricating statistical outputs or substituting mock p-values when input data are missing, single-replicate, or biologically incompatible.
3. Conflating bulk RNA-seq replicates with single-cell observations without warning about pseudoreplication.

Every statistical output carries:
- **Exact method name & formula** (e.g., Welch's two-sample t-test on log2(CPM+1) with Benjamini-Hochberg FDR; Mann-Whitney U rank-sum test with tie correction).
- **Explicit statistical assumptions & limitation flags** (e.g., sample size $n < 3$ per group flagged as underpowered; batch confounding flagged when treatment perfectly correlates with batch).
- **Epistemic tier classification**: `DIRECT_OBSERVATION`, `STATISTICAL_RESULT`, `DATABASE_ANNOTATION`, `LITERATURE_EVIDENCE`, or `AI_HYPOTHESIS`.

---

## 2. Benchmark Reference Datasets (Included in `tests/fixtures/`)

### Benchmark A: Synthetic Bulk RNA-seq Reference (`bulk_interferon_response.csv`)
- **Design**: 2 experimental groups (`IFN_Treated`, `Control`), $n = 4$ biological replicates per group, 40 curated human genes (including known interferon-stimulated genes `ISG15`, `IFIT1`, `IFIT3`, `MX1`, `OAS1`, `STAT1`, `IRF7`, `CXCL10`; housekeeping controls `ACTB`, `GAPDH`, `RPL13A`, `B2M`; and downregulated cell-cycle genes `MKI67`, `TOP2A`, `CDK1`, `CCNB1`).
- **Expected Ground Truth**:
  - Interferon-stimulated genes show $\log_2\text{FC} > 2.0$ and $\text{FDR} < 0.01$ with 100% Leave-One-Out (LOO) stability.
  - Housekeeping genes show $|\log_2\text{FC}| < 0.3$ and $\text{FDR} > 0.2$.
  - Pathway enrichment identifies **Interferon Signaling (R-HSA-913531)** and **Defense Response to Virus (GO:0051607)** as top enriched pathways ($\text{FDR} < 0.01$).

### Benchmark B: Single-Cell RNA-seq Reference (`scrna_pbmc_subset.csv`)
- **Design**: 36 single cells across 3 canonical PBMC lineages:
  - `T_cells` (`CD3D`, `CD3E`, `IL7R`, `TCF7`)
  - `B_cells` (`MS4A1`, `CD79A`, `CD79B`, `HLA-DRA`)
  - `Monocytes` (`LYZ`, `S100A8`, `S100A9`, `CD14`, `FCGR3A`)
- **Expected Ground Truth**:
  - Automatic Cell Identification maps clusters to **T cell (`CL:0000084`)**, **B cell (`CL:0000236`)**, and **Monocyte (`CL:0000576`)** using marker enrichment evidence (not LLM guessing).
  - Wilcoxon rank-sum differential expression between T cells and B cells ranks `CD3D`/`CD3E` strongly positive and `MS4A1`/`CD79A` strongly negative ($\text{FDR} < 0.05$).

### Benchmark C: Incompatible & Edge-Case Datasets
1. **Cross-Species Unmapped (`mouse_vs_human.csv`)**: Human (`TP53`, `CD3D`) vs Mouse (`Trp53`, `Cd3d`) triggers `LIMITED_COMPARABILITY` or `NOT_COMPARABLE` without orthology mapping.
2. **Underpowered Bulk (`single_replicate.csv`)**: $n = 1$ per group refuses to compute parametric p-values and outputs fold-change as descriptive observation only with mandatory warning.
3. **Missing Modality**: Requesting spatial or microscopy comparison on RNA-seq-only input marks those Skills as `UNAVAILABLE (Missing Modality)` instead of failing or fabricating results.

---

## 3. Cross-Language Numerical Verification Protocol

Our automated test suite (`tests/scientific_validation/`) verifies that:
1. Node.js production Welch t-test p-values match Python `scipy.stats.ttest_ind(..., equal_var=False)` within $|\Delta p| < 10^{-6}$.
2. Node.js Mann-Whitney U / Wilcoxon rank-sum p-values match Python `scipy.stats.mannwhitneyu` within $|\Delta p| < 10^{-4}$ (normal approximation with tie correction).
3. Benjamini-Hochberg FDR values match exact step-up monotonicity constraints ($0 \le q_i \le 1$, $q_{(i)} \le q_{(i+1)}$).
4. Hypergeometric ORA p-values match `scipy.stats.hypergeom.sf(k - 1, M, n, N)` within $|\Delta p| < 10^{-6}$.
