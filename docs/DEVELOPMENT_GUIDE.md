# UCCA Development Guide

## 1. Repository Layout

```text
universal-cell-comparison-agent/
├── server.js                      # Production Cloud Run HTTP + REST API + SPA server (Node.js 22 / Express)
├── src/                           # React 19 + TypeScript + Vite Web Application
│   ├── components/                # Scientific charts (SVG), Wizard steps, Developer Console, Privacy Guard
│   ├── lib/                       # Firebase Auth/Firestore client, API client, structured error handling
│   └── styles/                    # Scientific SaaS design tokens & responsive CSS
├── src_server/                    # Production Modular Backend & Scientific Compute Engine
│   ├── orchestrator/              # 13-stage Checkpointed State Machine + Feedback Loop
│   ├── ingestion/                 # File upload, SSRF-safe URL fetch, Public DB connectors
│   ├── optimization/              # Format detection, Semantic/Ontology mapping, QC & Report
│   ├── cell_selection/            # Manual / Automatic (Marker+CL) / Hybrid Selection
│   ├── planning/                  # Resolver, Availability, Comparability, Planner, Validator
│   ├── skills/                    # Dynamic Skill Registry, Bulk/scRNA DE, Pathway ORA/GSEA, Multi-modal
│   ├── privacy/                   # Privacy-Aware Execution Router, 3-Tier Whitelist, Metadata Filter
│   ├── compute/                   # Provider-Independent Compute Interface (CPU + GPU Cloud Template)
│   ├── monitoring/                # Track B Non-blocking Telemetry, Issue Detector, Suggestion & Config Versioning
│   ├── reports/                   # 16-Section Reproducible Report Generator
│   └── storage/                   # Firestore Enterprise + Immutable Raw Storage Abstraction
├── backend/                       # Self-Hosted Python FastAPI Reference Backend
├── agent/                         # Python Agent Orchestrator, Data Optimization, Selection & Planning
├── skills/                        # Python Scientific Skills & R/Bioconductor/Squidpy Adapters
├── execution_router/              # Python Privacy & Compute Router + GPU Cloud Adapter
├── execution/                     # Local, Institution Server, Private Cloud & External Service Stubs
├── monitoring/                    # Python Track B Monitoring, Suggestion Engine & Git Config Manager
├── security/                      # Python Access Control, Authorization, Encryption & Audit
├── sql/migrations/                # Normalized 25-table PostgreSQL DDL migrations
├── configs/                       # Versioned agent rules, ontology dictionaries & routing configs
├── docker/                        # Self-Hosted Dockerfiles & docker-compose.yml (PostgreSQL, Redis, FastAPI, Web)
├── tests/                         # Node unit/integration/security tests, Python pytest & Reference Fixtures
├── docs/                          # Architecture, Privacy, Tool Registry, Scientific Validation, Deployment
├── firebase-blueprint.json        # Firestore data model blueprint
├── firestore.rules                # Audited Firestore Security Rules
└── .env.example                   # Environment variable template (never commit real .env)
```

---

## 2. Quick Local Development (Node.js Live Stack)

### Prerequisites
- Node.js `>= 22` (or Bun `>= 1.1`)
- Python `>= 3.11` (for Python scientific tests / self-hosted backend)

### Install & Run
```bash
# 1. Install frontend & server dependencies
npm install

# 2. Build the React frontend bundle
npm run build

# 3. Start the full-stack server (port 8080 by default)
npm start
```

### Run Automated Tests
```bash
# Node.js unit, API, security (SSRF, privacy, metadata isolation) & scientific tests
npm test

# Python bioinformatics cross-validation & FastAPI/Agent pytest suite
pytest -v tests/python/
```

---

## 3. Adding a New Scientific Skill

1. Define the Skill manifest (`id`, `name`, `version`, `supportedModalities`, `dataRequirements`, `computeProfile`, `privacyManifest`, `validationRules`).
2. Register the Skill in `src_server/skills/registry.js` (and `skills/` for Python).
3. Implement `evaluateEligibility(datasets, targets)` and `execute(context)` returning strictly tagged `epistemicTier` results.
4. Add a ground-truth fixture test in `tests/scientific_validation/` verifying numerical accuracy and missing-data rejection.

---

## 4. Configuration Versioning & Optimization Workflow

1. Track B (`monitoring/issueDetector`) observes anonymized execution metrics and user checkpoint feedback.
2. When error rates, latency spikes, or frequent user overrides occur, `SuggestionEngine` creates a structured `OptimizationSuggestion` with `proposalId`, `diff`, `rationale`, `evidence`, `risks`, and `expectedImpact`.
3. Proposals touching `privacy`, `security`, or `access_control` are automatically blocked by Policy Guard.
4. Developers inspect suggestions in the **Developer Console**, run staging checks, and **Approve** (creates an immutable `ConfigurationVersion` snapshot) or **Reject**.
5. Any active version can be rolled back in one click via `POST /api/v1/developer/config-versions/:id/rollback`.
