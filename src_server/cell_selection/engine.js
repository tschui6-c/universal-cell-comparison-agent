import crypto from 'node:crypto';

export const ENTITY_LEVELS = [
  'INDIVIDUAL_CELL',
  'CELL_TYPE',
  'CELL_POPULATION',
  'CELL_CLUSTER',
  'CELL_LINE',
  'CELL_STATE',
  'EXPERIMENTAL_GROUP',
];

/**
 * Curated canonical Marker Gene & Cell Ontology (CL) Reference Database.
 * Identification strictly combines computational marker expression evidence + ontology references.
 */
export const CELL_ONTOLOGY_MARKERS = [
  {
    ontologyId: 'CL:0000084',
    label: 'T cell',
    entityLevel: 'CELL_TYPE',
    markers: ['CD3D', 'CD3E', 'CD3G', 'IL7R', 'TCF7', 'TRAC', 'CD2'],
    lineage: 'Lymphoid / Adaptive Immune',
  },
  {
    ontologyId: 'CL:0000625',
    label: 'CD8-positive, alpha-beta T cell',
    entityLevel: 'CELL_TYPE',
    markers: ['CD8A', 'CD8B', 'CD3D', 'CD3E', 'NKG7', 'GZMB', 'CCL5'],
    lineage: 'Lymphoid / Cytotoxic T',
  },
  {
    ontologyId: 'CL:0000236',
    label: 'B cell',
    entityLevel: 'CELL_TYPE',
    markers: ['MS4A1', 'CD79A', 'CD79B', 'CD19', 'HLA-DRA', 'BANK1', 'PAX5'],
    lineage: 'Lymphoid / Humoral Immune',
  },
  {
    ontologyId: 'CL:0000576',
    label: 'Monocyte',
    entityLevel: 'CELL_TYPE',
    markers: ['LYZ', 'S100A8', 'S100A9', 'CD14', 'FCGR3A', 'CST3', 'VCAN', 'HLA-DRA'],
    lineage: 'Myeloid / Innate Immune',
  },
  {
    ontologyId: 'CL:0000235',
    label: 'Macrophage',
    entityLevel: 'CELL_TYPE',
    markers: ['CD68', 'CD163', 'MARCO', 'APOE', 'C1QA', 'C1QB', 'LYZ'],
    lineage: 'Myeloid / Tissue Resident',
  },
  {
    ontologyId: 'CL:0000623',
    label: 'Natural Killer cell',
    entityLevel: 'CELL_TYPE',
    markers: ['NKG7', 'GNLY', 'KLRD1', 'NCAM1', 'PRF1', 'GZMB'],
    lineage: 'Lymphoid / Innate Cytotoxic',
  },
  {
    ontologyId: 'CL:0000057',
    label: 'Fibroblast',
    entityLevel: 'CELL_TYPE',
    markers: ['COL1A1', 'COL1A2', 'DCN', 'LUM', 'VIM', 'FAP', 'PDGFRA'],
    lineage: 'Stromal / Mesenchymal',
  },
  {
    ontologyId: 'CL:0000115',
    label: 'Endothelial cell',
    entityLevel: 'CELL_TYPE',
    markers: ['PECAM1', 'VWF', 'CDH5', 'KDR', 'CLDN5', 'ENG'],
    lineage: 'Vascular',
  },
  {
    ontologyId: 'CL:0000066',
    label: 'Epithelial cell',
    entityLevel: 'CELL_TYPE',
    markers: ['EPCAM', 'KRT8', 'KRT18', 'KRT19', 'CDH1'],
    lineage: 'Epithelial',
  },
  {
    ontologyId: 'GO:0060337',
    label: 'Type-I Interferon-Stimulated State',
    entityLevel: 'CELL_STATE',
    markers: ['ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'STAT1', 'IRF7', 'CXCL10', 'RSAD2'],
    lineage: 'Antiviral / Interferon Response State',
  },
  {
    ontologyId: 'GO:0008283',
    label: 'Actively Proliferating / Cycling State',
    entityLevel: 'CELL_STATE',
    markers: ['MKI67', 'TOP2A', 'CDK1', 'CCNB1', 'PCNA', 'BIRC5', 'AURKB', 'MCM2'],
    lineage: 'Cell Cycle / Mitotic State',
  },
  {
    ontologyId: 'GO:0006915',
    label: 'Pro-Apoptotic / Drug-Stress State',
    entityLevel: 'CELL_STATE',
    markers: ['CASP3', 'BAX', 'FAS', 'BID', 'APAF1', 'CDKN1A', 'GADD45A', 'BBC3', 'PMAIP1', 'ABCB1', 'ABCG2'],
    lineage: 'Apoptosis & Drug-Response Stress State',
  },
];

function computeGroupMeanExpression(standardizedData) {
  const { genes = [], samples = [], sampleGroups = {}, matrix = {} } = standardizedData || {};
  const groups = Array.from(new Set(samples.map((s) => sampleGroups[s] || 'Unassigned')));
  const groupIndices = {};
  for (const g of groups) {
    groupIndices[g] = [];
  }
  samples.forEach((s, idx) => {
    const grp = sampleGroups[s] || 'Unassigned';
    groupIndices[grp].push(idx);
  });

  // Compute log1p(CPM/100 + 1) per observation so markers are scale-invariant
  const libSizes = samples.map((_, idx) => {
    let sum = 0;
    for (const gene of genes) {
      const v = matrix[gene]?.[idx];
      if (Number.isFinite(v) && v > 0) sum += v;
    }
    return sum || 1;
  });

  const groupMeans = {};
  const globalGeneMeans = {};
  const globalGeneStds = {};

  for (const gene of genes) {
    const normVals = samples.map((_, idx) => {
      const v = matrix[gene]?.[idx];
      if (!Number.isFinite(v)) return 0;
      return Math.log2((Math.max(0, v) / libSizes[idx]) * 1e4 + 1);
    });
    const meanAll = normVals.reduce((a, b) => a + b, 0) / Math.max(1, normVals.length);
    const varAll =
      normVals.reduce((a, b) => a + (b - meanAll) ** 2, 0) / Math.max(1, normVals.length);
    globalGeneMeans[gene.toUpperCase()] = meanAll;
    globalGeneStds[gene.toUpperCase()] = Math.sqrt(varAll) || 1e-6;

    for (const grp of groups) {
      if (!groupMeans[grp]) groupMeans[grp] = {};
      const idxs = groupIndices[grp];
      const vals = idxs.map((i) => normVals[i]);
      groupMeans[grp][gene.toUpperCase()] = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
    }
  }

  return { groups, groupIndices, groupMeans, globalGeneMeans, globalGeneStds };
}

/**
 * Flexible Hybrid Cell Selection Engine (§5)
 * Supports MANUAL, AUTOMATIC, and HYBRID modes with computational marker evidence,
 * ontology annotation, and user-vs-auto conflict detection.
 */
export function identifyCellCandidates({
  datasets = [],
  selectionMode = 'HYBRID',
  manualTargets = [],
  config = {},
}) {
  const candidates = [];
  const minConfidence = config?.cellIdentification?.minMarkerScoreConfidence ?? 0.55;

  for (const ds of datasets) {
    const std = ds.standardizedData;
    if (!std || !Array.isArray(std.genes) || std.genes.length === 0) {
      // Non-expression modality (e.g., FASTA or Microscopy) -> produce dataset-level target
      candidates.push({
        candidateId: `cand_${crypto.randomBytes(4).toString('hex')}`,
        datasetId: ds.id,
        datasetName: ds.name,
        sourceGroupKey: ds.name,
        proposedLabel: ds.name,
        entityLevel: 'EXPERIMENTAL_GROUP',
        ontologyId: null,
        lineage: ds.detectedModality,
        confidence: 0.6,
        selectionOrigin: selectionMode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC_METADATA',
        observationCount: 1,
        supportingEvidence: [
          {
            type: 'DATABASE_ANNOTATION',
            summary: `Non-tabular modality (${ds.detectedModality}); group derived from dataset metadata.`,
          },
        ],
        alternativeCandidates: [],
        conflictDetected: false,
        status: 'PENDING_CONFIRMATION',
      });
      continue;
    }

    const { groups, groupIndices, groupMeans, globalGeneMeans, globalGeneStds } = computeGroupMeanExpression(std);
    const defaultEntityLevel =
      ds.detectedModality === 'scrna_seq' ? 'CELL_CLUSTER' : 'EXPERIMENTAL_GROUP';

    for (const grp of groups) {
      const grpMeanMap = groupMeans[grp] || {};
      const scoredOntologies = [];

      for (const ref of CELL_ONTOLOGY_MARKERS) {
        const presentMarkers = ref.markers.filter((m) => grpMeanMap[m] !== undefined);
        if (presentMarkers.length === 0) continue;

        let zSum = 0;
        let exprSum = 0;
        const markerEvidence = [];
        for (const m of presentMarkers) {
          const val = grpMeanMap[m];
          const z = (val - (globalGeneMeans[m] ?? 0)) / (globalGeneStds[m] ?? 1);
          zSum += z;
          exprSum += val;
          markerEvidence.push({
            gene: m,
            meanLogExpr: Math.round(val * 100) / 100,
            enrichmentZScore: Math.round(z * 100) / 100,
          });
        }

        const meanZ = zSum / presentMarkers.length;
        const meanExpr = exprSum / presentMarkers.length;
        const coverage = presentMarkers.length / ref.markers.length;

        // Calibrated composite score combining relative enrichment (z-score), absolute expression, and marker coverage
        const rawScore = 0.55 * (1 / (1 + Math.exp(-1.5 * meanZ))) + 0.30 * Math.min(1, meanExpr / 6) + 0.15 * coverage;
        const confidence = Math.round(Math.max(0.05, Math.min(0.99, rawScore)) * 1000) / 1000;

        if (meanZ > 0.15 && meanExpr > 0.5) {
          scoredOntologies.push({
            ontologyId: ref.ontologyId,
            label: ref.label,
            entityLevel: ref.entityLevel,
            lineage: ref.lineage,
            confidence,
            meanZ: Math.round(meanZ * 100) / 100,
            matchedMarkers: markerEvidence.sort((a, b) => b.enrichmentZScore - a.enrichmentZScore),
          });
        }
      }

      scoredOntologies.sort((a, b) => b.confidence - a.confidence);
      const bestAuto = scoredOntologies[0] || null;
      const alternatives = scoredOntologies.slice(1, 4);

      // Check whether user supplied a manual target matching this group
      const manualMatch = (manualTargets || []).find(
        (mt) =>
          mt.sourceGroupKey === grp ||
          mt.label?.toLowerCase() === grp.toLowerCase() ||
          (mt.datasetId === ds.id && mt.sourceGroupKey === grp)
      );

      let conflictDetected = false;
      let conflictDetails = null;
      if (manualMatch && bestAuto && bestAuto.confidence >= minConfidence) {
        const manualNorm = manualMatch.label.toLowerCase();
        const autoNorm = bestAuto.label.toLowerCase();
        const overlapsName =
          manualNorm.includes(autoNorm.split(' ')[0]) || autoNorm.includes(manualNorm.split(' ')[0]);
        if (!overlapsName && bestAuto.meanZ >= 0.7) {
          conflictDetected = true;
          conflictDetails = `Manual label "${manualMatch.label}" conflicts with marker gene evidence favoring "${bestAuto.label}" (${bestAuto.ontologyId}, z=${bestAuto.meanZ}, markers: ${bestAuto.matchedMarkers
            .slice(0, 3)
            .map((m) => m.gene)
            .join(', ')}). Explicit confirmation required.`;
        }
      }

      const useAutoLabel =
        selectionMode !== 'MANUAL' && bestAuto && bestAuto.confidence >= minConfidence && !manualMatch;

      const proposedLabel = manualMatch
        ? manualMatch.label
        : useAutoLabel
        ? `${grp} (${bestAuto.label})`
        : grp;

      const entityLevel = manualMatch?.entityLevel || (useAutoLabel ? bestAuto.entityLevel : defaultEntityLevel);

      candidates.push({
        candidateId: `cand_${crypto.randomBytes(4).toString('hex')}`,
        datasetId: ds.id,
        datasetName: ds.name,
        sourceGroupKey: grp,
        proposedLabel,
        autoSuggestedLabel: bestAuto ? bestAuto.label : null,
        entityLevel: ENTITY_LEVELS.includes(entityLevel) ? entityLevel : defaultEntityLevel,
        ontologyId: bestAuto && bestAuto.confidence >= minConfidence ? bestAuto.ontologyId : null,
        lineage: bestAuto ? bestAuto.lineage : 'User-defined experimental cohort',
        species: ds.speciesInfo?.species || 'Unknown',
        observationCount: groupIndices[grp]?.length || 0,
        confidence: manualMatch ? 0.9 : bestAuto ? bestAuto.confidence : 0.5,
        selectionOrigin: manualMatch
          ? selectionMode === 'HYBRID'
            ? 'HYBRID_USER_VERIFIED'
            : 'MANUAL'
          : useAutoLabel
          ? 'AUTOMATIC_MARKER_ONTOLOGY'
          : 'GROUP_LABEL_FALLBACK',
        supportingEvidence: bestAuto
          ? [
              {
                type: 'STATISTICAL_RESULT',
                summary: `Marker enrichment z-score = ${bestAuto.meanZ} across ${bestAuto.matchedMarkers.length} canonical marker(s): ${bestAuto.matchedMarkers
                  .slice(0, 5)
                  .map((m) => `${m.gene} (z=${m.enrichmentZScore})`)
                  .join(', ')}.`,
              },
              {
                type: 'DATABASE_ANNOTATION',
                summary: `Mapped to Cell Ontology / GO reference ${bestAuto.ontologyId} (${bestAuto.label}, ${bestAuto.lineage}).`,
              },
            ]
          : [
              {
                type: 'DIRECT_OBSERVATION',
                summary: `Identified ${groupIndices[grp]?.length || 0} observation(s) under group "${grp}" in ${ds.name}. No high-confidence canonical lineage marker signature dominated.`,
              },
            ],
        alternativeCandidates: alternatives.map((alt) => ({
          label: alt.label,
          ontologyId: alt.ontologyId,
          entityLevel: alt.entityLevel,
          confidence: alt.confidence,
          topMarkers: alt.matchedMarkers.slice(0, 3).map((m) => m.gene),
        })),
        conflictDetected,
        conflictDetails,
        status: conflictDetected ? 'CONFLICT_REQUIRES_REVIEW' : 'PENDING_CONFIRMATION',
      });
    }
  }

  return {
    selectionMode,
    candidates,
    hasConflicts: candidates.some((c) => c.conflictDetected),
    requiresUserConfirmation: true,
  };
}
