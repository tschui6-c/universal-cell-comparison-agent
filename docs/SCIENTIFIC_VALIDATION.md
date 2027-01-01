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
  - Pathway enrichment identifies **HALLMARK_INTERFERON_ALPHA_RESPONSE** ($\text{NES} > 1.2$, permutation $p \le 0.05$, leading-edge includes `ISG15`), **Interferon Signaling (R-HSA-913531)**, and suppressed **HALLMARK_G2M_CHECKPOINT** ($\text{NES} < -1.0$).
  - Upstream TF Activity (ULM) infers **STAT1** / **IRF7** activation ($t > 2.5$) and **E2F1** / **FOXM1** repression ($t < -2.0$).
  - Cell Cycle Phase Scoring flags `confoundingAlert: true` due to interferon-induced G2/M suppression relative to proliferating controls.
  - WGCNA-lite Spearman Co-Expression Network discovers significant co-regulated modules ($|\rho| \ge 0.70, p \le 0.05$) and ranks weighted degree centrality ($k_{\text{Total}}$) Hub genes.

### Benchmark B: Single-Cell RNA-seq Reference (`scrna_pbmc_subset.csv`)
- **Design**: 24 single cells across 3 canonical PBMC lineages:
  - `Cluster_A` — T cells (`CD3D`, `CD3E`, `IL7R`, `TCF7`)
  - `Cluster_B` — B cells (`MS4A1`, `CD79A`, `CD79B`, `HLA-DRA`)
  - `Cluster_C` — Monocytes (`LYZ`, `S100A8`, `S100A9`, `CD14`, `FCGR3A`)
- **Expected Ground Truth**:
  - Automatic Cell Identification maps clusters to **T cell (`CL:0000084`)**, **B cell (`CL:0000236`)**, and **Monocyte (`CL:0000576`)** using marker enrichment evidence (deterministic local rules, not LLM guessing).
  - Wilcoxon rank-sum differential expression between T cells and B cells ranks `MS4A1`/`CD79A` strongly positive in B cells and `CD3D`/`CD3E` strongly positive in T cells ($\text{FDR} < 0.01$).
  - Cell–Cell Communication detects directed cognate Ligand–Receptor signaling (e.g., `HLA-DRA → CD3D/CD3E`, `S100A8/S100A9 → CD14`) with 300-step label-permutation p-values while refusing to fabricate pairs on datasets lacking matched ligands/receptors.

### Benchmark C: Incompatible & Edge-Case Datasets
1. **Cross-Species Unmapped (`mouse_orthology_mismatch.csv`)**: Human (`TP53`, `CD3D`) vs Mouse (`Trp53`, `Cd3d`) triggers `NOT_COMPARABLE` without orthology mapping and blocks DE execution.
2. **Underpowered Bulk (`n = 1` per group)**: Refuses to compute parametric p-values and outputs fold-change as descriptive observation (`DIRECT_OBSERVATION`) only with mandatory warning.
3. **Missing Modality / Heavyweight Containers**: Requesting spatial, microscopy, RNA velocity (`trajectory_rna_velocity`), or multi-omics (`multiomics_alignment`) on standard RNA-seq marks those Skills as `UNAVAILABLE` instead of fabricating results.

---

## 3. Cross-Language Numerical Verification Protocol (`tests/python/test_scientific_validation.py`)

Our automated test suite verifies that:
1. Node.js production **DESeq2 Median-of-Ratios + Welch t-test** `log2FC`, `pValue`, and `FDR` match Python `scipy.stats.ttest_ind(..., equal_var=False)` within $|\Delta p| < 10^{-6}$.
2. Node.js **Mann-Whitney U / Wilcoxon rank-sum** p-values match `scipy.stats.mannwhitneyu` (normal approximation with tie correction).
3. **Benjamini-Hochberg FDR** values satisfy exact step-up monotonicity constraints ($0 \le q_i \le 1$, $q_{(i)} \le q_{(i+1)}$) while preserving `null` entries cleanly.
4. **Hypergeometric ORA** p-values match `scipy.stats.hypergeom.sf(k - 1, M, K, N)` within $|\Delta p| < 10^{-6}$.
5. **Spearman Rank Correlation** (`rho` & two-tailed `pValue`) matches `scipy.stats.spearmanr` within $|\Delta \rho| < 10^{-6}$ and $|\Delta p| < 10^{-5}$.
6. **Univariate Linear Model (ULM) TF Activity** OLS slope $t$-statistic and two-tailed $p$-value match `scipy.stats.linregress` within $|\Delta p| < 10^{-5}$.
7. **Pre-ranked Permutation GSEA** (`ES`, `NES`, `pValue`, `Leading-Edge`) is 100% deterministic under seeded Mulberry32 PRNG.
