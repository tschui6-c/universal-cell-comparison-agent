# UCCA Plan A Feedback & Enhancement Design: Conditional Cross-Species 1:1 Ortholog Comparison

> **Status**: `PROPOSED / ROADMAP`  
> **Target Repository**: `tschui6-c/universal-cell-comparison-agent` (UCCA Plan A — Live Cloud Run Starter Tier)  
> **Affected Modules**: `src_server/optimization/`, `src_server/orchestrator/engine.js`, `src_server/planning/engine.js`, `src/components/ComparisonWizard.tsx`, `tests/node/ucca.test.mjs`  
> **Recorded Date**: 2027-01-01  

---

## 1. Current Behavior & Motivation

Currently, [`src_server/planning/engine.js`](../src_server/planning/engine.js) (`assessComparability`) detects cross-species inputs (e.g., `Homo sapiens` vs `Mus musculus`, validated by `tests/fixtures/mouse_orthology_mismatch.csv`) and strictly classifies `biological_identity` as `NOT_COMPARABLE`, preventing misleading direct cross-species differential expression.

To support translational animal-model-to-human evaluation (e.g., verifying whether mouse perturbation signatures recapitulate human biology) without adding UI noise to regular same-species analyses, this enhancement introduces a **strictly conditional, opt-in 1:1 ortholog conversion flow** compatible with the lightweight Cloud Run Starter Tier footprint (`< 250 MiB`).

---

## 2. Conditional Visibility Rule (Core UX Requirement)

The cross-species ortholog conversion option MUST be **strictly contextual / selective** — never permanently displayed on Checkpoint 1:

| Detected Input Condition | Checkpoint 1 UI Behavior | Comparability Result |
| :--- | :--- | :--- |
| **Same species** (e.g., Human vs Human) | **Completely hidden** (zero extra controls) | Normal same-species flow |
| **Cross-species, 0 verified 1:1 ortholog hits** (unsupported species pair or zero overlap) | **Switch hidden**; displays clear notice that no verified 1:1 ortholog mapping was found | Remains `NOT_COMPARABLE` |
| **Cross-species AND verified 1:1 ortholog hits detected** (`matched1to1Count >= 1`) | **Dynamically displays** an optional switch (`default: OFF`) + transparent mapping-loss preview | Remains `NOT_COMPARABLE` if unchecked; upgrades to **`COMPARABLE_WITH_ADJUSTMENT`** if researcher explicitly enables it |

---

## 3. Actionable Engineering Plan for UCCA Plan A (Node.js + React + Starter Tier)

### Phase A: Lightweight 1:1 Ortholog Mapper & Conditional Checkpoint 1 UI
1. **New Server Module (`src_server/optimization/orthologMapper.js`)**:
   - Bundle a compact, versioned **Ensembl BioMart / HCOP high-confidence Human–Mouse 1:1 ortholog lookup JSON** (`< 200 KB` gzipped, preserving Cloud Run Starter Tier budget).
   - Provide `probeCrossSpeciesOrthologs(datasets)`:
     - Checks whether multiple species exist across attached datasets.
     - Matches genes strictly against verified **1:1** ortholog pairs (handling non-trivial symbol pairs like `Fgf15` ↔ `FGF19` and `Trp53` ↔ `TP53` without naive case-uppercasing).
     - Explicitly separates and counts:
       - `matched1to1Count` & coverage `%`
       - `excludedParalogCount` (1:many / many:many gene families)
       - `unmappedSpeciesSpecificCount` (e.g., Human `CXCL8`/`IL8` absent in mouse) + sample lost gene list.
2. **Orchestrator & Checkpoint 1 (`src_server/orchestrator/engine.js` & `src/components/ComparisonWizard.tsx`)**:
   - Attach `orthologProbe` to the Checkpoint 1 payload whenever `datasets.length >= 2`.
   - In [`ComparisonWizard.tsx`](../src/components/ComparisonWizard.tsx), render the opt-in checkbox **only when** `orthologProbe.crossSpeciesDetected && orthologProbe.matched1to1Count > 0`.
   - On `POST /api/v1/comparisons/:id/optimize-data`, if `enableOrthologMapping === true`, generate standardized 1:1-aligned gene namespaces while preserving the immutable SHA-256 raw datasets untouched.
3. **Comparability Upgrade (`src_server/planning/engine.js`)**:
   - When `orthologMappingApplied === true`, upgrade `biological_identity` from `NOT_COMPARABLE` to **`COMPARABLE_WITH_ADJUSTMENT`** (never `DIRECTLY_COMPARABLE`), recording the Ensembl/HCOP version, mapped count, and dropped-gene loss statistics in Report Sections 5, 8, and 15.

### Phase B: Scientifically Sound Cross-Species Statistical Mode
- **Never pool raw Human and Mouse counts directly in a two-sample t-test** (species baseline, gene length, and annotation differences create false positives).
- **Recommended Mode — Within-Species Effect-Size & Pathway Concordance**:
  - Run `Query vs Reference` differential expression independently inside each species (`log2FC`, `FDR`, Pathway ORA/ES).
  - Align the two results on matched 1:1 orthologs to render a **4-Quadrant Concordance SVG Scatter Plot** (Up-Up, Down-Down, Opposite-Direction Divergence) + **Spearman rank correlation** + cross-species Pathway ES concordance.

### Phase C: Automated Verification (`tests/node/ucca.test.mjs`)
- Verify same-species datasets set `orthologProbe.showOption = false`.
- Verify cross-species datasets with 0 matched orthologs keep `showOption = false` and `NOT_COMPARABLE`.
- Verify Human vs Mouse (`bulk_interferon_response.csv` vs `mouse_orthology_mismatch.csv`) sets `showOption = true` with accurate 1:1 match & loss counts, stays `NOT_COMPARABLE` when unchecked, and upgrades cleanly to `COMPARABLE_WITH_ADJUSTMENT` when explicitly enabled.
