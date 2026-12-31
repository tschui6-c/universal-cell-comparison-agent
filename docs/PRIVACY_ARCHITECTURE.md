# UCCA Privacy & Security Architecture

## 1. Hybrid Privacy Execution Tiers

UCCA supports four execution environments ordered by data boundary strictness:

| Tier | Environment | Raw Matrix Leaves Host? | Default Permitted Sensitivity |
| :--- | :--- | :--- | :--- |
| 1 | `USER_LOCAL` | Never | `PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED_PHI` |
| 2 | `INSTITUTION_SERVER` | Never leaves institutional network | `PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED_PHI` |
| 3 | `PRIVATE_CLOUD` | Encrypted in private tenant cloud | `PUBLIC`, `INTERNAL`, `CONFIDENTIAL` |
| 4 | `EXTERNAL_SERVICE` | Only explicitly whitelisted metadata fields | `PUBLIC` (or `INTERNAL` metadata-only with explicit 3-tier grant) |

---

## 2. Privacy-Aware Execution Router (Fail-Closed)

Before ANY scientific Skill or optional external LLM semantic helper executes, `PrivacyExecutionRouter.evaluate()` verifies:

1. **Dataset Sensitivity Classification** (`PUBLIC`, `INTERNAL`, `CONFIDENTIAL`, `RESTRICTED_PHI`).
2. **Skill Privacy Manifest** (`allowsExternalTransfer`, `requiresRawMatrix`, `allowedEnvironments`, `outboundFields`).
3. **Three-Level External Authorization** (required whenever destination is `EXTERNAL_SERVICE`):
   - **Level 1 — Service-Level Authorization**: Approved provider, exact model/service ID, verified `noTrainingPolicy: true`, explicit distinction between `no_training` and `zero_retention`, active status.
   - **Level 2 — Data-Level Authorization**: Approved data categories (`column_headers`, `summary_metadata`, `gene_symbols` — **never** `raw_expression_matrix` or `patient_pii` by default).
   - **Level 3 — Task-Level Authorization**: Explicit comparison-scoped grant with purpose, approver UID, and non-expired timestamp.
4. **Fail-Closed Rule**: If any check is missing, ambiguous, expired, or mismatched, execution is **blocked (`DENIED`)** and an immutable `audit_log` entry is recorded.

---

## 3. URL Ingestion Security (SSRF Defense-in-Depth)

Every user-supplied dataset URL passes through `URLSecurityValidator`:
- **Protocol Allowlist**: Strictly `https://` only (`http://`, `file://`, `ftp://`, `gopher://`, `data:` blocked).
- **Private Network & Localhost Blocking**: Blocks `localhost`, `*.local`, `*.internal`, RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), loopback (`127.0.0.0/8`, `::1`), link-local / cloud metadata (`169.254.169.254`, `fe80::/10`), CGNAT (`100.64.0.0/10`), and IPv6 ULA (`fc00::/7`).
- **DNS Rebinding Protection**: Resolves DNS upfront via `dns.lookup(..., { all: true })`, validates every resolved IPv4/IPv6 address against private CIDR blocks, and rejects private resolutions before opening HTTP connections.
- **Redirect, Size & Timeout Limits**: Maximum 3 redirects (each re-validated against SSRF rules), strict 15-second fetch timeout, 25 MB streaming body cap.
- **MIME & Content Validation**: Verifies response Content-Type and file magic bytes (rejects HTML/executable scripts masquerading as CSV/JSON/H5AD).

---

## 4. Developer Privacy & Metadata Isolation

The Developer Monitoring Console operates strictly under **Metadata-Only Access**:

### Permitted Fields (`MetadataPrivacyFilter` Allowlist)
- Random `taskId` / `comparisonId` (opaque IDs)
- Workflow state & checkpoint transitions
- Selected Skills & tool versions
- Execution duration (ms), memory/CPU telemetry
- Standardized error category codes (no raw stack payload containing data rows)
- Structured decision summaries (rationale codes, confidence scores, comparability tier)
- Configuration version hash & user feedback rating/category

### Strictly Stripped / Prohibited Fields
- Raw biological files & expression matrices
- Gene count rows, sample barcodes, cell-level observations
- Patient/clinical identifiers (PII/PHI)
- Private dataset URLs or user file paths
- Unstructured chain-of-thought logs

---

## 5. Immutable Security Governance

The Optimization Suggestion Engine **cannot** propose, modify, or publish changes to:
- `firestore.rules` or RBAC policies
- External API whitelist or retention requirements
- SSRF / URL security filters
- `MetadataPrivacyFilter` allowlists
- Audit logging rules

Any proposal touching a protected scope (`privacy`, `security`, `access_control`, `authorization`) is automatically rejected by the Policy Guard before reaching the suggestion queue.
