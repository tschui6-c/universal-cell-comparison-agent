import crypto from 'node:crypto';
import { getDb } from '../storage/store.js';
import { inspectAndOptimizeDataset } from '../optimization/engine.js';
import { identifyCellCandidates } from '../cell_selection/engine.js';
import {
  analyzeDataAvailability,
  assessComparability,
  buildAndValidateComparisonPlan,
  resolveComparisonTargets,
} from '../planning/engine.js';
import {
  parseGmtContent,
  runBulkDifferentialExpression,
  runDeepThinkingDiscovery,
  runFunctionalComparison,
  runMetabolicComparison,
  runPathwayEnrichment,
  runProteinAndLiteratureEnrichment,
  runScRnaDifferentialExpression,
} from '../skills/registry.js';
import {
  runCellCellCommunication,
  runCellCycleScoring,
  runCellStateAssessment,
  runCoexpressionHubNetwork,
  runTfRegulonActivity,
} from '../skills/advancedSkills.js';
import { computeRouter } from '../compute/router.js';
import { evaluatePrivacyRouting, recordAuditLog } from '../privacy/router.js';
import { emitDecisionEventNonBlocking, getActiveConfiguration } from '../monitoring/engine.js';
import { generateComparisonReport } from '../reports/generator.js';

export const WORKFLOW_STATES = [
  'CREATED',
  'INGESTING',
  'CLASSIFYING',
  'OPTIMIZING_DATA',
  'QUALITY_CHECKING',
  'IDENTIFYING_TARGETS',
  'PLANNING',
  'VALIDATING_PLAN',
  'EXECUTING',
  'VALIDATING_RESULTS',
  'INTERPRETING',
  'GENERATING_REPORT',
  'COMPLETED',
  'NEEDS_USER_INPUT',
  'PARTIALLY_COMPLETED',
  'FAILED',
  'CANCELLED',
];

function appendLog(comparison, state, message, details = {}) {
  const logs = Array.isArray(comparison.executionLogs) ? comparison.executionLogs : [];
  logs.push({
    timestamp: new Date().toISOString(),
    state,
    message,
    details,
  });
  return logs.slice(-80);
}

function upsertCheckpoint(comparison, { stage, title, prompt, payload, status = 'AWAITING_REVIEW' }) {
  const checkpoints = Array.isArray(comparison.checkpoints) ? [...comparison.checkpoints] : [];
  const existingIdx = checkpoints.findIndex((c) => c.stage === stage);
  const cp = {
    checkpointId: existingIdx >= 0 ? checkpoints[existingIdx].checkpointId : `chk_${stage.toLowerCase()}_${crypto.randomBytes(3).toString('hex')}`,
    stage,
    title,
    prompt,
    status,
    payload,
    userFeedback: existingIdx >= 0 ? checkpoints[existingIdx].userFeedback || null : null,
    createdAt: existingIdx >= 0 ? checkpoints[existingIdx].createdAt : new Date().toISOString(),
    resolvedAt: status === 'CONFIRMED' || status === 'MODIFIED' ? new Date().toISOString() : null,
  };
  if (existingIdx >= 0) checkpoints[existingIdx] = cp;
  else checkpoints.push(cp);
  return checkpoints;
}

export async function loadComparisonDatasets(ownerId, datasetIds = []) {
  const db = getDb();
  const datasets = [];
  for (const id of datasetIds) {
    const snap = await db.collection('datasets').doc(id).get();
    if (snap.exists) {
      const d = snap.data();
      if (d.ownerId === ownerId) {
        datasets.push(d);
      }
    }
  }
  return datasets;
}

export async function loadUserGrants(ownerId) {
  const db = getDb();
  const snap = await db.collection('privacy_grants').where('ownerId', '==', ownerId).get();
  return snap.docs.map((d) => d.data());
}

/**
 * Step 1: Create new comparison workflow
 */
export async function createComparison({ ownerId, title, researchObjective, selectionMode = 'HYBRID', privacyTier = 'PRIVATE_CLOUD' }) {
  const db = getDb();
  const activeCfg = await getActiveConfiguration();
  const id = `cmp_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  const comparison = {
    id,
    ownerId,
    title: String(title || 'Untitled Cell Comparison').slice(0, 200),
    researchObjective: String(researchObjective || '').slice(0, 4000),
    state: 'CREATED',
    stageIndex: 1,
    selectionMode,
    privacyTier,
    configVersion: activeCfg.versionTag,
    datasetIds: [],
    candidates: [],
    targets: [],
    availabilityRecords: [],
    comparabilityAssessments: null,
    plan: null,
    checkpoints: [],
    feedbackHistory: [],
    results: null,
    report: null,
    executionLogs: [
      {
        timestamp: now,
        state: 'CREATED',
        message: 'Comparison workflow initialized.',
        details: { selectionMode, privacyTier, configVersion: activeCfg.versionTag },
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  await db.collection('comparisons').doc(id).set(comparison);
  emitDecisionEventNonBlocking({
    taskId: id,
    stage: 'CREATED',
    status: 'OK',
    configVersion: activeCfg.versionTag,
    decisionSummary: { modality: 'pending' },
  });

  return comparison;
}

/**
 * Step 2 + Phase 2: Ingest dataset & run Data Optimization + QC (Checkpoint 1)
 */
export async function attachAndOptimizeDataset({
  comparison,
  ownerId,
  filename,
  buffer,
  sourceType,
  sourceOrigin,
  sensitivityTier = 'INTERNAL',
  storageMeta,
  userAnnotations = {},
}) {
  const startMs = Date.now();
  const db = getDb();
  const activeCfg = await getActiveConfiguration();

  const optimized = inspectAndOptimizeDataset({
    filename,
    buffer,
    sourceType,
    userAnnotations,
    config: activeCfg.configPayload,
  });

  const dsId = `ds_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  // Keep Firestore document lean (<1 MB); cap matrix preview if extraordinarily large while keeping full matrix for typical datasets
  const datasetDoc = {
    id: dsId,
    ownerId,
    comparisonId: comparison.id,
    name: filename,
    sourceType,
    sourceOrigin: sourceOrigin || filename,
    sensitivityTier,
    sha256: storageMeta.sha256,
    storageKey: storageMeta.storageKey,
    storageDriver: storageMeta.driver,
    sizeBytes: storageMeta.sizeBytes,
    detectedFormat: optimized.detectedFormat,
    detectedModality: optimized.detectedModality,
    speciesInfo: optimized.speciesInfo,
    optimizationReport: optimized.optimizationReport,
    standardizedData: optimized.standardizedData,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection('datasets').doc(dsId).set(datasetDoc);

  const nextDatasetIds = Array.from(new Set([...(comparison.datasetIds || []), dsId]));
  const requiresConfirm = Boolean(optimized.optimizationReport.requiresConfirmation);
  const nextState = requiresConfirm ? 'NEEDS_USER_INPUT' : 'QUALITY_CHECKING';

  const checkpoints = upsertCheckpoint(comparison, {
    stage: 'OPTIMIZATION_REVIEW',
    title: 'Checkpoint 1: Data Standardization & QC Verification',
    prompt: requiresConfirm
      ? 'Review uncertain semantic mappings, species detection, or QC warnings before proceeding to cell identification.'
      : 'Data optimization and QC completed cleanly. Review standardized schema or confirm to proceed.',
    status: requiresConfirm ? 'AWAITING_REVIEW' : 'READY_TO_CONFIRM',
    payload: {
      datasetId: dsId,
      detectedFormat: optimized.detectedFormat,
      detectedModality: optimized.detectedModality,
      qualityGrade: optimized.optimizationReport.qcMetrics?.qualityGrade || 'GOOD',
      uncertainMappingsCount: optimized.optimizationReport.uncertainMappings?.length || 0,
      warningCount: optimized.optimizationReport.warnings?.length || 0,
    },
  });

  const updatedComparison = {
    ...comparison,
    datasetIds: nextDatasetIds,
    state: nextState,
    stageIndex: 4,
    checkpoints,
    executionLogs: appendLog(
      comparison,
      nextState,
      `Ingested & optimized "${filename}" (${optimized.detectedFormat} / ${optimized.detectedModality}).`,
      { datasetId: dsId, qualityGrade: optimized.optimizationReport.qcMetrics?.qualityGrade }
    ),
    updatedAt: now,
  };

  await db.collection('comparisons').doc(comparison.id).set(updatedComparison);

  emitDecisionEventNonBlocking({
    taskId: comparison.id,
    stage: 'OPTIMIZING_DATA',
    status: requiresConfirm ? 'NEEDS_USER_INPUT' : 'OK',
    durationMs: Date.now() - startMs,
    errorCategory: optimized.optimizationReport.warnings?.some((w) => w.includes('Underpowered'))
      ? 'UNDERPOWERED_DATA'
      : 'NONE',
    configVersion: activeCfg.versionTag,
    decisionSummary: {
      modality: optimized.detectedModality,
      uncertainMappingCount: optimized.optimizationReport.uncertainMappings?.length || 0,
    },
  });

  return { dataset: datasetDoc, comparison: updatedComparison };
}

/**
 * Resolve Checkpoint 1 (Optimization / Schema Mapping Confirmation)
 */
export async function confirmOptimizationCheckpoint({ comparison, ownerId, approvedMappings = {}, speciesOverride = null, feedbackNote = '' }) {
  const db = getDb();
  const datasets = await loadComparisonDatasets(ownerId, comparison.datasetIds);
  const now = new Date().toISOString();

  if (speciesOverride) {
    for (const ds of datasets) {
      ds.speciesInfo = { species: speciesOverride, taxonId: speciesOverride === 'Homo sapiens' ? 'NCBI:txid9606' : null, confidence: 1.0 };
      ds.optimizationReport.speciesInfo = ds.speciesInfo;
      await db.collection('datasets').doc(ds.id).set(ds);
    }
  }

  const checkpoints = (comparison.checkpoints || []).map((cp) =>
    cp.stage === 'OPTIMIZATION_REVIEW'
      ? {
          ...cp,
          status: Object.keys(approvedMappings).length > 0 || speciesOverride ? 'MODIFIED' : 'CONFIRMED',
          userFeedback: { approvedMappings, speciesOverride, feedbackNote },
          resolvedAt: now,
        }
      : cp
  );

  const updated = {
    ...comparison,
    state: 'QUALITY_CHECKING',
    checkpoints,
    executionLogs: appendLog(comparison, 'QUALITY_CHECKING', 'Checkpoint 1 confirmed by researcher.', {
      speciesOverride,
      overrideCount: Object.keys(approvedMappings).length,
    }),
    updatedAt: now,
  };
  await db.collection('comparisons').doc(comparison.id).set(updated);

  emitDecisionEventNonBlocking({
    taskId: comparison.id,
    stage: 'CHECKPOINT_1_RESOLVED',
    status: 'OK',
    configVersion: comparison.configVersion,
    decisionSummary: {
      checkpointOutcome: Object.keys(approvedMappings).length > 0 ? 'MODIFIED' : 'CONFIRMED',
      userOverrideCount: Object.keys(approvedMappings).length + (speciesOverride ? 1 : 0),
    },
  });

  return updated;
}

/**
 * Step 3 + Phase 3: Flexible Hybrid Cell Identification (Checkpoint 2)
 */
export async function runCellIdentification({ comparison, ownerId, selectionMode, manualTargets = [] }) {
  const startMs = Date.now();
  const db = getDb();
  const activeCfg = await getActiveConfiguration();
  const datasets = await loadComparisonDatasets(ownerId, comparison.datasetIds);

  if (datasets.length === 0) {
    throw new Error('At least one dataset must be attached before running cell identification.');
  }

  const mode = selectionMode || comparison.selectionMode || 'HYBRID';
  const result = identifyCellCandidates({
    datasets,
    selectionMode: mode,
    manualTargets,
    config: activeCfg.configPayload,
  });

  const now = new Date().toISOString();
  const checkpoints = upsertCheckpoint(comparison, {
    stage: 'CELL_IDENTITY_CONFIRMATION',
    title: 'Checkpoint 2: Cell Identity & Target Confirmation',
    prompt: result.hasConflicts
      ? 'Conflict detected between manual label and marker gene evidence. Confirm, select alternative, or mark Unknown.'
      : 'Review candidate cell identities, entity levels, and supporting marker evidence before planning.',
    status: 'AWAITING_REVIEW',
    payload: {
      candidateCount: result.candidates.length,
      hasConflicts: result.hasConflicts,
      selectionMode: mode,
    },
  });

  const updated = {
    ...comparison,
    selectionMode: mode,
    state: 'NEEDS_USER_INPUT',
    stageIndex: 3,
    candidates: result.candidates,
    checkpoints,
    executionLogs: appendLog(
      comparison,
      'IDENTIFYING_TARGETS',
      `Identified ${result.candidates.length} candidate target(s) in ${mode} mode (conflicts: ${result.hasConflicts}).`
    ),
    updatedAt: now,
  };

  await db.collection('comparisons').doc(comparison.id).set(updated);

  emitDecisionEventNonBlocking({
    taskId: comparison.id,
    stage: 'IDENTIFYING_TARGETS',
    status: result.hasConflicts ? 'CONFLICT_DETECTED' : 'NEEDS_USER_INPUT',
    durationMs: Date.now() - startMs,
    configVersion: activeCfg.versionTag,
    decisionSummary: {
      modality: datasets[0]?.detectedModality || 'unknown',
      checkpointOutcome: result.hasConflicts ? 'CONFLICT' : 'AWAITING_REVIEW',
    },
  });

  return { comparison: updated, ...result };
}

/**
 * Resolve Checkpoint 2: Confirm / Reject / Override Cell Targets & Save Reusable Cell Profiles
 */
export async function confirmComparisonTargets({ comparison, ownerId, confirmedTargets = [], saveProfiles = true, feedbackNote = '' }) {
  const db = getDb();
  const activeCfg = await getActiveConfiguration();
  const datasets = await loadComparisonDatasets(ownerId, comparison.datasetIds);

  const resolved = resolveComparisonTargets(confirmedTargets, datasets, activeCfg.configPayload);
  if (resolved.length < 2) {
    throw new Error('At least 2 non-rejected comparison targets must be confirmed to proceed.');
  }

  const now = new Date().toISOString();
  if (saveProfiles) {
    for (const tgt of resolved) {
      const profileId = `prof_${crypto.createHash('sha1').update(`${ownerId}:${tgt.label}:${tgt.entityLevel}`).digest('hex').slice(0, 12)}`;
      const existingSnap = await db.collection('cell_profiles').doc(profileId).get();
      const prevHistory = existingSnap.exists ? existingSnap.data().updateHistory || [] : [];
      const profile = {
        id: profileId,
        ownerId,
        label: tgt.label,
        entityLevel: tgt.entityLevel,
        ontologyId: tgt.ontologyId || 'UNASSIGNED',
        species: tgt.species || 'Unknown',
        sourceDatasetId: tgt.datasetId,
        confirmationStatus: tgt.confirmationStatus,
        updateHistory: [
          ...prevHistory.slice(-9),
          { updatedAt: now, comparisonId: comparison.id, action: tgt.confirmationStatus, note: feedbackNote || 'Confirmed in Checkpoint 2' },
        ],
        createdAt: existingSnap.exists ? existingSnap.data().createdAt : now,
        updatedAt: now,
      };
      await db.collection('cell_profiles').doc(profileId).set(profile);
    }
  }

  const availabilityRecords = analyzeDataAvailability(resolved, datasets);
  const comparabilityAssessments = assessComparability(resolved, datasets);

  const userOverrideCount = confirmedTargets.filter(
    (t) => t.action === 'SELECT_ALTERNATIVE' || t.action === 'MARK_UNKNOWN' || t.action === 'REJECT'
  ).length;

  const checkpoints = (comparison.checkpoints || []).map((cp) =>
    cp.stage === 'CELL_IDENTITY_CONFIRMATION'
      ? {
          ...cp,
          status: userOverrideCount > 0 ? 'MODIFIED' : 'CONFIRMED',
          userFeedback: { confirmedCount: resolved.length, userOverrideCount, feedbackNote },
          resolvedAt: now,
        }
      : cp
  );

  const updated = {
    ...comparison,
    state: 'PLANNING',
    stageIndex: 5,
    targets: resolved,
    availabilityRecords,
    comparabilityAssessments,
    checkpoints,
    executionLogs: appendLog(
      comparison,
      'PLANNING',
      `Confirmed ${resolved.length} comparison targets. Overall comparability: ${comparabilityAssessments.overallClassification}.`
    ),
    updatedAt: now,
  };

  await db.collection('comparisons').doc(comparison.id).set(updated);

  emitDecisionEventNonBlocking({
    taskId: comparison.id,
    stage: 'CHECKPOINT_2_RESOLVED',
    status: 'OK',
    configVersion: activeCfg.versionTag,
    decisionSummary: {
      comparabilityTier: comparabilityAssessments.overallClassification,
      checkpointOutcome: userOverrideCount > 0 ? 'MODIFIED' : 'CONFIRMED',
      userOverrideCount,
    },
  });

  return updated;
}

/**
 * Step 5: Generate & Validate Editable Comparison Plan (Checkpoint 3)
 */
export async function generateComparisonPlan({ comparison, ownerId, userOverrides = {} }) {
  const startMs = Date.now();
  const db = getDb();
  const activeCfg = await getActiveConfiguration();
  const [datasets, grants] = await Promise.all([
    loadComparisonDatasets(ownerId, comparison.datasetIds),
    loadUserGrants(ownerId),
  ]);

  const plan = buildAndValidateComparisonPlan({
    comparisonId: comparison.id,
    researchObjective: comparison.researchObjective,
    targets: comparison.targets || [],
    datasets,
    privacyTier: comparison.privacyTier || 'PRIVATE_CLOUD',
    grants,
    userOverrides,
    config: activeCfg.configPayload,
  });

  const now = new Date().toISOString();
  const checkpoints = upsertCheckpoint(comparison, {
    stage: 'PLAN_AND_PRIVACY_APPROVAL',
    title: 'Checkpoint 3: Comparison Plan & Privacy Approval',
    prompt: plan.validator.canExecute
      ? `Review ${plan.validator.selectedSkillCount} selected skill(s), comparability tier (${plan.comparability.overallClassification}), and privacy boundaries before executing computation.`
      : `Plan validation blocked execution: ${plan.validator.errors.join(' ')}`,
    status: 'AWAITING_REVIEW',
    payload: {
      planId: plan.planId,
      canExecute: plan.validator.canExecute,
      comparability: plan.comparability.overallClassification,
      selectedSkills: plan.skillAssignments.filter((s) => s.selectionStatus === 'SELECTED').map((s) => s.skillId),
    },
  });

  const updated = {
    ...comparison,
    state: 'NEEDS_USER_INPUT',
    stageIndex: 5,
    availabilityRecords: plan.availability,
    comparabilityAssessments: plan.comparability,
    plan,
    checkpoints,
    executionLogs: appendLog(
      comparison,
      'VALIDATING_PLAN',
      `Generated comparison plan ${plan.planId}: ${plan.validator.selectedSkillCount} selected, ${plan.validator.unavailableSkillCount} skipped/blocked.`
    ),
    updatedAt: now,
  };

  await db.collection('comparisons').doc(comparison.id).set(updated);

  emitDecisionEventNonBlocking({
    taskId: comparison.id,
    stage: 'PLANNING',
    status: plan.validator.canExecute ? 'NEEDS_USER_INPUT' : 'BLOCKED',
    durationMs: Date.now() - startMs,
    selectedSkills: plan.skillAssignments.filter((s) => s.selectionStatus === 'SELECTED').map((s) => s.skillId),
    errorCategory: plan.validator.canExecute ? 'NONE' : 'COMPARABILITY_BLOCKED',
    configVersion: activeCfg.versionTag,
    decisionSummary: {
      modality: datasets[0]?.detectedModality || 'unknown',
      comparabilityTier: plan.comparability.overallClassification,
    },
  });

  return { comparison: updated, plan };
}

/**
 * Resolve Checkpoint 3: User confirms/edits the Comparison Plan
 */
export async function confirmComparisonPlan({ comparison, ownerId, userOverrides = {}, feedbackNote = '' }) {
  const db = getDb();
  const activeCfg = await getActiveConfiguration();
  const [datasets, grants] = await Promise.all([
    loadComparisonDatasets(ownerId, comparison.datasetIds),
    loadUserGrants(ownerId),
  ]);

  // Re-validate plan with any user parameter/skill edits (never bypasses essential scientific/privacy blocks)
  const plan = buildAndValidateComparisonPlan({
    comparisonId: comparison.id,
    researchObjective: comparison.researchObjective,
    targets: comparison.targets || [],
    datasets,
    privacyTier: comparison.privacyTier || 'PRIVATE_CLOUD',
    grants,
    userOverrides,
    config: activeCfg.configPayload,
  });

  if (!plan.validator.canExecute) {
    throw new Error(`PLAN_VALIDATION_FAILED: ${plan.validator.errors.join(' ')}`);
  }

  const now = new Date().toISOString();
  const modified = Boolean(
    userOverrides.disabledSkillIds?.length ||
      userOverrides.fdrThreshold !== undefined ||
      userOverrides.log2FcThreshold !== undefined
  );

  const checkpoints = (comparison.checkpoints || []).map((cp) =>
    cp.stage === 'PLAN_AND_PRIVACY_APPROVAL'
      ? {
          ...cp,
          status: modified ? 'MODIFIED' : 'CONFIRMED',
          userFeedback: { userOverrides, feedbackNote },
          resolvedAt: now,
        }
      : cp
  );

  const updated = {
    ...comparison,
    state: 'VALIDATING_PLAN',
    plan: { ...plan, confirmedAt: now },
    checkpoints,
    executionLogs: appendLog(comparison, 'VALIDATING_PLAN', `Checkpoint 3 plan ${plan.planId} approved for execution.`),
    updatedAt: now,
  };

  await db.collection('comparisons').doc(comparison.id).set(updated);
  return updated;
}

/**
 * Step 6 & 7: Execute Scientific Skills via Privacy & Compute Routers -> Validate Results -> Generate 16-Section Report
 */
export async function executeComparisonWorkflow({ comparison, ownerId }) {
  const overallStartMs = Date.now();
  const db = getDb();
  const activeCfg = await getActiveConfiguration();
  const [datasets, grants] = await Promise.all([
    loadComparisonDatasets(ownerId, comparison.datasetIds),
    loadUserGrants(ownerId),
  ]);

  if (!comparison.plan || !comparison.plan.validator?.canExecute) {
    throw new Error('A validated and confirmed comparison plan is required before execution.');
  }

  const plan = comparison.plan;
  const selectedSkills = (plan.skillAssignments || []).filter((s) => s.selectionStatus === 'SELECTED');
  const selectedIds = new Set(selectedSkills.map((s) => s.skillId));
  const targetMap = new Map((comparison.targets || []).map((t) => [t.targetId, t]));

  const telemetryRecords = [];
  const skillErrors = [];
  const differentialExpression = [];
  let pathwayEnrichment = null;
  let functionalComparison = null;
  let metabolicComparison = null;
  let morphologyComparison = null;
  let tfRegulonActivity = null;
  let cellCellCommunication = null;
  let cellCycleScoring = null;
  let cellStateAssessment = null;
  let coexpressionHubNetwork = null;
  let proteinAndLiterature = { externalLookupExecuted: false, uniprotAnnotations: [], literatureCitations: [] };

  // Mark EXECUTING
  await db.collection('comparisons').doc(comparison.id).update({
    state: 'EXECUTING',
    stageIndex: 6,
    updatedAt: new Date().toISOString(),
  });

  const jobId = `job_${comparison.id}_${Date.now().toString(36)}`;
  const primaryPair = plan.parameters?.targetPairs?.[0] || null;
  const primaryRefTarget = primaryPair ? targetMap.get(primaryPair.referenceTargetId) : comparison.targets?.[0];
  const primaryQryTarget = primaryPair ? targetMap.get(primaryPair.queryTargetId) : comparison.targets?.[1];
  const isScRnaMode = selectedIds.has('gene_expression_scrna') || datasets[0]?.detectedModality === 'scrna_seq';

  try {
    // 1. Differential Expression (Bulk or scRNA-seq)
    if (selectedIds.has('gene_expression_bulk') || selectedIds.has('gene_expression_scrna')) {
      const isScRna = selectedIds.has('gene_expression_scrna');
      const deExec = await computeRouter.localCpu.execute(`${jobId}_de`, () => {
        const pairs = plan.parameters?.targetPairs || [];
        const outputs = [];
        for (const pair of pairs) {
          const refTarget = targetMap.get(pair.referenceTargetId);
          const queryTarget = targetMap.get(pair.queryTargetId);
          if (!refTarget || !queryTarget) continue;
          const out = isScRna
            ? runScRnaDifferentialExpression({ datasets, refTarget, queryTarget, parameters: plan.parameters })
            : runBulkDifferentialExpression({ datasets, refTarget, queryTarget, parameters: plan.parameters });
          outputs.push(out);
        }
        return outputs;
      });
      differentialExpression.push(...deExec.result);
      telemetryRecords.push({ skillId: isScRna ? 'gene_expression_scrna' : 'gene_expression_bulk', ...deExec.telemetry });
    }

    const primaryDe = differentialExpression[0] || null;

    // 2. Pathway Enrichment (MSigDB Hallmark 50 + GO/Reactome + Custom .gmt: ORA + 400-perm GSEA NES)
    if (selectedIds.has('pathway_enrichment') && primaryDe) {
      const pwExec = await computeRouter.localCpu.execute(`${jobId}_pathway`, () =>
        runPathwayEnrichment({
          deResult: primaryDe,
          customGeneSets: comparison.customGeneSets || [],
          config: activeCfg.configPayload,
        })
      );
      pathwayEnrichment = pwExec.result;
      telemetryRecords.push({ skillId: 'pathway_enrichment', ...pwExec.telemetry });
    }

    // 3. Cellular Function Inference (Permutation-tested GSEA NES — explicit indirect proxy)
    if (selectedIds.has('cell_function_inference') && primaryDe) {
      const fnExec = await computeRouter.localCpu.execute(`${jobId}_func`, () =>
        runFunctionalComparison({ deResult: primaryDe })
      );
      functionalComparison = fnExec.result;
      telemetryRecords.push({ skillId: 'cell_function_inference', ...fnExec.telemetry });
    }

    // 4. Metabolic Comparison
    if (selectedIds.has('metabolic_comparison') && primaryDe) {
      const metExec = await computeRouter.localCpu.execute(`${jobId}_metab`, () =>
        runMetabolicComparison({ deResult: primaryDe, modality: datasets[0]?.detectedModality })
      );
      metabolicComparison = metExec.result;
      telemetryRecords.push({ skillId: 'metabolic_comparison', ...metExec.telemetry });
    }

    // 5. NEW SKILL: Upstream Transcription Factor Activity (DoRothEA / decoupler ULM)
    if (selectedIds.has('tf_regulon_activity') && primaryDe) {
      const tfExec = await computeRouter.localCpu.execute(`${jobId}_tf`, () =>
        runTfRegulonActivity({ deResult: primaryDe })
      );
      tfRegulonActivity = tfExec.result;
      telemetryRecords.push({ skillId: 'tf_regulon_activity', ...tfExec.telemetry });
    }

    // 6. NEW SKILL: Cell-Cell Communication / Ligand-Receptor Inference (CellPhoneDB-lite)
    if (selectedIds.has('cell_cell_communication') && (comparison.targets || []).length >= 2) {
      const commExec = await computeRouter.localCpu.execute(`${jobId}_lr`, () =>
        runCellCellCommunication({ datasets, targets: comparison.targets || [] })
      );
      cellCellCommunication = commExec.result;
      telemetryRecords.push({ skillId: 'cell_cell_communication', ...commExec.telemetry });
    }

    // 7. NEW SKILL: Cell Cycle Phase Scoring (Tirosh 2016 G1/S/G2M + Confounding Check)
    if (selectedIds.has('cell_cycle_scoring') && primaryRefTarget && primaryQryTarget) {
      const ccExec = await computeRouter.localCpu.execute(`${jobId}_cycle`, () =>
        runCellCycleScoring({ datasets, refTarget: primaryRefTarget, queryTarget: primaryQryTarget })
      );
      cellCycleScoring = ccExec.result;
      telemetryRecords.push({ skillId: 'cell_cycle_scoring', ...ccExec.telemetry });
    }

    // 8. NEW SKILL: Cell Fate & Stress State Assessment (6 Core Cellular States)
    if (selectedIds.has('cell_state_assessment') && primaryRefTarget && primaryQryTarget) {
      const stExec = await computeRouter.localCpu.execute(`${jobId}_states`, () =>
        runCellStateAssessment({
          datasets,
          refTarget: primaryRefTarget,
          queryTarget: primaryQryTarget,
          isScRna: isScRnaMode,
        })
      );
      cellStateAssessment = stExec.result;
      telemetryRecords.push({ skillId: 'cell_state_assessment', ...stExec.telemetry });
    }

    // 9. NEW SKILL: Co-Expression Network & Hub Gene Discovery (WGCNA-lite / Spearman)
    if (selectedIds.has('coexpression_hub_network') && primaryRefTarget && primaryQryTarget) {
      const netExec = await computeRouter.localCpu.execute(`${jobId}_coexp`, () =>
        runCoexpressionHubNetwork({
          datasets,
          refTarget: primaryRefTarget,
          queryTarget: primaryQryTarget,
          deResult: primaryDe,
        })
      );
      coexpressionHubNetwork = netExec.result;
      telemetryRecords.push({ skillId: 'coexpression_hub_network', ...netExec.telemetry });
    }

    // 10. Morphology Image Header Comparison (if microscopy images uploaded)
    if (selectedIds.has('morphology_comparison')) {
      const images = datasets
        .filter((d) => d.detectedModality === 'microscopy_image')
        .map((d) => ({
          datasetId: d.id,
          name: d.name,
          format: d.detectedFormat,
          dimensions: d.standardizedData?.imageMeta || {},
        }));
      morphologyComparison = {
        skillId: 'morphology_comparison',
        epistemicTier: 'DIRECT_OBSERVATION',
        images,
        note: 'Header dimensions extracted; pixel-level cellular/organelle segmentation requires Cellpose/CellProfiler GPU container.',
      };
    }

    // 11. Privacy-Gated Protein & Literature Knowledge Lookup
    if ((selectedIds.has('protein_analysis') || selectedIds.has('literature_retrieval')) && primaryDe) {
      const sensRank = { PUBLIC: 0, INTERNAL: 1, CONFIDENTIAL: 2, RESTRICTED_PHI: 3 };
      const maxSensitivity = datasets.reduce(
        (acc, d) => ((sensRank[d.sensitivityTier] ?? 2) > sensRank[acc] ? d.sensitivityTier : acc),
        'PUBLIC'
      );
      const extPrivacyCheck = evaluatePrivacyRouting({
        datasetSensitivity: maxSensitivity,
        requestedEnvironment: 'EXTERNAL_SERVICE',
        skillManifest: {
          id: 'literature_retrieval',
          privacyManifest: {
            allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD', 'EXTERNAL_SERVICE'],
            requiresExternalCall: true,
            publicKnowledgeLookupOnly: true,
            outboundFields: ['gene_symbols'],
          },
        },
        grants,
        comparisonId: comparison.id,
      });

      await recordAuditLog({
        actorUid: ownerId,
        action: 'PRIVACY_ROUTER_EXTERNAL_KNOWLEDGE',
        decision: extPrivacyCheck.decision,
        resourceType: 'comparison',
        resourceId: comparison.id,
        reason: extPrivacyCheck.reason,
        metadata: { sensitivityTier: maxSensitivity, environment: extPrivacyCheck.executionEnvironment || 'BLOCKED' },
      });

      proteinAndLiterature = await runProteinAndLiteratureEnrichment({
        deResult: primaryDe,
        allowExternalLookup: extPrivacyCheck.allowed,
      });
    }

    // 12. Deep Thinking: Swanson A->B->C Hidden Hypothesis Discovery (Privacy-Gated)
    let deepThinking = null;
    if (selectedIds.has('hidden_hypothesis_discovery') && primaryDe) {
      const sensRank = { PUBLIC: 0, INTERNAL: 1, CONFIDENTIAL: 2, RESTRICTED_PHI: 3 };
      const maxSensitivity = datasets.reduce(
        (acc, d) => ((sensRank[d.sensitivityTier] ?? 2) > sensRank[acc] ? d.sensitivityTier : acc),
        'PUBLIC'
      );
      const dtPrivacyCheck = evaluatePrivacyRouting({
        datasetSensitivity: maxSensitivity,
        requestedEnvironment: 'EXTERNAL_SERVICE',
        skillManifest: {
          id: 'hidden_hypothesis_discovery',
          privacyManifest: {
            allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD', 'EXTERNAL_SERVICE'],
            requiresExternalCall: true,
            publicKnowledgeLookupOnly: true,
            outboundFields: ['gene_symbols'],
          },
        },
        grants,
        comparisonId: comparison.id,
      });
      const dtExec = await computeRouter.localCpu.execute(`${jobId}_deepthink`, () =>
        runDeepThinkingDiscovery({
          deResult: primaryDe,
          researchContext: comparison.researchObjective || '',
          allowExternalLookup: dtPrivacyCheck.allowed,
        })
      );
      deepThinking = dtExec.result;
      telemetryRecords.push({ skillId: 'hidden_hypothesis_discovery', ...dtExec.telemetry });
    }

    const executionResults = {
      executedAt: new Date().toISOString(),
      differentialExpression,
      pathwayEnrichment,
      functionalComparison,
      metabolicComparison,
      tfRegulonActivity,
      cellCellCommunication,
      cellCycleScoring,
      cellStateAssessment,
      coexpressionHubNetwork,
      morphologyComparison,
      proteinAndLiterature,
      deepThinking,
      telemetry: telemetryRecords,
      errors: skillErrors,
    };

    const report = generateComparisonReport({
      comparison,
      datasets,
      plan,
      executionResults,
      configVersionTag: activeCfg.versionTag,
    });

    const finalState = skillErrors.length > 0 ? 'PARTIALLY_COMPLETED' : 'COMPLETED';
    const totalDurationMs = Date.now() - overallStartMs;
    const now = new Date().toISOString();

    const updated = {
      ...comparison,
      state: finalState,
      stageIndex: 7,
      results: executionResults,
      report,
      executionSummary: {
        totalDurationMs,
        skillsExecutedCount: selectedSkills.length,
        primarySignificantGenes:
          (primaryDe?.summary?.significantUp || 0) + (primaryDe?.summary?.significantDown || 0),
        enrichedPathwaysCount: pathwayEnrichment?.enrichedCount || 0,
        completedAt: now,
      },
      executionLogs: appendLog(
        comparison,
        finalState,
        `Executed ${selectedSkills.length} scientific skill(s) in ${totalDurationMs}ms and generated 16-section reproducible report.`
      ),
      updatedAt: now,
    };

    await db.collection('comparisons').doc(comparison.id).set(updated);

    const toolVersions = Object.fromEntries(selectedSkills.map((s) => [s.skillId, s.version]));
    emitDecisionEventNonBlocking({
      taskId: comparison.id,
      stage: finalState,
      status: 'OK',
      selectedSkills: selectedSkills.map((s) => s.skillId),
      toolVersions,
      durationMs: totalDurationMs,
      errorCategory: 'NONE',
      computeTarget: 'LOCAL_CPU',
      resourceUsage: {
        cpuCoresAvailable: telemetryRecords[0]?.cpuCoresAvailable || 1,
        memoryDeltaMb: telemetryRecords.reduce((a, t) => a + (t.memoryDeltaMb || 0), 0),
        gpuUsed: false,
      },
      configVersion: activeCfg.versionTag,
      decisionSummary: {
        modality: datasets[0]?.detectedModality || 'unknown',
        comparabilityTier: plan.comparability?.overallClassification || 'N/A',
        checkpointOutcome: 'EXECUTED',
      },
    });

    return updated;
  } catch (err) {
    const now = new Date().toISOString();
    const isCancelled = String(err.message || '').includes('cancelled');
    const failState = isCancelled ? 'CANCELLED' : 'FAILED';
    const updated = {
      ...comparison,
      state: failState,
      executionLogs: appendLog(comparison, failState, `Execution stopped: ${err.message}`),
      updatedAt: now,
    };
    await db.collection('comparisons').doc(comparison.id).set(updated);

    emitDecisionEventNonBlocking({
      taskId: comparison.id,
      stage: failState,
      status: 'ERROR',
      durationMs: Date.now() - overallStartMs,
      errorCategory: isCancelled ? 'USER_CANCELLED' : 'COMPUTE_ERROR',
      configVersion: activeCfg.versionTag,
    });

    throw err;
  }
}

/**
 * Researcher Feedback Loop (feeds Track B Optimization Suggestion Engine without exposing raw data)
 */
export async function recordResearcherFeedback({ comparison, rating, category, comment = '', stage = 'POST_REPORT' }) {
  const db = getDb();
  const now = new Date().toISOString();
  const feedbackEntry = {
    feedbackId: `fb_${crypto.randomBytes(4).toString('hex')}`,
    stage,
    rating: Math.max(1, Math.min(5, Number(rating) || 4)),
    category: String(category || 'scientific_utility').slice(0, 48),
    comment: String(comment || '').slice(0, 1000),
    createdAt: now,
  };

  const feedbackHistory = [...(comparison.feedbackHistory || []), feedbackEntry];
  const updated = {
    ...comparison,
    feedbackHistory,
    updatedAt: now,
  };
  await db.collection('comparisons').doc(comparison.id).set(updated);

  // Send strictly anonymized metadata signal to Track B (comment text omitted from developer stream to protect potential PII!)
  emitDecisionEventNonBlocking({
    taskId: comparison.id,
    stage: 'USER_FEEDBACK',
    status: 'OK',
    configVersion: comparison.configVersion || 'v1.0.0',
    decisionSummary: {
      feedbackRating: feedbackEntry.rating,
      feedbackCategory: feedbackEntry.category,
    },
  });

  return { comparison: updated, feedback: feedbackEntry };
}

/**
 * Attach parsed custom .gmt Gene Sets to a comparison (persisted for Pathway ORA + GSEA NES).
 */
export async function attachCustomGmtGeneSets({ comparison, gmtText, sourceName = 'Custom User GMT' }) {
  const parsed = parseGmtContent(gmtText, sourceName);
  if (parsed.length === 0) {
    throw new Error('INVALID_GMT: No valid gene sets found (each line requires: SET_NAME<TAB>DESCRIPTION<TAB>GENE1<TAB>GENE2...).');
  }
  const db = getDb();
  const existing = Array.isArray(comparison.customGeneSets) ? comparison.customGeneSets : [];
  const mergedMap = new Map(existing.map((s) => [s.id, s]));
  for (const s of parsed) mergedMap.set(s.id, s);
  const customGeneSets = Array.from(mergedMap.values()).slice(0, 100);
  const now = new Date().toISOString();

  const updated = {
    ...comparison,
    customGeneSets,
    executionLogs: appendLog(
      comparison,
      comparison.state,
      `Attached ${parsed.length} custom .gmt gene set(s) from "${sourceName}" (total custom sets: ${customGeneSets.length}).`
    ),
    updatedAt: now,
  };
  await db.collection('comparisons').doc(comparison.id).set(updated);
  return { comparison: updated, addedCount: parsed.length, customGeneSets };
}

