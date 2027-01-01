import crypto from 'node:crypto';
import { mannWhitneyU, rankArray, welchTTest } from '../skills/stats.js';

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
 * Curated canonical Marker Gene & Cell Ontology (CL / GO) Reference Database.
 * Identification strictly combines computational marker expression evidence + ontology references.
 * Includes curated aliases (for word-boundary conflict resolution) and rival-lineage negativeMarkers
 * (for single-population AUCell exclusion gating).
 */
export const CELL_ONTOLOGY_MARKERS = [
  {
    ontologyId: 'CL:0000084',
    label: 'T cell',
    aliases: ['t cell', 't cells', 't-cell', 't-cells', 't lymphocyte', 't lymphocytes', 'cd4 t cell', 'cd4+ t cell', 'pan t cell'],
    entityLevel: 'CELL_TYPE',
    markers: ['CD3D', 'CD3E', 'CD3G', 'IL7R', 'TCF7', 'TRAC', 'CD2'],
    negativeMarkers: ['MS4A1', 'CD79A', 'CD19', 'LYZ', 'CD14', 'S100A8', 'S100A9', 'COL1A1', 'EPCAM', 'PECAM1'],
    lineage: 'Lymphoid / Adaptive Immune',
  },
  {
    ontologyId: 'CL:0000625',
    label: 'CD8-positive, alpha-beta T cell',
    aliases: ['cd8 t cell', 'cd8+ t cell', 'cd8 t cells', 'cytotoxic t cell', 'ctl', 'cd8-positive alpha-beta t cell', 'cd8-positive, alpha-beta t cell'],
    entityLevel: 'CELL_TYPE',
    markers: ['CD8A', 'CD8B', 'CD3D', 'CD3E', 'NKG7', 'GZMB', 'CCL5'],
    negativeMarkers: ['MS4A1', 'CD79A', 'CD19', 'LYZ', 'CD14', 'COL1A1', 'EPCAM'],
    lineage: 'Lymphoid / Cytotoxic T',
  },
  {
    ontologyId: 'CL:0000236',
    label: 'B cell',
    aliases: ['b cell', 'b cells', 'b-cell', 'b-cells', 'b lymphocyte', 'b lymphocytes'],
    entityLevel: 'CELL_TYPE',
    markers: ['MS4A1', 'CD79A', 'CD79B', 'CD19', 'HLA-DRA', 'BANK1', 'PAX5'],
    negativeMarkers: ['CD3D', 'CD3E', 'CD3G', 'TRAC', 'LYZ', 'S100A8', 'S100A9', 'CD14', 'COL1A1', 'EPCAM', 'PECAM1'],
    lineage: 'Lymphoid / Humoral Immune',
  },
  {
    ontologyId: 'CL:0000576',
    label: 'Monocyte',
    aliases: ['monocyte', 'monocytes', 'classical monocyte', 'cd14 monocyte', 'cd14+ monocyte', 'myeloid monocyte'],
    entityLevel: 'CELL_TYPE',
    markers: ['LYZ', 'S100A8', 'S100A9', 'CD14', 'FCGR3A', 'CST3', 'VCAN', 'HLA-DRA'],
    negativeMarkers: ['CD3D', 'CD3E', 'TRAC', 'MS4A1', 'CD79A', 'CD19', 'COL1A1', 'EPCAM', 'PECAM1'],
    lineage: 'Myeloid / Innate Immune',
  },
  {
    ontologyId: 'CL:0000235',
    label: 'Macrophage',
    aliases: ['macrophage', 'macrophages', 'tissue macrophage', 'tam', 'm1 macrophage', 'm2 macrophage'],
    entityLevel: 'CELL_TYPE',
    markers: ['CD68', 'CD163', 'MARCO', 'APOE', 'C1QA', 'C1QB', 'LYZ'],
    negativeMarkers: ['CD3D', 'CD3E', 'TRAC', 'MS4A1', 'CD79A', 'COL1A1', 'EPCAM', 'PECAM1'],
    lineage: 'Myeloid / Tissue Resident',
  },
  {
    ontologyId: 'CL:0000623',
    label: 'Natural Killer cell',
    aliases: ['natural killer cell', 'natural killer', 'nk cell', 'nk cells', 'nk-cell'],
    entityLevel: 'CELL_TYPE',
    markers: ['NKG7', 'GNLY', 'KLRD1', 'NCAM1', 'PRF1', 'GZMB'],
    negativeMarkers: ['CD3D', 'CD3E', 'TRAC', 'MS4A1', 'CD79A', 'CD14', 'COL1A1', 'EPCAM'],
    lineage: 'Lymphoid / Innate Cytotoxic',
  },
  {
    ontologyId: 'CL:0000057',
    label: 'Fibroblast',
    aliases: ['fibroblast', 'fibroblasts', 'caf', 'cancer-associated fibroblast', 'stromal fibroblast', 'mesenchymal cell'],
    entityLevel: 'CELL_TYPE',
    markers: ['COL1A1', 'COL1A2', 'DCN', 'LUM', 'VIM', 'FAP', 'PDGFRA'],
    negativeMarkers: ['CD3D', 'MS4A1', 'CD79A', 'CD14', 'LYZ', 'EPCAM', 'PECAM1'],
    lineage: 'Stromal / Mesenchymal',
  },
  {
    ontologyId: 'CL:0000115',
    label: 'Endothelial cell',
    aliases: ['endothelial cell', 'endothelial cells', 'endothelium', 'vascular endothelial cell'],
    entityLevel: 'CELL_TYPE',
    markers: ['PECAM1', 'VWF', 'CDH5', 'KDR', 'CLDN5', 'ENG'],
    negativeMarkers: ['CD3D', 'MS4A1', 'CD79A', 'CD14', 'LYZ', 'EPCAM', 'COL1A1'],
    lineage: 'Vascular',
  },
  {
    ontologyId: 'CL:0000066',
    label: 'Epithelial cell',
    aliases: ['epithelial cell', 'epithelial cells', 'epithelium', 'carcinoma cell', 'tumor epithelial cell'],
    entityLevel: 'CELL_TYPE',
    markers: ['EPCAM', 'KRT8', 'KRT18', 'KRT19', 'CDH1'],
    negativeMarkers: ['CD3D', 'MS4A1', 'CD79A', 'CD14', 'LYZ', 'COL1A1', 'PECAM1'],
    lineage: 'Epithelial',
  },
  {
    ontologyId: 'GO:0060337',
    label: 'Type-I Interferon-Stimulated State',
    aliases: ['interferon-stimulated state', 'type-i interferon-stimulated state', 'ifn-stimulated', 'interferon response', 'isg high'],
    entityLevel: 'CELL_STATE',
    markers: ['ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'STAT1', 'IRF7', 'CXCL10', 'RSAD2'],
    negativeMarkers: [],
    lineage: 'Antiviral / Interferon Response State',
  },
  {
    ontologyId: 'GO:0008283',
    label: 'Actively Proliferating / Cycling State',
    aliases: ['proliferating', 'cycling', 'actively proliferating', 'cell cycle', 'mitotic'],
    entityLevel: 'CELL_STATE',
    markers: ['MKI67', 'TOP2A', 'CDK1', 'CCNB1', 'PCNA', 'BIRC5', 'AURKB', 'MCM2'],
    negativeMarkers: [],
    lineage: 'Cell Cycle / Mitotic State',
  },
  {
    ontologyId: 'GO:0006915',
    label: 'Pro-Apoptotic / Drug-Stress State',
    aliases: ['pro-apoptotic', 'apoptotic', 'drug-stress', 'drug-stressed', 'apoptosis'],
    entityLevel: 'CELL_STATE',
    markers: ['CASP3', 'BAX', 'FAS', 'BID', 'APAF1', 'CDKN1A', 'GADD45A', 'BBC3', 'PMAIP1', 'ABCB1', 'ABCG2'],
    negativeMarkers: [],
    lineage: 'Apoptosis & Drug-Response Stress State',
  },
];

function median(values) {
  if (!values.length) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeLabelText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Word-boundary & curated ontology alias matching.
 * Explicitly forbids single-character substring matches (e.g., "b" inside "Fibroblast").
 */
export function labelsMatchOntology(manualLabel, ref) {
  const manualNorm = normalizeLabelText(manualLabel);
  if (!manualNorm || !ref) return false;

  const candidateTerms = [ref.label, ...(ref.aliases || [])]
    .map(normalizeLabelText)
    .filter((t) => t.length >= 2);

  for (const term of candidateTerms) {
    if (manualNorm === term) return true;
    const termRe = new RegExp(`(?:^|\\b)${escapeRegex(term)}(?:\\b|$)`, 'i');
    if (termRe.test(manualNorm)) return true;
    if (manualNorm.length >= 3) {
      const manualRe = new RegExp(`(?:^|\\b)${escapeRegex(manualNorm)}(?:\\b|$)`, 'i');
      if (manualRe.test(term)) return true;
    }
  }
  return false;
}

function resolveManualOntology(manualLabel) {
  for (const ref of CELL_ONTOLOGY_MARKERS) {
    if (labelsMatchOntology(manualLabel, ref)) {
      return ref;
    }
  }
  return null;
}

/**
 * Compute DESeq2 Median-of-Ratios size factors for raw Bulk count matrices.
 * Prevents library-composition bias inversion when a few highly induced genes inflate total counts.
 */
function computeDeseq2SizeFactors(genes, samples, matrix) {
  const nSamples = samples.length;
  const positiveGeoMeans = [];

  for (const gene of genes) {
    const row = matrix[gene];
    if (!row || row.length < nSamples) continue;
    let logSum = 0;
    let allPositive = true;
    for (let i = 0; i < nSamples; i += 1) {
      const v = row[i];
      if (!Number.isFinite(v) || v <= 0) {
        allPositive = false;
        break;
      }
      logSum += Math.log(v);
    }
    if (allPositive) {
      positiveGeoMeans.push({ gene, geoMean: Math.exp(logSum / nSamples) });
    }
  }

  if (positiveGeoMeans.length >= 3) {
    const rawFactors = samples.map((_, idx) => {
      const ratios = positiveGeoMeans.map(({ gene, geoMean }) => matrix[gene][idx] / geoMean);
      const med = median(ratios);
      return Number.isFinite(med) && med > 0 ? med : 1;
    });
    return { sizeFactors: rawFactors, method: 'DESEQ2_MEDIAN_OF_RATIOS_LOG2' };
  }

  // Fallback when fewer than 3 strictly positive genes exist across all samples
  const libSizes = samples.map((_, idx) => {
    let sum = 0;
    for (const gene of genes) {
      const v = matrix[gene]?.[idx];
      if (Number.isFinite(v) && v > 0) sum += v;
    }
    return sum || 1;
  });
  const medLib = median(libSizes) || 1;
  return {
    sizeFactors: libSizes.map((s) => (s / medLib) || 1),
    method: 'MEDIAN_LIBSIZE_LOG2_FALLBACK',
  };
}

/**
 * Scale-aware, composition-robust expression normalization for marker scoring.
 * - Pre-transformed data (log_normalized, z_score_or_log_ratio, signed_continuous, or hasNegatives):
 *   preserved verbatim without negative truncation or double-log transformation.
 * - Bulk raw counts: DESeq2 Median-of-Ratios + log2(norm + 1).
 * - scRNA-seq raw counts: per-cell CP10K + log2(cp10k + 1).
 */
export function computeGroupMeanExpression(standardizedData, detectedModality = 'bulk_rnaseq') {
  const { genes = [], samples = [], sampleGroups = {}, matrix = {}, unitInfo = null, orientation = 'genes_x_samples' } =
    standardizedData || {};
  const groups = Array.from(new Set(samples.map((s) => sampleGroups[s] || 'Unassigned')));
  const groupIndices = {};
  for (const g of groups) {
    groupIndices[g] = [];
  }
  samples.forEach((s, idx) => {
    const grp = sampleGroups[s] || 'Unassigned';
    groupIndices[grp].push(idx);
  });

  const isSigned = Boolean(
    unitInfo?.hasNegatives || ['z_score_or_log_ratio', 'signed_continuous'].includes(unitInfo?.unit)
  );
  const isPreTransformed = Boolean(isSigned || unitInfo?.unit === 'log_normalized');
  const isScRna = detectedModality === 'scrna_seq' || orientation === 'cells_x_genes';

  let normalizationMethod = 'PRESERVED_LOG_NORMALIZED';
  let sizeFactors = null;
  let libSizes = null;

  if (isPreTransformed) {
    normalizationMethod = isSigned ? 'PRESERVED_SIGNED_SCALE' : 'PRESERVED_LOG_NORMALIZED';
  } else if (!isScRna) {
    const sfRes = computeDeseq2SizeFactors(genes, samples, matrix);
    sizeFactors = sfRes.sizeFactors;
    normalizationMethod = sfRes.method;
  } else {
    libSizes = samples.map((_, idx) => {
      let sum = 0;
      for (const gene of genes) {
        const v = matrix[gene]?.[idx];
        if (Number.isFinite(v) && v > 0) sum += v;
      }
      return sum || 1;
    });
    normalizationMethod = 'SCRNA_CP10K_LOG2';
  }

  const groupMeans = {};
  const groupValues = {};
  const globalGeneMeans = {};
  const globalGeneStds = {};

  for (const grp of groups) {
    groupMeans[grp] = {};
    groupValues[grp] = {};
  }

  for (const gene of genes) {
    const geneKey = gene.toUpperCase();
    const normVals = samples.map((_, idx) => {
      const v = matrix[gene]?.[idx];
      if (!Number.isFinite(v)) return NaN;
      if (isPreTransformed) {
        return v;
      }
      if (!isScRna) {
        return Math.log2(Math.max(0, v) / (sizeFactors[idx] || 1) + 1);
      }
      return Math.log2((Math.max(0, v) / (libSizes[idx] || 1)) * 1e4 + 1);
    });

    const finiteAll = normVals.filter(Number.isFinite);
    const meanAll = finiteAll.length > 0 ? finiteAll.reduce((a, b) => a + b, 0) / finiteAll.length : 0;
    const varAll =
      finiteAll.length > 0
        ? finiteAll.reduce((a, b) => a + (b - meanAll) ** 2, 0) / finiteAll.length
        : 0;
    globalGeneMeans[geneKey] = meanAll;
    globalGeneStds[geneKey] = Math.sqrt(varAll) || 1e-6;

    for (const grp of groups) {
      const idxs = groupIndices[grp];
      const vals = idxs.map((i) => normVals[i]).filter(Number.isFinite);
      groupValues[grp][geneKey] = vals;
      if (vals.length > 0) {
        groupMeans[grp][geneKey] = vals.reduce((a, b) => a + b, 0) / vals.length;
      }
    }
  }

  return {
    groups,
    groupIndices,
    groupMeans,
    groupValues,
    globalGeneMeans,
    globalGeneStds,
    normalizationMethod,
    isPreTransformed,
    isSigned,
    isScRna,
  };
}

/**
 * Single-population AUCell-style cross-gene rank percentile scorer.
 * Evaluates whether >= 2 canonical positive markers occupy the top 25% (percentile >= 0.75)
 * of expressed genes while rival lineage negative markers remain low.
 */
function scoreSinglePopulationGroup(grpMeanMap, isSigned) {
  const geneEntries = Object.entries(grpMeanMap).filter(([, v]) => Number.isFinite(v));
  const totalGenes = geneEntries.length;
  if (totalGenes < 4) return [];

  const ranks = rankArray(geneEntries.map(([, v]) => v));
  const genePercentiles = {};
  geneEntries.forEach(([gene], idx) => {
    genePercentiles[gene] = ranks[idx] / totalGenes;
  });

  const scored = [];
  const minPosExpr = isSigned ? 0.5 : 0.5;
  const minNegExpr = isSigned ? 0.5 : 1.0;

  for (const ref of CELL_ONTOLOGY_MARKERS) {
    const presentMarkers = ref.markers.filter((m) => Number.isFinite(grpMeanMap[m]));
    if (presentMarkers.length < 2) continue;

    const markerEvidence = presentMarkers.map((m) => ({
      gene: m,
      meanLogExpr: Math.round(grpMeanMap[m] * 100) / 100,
      rankPercentile: Math.round(genePercentiles[m] * 1000) / 1000,
      enrichmentZScore: null,
      deltaLog2: null,
    }));

    const topMarkers = markerEvidence.filter((me) => me.rankPercentile >= 0.75 && me.meanLogExpr > minPosExpr);
    const meanPosPct =
      markerEvidence.reduce((acc, me) => acc + me.rankPercentile, 0) / markerEvidence.length;
    const meanExpr =
      markerEvidence.reduce((acc, me) => acc + me.meanLogExpr, 0) / markerEvidence.length;

    // Require >= 2 markers in the top 25% and strong average rank percentile
    if (topMarkers.length < 2 || meanPosPct < 0.75 || meanExpr <= minPosExpr) continue;

    // Negative exclusion check against rival lineages
    const presentNeg = (ref.negativeMarkers || []).filter((m) => Number.isFinite(grpMeanMap[m]));
    let meanNegPct = 0;
    let highNegCount = 0;
    if (presentNeg.length > 0) {
      meanNegPct = presentNeg.reduce((acc, m) => acc + genePercentiles[m], 0) / presentNeg.length;
      highNegCount = presentNeg.filter((m) => genePercentiles[m] >= 0.75 && grpMeanMap[m] > minNegExpr).length;
      if (meanNegPct >= 0.65 || highNegCount >= 2) {
        continue;
      }
    }

    const coverage = presentMarkers.length / ref.markers.length;
    const topFrac = topMarkers.length / presentMarkers.length;
    const rawScore = 0.50 * meanPosPct + 0.30 * topFrac + 0.20 * coverage;
    const confidence = Math.round(Math.max(0.05, Math.min(0.96, rawScore)) * 1000) / 1000;

    scored.push({
      ref,
      ontologyId: ref.ontologyId,
      label: ref.label,
      entityLevel: ref.entityLevel,
      lineage: ref.lineage,
      confidence,
      scoringMode: 'SINGLE_POPULATION_AUCELL_RANK',
      meanRankPercentile: Math.round(meanPosPct * 1000) / 1000,
      meanNegativePercentile: presentNeg.length > 0 ? Math.round(meanNegPct * 1000) / 1000 : null,
      meanZ: null,
      meanDeltaLog2: null,
      moduleOneSidedP: null,
      matchedMarkers: markerEvidence.sort((a, b) => b.rankPercentile - a.rankPercentile),
    });
  }

  return scored.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Multi-group differential effect-size + statistical significance marker scorer.
 * Enforces >= 2 independent elevated markers (anti-single-gene-hijack), real inter-group
 * effect size (Delta >= 0.8), and one-sided Welch t-test / Mann-Whitney U module significance.
 */
function scoreMultiGroupCohort({
  grp,
  groups,
  groupIndices,
  groupMeans,
  groupValues,
  globalGeneMeans,
  globalGeneStds,
  isSigned,
  isScRna,
}) {
  const grpMeanMap = groupMeans[grp] || {};
  const otherGroups = groups.filter((g) => g !== grp);
  const deltaThreshold = 0.8;
  const minPosExpr = isSigned ? 0.25 : 0.5;
  const scored = [];

  for (const ref of CELL_ONTOLOGY_MARKERS) {
    const presentMarkers = ref.markers.filter((m) => Number.isFinite(grpMeanMap[m]));
    // Anti-single-gene-hijack gate: require >= 2 canonical markers present
    if (presentMarkers.length < 2) continue;

    let zSum = 0;
    let exprSum = 0;
    let deltaSum = 0;
    const markerEvidence = [];

    for (const m of presentMarkers) {
      const val = grpMeanMap[m];
      const otherMeans = otherGroups
        .map((og) => groupMeans[og]?.[m])
        .filter(Number.isFinite);
      const otherMean =
        otherMeans.length > 0
          ? otherMeans.reduce((a, b) => a + b, 0) / otherMeans.length
          : globalGeneMeans[m] ?? 0;
      const delta = val - otherMean;
      const z = (val - (globalGeneMeans[m] ?? 0)) / (globalGeneStds[m] ?? 1);

      zSum += z;
      exprSum += val;
      deltaSum += delta;

      markerEvidence.push({
        gene: m,
        meanLogExpr: Math.round(val * 100) / 100,
        deltaLog2: Math.round(delta * 100) / 100,
        enrichmentZScore: Math.round(z * 100) / 100,
      });
    }

    const meanZ = zSum / presentMarkers.length;
    const meanExpr = exprSum / presentMarkers.length;
    const meanDelta = deltaSum / presentMarkers.length;
    const elevatedMarkers = markerEvidence.filter((me) => me.deltaLog2 >= deltaThreshold);

    // Gate 1 & 2: >= 2 independently elevated markers + real group effect size (prevents noise & single-gene hijack)
    if (elevatedMarkers.length < 2 || meanDelta < deltaThreshold || meanZ <= 0.35 || meanExpr <= minPosExpr) {
      continue;
    }

    // Gate 3: Module-level one-sided statistical significance test across observations (when n >= 2)
    const grpN = groupIndices[grp]?.length || 0;
    const grpModuleScores = [];
    for (let k = 0; k < grpN; k += 1) {
      let s = 0;
      let c = 0;
      for (const m of presentMarkers) {
        const v = groupValues[grp]?.[m]?.[k];
        if (Number.isFinite(v)) {
          s += v;
          c += 1;
        }
      }
      if (c > 0) grpModuleScores.push(s / c);
    }

    const otherModuleScores = [];
    for (const og of otherGroups) {
      const ogN = groupIndices[og]?.length || 0;
      for (let k = 0; k < ogN; k += 1) {
        let s = 0;
        let c = 0;
        for (const m of presentMarkers) {
          const v = groupValues[og]?.[m]?.[k];
          if (Number.isFinite(v)) {
            s += v;
            c += 1;
          }
        }
        if (c > 0) otherModuleScores.push(s / c);
      }
    }

    let moduleOneSidedP = null;
    if (grpModuleScores.length >= 2 && otherModuleScores.length >= 2) {
      const grpModMean = grpModuleScores.reduce((a, b) => a + b, 0) / grpModuleScores.length;
      const othModMean = otherModuleScores.reduce((a, b) => a + b, 0) / otherModuleScores.length;
      const useMannWhitney = isScRna && grpModuleScores.length >= 3 && otherModuleScores.length >= 3;
      const testRes = useMannWhitney
        ? mannWhitneyU(grpModuleScores, otherModuleScores)
        : welchTTest(grpModuleScores, otherModuleScores);

      if (testRes.computable && Number.isFinite(testRes.pValue)) {
        moduleOneSidedP = grpModMean > othModMean ? testRes.pValue / 2 : 1 - testRes.pValue / 2;
        if (moduleOneSidedP >= 0.05) {
          continue;
        }
      }
    }

    const coverage = presentMarkers.length / ref.markers.length;
    const elevatedFrac = elevatedMarkers.length / presentMarkers.length;
    const effectScore = Math.min(1, meanDelta / 3.0);
    const zTerm = 1 / (1 + Math.exp(-1.5 * meanZ));
    const rawScore = 0.40 * effectScore + 0.30 * zTerm + 0.15 * elevatedFrac + 0.15 * coverage;
    const confidence = Math.round(Math.max(0.05, Math.min(0.99, rawScore)) * 1000) / 1000;

    scored.push({
      ref,
      ontologyId: ref.ontologyId,
      label: ref.label,
      entityLevel: ref.entityLevel,
      lineage: ref.lineage,
      confidence,
      scoringMode: 'MULTI_GROUP_DIFFERENTIAL_GATED',
      meanZ: Math.round(meanZ * 100) / 100,
      meanDeltaLog2: Math.round(meanDelta * 100) / 100,
      elevatedMarkerCount: elevatedMarkers.length,
      moduleOneSidedP: moduleOneSidedP !== null ? Number(moduleOneSidedP.toPrecision(3)) : null,
      meanRankPercentile: null,
      matchedMarkers: markerEvidence.sort((a, b) => b.deltaLog2 - a.deltaLog2),
    });
  }

  return scored.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Flexible Hybrid Cell Selection Engine (§5)
 * Supports MANUAL, AUTOMATIC, and HYBRID modes with scale-aware normalization,
 * dual-mode statistical gating, word-boundary conflict detection, unsupervised cluster provenance,
 * and strict entity-level isolation.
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
        enrichedStateAnnotation: null,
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

    const exprStats = computeGroupMeanExpression(std, ds.detectedModality);
    const {
      groups,
      groupIndices,
      groupMeans,
      groupValues,
      globalGeneMeans,
      globalGeneStds,
      normalizationMethod,
      isSigned,
      isScRna,
    } = exprStats;

    const isBulkCohort = ds.detectedModality === 'bulk_rnaseq' || !isScRna;
    const defaultEntityLevel = isScRna ? 'CELL_CLUSTER' : 'EXPERIMENTAL_GROUP';
    const isFromUnsupervisedClustering = Boolean(std.unsupervisedClustering?.applied);

    for (const grp of groups) {
      const grpMeanMap = groupMeans[grp] || {};
      const scoredOntologies =
        groups.length === 1
          ? scoreSinglePopulationGroup(grpMeanMap, isSigned)
          : scoreMultiGroupCohort({
              grp,
              groups,
              groupIndices,
              groupMeans,
              groupValues,
              globalGeneMeans,
              globalGeneStds,
              isSigned,
              isScRna,
            });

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
      let manualMatchesBestAuto = false;

      if (manualMatch && bestAuto && bestAuto.confidence >= minConfidence) {
        manualMatchesBestAuto = labelsMatchOntology(manualMatch.label, bestAuto.ref);
        const strongAutoSupport =
          bestAuto.scoringMode === 'SINGLE_POPULATION_AUCELL_RANK'
            ? (bestAuto.meanRankPercentile ?? 0) >= 0.78
            : (bestAuto.meanDeltaLog2 ?? 0) >= 0.8 && (bestAuto.meanZ ?? 0) >= 0.5;

        if (!manualMatchesBestAuto && strongAutoSupport) {
          conflictDetected = true;
          const metricStr =
            bestAuto.scoringMode === 'SINGLE_POPULATION_AUCELL_RANK'
              ? `rankPct=${bestAuto.meanRankPercentile}`
              : `Δ=${bestAuto.meanDeltaLog2}, z=${bestAuto.meanZ}`;
          conflictDetails = `Manual label "${manualMatch.label}" conflicts with marker gene evidence favoring "${bestAuto.label}" (${bestAuto.ontologyId}, ${metricStr}, markers: ${bestAuto.matchedMarkers
            .slice(0, 3)
            .map((m) => m.gene)
            .join(', ')}). Explicit confirmation required; conflicting ontology ID withheld.`;
        }
      }

      const bestAutoQualified = Boolean(bestAuto && bestAuto.confidence >= minConfidence);
      const useAutoLabel = selectionMode !== 'MANUAL' && bestAutoQualified && !manualMatch;

      // Strict Entity-Level Isolation (§6):
      // Bulk RNA-seq EXPERIMENTAL_GROUP cohorts must NEVER have entityLevel overwritten to CELL_STATE.
      // State signatures (GO:0060337, GO:0008283, GO:0006915) are attached under enrichedStateAnnotation.
      const isBulkStateAnnotation =
        isBulkCohort && bestAutoQualified && bestAuto.entityLevel === 'CELL_STATE';

      const enrichedStateAnnotation = isBulkStateAnnotation
        ? {
            ontologyId: bestAuto.ontologyId,
            label: bestAuto.label,
            lineage: bestAuto.lineage,
            confidence: bestAuto.confidence,
            meanDeltaLog2: bestAuto.meanDeltaLog2,
            meanRankPercentile: bestAuto.meanRankPercentile,
            topMarkers: bestAuto.matchedMarkers.slice(0, 5).map((m) => m.gene),
          }
        : null;

      let entityLevel;
      if (manualMatch?.entityLevel) {
        entityLevel = manualMatch.entityLevel;
      } else if (isBulkCohort) {
        // Preserve Bulk cohort entity level strictly as EXPERIMENTAL_GROUP
        entityLevel = 'EXPERIMENTAL_GROUP';
      } else if (useAutoLabel) {
        entityLevel = bestAuto.entityLevel;
      } else {
        entityLevel = defaultEntityLevel;
      }

      // Safe Ontology ID Binding (§4):
      // Never silently bind a conflicting bestAuto.ontologyId on conflict or mismatched manual override.
      let ontologyId = null;
      if (conflictDetected) {
        ontologyId = null;
      } else if (manualMatch) {
        if (manualMatch.ontologyId) {
          ontologyId = manualMatch.ontologyId;
        } else if (bestAutoQualified && manualMatchesBestAuto) {
          ontologyId = bestAuto.ontologyId;
        } else {
          ontologyId = resolveManualOntology(manualMatch.label)?.ontologyId || null;
        }
      } else if (useAutoLabel) {
        ontologyId = isBulkStateAnnotation ? null : bestAuto.ontologyId;
      }

      const proposedLabel = manualMatch
        ? manualMatch.label
        : useAutoLabel
        ? `${grp} (${bestAuto.label})`
        : grp;

      const selectionOrigin = manualMatch
        ? selectionMode === 'HYBRID'
          ? 'HYBRID_USER_VERIFIED'
          : 'MANUAL'
        : isFromUnsupervisedClustering
        ? 'AUTOMATIC_UNSUPERVISED_CLUSTERING'
        : useAutoLabel
        ? 'AUTOMATIC_MARKER_ONTOLOGY'
        : 'GROUP_LABEL_FALLBACK';

      const supportingEvidence = [];

      if (isFromUnsupervisedClustering) {
        supportingEvidence.push({
          type: 'UNSUPERVISED_CLUSTERING',
          summary: `自动无监督聚类结果（${std.unsupervisedClustering.method}, k=${std.unsupervisedClustering.k}, Silhouette=${std.unsupervisedClustering.silhouetteScore}）— 无显式分组标签，建议在 Checkpoint 2 人工复核。`,
        });
      }

      if (bestAutoQualified) {
        if (bestAuto.scoringMode === 'SINGLE_POPULATION_AUCELL_RANK') {
          supportingEvidence.push({
            type: 'STATISTICAL_RESULT',
            summary: `Single-population AUCell rank-percentile = ${Math.round(bestAuto.meanRankPercentile * 100)}% (normalization: ${normalizationMethod}) across ${bestAuto.matchedMarkers.length} canonical markers: ${bestAuto.matchedMarkers
              .slice(0, 5)
              .map((m) => `${m.gene} (pct=${Math.round(m.rankPercentile * 100)}%)`)
              .join(', ')}.`,
          });
        } else {
          supportingEvidence.push({
            type: 'STATISTICAL_RESULT',
            summary: `Multi-group marker effect Δ=${bestAuto.meanDeltaLog2} (z=${bestAuto.meanZ}${
              bestAuto.moduleOneSidedP !== null ? `, one-sided p=${bestAuto.moduleOneSidedP}` : ''
            }, normalization: ${normalizationMethod}) across ${bestAuto.elevatedMarkerCount}/${bestAuto.matchedMarkers.length} elevated markers: ${bestAuto.matchedMarkers
              .slice(0, 5)
              .map((m) => `${m.gene} (Δ=${m.deltaLog2})`)
              .join(', ')}.`,
          });
        }

        if (isBulkStateAnnotation) {
          supportingEvidence.push({
            type: 'ENRICHED_STATE_ANNOTATION',
            summary: `Bulk cohort entity level preserved as EXPERIMENTAL_GROUP; detected enriched biological state ${bestAuto.ontologyId} (${bestAuto.label}, ${bestAuto.lineage}) recorded separately under enrichedStateAnnotation.`,
          });
        } else if (!conflictDetected) {
          supportingEvidence.push({
            type: 'DATABASE_ANNOTATION',
            summary: `Mapped to Cell Ontology / GO reference ${bestAuto.ontologyId} (${bestAuto.label}, ${bestAuto.lineage}).`,
          });
        }
      } else {
        supportingEvidence.push({
          type: 'DIRECT_OBSERVATION',
          summary: `Identified ${groupIndices[grp]?.length || 0} observation(s) under group "${grp}" in ${ds.name} (normalization: ${normalizationMethod}). No canonical marker signature passed multi-marker effect-size gating.`,
        });
      }

      candidates.push({
        candidateId: `cand_${crypto.randomBytes(4).toString('hex')}`,
        datasetId: ds.id,
        datasetName: ds.name,
        sourceGroupKey: grp,
        proposedLabel,
        autoSuggestedLabel: bestAutoQualified ? bestAuto.label : null,
        entityLevel: ENTITY_LEVELS.includes(entityLevel) ? entityLevel : defaultEntityLevel,
        ontologyId,
        enrichedStateAnnotation,
        lineage: bestAutoQualified && !conflictDetected ? bestAuto.lineage : 'User-defined experimental cohort',
        species: ds.speciesInfo?.species || 'Unknown',
        observationCount: groupIndices[grp]?.length || 0,
        confidence: manualMatch ? 0.9 : bestAutoQualified ? bestAuto.confidence : 0.5,
        selectionOrigin,
        normalizationMethod,
        scoringMode: bestAutoQualified
          ? bestAuto.scoringMode
          : groups.length === 1
          ? 'SINGLE_POPULATION_AUCELL_RANK'
          : 'MULTI_GROUP_DIFFERENTIAL_GATED',
        unsupervisedClusterMetadata: isFromUnsupervisedClustering ? std.unsupervisedClustering : null,
        supportingEvidence,
        alternativeCandidates: alternatives.map((alt) => ({
          label: alt.label,
          ontologyId: alt.ontologyId,
          entityLevel: isBulkCohort ? 'EXPERIMENTAL_GROUP' : alt.entityLevel,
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
