import crypto from 'node:crypto';
import { getDb } from '../storage/store.js';

export const PRIVACY_TIERS = ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD', 'EXTERNAL_SERVICE'];
export const SENSITIVITY_LEVELS = ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED_PHI'];

export const PROTECTED_CONFIG_SCOPES = new Set([
  'privacy',
  'security',
  'access_control',
  'authorization',
  'firestore.rules',
  'ssrf_policy',
  'metadata_filter',
]);

/**
 * Strict allowlist Metadata Privacy Filter for Track B (Developer Monitoring).
 * Guarantees developers NEVER see raw biological files, expression matrices,
 * patient identifiers, private experimental data, or sensitive URLs.
 */
export function sanitizeForDeveloperMetadata(rawEvent) {
  const allowedErrorCategories = new Set([
    'NONE',
    'VALIDATION_ERROR',
    'INGESTION_ERROR',
    'SSRF_BLOCKED',
    'PRIVACY_DENIED',
    'COMPARABILITY_BLOCKED',
    'UNDERPOWERED_DATA',
    'COMPUTE_TIMEOUT',
    'COMPUTE_ERROR',
    'EXTERNAL_API_UNAVAILABLE',
    'USER_CANCELLED',
  ]);

  const errorCategory = allowedErrorCategories.has(rawEvent.errorCategory)
    ? rawEvent.errorCategory
    : rawEvent.errorCategory
    ? 'COMPUTE_ERROR'
    : 'NONE';

  return {
    id: rawEvent.id || `evt_${crypto.randomBytes(6).toString('hex')}`,
    taskId: rawEvent.taskId || `tsk_${crypto.randomBytes(6).toString('hex')}`,
    stage: String(rawEvent.stage || 'UNKNOWN').slice(0, 64),
    status: String(rawEvent.status || 'INFO').slice(0, 40),
    selectedSkills: Array.isArray(rawEvent.selectedSkills)
      ? rawEvent.selectedSkills.map((s) => String(s).slice(0, 64)).slice(0, 20)
      : [],
    toolVersions:
      rawEvent.toolVersions && typeof rawEvent.toolVersions === 'object'
        ? Object.fromEntries(
            Object.entries(rawEvent.toolVersions)
              .slice(0, 20)
              .map(([k, v]) => [String(k).slice(0, 48), String(v).slice(0, 48)])
          )
        : {},
    durationMs: Number.isFinite(Number(rawEvent.durationMs)) ? Math.max(0, Math.round(Number(rawEvent.durationMs))) : 0,
    errorCategory,
    computeTarget: String(rawEvent.computeTarget || 'LOCAL_CPU').slice(0, 48),
    resourceUsage: {
      cpuCoresAvailable: Number(rawEvent.resourceUsage?.cpuCoresAvailable || 0),
      memoryDeltaMb: Number(rawEvent.resourceUsage?.memoryDeltaMb || 0),
      gpuUsed: Boolean(rawEvent.resourceUsage?.gpuUsed),
    },
    decisionSummary: {
      modality: String(rawEvent.decisionSummary?.modality || 'unknown').slice(0, 48),
      comparabilityTier: String(rawEvent.decisionSummary?.comparabilityTier || 'N/A').slice(0, 48),
      checkpointOutcome: String(rawEvent.decisionSummary?.checkpointOutcome || 'N/A').slice(0, 48),
      uncertainMappingCount: Number(rawEvent.decisionSummary?.uncertainMappingCount || 0),
      userOverrideCount: Number(rawEvent.decisionSummary?.userOverrideCount || 0),
      feedbackRating: rawEvent.decisionSummary?.feedbackRating ?? null,
      feedbackCategory: rawEvent.decisionSummary?.feedbackCategory
        ? String(rawEvent.decisionSummary.feedbackCategory).slice(0, 48)
        : null,
    },
    configVersion: String(rawEvent.configVersion || 'v1.0.0').slice(0, 32),
    createdAt: rawEvent.createdAt || new Date().toISOString(),
  };
}

export async function recordAuditLog({ actorUid, action, decision, resourceType, resourceId, reason, metadata = {} }) {
  const db = getDb();
  const id = `aud_${crypto.randomBytes(6).toString('hex')}`;
  const entry = {
    id,
    actorUid: actorUid || 'system',
    action: String(action).slice(0, 80),
    decision: ['ALLOW', 'DENY', 'INFO'].includes(decision) ? decision : 'INFO',
    resourceType: String(resourceType || 'system').slice(0, 48),
    resourceId: String(resourceId || 'none').slice(0, 80),
    reason: String(reason || '').slice(0, 400),
    metadata: {
      environment: metadata.environment || 'PRIVATE_CLOUD',
      sensitivityTier: metadata.sensitivityTier || null,
      provider: metadata.provider || null,
    },
    createdAt: new Date().toISOString(),
  };
  try {
    await db.collection('audit_logs').doc(id).set(entry);
  } catch {
    // Non-fatal in case audit store is unreachable during shutdown
  }
  return entry;
}

/**
 * Privacy-Aware Execution Router — FAIL-CLOSED.
 * Evaluates dataset sensitivity, Skill privacy manifest, execution environment,
 * and 3-level external authorization (Service / Data / Task) before any execution.
 */
export function evaluatePrivacyRouting({
  datasetSensitivity = 'CONFIDENTIAL',
  requestedEnvironment = 'PRIVATE_CLOUD',
  skillManifest,
  grants = [],
  comparisonId = null,
  requestedExternalService = null,
  requestedFields = [],
}) {
  const now = Date.now();
  const checks = [];

  if (!skillManifest || typeof skillManifest !== 'object') {
    return {
      allowed: false,
      decision: 'DENY',
      reason: 'Fail-closed: Skill privacy manifest is missing or malformed.',
      checks: [{ check: 'skill_manifest', passed: false }],
    };
  }

  const manifest = skillManifest.privacyManifest || {};
  const allowedEnvs = manifest.allowedEnvironments || ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'];

  if (!allowedEnvs.includes(requestedEnvironment)) {
    return {
      allowed: false,
      decision: 'DENY',
      reason: `Fail-closed: Skill "${skillManifest.id}" is not permitted in execution environment "${requestedEnvironment}".`,
      checks: [{ check: 'environment_allowed', passed: false }],
    };
  }
  checks.push({ check: 'environment_allowed', passed: true });

  // Local / Institution / Private Cloud execution with no external egress
  if (requestedEnvironment !== 'EXTERNAL_SERVICE' && !manifest.requiresExternalCall) {
    if (datasetSensitivity === 'RESTRICTED_PHI' && requestedEnvironment === 'PRIVATE_CLOUD') {
      return {
        allowed: false,
        decision: 'DENY',
        reason: 'Fail-closed: RESTRICTED_PHI datasets require USER_LOCAL or INSTITUTION_SERVER execution.',
        checks: [...checks, { check: 'phi_boundary', passed: false }],
      };
    }
    checks.push({ check: 'local_boundary', passed: true });
    return {
      allowed: true,
      decision: 'ALLOW',
      executionEnvironment: requestedEnvironment,
      reason: `Approved for in-boundary execution (${requestedEnvironment}); raw biological data does not leave host.`,
      checks,
    };
  }

  // External Service / API Egress requires strict 3-level authorization
  if (datasetSensitivity === 'RESTRICTED_PHI') {
    return {
      allowed: false,
      decision: 'DENY',
      reason: 'Fail-closed: RESTRICTED_PHI data is strictly prohibited from external API transmission.',
      checks: [...checks, { check: 'phi_external_block', passed: false }],
    };
  }

  // Raw expression matrices are NEVER sent to external LLMs/APIs by default
  const outboundFields = requestedFields.length > 0 ? requestedFields : manifest.outboundFields || [];
  const forbiddenByDefault = outboundFields.filter((f) =>
    ['raw_expression_matrix', 'raw_counts', 'patient_pii', 'private_url'].includes(f)
  );
  if (forbiddenByDefault.length > 0) {
    return {
      allowed: false,
      decision: 'DENY',
      reason: `Fail-closed: Outbound transfer of prohibited raw/sensitive fields (${forbiddenByDefault.join(', ')}) is blocked by policy.`,
      checks: [...checks, { check: 'minimum_necessary_fields', passed: false }],
    };
  }
  checks.push({ check: 'minimum_necessary_fields', passed: true });

  // Public read-only biological annotation APIs (e.g., UniProt/Ensembl/PubMed gene symbols only)
  if (manifest.publicKnowledgeLookupOnly && datasetSensitivity === 'PUBLIC') {
    const onlySafeSymbols = outboundFields.every((f) => ['gene_symbols', 'pathway_ids', 'species_taxon'].includes(f));
    if (onlySafeSymbols) {
      checks.push({ check: 'public_knowledge_symbols_only', passed: true });
      return {
        allowed: true,
        decision: 'ALLOW',
        executionEnvironment: 'EXTERNAL_SERVICE',
        reason: 'Approved: Public gene-symbol-only lookup against whitelisted scientific knowledge base (no matrices transferred).',
        checks,
      };
    }
  }

  // Check 3-Level Authorization Grant: (1) Service-level, (2) Data-level, (3) Task-level
  const matchingGrant = (grants || []).find((g) => {
    if (g.status !== 'ACTIVE') return false;
    if (!g.noTrainingVerified) return false;
    if (g.expiresAt && new Date(g.expiresAt).getTime() <= now) return false;
    // Level 1: Service match
    if (requestedExternalService) {
      if (g.provider !== requestedExternalService.provider) return false;
      if (requestedExternalService.modelId && g.serviceModelId !== requestedExternalService.modelId) return false;
    }
    // Level 2: Data categories & fields match
    const allowedCats = new Set(g.allowedDataCategories || []);
    const allowedFieldSet = new Set(g.allowedFields || []);
    const fieldsPermitted = outboundFields.every((f) => allowedFieldSet.has(f) || allowedCats.has(f));
    if (!fieldsPermitted) return false;
    // Level 3: Task scope match (specific comparisonId or explicit workspace task grant)
    if (g.taskScopeId && comparisonId && g.taskScopeId !== comparisonId) return false;
    return true;
  });

  if (!matchingGrant) {
    return {
      allowed: false,
      decision: 'DENY',
      reason:
        'Fail-closed: Missing valid, unexpired 3-level External Authorization (Service + Data + Task) with verified no-training policy.',
      checks: [...checks, { check: 'three_level_whitelist_grant', passed: false }],
    };
  }

  checks.push({
    check: 'three_level_whitelist_grant',
    passed: true,
    grantId: matchingGrant.id,
    retentionPolicy: matchingGrant.retentionPolicy,
    noTrainingVerified: matchingGrant.noTrainingVerified,
  });

  return {
    allowed: true,
    decision: 'ALLOW',
    executionEnvironment: 'EXTERNAL_SERVICE',
    grantId: matchingGrant.id,
    retentionPolicy: matchingGrant.retentionPolicy,
    reason: `Approved under active 3-level grant ${matchingGrant.id} (${matchingGrant.provider}/${matchingGrant.serviceModelId}, ${matchingGrant.retentionPolicy}).`,
    checks,
  };
}
