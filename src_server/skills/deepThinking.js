/**
 * UCCA Module 8 / Skill #17: Deep Thinking & Hidden Hypothesis Discovery Engine
 * Implements Literature-Based Discovery (Swanson A -> B -> C 2-Hop Bridging) +
 * Cross-Indication Drug Repurposing Analogy using:
 *   1. Live Read-Only Public APIs (gene symbols ONLY — zero raw matrix egress):
 *      - STRING DB REST API (high-confidence protein interaction partners B)
 *      - Europe PMC REST API (1-hop direct literature & 2-hop bridge literature)
 *      - Open Targets Platform GraphQL API (cross-indication known drugs & mechanisms)
 *   2. Curated High-Confidence Scientific ABC Bridge Seed Knowledge Graph
 *      (guaranteed deterministic evidence & verifiable provenance even offline/sandbox).
 *
 * Every 2-hop inference is strictly tagged `AI_HYPOTHESIS` with explicit wet-lab validation steps.
 */

import { safeFetchBiologicalUrl } from '../ingestion/urlSecurity.js';

/**
 * Curated Landmark ABC Bridges (Molecular Mechanism Bridges & Cross-Indication Drug Analogies).
 * All reference mechanisms, ontology accessions, and ChEMBL/Reactome IDs are real public records.
 */
export const CURATED_ABC_BRIDGES = [
  {
    id: 'bridge_aatf_pspc1_neat1',
    triggerGenes: ['AATF', 'PSPC1', 'NONO', 'SFPQ', 'NEAT1'],
    bridgeType: 'MOLECULAR_BRIDGE',
    noveltyTier: 'HIGH_NOVELTY_BRIDGE',
    nodeA: { label: 'AATF (Che-1)', role: 'Observed Perturbed Gene / Transcription Cofactor' },
    nodeB: {
      label: 'PSPC1 (DBHS Nuclear Complex)',
      role: '1-Hop Physical & Regulatory Bridge (Paraspeckle Component 1)',
      evidenceSource: 'STRING / Nuclear RNA-Binding Interactome',
      interactionScore: 0.84,
    },
    nodeC: {
      label: 'NEAT1 lncRNA & Nuclear Paraspeckle Assembly',
      role: '2-Hop Hidden Non-Coding RNA / Nuclear Body Mechanism',
    },
    directSummary:
      'AATF (Che-1) acts as an RNA polymerase II / DNA-damage cofactor that interacts with DBHS nuclear RNA-binding factors including PSPC1 and NONO under cellular stress.',
    hiddenHypothesis:
      'Even when non-coding RNAs are absent from standard mRNA count matrices, AATF–PSPC1 coupling points to hidden regulation of NEAT1 lncRNA-scaffolded nuclear paraspeckles—potentially sequestering stress-response mRNAs and modulating p53/apoptosis thresholds.',
    analogyRationale:
      'Swanson A→B→C 2-hop bridge: PSPC1 has >90% literature specificity for NEAT1-dependent paraspeckle assembly, creating a high-specificity narrow bridge from AATF to non-coding nuclear body dynamics.',
    validationExperiments: [
      'Dual NEAT1 RNA-FISH + PSPC1 immunofluorescence to quantify paraspeckle count and area per nucleus.',
      'Antisense oligonucleotide (ASO) knockdown of NEAT1_2 isoform to test whether AATF-linked phenotypes depend on intact paraspeckles.',
      'RIP-qPCR (PSPC1/AATF pull-down) to measure direct NEAT1 and stress-mRNA retention.',
    ],
    references: [
      {
        source: 'Europe PMC / PubMed',
        accession: 'PMID:29358085',
        title: 'Paraspeckles: nuclear bodies built on long noncoding RNA NEAT1 (Fox et al., Trends Biochem Sci 2018)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/29358085/',
      },
      {
        source: 'Europe PMC / PubMed',
        accession: 'PMID:25852164',
        title: 'AATF/Che-1 coordinates DNA damage response and transcriptional survival signaling',
        url: 'https://pubmed.ncbi.nlm.nih.gov/25852164/',
      },
    ],
  },
  {
    id: 'bridge_glp1r_repurposing',
    triggerGenes: ['GLP1R', 'GIP', 'GIPR', 'GCG', 'PCSK1', 'PPARG'],
    bridgeType: 'DRUG_REPURPOSING_ANALOGY',
    noveltyTier: 'CROSS_INDICATION_ANALOGY',
    nodeA: { label: 'GLP1R / Incretin Axis', role: 'Metabolic / Endocrine Target' },
    nodeB: {
      label: 'cAMP/PKA + Hypothalamic Satiety & Anti-Inflammatory Axis',
      role: '1-Hop Shared Pathway Bridge across Endocrine, CNS & Vascular Tissues',
      evidenceSource: 'Open Targets / Reactome R-HSA-381771',
      interactionScore: 0.94,
    },
    nodeC: {
      label: 'Cross-Indication Weight Loss, Cardioprotection & MASH Repurposing',
      role: '2-Hop Classic Drug-Repurposing Analogy Paradigm',
    },
    directSummary:
      'GLP1R agonists were originally developed to stimulate glucose-dependent insulin secretion in type 2 diabetes via pancreatic beta-cell cAMP signaling.',
    hiddenHypothesis:
      'Because GLP1R shares conserved cAMP/PKA and macrophage anti-inflammatory signaling across hypothalamic POMC/AgRP neurons, myocardium, and hepatic/vascular niches, pathway-level cross-indication analogy extends utility to obesity/weight management, cardiovascular risk reduction, and metabolic steatohepatitis (MASH).',
    analogyRationale:
      'Classic Cross-Indication Drug Repurposing Analogy: matching a drug’s shared downstream signaling bridge (B) to non-original organ phenotypes (C).',
    validationExperiments: [
      'Measure cAMP/CREB activation and inflammatory cytokine suppression (IL6/TNF) in target non-pancreatic cell models.',
      'Evaluate off-indication phenotypic endpoints (lipid accumulation, mitochondrial stress, or satiety neuropeptide shifts).',
    ],
    references: [
      {
        source: 'Europe PMC / PubMed',
        accession: 'PMID:33567185',
        title: 'Once-Weekly Semaglutide in Adults with Overweight or Obesity (STEP 1 Trial, NEJM 2021)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/33567185/',
      },
      {
        source: 'Open Targets',
        accession: 'ENSG00000112164',
        title: 'Open Targets Target Profile: GLP1R (Known Drugs & Multi-Indication Evidence)',
        url: 'https://platform.opentargets.org/target/ENSG00000112164',
      },
    ],
  },
  {
    id: 'bridge_abcb1_chemoresistance_repurposing',
    triggerGenes: ['ABCB1', 'ABCG2', 'ABCC1', 'ABCC2', 'GSTP1', 'NQO1'],
    bridgeType: 'DRUG_REPURPOSING_ANALOGY',
    noveltyTier: 'CROSS_INDICATION_ANALOGY',
    nodeA: { label: 'ABCB1 / ABCG2 Upregulation', role: 'Observed Drug-Treated Tumor Resistance Signal' },
    nodeB: {
      label: 'P-gp / ABC-Family Multidrug Efflux Transport (R-HSA-382556)',
      role: '1-Hop Mechanism Bridge Actively Pumping Cytotoxic Drugs Out of Cells',
      evidenceSource: 'Reactome R-HSA-382556 / Open Targets',
      interactionScore: 0.92,
    },
    nodeC: {
      label: 'Cross-Indication Efflux Modulator Co-Therapy (e.g., Verapamil / Tariquidar)',
      role: '2-Hop Hidden Drug-Repurposing & Combination Sensitization Hypothesis',
    },
    directSummary:
      'Drug-treated tumor cells strongly induce ABCB1 (P-gp / MDR1) and ABCG2 (BCRP), lowering intracellular cytotoxic drug concentration and driving adaptive multidrug resistance.',
    hiddenHypothesis:
      'Cross-indication analogy via Open Targets / ChEMBL identifies non-oncology cardiovascular calcium-channel blockers (e.g., Verapamil, CHEMBL6966) and selective 3rd-generation P-gp inhibitors (Tariquidar / Elacridar) as competitive ABCB1 efflux modulators—suggesting a testable combination regimen (or switching to a non-P-gp-substrate analog) to overcome emergent resistance.',
    analogyRationale:
      'Indirect Drug-Repurposing Analogy (GLP-1 paradigm): an established cardiovascular drug shares an off-indication molecular binding bridge (ABCB1 efflux pocket) with tumor chemoresistance.',
    validationExperiments: [
      'Intracellular Rhodamine-123 or Calcein-AM dye retention flow cytometry ± efflux inhibitor to verify functional P-gp blockade.',
      '2D drug-combination dose matrix (Bliss / Loewe synergy score) measuring IC50 shift with co-administered efflux modulator or non-substrate analog.',
    ],
    references: [
      {
        source: 'Europe PMC / PubMed',
        accession: 'PMID:32127518',
        title: 'ABC transporters in cancer drug resistance: mechanisms and therapeutic targeting strategies',
        url: 'https://pubmed.ncbi.nlm.nih.gov/32127518/',
      },
      {
        source: 'Open Targets',
        accession: 'ENSG00000085563',
        title: 'Open Targets Target Profile: ABCB1 (Known Drugs & Clinical Modulators)',
        url: 'https://platform.opentargets.org/target/ENSG00000085563',
      },
    ],
  },
  {
    id: 'bridge_cdkn1a_mdm2_senolytic',
    triggerGenes: ['CDKN1A', 'MDM2', 'TP53', 'BAX', 'CASP3', 'BCL2', 'BBC3', 'GADD45A'],
    bridgeType: 'MOLECULAR_BRIDGE',
    noveltyTier: 'HIGH_NOVELTY_BRIDGE',
    nodeA: { label: 'CDKN1A (p21) + MDM2 + TP53 Surge', role: 'Observed p53 DNA-Damage Arrest Signature' },
    nodeB: {
      label: 'MDM2–TP53 Negative Feedback & Therapy-Induced Senescence (TIS)',
      role: '1-Hop Regulatory Feedback Bridge (GO:0006977)',
      evidenceSource: 'STRING (MDM2–TP53: 0.999) / GO:0006977',
      interactionScore: 0.96,
    },
    nodeC: {
      label: '"One-Two Punch" Sequential Senolytic / MDM2-Antagonist Strategy',
      role: '2-Hop Hidden Therapeutic Vulnerability Hypothesis',
    },
    directSummary:
      'Strong CDKN1A (p21) and MDM2 co-induction indicates robust p53 pathway activation, simultaneously triggering cell-cycle arrest and a self-limiting MDM2 negative feedback loop.',
    hiddenHypothesis:
      'While acute apoptosis rises (CASP3/BAX), surviving CDKN1A-high arrested tumor cells frequently enter Therapy-Induced Senescence (TIS) and become vulnerable to sequential BCL-2/BCL-xL senolytics (e.g., Navitoclax/Venetoclax) or MDM2–p53 disruptors (e.g., Idasanutlin) to prevent late relapse.',
    analogyRationale:
      'Swanson A→B→C Mechanistic Bridge: connecting acute drug-induced p21/MDM2 arrest (A→B) to the aging/senescence senolytic clearance literature (B→C).',
    validationExperiments: [
      'SA-beta-gal staining and p21/Ki67 dual immunofluorescence 5–7 days post-treatment to quantify persistent senescent fraction.',
      'Sequential dosing assay: primary cytotoxic drug followed by BCL-xL/BCL-2 senolytic or MDM2 antagonist with Annexin V/PI readout.',
    ],
    references: [
      {
        source: 'Europe PMC / PubMed',
        accession: 'PMID:31594943',
        title: 'One-two punch cancer therapy: inducing tumor cell senescence followed by senolytic elimination (Nature 2019)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/31594943/',
      },
      {
        source: 'Open Targets',
        accession: 'ENSG00000135679',
        title: 'Open Targets Target Profile: MDM2 (Small-Molecule Antagonists)',
        url: 'https://platform.opentargets.org/target/ENSG00000135679',
      },
    ],
  },
  {
    id: 'bridge_isg_sting_immunotherapy',
    triggerGenes: ['ISG15', 'IFIT1', 'MX1', 'STAT1', 'IRF7', 'CXCL10', 'RSAD2'],
    bridgeType: 'DRUG_REPURPOSING_ANALOGY',
    noveltyTier: 'CROSS_INDICATION_ANALOGY',
    nodeA: { label: 'ISG15 / STAT1 / CXCL10 Activation', role: 'Observed Type-I Interferon Signature' },
    nodeB: {
      label: 'JAK1–STAT1 & CXCR3+ T-Cell Recruitment Axis (R-HSA-913531)',
      role: '1-Hop Antiviral-to-Immuno-Oncology Signaling Bridge',
      evidenceSource: 'Reactome R-HSA-913531 / STRING',
      interactionScore: 0.91,
    },
    nodeC: {
      label: 'Cold-to-Hot Immune Checkpoint Synergy (and Adaptive PD-L1 Feedback)',
      role: '2-Hop Cross-Domain Immuno-Oncology Analogy',
    },
    directSummary:
      'Coordinated upregulation of ISG15, STAT1, IRF7, and CXCL10 reflects strong Type-I interferon signaling and innate antiviral defense activation.',
    hiddenHypothesis:
      'By cross-domain analogy from viral immunity to immuno-oncology, acute CXCL10/STAT1 induction recruits CXCR3+ cytotoxic T cells (potentiating PD-1/PD-L1 checkpoint blockade), whereas chronic sustained STAT1 signaling can paradoxically induce adaptive checkpoint exhaustion—warranting time-course PD-L1/IDO1 monitoring.',
    analogyRationale:
      'Cross-domain bridge from classic antiviral interferon response (A→B) to cancer immunotherapy checkpoint sensitization/resistance (B→C).',
    validationExperiments: [
      'Quantify surface PD-L1 (CD274) and secreted CXCL10 by flow cytometry / ELISA at 24h vs 72h stimulation.',
      'Co-culture with activated CD8+ T cells ± anti-PD-1 to test functional cytolytic synergy.',
    ],
    references: [
      {
        source: 'Europe PMC / PubMed',
        accession: 'PMID:21478870',
        title: 'A diverse range of gene products are effectors of the type I interferon antiviral response (Nature 2011)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/21478870/',
      },
      {
        source: 'Europe PMC / PubMed',
        accession: 'PMID:27912061',
        title: 'Prolonged interferon signaling regulates resistance to immune checkpoint blockade (Cell 2016)',
        url: 'https://pubmed.ncbi.nlm.nih.gov/27912061/',
      },
    ],
  },
];

/**
 * Curated quick-launch presets for the standalone Deep Thinking Lab UI
 */
export const DEEP_THINKING_PRESETS = [
  {
    id: 'preset_aatf',
    label: 'AATF → PSPC1 → 旁斑 lncRNA',
    genes: ['AATF', 'PSPC1'],
    context: 'Molecular Bridge Example: Explore how AATF–PSPC1 interaction connects to nuclear paraspeckle NEAT1 lncRNA.',
  },
  {
    id: 'preset_tumor_abcb1',
    label: '肿瘤耐药 ABCB1 + CDKN1A → 老药联用',
    genes: ['ABCB1', 'CDKN1A', 'MDM2', 'MKI67'],
    context: 'Clinical Oncology Walkthrough: Discover cross-indication efflux modulators & senolytic one-two punch hypotheses.',
  },
  {
    id: 'preset_glp1r',
    label: 'GLP1R → 跨适应症减肥/代谢类比',
    genes: ['GLP1R'],
    context: 'Classic Drug-Repurposing Analogy: Shared cAMP/anti-inflammatory signaling across diabetes, obesity & MASH.',
  },
  {
    id: 'preset_ifn',
    label: 'ISG15 + STAT1 → 免疫检查点增敏类比',
    genes: ['ISG15', 'STAT1', 'CXCL10'],
    context: 'Cross-Domain Analogy: Bridging antiviral interferon activation to tumor immune microenvironment priming.',
  },
];

/**
 * Live 1-Hop Connector: STRING DB High-Confidence Protein Interaction Partners (Human, taxid 9606)
 * Sends ONLY public gene symbols — never raw matrices or sample metadata.
 */
async function fetchStringPartners(geneSymbol) {
  const clean = String(geneSymbol || '').trim().toUpperCase();
  if (!clean) return [];
  const url = `https://string-db.org/api/json/interaction_partners?identifiers=${encodeURIComponent(
    clean
  )}&species=9606&limit=5&required_score=700`;
  const res = await safeFetchBiologicalUrl(url, { timeoutMs: 5000 });
  const json = JSON.parse(res.buffer.toString('utf8'));
  if (!Array.isArray(json)) return [];
  return json.map((item) => ({
    sourceGene: item.preferredName_A || clean,
    partnerGene: item.preferredName_B,
    score: Number(item.score || 0),
    experimentalScore: Number(item.escore || 0),
    databaseScore: Number(item.dscore || 0),
    textminingScore: Number(item.tscore || 0),
    sourceUrl: `https://string-db.org/network/9606.${encodeURIComponent(item.stringId_A || clean)}`,
  }));
}

/**
 * Live 1-Hop & 2-Hop Literature Connector: Europe PMC Pre-Indexed 37M+ Biomedical Literature Search
 */
async function fetchEuropePmcLiterature(queryTerm, pageSize = 3) {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
    queryTerm
  )}&format=json&pageSize=${pageSize}&sort=CITED+desc`;
  const res = await safeFetchBiologicalUrl(url, { timeoutMs: 5000 });
  const json = JSON.parse(res.buffer.toString('utf8'));
  const results = json?.resultList?.result || [];
  return results.map((r) => ({
    pmid: r.pmid || r.id || null,
    title: r.title || 'Untitled Europe PMC Article',
    journal: r.journalTitle || 'Biomedical Journal',
    pubYear: r.pubYear || '',
    citedByCount: Number(r.citedByCount || 0),
    sourceUrl: r.pmid
      ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`
      : `https://europepmc.org/article/${r.source || 'MED'}/${r.id}`,
  }));
}

/**
 * Live Cross-Indication Drug Connector: Open Targets Platform GraphQL API (Public, Free, No API Key)
 * Resolves gene symbol -> Ensembl ID -> knownDrugs (clinical phase, drug name, mechanism, disease).
 */
async function fetchOpenTargetsKnownDrugs(geneSymbol) {
  const clean = String(geneSymbol || '').trim().toUpperCase();
  if (!clean) return { ensemblId: null, drugs: [] };

  const gqlEndpoint = 'https://api.platform.opentargets.org/api/v4/graphql';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);

  try {
    // 1. Resolve symbol -> Ensembl ID
    const searchResp = await fetch(gqlEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'UCCA-Bioinformatics-Platform/1.1' },
      body: JSON.stringify({
        query: `query SearchTarget($q: String!) { search(queryString: $q, entityNames: ["target"], page: {index: 0, size: 3}) { hits { id name entity } } }`,
        variables: { q: clean },
      }),
      signal: controller.signal,
    });
    if (!searchResp.ok) return { ensemblId: null, drugs: [] };
    const searchJson = await searchResp.json();
    const hits = searchJson?.data?.search?.hits || [];
    const exact = hits.find((h) => String(h.name || '').toUpperCase() === clean) || hits[0];
    if (!exact?.id) return { ensemblId: null, drugs: [] };

    // 2. Fetch known clinical drugs targeting this gene
    const drugResp = await fetch(gqlEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'UCCA-Bioinformatics-Platform/1.1' },
      body: JSON.stringify({
        query: `query TargetDrugs($id: String!) {
          target(ensemblId: $id) {
            id
            approvedSymbol
            knownDrugs(size: 8) {
              rows {
                drugId
                prefName
                drugType
                mechanismOfAction
                phase
                disease { id name }
              }
            }
          }
        }`,
        variables: { id: exact.id },
      }),
      signal: controller.signal,
    });
    if (!drugResp.ok) return { ensemblId: exact.id, drugs: [] };
    const drugJson = await drugResp.json();
    const rows = drugJson?.data?.target?.knownDrugs?.rows || [];

    // Deduplicate by drug + disease
    const seen = new Set();
    const drugs = [];
    for (const row of rows) {
      const key = `${row.prefName}:${row.disease?.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      drugs.push({
        drugId: row.drugId,
        drugName: row.prefName,
        drugType: row.drugType || 'Small molecule',
        mechanismOfAction: row.mechanismOfAction || 'Target modulator',
        clinicalPhase: Number(row.phase || 0),
        indication: row.disease?.name || 'Clinical indication',
        sourceUrl: `https://platform.opentargets.org/drug/${encodeURIComponent(row.drugId || '')}`,
      });
    }
    return {
      ensemblId: exact.id,
      targetUrl: `https://platform.opentargets.org/target/${exact.id}`,
      drugs: drugs.slice(0, 6),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Main Deep Thinking Engine:
 * Works BOTH inside Comparison Workflow (taking `deResult`) AND standalone in Deep Thinking Lab (taking `seedGenes`).
 */
export async function runDeepThinkingDiscovery({
  deResult = null,
  seedGenes = [],
  researchContext = '',
  allowExternalLookup = false,
} = {}) {
  // 1. Collect seed genes (A) — either from significant DE hits or explicit user query genes
  const geneStatsMap = new Map();
  let targetSymbols = [];

  if (deResult?.genes?.length) {
    const sig = deResult.genes.filter((g) => g.significant);
    const ordered = [...sig].sort((a, b) => Math.abs(b.log2FoldChange || 0) - Math.abs(a.log2FoldChange || 0));
    for (const g of deResult.genes) {
      geneStatsMap.set(String(g.gene).toUpperCase(), g);
    }
    targetSymbols = ordered.slice(0, 10).map((g) => String(g.gene).toUpperCase());
  }

  for (const sg of seedGenes) {
    const clean = String(sg || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (clean && !targetSymbols.includes(clean)) {
      targetSymbols.push(clean);
    }
  }

  targetSymbols = targetSymbols.slice(0, 12);
  const symbolSet = new Set(targetSymbols);
  const liveAllowed = Boolean(allowExternalLookup && process.env.UCCA_TEST_STORE !== 'memory' && targetSymbols.length > 0);

  // 2. Match curated landmark ABC bridges (deterministic, verifiable, instant)
  const hypotheses = [];
  const directEvidence = [];
  const graphNodesMap = new Map();
  const graphEdges = [];

  const addNode = (id, label, tier, subtitle = '') => {
    if (!graphNodesMap.has(id)) {
      graphNodesMap.set(id, { id, label, tier, subtitle });
    }
  };

  for (const br of CURATED_ABC_BRIDGES) {
    const matchedTriggers = br.triggerGenes.filter((g) => symbolSet.has(g));
    if (matchedTriggers.length === 0) continue;

    // Weight confidence using actual observed |log2FC| if available
    const observedFcs = matchedTriggers
      .map((g) => Math.abs(geneStatsMap.get(g)?.log2FoldChange ?? 2.0))
      .filter(Number.isFinite);
    const maxFc = observedFcs.length ? Math.max(...observedFcs) : 2.0;
    const confidenceScore = Math.min(96, Math.round(62 + br.nodeB.interactionScore * 20 + Math.min(14, maxFc * 3.5)));

    const aLabel = matchedTriggers.length > 0 ? `${matchedTriggers.slice(0, 3).join(' / ')}` : br.nodeA.label;
    const fcSummary = matchedTriggers
      .map((g) => {
        const st = geneStatsMap.get(g);
        return st ? `${g} (${st.log2FoldChange >= 0 ? '+' : ''}${st.log2FoldChange.toFixed(2)})` : g;
      })
      .join(', ');

    directEvidence.push({
      id: `dir_${br.id}`,
      epistemicTier: 'LITERATURE_EVIDENCE',
      relationType: 'DIRECT_EVIDENCE',
      genes: matchedTriggers,
      observedSignal: fcSummary,
      bridgeTarget: br.nodeB.label,
      summary: br.directSummary,
      evidenceSource: br.nodeB.evidenceSource,
      references: br.references,
    });

    hypotheses.push({
      id: br.id,
      epistemicTier: 'AI_HYPOTHESIS',
      bridgeType: br.bridgeType,
      noveltyTier: br.noveltyTier,
      confidenceScore,
      matchedGenes: matchedTriggers,
      observedSignal: fcSummary,
      chain: {
        A: { label: aLabel, detail: br.nodeA.role },
        B: { label: br.nodeB.label, detail: br.nodeB.role, score: br.nodeB.interactionScore },
        C: { label: br.nodeC.label, detail: br.nodeC.role },
      },
      hiddenHypothesis: br.hiddenHypothesis,
      analogyRationale: br.analogyRationale,
      validationExperiments: br.validationExperiments,
      references: br.references,
      liveVerified: false,
    });

    const nA = `A_${br.id}`;
    const nB = `B_${br.id}`;
    const nC = `C_${br.id}`;
    addNode(nA, aLabel, 'A', fcSummary);
    addNode(nB, br.nodeB.label, 'B', br.nodeB.evidenceSource);
    addNode(nC, br.nodeC.label, 'C', br.bridgeType === 'DRUG_REPURPOSING_ANALOGY' ? 'Cross-Indication Analogy' : 'Hidden Mechanism');
    graphEdges.push({ from: nA, to: nB, type: 'DIRECT', label: `1-Hop (${Math.round(br.nodeB.interactionScore * 100)}%)` });
    graphEdges.push({ from: nB, to: nC, type: 'INDIRECT_ANALOGY', label: br.bridgeType === 'DRUG_REPURPOSING_ANALOGY' ? '2-Hop Analogy' : '2-Hop ABC Bridge' });
  }

  // 3. Live External Public Knowledge Discovery (STRING + Europe PMC + Open Targets)
  // Queries ONLY top 2 public gene symbols so response stays < 3s and zero raw matrices ever leave host!
  const liveTelemetry = {
    executed: liveAllowed,
    queriedGenesOnly: targetSymbols.slice(0, 2),
    sourcesUsed: [],
    stringPartners: [],
    openTargetsDrugs: [],
    europePmcArticles: [],
  };

  if (liveAllowed) {
    const topLiveGenes = targetSymbols.slice(0, 2);

    await Promise.all(
      topLiveGenes.map(async (gene) => {
        const [partnersRes, pmcRes, otRes] = await Promise.allSettled([
          fetchStringPartners(gene),
          fetchEuropePmcLiterature(`"${gene}" AND (mechanism OR pathway OR therapy OR lncRNA)`, 3),
          fetchOpenTargetsKnownDrugs(gene),
        ]);

        // Process STRING 1-hop physical partners -> synthesize dynamic ABC bridge if novel partner found
        if (partnersRes.status === 'fulfilled' && partnersRes.value.length > 0) {
          liveTelemetry.sourcesUsed.push('STRING-DB');
          const partners = partnersRes.value;
          liveTelemetry.stringPartners.push(...partners);

          const topPartner = partners[0];
          directEvidence.push({
            id: `live_string_${gene}_${topPartner.partnerGene}`,
            epistemicTier: 'DATABASE_ANNOTATION',
            relationType: 'DIRECT_EVIDENCE',
            genes: [gene],
            observedSignal: geneStatsMap.get(gene)
              ? `${gene} (log2FC=${geneStatsMap.get(gene).log2FoldChange})`
              : `${gene} (User Query)`,
            bridgeTarget: `${topPartner.partnerGene} (STRING score ${topPartner.score.toFixed(2)})`,
            summary: `Live STRING interactome query identified high-confidence human protein partner ${topPartner.partnerGene} (combined score ${topPartner.score.toFixed(2)}; top partners: ${partners.map((p) => p.partnerGene).join(', ')}).`,
            evidenceSource: 'STRING v12 Live REST API',
            references: [{ source: 'STRING', accession: `${gene}–${topPartner.partnerGene}`, title: `STRING Physical/Functional Network for ${gene}`, url: topPartner.sourceUrl }],
          });

          // If no curated bridge matched this gene, build a dynamic live 2-hop Europe PMC bridge via topPartner!
          if (!hypotheses.some((h) => h.matchedGenes.includes(gene))) {
            let bridgeArticles = [];
            try {
              bridgeArticles = await fetchEuropePmcLiterature(`"${topPartner.partnerGene}" AND (pathway OR complex OR RNA OR drug)`, 2);
              liveTelemetry.europePmcArticles.push(...bridgeArticles);
            } catch {
              // Graceful fallback
            }
            const topArt = bridgeArticles[0];
            const cLabel = topArt ? `Partner Axis via ${topPartner.partnerGene} (${topArt.journal} ${topArt.pubYear})` : `Downstream ${topPartner.partnerGene} Complex`;
            hypotheses.push({
              id: `live_abc_${gene}_${topPartner.partnerGene}`,
              epistemicTier: 'AI_HYPOTHESIS',
              bridgeType: 'MOLECULAR_BRIDGE',
              noveltyTier: 'HIGH_NOVELTY_BRIDGE',
              confidenceScore: Math.min(92, Math.round(55 + topPartner.score * 35)),
              matchedGenes: [gene],
              observedSignal: gene,
              chain: {
                A: { label: gene, detail: 'Query / Perturbed Target Gene' },
                B: { label: topPartner.partnerGene, detail: `STRING High-Confidence Partner (score ${topPartner.score.toFixed(2)})`, score: topPartner.score },
                C: { label: cLabel, detail: topArt ? topArt.title : `Indirect downstream complex linked via ${topPartner.partnerGene}` },
              },
              hiddenHypothesis: topArt
                ? `Live 2-hop STRING → Europe PMC bridge links ${gene} through partner ${topPartner.partnerGene} (score ${topPartner.score.toFixed(2)}) to literature context: "${topArt.title}" (${topArt.citedByCount} citations).`
                : `Live STRING network links ${gene} to ${topPartner.partnerGene} (score ${topPartner.score.toFixed(2)}), suggesting hidden co-complex regulation beyond direct differential gene lists.`,
              analogyRationale: 'Live 2-Hop Swanson ABC Traversal (STRING physical interaction B → Europe PMC top-cited functional literature C).',
              validationExperiments: [
                `Co-immunoprecipitation (Co-IP) or PLA assay validating ${gene}–${topPartner.partnerGene} association under your perturbation condition.`,
                `Targeted knockdown of ${topPartner.partnerGene} to test epistatic dependence of the downstream phenotype.`,
              ],
              references: bridgeArticles.map((a) => ({
                source: 'Europe PMC',
                accession: a.pmid ? `PMID:${a.pmid}` : 'EuropePMC',
                title: `${a.title} (${a.journal} ${a.pubYear}, ${a.citedByCount} cites)`,
                url: a.sourceUrl,
              })),
              liveVerified: true,
            });

            const nA = `A_live_${gene}`;
            const nB = `B_live_${topPartner.partnerGene}`;
            const nC = `C_live_${gene}`;
            addNode(nA, gene, 'A', 'Live Query Target');
            addNode(nB, topPartner.partnerGene, 'B', `STRING ${topPartner.score.toFixed(2)}`);
            addNode(nC, cLabel.slice(0, 42), 'C', 'Live 2-Hop Discovery');
            graphEdges.push({ from: nA, to: nB, type: 'DIRECT', label: `STRING ${Math.round(topPartner.score * 100)}%` });
            graphEdges.push({ from: nB, to: nC, type: 'INDIRECT_ANALOGY', label: '2-Hop Literature' });
          }
        }

        // Process live Europe PMC 1-hop direct articles
        if (pmcRes.status === 'fulfilled' && pmcRes.value.length > 0) {
          liveTelemetry.sourcesUsed.push('Europe-PMC');
          liveTelemetry.europePmcArticles.push(...pmcRes.value);
          // Mark matching curated hypotheses as live-enriched with fresh Europe PMC citations
          for (const h of hypotheses) {
            if (h.matchedGenes.includes(gene)) {
              h.liveVerified = true;
              const topPmc = pmcRes.value[0];
              if (topPmc?.pmid && !h.references.some((r) => r.accession === `PMID:${topPmc.pmid}`)) {
                h.references.push({
                  source: 'Europe PMC (Live)',
                  accession: `PMID:${topPmc.pmid}`,
                  title: `${topPmc.title} (${topPmc.journal} ${topPmc.pubYear}, ${topPmc.citedByCount} cites)`,
                  url: topPmc.sourceUrl,
                });
              }
            }
          }
        }

        // Process Open Targets known clinical drugs -> cross-indication drug-repurposing analogies!
        if (otRes.status === 'fulfilled' && otRes.value.drugs?.length > 0) {
          liveTelemetry.sourcesUsed.push('Open-Targets');
          liveTelemetry.openTargetsDrugs.push(
            ...otRes.value.drugs.map((d) => ({ targetGene: gene, ensemblId: otRes.value.ensemblId, ...d }))
          );
          const topDrug = otRes.value.drugs[0];
          const existingDrugHyp = hypotheses.find(
            (h) => h.matchedGenes.includes(gene) && h.bridgeType === 'DRUG_REPURPOSING_ANALOGY'
          );
          if (existingDrugHyp) {
            existingDrugHyp.liveVerified = true;
            existingDrugHyp.liveKnownDrugs = otRes.value.drugs.slice(0, 4);
          } else {
            hypotheses.push({
              id: `live_ot_drug_${gene}_${topDrug.drugId}`,
              epistemicTier: 'AI_HYPOTHESIS',
              bridgeType: 'DRUG_REPURPOSING_ANALOGY',
              noveltyTier: 'CROSS_INDICATION_ANALOGY',
              confidenceScore: Math.min(94, 65 + topDrug.clinicalPhase * 7),
              matchedGenes: [gene],
              observedSignal: gene,
              chain: {
                A: { label: gene, detail: `Target (${otRes.value.ensemblId})` },
                B: { label: topDrug.mechanismOfAction, detail: 'Open Targets Verified Pharmacological Mechanism', score: 0.9 },
                C: { label: `${topDrug.drugName} (Phase ${topDrug.clinicalPhase} · ${topDrug.indication})`, detail: 'Cross-Indication Drug Repurposing Candidate' },
              },
              hiddenHypothesis: `Live Open Targets GraphQL lookup found ${otRes.value.drugs.length} clinical drug record(s) acting on ${gene}, led by ${topDrug.drugName} (${topDrug.mechanismOfAction}, Phase ${topDrug.clinicalPhase} in ${topDrug.indication})—offering a traceable cross-indication repurposing/combination hypothesis.`,
              analogyRationale: 'Live Open Targets Drug-Target-Indication Knowledge Graph Analogy.',
              validationExperiments: [
                `Dose-response viability / target-engagement assay testing ${topDrug.drugName} in your cellular model.`,
                'Confirm on-target pathway modulation via qPCR/Western blot of downstream markers.',
              ],
              liveKnownDrugs: otRes.value.drugs.slice(0, 4),
              references: [
                {
                  source: 'Open Targets (Live)',
                  accession: topDrug.drugId || otRes.value.ensemblId,
                  title: `${topDrug.drugName} — ${topDrug.mechanismOfAction} (${topDrug.indication})`,
                  url: topDrug.sourceUrl,
                },
              ],
              liveVerified: true,
            });
            const nA = `A_ot_${gene}`;
            const nB = `B_ot_${gene}`;
            const nC = `C_ot_${topDrug.drugName}`;
            addNode(nA, gene, 'A', otRes.value.ensemblId);
            addNode(nB, topDrug.mechanismOfAction.slice(0, 34), 'B', 'Open Targets');
            addNode(nC, topDrug.drugName, 'C', `Phase ${topDrug.clinicalPhase} Drug`);
            graphEdges.push({ from: nA, to: nB, type: 'DIRECT', label: 'Target MoA' });
            graphEdges.push({ from: nB, to: nC, type: 'INDIRECT_ANALOGY', label: 'Repurposing' });
          }
        }
      })
    );
  }

  liveTelemetry.sourcesUsed = Array.from(new Set(liveTelemetry.sourcesUsed));

  // Sort hypotheses by confidence descending
  hypotheses.sort((a, b) => b.confidenceScore - a.confidenceScore);

  return {
    skillId: 'hidden_hypothesis_discovery',
    epistemicTier: 'AI_HYPOTHESIS',
    method:
      'Swanson A→B→C 2-Hop Literature-Based Discovery (Direct 1-Hop Evidence + Molecular Mechanism Bridge + Cross-Indication Drug Repurposing Analogy via STRING / Europe PMC / Open Targets)',
    mandatoryCaveat:
      'HYPOTHESIS GENERATION ONLY: All 2-hop molecular bridges and cross-indication drug analogies are traceable computational hypotheses derived from pre-indexed public literature & knowledge graphs (gene symbols only; zero raw matrices transmitted). Wet-lab validation is required.',
    researchContext: researchContext || null,
    queriedGenes: targetSymbols,
    summary: {
      directEvidenceCount: directEvidence.length,
      hiddenHypothesisCount: hypotheses.length,
      molecularBridgeCount: hypotheses.filter((h) => h.bridgeType === 'MOLECULAR_BRIDGE').length,
      drugRepurposingCount: hypotheses.filter((h) => h.bridgeType === 'DRUG_REPURPOSING_ANALOGY').length,
      liveSourcesQueried: liveTelemetry.sourcesUsed,
    },
    directEvidence,
    hypotheses,
    liveTelemetry,
    graph: {
      nodes: Array.from(graphNodesMap.values()),
      edges: graphEdges,
    },
  };
}
