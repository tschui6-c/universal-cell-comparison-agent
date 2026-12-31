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
import { inspectAndOptimizeDataset } from '../../src_server/optimization/engine.js';
import { identifyCellCandidates } from '../../src_server/cell_selection/engine.js';
import { assessComparability, buildAndValidateComparisonPlan, resolveComparisonTargets } from '../../src_server/planning/engine.js';
import { benjaminiHochberg, hypergeomUpperTail, mannWhitneyU, welchTTest } from '../../src_server/skills/stats.js';
import { runBulkDifferentialExpression, runPathwayEnrichment, runScRnaDifferentialExpression } from '../../src_server/skills/registry.js';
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

    // 2. Attach benchmark dataset
    const attached = await req('POST', `/api/v1/comparisons/${cmpId}/datasets`, {
      token: researcher,
      body: { benchmarkId: 'bulk_interferon_response', sensitivityTier: 'PUBLIC' },
    });
    assert.equal(attached.status, 201);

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

    const planConfirm = await req('POST', `/api/v1/comparisons/${cmpId}/plan/confirm`, {
      token: researcher,
      body: { overrides: { fdrThreshold: 0.05, log2FcThreshold: 1.0 } },
    });
    assert.equal(planConfirm.status, 200);

    // 6. Execute scientific analysis & fetch 16-section report
    const executed = await req('POST', `/api/v1/comparisons/${cmpId}/execute`, { token: researcher });
    assert.equal(executed.status, 200);
    assert.equal(executed.json.comparison.state, 'COMPLETED');

    const reportRes = await req('GET', `/api/v1/comparisons/${cmpId}/report`, { token: researcher });
    assert.equal(reportRes.status, 200);
    assert.equal(Object.keys(reportRes.json.report.sections).length, 16);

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
});
