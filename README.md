# Universal Cell Comparison Agent (UCCA)

**Universal Cell Comparison Agent (UCCA)** is a modular, privacy-aware, scientifically rigorous bioinformatics platform for comparing cells, cell populations, cell types, cell clusters, cell states, cell lines, and experimental cohorts.

Unlike conversational AI wrappers, UCCA uses a deterministic, checkpointed multi-stage scientific orchestrator that validates data compatibility, executes real statistical computations, enforces fail-closed privacy boundaries, and separates researcher execution (**Track A**) from metadata-only developer monitoring and versioned configuration optimization (**Track B**).

---

## Key Capabilities

1. **Multi-Source Secure Data Ingestion**
   - Upload **CSV, TSV, TXT, XLSX, JSON, FASTA, H5AD/HDF5, and Microscopy PNG/JPEG/TIFF** with immutable SHA-256 raw storage.
   - **SSRF-Protected HTTPS URL Ingestion** (HTTPS allowlist, RFC1918/loopback/metadata CIDR blocking, DNS rebinding protection, max 3 redirects, size/timeout caps, MIME & executable magic-byte rejection).
   - **Public Biological Database Connectors** (live read-only **NCBI GEO, UniProtKB, Ensembl, Reactome, PubMed** + self-hosted bulk adapters for SRA/ENA/Expression Atlas).
   - **Combined Input** & curated scientific reference benchmark loader.

2. **Data Optimization & Standardization Engine (`src_server/optimization/` & `agent/data_optimization/`)**
   - Auto-detects file format, matrix orientation (`genes_x_samples` vs `cells_x_genes`), quantification unit (`raw_counts`, `cpm_tpm_fpkm`, `log_normalized`), and species (`Homo sapiens` / `Mus musculus`).
   - Preserves binary H5AD/HDF5 containers immutably (never silently flattens to CSV).
   - Flags uncertain column mappings, missing values, duplicates, batch confounding, and underpowered designs at **Checkpoint 1** instead of letting an LLM silently guess.

3. **Flexible Hybrid Cell Selection (`src_server/cell_selection/`)**
   - Supports **Manual**, **Automatic** (computational marker gene z-score enrichment + Cell Ontology `CL:...`), and **Hybrid** modes across all 7 non-interchangeable biological entity levels.
   - Automatically flags manual-vs-marker identity conflicts for researcher resolution at **Checkpoint 2** and stores reusable **Cell Profiles** with provenance history.

4. **5-Component Comparison Planning Engine (`src_server/planning/`)**
   - Target Resolver, Data Availability Analyzer, Biological & Technical Comparability Assessor (`DIRECTLY_COMPARABLE` → `NOT_COMPARABLE`), Dynamic Skill Router, and Plan Validator (**Checkpoint 3**).
   - Blocks incompatible comparisons (e.g., cross-species without orthology mapping or Bulk vs unaggregated scRNA-seq) and marks missing-modality skills as `UNAVAILABLE`.

5. **Real Scientific Computation (Cross-Validated Against Python `scipy.stats` to `< 1e-5` / `< 1e-6`, 16 Registered Skills)**
   - **Bulk RNA-seq**: Exact **DESeq2 Median-of-Ratios** size factors → `log2(x+1)` → Welch's two-sample t-test → Benjamini-Hochberg FDR → Leave-One-Out (LOO) robustness → 2D Jacobi PCA. Refuses parametric p-values when $n < 2$.
   - **scRNA-seq**: Per-cell CP10K + `log1p` → Mann-Whitney U / Wilcoxon rank-sum test (tie-corrected) → BH-FDR → `% expressed` → pseudobulk warnings → 2D PCA.
   - **Pathway Enrichment (v1.1)**: Complete **MSigDB Hallmark 50 (50 sets)** + curated **GO/Reactome (11 sets)** + **Custom User `.gmt` Upload/Paste** (`POST /api/v1/comparisons/:id/gene-sets`), evaluated via Exact Hypergeometric ORA + **400-Permutation Pre-ranked GSEA** (`ES`, `NES`, empirical p-value, BH-FDR, Leading-Edge genes).
   - **5 Advanced Lightweight Scientific Skills (v1.1, Active on CPU)**:
     1. **Upstream TF Regulon Activity**: DoRothEA / decoupler-style Univariate Linear Model (ULM) OLS regression + Student-t + BH-FDR.
     2. **Cell–Cell Communication (Ligand–Receptor)**: CellPhoneDB / CellChat-lite directed `Sender → Receiver` geometric mean score + 300-step cell-label permutation p-value.
     3. **Cell Cycle Phase Scoring**: Tirosh et al. (2016) / Seurat `G1/S/G2M` classification + Chi-square & Welch confounding test + automatic **Cell-Cycle Confounding Alert**.
     4. **Cell Fate & Stress State Assessment**: 6 biological state axes (Stemness, Senescence/SASP, T-Cell Exhaustion, Mitochondrial/Oxidative Stress, Ferroptosis, Hypoxia) via AUCell-style rank-percentile + z-score test.
     5. **Co-Expression Network & Hub Gene Discovery**: WGCNA-lite exact Spearman correlation network ($|\rho| \ge 0.70, p \le 0.05$) + positive module detection + weighted degree centrality ($k_{\text{Total}}$) Hub ranking.
   - **Heavyweight Self-Hosted/GPU Adapters**: `trajectory_rna_velocity` (scVelo/Monocle3), `multiomics_alignment` (MOFA+/TotalVI), `morphology_comparison` (CellProfiler), and `spatial_analysis` (Squidpy) — clearly marked `PENDING_EXTERNAL_CONTAINER` until deployed in self-hosted GPU/Docker containers.
   - **Epistemic Integrity**: Every output is tagged (`DIRECT_OBSERVATION`, `STATISTICAL_RESULT`, `DATABASE_ANNOTATION`, `LITERATURE_EVIDENCE`, or `AI_HYPOTHESIS`).

6. **Hybrid Privacy, Compute Router & Track B Developer Optimization Console**
   - **Fail-Closed Privacy Router** enforcing 3-level External Authorization (Service, Data, Task) and blocking raw matrices / PHI egress.
   - **Provider-Independent Compute Router** (Active CPU worker; External GPU Cloud & Institutional HPC adapters ready for external credentials without fabricating provider specs).
   - **Track B Developer Console**: Strict metadata-only isolation via `MetadataPrivacyFilter`, automated issue detection, Agent optimization proposals with unified diffs & staging checks, Security Policy Guard (prohibits modifying privacy/security scopes), developer approval workflow, and Git-style versioned configuration rollback.

---

## Documentation

- [Architecture & Module Contracts](docs/ARCHITECTURE.md)
- [Tool Registry & Stack Rationale](docs/TOOL_REGISTRY.md)
- [Privacy & Security Architecture](docs/PRIVACY_ARCHITECTURE.md)
- [Scientific Validation & Benchmarks](docs/SCIENTIFIC_VALIDATION.md)
- [Development Guide](docs/DEVELOPMENT_GUIDE.md)
- [Deployment Guide (Cloud Run + Beginner Self-Hosted Docker)](docs/DEPLOYMENT_GUIDE.md)
- [Implementation Status Tracker](docs/IMPLEMENTATION_STATUS.md)

---

## Quick Start

### Option 1 — Run Locally (Node.js 22)
```bash
npm install
npm run build
npm start
```

### Option 2 — Self-Hosted Full Stack (PostgreSQL 16 + Redis 7 + Python FastAPI + Web)
```bash
cp .env.example .env
docker compose -f docker/docker-compose.yml up --build
```

### Run All Automated Tests
```bash
npm test                       # Unit, scientific, SSRF, privacy, metadata isolation & E2E API tests
npm run lint:rules             # Firestore security rules lint
pytest -v tests/python/        # Cross-language SciPy numerical validation (< 1e-6 tolerance)
```

---

## License

License TBD — see [LICENSE](LICENSE) placeholder.
