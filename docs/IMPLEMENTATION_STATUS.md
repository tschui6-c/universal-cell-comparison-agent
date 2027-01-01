# UCCA Implementation Status Tracker

> Last Updated: 2027-01-01 (v1.1.0 Scientific Upgrade)
> Live Production Website: https://ucca-platform-164893739380.asia-southeast1.run.app (alternate: https://ucca-platform-ltxk2ry5nq-as.a.run.app)
> Active Google Cloud Project: `digital-seer-q4flp` (Starter Tier, `asia-southeast1`)
> Firestore Enterprise DB: `ucca-db` (Security Rules Score: **5/5** via `firebase-rules-auditor`, released)
> GitHub Repository: https://github.com/tschui6-c/universal-cell-comparison-agent (Public release)

Status legend: `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED` | `TESTED` | `BLOCKED` | `PENDING EXTERNAL CONFIGURATION`

---

## Phase Overview

| Phase | Scope | Status | Verified Test & Runtime Evidence |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Workspace Inspection, Cloud Provisioning & 7 Architecture Docs | `TESTED` | Starter Tier `digital-seer-q4flp` (`asia-southeast1`), Firestore `ucca-db`, Firebase Auth Google Sign-In enabled, 7 core docs maintained. |
| **Phase 1** | Foundation (Web UI, Express API, Firebase Auth, Firestore, Storage) | `TESTED` | React 19 + TypeScript + Vite production build passes (`0` errors), `firestore.rules` audited `5/5` & released, immutable SHA-256 raw storage verified. |
| **Phase 2** | Data Ingestion, SSRF Guard, Custom `.gmt` & Data Optimization Engine | `TESTED` | CSV, TSV, TXT, XLSX, JSON, FASTA, Broad `.gmt`, H5AD/HDF5 header, PNG/JPEG header, semantic mapping, deterministic local rule/ontology QC & SSRF/DNS-rebinding defenses tested. |
| **Phase 3** | Hybrid Cell Selection & Comparison Planning Engine | `TESTED` | Manual/Auto/Hybrid selection, 7 entity levels, Cell Ontology (`CL:...`) marker enrichment, conflict detection, 5-part planner across 16 skills & Checkpoints 1–3 tested. |
| **Phase 4** | Scientific MVP + **v1.1 Scientific Expansion (16 Skills)** | `TESTED` | DESeq2 MoR + Welch t-test + BH-FDR + LOO + 2D PCA + scRNA Wilcoxon + **MSigDB Hallmark 50 (50 sets) + GO/Reactome (11) + Custom `.gmt` + 400-Perm GSEA NES** + **5 New Lightweight Skills** (ULM TF Regulon, Ligand–Receptor CellChat-lite, Tirosh Cell Cycle + Confounding Alert, 6-Axis AUCell Cell States, WGCNA-lite Spearman Hub Network). Verified: **19/19 Node tests + 6/6 Python SciPy cross-validation tests (`< 1e-5` / `< 1e-6`)**. |
| **Phase 5** | Compute Router & GPU Provider Interface | `TESTED` | Active CPU worker & telemetry verified; External GPU Cloud (~USD 100 cap) & Institution Server adapters implemented and marked `PENDING EXTERNAL CONFIGURATION`. |
| **Phase 6** | Hybrid Privacy Architecture, Developer Console & Optimization Engine | `TESTED` | Fail-closed 3-tier whitelist, `MetadataPrivacyFilter` isolation, Developer RBAC (`403` for researchers), Security Policy Guard (`403` on security scopes), versioned config release & rollback tested. |
| **Phase 7** | Heavyweight Adapters, 25-Table PostgreSQL/Docker Kit, CI & Live Deploy | `TESTED` | Heavyweight adapters (`trajectory_rna_velocity`, `multiomics_alignment`, `morphology_comparison`, `spatial_analysis`), 25-table PostgreSQL migration, Docker Compose & Cloud Run `ucca-platform` live deployment. |

---

## External Dependencies & Pending Configurations

| Dependency | Status | Reason / Required Configuration |
| :--- | :--- | :--- |
| External Cloud GPU Provider (~USD 100) | `PENDING EXTERNAL CONFIGURATION` | User opted out for initial build; provider-independent adapter & budget tracker ready (`UCCA_GPU_*` env vars). |
| Optional External LLM Semantic Mapper | `PENDING EXTERNAL CONFIGURATION` | Disabled by default per privacy-first design; deterministic local ontology/dictionary mapper active (`UCCA_EXT_LLM_*` + 3-tier whitelist grant required). |
| S3-Compatible Object Storage | `PENDING EXTERNAL CONFIGURATION` | Local immutable SHA-256 storage active; S3/MinIO adapter configured via `UCCA_STORAGE_DRIVER=s3` + `S3_*`. |
| Trajectory (`scVelo`/`Monocle3`) & Multi-Omics (`MOFA+`/`TotalVI`) Containers | `PENDING_EXTERNAL_CONTAINER` | Adapters (`skills/trajectory/velocity_adapter.py`, `skills/multiomics/alignment_adapter.py`) verify runtime availability and never fabricate outputs without self-hosted/GPU containers. |
| R Bioconductor (`DESeq2`/`edgeR`) / `CellProfiler` / `Squidpy` | `PENDING_EXTERNAL_CONTAINER` | Self-hosted Docker container adapters included; live Cloud Run Starter Tier runs SciPy-cross-validated pure-algorithm statistical implementations. |

---

## Planned Enhancements & User Feedback Roadmap

| Priority | Feature / Feedback Item | Target Modules | Status | Specification |
| :--- | :--- | :--- | :--- | :--- |
| **P1** | **Conditional Cross-Species 1:1 Ortholog Comparison (Ensembl BioMart / HCOP)** — Contextual Checkpoint 1 opt-in switch (rendered **only** when cross-species datasets detect verified 1:1 ortholog hits), transparent mapping-loss statistics, `COMPARABLE_WITH_ADJUSTMENT` upgrade, and within-species effect-size / pathway concordance mode | `src_server/optimization/`, `src_server/planning/engine.js`, `src/components/ComparisonWizard.tsx` | `PROPOSED` | [CROSS_SPECIES_ORTHOLOGY_FEEDBACK.md](./CROSS_SPECIES_ORTHOLOGY_FEEDBACK.md) |
