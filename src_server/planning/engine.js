import crypto from 'node:crypto';
import { evaluatePrivacyRouting } from '../privacy/router.js';
import { computeRouter } from '../compute/router.js';
import { SKILL_CATALOG } from '../skills/registry.js';

export const AVAILABILITY_STATUSES = ['AVAILABLE', 'MISSING', 'INCOMPATIBLE', 'INVALID', 'PENDING'];
export const COMPARABILITY_LEVELS = [
  'DIRECTLY_COMPARABLE',
  'COMPARABLE_WITH_ADJUSTMENT',
  'LIMITED_COMPARABILITY',
  'NOT_COMPARABLE',
];

/**
 * 6.1 Target Resolver
 * Converts confirmed cell identities / groups into standardized comparison targets.
 */
export function resolveComparisonTargets(confirmedTargets = [], datasets = [], config = {}) {
  const maxTargets = config?.comparisonLimits?.maxTargetsPerComparison ?? 12;
  const dsMap = new Map(datasets.map((d) => [d.id, d]));

  const resolved = confirmedTargets
    .filter((t) => t.action !== 'REJECT')
    .slice(0, maxTargets)
    .map((t, index) => {
      const ds = dsMap.get(t.datasetId) || datasets[0];
      return {
        targetId: t.targetId || `tgt_${index + 1}_${crypto.randomBytes(3).toString('hex')}`,
        label: t.action === 'MARK_UNKNOWN' ? `Unknown Target (${t.sourceGroupKey})` : t.label || t.proposedLabel || t.sourceGroupKey,
        sourceGroupKey: t.sourceGroupKey,
        datasetId: ds?.id || t.datasetId,
        datasetName: ds?.name || 'Dataset',
        entityLevel: t.entityLevel || 'EXPERIMENTAL_GROUP',
        ontologyId: t.action === 'MARK_UNKNOWN' ? null : t.ontologyId || null,
        species: t.species || ds?.speciesInfo?.species || 'Unknown',
        modality: ds?.detectedModality || 'unknown',
        observationCount: t.observationCount || ds?.standardizedData?.groupCounts?.[t.sourceGroupKey] || 0,
        confirmationStatus: t.action || 'CONFIRM',
      };
    });

  return resolved;
}

/**
 * 6.2 Data Availability Analyzer
 */
export function analyzeDataAvailability(targets, datasets) {
  const dsMap = new Map(datasets.map((d) => [d.id, d]));
  const modalities = new Set(targets.map((t) => dsMap.get(t.datasetId)?.detectedModality || t.modality));

  const hasBulk = modalities.has('bulk_rnaseq');
  const hasScRna = modalities.has('scrna_seq');
  const hasExpression = hasBulk || hasScRna;
  const hasProteomics = modalities.has('proteomics');
  const hasMetabolomics = modalities.has('metabolomics');
  const hasMicroscopy = modalities.has('microscopy_image');
  const hasSpatial = modalities.has('spatial_transcriptomics');

  const records = [
    {
      dimension: 'gene_expression',
      label: 'Gene Expression & Differential Analysis',
      status: hasBulk && hasScRna ? 'INCOMPATIBLE' : hasExpression ? 'AVAILABLE' : 'MISSING',
      reason:
        hasBulk && hasScRna
          ? 'Targets mix Bulk RNA-seq and scRNA-seq modalities without pseudobulk harmonization.'
          : hasExpression
          ? `Transcriptomic expression matrices available (${Array.from(modalities).join(', ')}).`
          : 'No RNA-seq gene expression matrix attached.',
    },
    {
      dimension: 'pathway_enrichment',
      label: 'Pathway & Regulatory Network Enrichment',
      status: hasExpression && !(hasBulk && hasScRna) ? 'AVAILABLE' : hasExpression ? 'INCOMPATIBLE' : 'MISSING',
      reason: hasExpression
        ? 'Curated GO, Reactome, and Hallmark pathway sets ready for over-representation & pre-ranked enrichment.'
        : 'Requires differential gene expression or protein abundance outputs.',
    },
    {
      dimension: 'cell_function',
      label: 'Functional State Inference (Transcriptomic Proxy)',
      status: hasExpression ? 'AVAILABLE' : 'MISSING',
      reason: hasExpression
        ? 'Indirect functional module proxies (proliferation, apoptosis, interferon, inflammation) available; labeled explicitly as indirect predictions.'
        : 'Requires transcriptomic or functional assay measurements.',
    },
    {
      dimension: 'protein_analysis',
      label: 'Protein Abundance & UniProt Annotation',
      status: hasProteomics ? 'AVAILABLE' : hasExpression ? 'AVAILABLE' : 'MISSING',
      reason: hasProteomics
        ? 'Direct proteomics abundance table detected.'
        : hasExpression
        ? 'Direct proteomics matrix missing; UniProt functional annotation lookup available for top differentially expressed genes.'
        : 'No proteomics or gene-level expression data available.',
    },
    {
      dimension: 'metabolism',
      label: 'Metabolic Pathway Comparison',
      status: hasMetabolomics ? 'AVAILABLE' : hasExpression ? 'AVAILABLE' : 'MISSING',
      reason: hasMetabolomics
        ? 'Direct metabolomics measurement table detected.'
        : hasExpression
        ? 'Direct metabolite measurements missing; enzyme transcript proxy module (glycolysis/OXPHOS) available with indirect-inference caveat.'
        : 'No metabolomics or transcriptomic data available.',
    },
    {
      dimension: 'morphology',
      label: 'Morphological & Microscopy Comparison',
      status: hasMicroscopy ? 'AVAILABLE' : 'MISSING',
      reason: hasMicroscopy
        ? 'Microscopy image files detected for header/dimension extraction (deep segmentation requires GPU container).'
        : 'No microscopy images (PNG/JPEG/TIFF) uploaded.',
    },
    {
      dimension: 'spatial_analysis',
      label: 'Spatial & Microenvironment Analysis',
      status: hasSpatial ? 'AVAILABLE' : 'MISSING',
      reason: hasSpatial
        ? 'Spatial coordinate columns detected.'
        : 'No spatial transcriptomics coordinates (spatial_x, spatial_y) present in uploaded datasets.',
    },
    {
      dimension: 'literature_retrieval',
      label: 'Literature & Curated Knowledge Synthesis',
      status: targets.length >= 2 ? 'AVAILABLE' : 'PENDING',
      reason: 'Traceable PubMed/database literature cross-referencing available once targets are defined.',
    },
    {
      dimension: 'tf_regulon',
      label: 'Upstream Transcription Factor Activity (DoRothEA / ULM)',
      status: hasExpression && !(hasBulk && hasScRna) ? 'AVAILABLE' : hasExpression ? 'INCOMPATIBLE' : 'MISSING',
      reason: hasExpression
        ? 'Genome-wide differential log2FC available for signed TF-target regulon linear modeling.'
        : 'Requires RNA-seq gene expression differential results.',
    },
    {
      dimension: 'cell_communication',
      label: 'Cell-Cell Communication / Ligand-Receptor Inference',
      status: hasExpression && targets.length >= 2 ? 'AVAILABLE' : 'MISSING',
      reason:
        hasExpression && targets.length >= 2
          ? 'Multi-population expression matrix ready for directed Sender -> Receiver Ligand-Receptor permutation inference.'
          : 'Requires >= 2 expression populations to infer intercellular signaling.',
    },
    {
      dimension: 'cell_cycle',
      label: 'Cell Cycle Phase Scoring (G1 / S / G2M)',
      status: hasExpression ? 'AVAILABLE' : 'MISSING',
      reason: hasExpression
        ? 'Expression matrix ready for Tirosh et al. S/G2M cell-cycle scoring and proliferation confounding check.'
        : 'Requires gene expression measurements.',
    },
    {
      dimension: 'cell_states',
      label: 'Cell Fate & Stress State Assessment (6 Axes)',
      status: hasExpression ? 'AVAILABLE' : 'MISSING',
      reason: hasExpression
        ? 'Ready for AUCell-style rank-percentile scoring across Stemness, Senescence, Exhaustion, Mito/OxStress, Ferroptosis, and Hypoxia.'
        : 'Requires gene expression measurements.',
    },
    {
      dimension: 'coexpression_network',
      label: 'Co-Expression Network & Hub Gene Discovery (WGCNA-lite)',
      status: hasExpression || hasProteomics ? 'AVAILABLE' : 'MISSING',
      reason:
        hasExpression || hasProteomics
          ? 'Database-agnostic Spearman correlation network & weighted Hub gene centrality ready.'
          : 'Requires expression or proteomics matrix with >= 4 observations.',
    },
    {
      dimension: 'trajectory_velocity',
      label: 'Trajectory & RNA Velocity (Monocle3 / scVelo)',
      status: modalities.has('scrna_velocity_h5ad') ? 'AVAILABLE' : 'MISSING',
      reason: 'Requires AnnData (.h5ad) with spliced/unspliced layers and self-hosted GPU/HPC container.',
    },
    {
      dimension: 'multiomics_alignment',
      label: 'Multi-Omics Joint Alignment (MOFA+ / TotalVI)',
      status: modalities.size >= 2 && hasExpression && (hasProteomics || hasMetabolomics) ? 'AVAILABLE' : 'MISSING',
      reason: 'Requires paired multi-modal assays (RNA + Proteomics/Metabolomics/ATAC) and GPU/HPC container.',
    },
  ];

  return records;
}

/**
 * 6.3 Comparability Assessor (Biological + Technical Dimensions)
 */
export function assessComparability(targets, datasets) {
  if (targets.length < 2) {
    return {
      overallClassification: 'NOT_COMPARABLE',
      dimensions: [
        {
          dimension: 'target_count',
          classification: 'NOT_COMPARABLE',
          biologicalFactors: ['Fewer than 2 comparison targets confirmed.'],
          technicalFactors: [],
          remediation: 'Confirm at least two cell populations, states, or experimental groups.',
        },
      ],
    };
  }

  const dsMap = new Map(datasets.map((d) => [d.id, d]));
  const speciesSet = new Set(targets.map((t) => t.species || 'Unknown'));
  const modalitySet = new Set(targets.map((t) => dsMap.get(t.datasetId)?.detectedModality || t.modality));
  const entityLevelSet = new Set(targets.map((t) => t.entityLevel));
  const unitSet = new Set(targets.map((t) => dsMap.get(t.datasetId)?.standardizedData?.unitInfo?.unit || 'unknown'));
  const datasetIds = Array.from(new Set(targets.map((t) => t.datasetId)));

  // Calculate gene overlap across datasets if multi-dataset comparison
  let geneOverlapPct = 100;
  let sharedGeneCount = 0;
  if (datasetIds.length >= 2) {
    const geneSets = datasetIds.map(
      (id) => new Set((dsMap.get(id)?.standardizedData?.genes || []).map((g) => g.toUpperCase()))
    );
    const first = geneSets[0];
    const shared = Array.from(first).filter((g) => geneSets.every((s) => s.has(g)));
    sharedGeneCount = shared.length;
    const unionSize = new Set(geneSets.flatMap((s) => Array.from(s))).size;
    geneOverlapPct = unionSize > 0 ? Math.round((shared.length / unionSize) * 1000) / 10 : 0;
  } else if (datasetIds.length === 1) {
    sharedGeneCount = dsMap.get(datasetIds[0])?.standardizedData?.genes?.length || 0;
  }

  const dimensions = [];

  // 1. Biological Comparability
  const bioFactors = [];
  let bioClass = 'DIRECTLY_COMPARABLE';
  if (speciesSet.size > 1) {
    bioClass = 'NOT_COMPARABLE';
    bioFactors.push(`Cross-species mismatch detected (${Array.from(speciesSet).join(' vs ')}) without verified orthology mapping.`);
  } else {
    bioFactors.push(`Consistent species: ${Array.from(speciesSet)[0]}.`);
  }

  if (entityLevelSet.size > 1) {
    if (bioClass === 'DIRECTLY_COMPARABLE') bioClass = 'LIMITED_COMPARABILITY';
    bioFactors.push(`Mixed biological entity levels (${Array.from(entityLevelSet).join(' vs ')}); interpret group vs single-cell state carefully.`);
  } else {
    bioFactors.push(`Matched biological entity level: ${Array.from(entityLevelSet)[0]}.`);
  }

  dimensions.push({
    dimension: 'biological_identity',
    classification: bioClass,
    biologicalFactors: bioFactors,
    technicalFactors: [],
    remediation:
      bioClass === 'NOT_COMPARABLE'
        ? 'Map genes to 1:1 orthologs (e.g., Ensembl BioMart / HCOP) or compare datasets from the same species.'
        : null,
  });

  // 2. Technical & Statistical Comparability
  const techFactors = [];
  let techClass = 'DIRECTLY_COMPARABLE';
  const minObs = Math.min(...targets.map((t) => Number(t.observationCount || 0)));
  const anyBatchConfounded = datasets.some((d) => d.optimizationReport?.qcMetrics?.batchConfounded);

  if (modalitySet.has('bulk_rnaseq') && modalitySet.has('scrna_seq')) {
    techClass = 'NOT_COMPARABLE';
    techFactors.push('Cannot run direct differential expression between Bulk RNA-seq and unaggregated scRNA-seq.');
  } else {
    techFactors.push(`Uniform assay modality: ${Array.from(modalitySet).join(', ')}.`);
  }

  if (unitSet.size > 1) {
    if (techClass === 'DIRECTLY_COMPARABLE') techClass = 'COMPARABLE_WITH_ADJUSTMENT';
    techFactors.push(`Mixed quantification units (${Array.from(unitSet).join(' vs ')}); library-size normalization applied.`);
  } else {
    techFactors.push(`Consistent quantification scale: ${Array.from(unitSet)[0]}.`);
  }

  if (datasetIds.length >= 2) {
    if (sharedGeneCount < 5) {
      techClass = 'NOT_COMPARABLE';
      techFactors.push(`Insufficient overlapping gene identifiers (${sharedGeneCount} shared genes; ${geneOverlapPct}% overlap).`);
    } else if (geneOverlapPct < 60) {
      if (techClass === 'DIRECTLY_COMPARABLE') techClass = 'COMPARABLE_WITH_ADJUSTMENT';
      techFactors.push(`Partial gene overlap across datasets (${sharedGeneCount} shared genes; ${geneOverlapPct}%). Intersected feature space required; batch effects possible.`);
    } else {
      if (techClass === 'DIRECTLY_COMPARABLE') techClass = 'COMPARABLE_WITH_ADJUSTMENT';
      techFactors.push(`Multi-dataset comparison (${sharedGeneCount} shared genes; ${geneOverlapPct}%). Cross-study batch effects should be considered.`);
    }
  }

  if (anyBatchConfounded) {
    if (techClass !== 'NOT_COMPARABLE') techClass = 'LIMITED_COMPARABILITY';
    techFactors.push('Batch confounding detected in dataset QC; biological signal cannot be cleanly separated from batch.');
  }

  if (modalitySet.has('bulk_rnaseq') && minObs < 2) {
    if (techClass !== 'NOT_COMPARABLE') techClass = 'LIMITED_COMPARABILITY';
    techFactors.push(`Underpowered replicate count (min n=${minObs} per group); descriptive fold-change only (no parametric p-values).`);
  } else if (modalitySet.has('bulk_rnaseq') && minObs === 2) {
    if (techClass === 'DIRECTLY_COMPARABLE') techClass = 'COMPARABLE_WITH_ADJUSTMENT';
    techFactors.push('Low replicate count (n=2 per group); Welch t-test has low statistical power—interpret FDR cautiously.');
  }

  dimensions.push({
    dimension: 'technical_statistical',
    classification: techClass,
    biologicalFactors: [],
    technicalFactors: techFactors,
    sharedGeneCount,
    geneOverlapPct,
    remediation:
      techClass === 'NOT_COMPARABLE'
        ? 'Harmonize assay modalities (e.g., pseudobulk scRNA-seq) and ensure shared gene identifier namespace.'
        : null,
  });

  // Overall classification is the most restrictive across dimensions
  const rank = {
    DIRECTLY_COMPARABLE: 0,
    COMPARABLE_WITH_ADJUSTMENT: 1,
    LIMITED_COMPARABILITY: 2,
    NOT_COMPARABLE: 3,
  };
  const worst = dimensions.reduce((acc, d) => (rank[d.classification] > rank[acc] ? d.classification : acc), 'DIRECTLY_COMPARABLE');

  return {
    overallClassification: worst,
    sharedGeneCount,
    geneOverlapPct,
    dimensions,
  };
}

/**
 * 6.4 Analysis Planner + 6.5 Plan Validator
 * Dynamically selects only scientifically valid & privacy-permitted Skills.
 */
export function buildAndValidateComparisonPlan({
  comparisonId,
  researchObjective = '',
  targets = [],
  datasets = [],
  privacyTier = 'PRIVATE_CLOUD',
  grants = [],
  userOverrides = {},
  config = {},
}) {
  const availability = analyzeDataAvailability(targets, datasets);
  const comparability = assessComparability(targets, datasets);
  const availMap = new Map(availability.map((a) => [a.dimension, a]));
  const dsMap = new Map(datasets.map((d) => [d.id, d]));

  // Highest sensitivity across attached datasets governs routing
  const sensRank = { PUBLIC: 0, INTERNAL: 1, CONFIDENTIAL: 2, RESTRICTED_PHI: 3 };
  const maxSensitivity = datasets.reduce(
    (acc, d) => ((sensRank[d.sensitivityTier] ?? 2) > sensRank[acc] ? d.sensitivityTier : acc),
    'PUBLIC'
  );

  const modalities = new Set(targets.map((t) => dsMap.get(t.datasetId)?.detectedModality || t.modality));
  const totalObs = datasets.reduce((acc, d) => acc + (d.standardizedData?.samples?.length || 0), 0);

  const skillAssignments = [];

  for (const skill of SKILL_CATALOG) {
    const dimAvail = availMap.get(skill.category);
    const modalityMatch = skill.supportedModalities.some((m) => modalities.has(m));
    let selectionStatus = 'SELECTED';
    let rationale = '';
    const missingData = [];
    const scientificLimitations = [];

    if (!modalityMatch) {
      selectionStatus = 'UNAVAILABLE';
      missingData.push(`Requires modality: ${skill.supportedModalities.join(' or ')}`);
      rationale = `Skipped: Current datasets (${Array.from(modalities).join(', ') || 'none'}) do not provide required modality for ${skill.name}.`;
    } else if (dimAvail && (dimAvail.status === 'MISSING' || dimAvail.status === 'INCOMPATIBLE')) {
      selectionStatus = 'UNAVAILABLE';
      missingData.push(dimAvail.reason);
      rationale = `Skipped: ${dimAvail.reason}`;
    } else if (comparability.overallClassification === 'NOT_COMPARABLE' && skill.requiresComparableTargets) {
      selectionStatus = 'BLOCKED_INCOMPATIBLE';
      scientificLimitations.push('Targets classified as NOT_COMPARABLE; differential computation blocked to prevent misleading claims.');
      rationale = `Blocked by Comparability Assessor: ${comparability.dimensions
        .filter((d) => d.classification === 'NOT_COMPARABLE')
        .map((d) => [...d.biologicalFactors, ...d.technicalFactors].join(' '))
        .join(' ')}`;
    } else {
      rationale = `Selected: Compatible ${Array.from(modalities).join('/')} data available for ${targets.length} confirmed target(s).`;
      if (skill.indirectInferenceOnly) {
        scientificLimitations.push(
          'Indirect inference from gene expression only; not a direct wet-lab functional or metabolite assay.'
        );
      }
      if (comparability.overallClassification === 'LIMITED_COMPARABILITY') {
        scientificLimitations.push('Limited comparability detected; statistical outputs carry mandatory methodological caveats.');
      }
    }

    // Privacy-Aware Execution Router check (FAIL-CLOSED)
    const privacyCheck = evaluatePrivacyRouting({
      datasetSensitivity: maxSensitivity,
      requestedEnvironment: skill.privacyManifest?.requiresExternalCall ? 'EXTERNAL_SERVICE' : privacyTier,
      skillManifest: skill,
      grants,
      comparisonId,
    });

    if (selectionStatus === 'SELECTED' && !privacyCheck.allowed) {
      if (skill.optionalExternalEnrichment) {
        scientificLimitations.push(`External enrichment disabled by Privacy Router: ${privacyCheck.reason} (running local-only mode).`);
      } else {
        selectionStatus = 'BLOCKED_PRIVACY';
        rationale = `Blocked by Privacy Router: ${privacyCheck.reason}`;
      }
    }

    // Compute Router check
    const computeChoice = computeRouter.selectProvider({
      skillComputeProfile: skill.computeRequirements,
      datasetRowCount: totalObs,
      modality: Array.from(modalities)[0],
    });
    if (selectionStatus === 'SELECTED' && !computeChoice.provider) {
      selectionStatus = 'BLOCKED_COMPUTE';
      rationale = computeChoice.rationale;
    }

    // Honor safe user overrides (users can toggle OFF optional skills, or toggle ON eligible skills,
    // NEVER bypass BLOCKED_INCOMPATIBLE, BLOCKED_PRIVACY, or UNAVAILABLE!)
    const disabledByUser = Array.isArray(userOverrides.disabledSkillIds) && userOverrides.disabledSkillIds.includes(skill.id);
    if (disabledByUser && selectionStatus === 'SELECTED') {
      selectionStatus = 'DESELECTED_BY_USER';
      rationale = 'Deselected by researcher during Checkpoint 3 plan review.';
    }

    skillAssignments.push({
      skillId: skill.id,
      skillName: skill.name,
      version: skill.version,
      category: skill.category,
      selectionStatus,
      rationale,
      requiredData: skill.requiredData,
      missingData,
      scientificLimitations,
      selectedTools: skill.tools,
      computeRequirements: {
        ...skill.computeRequirements,
        assignedProvider: computeChoice.targetId,
        computeRationale: computeChoice.rationale,
      },
      executionEnvironment: privacyCheck.allowed ? privacyCheck.executionEnvironment : 'BLOCKED',
      privacyRequirements: {
        datasetSensitivity: maxSensitivity,
        decision: privacyCheck.decision,
        reason: privacyCheck.reason,
        grantId: privacyCheck.grantId || null,
      },
    });
  }

  // 6.5 Plan Validator
  const validationErrors = [];
  const validationWarnings = [];
  const selectedCount = skillAssignments.filter((s) => s.selectionStatus === 'SELECTED').length;

  if (targets.length < 2) {
    validationErrors.push('At least 2 comparison targets must be confirmed before execution.');
  }
  if (selectedCount === 0) {
    validationErrors.push(
      'No executable scientific skills remain in the plan (all blocked by comparability, missing modality, or privacy policy).'
    );
  }
  if (comparability.overallClassification === 'LIMITED_COMPARABILITY') {
    validationWarnings.push('Comparison proceeds under LIMITED_COMPARABILITY; caveats will be prominently embedded in the report.');
  }

  const parameters = {
    fdrThreshold: Number(userOverrides.fdrThreshold ?? config?.differentialExpression?.defaultFdrThreshold ?? 0.05),
    log2FcThreshold: Number(userOverrides.log2FcThreshold ?? config?.differentialExpression?.defaultLog2FcThreshold ?? 1.0),
    runLeaveOneOut: userOverrides.runLeaveOneOut ?? config?.differentialExpression?.runLeaveOneOutRobustness ?? true,
    targetPairs: buildTargetPairs(targets, userOverrides.targetPairs),
  };

  return {
    planId: `pln_${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
    researchObjective,
    targets,
    availability,
    comparability,
    skillAssignments,
    parameters,
    validator: {
      isValid: validationErrors.length === 0,
      errors: validationErrors,
      warnings: validationWarnings,
      selectedSkillCount: selectedCount,
      unavailableSkillCount: skillAssignments.filter((s) => s.selectionStatus !== 'SELECTED').length,
      canExecute: validationErrors.length === 0,
    },
  };
}

function buildTargetPairs(targets, userPairs) {
  if (Array.isArray(userPairs) && userPairs.length > 0) {
    return userPairs;
  }
  const pairs = [];
  for (let i = 0; i < targets.length; i += 1) {
    for (let j = i + 1; j < targets.length; j += 1) {
      pairs.push({
        referenceTargetId: targets[i].targetId,
        referenceLabel: targets[i].label,
        queryTargetId: targets[j].targetId,
        queryLabel: targets[j].label,
      });
    }
  }
  return pairs.slice(0, 6);
}
