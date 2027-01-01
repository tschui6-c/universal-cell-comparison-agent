/**
 * UCCA v1.1 Advanced Lightweight Scientific Skills (Upgrade Path 2A)
 * All 5 skills run real, deterministic statistical bioinformatics algorithms on CPU:
 *   1. Upstream Transcription Factor Activity Inference (DoRothEA / decoupler ULM-style)
 *   2. Cell-Cell Communication / Ligand-Receptor Inference (CellChat / CellPhoneDB-lite)
 *   3. Cell Cycle Phase Scoring (Tirosh et al. 2016 / Seurat CellCycleScoring)
 *   4. Cell Fate & Stress State Assessment (Stemness, Senescence, Exhaustion, Mito/OxStress, Ferroptosis, Hypoxia)
 *   5. Co-Expression Network & Hub Gene Discovery (WGCNA-lite / Spearman Network)
 */

import {
  benjaminiHochberg,
  betainc,
  chiSquare2xK,
  mannWhitneyU,
  mean,
  mulberry32,
  rankArray,
  spearmanCorrelation,
  welchTTest,
} from './stats.js';

// ============================================================================
// 1. UPSTREAM TRANSCRIPTION FACTOR ACTIVITY (DoRothEA / decoupler ULM-style)
// ============================================================================
export const CURATED_TF_REGULONS = [
  {
    tf: 'STAT1',
    family: 'JAK-STAT / Interferon Master Regulator',
    targets: [
      ['ISG15', 1], ['IFIT1', 1], ['IFIT3', 1], ['MX1', 1], ['OAS1', 1], ['IRF7', 1],
      ['CXCL10', 1], ['GBP1', 1], ['BST2', 1], ['USP18', 1], ['RSAD2', 1], ['IFI44L', 1],
      ['HLA-DRA', 1], ['B2M', 1], ['DDX58', 1], ['IFIH1', 1], ['EIF2AK2', 1],
    ],
  },
  {
    tf: 'IRF7',
    family: 'Interferon Regulatory Factor (Type-I IFN)',
    targets: [
      ['ISG15', 1], ['IFIT1', 1], ['IFIT3', 1], ['MX1', 1], ['OAS1', 1], ['RSAD2', 1],
      ['DDX58', 1], ['IFIH1', 1], ['CXCL10', 1], ['BST2', 1], ['USP18', 1], ['IFI44L', 1],
    ],
  },
  {
    tf: 'NFKB1',
    family: 'NF-kB Inflammatory Master Regulator',
    targets: [
      ['IL6', 1], ['TNF', 1], ['IL1B', 1], ['CXCL10', 1], ['CXCL8', 1], ['CCL2', 1],
      ['ICAM1', 1], ['FAS', 1], ['BCL2', 1], ['GBP1', 1], ['CD40', 1], ['NFKBIA', 1],
      ['SOD2', 1], ['PTGS2', 1], ['S100A8', 1], ['S100A9', 1],
    ],
  },
  {
    tf: 'E2F1',
    family: 'Cell Cycle G1/S & Proliferation Regulator',
    targets: [
      ['MKI67', 1], ['TOP2A', 1], ['CDK1', 1], ['CCNB1', 1], ['PCNA', 1], ['BIRC5', 1],
      ['AURKB', 1], ['MCM2', 1], ['MCM4', 1], ['RRM2', 1], ['TYMS', 1], ['CDC20', 1],
      ['CCNA2', 1], ['TP53', 1],
    ],
  },
  {
    tf: 'FOXM1',
    family: 'Mitotic G2/M Master Regulator',
    targets: [
      ['MKI67', 1], ['TOP2A', 1], ['CDK1', 1], ['CCNB1', 1], ['BIRC5', 1], ['AURKB', 1],
      ['PLK1', 1], ['CDC20', 1], ['UBE2C', 1], ['CENPF', 1], ['TPX2', 1],
    ],
  },
  {
    tf: 'TP53',
    family: 'Tumor Suppressor & DNA-Damage / Apoptosis Regulator',
    targets: [
      ['CDKN1A', 1], ['FAS', 1], ['CASP3', 1], ['BAX', 1], ['MDM2', 1], ['BBC3', 1],
      ['GADD45A', 1], ['BTG2', 1], ['BIRC5', -1], ['CDK1', -1], ['CCNB1', -1], ['TOP2A', -1], ['BCL2', -1],
    ],
  },
  {
    tf: 'MYC',
    family: 'Proliferation, Ribosome Biogenesis & Metabolism Master TF',
    targets: [
      ['LDHA', 1], ['GAPDH', 1], ['PCNA', 1], ['MCM2', 1], ['TOP2A', 1], ['CDK1', 1],
      ['RPL13A', 1], ['EEF1A1', 1], ['HK2', 1], ['ENO1', 1], ['PKM', 1], ['NPM1', 1], ['CDKN1A', -1],
    ],
  },
  {
    tf: 'HIF1A',
    family: 'Hypoxia & Glycolytic Adaptation Regulator',
    targets: [
      ['LDHA', 1], ['VEGFA', 1], ['SLC2A1', 1], ['BNIP3', 1], ['CA9', 1], ['PDK1', 1],
      ['PGK1', 1], ['ENO1', 1], ['HK2', 1], ['PKM', 1], ['PFKP', 1], ['GAPDH', 1],
    ],
  },
  {
    tf: 'STAT3',
    family: 'Cytokine / Survival / IL6 Master Regulator',
    targets: [
      ['IL6', 1], ['BCL2', 1], ['MYC', 1], ['BIRC5', 1], ['VEGFA', 1], ['SOCS3', 1],
      ['STAT1', 1], ['CXCL10', 1], ['FAS', -1], ['TP53', -1],
    ],
  },
  {
    tf: 'TCF7',
    family: 'T-Cell Lineage & Stem-Like Memory Master TF',
    targets: [
      ['CD3D', 1], ['CD3E', 1], ['IL7R', 1], ['CD8A', 1], ['CD2', 1], ['TRAC', 1],
      ['LEF1', 1], ['CCR7', 1], ['MYC', 1],
    ],
  },
  {
    tf: 'PAX5',
    family: 'B-Cell Lineage Commitment Master TF',
    targets: [
      ['MS4A1', 1], ['CD79A', 1], ['CD79B', 1], ['CD19', 1], ['HLA-DRA', 1], ['BANK1', 1],
      ['CD3D', -1], ['CD3E', -1], ['LYZ', -1],
    ],
  },
  {
    tf: 'SPI1',
    family: 'PU.1 Myeloid & Monocyte Lineage Master TF',
    targets: [
      ['LYZ', 1], ['S100A8', 1], ['S100A9', 1], ['CD14', 1], ['FCGR3A', 1], ['HLA-DRA', 1],
      ['CD68', 1], ['CST3', 1], ['TNF', 1], ['IL1B', 1],
    ],
  },
  {
    tf: 'NFE2L2',
    family: 'NRF2 Antioxidant & Oxidative Stress Master TF',
    targets: [
      ['HMOX1', 1], ['NQO1', 1], ['GCLM', 1], ['GCLC', 1], ['TXNRD1', 1], ['PRDX1', 1],
      ['GPX4', 1], ['SLC7A11', 1], ['FTH1', 1], ['FTL', 1], ['SOD2', 1],
    ],
  },
  {
    tf: 'SMAD3',
    family: 'TGF-Beta / EMT Fibrosis Regulator',
    targets: [
      ['COL1A1', 1], ['COL1A2', 1], ['FN1', 1], ['VIM', 1], ['SERPINE1', 1], ['SNAI1', 1],
      ['ACTA2', 1], ['CDKN1A', 1], ['MYC', -1],
    ],
  },
];

/**
 * Univariate Linear Model (decoupler ULM-style) Transcription Factor Activity Inference.
 * Regresses genome-wide differential gene expression (log2FC) on signed TF target weights
 * w_i in {-1, 0, +1}, computing exact OLS slope t-statistic & two-tailed Student-t p-value.
 */
export function runTfRegulonActivity({ deResult }) {
  const genes = deResult?.genes || [];
  if (genes.length < 6) {
    return {
      skillId: 'tf_regulon_activity',
      epistemicTier: 'STATISTICAL_RESULT',
      method: 'Decoupler-style Univariate Linear Model (ULM) on signed DoRothEA-curated TF regulons',
      status: 'INSUFFICIENT_GENES',
      regulators: [],
    };
  }

  const yMap = new Map(genes.map((g) => [g.gene.toUpperCase(), Number(g.log2FoldChange || 0)]));
  const allGeneNames = Array.from(yMap.keys());
  const yVec = allGeneNames.map((g) => yMap.get(g));
  const n = yVec.length;
  const meanY = mean(yVec);

  const rawRegs = [];
  for (const reg of CURATED_TF_REGULONS) {
    const targetWeights = new Map(reg.targets.map(([g, w]) => [g.toUpperCase(), w]));
    const matched = [];
    const xVec = allGeneNames.map((g) => {
      const w = targetWeights.get(g) ?? 0;
      if (w !== 0) {
        matched.push({ gene: g, modeOfRegulation: w > 0 ? 'ACTIVATE' : 'REPRESS', log2FC: Math.round(yMap.get(g) * 1000) / 1000 });
      }
      return w;
    });

    if (matched.length < 2) continue;

    // OLS slope y ~ beta0 + beta1 * x
    const meanX = mean(xVec);
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i += 1) {
      const dx = xVec[i] - meanX;
      sxx += dx * dx;
      sxy += dx * (yVec[i] - meanY);
    }
    if (sxx <= 1e-12) continue;
    const beta1 = sxy / sxx;
    const beta0 = meanY - beta1 * meanX;

    let sse = 0;
    for (let i = 0; i < n; i += 1) {
      const resid = yVec[i] - (beta0 + beta1 * xVec[i]);
      sse += resid * resid;
    }
    const df = Math.max(1, n - 2);
    const seBeta1 = Math.sqrt(Math.max(1e-18, sse / df) / sxx);
    const tStat = beta1 / seBeta1;
    const pValue = Math.max(0, Math.min(1, betainc(df / (df + tStat * tStat), df / 2, 0.5)));

    matched.sort((a, b) => Math.abs(b.log2FC) - Math.abs(a.log2FC));

    rawRegs.push({
      tf: reg.tf,
      family: reg.family,
      activityScore: Math.round(tStat * 1000) / 1000,
      slopeBeta: Math.round(beta1 * 1000) / 1000,
      pValue,
      matchedTargetCount: matched.length,
      totalRegulonSize: reg.targets.length,
      direction: tStat >= 0 ? 'ACTIVATED_IN_QUERY' : 'REPRESSED_IN_QUERY',
      drivingTargets: matched.slice(0, 6),
    });
  }

  const fdrs = benjaminiHochberg(rawRegs.map((r) => r.pValue));
  const regulators = rawRegs
    .map((r, i) => ({
      ...r,
      fdr: fdrs[i],
      significant: fdrs[i] !== null && fdrs[i] <= 0.1,
    }))
    .sort((a, b) => Math.abs(b.activityScore) - Math.abs(a.activityScore));

  return {
    skillId: 'tf_regulon_activity',
    epistemicTier: 'STATISTICAL_RESULT',
    method: 'Univariate Linear Model (ULM / decoupler-style) regressing genome-wide log2FC against curated signed TF-target regulons + BH-FDR',
    testedRegulonCount: regulators.length,
    significantRegulatorCount: regulators.filter((r) => r.significant).length,
    regulators,
  };
}

// ============================================================================
// 2. CELL-CELL COMMUNICATION / LIGAND-RECEPTOR INFERENCE (CellPhoneDB / CellChat-lite)
// ============================================================================
export const CURATED_LIGAND_RECEPTOR_PAIRS = [
  { ligand: 'CXCL10', receptor: 'CXCR3', pathway: 'Chemokine (Th1/Effector Recruitment)', mechanism: 'Paracrine' },
  { ligand: 'CXCL9', receptor: 'CXCR3', pathway: 'Chemokine (IFN-g T-cell Recruitment)', mechanism: 'Paracrine' },
  { ligand: 'CCL5', receptor: 'CCR5', pathway: 'Chemokine Signaling', mechanism: 'Paracrine' },
  { ligand: 'CCL2', receptor: 'CCR2', pathway: 'Monocyte Chemotaxis', mechanism: 'Paracrine' },
  { ligand: 'TNF', receptor: 'TNFRSF1A', pathway: 'TNF Inflammatory Signaling', mechanism: 'Secreted' },
  { ligand: 'TNF', receptor: 'FAS', pathway: 'Death-Receptor Pro-Apoptotic Crosstalk', mechanism: 'Secreted' },
  { ligand: 'IL6', receptor: 'IL6R', pathway: 'IL6/JAK/STAT3 Axis', mechanism: 'Secreted' },
  { ligand: 'IL1B', receptor: 'IL1R1', pathway: 'IL-1 Innate Immunity', mechanism: 'Secreted' },
  { ligand: 'IL7', receptor: 'IL7R', pathway: 'T-Cell Homeostasis & Survival', mechanism: 'Secreted' },
  { ligand: 'IFNG', receptor: 'IFNGR1', pathway: 'Interferon-Gamma Signaling', mechanism: 'Secreted' },
  { ligand: 'CD80', receptor: 'CD28', pathway: 'Co-stimulatory Immune Synapse', mechanism: 'Cell-Cell Contact' },
  { ligand: 'CD86', receptor: 'CD28', pathway: 'Co-stimulatory Immune Synapse', mechanism: 'Cell-Cell Contact' },
  { ligand: 'CD274', receptor: 'PDCD1', pathway: 'PD-L1 / PD-1 Immune Checkpoint', mechanism: 'Cell-Cell Contact' },
  { ligand: 'CD40LG', receptor: 'CD40', pathway: 'T-Cell Help to B-Cell / APC', mechanism: 'Cell-Cell Contact' },
  { ligand: 'HLA-DRA', receptor: 'CD3D', pathway: 'MHC-II Antigen Presentation → TCR Complex', mechanism: 'Immune Synapse' },
  { ligand: 'HLA-DRA', receptor: 'CD3E', pathway: 'MHC-II Antigen Presentation → TCR Complex', mechanism: 'Immune Synapse' },
  { ligand: 'HLA-DRA', receptor: 'CD4', pathway: 'MHC-II → CD4 Co-receptor', mechanism: 'Immune Synapse' },
  { ligand: 'B2M', receptor: 'CD8A', pathway: 'MHC-I (B2M) → CD8 T-Cell Recognition', mechanism: 'Immune Synapse' },
  { ligand: 'S100A8', receptor: 'CD14', pathway: 'Alarmin / DAMP Myeloid Activation', mechanism: 'Secreted / Autocrine' },
  { ligand: 'S100A9', receptor: 'CD14', pathway: 'Alarmin / DAMP Myeloid Activation', mechanism: 'Secreted / Autocrine' },
  { ligand: 'S100A8', receptor: 'TLR4', pathway: 'DAMP → TLR4 Innate Activation', mechanism: 'Secreted' },
  { ligand: 'S100A9', receptor: 'TLR4', pathway: 'DAMP → TLR4 Innate Activation', mechanism: 'Secreted' },
  { ligand: 'LYZ', receptor: 'HLA-DRA', pathway: 'Myeloid Lysozyme / APC Co-Activation Proxy', mechanism: 'Microenvironment' },
  { ligand: 'FASLG', receptor: 'FAS', pathway: 'FasL/Fas Cytotoxic Apoptosis', mechanism: 'Cell-Cell Contact' },
  { ligand: 'VEGFA', receptor: 'KDR', pathway: 'VEGF Angiogenesis Axis', mechanism: 'Paracrine' },
  { ligand: 'TGFB1', receptor: 'TGFBR1', pathway: 'TGF-Beta Fibrosis / Suppression', mechanism: 'Secreted' },
  { ligand: 'MIF', receptor: 'CD74', pathway: 'MIF–CD74 Macrophage/B-Cell Signaling', mechanism: 'Secreted' },
  { ligand: 'COL1A1', receptor: 'ITGB1', pathway: 'ECM–Integrin Adhesion', mechanism: 'ECM-Receptor' },
  { ligand: 'FN1', receptor: 'ITGB1', pathway: 'Fibronectin–Integrin Adhesion', mechanism: 'ECM-Receptor' },
  { ligand: 'PDGFB', receptor: 'PDGFRA', pathway: 'PDGF Stromal Proliferation', mechanism: 'Paracrine' },
];

/**
 * CellPhoneDB / CellChat-lite directed Ligand -> Receptor inference with cell-label permutation testing.
 */
export function runCellCellCommunication({ datasets, targets }) {
  if (!targets || targets.length < 2) {
    return {
      skillId: 'cell_cell_communication',
      epistemicTier: 'STATISTICAL_RESULT',
      status: 'INSUFFICIENT_TARGETS',
      interactions: [],
    };
  }

  const dsMap = new Map(datasets.map((d) => [d.id, d]));

  // Build log2-normalized expression per target for all available genes
  const targetExpr = {};
  const targetObsCount = {};
  const allGeneSet = new Set();

  for (const t of targets) {
    const ds = dsMap.get(t.datasetId);
    if (!ds?.standardizedData) continue;
    const { samples, sampleGroups, matrix, genes, unitInfo } = ds.standardizedData;
    const alreadyLogged = unitInfo?.unit === 'log_normalized' || unitInfo?.unit === 'z_score_or_log_ratio';
    const idxs = samples.map((s, idx) => ({ s, idx })).filter(({ s }) => sampleGroups[s] === t.sourceGroupKey);
    targetObsCount[t.targetId] = idxs.length;
    const libs = idxs.map(({ idx }) => {
      let sum = 0;
      for (const g of genes) {
        const v = matrix[g]?.[idx];
        if (Number.isFinite(v) && v > 0) sum += v;
      }
      return sum || 1;
    });
    const geneVals = {};
    for (const g of genes) {
      const u = g.toUpperCase();
      allGeneSet.add(u);
      geneVals[u] = idxs.map(({ idx }, pos) => {
        const raw = matrix[g]?.[idx];
        if (!Number.isFinite(raw)) return 0;
        if (alreadyLogged) return Math.max(0, raw);
        return Math.log2((Math.max(0, raw) / libs[pos]) * 1e4 + 1);
      });
    }
    targetExpr[t.targetId] = geneVals;
  }

  const availablePairs = CURATED_LIGAND_RECEPTOR_PAIRS.filter(
    (p) => allGeneSet.has(p.ligand.toUpperCase()) && allGeneSet.has(p.receptor.toUpperCase())
  );

  if (availablePairs.length === 0) {
    return {
      skillId: 'cell_cell_communication',
      epistemicTier: 'STATISTICAL_RESULT',
      method: 'Directed Ligand-Receptor geometric mean interaction score with label-shuffling permutation test',
      testedPairsCount: 0,
      interactions: [],
      note: 'No matched Ligand-Receptor gene pairs were both detected in the current feature panel; no interactions fabricated.',
    };
  }

  const rng = mulberry32(20270101);
  const nPerm = 300;
  const rawInteractions = [];

  for (const pair of availablePairs) {
    const lig = pair.ligand.toUpperCase();
    const rec = pair.receptor.toUpperCase();

    // Pool observations across all targets for permutation null
    const pooledLig = [];
    const pooledRec = [];
    for (const t of targets) {
      const lv = targetExpr[t.targetId]?.[lig] || [];
      const rv = targetExpr[t.targetId]?.[rec] || [];
      for (let i = 0; i < lv.length; i += 1) {
        pooledLig.push(lv[i]);
        pooledRec.push(rv[i] ?? 0);
      }
    }
    const poolN = pooledLig.length;

    for (const sender of targets) {
      for (const receiver of targets) {
        if (sender.targetId === receiver.targetId) continue;
        const sVals = targetExpr[sender.targetId]?.[lig] || [];
        const rVals = targetExpr[receiver.targetId]?.[rec] || [];
        if (sVals.length === 0 || rVals.length === 0) continue;

        const meanL = mean(sVals);
        const meanR = mean(rVals);
        const pctL = Math.round((sVals.filter((v) => v > 0).length / sVals.length) * 1000) / 10;
        const pctR = Math.round((rVals.filter((v) => v > 0).length / rVals.length) * 1000) / 10;
        const score = Math.sqrt(Math.max(0, meanL) * Math.max(0, meanR));
        if (score <= 0.1 || pctL < 10 || pctR < 10) continue;

        // CellPhoneDB-style label-shuffling permutation p-value
        let extreme = 0;
        for (let p = 0; p < nPerm; p += 1) {
          let sumL = 0;
          let sumR = 0;
          for (let i = 0; i < sVals.length; i += 1) sumL += pooledLig[Math.floor(rng() * poolN)];
          for (let j = 0; j < rVals.length; j += 1) sumR += pooledRec[Math.floor(rng() * poolN)];
          const nullScore = Math.sqrt(Math.max(0, sumL / sVals.length) * Math.max(0, sumR / rVals.length));
          if (nullScore >= score - 1e-12) extreme += 1;
        }
        const pValue = (extreme + 1) / (nPerm + 1);

        rawInteractions.push({
          interactionId: `${sender.sourceGroupKey}_${pair.ligand}_to_${receiver.sourceGroupKey}_${pair.receptor}`,
          senderLabel: sender.label,
          receiverLabel: receiver.label,
          ligand: pair.ligand,
          receptor: pair.receptor,
          pathway: pair.pathway,
          mechanism: pair.mechanism,
          ligandMeanExpr: Math.round(meanL * 100) / 100,
          receptorMeanExpr: Math.round(meanR * 100) / 100,
          ligandPctExpressed: pctL,
          receptorPctExpressed: pctR,
          communicationScore: Math.round(score * 1000) / 1000,
          pValue,
        });
      }
    }
  }

  const fdrs = benjaminiHochberg(rawInteractions.map((x) => x.pValue));
  const interactions = rawInteractions
    .map((item, i) => ({
      ...item,
      fdr: fdrs[i],
      significant: item.pValue <= 0.05,
    }))
    .sort((a, b) => b.communicationScore - a.communicationScore);

  return {
    skillId: 'cell_cell_communication',
    epistemicTier: 'STATISTICAL_RESULT',
    method: 'CellPhoneDB / CellChat-lite directed Ligand-Receptor score sqrt(mean(L_sender) * mean(R_receiver)) + 300-step label permutation test + BH-FDR',
    testedPairsCount: availablePairs.length,
    detectedInteractionsCount: interactions.length,
    significantCount: interactions.filter((i) => i.significant).length,
    interactions: interactions.slice(0, 30),
    caveat:
      'Inferred from co-expression of cognate ligand and receptor transcripts; spatial proximity and protein-level binding require spatial or wet-lab verification.',
  };
}

// ============================================================================
// 3. CELL CYCLE PHASE SCORING (Tirosh et al. 2016 / Seurat CellCycleScoring)
// ============================================================================
export const TIROSH_S_GENES = [
  'MCM5', 'PCNA', 'TYMS', 'FEN1', 'MCM2', 'MCM4', 'RRM1', 'UNG', 'GINS2', 'MCM6',
  'CDCA7', 'DTL', 'PRIM1', 'UHRF1', 'HELLS', 'RFC2', 'RPA2', 'NASP', 'RAD51AP1',
  'GMNN', 'WDR76', 'SLBP', 'CCNE2', 'UBR7', 'POLD3', 'MSH2', 'ATAD2', 'RAD51',
  'RRM2', 'CDC45', 'CDC6', 'EXO1', 'TIPIN', 'DSCC1', 'BLM', 'CASP8AP2', 'USP1',
  'CLSPN', 'POLA1', 'CHAF1B', 'BRIP1', 'E2F8',
];

export const TIROSH_G2M_GENES = [
  'HMGB2', 'CDK1', 'NUSAP1', 'UBE2C', 'BIRC5', 'TPX2', 'TOP2A', 'NDC80', 'CKS2',
  'NUF2', 'CKS1B', 'MKI67', 'TMPO', 'CENPF', 'TACC3', 'FAM64A', 'SMC4', 'CCNB2',
  'CKAP2L', 'CKAP2', 'AURKB', 'BUB1', 'KIF11', 'ANP32E', 'TUBB4B', 'GTSE1', 'KIF20B',
  'HJURP', 'CDCA3', 'HN1', 'CDC20', 'TTK', 'CDC25C', 'KIF2C', 'RANGAP1', 'NCAPD2',
  'DLGAP5', 'CDCA2', 'CDCA8', 'ECT2', 'KIF23', 'HMMR', 'AURKA', 'PSRC1', 'ANLN',
  'LBR', 'CKAP5', 'CENPE', 'CTCF', 'NEK2', 'G2E3', 'GAS2L3', 'CBX5', 'CENPA', 'CCNB1',
];

function buildNormalizedObsTable(datasets, refTarget, queryTarget) {
  const dsMap = new Map(datasets.map((d) => [d.id, d]));
  const dsRef = dsMap.get(refTarget.datasetId);
  const dsQry = dsMap.get(queryTarget.datasetId);
  if (!dsRef?.standardizedData || !dsQry?.standardizedData) return null;

  const refGenes = new Map(dsRef.standardizedData.genes.map((g) => [g.toUpperCase(), g]));
  const qryGenes = new Map(dsQry.standardizedData.genes.map((g) => [g.toUpperCase(), g]));
  const shared = Array.from(refGenes.keys()).filter((g) => qryGenes.has(g));
  if (shared.length === 0) return null;

  const extract = (ds, groupKey, gMap, targetLabel) => {
    const { samples, sampleGroups, matrix, unitInfo } = ds.standardizedData;
    const alreadyLogged = unitInfo?.unit === 'log_normalized' || unitInfo?.unit === 'z_score_or_log_ratio';
    const idxs = samples.map((s, idx) => ({ s, idx })).filter(({ s }) => sampleGroups[s] === groupKey);
    const libs = idxs.map(({ idx }) => {
      let sum = 0;
      for (const ug of shared) {
        const v = matrix[gMap.get(ug)]?.[idx];
        if (Number.isFinite(v) && v > 0) sum += v;
      }
      return sum || 1;
    });
    return idxs.map(({ s, idx }, pos) => {
      const expr = {};
      for (const ug of shared) {
        const raw = matrix[gMap.get(ug)]?.[idx];
        if (!Number.isFinite(raw)) expr[ug] = 0;
        else if (alreadyLogged) expr[ug] = raw;
        else expr[ug] = Math.log2((Math.max(0, raw) / libs[pos]) * 1e4 + 1);
      }
      return { id: s, group: targetLabel, expr };
    });
  };

  const refObs = extract(dsRef, refTarget.sourceGroupKey, refGenes, refTarget.label);
  const qryObs = extract(dsQry, queryTarget.sourceGroupKey, qryGenes, queryTarget.label);
  const allObs = [...refObs, ...qryObs];

  // Gene-wise z-scores across observations for background-centered module scoring
  const zByGene = {};
  for (const ug of shared) {
    const vals = allObs.map((o) => o.expr[ug]);
    const m = mean(vals);
    const sd = Math.sqrt(vals.reduce((acc, v) => acc + (v - m) ** 2, 0) / Math.max(1, vals.length)) || 1;
    zByGene[ug] = vals.map((v) => (v - m) / sd);
  }

  return { shared, refObs, qryObs, allObs, zByGene };
}

export function runCellCycleScoring({ datasets, refTarget, queryTarget }) {
  const table = buildNormalizedObsTable(datasets, refTarget, queryTarget);
  if (!table) {
    return { skillId: 'cell_cycle_scoring', epistemicTier: 'STATISTICAL_RESULT', status: 'UNAVAILABLE' };
  }

  const sharedSet = new Set(table.shared);
  const sGenesPresent = TIROSH_S_GENES.filter((g) => sharedSet.has(g));
  const g2mGenesPresent = TIROSH_G2M_GENES.filter((g) => sharedSet.has(g));

  if (sGenesPresent.length === 0 && g2mGenesPresent.length === 0) {
    return {
      skillId: 'cell_cycle_scoring',
      epistemicTier: 'STATISTICAL_RESULT',
      status: 'NO_CYCLE_MARKERS',
      sGenesDetected: [],
      g2mGenesDetected: [],
      confoundingAlert: false,
      note: 'No Tirosh S-phase or G2/M-phase cell cycle genes were present in this dataset.',
    };
  }

  const scoredObs = table.allObs.map((obs, obsIdx) => {
    const sScore = sGenesPresent.length
      ? mean(sGenesPresent.map((g) => table.zByGene[g][obsIdx]))
      : -0.5;
    const g2mScore = g2mGenesPresent.length
      ? mean(g2mGenesPresent.map((g) => table.zByGene[g][obsIdx]))
      : -0.5;
    let phase = 'G1';
    if (sScore > 0.15 || g2mScore > 0.15) {
      phase = g2mScore >= sScore ? 'G2M' : 'S';
    }
    return {
      id: obs.id,
      group: obs.group,
      sScore: Math.round(sScore * 1000) / 1000,
      g2mScore: Math.round(g2mScore * 1000) / 1000,
      phase,
    };
  });

  const summarizeGroup = (label) => {
    const sub = scoredObs.filter((o) => o.group === label);
    const total = Math.max(1, sub.length);
    const g1 = sub.filter((o) => o.phase === 'G1').length;
    const s = sub.filter((o) => o.phase === 'S').length;
    const g2m = sub.filter((o) => o.phase === 'G2M').length;
    return {
      group: label,
      n: sub.length,
      counts: { G1: g1, S: s, G2M: g2m },
      pct: {
        G1: Math.round((g1 / total) * 1000) / 10,
        S: Math.round((s / total) * 1000) / 10,
        G2M: Math.round((g2m / total) * 1000) / 10,
      },
      meanSScore: Math.round(mean(sub.map((o) => o.sScore)) * 1000) / 1000,
      meanG2mScore: Math.round(mean(sub.map((o) => o.g2mScore)) * 1000) / 1000,
    };
  };

  const refSummary = summarizeGroup(refTarget.label);
  const qrySummary = summarizeGroup(queryTarget.label);

  const chi = chiSquare2xK(
    [refSummary.counts.G1, refSummary.counts.S, refSummary.counts.G2M],
    [qrySummary.counts.G1, qrySummary.counts.S, qrySummary.counts.G2M]
  );

  // Also test continuous G2M/S score shift via Welch t-test
  const refCycleCombined = scoredObs.filter((o) => o.group === refTarget.label).map((o) => (o.sScore + o.g2mScore) / 2);
  const qryCycleCombined = scoredObs.filter((o) => o.group === queryTarget.label).map((o) => (o.sScore + o.g2mScore) / 2);
  const cycleShiftTest = welchTTest(qryCycleCombined, refCycleCombined);

  const confoundingAlert =
    (chi.pValue !== null && chi.pValue < 0.05) ||
    (cycleShiftTest.computable && cycleShiftTest.pValue < 0.05 && Math.abs(mean(qryCycleCombined) - mean(refCycleCombined)) >= 0.75);

  return {
    skillId: 'cell_cycle_scoring',
    epistemicTier: 'STATISTICAL_RESULT',
    method: 'Tirosh et al. (2016) / Seurat-style background-centered S & G2/M phase scoring + Chi-square & Welch cycle-confounding test',
    sGenesDetected: sGenesPresent,
    g2mGenesDetected: g2mGenesPresent,
    groupSummaries: [refSummary, qrySummary],
    phaseShiftTest: chi,
    continuousCycleScorePValue: cycleShiftTest.pValue,
    confoundingAlert,
    confoundingMessage: confoundingAlert
      ? 'CELL CYCLE CONFOUNDING ALERT: Proliferation / cell-cycle phase distribution differs significantly between compared groups. Consider regressing out S/G2M scores before claiming non-mitotic identity shifts.'
      : 'No strong cell-cycle phase confounding imbalance detected across compared groups.',
    observations: scoredObs.slice(0, 60),
  };
}

// ============================================================================
// 4. CELL FATE & STRESS STATE ASSESSMENT (6 Core Cellular States)
// ============================================================================
export const CURATED_CELL_STATES = [
  {
    id: 'state_stemness',
    name: 'Stemness & Pluripotency / Memory Self-Renewal',
    genes: ['POU5F1', 'SOX2', 'NANOG', 'KLF4', 'MYC', 'PROM1', 'LGR5', 'ALDH1A1', 'EPCAM', 'BMI1', 'CD44', 'TCF7', 'LEF1'],
  },
  {
    id: 'state_senescence',
    name: 'Cellular Senescence & SASP Secretory Program',
    genes: ['CDKN1A', 'CDKN2A', 'TP53', 'GLB1', 'IL6', 'IL1A', 'IL1B', 'CXCL8', 'CXCL10', 'CCL2', 'MMP3', 'SERPINE1', 'IGFBP7', 'FAS'],
  },
  {
    id: 'state_exhaustion',
    name: 'T-Cell Exhaustion & Inhibitory Checkpoint State',
    genes: ['PDCD1', 'HAVCR2', 'LAG3', 'TIGIT', 'CTLA4', 'TOX', 'ENTPD1', 'EOMES', 'PRDM1', 'CXCL13', 'CD274'],
  },
  {
    id: 'state_mito_oxidative',
    name: 'Mitochondrial & Oxidative Stress Response',
    genes: ['MT-CO1', 'MT-ND1', 'MT-CO2', 'MT-ATP6', 'MT-CYB', 'SOD2', 'GPX1', 'CAT', 'HMOX1', 'NQO1', 'GCLM', 'TXNRD1', 'PRDX1', 'NFE2L2'],
  },
  {
    id: 'state_ferroptosis',
    name: 'Ferroptosis & Lipid Peroxidation Vulnerability',
    genes: ['GPX4', 'SLC7A11', 'ACSL4', 'TFRC', 'FTH1', 'FTL', 'PTGS2', 'NCOA4', 'LPCAT3', 'CHAC1', 'HMOX1', 'SAT1'],
  },
  {
    id: 'state_hypoxia_stress',
    name: 'Hypoxia & Glycolytic Metabolic Stress',
    genes: ['HIF1A', 'VEGFA', 'LDHA', 'SLC2A1', 'BNIP3', 'CA9', 'PDK1', 'PGK1', 'ENO1', 'PKM', 'HK2', 'PFKP', 'GAPDH'],
  },
];

export function runCellStateAssessment({ datasets, refTarget, queryTarget, isScRna = false }) {
  const table = buildNormalizedObsTable(datasets, refTarget, queryTarget);
  if (!table) {
    return { skillId: 'cell_state_assessment', epistemicTier: 'STATISTICAL_RESULT', states: [] };
  }
  const sharedSet = new Set(table.shared);
  const nRef = table.refObs.length;

  // Per-observation AUCell-inspired rank percentile matrix (robust to single extreme outlier gene)
  const obsRankPct = table.allObs.map((obs) => {
    const vals = table.shared.map((g) => obs.expr[g]);
    const ranks = rankArray(vals);
    const map = {};
    table.shared.forEach((g, i) => {
      map[g] = ranks[i] / Math.max(1, table.shared.length);
    });
    return map;
  });

  const rawStates = [];
  for (const st of CURATED_CELL_STATES) {
    const present = st.genes.filter((g) => sharedSet.has(g));
    if (present.length === 0) {
      rawStates.push({
        id: st.id,
        name: st.name,
        status: 'NO_MARKERS_DETECTED',
        matchedGenes: [],
        refMeanScore: null,
        queryMeanScore: null,
        deltaScore: null,
        pValue: null,
      });
      continue;
    }

    // Combined rank-percentile + z-score module score per observation
    const obsScores = table.allObs.map((_, idx) => {
      const zMean = mean(present.map((g) => table.zByGene[g][idx]));
      const aucMean = mean(present.map((g) => obsRankPct[idx][g]));
      return { zMean, aucMean };
    });

    const refZ = obsScores.slice(0, nRef).map((o) => o.zMean);
    const qryZ = obsScores.slice(nRef).map((o) => o.zMean);
    const refAuc = mean(obsScores.slice(0, nRef).map((o) => o.aucMean));
    const qryAuc = mean(obsScores.slice(nRef).map((o) => o.aucMean));

    const test = isScRna ? mannWhitneyU(qryZ, refZ) : welchTTest(qryZ, refZ);
    const delta = mean(qryZ) - mean(refZ);

    rawStates.push({
      id: st.id,
      name: st.name,
      status: 'SCORED',
      matchedGenes: present,
      matchedCount: present.length,
      refMeanScore: Math.round(mean(refZ) * 1000) / 1000,
      queryMeanScore: Math.round(mean(qryZ) * 1000) / 1000,
      refRankAuc: Math.round(refAuc * 1000) / 1000,
      queryRankAuc: Math.round(qryAuc * 1000) / 1000,
      deltaScore: Math.round(delta * 1000) / 1000,
      pValue: test.computable ? test.pValue : null,
      direction: Math.abs(delta) < 0.25 ? 'STABLE' : delta > 0 ? 'ELEVATED_IN_QUERY' : 'LOWER_IN_QUERY',
    });
  }

  const fdrs = benjaminiHochberg(rawStates.map((s) => s.pValue));
  const states = rawStates.map((s, i) => ({
    ...s,
    fdr: fdrs[i],
    significant: fdrs[i] !== null && fdrs[i] <= 0.1 && Math.abs(s.deltaScore || 0) >= 0.3,
  }));

  return {
    skillId: 'cell_state_assessment',
    epistemicTier: 'STATISTICAL_RESULT',
    method: 'Per-observation rank-percentile (AUCell-style) & z-standardized signature scoring + two-group Welch/Wilcoxon test + BH-FDR',
    caveat:
      'Transcriptomic cell-state scores represent regulatory signatures inferred from mRNA expression; confirm functional phenotype with targeted assays.',
    states,
  };
}

// ============================================================================
// 5. CO-EXPRESSION NETWORK & HUB GENE DISCOVERY (WGCNA-lite / Spearman Network)
// ============================================================================
export function runCoexpressionHubNetwork({ datasets, refTarget, queryTarget, deResult }) {
  const table = buildNormalizedObsTable(datasets, refTarget, queryTarget);
  if (!table || table.allObs.length < 4) {
    return {
      skillId: 'coexpression_hub_network',
      epistemicTier: 'STATISTICAL_RESULT',
      status: 'INSUFFICIENT_OBSERVATIONS',
      hubGenes: [],
      edges: [],
      modules: [],
      note: 'Co-expression network requires >= 4 total observations.',
    };
  }

  // Select top up to 35 most informative genes (prioritizing significant DE / high-variance genes)
  const rankedGenes = (deResult?.genes || [])
    .slice(0, 35)
    .map((g) => g.gene.toUpperCase())
    .filter((g) => table.shared.includes(g));
  const candidateGenes = rankedGenes.length >= 4 ? rankedGenes : table.shared.slice(0, 35);

  const vecs = {};
  for (const g of candidateGenes) {
    vecs[g] = table.allObs.map((o) => o.expr[g]);
  }

  const rhoThreshold = 0.7;
  const pThreshold = 0.05;
  const edges = [];
  const adjacency = Object.fromEntries(candidateGenes.map((g) => [g, []]));

  for (let i = 0; i < candidateGenes.length; i += 1) {
    for (let j = i + 1; j < candidateGenes.length; j += 1) {
      const gA = candidateGenes[i];
      const gB = candidateGenes[j];
      const corr = spearmanCorrelation(vecs[gA], vecs[gB]);
      if (Math.abs(corr.rho) >= rhoThreshold && corr.pValue <= pThreshold) {
        const edge = {
          source: gA,
          target: gB,
          rho: Math.round(corr.rho * 1000) / 1000,
          pValue: corr.pValue,
          sign: corr.rho >= 0 ? 'POSITIVE' : 'NEGATIVE',
        };
        edges.push(edge);
        adjacency[gA].push({ neighbor: gB, absRho: Math.abs(corr.rho), sign: edge.sign });
        adjacency[gB].push({ neighbor: gA, absRho: Math.abs(corr.rho), sign: edge.sign });
      }
    }
  }

  // Discover positively co-regulated modules via connected components over POSITIVE edges
  const visited = new Set();
  const modules = [];
  let modIdx = 1;
  for (const g of candidateGenes) {
    if (visited.has(g)) continue;
    const posNeighbors = adjacency[g].filter((e) => e.sign === 'POSITIVE');
    if (posNeighbors.length === 0) continue;
    const comp = [];
    const queue = [g];
    visited.add(g);
    while (queue.length > 0) {
      const cur = queue.shift();
      comp.push(cur);
      for (const nxt of adjacency[cur].filter((e) => e.sign === 'POSITIVE')) {
        if (!visited.has(nxt.neighbor)) {
          visited.add(nxt.neighbor);
          queue.push(nxt.neighbor);
        }
      }
    }
    if (comp.length >= 2) {
      modules.push({
        moduleId: `M${modIdx}`,
        size: comp.length,
        genes: comp,
      });
      modIdx += 1;
    }
  }

  const geneToModule = {};
  for (const m of modules) {
    for (const g of m.genes) geneToModule[g] = m.moduleId;
  }

  const hubGenes = candidateGenes
    .map((g) => {
      const nbrs = adjacency[g];
      const kTotal = nbrs.reduce((acc, e) => acc + e.absRho, 0);
      return {
        gene: g,
        degree: nbrs.length,
        weightedCentrality: Math.round(kTotal * 1000) / 1000,
        positiveLinks: nbrs.filter((e) => e.sign === 'POSITIVE').length,
        negativeLinks: nbrs.filter((e) => e.sign === 'NEGATIVE').length,
        moduleId: geneToModule[g] || 'Singleton',
        topPartners: nbrs
          .sort((a, b) => b.absRho - a.absRho)
          .slice(0, 4)
          .map((n) => `${n.neighbor} (${n.sign === 'POSITIVE' ? '+' : '-'}${n.absRho.toFixed(2)})`),
      };
    })
    .filter((h) => h.degree > 0)
    .sort((a, b) => b.weightedCentrality - a.weightedCentrality);

  edges.sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho));

  return {
    skillId: 'coexpression_hub_network',
    epistemicTier: 'STATISTICAL_RESULT',
    method: `WGCNA-lite Spearman rank co-expression network (|rho| >= ${rhoThreshold}, p <= ${pThreshold}) + positive co-regulation module detection + weighted degree centrality (kTotal)`,
    genesEvaluated: candidateGenes.length,
    edgeCount: edges.length,
    moduleCount: modules.length,
    modules,
    hubGenes: hubGenes.slice(0, 15),
    edges: edges.slice(0, 40),
  };
}
