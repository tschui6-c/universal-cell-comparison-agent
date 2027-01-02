import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { describe, it, before, after } from 'node:test';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

process.env.UCCA_TEST_STORE = 'memory';

import { createApp } from '../../server.js';
import { resetTestDb } from '../../src_server/storage/store.js';
import { emitDecisionEventNonBlocking } from '../../src_server/monitoring/engine.js';
import { inferGroupFromSampleName, inspectAndOptimizeDataset } from '../../src_server/optimization/engine.js';
import { computeGroupMeanExpression, identifyCellCandidates, labelsMatchOntology } from '../../src_server/cell_selection/engine.js';
import { assessComparability, buildAndValidateComparisonPlan, resolveComparisonTargets } from '../../src_server/planning/engine.js';
import {
  benjaminiHochberg,
  hypergeomUpperTail,
  mannWhitneyU,
  prerankedGseaPermutation,
  spearmanCorrelation,
  welchTTest,
} from '../../src_server/skills/stats.js';
import {
  ALL_BUILTIN_GENE_SETS,
  MSIGDB_HALLMARK_50,
  SKILL_CATALOG,
  parseGmtContent,
  runBulkDifferentialExpression,
  runPathwayEnrichment,
  runScRnaDifferentialExpression,
} from '../../src_server/skills/registry.js';
import {
  runCellCellCommunication,
  runCellCycleScoring,
  runCellStateAssessment,
  runCoexpressionHubNetwork,
  runTfRegulonActivity,
} from '../../src_server/skills/advancedSkills.js';
import { evaluatePrivacyRouting, sanitizeForDeveloperMetadata } from '../../src_server/privacy/router.js';
import { validateContentSafety, validateSafeUrl } from '../../src_server/ingestion/urlSecurity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');

describe('1. Data Optimization, Format Detection & Quality Control', () => {
  it('parses Bulk RNA-seq CSV, detects Homo sapiens and raw counts without mutating raw data', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'bulk_interferon_response.csv'));
    const res = inspectAndOptimizeDataset({ filename: 'bulk_interferon_response.csv', buffer: buf });
    assert.equal(res.detectedFormat, 'CSV');
    assert.equal(res.detectedModality, 'bulk_rnaseq');
    assert.equal(res.speciesInfo.species, 'Homo sapiens');
    assert.equal(res.standardizedData.genes.length, 40);
    assert.equal(res.standardizedData.samples.length, 8);
    assert.equal(res.optimizationReport.qcMetrics.qualityGrade, 'GOOD');
  });

  it('parses scRNA-seq cells-by-genes CSV and detects 3 clusters', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'));
    const res = inspectAndOptimizeDataset({ filename: 'scrna_pbmc_subset.csv', buffer: buf });
    assert.equal(res.detectedModality, 'scrna_seq');
    assert.equal(res.standardizedData.orientation, 'cells_x_genes');
    assert.equal(res.standardizedData.samples.length, 24);
    assert.equal(Object.keys(res.standardizedData.groupCounts).length, 3);
  });

  it('parses XLSX, JSON, FASTA, H5AD magic header, and PNG microscopy header', () => {
    // XLSX
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['gene_symbol', 'Ctrl_1', 'Ctrl_2', 'Treat_1', 'Treat_2'],
      ['ISG15', 10, 12, 200, 210],
      ['ACTB', 500, 510, 505, 495],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Counts');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const xlsxRes = inspectAndOptimizeDataset({ filename: 'counts.xlsx', buffer: xlsxBuf });
    assert.equal(xlsxRes.detectedFormat, 'XLSX');
    assert.equal(xlsxRes.standardizedData.genes.length, 2);

    // FASTA
    const fastaBuf = Buffer.from('>seq1\nATGCGTACGT\n>seq2\nGGCCAA\n', 'utf8');
    const fastaRes = inspectAndOptimizeDataset({ filename: 'seqs.fasta', buffer: fastaBuf });
    assert.equal(fastaRes.detectedFormat, 'FASTA');
    assert.equal(fastaRes.standardizedData.fastaSummary.sequenceCount, 2);

    // H5AD binary magic header preserved without CSV coercion
    const h5Buf = Buffer.from([0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const h5Res = inspectAndOptimizeDataset({ filename: 'pbmc.h5ad', buffer: h5Buf });
    assert.equal(h5Res.detectedFormat, 'H5AD');
    assert.equal(h5Res.standardizedData.preservedAsImmutableBinary, true);

    // PNG microscopy header (640x480)
    const pngBuf = Buffer.alloc(32);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(pngBuf, 0);
    pngBuf.writeUInt32BE(640, 16);
    pngBuf.writeUInt32BE(480, 20);
    const pngRes = inspectAndOptimizeDataset({ filename: 'cell_slide.png', buffer: pngBuf });
    assert.equal(pngRes.detectedFormat, 'MICROSCOPY_PNG');
    assert.equal(pngRes.standardizedData.imageMeta.width, 640);
    assert.equal(pngRes.standardizedData.imageMeta.height, 480);
  });

  it('detects missing values, duplicates, and flags uncertain column mappings for confirmation', () => {
    const csv = 'custom_gene_hdr,GrpA_1,GrpA_2,GrpB_1,GrpB_2\nISG15,10,NA,100,110\nISG15,10,12,100,110\nACTB,50,55,52,48\n';
    const res = inspectAndOptimizeDataset({ filename: 'noisy.csv', buffer: Buffer.from(csv) });
    assert.equal(res.optimizationReport.qcMetrics.duplicateIds, 1);
    assert.equal(res.optimizationReport.qcMetrics.missingValues, 1);
    assert.ok(res.optimizationReport.uncertainMappings.length >= 1);
    assert.equal(res.optimizationReport.requiresConfirmation, true);
  });
});

describe('2. Cell Selection, Conflict Detection & Comparability Assessment', () => {
  it('identifies canonical PBMC T cells, B cells, and Monocytes via marker evidence + Cell Ontology', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'scrna_pbmc_subset.csv', buffer: buf });
    const ds = { id: 'ds_sc', name: 'pbmc', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    const byKey = Object.fromEntries(idRes.candidates.map((c) => [c.sourceGroupKey, c]));
    assert.equal(byKey.Cluster_A.ontologyId, 'CL:0000084'); // T cell
    assert.equal(byKey.Cluster_B.ontologyId, 'CL:0000236'); // B cell
    assert.equal(byKey.Cluster_C.ontologyId, 'CL:0000576'); // Monocyte
  });

  it('flags identity conflict when user manual label disagrees with marker evidence', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'scrna_pbmc_subset.csv', buffer: buf });
    const ds = { id: 'ds_sc', name: 'pbmc', ...opt };
    const idRes = identifyCellCandidates({
      datasets: [ds],
      selectionMode: 'HYBRID',
      manualTargets: [{ sourceGroupKey: 'Cluster_B', label: 'T cell' }],
    });
    const clusterB = idRes.candidates.find((c) => c.sourceGroupKey === 'Cluster_B');
    assert.equal(clusterB.conflictDetected, true);
    assert.equal(idRes.hasConflicts, true);
  });

  it('classifies human vs mouse without orthology mapping as NOT_COMPARABLE and blocks DE skill', () => {
    const humanOpt = inspectAndOptimizeDataset({
      filename: 'bulk_interferon_response.csv',
      buffer: fs.readFileSync(path.join(FIXTURES, 'bulk_interferon_response.csv')),
    });
    const mouseOpt = inspectAndOptimizeDataset({
      filename: 'mouse_orthology_mismatch.csv',
      buffer: fs.readFileSync(path.join(FIXTURES, 'mouse_orthology_mismatch.csv')),
    });
    const dsHuman = { id: 'ds_h', name: 'human', sensitivityTier: 'PUBLIC', ...humanOpt };
    const dsMouse = { id: 'ds_m', name: 'mouse', sensitivityTier: 'PUBLIC', ...mouseOpt };
    const targets = resolveComparisonTargets(
      [
        { datasetId: 'ds_h', sourceGroupKey: 'Control', label: 'Human Control', species: 'Homo sapiens', entityLevel: 'EXPERIMENTAL_GROUP' },
        { datasetId: 'ds_m', sourceGroupKey: 'Mouse_Ctrl', label: 'Mouse Control', species: 'Mus musculus', entityLevel: 'EXPERIMENTAL_GROUP' },
      ],
      [dsHuman, dsMouse]
    );
    const comp = assessComparability(targets, [dsHuman, dsMouse]);
    assert.equal(comp.overallClassification, 'NOT_COMPARABLE');

    const plan = buildAndValidateComparisonPlan({
      comparisonId: 'cmp_xspecies',
      targets,
      datasets: [dsHuman, dsMouse],
    });
    const bulkSkill = plan.skillAssignments.find((s) => s.skillId === 'gene_expression_bulk');
    assert.equal(bulkSkill.selectionStatus, 'BLOCKED_INCOMPATIBLE');
    const spatialSkill = plan.skillAssignments.find((s) => s.skillId === 'spatial_analysis');
    assert.equal(spatialSkill.selectionStatus, 'UNAVAILABLE');
  });
});

describe('3. Scientific Computation Accuracy & Refusal of Unsupported Statistics', () => {
  it('computes accurate Bulk RNA-seq Welch DE, BH-FDR, LOO stability, and Pathway ORA on reference benchmark', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'bulk_interferon_response.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'bulk_interferon_response.csv', buffer: buf });
    const ds = { id: 'ds_bulk', name: 'bulk', ...opt };
    const de = runBulkDifferentialExpression({
      datasets: [ds],
      refTarget: { datasetId: 'ds_bulk', sourceGroupKey: 'Control', label: 'Control' },
      queryTarget: { datasetId: 'ds_bulk', sourceGroupKey: 'IFN_Treated', label: 'IFN_Treated' },
    });

    const isg15 = de.genes.find((g) => g.gene === 'ISG15');
    const actb = de.genes.find((g) => g.gene === 'ACTB');
    const mki67 = de.genes.find((g) => g.gene === 'MKI67');

    assert.ok(isg15.log2FoldChange > 3.5);
    assert.ok(isg15.fdr < 0.001);
    assert.equal(isg15.direction, 'UP');
    assert.equal(isg15.looStability, 1);

    assert.equal(actb.direction, 'NS');
    assert.ok(Math.abs(actb.log2FoldChange) < 0.5);

    assert.equal(mki67.direction, 'DOWN');
    assert.ok(mki67.fdr < 0.01);

    const pw = runPathwayEnrichment({ deResult: de });
    const ifnPathway = pw.pathways.find((p) => p.pathwayId === 'R-HSA-913531');
    assert.ok(ifnPathway);
    assert.equal(ifnPathway.significant, true);
    assert.ok(ifnPathway.pValue < 0.01);
  });

  it('refuses to fabricate parametric p-values when Bulk RNA-seq has n=1 replicate per group', () => {
    const csv = 'gene_symbol,Ctrl_1,Treat_1\nISG15,10,500\nACTB,1000,1010\n';
    const opt = inspectAndOptimizeDataset({ filename: 'n1.csv', buffer: Buffer.from(csv) });
    const ds = { id: 'ds_n1', name: 'n1', ...opt };
    const de = runBulkDifferentialExpression({
      datasets: [ds],
      refTarget: { datasetId: 'ds_n1', sourceGroupKey: 'Ctrl', label: 'Ctrl' },
      queryTarget: { datasetId: 'ds_n1', sourceGroupKey: 'Treat', label: 'Treat' },
    });
    assert.equal(de.epistemicTier, 'DIRECT_OBSERVATION');
    assert.equal(de.genes[0].pValue, null);
    assert.equal(de.genes[0].fdr, null);
  });

  it('computes accurate scRNA-seq Wilcoxon rank-sum differential expression between T cells and B cells', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'scrna_pbmc_subset.csv', buffer: buf });
    const ds = { id: 'ds_sc', name: 'pbmc', ...opt };
    const de = runScRnaDifferentialExpression({
      datasets: [ds],
      refTarget: { datasetId: 'ds_sc', sourceGroupKey: 'Cluster_A', label: 'T cells' },
      queryTarget: { datasetId: 'ds_sc', sourceGroupKey: 'Cluster_B', label: 'B cells' },
    });
    const ms4a1 = de.genes.find((g) => g.gene === 'MS4A1');
    const cd3d = de.genes.find((g) => g.gene === 'CD3D');
    assert.equal(ms4a1.direction, 'UP');
    assert.equal(cd3d.direction, 'DOWN');
    assert.ok(ms4a1.fdr < 0.01);
  });

  it('verifies core math helpers (Welch t, Mann-Whitney U, BH-FDR, Hypergeometric)', () => {
    const w = welchTTest([10, 12, 11, 13], [1, 2, 1.5, 2.5]);
    assert.ok(w.pValue < 1e-4);
    const mw = mannWhitneyU([10, 11, 12, 13], [1, 2, 3, 4]);
    assert.ok(mw.pValue < 0.05);
    const fdrs = benjaminiHochberg([0.001, 0.04, 0.5, null]);
    assert.equal(fdrs[3], null);
    assert.ok(fdrs[0] <= fdrs[1] && fdrs[1] <= fdrs[2]);
    const hp = hypergeomUpperTail(10, 40, 12, 15);
    assert.ok(hp > 1e-4 && hp < 5e-4);
  });
});

describe('4. Cybersecurity: SSRF Protection, Fail-Closed Privacy Router & Developer Metadata Isolation', () => {
  it('blocks non-HTTPS protocols, localhost, RFC1918 IPs, metadata IPs, and DNS rebinding', async () => {
    await assert.rejects(() => validateSafeUrl('http://example.com/data.csv'), /SSRF_BLOCKED/);
    await assert.rejects(() => validateSafeUrl('file:///etc/passwd'), /SSRF_BLOCKED/);
    await assert.rejects(() => validateSafeUrl('https://localhost/secret.csv'), /SSRF_BLOCKED/);
    await assert.rejects(() => validateSafeUrl('https://127.0.0.1/data.csv'), /SSRF_BLOCKED/);
    await assert.rejects(() => validateSafeUrl('https://169.254.169.254/latest/meta-data/'), /SSRF_BLOCKED/);
    await assert.rejects(() => validateSafeUrl('https://10.0.0.5/internal.csv'), /SSRF_BLOCKED/);

    // Simulated DNS rebinding returning RFC1918 address
    await assert.rejects(
      () =>
        validateSafeUrl('https://rebind.attacker.example/data.csv', {
          dnsLookup: async () => [{ address: '192.168.1.50', family: 4 }],
        }),
      /DNS rebinding/
    );

    // Malicious HTML/ELF disguised as CSV
    assert.throws(() => validateContentSafety(Buffer.from('<!DOCTYPE html><script>alert(1)</script>'), 'text/csv'), /MALICIOUS_FILE_BLOCKED/);
    assert.throws(() => validateContentSafety(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02]), 'application/octet-stream'), /MALICIOUS_FILE_BLOCKED/);
  });

  it('enforces fail-closed Privacy Router & blocks raw matrices or ungranted external transfers', () => {
    const manifest = {
      id: 'ext_llm_mapper',
      privacyManifest: {
        allowedEnvironments: ['EXTERNAL_SERVICE'],
        requiresExternalCall: true,
        outboundFields: ['column_headers'],
      },
    };

    // No grant -> DENY
    const denied = evaluatePrivacyRouting({
      datasetSensitivity: 'CONFIDENTIAL',
      requestedEnvironment: 'EXTERNAL_SERVICE',
      skillManifest: manifest,
      grants: [],
    });
    assert.equal(denied.allowed, false);

    // Raw matrix requested -> ALWAYS DENY even with active grant
    const activeGrant = {
      id: 'grt_1',
      provider: 'Vertex',
      serviceModelId: 'gemini-zero-retention',
      noTrainingVerified: true,
      retentionPolicy: 'ZERO_RETENTION',
      allowedDataCategories: ['column_headers'],
      allowedFields: ['column_headers'],
      status: 'ACTIVE',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };
    const deniedRaw = evaluatePrivacyRouting({
      datasetSensitivity: 'CONFIDENTIAL',
      requestedEnvironment: 'EXTERNAL_SERVICE',
      skillManifest: manifest,
      grants: [activeGrant],
      requestedFields: ['raw_expression_matrix'],
    });
    assert.equal(deniedRaw.allowed, false);

    // Approved column_headers with valid 3-level grant -> ALLOW
    const allowedHeaders = evaluatePrivacyRouting({
      datasetSensitivity: 'CONFIDENTIAL',
      requestedEnvironment: 'EXTERNAL_SERVICE',
      skillManifest: manifest,
      grants: [activeGrant],
      requestedFields: ['column_headers'],
    });
    assert.equal(allowedHeaders.allowed, true);
  });

  it('strips raw matrices, patient PII, and private URLs from Developer Monitoring telemetry', () => {
    const dirty = {
      taskId: 'cmp_123',
      stage: 'COMPLETED',
      rawMatrix: [[100, 200]],
      patientName: 'Jane Doe',
      privateUrl: 'https://internal.hospital/secret.csv',
      chainOfThought: 'secret reasoning',
      durationMs: 42,
    };
    const clean = sanitizeForDeveloperMetadata(dirty);
    assert.equal(clean.rawMatrix, undefined);
    assert.equal(clean.patientName, undefined);
    assert.equal(clean.privateUrl, undefined);
    assert.equal(clean.chainOfThought, undefined);
    assert.equal(clean.taskId, 'cmp_123');
    assert.equal(clean.durationMs, 42);
  });
});

describe('5. End-to-End REST API, Checkpoints, Tenant Isolation & Developer Governance', () => {
  let server;
  let baseUrl;

  before(async () => {
    resetTestDb();
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  async function req(method, endpoint, { token, body } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const resp = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await resp.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: resp.status, json };
  }

  it('executes full 7-step checkpoint workflow, tenant isolation, developer approval & rollback', async () => {
    const researcher = 'test-researcher-token';
    const otherResearcher = 'test-researcher-b-token';
    const dev = 'test-developer-token';

    // 1. Create comparison
    const created = await req('POST', '/api/v1/comparisons', {
      token: researcher,
      body: {
        title: 'E2E Bulk IFN Comparison',
        researchObjective: 'Verify interferon-induced transcriptional activation and cell-cycle suppression.',
        selectionMode: 'HYBRID',
      },
    });
    assert.equal(created.status, 201);
    const cmpId = created.json.comparison.id;

    // Cross-tenant isolation check (Researcher B gets 403)
    const crossTenant = await req('GET', `/api/v1/comparisons/${cmpId}`, { token: otherResearcher });
    assert.equal(crossTenant.status, 403);

    // 2. Attach benchmark dataset + Custom .gmt gene set
    const attached = await req('POST', `/api/v1/comparisons/${cmpId}/datasets`, {
      token: researcher,
      body: { benchmarkId: 'bulk_interferon_response', sensitivityTier: 'PUBLIC' },
    });
    assert.equal(attached.status, 201);

    const gmtAttach = await req('POST', `/api/v1/comparisons/${cmpId}/gene-sets`, {
      token: researcher,
      body: {
        sourceName: 'Lab_ISG_Panel.gmt',
        gmtText: 'CUSTOM_LAB_ISG_CORE\tCurated lab interferon panel\tISG15\tIFIT1\tIFIT3\tMX1\tOAS1\tSTAT1\tIRF7',
      },
    });
    assert.equal(gmtAttach.status, 201);
    assert.equal(gmtAttach.json.addedCount, 1);

    // 3. Confirm Checkpoint 1
    const cp1 = await req('POST', `/api/v1/comparisons/${cmpId}/optimize-data`, {
      token: researcher,
      body: { feedbackNote: 'QC verified' },
    });
    assert.equal(cp1.status, 200);

    // 4. Identify targets -> Checkpoint 2
    const identified = await req('POST', `/api/v1/comparisons/${cmpId}/identify`, {
      token: researcher,
      body: { selectionMode: 'HYBRID' },
    });
    assert.equal(identified.status, 200);
    assert.equal(identified.json.candidates.length, 2);

    const confirmedTargets = await req('POST', `/api/v1/comparisons/${cmpId}/confirm-targets`, {
      token: researcher,
      body: {
        targets: identified.json.candidates.map((c) => ({ ...c, action: 'CONFIRM' })),
      },
    });
    assert.equal(confirmedTargets.status, 200);

    // 5. Generate & Confirm Comparison Plan -> Checkpoint 3
    const planned = await req('POST', `/api/v1/comparisons/${cmpId}/plan`, { token: researcher, body: {} });
    assert.equal(planned.status, 200);
    assert.equal(planned.json.plan.validator.canExecute, true);
    const trajSkill = planned.json.plan.skillAssignments.find((s) => s.skillId === 'trajectory_rna_velocity');
    const multiSkill = planned.json.plan.skillAssignments.find((s) => s.skillId === 'multiomics_alignment');
    assert.equal(trajSkill.selectionStatus, 'UNAVAILABLE');
    assert.equal(multiSkill.selectionStatus, 'UNAVAILABLE');

    const planConfirm = await req('POST', `/api/v1/comparisons/${cmpId}/plan/confirm`, {
      token: researcher,
      body: { overrides: { fdrThreshold: 0.05, log2FcThreshold: 1.0 } },
    });
    assert.equal(planConfirm.status, 200);

    // 6. Execute scientific analysis & fetch 16-section report (verifying v1.1 skills + custom GMT)
    const executed = await req('POST', `/api/v1/comparisons/${cmpId}/execute`, { token: researcher });
    assert.equal(executed.status, 200);
    assert.equal(executed.json.comparison.state, 'COMPLETED');

    const reportRes = await req('GET', `/api/v1/comparisons/${cmpId}/report`, { token: researcher });
    assert.equal(reportRes.status, 200);
    assert.equal(Object.keys(reportRes.json.report.sections).length, 16);
    const sec12 = reportRes.json.report.sections['12_statisticalResults'];
    assert.ok(sec12.pathwayEnrichment.pathways.some((p) => p.isCustomGmt && p.pathwayId === 'CUSTOM_LAB_ISG_CORE'));
    assert.ok(sec12.tfRegulonActivity.regulators.length >= 2);
    assert.equal(sec12.cellCycleScoring.confoundingAlert, true);
    assert.equal(sec12.cellStateAssessment.states.length, 6);
    assert.ok(sec12.coexpressionHubNetwork.hubGenes.length >= 1);

    // Sandbox preview endpoint also exposes full v1.1 outputs
    const preview = await req('POST', '/api/v1/sandbox/benchmark-preview', {
      body: {
        benchmarkId: 'scrna_pbmc_subset',
        customGmtText: 'CUSTOM_BCELL_PANEL\tB cell check\tMS4A1\tCD79A\tCD79B\tHLA-DRA',
      },
    });
    assert.equal(preview.status, 200);
    assert.ok(preview.json.report.sections['12_statisticalResults'].cellCellCommunication.interactions.length >= 1);

    // 7. Submit researcher feedback
    const fbRes = await req('POST', `/api/v1/comparisons/${cmpId}/feedback`, {
      token: researcher,
      body: { rating: 5, category: 'scientific_utility', comment: 'ISG15 & pathways accurately identified.' },
    });
    assert.equal(fbRes.status, 201);

    // 8. Developer Console RBAC isolation: Researcher blocked (403), Developer allowed (200)
    const devBlocked = await req('GET', '/api/v1/developer/dashboard', { token: researcher });
    assert.equal(devBlocked.status, 403);

    const devDash = await req('GET', '/api/v1/developer/dashboard', { token: dev });
    assert.equal(devDash.status, 200);
    assert.ok(devDash.json.metrics.totalEvents >= 1);

    // 9. Security Policy Guard blocks proposals targeting privacy/security scopes
    const blockedSec = await req('POST', '/api/v1/developer/suggestions', {
      token: dev,
      body: {
        affectedComponent: 'security/privacy_router',
        issueDescription: 'Attempt to bypass privacy whitelist',
      },
    });
    assert.equal(blockedSec.status, 403);

    // 10. Create valid suggestion -> Review -> Approve (v1.0.1) -> Rollback (v1.0.0)
    const createdSug = await req('POST', '/api/v1/developer/suggestions', {
      token: dev,
      body: {
        affectedComponent: 'agent/data_optimization/semantic_mapper',
        issueDescription: 'Expand HGNC alias dictionary',
        proposedModification: { path: 'semanticMapping.confidenceAutoApproveThreshold', proposedValue: 0.82 },
        diff: '- 0.85\n+ 0.82',
        rationale: 'Reduce false-positive checkpoint pauses.',
      },
    });
    assert.equal(createdSug.status, 201);
    const sugId = createdSug.json.suggestion.id;

    const revRes = await req('POST', `/api/v1/developer/suggestions/${sugId}/review`, { token: dev, body: { notes: 'LGTM' } });
    assert.equal(revRes.status, 200);

    const appRes = await req('POST', `/api/v1/developer/suggestions/${sugId}/approve`, { token: dev, body: { notes: 'Release' } });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.configurationVersion.versionTag, 'v1.0.1');

    // Rollback to v1.0.0
    const rbRes = await req('POST', '/api/v1/developer/config-versions/cfg_v1_0_0/rollback', {
      token: dev,
      body: { reason: 'Verify rollback works' },
    });
    assert.equal(rbRes.status, 200);
    assert.equal(rbRes.json.configurationVersion.versionTag, 'v1.0.0');
  });

  it('never re-generates an optimization suggestion after a developer rejects it', async () => {
    const dev = 'test-developer-token';
    for (let i = 1; i <= 2; i += 1) {
      const { pendingWrite } = emitDecisionEventNonBlocking({
        taskId: `cmp_slow_${i}`,
        stage: 'EXECUTE',
        durationMs: 1850,
        selectedSkills: ['gene_expression_bulk', 'pathway_enrichment', 'tf_regulon_activity', 'cell_state_assessment'],
        configVersion: 'v1.0.0',
        errorCategory: 'NONE',
      });
      await pendingWrite;
    }

    const dash1 = await req('GET', '/api/v1/developer/dashboard', { token: dev });
    assert.equal(dash1.status, 200);
    const looSug = dash1.json.suggestions.find(
      (s) => s.issueKey === 'loo_robustness_guard' && s.status === 'PENDING_REVIEW'
    );
    assert.ok(looSug, 'Expected loo_robustness_guard suggestion to be generated initially');

    const rejRes = await req('POST', `/api/v1/developer/suggestions/${looSug.id}/reject`, {
      token: dev,
      body: { notes: 'Do not cap LOO genes' },
    });
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.json.suggestion.status, 'REJECTED');

    // Emit more slow multi-skill events and confirm the rejected suggestion does not reappear
    for (let i = 3; i <= 5; i += 1) {
      const { pendingWrite } = emitDecisionEventNonBlocking({
        taskId: `cmp_slow_${i}`,
        stage: 'EXECUTE',
        durationMs: 2200,
        selectedSkills: ['gene_expression_bulk', 'pathway_enrichment', 'tf_regulon_activity', 'cell_state_assessment'],
        configVersion: 'v1.0.0',
        errorCategory: 'NONE',
      });
      await pendingWrite;
    }

    const dash2 = await req('GET', '/api/v1/developer/dashboard', { token: dev });
    assert.equal(dash2.status, 200);
    const looPendingAfterReject = dash2.json.suggestions.filter(
      (s) => s.issueKey === 'loo_robustness_guard' && s.status === 'PENDING_REVIEW'
    );
    assert.equal(looPendingAfterReject.length, 0, 'Rejected suggestion must not be regenerated');
  });

  it('serves unauthenticated clinical oncology drug-response sandbox walkthrough with verified proliferation, apoptosis, and chemoresistance signals', async () => {
    const res = await req('POST', '/api/v1/sandbox/benchmark-preview', {
      body: { benchmarkId: 'tumor_drug_response' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.sandboxMode, true);
    assert.equal(res.json.dataset.standardizedData, undefined);
    assert.equal(res.json.candidates.length, 2);
    assert.equal(res.json.plan.comparability.overallClassification, 'DIRECTLY_COMPARABLE');
    assert.equal(Object.keys(res.json.report.sections).length, 16);

    const byGene = Object.fromEntries(res.json.differentialExpression.genes.map((g) => [g.gene, g]));
    assert.equal(byGene.CDKN1A.direction, 'UP');
    assert.ok(byGene.CDKN1A.log2FoldChange > 2.5);
    assert.equal(byGene.ABCB1.direction, 'UP');
    assert.ok(byGene.ABCB1.log2FoldChange > 2.5);
    assert.equal(byGene.CASP3.direction, 'UP');
    assert.equal(byGene.MKI67.direction, 'DOWN');
    assert.ok(byGene.MKI67.log2FoldChange < -2.0);
    assert.equal(byGene.ACTB.direction, 'NS');
    assert.ok(Math.abs(byGene.ACTB.log2FoldChange) < 0.1);

    const sigPwIds = new Set(res.json.pathwayEnrichment.pathways.filter((p) => p.significant).map((p) => p.pathwayId));
    assert.ok(sigPwIds.has('R-HSA-1640170'));
    assert.ok(sigPwIds.has('HALLMARK_APOPTOSIS'));
    assert.ok(sigPwIds.has('HALLMARK_P53_PATHWAY'));
    assert.ok(sigPwIds.has('GO:0006977'));
    const effluxPw = res.json.pathwayEnrichment.pathways.find((p) => p.pathwayId === 'R-HSA-382556');
    assert.ok(effluxPw && effluxPw.significantOverlapCount === 7 && effluxPw.enrichmentScore > 0.7);
    const drugResMod = res.json.functionalComparison.modules.find((m) => m.id === 'func_drug_resistance');
    assert.ok(drugResMod && drugResMod.meanLog2FC > 2.0);

    // Deep Thinking Swanson ABC hypotheses included automatically in Step 7/8 report
    const dt = res.json.report.sections['13_biologicalInterpretation'].deepThinking;
    assert.ok(dt && dt.hypotheses.length >= 2);
    assert.ok(dt.hypotheses.some((h) => h.id === 'bridge_abcb1_chemoresistance_repurposing'));
    assert.ok(dt.hypotheses.some((h) => h.id === 'bridge_cdkn1a_mdm2_senolytic'));

    // Standalone Deep Thinking Lab API: AATF + PSPC1 -> NEAT1 Paraspeckle & GLP1R Repurposing
    const aatfRes = await req('POST', '/api/v1/deep-thinking/explore', {
      body: { genes: ['AATF', 'PSPC1'], enableLiveWebSearch: false },
    });
    assert.equal(aatfRes.status, 200);
    assert.ok(aatfRes.json.result.hypotheses.some((h) => h.id === 'bridge_aatf_pspc1_neat1'));
    assert.ok(aatfRes.json.result.graph.edges.length >= 2);

    const glpRes = await req('POST', '/api/v1/deep-thinking/explore', {
      body: { genes: ['GLP1R'], enableLiveWebSearch: false },
    });
    assert.equal(glpRes.status, 200);
    assert.ok(glpRes.json.result.hypotheses.some((h) => h.id === 'bridge_glp1r_repurposing'));
  });
});

describe('6. UCCA v1.1 Upgrade: MSigDB Hallmark 50, Custom .gmt, Permutation GSEA NES & 5 New Scientific Skills', () => {
  it('ships complete MSigDB Hallmark 50 (50 sets), 61 built-in sets, 17 registered skills, and parses custom .gmt', () => {
    assert.equal(MSIGDB_HALLMARK_50.length, 50);
    assert.equal(ALL_BUILTIN_GENE_SETS.length, 61);
    assert.equal(SKILL_CATALOG.length, 17);

    const customSets = parseGmtContent(
      'CUSTOM_ANTIVIRAL\tLab ISG panel\tISG15\tIFIT1\tMX1\tOAS1\tSTAT1\nEMPTY_LINE\tDesc\tONLY_ONE\n',
      'lab.gmt'
    );
    assert.equal(customSets.length, 1);
    assert.equal(customSets[0].id, 'CUSTOM_ANTIVIRAL');
    assert.equal(customSets[0].isCustom, true);
    assert.equal(customSets[0].genes.length, 5);
  });

  it('computes deterministic permutation-tested Pre-ranked GSEA NES, Leading-Edge, and scores Hallmark 50 + Custom .gmt', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'bulk_interferon_response.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'bulk_interferon_response.csv', buffer: buf });
    const ds = { id: 'ds_bulk', name: 'bulk', ...opt };
    const de = runBulkDifferentialExpression({
      datasets: [ds],
      refTarget: { datasetId: 'ds_bulk', sourceGroupKey: 'Control', label: 'Control' },
      queryTarget: { datasetId: 'ds_bulk', sourceGroupKey: 'IFN_Treated', label: 'IFN_Treated' },
    });

    const customSets = parseGmtContent('LAB_ISG_SET\tCustom ISG\tISG15\tIFIT1\tIFIT3\tMX1\tOAS1\tSTAT1', 'custom.gmt');
    const pw = runPathwayEnrichment({ deResult: de, customGeneSets: customSets });
    const hIfnAlpha = pw.pathways.find((p) => p.pathwayId === 'HALLMARK_INTERFERON_ALPHA_RESPONSE');
    const hG2m = pw.pathways.find((p) => p.pathwayId === 'HALLMARK_G2M_CHECKPOINT');
    const customHit = pw.pathways.find((p) => p.pathwayId === 'LAB_ISG_SET');

    assert.ok(hIfnAlpha && hIfnAlpha.nes > 1.2 && hIfnAlpha.gseaPValue <= 0.05);
    assert.ok(hIfnAlpha.leadingEdgeGenes.includes('ISG15'));
    assert.ok(hG2m && hG2m.nes < -1.0);
    assert.ok(customHit && customHit.isCustomGmt === true && customHit.nes > 1.2);

    // Determinism check: identical seed produces bit-exact ES/NES/pValue
    const ranked = de.genes.map((g) => ({ gene: g.gene, score: g.log2FoldChange })).sort((a, b) => b.score - a.score);
    const r1 = prerankedGseaPermutation(ranked, new Set(['ISG15', 'IFIT1', 'MX1', 'OAS1']), { nPerm: 200, seed: 42 });
    const r2 = prerankedGseaPermutation(ranked, new Set(['ISG15', 'IFIT1', 'MX1', 'OAS1']), { nPerm: 200, seed: 42 });
    assert.deepEqual(r1, r2);
  });

  it('infers activated STAT1/IRF7 and repressed E2F1/FOXM1 TF regulons, flags Cell-Cycle confounding, scores 6 Cell States, and builds Spearman Hub Network', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'bulk_interferon_response.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'bulk_interferon_response.csv', buffer: buf });
    const ds = { id: 'ds_bulk', name: 'bulk', ...opt };
    const refTarget = { datasetId: 'ds_bulk', sourceGroupKey: 'Control', label: 'Control' };
    const queryTarget = { datasetId: 'ds_bulk', sourceGroupKey: 'IFN_Treated', label: 'IFN_Treated' };
    const de = runBulkDifferentialExpression({ datasets: [ds], refTarget, queryTarget });

    // 1. Upstream TF Activity (ULM)
    const tfRes = runTfRegulonActivity({ deResult: de });
    const stat1 = tfRes.regulators.find((r) => r.tf === 'STAT1');
    const e2f1 = tfRes.regulators.find((r) => r.tf === 'E2F1');
    assert.ok(stat1 && stat1.activityScore > 2.5 && stat1.direction === 'ACTIVATED_IN_QUERY');
    assert.ok(e2f1 && e2f1.activityScore < -2.0 && e2f1.direction === 'REPRESSED_IN_QUERY');

    // 2. Cell Cycle Phase Scoring + Confounding Alert
    const cycleRes = runCellCycleScoring({ datasets: [ds], refTarget, queryTarget });
    assert.equal(cycleRes.confoundingAlert, true);
    assert.ok(cycleRes.g2mGenesDetected.length >= 3);
    assert.equal(cycleRes.groupSummaries.length, 2);

    // 3. Cell Fate & Stress State Assessment (6 core states)
    const stateRes = runCellStateAssessment({ datasets: [ds], refTarget, queryTarget, isScRna: false });
    assert.equal(stateRes.states.length, 6);
    assert.ok(stateRes.states.some((s) => s.status === 'SCORED' && s.refRankAuc !== null));

    // 4. Co-Expression Network & Hub Gene Discovery (Spearman)
    const netRes = runCoexpressionHubNetwork({ datasets: [ds], refTarget, queryTarget, deResult: de });
    assert.ok(netRes.edgeCount >= 10);
    assert.ok(netRes.moduleCount >= 1);
    assert.ok(netRes.hubGenes.length >= 5);
    assert.ok(netRes.hubGenes[0].weightedCentrality > 0);

    // Exact Spearman sanity check
    const sp = spearmanCorrelation([1, 2, 3, 4, 5, 6], [2, 4, 6, 8, 10, 12]);
    assert.ok(Math.abs(sp.rho - 1.0) < 1e-9);
  });

  it('infers directed Ligand-Receptor Cell-Cell Communication on PBMC scRNA-seq and refuses to fabricate absent pairs', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'scrna_pbmc_subset.csv', buffer: buf });
    const ds = { id: 'ds_sc', name: 'pbmc', ...opt };
    const targets = [
      { targetId: 't1', datasetId: 'ds_sc', sourceGroupKey: 'Cluster_A', label: 'T cells' },
      { targetId: 't2', datasetId: 'ds_sc', sourceGroupKey: 'Cluster_B', label: 'B cells' },
      { targetId: 't3', datasetId: 'ds_sc', sourceGroupKey: 'Cluster_C', label: 'Monocytes' },
    ];
    const comm = runCellCellCommunication({ datasets: [ds], targets });
    assert.ok(comm.testedPairsCount >= 2);
    assert.ok(comm.interactions.length >= 1);
    assert.ok(comm.interactions.some((i) => i.ligand === 'HLA-DRA' || i.ligand === 'S100A8'));

    // Dataset with no ligand-receptor pairs must return 0 interactions (never fabricate)
    const noLrCsv = 'gene_symbol,GrpA_1,GrpA_2,GrpB_1,GrpB_2\nACTB,100,110,105,95\nGAPDH,200,210,195,205\n';
    const noLrOpt = inspectAndOptimizeDataset({ filename: 'nolr.csv', buffer: Buffer.from(noLrCsv) });
    const dsNoLr = { id: 'ds_nolr', name: 'nolr', ...noLrOpt };
    const emptyComm = runCellCellCommunication({
      datasets: [dsNoLr],
      targets: [
        { targetId: 'a', datasetId: 'ds_nolr', sourceGroupKey: 'GrpA', label: 'GrpA' },
        { targetId: 'b', datasetId: 'ds_nolr', sourceGroupKey: 'GrpB', label: 'GrpB' },
      ],
    });
    assert.equal(emptyComm.testedPairsCount, 0);
    assert.equal(emptyComm.interactions.length, 0);
  });
});

describe('7. Cell Classification Root-Cause Audit Regression Suite (11 Cases)', () => {
  it('Case 1 (S1 / A1): classifies homogeneous single-population T cell dataset via AUCell rank-percentile without false K-means splitting', () => {
    const header = [
      'cell_id', 'CD3D', 'CD3E', 'CD3G', 'IL7R', 'TCF7', 'TRAC',
      'MS4A1', 'CD79A', 'LYZ', 'S100A8', 'CD14', 'COL1A1', 'EPCAM', 'PECAM1',
      'ACTB', 'GAPDH', 'RPL13A', 'B2M', 'TBP', 'HPRT1', 'UBC', 'GUSB', 'PPIA', 'YWHAZ',
    ];
    const rows = [header.join(',')];
    for (let i = 1; i <= 12; i += 1) {
      const jitter = (i % 3) - 1;
      rows.push([
        `Cell_${String(i).padStart(2, '0')}`,
        180 + jitter * 8, 165 + jitter * 7, 140 + jitter * 6, 150 + jitter * 6, 125 + jitter * 5, 135 + jitter * 5,
        1, 0, 1, 0, 0, 0, 1, 0,
        95 + jitter * 4, 85 + jitter * 4, 60 + jitter * 3, 55 + jitter * 3,
        22 + jitter, 18 + jitter, 20 + jitter, 14 + jitter, 16 + jitter, 15 + jitter,
      ].join(','));
    }
    const opt = inspectAndOptimizeDataset({ filename: 'pure_t_cells.csv', buffer: Buffer.from(rows.join('\n')) });
    assert.equal(opt.detectedModality, 'scrna_seq');
    assert.equal(opt.standardizedData.unsupervisedClustering.applied, false);
    assert.equal(Object.keys(opt.standardizedData.groupCounts).length, 1);

    const ds = { id: 'ds_s1', name: 'pure_t_cells', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    assert.equal(idRes.candidates.length, 1);
    assert.equal(idRes.candidates[0].ontologyId, 'CL:0000084');
    assert.equal(idRes.candidates[0].scoringMode, 'SINGLE_POPULATION_AUCELL_RANK');
    assert.ok(idRes.candidates[0].proposedLabel.includes('T cell'));
  });

  it('Case 2 (A2a): preserves already log_normalized matrices without double-log transformation', () => {
    const csv = [
      'gene_symbol,T_1,T_2,T_3,B_1,B_2,B_3',
      'CD3D,8.4,8.6,8.2,0.5,0.4,0.6',
      'CD3E,8.1,7.9,8.3,0.3,0.5,0.4',
      'IL7R,7.8,7.6,8.0,0.6,0.5,0.7',
      'TCF7,7.2,7.4,7.1,0.4,0.3,0.5',
      'MS4A1,0.4,0.3,0.5,8.7,8.5,8.9',
      'CD79A,0.5,0.4,0.6,8.3,8.1,8.4',
      'CD79B,0.3,0.5,0.4,7.9,8.0,7.8',
      'BANK1,0.4,0.4,0.3,7.1,7.3,7.0',
      'ACTB,9.1,9.0,9.2,9.1,9.2,9.0',
      'GAPDH,9.5,9.4,9.6,9.5,9.6,9.4',
    ].join('\n');
    const opt = inspectAndOptimizeDataset({ filename: 'log_norm_tb.csv', buffer: Buffer.from(csv) });
    assert.equal(opt.standardizedData.unitInfo.unit, 'log_normalized');

    const expr = computeGroupMeanExpression(opt.standardizedData, opt.detectedModality);
    assert.equal(expr.normalizationMethod, 'PRESERVED_LOG_NORMALIZED');
    assert.ok(Math.abs(expr.groupMeans.T.CD3D - 8.4) < 0.05);

    const ds = { id: 'ds_a2a', name: 'log_norm_tb', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    const byKey = Object.fromEntries(idRes.candidates.map((c) => [c.sourceGroupKey, c]));
    assert.equal(byKey.T.ontologyId, 'CL:0000084');
    assert.equal(byKey.B.ontologyId, 'CL:0000236');
  });

  it('Case 3 (A2b): preserves negative values in z_score_or_log_ratio matrices without zero-truncation', () => {
    const csv = [
      'gene_symbol,PopT_1,PopT_2,PopT_3,PopB_1,PopB_2,PopB_3',
      'CD3D,2.1,2.3,1.9,-1.8,-2.0,-1.7',
      'CD3E,1.9,2.1,2.0,-1.9,-1.7,-1.8',
      'IL7R,1.8,1.7,2.0,-1.6,-1.8,-1.5',
      'MS4A1,-1.9,-2.1,-1.8,2.2,2.0,2.3',
      'CD79A,-1.7,-1.8,-1.9,2.0,2.1,1.9',
      'CD79B,-1.8,-1.6,-1.7,1.9,1.8,2.0',
      'ACTB,0.05,-0.04,0.02,-0.02,0.04,-0.05',
      'GAPDH,-0.03,0.02,0.01,0.03,-0.01,-0.02',
    ].join('\n');
    const opt = inspectAndOptimizeDataset({ filename: 'zscore_tb.csv', buffer: Buffer.from(csv) });
    assert.equal(opt.standardizedData.unitInfo.unit, 'z_score_or_log_ratio');
    assert.equal(opt.standardizedData.unitInfo.hasNegatives, true);

    const expr = computeGroupMeanExpression(opt.standardizedData, opt.detectedModality);
    assert.equal(expr.normalizationMethod, 'PRESERVED_SIGNED_SCALE');
    assert.ok(expr.groupMeans.PopB.CD3D < -1.5, 'Negative z-scores must not be truncated to 0');

    const ds = { id: 'ds_a2b', name: 'zscore_tb', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    const byKey = Object.fromEntries(idRes.candidates.map((c) => [c.sourceGroupKey, c]));
    assert.equal(byKey.PopT.ontologyId, 'CL:0000084');
    assert.equal(byKey.PopB.ontologyId, 'CL:0000236');
  });

  it('Case 4 (A3): prevents Bulk composition-bias inversion on mouse_orthology_mismatch.csv via DESeq2 Median-of-Ratios', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'mouse_orthology_mismatch.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'mouse_orthology_mismatch.csv', buffer: buf });
    const expr = computeGroupMeanExpression(opt.standardizedData, opt.detectedModality);
    assert.equal(expr.normalizationMethod, 'DESEQ2_MEDIAN_OF_RATIOS_LOG2');

    const ds = { id: 'ds_a3', name: 'mouse_orthology_mismatch', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    const byKey = Object.fromEntries(idRes.candidates.map((c) => [c.sourceGroupKey, c]));

    assert.equal(byKey.Mouse_Ctrl.ontologyId, null, 'Unchanged Cd3d in Mouse_Ctrl must NOT falsely invert into a T cell call');
    assert.equal(byKey.Mouse_Ctrl.entityLevel, 'EXPERIMENTAL_GROUP');
    assert.equal(byKey.Mouse_Treat.entityLevel, 'EXPERIMENTAL_GROUP');
    assert.equal(byKey.Mouse_Treat.enrichedStateAnnotation?.ontologyId, 'GO:0060337');
  });

  it('Case 5 (S3): rejects 2% random noise between identical cohorts with zero false-positive cell-type calls', () => {
    const csv = [
      'gene_symbol,GrpA_1,GrpA_2,GrpA_3,GrpB_1,GrpB_2,GrpB_3',
      'CD3D,100,102,99,101,103,100',
      'CD3E,110,108,112,111,109,113',
      'IL7R,90,91,89,92,90,91',
      'MS4A1,120,122,119,118,121,119',
      'CD79A,130,128,131,129,127,130',
      'LYZ,150,152,149,151,148,150',
      'S100A8,140,141,139,142,139,140',
      'ACTB,1000,1010,995,1005,998,1002',
      'GAPDH,1200,1190,1210,1205,1195,1200',
    ].join('\n');
    const opt = inspectAndOptimizeDataset({ filename: 'noise_2pct.csv', buffer: Buffer.from(csv) });
    const ds = { id: 'ds_s3', name: 'noise_2pct', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    for (const c of idRes.candidates) {
      assert.equal(c.ontologyId, null);
      assert.equal(c.enrichedStateAnnotation, null);
    }
  });

  it('Case 6 (S4): blocks single-gene hijack when only one marker (e.g. CD3D or LYZ) is spiked', () => {
    const csv = [
      'gene_symbol,Ctrl_1,Ctrl_2,Ctrl_3,Spike_1,Spike_2,Spike_3',
      'CD3D,10,11,9,2500,2600,2450',
      'CD3E,15,14,16,15,16,14',
      'IL7R,20,19,21,20,21,19',
      'TCF7,18,17,19,18,19,17',
      'LYZ,500,510,490,25,24,26',
      'S100A8,22,21,23,22,23,21',
      'CD14,19,20,18,19,18,20',
      'ACTB,1500,1520,1480,1510,1490,1505',
      'GAPDH,1800,1790,1810,1805,1795,1800',
    ].join('\n');
    const opt = inspectAndOptimizeDataset({ filename: 'single_gene_hijack.csv', buffer: Buffer.from(csv) });
    const ds = { id: 'ds_s4', name: 'single_gene_hijack', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    for (const c of idRes.candidates) {
      assert.equal(c.ontologyId, null, `Group ${c.sourceGroupKey} must not be hijacked by a single elevated marker`);
    }
  });

  it('Case 7 (S5a): automatically clusters unlabeled cells_x_genes PBMC scRNA-seq (Cell_01..Cell_24) into T, B, Monocyte clusters', () => {
    const raw = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'), 'utf8').trim().split('\n');
    const headers = raw[0].split(',');
    const clusterIdx = headers.indexOf('cluster');
    const unlabeledLines = [
      headers.filter((_, idx) => idx !== clusterIdx).join(','),
      ...raw.slice(1).map((line) => line.split(',').filter((_, idx) => idx !== clusterIdx).join(',')),
    ];
    const opt = inspectAndOptimizeDataset({
      filename: 'unlabeled_pbmc_cells.csv',
      buffer: Buffer.from(unlabeledLines.join('\n')),
    });
    assert.equal(opt.detectedModality, 'scrna_seq');
    assert.equal(opt.standardizedData.unsupervisedClustering.applied, true);
    assert.equal(opt.standardizedData.unsupervisedClustering.k, 3);
    assert.ok(opt.standardizedData.unsupervisedClustering.silhouetteScore >= 0.45);

    const ds = { id: 'ds_s5a', name: 'unlabeled_pbmc_cells', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    assert.equal(idRes.candidates.length, 3);
    const ontoSet = new Set(idRes.candidates.map((c) => c.ontologyId));
    assert.ok(ontoSet.has('CL:0000084')); // T cell
    assert.ok(ontoSet.has('CL:0000236')); // B cell
    assert.ok(ontoSet.has('CL:0000576')); // Monocyte
    assert.ok(idRes.candidates.every((c) => c.selectionOrigin === 'AUTOMATIC_UNSUPERVISED_CLUSTERING'));
    assert.ok(idRes.candidates.every((c) => c.supportingEvidence.some((e) => e.summary.includes('自动无监督聚类结果'))));
  });

  it('Case 8 (S5b): automatically clusters unlabeled 10x barcode scRNA-seq (all n=1 barcode IDs) into 3 PBMC populations', () => {
    const raw = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'), 'utf8').trim().split('\n');
    const headers = raw[0].split(',');
    const clusterIdx = headers.indexOf('cluster');
    const bases = ['A', 'C', 'G', 'T'];
    const makeBarcode = (idx) => {
      // Base-4 encoding of a deterministic 32-bit mixed integer guarantees 24 distinct 16-bp 10x barcodes
      let v = ((idx * 2654435761) >>> 0) ^ 0x9e3779b9;
      let bc = '';
      for (let k = 0; k < 16; k += 1) {
        bc += bases[v & 3];
        v = (v >>> 2) ^ ((idx + k * 13) * 1664525);
      }
      return `${bc}-1`;
    };
    const barcodeLines = [
      ['barcode', ...headers.slice(1).filter((_, idx) => idx + 1 !== clusterIdx)].join(','),
      ...raw.slice(1).map((line, i) => {
        const cols = line.split(',').filter((_, idx) => idx !== clusterIdx);
        cols[0] = makeBarcode(i + 1);
        return cols.join(',');
      }),
    ];
    const opt = inspectAndOptimizeDataset({
      filename: 'tenx_barcodes_unlabeled.csv',
      buffer: Buffer.from(barcodeLines.join('\n')),
    });
    assert.equal(opt.detectedModality, 'scrna_seq');
    assert.equal(opt.standardizedData.samples.length, 24);
    assert.equal(opt.standardizedData.unsupervisedClustering.applied, true);
    assert.equal(opt.standardizedData.unsupervisedClustering.k, 3);

    const ds = { id: 'ds_s5b', name: 'tenx_barcodes_unlabeled', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    const ontoSet = new Set(idRes.candidates.map((c) => c.ontologyId));
    assert.ok(ontoSet.has('CL:0000084'));
    assert.ok(ontoSet.has('CL:0000236'));
    assert.ok(ontoSet.has('CL:0000576'));
    assert.ok(idRes.candidates.every((c) => c.selectionOrigin === 'AUTOMATIC_UNSUPERVISED_CLUSTERING'));
  });

  it('Case 9 (S6): enforces word-boundary conflict detection ("Fibroblast" vs "B cell") and withholds conflicting ontologyId', () => {
    const buf = fs.readFileSync(path.join(FIXTURES, 'scrna_pbmc_subset.csv'));
    const opt = inspectAndOptimizeDataset({ filename: 'scrna_pbmc_subset.csv', buffer: buf });
    const ds = { id: 'ds_s6', name: 'pbmc', ...opt };

    // "Fibroblast" contains letter "b" — must still trigger conflict against "B cell" and NOT bind CL:0000236
    const conflictRes = identifyCellCandidates({
      datasets: [ds],
      selectionMode: 'HYBRID',
      manualTargets: [{ sourceGroupKey: 'Cluster_B', label: 'Fibroblast' }],
    });
    const clusterB = conflictRes.candidates.find((c) => c.sourceGroupKey === 'Cluster_B');
    assert.equal(clusterB.conflictDetected, true);
    assert.equal(clusterB.ontologyId, null, 'Conflicting ontologyId must NOT be silently bound');

    // Valid alias "B lymphocyte" must match B cell without conflict and bind CL:0000236
    const aliasRes = identifyCellCandidates({
      datasets: [ds],
      selectionMode: 'HYBRID',
      manualTargets: [{ sourceGroupKey: 'Cluster_B', label: 'B lymphocyte' }],
    });
    const clusterBAlias = aliasRes.candidates.find((c) => c.sourceGroupKey === 'Cluster_B');
    assert.equal(clusterBAlias.conflictDetected, false);
    assert.equal(clusterBAlias.ontologyId, 'CL:0000236');
    assert.equal(labelsMatchOntology('Fibroblast', { label: 'B cell', aliases: ['b lymphocyte'] }), false);
  });

  it('Case 10 (S7 & S8): parses prefix/middle donor sample names cleanly and does not misclassify single_replicate.csv Bulk as scRNA-seq', () => {
    assert.equal(inferGroupFromSampleName('Donor1_Tumor'), 'Tumor');
    assert.equal(inferGroupFromSampleName('Patient2_Normal'), 'Normal');
    assert.equal(inferGroupFromSampleName('P01_Treated'), 'Treated');
    assert.equal(inferGroupFromSampleName('Rep1_Ctrl'), 'Ctrl');
    assert.equal(inferGroupFromSampleName('Tumor_Donor1_Rep2'), 'Tumor');
    assert.equal(inferGroupFromSampleName('IFN_Treated_3'), 'IFN_Treated');

    const csv = [
      'gene_symbol,Donor1_Tumor,Donor2_Tumor,Patient1_Normal,Patient2_Normal',
      'ISG15,520,540,40,45',
      'ACTB,2100,2050,2080,2120',
      'GAPDH,2600,2550,2590,2610',
    ].join('\n');
    const opt = inspectAndOptimizeDataset({ filename: 'single_replicate.csv', buffer: Buffer.from(csv) });
    assert.equal(opt.detectedModality, 'bulk_rnaseq', 'Filename containing "single" must NOT override genes_x_samples Bulk modality');
    assert.deepEqual(opt.standardizedData.groupCounts, { Tumor: 2, Normal: 2 });
  });

  it('Case 11 (S9): preserves Bulk EXPERIMENTAL_GROUP entityLevel isolation and yields DIRECTLY_COMPARABLE when only one cohort has enriched state', () => {
    const csv = [
      'gene_symbol,Baseline_1,Baseline_2,Baseline_3,ActiveIFN_1,ActiveIFN_2,ActiveIFN_3',
      'ISG15,20,22,19,950,980,920',
      'IFIT1,18,16,20,860,890,840',
      'IFIT3,15,17,14,720,750,700',
      'MX1,25,24,27,1100,1080,1150',
      'OAS1,14,15,13,610,630,590',
      'ACTB,2000,2040,1980,2010,2030,1990',
      'GAPDH,2500,2480,2520,2490,2510,2505',
      'RPL13A,1600,1620,1590,1610,1595,1605',
      'B2M,1400,1380,1420,1395,1410,1405',
      'TBP,420,410,430,415,425,418',
      'HPRT1,380,390,375,385,378,388',
      'UBC,900,910,895,905,890,912',
    ].join('\n');
    const opt = inspectAndOptimizeDataset({ filename: 'bulk_state_isolation.csv', buffer: Buffer.from(csv) });
    const ds = { id: 'ds_s9', name: 'bulk_state_isolation', ...opt };
    const idRes = identifyCellCandidates({ datasets: [ds], selectionMode: 'AUTOMATIC' });
    const byKey = Object.fromEntries(idRes.candidates.map((c) => [c.sourceGroupKey, c]));

    assert.equal(byKey.Baseline.entityLevel, 'EXPERIMENTAL_GROUP');
    assert.equal(byKey.ActiveIFN.entityLevel, 'EXPERIMENTAL_GROUP');
    assert.equal(byKey.Baseline.enrichedStateAnnotation, null);
    assert.equal(byKey.ActiveIFN.enrichedStateAnnotation?.ontologyId, 'GO:0060337');

    const targets = resolveComparisonTargets(idRes.candidates, [ds]);
    const comp = assessComparability(targets, [ds]);
    assert.equal(comp.overallClassification, 'DIRECTLY_COMPARABLE');
  });
});

