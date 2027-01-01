# UCCA Implementation Status Tracker

> Last Updated: 2026-12-31
> Live Production Website: https://ucca-platform-164893739380.asia-southeast1.run.app (alternate: https://ucca-platform-ltxk2ry5nq-as.a.run.app)
> Active Google Cloud Project: `digital-seer-q4flp` (Starter Tier, `asia-southeast1`)
> Firestore Enterprise DB: `ucca-db` (Security Rules Score: **5/5** via `firebase-rules-auditor`, released)
> GitHub Repository: https://github.com/tschui6-c/universal-cell-comparison-agent (Public release)

Status legend: `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED` | `TESTED` | `BLOCKED` | `PENDING EXTERNAL CONFIGURATION`

---

## Phase Overview

| Phase | Scope | Status | Verified Test & Runtime Evidence |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Workspace Inspection, Cloud Provisioning & 7 Architecture Docs | `TESTED` | Starter Tier `digital-seer-q4flp` (`asia-southeast1`), Firestore `ucca-db`, Firebase Auth Google Sign-In enabled, 7 core docs authored. |
| **Phase 1** | Foundation (Web UI, Express API, Firebase Auth, Firestore, Storage) | `TESTED` | React 19 + TypeScript + Vite production build passes (`0` errors), `firestore.rules` audited `5/5` & released, immutable SHA-256 raw storage verified. |
| **Phase 2** | Data Ingestion, SSRF Guard & Data Optimization Engine | `TESTED` | CSV, TSV, TXT, XLSX, JSON, FASTA, H5AD/HDF5 header, PNG/JPEG header, semantic mapping, uncertain mapping detection, QC & SSRF/DNS-rebinding defenses tested (`15/15` Node tests pass). |
| **Phase 3** | Hybrid Cell Selection & Comparison Planning Engine | `TESTED` | Manual/Auto/Hybrid selection, 7 entity levels, Cell Ontology (`CL:...`) marker enrichment, conflict detection, 5-part planner & Checkpoints 1–3 tested. |
| **Phase 4** | Scientific MVP (Bulk RNA-seq, scRNA-seq, Pathway Enrichment) | `TESTED` | DESeq2 median-of-ratios + Welch t-test + BH-FDR + LOO stability + 2D PCA + scRNA Wilcoxon + Exact Hypergeometric ORA cross-validated against Python `scipy 1.18.1` (`< 1e-6`, `4/4` pytest pass). |
| **Phase 5** | Compute Router & GPU Provider Interface | `TESTED` | Active CPU worker & telemetry verified; External GPU Cloud (~USD 100 cap) & Institution Server adapters implemented and marked `PENDING EXTERNAL CONFIGURATION`. |
| **Phase 6** | Hybrid Privacy Architecture, Developer Console & Optimization Engine | `TESTED` | Fail-closed 3-tier whitelist, `MetadataPrivacyFilter` isolation, Developer RBAC (`403` for researchers), Security Policy Guard (`403` on security scopes), versioned config release & rollback tested. |
| **Phase 7** | Multi-Modal Stubs, 25-Table PostgreSQL/Docker Kit, CI & Live Deploy | `TESTED` | Deployed live on Cloud Run `ucca-platform` (`Ready: True`, 100% traffic), Firebase Auth domains registered, 25-table PostgreSQL migration + Docker Compose + GitHub CI pushed and published on GitHub. |

---

## External Dependencies & Pending Configurations

| Dependency | Status | Reason / Required Configuration |
| :--- | :--- | :--- |
| External Cloud GPU Provider (~USD 100) | `PENDING EXTERNAL CONFIGURATION` | User opted out for initial build; provider-independent adapter & budget tracker ready (`UCCA_GPU_*` env vars). |
| Optional External LLM Semantic Mapper | `PENDING EXTERNAL CONFIGURATION` | Disabled by default per privacy-first design; local ontology/dictionary mapper active (`UCCA_EXT_LLM_*` + 3-tier whitelist grant required). |
| S3-Compatible Object Storage | `PENDING EXTERNAL CONFIGURATION` | Local immutable SHA-256 storage active; S3/MinIO adapter configured via `UCCA_STORAGE_DRIVER=s3` + `S3_*`. |
| R Bioconductor (`DESeq2`/`edgeR`) / `CellProfiler` / `Squidpy` | `PENDING EXTERNAL CONFIGURATION` | Self-hosted Docker container adapters included; live Cloud Run Starter Tier runs SciPy-cross-validated pure-algorithm statistical implementations. |

---

## Planned Enhancements & User Feedback Roadmap

| Priority | Feature / Feedback Item | Target Modules | Status | Specification |
| :--- | :--- | :--- | :--- | :--- |
| **P1** | **Conditional Cross-Species 1:1 Ortholog Comparison (Ensembl BioMart / HCOP)** — Contextual Checkpoint 1 opt-in switch (rendered **only** when cross-species datasets detect verified 1:1 ortholog hits), transparent mapping-loss statistics, `COMPARABLE_WITH_ADJUSTMENT` upgrade, and within-species effect-size / pathway concordance mode | `src_server/optimization/`, `src_server/planning/engine.js`, `src/components/ComparisonWizard.tsx` | `PROPOSED` | [CROSS_SPECIES_ORTHOLOGY_FEEDBACK.md](./CROSS_SPECIES_ORTHOLOGY_FEEDBACK.md) |

