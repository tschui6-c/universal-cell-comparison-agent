# Universal Cell Comparison Agent (UCCA) — System Architecture

## 1. Architectural Philosophy

UCCA is a modular, privacy-aware, scientifically rigorous bioinformatics analysis platform—not an LLM wrapper or conversational chatbot.

Core principles:
1. **Objective-Driven Dynamic Planning**: The researcher defines a biological comparison objective; UCCA inspects available datasets, evaluates scientific & technical comparability per analysis dimension, and dynamically selects only applicable scientific Skills.
2. **Strict Epistemic Separation**: Every output explicitly distinguishes:
   - `DIRECT_OBSERVATION` (measured expression/counts/features)
   - `STATISTICAL_RESULT` (parametric/non-parametric tests, FDR, LOO robustness)
   - `DATABASE_ANNOTATION` (Cell Ontology, HGNC, GO, Reactome, UniProt)
   - `LITERATURE_EVIDENCE` (traceable PMID/DOI citations)
   - `AI_HYPOTHESIS` (clearly flagged interpretive hypotheses)
3. **Human-in-the-Loop Checkpoints & Feedback**: The Orchestrator pauses cleanly at verifiable checkpoints (Schema Mapping Confirmation, Cell Identity Confirmation, Comparison Plan Approval) and resumes from saved state without restarting earlier stages.
4. **Dual-Track Execution & Privacy Isolation**:
   - **Track A (Researcher Analysis)**: Runs scientific computation under strict tenant ownership and fail-closed privacy routing.
   - **Track B (Developer Monitoring & Optimization)**: Captures non-blocking, **metadata-only** execution telemetry (no raw expression matrices, patient data, or private URLs), detects bottlenecks/anomalies, and proposes Git-versioned configuration changes gated by developer review, staging tests, approval, and rollback.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React 19 + TypeScript + Vite SPA)"]
        UI_Researcher["Researcher Workspace<br/>Dashboard · 7-Step Wizard · Datasets · Reports · Privacy"]
        UI_Dev["Developer Monitoring Console<br/>Metadata-Only Telemetry · Suggestions · Config Versions · Rollback"]
        UI_Report["Interactive Scientific Report Viewer<br/>Volcano · PCA · Pathway Dotplot · Provenance · Print/PDF/JSON"]
    end

    subgraph Auth["Authentication & Access Control"]
        FirebaseAuth["Firebase Auth (Google Sign-In)"]
        RBAC["Role & Tenant Guard<br/>Researcher vs Developer vs Admin"]
    end

    subgraph Gateway["Backend API & Privacy Gateway (Express + Node.js / FastAPI Reference)"]
        API["REST API (/api/v1/comparisons, /datasets, /developer, /privacy)"]
        URLGuard["SSRF-Safe URL Ingestion<br/>Protocol · Private-IP · DNS-Pin · MIME · Size/Timeout"]
        PrivacyRouter["Privacy-Aware Execution Router<br/>3-Tier External Whitelist (Service / Data / Task) · Fail-Closed"]
        MetadataFilter["Metadata Privacy Filter<br/>Strips Raw Data / PII / Private URLs"]
    end

    subgraph Agent["Agent Orchestration Engine (Checkpointed State Machine)"]
        Orch["State Machine Orchestrator<br/>CREATED -> INGESTING -> OPTIMIZING -> IDENTIFYING -> PLANNING -> EXECUTING -> VALIDATING -> REPORT"]
        OptEngine["Data Optimization Engine<br/>Inspector · Format Detector · Semantic Mapper · QC"]
        CellSel["Flexible Hybrid Cell Selection<br/>Manual · Automatic (Marker + CL) · Hybrid + Confirmation"]
        PlanEngine["Comparison Planning Engine<br/>Resolver · Availability · Comparability · Planner · Validator"]
        SkillRouter["Dynamic Skill Router & Registry"]
        RepGen["Reproducible Report Generator"]
    end

    subgraph Skills["Scientific Analysis Skills (Real Computation)"]
        Sk_Expr["Gene Expression Skill<br/>Bulk RNA-seq (Welch/NB + BH-FDR + LOO) & scRNA-seq (CPM/log1p + Wilcoxon)"]
        Sk_Path["Pathway Enrichment Skill<br/>Hypergeometric ORA + Pre-ranked Enrichment (GO / Reactome / Hallmarks)"]
        Sk_Other["Extensible Multi-Modal Skills<br/>Morphology · Protein · Metabolism · Function · Spatial · Literature"]
    end

    subgraph Compute["Provider-Independent Compute Router"]
        C_CPU["Local / Cloud Run CPU Adapter (Active)"]
        C_Inst["Institution Server Adapter (Template)"]
        C_GPU["External Cloud GPU Adapter (Pending Credentials)"]
    end

    subgraph Storage["Persistence & Storage"]
        Firestore["Cloud Firestore Enterprise (ucca-db)<br/>Active Cloud Run Deployment"]
        Postgres["PostgreSQL 25-Table Schema<br/>Self-Hosted Reference Migrations (sql/migrations/)"]
        ObjStore["Object Storage Abstraction<br/>Local Immutable Raw Store / S3 Adapter"]
    end

    subgraph Monitoring["Track B: Parallel Developer Monitoring"]
        DecLog["Structured Decision Event Logger"]
        IssueDet["Issue & Anomaly Detector"]
        SugEng["Configuration Optimization Suggestion Engine"]
        VerMgr["Git-Style Config Version & Rollback Manager"]
    end

    UI_Researcher --> FirebaseAuth
    UI_Dev --> FirebaseAuth
    FirebaseAuth --> RBAC
    UI_Researcher --> API
    UI_Dev --> API
    UI_Report --> API

    API --> URLGuard
    API --> Orch
    Orch --> OptEngine
    Orch --> CellSel
    Orch --> PlanEngine
    Orch --> SkillRouter
    SkillRouter --> PrivacyRouter
    PrivacyRouter --> Compute
    Compute --> Skills
    Skills --> RepGen

    Orch -.->|Non-blocking| MetadataFilter
    MetadataFilter --> DecLog
    DecLog --> IssueDet
    IssueDet --> SugEng
    SugEng --> VerMgr

    API --> Firestore
    API --> ObjStore
    API -.->|Self-hosted mode| Postgres
```

---

## 3. Agent Orchestration State Machine & Checkpoints

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> INGESTING: Attach files / URL / public DB
    INGESTING --> CLASSIFYING: Format & modality detection
    CLASSIFYING --> OPTIMIZING_DATA: Schema mapping & standardization
    OPTIMIZING_DATA --> QUALITY_CHECKING: Modality-specific QC
    QUALITY_CHECKING --> NEEDS_USER_INPUT: Checkpoint 1 (Ambiguous schema/QC warnings)
    QUALITY_CHECKING --> IDENTIFYING_TARGETS: Auto-proceed if high confidence
    NEEDS_USER_INPUT --> IDENTIFYING_TARGETS: User confirms schema/mapping
    IDENTIFYING_TARGETS --> NEEDS_USER_INPUT: Checkpoint 2 (Cell identity confirmation/conflict)
    NEEDS_USER_INPUT --> PLANNING: Targets confirmed
    IDENTIFYING_TARGETS --> PLANNING: Manual targets validated
    PLANNING --> VALIDATING_PLAN: Availability + Comparability + Skill routing
    VALIDATING_PLAN --> NEEDS_USER_INPUT: Checkpoint 3 (Plan review & privacy approval)
    NEEDS_USER_INPUT --> EXECUTING: User approves/edits plan
    EXECUTING --> VALIDATING_RESULTS: Scientific & statistical sanity checks
    VALIDATING_RESULTS --> INTERPRETING: Evidence-tiered biological interpretation
    INTERPRETING --> GENERATING_REPORT: Reproducible report & provenance bundle
    GENERATING_REPORT --> COMPLETED
    EXECUTING --> PARTIALLY_COMPLETED: Some skills skipped/failed
    EXECUTING --> FAILED: Fatal error (recoverable from checkpoint)
    NEEDS_USER_INPUT --> CANCELLED: User cancels task
    EXECUTING --> CANCELLED: User cancels job
```

### Checkpoint & Feedback Architecture
Every transition writes an immutable **Checkpoint Snapshot** (`state`, `stageIndex`, `inputsHash`, `checkpointPayload`, `createdAt`, `requiresConfirmation`, `userFeedback`) so that:
1. Researchers can pause at **Checkpoint 1 (Data Standardization & Ambiguous Columns)**, **Checkpoint 2 (Cell Identity Candidates & Conflict Resolution)**, or **Checkpoint 3 (Comparison Plan & Privacy Authorization)**, submit structured feedback or overrides, and resume seamlessly without recomputing earlier stages.
2. All user corrections (e.g., confirming a column mapping, overriding a cell cluster identity, toggling an optional Skill, rating result utility) are captured in a privacy-filtered **Feedback Loop** that feeds Track B's Optimization Suggestion Engine.

---

## 4. Dual-Deployment Architecture (Cloud Run Live + Self-Hosted Docker)

| Layer | Live Cloud Deployment (Google Cloud Starter Tier) | Self-Hosted / Institutional Deployment (`docker/`) |
| :--- | :--- | :--- |
| **Web Frontend** | React 19 + TypeScript + Vite SPA served by Express on Cloud Run (`nodejs22`) | Next.js / Vite SPA container + Nginx/Caddy HTTPS |
| **API & Orchestrator** | Express REST API (`server.js` + `src_server/`) with real statistical & bioinformatics engine | FastAPI (`backend/api/`) + Python `agent/` + `skills/` |
| **Scientific Compute** | Real Node.js/TypeScript computational biology engine cross-validated against Python `scipy` (`1e-6` tolerance) | Python (`numpy`, `scipy`, `pandas`, `polars`, `anndata`, `scanpy`) + optional R (`DESeq2`/`edgeR`) container |
| **Persistence** | Cloud Firestore Enterprise (`ucca-db`, `asia-southeast1`) + immutable raw payload store | PostgreSQL 16 (25 normalized tables in `sql/migrations/`) + S3/MinIO object storage |
| **Authentication** | Firebase Auth (Google Sign-In) + Firebase Admin `verifyIdToken` + Role Guard | OIDC/OAuth2 or Firebase Auth + RBAC middleware |
| **Task Execution** | Async non-blocking job execution with timeout, cancellation & resource telemetry | Redis + Celery distributed CPU/GPU workers |
| **GPU Computing** | Provider-independent Compute Router (`LocalCPUAdapter` active; `GPUCloudAdapter` pending credentials) | Same Compute Provider Interface with NVIDIA CUDA / SSH / REST provider adapter |

---

## 5. Module Contracts (Input / Output Boundaries)

| Module | Directory | Primary Input | Primary Output |
| :--- | :--- | :--- | :--- |
| Data Ingestion & URL Security | `src_server/ingestion/` & `agent/data_parser/` | Uploaded bytes, HTTPS URL, GEO/UniProt/Ensembl IDs | Immutable Raw Artifact + SHA-256 + Modality metadata |
| Data Optimization Engine | `src_server/optimization/` & `agent/data_optimization/` | Raw dataset + ontology dictionaries | Standardized Internal Representation + QC + Optimization Report |
| Cell Selection Engine | `src_server/cell_selection/` & `agent/cell_selection/` | Standardized dataset + optional manual labels | Ranked `CellIdentityCandidate[]` with marker/CL evidence + conflict flags |
| Comparison Planning Engine | `src_server/planning/` & `agent/comparison_planning/` | Confirmed targets + datasets + research objective | `DataAvailabilityRecord[]` + `ComparabilityAssessment[]` + `ComparisonPlan` |
| Skill Registry & Router | `src_server/skills/` & `skills/` | Validated plan + standardized datasets | Executed `AnalysisResult[]` with provenance, parameters, and epistemic tags |
| Privacy-Aware Execution Router | `src_server/privacy/` & `execution_router/` | Skill privacy manifest + dataset sensitivity + grants | `ALLOW` / `DENY` (fail-closed) decision + audit log + compute target |
| Developer Monitoring & Suggestions | `src_server/monitoring/` & `monitoring/` | Privacy-filtered metadata events + user feedback | Telemetry aggregates + `OptimizationSuggestion` + Git-versioned config diff |
| Report Generator | `src_server/reports/` & `agent/report_generator/` | Completed comparison + all stage artifacts | 16-section Reproducible Report (Web / Printable PDF / JSON / CSV bundle) |

---

## 6. Security Boundaries

1. **Tenant Isolation**: Every comparison, dataset, checkpoint, report, and privacy grant is scoped by `ownerId = auth.uid` both in Firestore Security Rules and in backend `verifyIdToken` middleware.
2. **Fail-Closed External Routing**: No dataset or column metadata may leave the execution boundary unless all 3 authorization levels (Service, Data, Task) match an unexpired, non-revoked whitelist entry with verified no-training policy.
3. **Developer Metadata Isolation**: Developer routes enforce developer role authorization AND pass every record through the `MetadataPrivacyFilter`—raw matrices, gene count payloads, filenames with PII, and private URLs are structurally excluded before reaching Track B storage.
4. **Configuration Safety Lock**: The Agent's Optimization Suggestion Engine is strictly prohibited from modifying `security/`, `privacy/`, `access_control/`, or auto-publishing any configuration without human developer approval.
