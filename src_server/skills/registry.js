import {
  benjaminiHochberg,
  computePCA2D,
  hypergeomUpperTail,
  mannWhitneyU,
  mean,
  welchTTest,
} from './stats.js';
import { queryPublicDatabase } from '../ingestion/publicDatabases.js';

/**
 * Curated Pathway & Functional Gene Sets (GO Biological Process, Reactome, Hallmark).
 * Every pathway carries an official ontology/database accession for strict traceability.
 */
export const CURATED_PATHWAYS = [
  {
    id: 'R-HSA-913531',
    source: 'Reactome',
    name: 'Interferon Signaling',
    genes: ['ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'STAT1', 'IRF7', 'BST2', 'EIF2AK2', 'GBP1', 'USP18', 'RSAD2', 'IFI44L', 'DDX58', 'IFIH1'],
  },
  {
    id: 'GO:0051607',
    source: 'Gene Ontology (BP)',
    name: 'Defense Response to Virus',
    genes: ['ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'IRF7', 'RSAD2', 'DDX58', 'IFIH1', 'BST2', 'EIF2AK2', 'CXCL10', 'STAT1'],
  },
  {
    id: 'R-HSA-1640170',
    source: 'Reactome',
    name: 'Cell Cycle & Mitotic Progression',
    genes: ['MKI67', 'TOP2A', 'CDK1', 'CCNB1', 'PCNA', 'BIRC5', 'AURKB', 'MCM2', 'CCNA2', 'CDC20', 'UBE2C'],
  },
  {
    id: 'GO:0006954',
    source: 'Gene Ontology (BP)',
    name: 'Inflammatory & Cytokine Response',
    genes: ['IL6', 'TNF', 'CXCL10', 'IL1B', 'CCL2', 'NFKB1', 'S100A8', 'S100A9', 'LYZ', 'GBP1'],
  },
  {
    id: 'R-HSA-109581',
    source: 'Reactome',
    name: 'Apoptosis & Programmed Cell Death',
    genes: ['CASP3', 'FAS', 'TP53', 'BCL2', 'BAX', 'BIRC5', 'TNF', 'BID', 'APAF1'],
  },
  {
    id: 'GO:0042110',
    source: 'Gene Ontology (BP)',
    name: 'T Cell Activation & Receptor Signaling',
    genes: ['CD3D', 'CD3E', 'CD3G', 'IL7R', 'TCF7', 'CD8A', 'CD8B', 'CD2', 'TRAC', 'LCK'],
  },
  {
    id: 'GO:0042113',
    source: 'Gene Ontology (BP)',
    name: 'B Cell Activation & Antigen Presentation',
    genes: ['MS4A1', 'CD79A', 'CD79B', 'CD19', 'HLA-DRA', 'HLA-DRB1', 'BANK1', 'PAX5'],
  },
  {
    id: 'GO:0002274',
    source: 'Gene Ontology (BP)',
    name: 'Myeloid Leukocyte & Monocyte Activation',
    genes: ['LYZ', 'S100A8', 'S100A9', 'CD14', 'FCGR3A', 'CST3', 'CD68', 'HLA-DRA', 'VCAN'],
  },
  {
    id: 'R-HSA-70171',
    source: 'Reactome',
    name: 'Glycolysis & Central Carbon Metabolism',
    genes: ['GAPDH', 'LDHA', 'PKM', 'ENO1', 'HK2', 'PFKP', 'ALDOA', 'PGK1'],
  },
  {
    id: 'GO:0006119',
    source: 'Gene Ontology (BP)',
    name: 'Oxidative Phosphorylation & Mitochondrial Respiration',
    genes: ['MT-CO1', 'MT-ND1', 'MT-CO2', 'MT-ATP6', 'MT-CYB', 'NDUFA1', 'COX5A', 'ATP5F1A'],
  },
  {
    id: 'GO:0006412',
    source: 'Gene Ontology (BP)',
    name: 'Housekeeping Translation & Cytoskeleton Maintenance',
    genes: ['ACTB', 'GAPDH', 'RPL13A', 'EEF1A1', 'PPIA', 'B2M', 'HPRT1', 'TBP'],
  },
];

export const FUNCTIONAL_SIGNATURES = [
  { id: 'func_proliferation', name: 'Cell Proliferation & Mitotic Index', markers: ['MKI67', 'TOP2A', 'CDK1', 'CCNB1', 'PCNA', 'BIRC5', 'AURKB', 'MCM2'] },
  { id: 'func_immune_ifn', name: 'Antiviral & Interferon Immune Activity', markers: ['ISG15', 'IFIT1', 'IFIT3', 'MX1', 'OAS1', 'STAT1', 'IRF7', 'CXCL10', 'RSAD2'] },
  { id: 'func_apoptosis', name: 'Pro-Apoptotic Stress Signaling', markers: ['CASP3', 'FAS', 'TP53', 'BAX', 'TNF'] },
  { id: 'func_inflammation', name: 'Innate Inflammatory Activation', markers: ['IL6', 'TNF', 'S100A8', 'S100A9', 'LYZ', 'CD14', 'CXCL10'] },
  { id: 'func_lymphoid', name: 'Adaptive Lymphoid Cytotoxic/Helper Program', markers: ['CD3D', 'CD3E', 'IL7R', 'CD8A', 'NKG7', 'GNLY', 'MS4A1', 'CD79A'] },
];

export const SKILL_CATALOG = [
  {
    id: 'gene_expression_bulk',
    name: 'Bulk RNA-seq Differential Expression',
    version: '1.2.0',
    category: 'gene_expression',
    description: 'Library-size CPM normalization, log2(CPM+1) transform, Welch two-sample t-test, Benjamini-Hochberg FDR, Leave-One-Out robustness, and 2D PCA.',
    supportedModalities: ['bulk_rnaseq'],
    requiredData: ['genes_x_samples expression matrix', '>= 2 comparable groups'],
    dependencies: ['UCCA Stats Engine v1.2 (cross-validated vs SciPy)', 'Optional self-hosted PyDESeq2/DESeq2'],
    tools: ['UCCA-BulkDE-v1.2 (CPM + Welch-t + BH-FDR + LOO + Jacobi-PCA)'],
    requiresComparableTargets: true,
    indirectInferenceOnly: false,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 128 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'],
      requiresExternalCall: false,
      outboundFields: [],
    },
    validationRules: ['Refuse parametric p-values when group replicate count n < 2', 'Report BH-FDR monotonicity'],
    failureConditions: ['Fewer than 2 overlapping genes', 'All-NaN expression vectors'],
  },
  {
    id: 'gene_expression_scrna',
    name: 'Single-Cell RNA-seq Differential Expression',
    version: '1.2.0',
    category: 'gene_expression',
    description: 'Per-cell CP10K + log1p normalization, mitochondrial QC summary, Mann-Whitney U / Wilcoxon rank-sum test with tie correction, % expressed per cluster, and 2D PCA.',
    supportedModalities: ['scrna_seq'],
    requiredData: ['cells_x_genes expression matrix', '>= 2 cell clusters or populations'],
    dependencies: ['UCCA SingleCell Engine v1.2 (cross-validated vs SciPy/Scanpy)'],
    tools: ['UCCA-scRNA-v1.2 (CP10K-log1p + Wilcoxon-RankSum + BH-FDR + PCA)'],
    requiresComparableTargets: true,
    indirectInferenceOnly: false,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 256 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'],
      requiresExternalCall: false,
      outboundFields: [],
    },
    validationRules: ['Warn when donor/biological replicate pseudobulk metadata is absent'],
    failureConditions: ['Empty cell group', 'Zero shared genes'],
  },
  {
    id: 'pathway_enrichment',
    name: 'Pathway & Regulatory Network Enrichment (ORA + Pre-ranked ES)',
    version: '1.1.0',
    category: 'pathway_enrichment',
    description: 'Exact hypergeometric Over-Representation Analysis (ORA) on significant DE genes plus pre-ranked enrichment score across curated GO Biological Process & Reactome pathways.',
    supportedModalities: ['bulk_rnaseq', 'scrna_seq', 'proteomics'],
    requiredData: ['Differential gene expression table with log2FC and p-values'],
    dependencies: ['Curated GO/Reactome Ontology Library v1.1', 'Exact log-gamma Hypergeometric Engine'],
    tools: ['UCCA-Pathway-v1.1 (Hypergeometric ORA + Pre-ranked ES + BH-FDR)'],
    requiresComparableTargets: true,
    indirectInferenceOnly: false,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 64 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'],
      requiresExternalCall: false,
      outboundFields: [],
    },
    validationRules: ['Report exact gene universe size M and overlapping gene symbols for every pathway'],
    failureConditions: ['Empty differential expression input'],
  },
  {
    id: 'cell_function_inference',
    name: 'Cellular Function Comparison (Transcriptomic Proxy)',
    version: '1.0.0',
    category: 'cell_function',
    description: 'Scores proliferation, immune interferon, apoptosis, inflammation, and lymphoid activity modules. Explicitly tagged as indirect transcriptomic prediction.',
    supportedModalities: ['bulk_rnaseq', 'scrna_seq'],
    requiredData: ['Normalized gene expression differential results'],
    dependencies: ['Curated Functional Hallmark Signatures v1.0'],
    tools: ['UCCA-FunctionProxy-v1.0'],
    requiresComparableTargets: true,
    indirectInferenceOnly: true,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 32 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'],
      requiresExternalCall: false,
      outboundFields: [],
    },
    validationRules: ['Every conclusion MUST carry indirect-prediction epistemic label'],
    failureConditions: ['No overlapping functional signature genes'],
  },
  {
    id: 'metabolic_comparison',
    name: 'Metabolic Pathway Comparison',
    version: '1.0.0',
    category: 'metabolism',
    description: 'Evaluates central carbon (glycolysis) and mitochondrial oxidative phosphorylation gene/metabolite shifts between target groups.',
    supportedModalities: ['metabolomics', 'bulk_rnaseq', 'scrna_seq'],
    requiredData: ['Metabolite abundances or metabolic enzyme transcripts'],
    dependencies: ['Reactome/GO Metabolic Modules v1.0'],
    tools: ['UCCA-Metabolism-v1.0'],
    requiresComparableTargets: true,
    indirectInferenceOnly: true,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 32 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'],
      requiresExternalCall: false,
      outboundFields: [],
    },
    validationRules: ['Distinguish direct metabolite quantification from enzyme mRNA proxy'],
    failureConditions: ['No metabolic features detected'],
  },
  {
    id: 'protein_analysis',
    name: 'Protein Abundance & UniProt Annotation',
    version: '1.0.0',
    category: 'protein_analysis',
    description: 'Evaluates protein abundance when proteomics matrices are present, and optionally retrieves reviewed UniProt functional annotations for top DE gene symbols when privacy-authorized.',
    supportedModalities: ['proteomics', 'bulk_rnaseq', 'scrna_seq'],
    requiredData: ['Proteomics abundance table OR top significant gene symbols'],
    dependencies: ['UniProtKB REST Connector (optional, privacy-gated)'],
    tools: ['UCCA-Protein-v1.0', 'UniProtKB REST API (gene-symbol only)'],
    requiresComparableTargets: true,
    indirectInferenceOnly: false,
    optionalExternalEnrichment: true,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 64 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD', 'EXTERNAL_SERVICE'],
      requiresExternalCall: true,
      publicKnowledgeLookupOnly: true,
      outboundFields: ['gene_symbols'],
    },
    validationRules: ['Never transmit raw matrices to UniProt; query top gene symbols only'],
    failureConditions: ['No gene/protein identifiers'],
  },
  {
    id: 'morphology_comparison',
    name: 'Morphological & Microscopy Image Comparison',
    version: '0.9.0',
    category: 'morphology',
    description: 'Extracts image dimensions, aspect ratios, and structural container metadata; flags deep cell segmentation (Cellpose/CellProfiler) for GPU container execution.',
    supportedModalities: ['microscopy_image'],
    requiredData: ['PNG/JPEG/TIFF microscopy image files'],
    dependencies: ['Image header parser (active)', 'Cellpose/CellProfiler GPU container (pending)'],
    tools: ['UCCA-MorphologyHeader-v0.9'],
    requiresComparableTargets: false,
    indirectInferenceOnly: false,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 128 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'],
      requiresExternalCall: false,
      outboundFields: [],
    },
    validationRules: ['Clearly disclose when pixel-level organelle segmentation is unavailable'],
    failureConditions: ['Non-image input'],
  },
  {
    id: 'spatial_analysis',
    name: 'Spatial & Tissue Microenvironment Analysis',
    version: '0.9.0',
    category: 'spatial_analysis',
    description: 'Evaluates spatial coordinates and neighborhood colocalization when spatial transcriptomics coordinates are present.',
    supportedModalities: ['spatial_transcriptomics'],
    requiredData: ['spatial_x and spatial_y coordinate columns + expression matrix'],
    dependencies: ['Squidpy self-hosted adapter'],
    tools: ['UCCA-Spatial-v0.9'],
    requiresComparableTargets: true,
    indirectInferenceOnly: false,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 256 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD'],
      requiresExternalCall: false,
      outboundFields: [],
    },
    validationRules: ['Must mark UNAVAILABLE if spatial coordinates are missing'],
    failureConditions: ['Missing spatial_x / spatial_y coordinates'],
  },
  {
    id: 'literature_retrieval',
    name: 'Literature & Knowledge Evidence Retrieval',
    version: '1.0.0',
    category: 'literature_retrieval',
    description: 'Retrieves traceable PubMed literature references (PMIDs) and database evidence for top differentially expressed genes and enriched pathways.',
    supportedModalities: ['bulk_rnaseq', 'scrna_seq', 'proteomics', 'metabolomics'],
    requiredData: ['Top significant genes or pathway names'],
    dependencies: ['NCBI PubMed E-utilities REST (privacy-gated)', 'Curated reference citations'],
    tools: ['NCBI PubMed E-utilities + Curated Evidence Index'],
    requiresComparableTargets: false,
    indirectInferenceOnly: false,
    optionalExternalEnrichment: true,
    computeRequirements: { prefersCpu: true, requiresGpu: false, estimatedMemoryMb: 32 },
    privacyManifest: {
      allowedEnvironments: ['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD', 'EXTERNAL_SERVICE'],
      requiresExternalCall: true,
      publicKnowledgeLookupOnly: true,
      outboundFields: ['gene_symbols', 'pathway_ids'],
    },
    validationRules: ['Every literature claim MUST include a verifiable PMID or database accession'],
    failureConditions: [],
  },
];

function median(arr) {
  if (!arr.length) return 1;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function extractNormalizedMatrixForTargets(
  datasets,
  refTarget,
  queryTarget,
  { mode = 'deseq_mor', scaleFactor = 1e4, useNaturalLog = false } = {}
) {
  const dsMap = new Map(datasets.map((d) => [d.id, d]));
  const dsRef = dsMap.get(refTarget.datasetId);
  const dsQry = dsMap.get(queryTarget.datasetId);
  if (!dsRef?.standardizedData || !dsQry?.standardizedData) {
    throw new Error('Missing standardized expression matrix for one or both targets.');
  }

  const refGenes = new Map(dsRef.standardizedData.genes.map((g) => [g.toUpperCase(), g]));
  const qryGenes = new Map(dsQry.standardizedData.genes.map((g) => [g.toUpperCase(), g]));
  const sharedUpper = Array.from(refGenes.keys()).filter((g) => qryGenes.has(g));
  if (sharedUpper.length === 0) {
    throw new Error('Zero overlapping genes between reference and query targets.');
  }

  const getRawGroup = (ds, groupKey, geneLookup) => {
    const { samples, sampleGroups, matrix, unitInfo } = ds.standardizedData;
    const idxs = samples
      .map((s, idx) => ({ s, idx }))
      .filter(({ s }) => sampleGroups[s] === groupKey);
    const alreadyLogged = unitInfo?.unit === 'log_normalized' || unitInfo?.unit === 'z_score_or_log_ratio';
    const obsLabels = idxs.map(({ s }) => s);
    const rawByGene = {};
    for (const uGene of sharedUpper) {
      const orig = geneLookup.get(uGene);
      rawByGene[uGene] = idxs.map(({ idx }) => {
        const v = matrix[orig]?.[idx];
        return Number.isFinite(v) ? v : NaN;
      });
    }
    return { obsLabels, rawByGene, alreadyLogged };
  };

  const refRaw = getRawGroup(dsRef, refTarget.sourceGroupKey, refGenes);
  const qryRaw = getRawGroup(dsQry, queryTarget.sourceGroupKey, qryGenes);
  const nRef = refRaw.obsLabels.length;
  const nQry = qryRaw.obsLabels.length;
  const totalObs = nRef + nQry;
  const alreadyLogged = refRaw.alreadyLogged && qryRaw.alreadyLogged;

  // Compute size factors
  let sizeFactors = new Array(totalObs).fill(1);
  if (!alreadyLogged) {
    if (mode === 'deseq_mor') {
      // DESeq2 Median-of-Ratios (Anders & Huber, 2010) eliminates library composition bias
      const geomMeans = {};
      const positiveGenes = [];
      for (const uGene of sharedUpper) {
        const allVals = [...refRaw.rawByGene[uGene], ...qryRaw.rawByGene[uGene]];
        if (allVals.every((v) => Number.isFinite(v) && v > 0)) {
          const logSum = allVals.reduce((acc, v) => acc + Math.log(v), 0);
          geomMeans[uGene] = Math.exp(logSum / allVals.length);
          positiveGenes.push(uGene);
        }
      }
      if (positiveGenes.length >= 3) {
        sizeFactors = Array.from({ length: totalObs }, (_, obsIdx) => {
          const ratios = positiveGenes.map((uGene) => {
            const val = obsIdx < nRef ? refRaw.rawByGene[uGene][obsIdx] : qryRaw.rawByGene[uGene][obsIdx - nRef];
            return val / geomMeans[uGene];
          });
          return median(ratios) || 1;
        });
      } else {
        // Fallback to relative library-size factors if matrix is too sparse
        const sums = Array.from({ length: totalObs }, (_, obsIdx) =>
          sharedUpper.reduce((acc, uGene) => {
            const val = obsIdx < nRef ? refRaw.rawByGene[uGene][obsIdx] : qryRaw.rawByGene[uGene][obsIdx - nRef];
            return acc + (Number.isFinite(val) && val > 0 ? val : 0);
          }, 0) || 1
        );
        const medSum = median(sums) || 1;
        sizeFactors = sums.map((s) => s / medSum);
      }
    } else {
      // scRNA-seq per-cell library-size CP10K scaling
      sizeFactors = Array.from({ length: totalObs }, (_, obsIdx) => {
        const sum = sharedUpper.reduce((acc, uGene) => {
          const val = obsIdx < nRef ? refRaw.rawByGene[uGene][obsIdx] : qryRaw.rawByGene[uGene][obsIdx - nRef];
          return acc + (Number.isFinite(val) && val > 0 ? val : 0);
        }, 0);
        return (sum || 1) / scaleFactor;
      });
    }
  }

  const refValuesByGene = {};
  const qryValuesByGene = {};
  for (const uGene of sharedUpper) {
    refValuesByGene[uGene] = refRaw.rawByGene[uGene].map((v, i) => {
      if (!Number.isFinite(v)) return NaN;
      if (alreadyLogged) return v;
      const norm = Math.max(0, v) / sizeFactors[i];
      return useNaturalLog ? Math.log1p(norm) : Math.log2(norm + 1);
    });
    qryValuesByGene[uGene] = qryRaw.rawByGene[uGene].map((v, i) => {
      if (!Number.isFinite(v)) return NaN;
      if (alreadyLogged) return v;
      const norm = Math.max(0, v) / sizeFactors[nRef + i];
      return useNaturalLog ? Math.log1p(norm) : Math.log2(norm + 1);
    });
  }

  return {
    sharedUpper,
    refData: { obsLabels: refRaw.obsLabels, valuesByGene: refValuesByGene, alreadyLogged },
    qryData: { obsLabels: qryRaw.obsLabels, valuesByGene: qryValuesByGene, alreadyLogged },
  };
}

/**
 * REAL Bulk RNA-seq Differential Expression Execution
 */
export function runBulkDifferentialExpression({ datasets, refTarget, queryTarget, parameters = {} }) {
  const fdrThreshold = parameters.fdrThreshold ?? 0.05;
  const log2FcThreshold = parameters.log2FcThreshold ?? 1.0;
  const runLoo = parameters.runLeaveOneOut !== false;

  const { sharedUpper, refData, qryData } = extractNormalizedMatrixForTargets(datasets, refTarget, queryTarget, {
    mode: 'deseq_mor',
    useNaturalLog: false,
  });
  const nRef = refData.obsLabels.length;
  const nQry = qryData.obsLabels.length;
  const underpowered = nRef < 2 || nQry < 2;

  const rawRows = sharedUpper.map((gene) => {
    const refVals = refData.valuesByGene[gene].filter(Number.isFinite);
    const qryVals = qryData.valuesByGene[gene].filter(Number.isFinite);
    const meanRef = mean(refVals);
    const meanQry = mean(qryVals);
    const log2FC = Number.isFinite(meanQry) && Number.isFinite(meanRef) ? meanQry - meanRef : 0;

    let test = { tStat: null, df: null, pValue: null, computable: false };
    if (!underpowered) {
      test = welchTTest(qryVals, refVals);
    }

    // Leave-One-Out (LOO) robustness: check whether direction and significance (p < 0.05) hold when dropping each sample
    let looStability = null;
    if (runLoo && nRef >= 3 && nQry >= 3 && test.computable && test.pValue !== null && test.pValue < 0.05) {
      let consistentRuns = 0;
      const totalRuns = refVals.length + qryVals.length;
      for (let i = 0; i < refVals.length; i += 1) {
        const subRef = refVals.filter((_, idx) => idx !== i);
        const subTest = welchTTest(qryVals, subRef);
        const subFc = mean(qryVals) - mean(subRef);
        if (subTest.computable && subTest.pValue < 0.05 && Math.sign(subFc) === Math.sign(log2FC)) {
          consistentRuns += 1;
        }
      }
      for (let j = 0; j < qryVals.length; j += 1) {
        const subQry = qryVals.filter((_, idx) => idx !== j);
        const subTest = welchTTest(subQry, refVals);
        const subFc = mean(subQry) - mean(refVals);
        if (subTest.computable && subTest.pValue < 0.05 && Math.sign(subFc) === Math.sign(log2FC)) {
          consistentRuns += 1;
        }
      }
      looStability = Math.round((consistentRuns / totalRuns) * 1000) / 1000;
    }

    return {
      gene,
      meanRefLog2Cpm: Math.round(meanRef * 1000) / 1000,
      meanQueryLog2Cpm: Math.round(meanQry * 1000) / 1000,
      log2FoldChange: Math.round(log2FC * 10000) / 10000,
      tStat: test.tStat !== null && Number.isFinite(test.tStat) ? Math.round(test.tStat * 10000) / 10000 : null,
      df: test.df !== null && Number.isFinite(test.df) ? Math.round(test.df * 100) / 100 : null,
      pValue: test.pValue,
      looStability,
    };
  });

  const fdrs = benjaminiHochberg(rawRows.map((r) => r.pValue));
  const results = rawRows
    .map((row, i) => {
      const fdr = fdrs[i];
      const significant =
        fdr !== null && fdr <= fdrThreshold && Math.abs(row.log2FoldChange) >= log2FcThreshold;
      const direction = !significant ? 'NS' : row.log2FoldChange > 0 ? 'UP' : 'DOWN';
      return {
        ...row,
        fdr,
        negLog10P: row.pValue !== null ? Math.round(-Math.log10(Math.max(row.pValue, 1e-300)) * 1000) / 1000 : null,
        significant,
        direction,
      };
    })
    .sort((a, b) => {
      if (a.pValue === null && b.pValue === null) return Math.abs(b.log2FoldChange) - Math.abs(a.log2FoldChange);
      if (a.pValue === null) return 1;
      if (b.pValue === null) return -1;
      return a.pValue - b.pValue;
    });

  // Compute 2D PCA across all compared samples
  const allObsLabels = [...refData.obsLabels, ...qryData.obsLabels];
  const allObsGroups = [
    ...refData.obsLabels.map(() => refTarget.label),
    ...qryData.obsLabels.map(() => queryTarget.label),
  ];
  const obsVectors = allObsLabels.map((_, obsIdx) =>
    sharedUpper.map((gene) => {
      const val =
        obsIdx < nRef
          ? refData.valuesByGene[gene][obsIdx]
          : qryData.valuesByGene[gene][obsIdx - nRef];
      return Number.isFinite(val) ? val : 0;
    })
  );
  const pca = computePCA2D(obsVectors, allObsLabels, allObsGroups);

  const upCount = results.filter((r) => r.direction === 'UP').length;
  const downCount = results.filter((r) => r.direction === 'DOWN').length;

  return {
    skillId: 'gene_expression_bulk',
    epistemicTier: underpowered ? 'DIRECT_OBSERVATION' : 'STATISTICAL_RESULT',
    comparisonPair: `${queryTarget.label} vs ${refTarget.label}`,
    referenceLabel: refTarget.label,
    queryLabel: queryTarget.label,
    method: underpowered
      ? 'Descriptive log2(normalized+1) Fold-Change Only (Parametric p-values withheld due to n < 2 replicates)'
      : 'DESeq2 median-of-ratios size-factor normalization -> log2(x+1) -> Two-tailed Welch t-test -> Benjamini-Hochberg FDR + Leave-One-Out stability',
    sampleSizes: { reference: nRef, query: nQry },
    assumptions: [
      'Biological replicates within each group are independent observations.',
      'Welch t-test relaxes equal-variance assumption on log2(CPM+1) scale.',
      underpowered
        ? 'WARNING: n < 2 replicates per group — inferential p-values are mathematically invalid and deliberately omitted.'
        : nRef < 3 || nQry < 3
        ? 'WARNING: n = 2 replicates per group has limited statistical power; Leave-One-Out requires n >= 3.'
        : 'Replicate count (n >= 3) supports Welch t-test and Leave-One-Out sensitivity verification.',
    ],
    summary: {
      totalGenesTested: results.length,
      significantUp: upCount,
      significantDown: downCount,
      fdrThreshold,
      log2FcThreshold,
      topUpGenes: results.filter((r) => r.direction === 'UP').slice(0, 8).map((r) => r.gene),
      topDownGenes: results.filter((r) => r.direction === 'DOWN').slice(0, 8).map((r) => r.gene),
    },
    genes: results,
    pca,
  };
}

/**
 * REAL Single-Cell RNA-seq Differential Expression Execution
 */
export function runScRnaDifferentialExpression({ datasets, refTarget, queryTarget, parameters = {} }) {
  const fdrThreshold = parameters.fdrThreshold ?? 0.05;
  const log2FcThreshold = parameters.log2FcThreshold ?? 0.5;

  const { sharedUpper, refData, qryData } = extractNormalizedMatrixForTargets(datasets, refTarget, queryTarget, {
    mode: 'cp10k',
    scaleFactor: 1e4,
    useNaturalLog: false,
  });
  const nRef = refData.obsLabels.length;
  const nQry = qryData.obsLabels.length;

  const rawRows = sharedUpper.map((gene) => {
    const refVals = refData.valuesByGene[gene].filter(Number.isFinite);
    const qryVals = qryData.valuesByGene[gene].filter(Number.isFinite);
    const meanRef = mean(refVals);
    const meanQry = mean(qryVals);
    const log2FC = Number.isFinite(meanQry) && Number.isFinite(meanRef) ? meanQry - meanRef : 0;
    const pctRef = refVals.length ? Math.round((refVals.filter((v) => v > 0).length / refVals.length) * 1000) / 10 : 0;
    const pctQry = qryVals.length ? Math.round((qryVals.filter((v) => v > 0).length / qryVals.length) * 1000) / 10 : 0;
    const mw = mannWhitneyU(qryVals, refVals);

    return {
      gene,
      meanRefLog2Cpm: Math.round(meanRef * 1000) / 1000,
      meanQueryLog2Cpm: Math.round(meanQry * 1000) / 1000,
      pctExpressedRef: pctRef,
      pctExpressedQuery: pctQry,
      log2FoldChange: Math.round(log2FC * 10000) / 10000,
      uStat: mw.uStat,
      zStat: mw.zStat !== null ? Math.round(mw.zStat * 1000) / 1000 : null,
      pValue: mw.pValue,
      looStability: null,
    };
  });

  const fdrs = benjaminiHochberg(rawRows.map((r) => r.pValue));
  const results = rawRows
    .map((row, i) => {
      const fdr = fdrs[i];
      const significant = fdr !== null && fdr <= fdrThreshold && Math.abs(row.log2FoldChange) >= log2FcThreshold;
      const direction = !significant ? 'NS' : row.log2FoldChange > 0 ? 'UP' : 'DOWN';
      return {
        ...row,
        fdr,
        negLog10P: row.pValue !== null ? Math.round(-Math.log10(Math.max(row.pValue, 1e-300)) * 1000) / 1000 : null,
        significant,
        direction,
      };
    })
    .sort((a, b) => (a.pValue ?? 1) - (b.pValue ?? 1));

  const allObsLabels = [...refData.obsLabels, ...qryData.obsLabels];
  const allObsGroups = [
    ...refData.obsLabels.map(() => refTarget.label),
    ...qryData.obsLabels.map(() => queryTarget.label),
  ];
  const obsVectors = allObsLabels.map((_, obsIdx) =>
    sharedUpper.map((gene) => {
      const val =
        obsIdx < nRef
          ? refData.valuesByGene[gene][obsIdx]
          : qryData.valuesByGene[gene][obsIdx - nRef];
      return Number.isFinite(val) ? val : 0;
    })
  );
  const pca = computePCA2D(obsVectors, allObsLabels, allObsGroups);

  return {
    skillId: 'gene_expression_scrna',
    epistemicTier: 'STATISTICAL_RESULT',
    comparisonPair: `${queryTarget.label} vs ${refTarget.label}`,
    referenceLabel: refTarget.label,
    queryLabel: queryTarget.label,
    method: 'Per-cell CP10K + log2(x+1) normalization -> Mann-Whitney U / Wilcoxon Rank-Sum test (tie-corrected) -> Benjamini-Hochberg FDR + 2D PCA',
    sampleSizes: { referenceCells: nRef, queryCells: nQry },
    assumptions: [
      'Non-parametric rank-sum test accounts for zero-inflated single-cell expression distributions.',
      'PSEUDOREPLICATION WARNING: Treating individual cells from the same donor as independent can inflate p-values; use pseudobulk aggregation when >= 3 biological donors per group are available.',
    ],
    summary: {
      totalGenesTested: results.length,
      significantUp: results.filter((r) => r.direction === 'UP').length,
      significantDown: results.filter((r) => r.direction === 'DOWN').length,
      fdrThreshold,
      log2FcThreshold,
      topUpGenes: results.filter((r) => r.direction === 'UP').slice(0, 8).map((r) => r.gene),
      topDownGenes: results.filter((r) => r.direction === 'DOWN').slice(0, 8).map((r) => r.gene),
    },
    genes: results,
    pca,
  };
}

/**
 * REAL Pathway Enrichment Skill (Exact Hypergeometric ORA + Pre-ranked Weighted Enrichment Score)
 */
export function runPathwayEnrichment({ deResult, config = {} }) {
  const minOverlap = config?.pathwayEnrichment?.minOverlapGenes ?? 2;
  const fdrCutoff = config?.pathwayEnrichment?.fdrThreshold ?? 0.1;

  const allGenes = deResult.genes || [];
  const universeSet = new Set(allGenes.map((g) => g.gene.toUpperCase()));
  const M = universeSet.size;
  const sigGenes = allGenes.filter((g) => g.significant);
  const sigSet = new Set(sigGenes.map((g) => g.gene.toUpperCase()));
  const N = sigSet.size;

  // Ranked gene list by log2FoldChange descending for GSEA-style weighted Enrichment Score
  const ranked = [...allGenes].sort((a, b) => b.log2FoldChange - a.log2FoldChange);

  const rawPathways = [];
  for (const pw of CURATED_PATHWAYS) {
    const pwInUniverse = pw.genes.filter((g) => universeSet.has(g.toUpperCase()));
    const K = pwInUniverse.length;
    if (K < minOverlap) continue;

    const overlapGenes = pwInUniverse.filter((g) => sigSet.has(g.toUpperCase()));
    const k = overlapGenes.length;
    const pValue = N > 0 && k > 0 ? hypergeomUpperTail(k, M, K, N) : 1;

    // Pre-ranked weighted running enrichment score (Subramanian et al. 2005 formula)
    const pwSet = new Set(pwInUniverse.map((g) => g.toUpperCase()));
    const nr = ranked
      .filter((r) => pwSet.has(r.gene.toUpperCase()))
      .reduce((acc, r) => acc + Math.abs(r.log2FoldChange), 0) || 1;
    const nMiss = Math.max(1, ranked.length - pwSet.size);
    let running = 0;
    let maxPos = 0;
    let minNeg = 0;
    for (const r of ranked) {
      if (pwSet.has(r.gene.toUpperCase())) {
        running += Math.abs(r.log2FoldChange) / nr;
      } else {
        running -= 1 / nMiss;
      }
      if (running > maxPos) maxPos = running;
      if (running < minNeg) minNeg = running;
    }
    const enrichmentScore = Math.abs(maxPos) >= Math.abs(minNeg) ? maxPos : minNeg;
    const meanFc =
      mean(ranked.filter((r) => pwSet.has(r.gene.toUpperCase())).map((r) => r.log2FoldChange)) || 0;

    rawPathways.push({
      pathwayId: pw.id,
      source: pw.source,
      name: pw.name,
      genesInUniverse: K,
      significantOverlapCount: k,
      overlapGenes,
      geneRatio: `${k}/${Math.max(1, N)}`,
      backgroundRatio: `${K}/${M}`,
      meanLog2FC: Math.round(meanFc * 1000) / 1000,
      enrichmentScore: Math.round(enrichmentScore * 1000) / 1000,
      direction: meanFc >= 0 ? 'ACTIVATED_IN_QUERY' : 'SUPPRESSED_IN_QUERY',
      pValue,
    });
  }

  const fdrs = benjaminiHochberg(rawPathways.map((p) => p.pValue));
  const pathways = rawPathways
    .map((p, i) => ({
      ...p,
      fdr: fdrs[i],
      significant: fdrs[i] !== null && fdrs[i] <= fdrCutoff && p.significantOverlapCount >= minOverlap,
    }))
    .sort((a, b) => a.pValue - b.pValue);

  return {
    skillId: 'pathway_enrichment',
    epistemicTier: 'STATISTICAL_RESULT',
    method: 'Exact Hypergeometric Over-Representation Analysis (ORA) + Pre-ranked Running Enrichment Score (Subramanian et al.) + Benjamini-Hochberg FDR',
    universeSizeM: M,
    significantGeneCountN: N,
    enrichedCount: pathways.filter((p) => p.significant).length,
    pathways,
  };
}

/**
 * Cellular Function Comparison (Explicitly Labeled Indirect Transcriptomic Proxy)
 */
export function runFunctionalComparison({ deResult }) {
  const geneMap = new Map((deResult.genes || []).map((g) => [g.gene.toUpperCase(), g]));
  const modules = FUNCTIONAL_SIGNATURES.map((sig) => {
    const matched = sig.markers.map((m) => geneMap.get(m)).filter(Boolean);
    if (matched.length === 0) {
      return {
        id: sig.id,
        name: sig.name,
        status: 'NO_MARKERS_DETECTED',
        matchedGeneCount: 0,
        meanLog2FC: null,
        prediction: 'Insufficient marker coverage',
      };
    }
    const meanFc = mean(matched.map((m) => m.log2FoldChange));
    const sigMatches = matched.filter((m) => m.significant);
    return {
      id: sig.id,
      name: sig.name,
      status: 'COMPUTED_INDIRECT_PROXY',
      matchedGeneCount: matched.length,
      significantMarkerCount: sigMatches.length,
      matchedGenes: matched.map((m) => ({ gene: m.gene, log2FC: m.log2FoldChange, significant: m.significant })),
      meanLog2FC: Math.round(meanFc * 1000) / 1000,
      prediction:
        Math.abs(meanFc) < 0.35
          ? 'No strong transcriptional shift'
          : meanFc > 0
          ? `Predicted higher ${sig.name.toLowerCase()} in query group (indirect mRNA proxy)`
          : `Predicted lower ${sig.name.toLowerCase()} in query group (indirect mRNA proxy)`,
    };
  });

  return {
    skillId: 'cell_function_inference',
    epistemicTier: 'AI_HYPOTHESIS',
    mandatoryCaveat:
      'INDIRECT PREDICTION ONLY: Derived strictly from gene expression module shifts; direct wet-lab functional validation (e.g., EdU, Annexin V, cytokine ELISA) is required to confirm phenotypic activity.',
    modules,
  };
}

/**
 * Metabolic Pathway Comparison
 */
export function runMetabolicComparison({ deResult, modality }) {
  const geneMap = new Map((deResult.genes || []).map((g) => [g.gene.toUpperCase(), g]));
  const metabolicSets = CURATED_PATHWAYS.filter((p) => p.id === 'R-HSA-70171' || p.id === 'GO:0006119');
  const modules = metabolicSets.map((pw) => {
    const matched = pw.genes.map((g) => geneMap.get(g)).filter(Boolean);
    const meanFc = matched.length ? mean(matched.map((m) => m.log2FoldChange)) : null;
    return {
      pathwayId: pw.id,
      name: pw.name,
      matchedFeatures: matched.map((m) => ({ gene: m.gene, log2FC: m.log2FoldChange })),
      meanLog2FC: meanFc !== null ? Math.round(meanFc * 1000) / 1000 : null,
      measurementType: modality === 'metabolomics' ? 'DIRECT_OBSERVATION' : 'INDIRECT_TRANSCRIPT_PROXY',
    };
  });

  return {
    skillId: 'metabolic_comparison',
    epistemicTier: modality === 'metabolomics' ? 'STATISTICAL_RESULT' : 'DATABASE_ANNOTATION',
    caveat:
      modality === 'metabolomics'
        ? 'Direct metabolite abundance comparison.'
        : 'Computed from metabolic enzyme transcript levels; does not directly measure intracellular metabolite flux.',
    modules,
  };
}

/**
 * Protein & Literature Evidence Enrichment (Privacy-gated optional live lookups + curated traceable fallbacks)
 */
export async function runProteinAndLiteratureEnrichment({ deResult, allowExternalLookup = false }) {
  const topGenes = (deResult.genes || [])
    .filter((g) => g.significant)
    .slice(0, 4)
    .map((g) => g.gene);

  const uniprotAnnotations = [];
  const literatureCitations = [];

  if (allowExternalLookup && topGenes.length > 0 && process.env.UCCA_TEST_STORE !== 'memory') {
    // Query top 2 genes from UniProt & PubMed (gene symbols ONLY — never matrices)
    for (const gene of topGenes.slice(0, 2)) {
      try {
        const up = await queryPublicDatabase('uniprot', gene);
        if (up.records?.[0]) {
          uniprotAnnotations.push({ ...up.records[0], epistemicTier: 'DATABASE_ANNOTATION' });
        }
      } catch {
        // Network failures degrade gracefully without blocking scientific results
      }
    }
    try {
      const q = `${topGenes.slice(0, 2).join(' ')} cell expression`;
      const pm = await queryPublicDatabase('ncbi_pubmed', q);
      for (const rec of (pm.records || []).slice(0, 4)) {
        literatureCitations.push({ ...rec, epistemicTier: 'LITERATURE_EVIDENCE' });
      }
    } catch {
      // Graceful fallback
    }
  }

  // Always include verifiable curated foundational biological references when canonical genes are top hits
  const topSet = new Set(topGenes.map((g) => g.toUpperCase()));
  if (topSet.has('ISG15') || topSet.has('IFIT1') || topSet.has('MX1') || topSet.has('STAT1')) {
    literatureCitations.push({
      pmid: '21478870',
      title: 'A diverse range of gene products are effectors of the type I interferon antiviral response.',
      journal: 'Nature',
      pubDate: '2011',
      authors: ['Schoggins JW', 'Wilson SJ', 'Panis M'],
      sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/21478870/',
      epistemicTier: 'LITERATURE_EVIDENCE',
    });
  }
  if (topSet.has('CD3D') || topSet.has('MS4A1') || topSet.has('LYZ')) {
    literatureCitations.push({
      pmid: '28091601',
      title: 'Massively parallel digital transcriptional profiling of single cells.',
      journal: 'Nature Communications',
      pubDate: '2017',
      authors: ['Zheng GX', 'Terry JM', 'Belgrader P'],
      sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/28091601/',
      epistemicTier: 'LITERATURE_EVIDENCE',
    });
  }

  return {
    externalLookupExecuted: Boolean(allowExternalLookup && process.env.UCCA_TEST_STORE !== 'memory'),
    queriedGeneSymbolsOnly: topGenes,
    uniprotAnnotations,
    literatureCitations,
  };
}
