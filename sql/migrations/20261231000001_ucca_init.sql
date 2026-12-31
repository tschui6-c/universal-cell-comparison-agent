-- =============================================================================
-- Universal Cell Comparison Agent (UCCA)
-- PostgreSQL 16 Normalized Relational Schema (All 25 Core Entities per §14)
-- Raw biological files / large matrices live in Object Storage (S3/MinIO/Local),
-- strictly separated from metadata tables below.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. organizations
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    default_privacy_tier VARCHAR(40) NOT NULL DEFAULT 'PRIVATE_CLOUD',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_auth_uid VARCHAR(128) UNIQUE NOT NULL,
    organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
    email VARCHAR(320) UNIQUE NOT NULL,
    display_name VARCHAR(160) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'researcher' CHECK (role IN ('researcher', 'developer', 'sysadmin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);

-- 3. data_sources
CREATE TABLE IF NOT EXISTS data_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_type VARCHAR(40) NOT NULL CHECK (source_type IN ('FILE_UPLOAD', 'URL', 'PUBLIC_DATABASE', 'BENCHMARK')),
    connector_name VARCHAR(80),
    origin_uri TEXT,
    ssrf_verified BOOLEAN NOT NULL DEFAULT FALSE,
    provenance_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. datasets
CREATE TABLE IF NOT EXISTS datasets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
    data_source_id UUID REFERENCES data_sources(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    detected_format VARCHAR(40) NOT NULL,
    detected_modality VARCHAR(60) NOT NULL,
    species VARCHAR(120),
    ncbi_taxon_id VARCHAR(40),
    sensitivity_tier VARCHAR(32) NOT NULL DEFAULT 'INTERNAL'
        CHECK (sensitivity_tier IN ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED_PHI')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_datasets_owner ON datasets(owner_id);

-- 5. dataset_versions (immutable raw + standardized object storage pointers)
CREATE TABLE IF NOT EXISTS dataset_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_id UUID NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL DEFAULT 1,
    raw_object_key TEXT NOT NULL,
    standardized_object_key TEXT,
    sha256_checksum CHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL,
    qc_grade VARCHAR(32),
    optimization_report JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (dataset_id, version_number)
);

-- 6. configuration_versions (Git-based agent rule & routing versioning)
CREATE TABLE IF NOT EXISTS configuration_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_tag VARCHAR(64) UNIQUE NOT NULL,
    parent_version_id UUID REFERENCES configuration_versions(id) ON DELETE SET NULL,
    git_commit_sha VARCHAR(64),
    config_payload JSONB NOT NULL,
    change_summary TEXT NOT NULL,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. comparisons
CREATE TABLE IF NOT EXISTS comparisons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    research_objective TEXT NOT NULL,
    state VARCHAR(40) NOT NULL DEFAULT 'CREATED',
    selection_mode VARCHAR(24) NOT NULL DEFAULT 'HYBRID' CHECK (selection_mode IN ('MANUAL', 'AUTOMATIC', 'HYBRID')),
    privacy_tier VARCHAR(40) NOT NULL DEFAULT 'PRIVATE_CLOUD',
    config_version_id UUID REFERENCES configuration_versions(id) ON DELETE SET NULL,
    checkpoints JSONB NOT NULL DEFAULT '[]'::jsonb,
    feedback_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comparisons_owner_state ON comparisons(owner_id, state);

-- 8. cell_profiles (reusable verified biological identities with provenance)
CREATE TABLE IF NOT EXISTS cell_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(160) NOT NULL,
    entity_level VARCHAR(40) NOT NULL CHECK (
        entity_level IN (
            'INDIVIDUAL_CELL', 'CELL_TYPE', 'CELL_POPULATION',
            'CELL_CLUSTER', 'CELL_LINE', 'CELL_STATE', 'EXPERIMENTAL_GROUP'
        )
    ),
    ontology_id VARCHAR(64),
    species VARCHAR(120),
    marker_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
    update_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cell_profiles_owner ON cell_profiles(owner_id);

-- 9. cell_identity_candidates
CREATE TABLE IF NOT EXISTS cell_identity_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    dataset_id UUID NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    source_group_key VARCHAR(160) NOT NULL,
    proposed_label VARCHAR(160) NOT NULL,
    entity_level VARCHAR(40) NOT NULL,
    ontology_id VARCHAR(64),
    confidence NUMERIC(5, 4) NOT NULL,
    selection_origin VARCHAR(40) NOT NULL,
    supporting_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
    alternative_candidates JSONB NOT NULL DEFAULT '[]'::jsonb,
    conflict_detected BOOLEAN NOT NULL DEFAULT FALSE,
    conflict_details TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. comparison_targets (unbounded multi-target design; limits configured at runtime)
CREATE TABLE IF NOT EXISTS comparison_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    dataset_id UUID NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    cell_profile_id UUID REFERENCES cell_profiles(id) ON DELETE SET NULL,
    source_group_key VARCHAR(160) NOT NULL,
    label VARCHAR(160) NOT NULL,
    entity_level VARCHAR(40) NOT NULL,
    ontology_id VARCHAR(64),
    observation_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_targets_comparison ON comparison_targets(comparison_id);

-- 11. target_confirmations (Checkpoint 2 audit trail)
CREATE TABLE IF NOT EXISTS target_confirmations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    candidate_id UUID REFERENCES cell_identity_candidates(id) ON DELETE SET NULL,
    target_id UUID REFERENCES comparison_targets(id) ON DELETE SET NULL,
    confirmed_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action VARCHAR(32) NOT NULL CHECK (action IN ('CONFIRM', 'REJECT', 'SELECT_ALTERNATIVE', 'MARK_UNKNOWN')),
    feedback_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. data_availability_records
CREATE TABLE IF NOT EXISTS data_availability_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    dimension VARCHAR(64) NOT NULL,
    status VARCHAR(24) NOT NULL CHECK (status IN ('AVAILABLE', 'MISSING', 'INCOMPATIBLE', 'INVALID', 'PENDING')),
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. comparability_assessments
CREATE TABLE IF NOT EXISTS comparability_assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    dimension VARCHAR(64) NOT NULL,
    classification VARCHAR(32) NOT NULL CHECK (
        classification IN ('DIRECTLY_COMPARABLE', 'COMPARABLE_WITH_ADJUSTMENT', 'LIMITED_COMPARABILITY', 'NOT_COMPARABLE')
    ),
    biological_factors JSONB NOT NULL DEFAULT '[]'::jsonb,
    technical_factors JSONB NOT NULL DEFAULT '[]'::jsonb,
    shared_feature_count INTEGER,
    remediation TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. skill_registry
CREATE TABLE IF NOT EXISTS skill_registry (
    id VARCHAR(80) PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    version VARCHAR(32) NOT NULL,
    category VARCHAR(64) NOT NULL,
    description TEXT NOT NULL,
    supported_modalities JSONB NOT NULL DEFAULT '[]'::jsonb,
    data_requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
    compute_requirements JSONB NOT NULL DEFAULT '{}'::jsonb,
    privacy_manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
    validation_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. tool_versions
CREATE TABLE IF NOT EXISTS tool_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tool_name VARCHAR(120) NOT NULL,
    version VARCHAR(64) NOT NULL,
    runtime_environment VARCHAR(80) NOT NULL,
    citation_or_url TEXT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tool_name, version, runtime_environment)
);

-- 16. execution_environments
CREATE TABLE IF NOT EXISTS execution_environments (
    id VARCHAR(80) PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    provider_type VARCHAR(40) NOT NULL CHECK (provider_type IN ('CPU', 'GPU', 'INSTITUTION_SERVER', 'EXTERNAL_SERVICE')),
    status VARCHAR(40) NOT NULL,
    capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
    budget_cap_usd NUMERIC(10, 2),
    spent_usd NUMERIC(10, 2) DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. comparison_plans
CREATE TABLE IF NOT EXISTS comparison_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
    validator_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    confirmed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. plan_skill_assignments
CREATE TABLE IF NOT EXISTS plan_skill_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL REFERENCES comparison_plans(id) ON DELETE CASCADE,
    skill_id VARCHAR(80) NOT NULL REFERENCES skill_registry(id),
    selection_status VARCHAR(32) NOT NULL,
    selection_rationale TEXT NOT NULL,
    missing_data JSONB NOT NULL DEFAULT '[]'::jsonb,
    scientific_limitations JSONB NOT NULL DEFAULT '[]'::jsonb,
    execution_environment_id VARCHAR(80) REFERENCES execution_environments(id),
    privacy_decision JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. analysis_jobs
CREATE TABLE IF NOT EXISTS analysis_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    plan_id UUID REFERENCES comparison_plans(id) ON DELETE SET NULL,
    skill_id VARCHAR(80) NOT NULL REFERENCES skill_registry(id),
    execution_environment_id VARCHAR(80) REFERENCES execution_environments(id),
    status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    duration_ms INTEGER,
    memory_delta_mb NUMERIC(10, 2),
    estimated_cost_usd NUMERIC(10, 4) DEFAULT 0,
    error_category VARCHAR(64),
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. analysis_results (structured statistical summaries; large binary outputs in object storage)
CREATE TABLE IF NOT EXISTS analysis_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    job_id UUID REFERENCES analysis_jobs(id) ON DELETE SET NULL,
    skill_id VARCHAR(80) NOT NULL REFERENCES skill_registry(id),
    epistemic_tier VARCHAR(32) NOT NULL CHECK (
        epistemic_tier IN ('DIRECT_OBSERVATION', 'STATISTICAL_RESULT', 'DATABASE_ANNOTATION', 'LITERATURE_EVIDENCE', 'AI_HYPOTHESIS')
    ),
    summary_payload JSONB NOT NULL,
    artifact_object_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. external_authorizations (3-level external whitelist: Service, Data, Task)
CREATE TABLE IF NOT EXISTS external_authorizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider VARCHAR(80) NOT NULL,
    service_model_id VARCHAR(120) NOT NULL,
    no_training_verified BOOLEAN NOT NULL DEFAULT FALSE,
    retention_policy VARCHAR(48) NOT NULL CHECK (retention_policy IN ('ZERO_RETENTION', 'NO_TRAINING_STANDARD_RETENTION')),
    allowed_data_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
    allowed_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
    purpose TEXT NOT NULL,
    task_scope_comparison_id UUID REFERENCES comparisons(id) ON DELETE SET NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED')),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ext_auth_owner_status ON external_authorizations(owner_id, status);

-- 22. audit_logs (immutable security & privacy ledger)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(80) NOT NULL,
    decision VARCHAR(16) NOT NULL CHECK (decision IN ('ALLOW', 'DENY', 'INFO')),
    resource_type VARCHAR(48) NOT NULL,
    resource_id VARCHAR(128) NOT NULL,
    reason TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- 23. decision_events (Track B STRICTLY METADATA-ONLY telemetry — zero raw matrices or PII)
CREATE TABLE IF NOT EXISTS decision_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opaque_task_id VARCHAR(80) NOT NULL,
    stage VARCHAR(64) NOT NULL,
    status VARCHAR(40) NOT NULL,
    selected_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
    tool_versions JSONB NOT NULL DEFAULT '{}'::jsonb,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    error_category VARCHAR(64) NOT NULL DEFAULT 'NONE',
    compute_target VARCHAR(48) NOT NULL DEFAULT 'LOCAL_CPU',
    resource_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
    decision_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    config_version_tag VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_decision_events_stage ON decision_events(stage, created_at DESC);

-- 24. optimization_suggestions (Agent proposals gated by developer approval)
CREATE TABLE IF NOT EXISTS optimization_suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_code VARCHAR(64) UNIQUE NOT NULL,
    affected_component VARCHAR(160) NOT NULL,
    issue_description TEXT NOT NULL,
    proposed_modification JSONB NOT NULL,
    unified_diff TEXT NOT NULL,
    rationale TEXT NOT NULL,
    supporting_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
    expected_impact TEXT,
    risks TEXT,
    staging_test_results JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING_REVIEW'
        CHECK (status IN ('PENDING_REVIEW', 'IN_REVIEW', 'APPROVED', 'REJECTED')),
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    review_notes TEXT,
    released_version_id UUID REFERENCES configuration_versions(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 25. report_records
CREATE TABLE IF NOT EXISTS report_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    config_version_id UUID REFERENCES configuration_versions(id) ON DELETE SET NULL,
    report_payload JSONB NOT NULL,
    pdf_object_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reports_owner ON report_records(owner_id, created_at DESC);
