import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireDeveloper } from './src_server/auth/middleware.js';
import { getDb, rawArtifactStore } from './src_server/storage/store.js';
import { safeFetchBiologicalUrl } from './src_server/ingestion/urlSecurity.js';
import {
  BUILTIN_BENCHMARKS,
  CONNECTOR_CATALOG,
  loadBuiltinBenchmark,
  queryPublicDatabase,
} from './src_server/ingestion/publicDatabases.js';
import { inspectAndOptimizeDataset } from './src_server/optimization/engine.js';
import { identifyCellCandidates } from './src_server/cell_selection/engine.js';
import {
  buildAndValidateComparisonPlan,
  resolveComparisonTargets,
} from './src_server/planning/engine.js';
import {
  CURATED_GO_REACTOME_PATHWAYS,
  DEEP_THINKING_PRESETS,
  MSIGDB_HALLMARK_50,
  SKILL_CATALOG,
  parseGmtContent,
  runBulkDifferentialExpression,
  runDeepThinkingDiscovery,
  runFunctionalComparison,
  runMetabolicComparison,
  runPathwayEnrichment,
  runScRnaDifferentialExpression,
} from './src_server/skills/registry.js';
import {
  runCellCellCommunication,
  runCellCycleScoring,
  runCellStateAssessment,
  runCoexpressionHubNetwork,
  runTfRegulonActivity,
} from './src_server/skills/advancedSkills.js';
import { computeRouter } from './src_server/compute/router.js';
import { evaluatePrivacyRouting, recordAuditLog } from './src_server/privacy/router.js';
import {
  approveSuggestion,
  createManualOrDetectedSuggestion,
  getActiveConfiguration,
  getDeveloperDashboardSummary,
  rejectSuggestion,
  reviewSuggestion,
  rollbackConfiguration,
} from './src_server/monitoring/engine.js';
import {
  attachAndOptimizeDataset,
  attachCustomGmtGeneSets,
  confirmComparisonPlan,
  confirmComparisonTargets,
  confirmOptimizationCheckpoint,
  createComparison,
  executeComparisonWorkflow,
  generateComparisonPlan,
  loadComparisonDatasets,
  recordResearcherFeedback,
  runCellIdentification,
} from './src_server/orchestrator/engine.js';
import { exportDifferentialExpressionCsv, generateComparisonReport } from './src_server/reports/generator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MiB per file upload
});

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());
  app.use(express.json({ limit: '5mb' }));

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Helper to fetch owner-scoped comparison
  async function getOwnedComparison(comparisonId, ownerId) {
    const db = getDb();
    const snap = await db.collection('comparisons').doc(comparisonId).get();
    if (!snap.exists) return null;
    const data = snap.data();
    if (data.ownerId !== ownerId) return 'FORBIDDEN';
    return data;
  }

  // =========================================================================
  // PUBLIC SYSTEM CAPABILITIES & HEALTH (No private user data exposed)
  // =========================================================================
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'healthy',
      service: 'universal-cell-comparison-agent',
      version: '1.1.0',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/system/overview', optionalAuth, async (req, res) => {
    res.json({
      platform: 'Universal Cell Comparison Agent (UCCA)',
      version: '1.1.0',
      computeInventory: computeRouter.getInventory(),
      storageStatus: rawArtifactStore.getStatus(),
      skillRegistry: SKILL_CATALOG,
      geneSetLibrary: {
        hallmark50Count: MSIGDB_HALLMARK_50.length,
        goReactomeCount: CURATED_GO_REACTOME_PATHWAYS.length,
        supportsCustomGmt: true,
      },
      databaseConnectors: CONNECTOR_CATALOG,
      benchmarks: BUILTIN_BENCHMARKS,
      deepThinkingPresets: DEEP_THINKING_PRESETS,
      authenticatedUser: req.user
        ? {
            uid: req.user.uid,
            email: req.user.email,
            name: req.user.name,
            role: req.user.role,
          }
        : null,
    });
  });

  // Standalone Deep Thinking Lab Endpoint (Public gene symbols ONLY — zero private matrix egress)
  app.post('/api/v1/deep-thinking/explore', optionalAuth, async (req, res) => {
    try {
      const schema = z.object({
        genes: z.array(z.string().min(1).max(32)).min(1).max(12),
        researchContext: z.string().max(1000).optional(),
        enableLiveWebSearch: z.boolean().optional(),
      });
      const body = schema.parse(req.body);
      const result = await runDeepThinkingDiscovery({
        seedGenes: body.genes,
        researchContext: body.researchContext || '',
        allowExternalLookup: body.enableLiveWebSearch !== false,
      });
      return res.json({ result });
    } catch (err) {
      return res.status(400).json({ error: 'DEEP_THINKING_FAILED', message: err.message });
    }
  });

  // Public read-only live preview of built-in reference benchmark (stateless, zero private persistence)
  app.post('/api/v1/sandbox/benchmark-preview', async (req, res) => {
    try {
      const benchmarkId = String(req.body?.benchmarkId || 'bulk_interferon_response');
      const customGmtText = req.body?.customGmtText ? String(req.body.customGmtText) : '';
      const customGeneSets = customGmtText ? parseGmtContent(customGmtText, 'Sandbox Custom GMT') : [];

      const loaded = loadBuiltinBenchmark(benchmarkId);
      if (!loaded) {
        return res.status(404).json({ error: 'BENCHMARK_NOT_FOUND', message: 'Unknown benchmark dataset.' });
      }
      const opt = inspectAndOptimizeDataset({
        filename: loaded.meta.filename,
        buffer: loaded.buffer,
        sourceType: 'BENCHMARK',
      });
      const dsObj = {
        id: `bench_${benchmarkId}`,
        name: loaded.meta.name,
        sourceType: 'BENCHMARK',
        sourceOrigin: loaded.meta.sourceProvenance,
        sensitivityTier: 'PUBLIC',
        sha256: crypto.createHash('sha256').update(loaded.buffer).digest('hex'),
        detectedFormat: opt.detectedFormat,
        detectedModality: opt.detectedModality,
        speciesInfo: opt.speciesInfo,
        optimizationReport: opt.optimizationReport,
        standardizedData: opt.standardizedData,
        createdAt: new Date().toISOString(),
      };
      const idResult = identifyCellCandidates({ datasets: [dsObj], selectionMode: 'AUTOMATIC' });
      const resolvedTargets = resolveComparisonTargets(
        idResult.candidates.map((c) => ({ ...c, action: 'CONFIRM' })),
        [dsObj]
      );
      const plan = buildAndValidateComparisonPlan({
        comparisonId: `sandbox_${benchmarkId}`,
        researchObjective: `Reference benchmark evaluation on ${loaded.meta.name}`,
        targets: resolvedTargets,
        datasets: [dsObj],
        privacyTier: 'PRIVATE_CLOUD',
      });

      const isSc = opt.detectedModality === 'scrna_seq';
      const primaryDe =
        resolvedTargets.length >= 2
          ? isSc
            ? runScRnaDifferentialExpression({
                datasets: [dsObj],
                refTarget: resolvedTargets[0],
                queryTarget: resolvedTargets[1],
                parameters: plan.parameters,
              })
            : runBulkDifferentialExpression({
                datasets: [dsObj],
                refTarget: resolvedTargets[0],
                queryTarget: resolvedTargets[1],
                parameters: plan.parameters,
              })
          : null;

      const pathwayEnrichment = primaryDe
        ? runPathwayEnrichment({ deResult: primaryDe, customGeneSets })
        : null;
      const functionalComparison = primaryDe ? runFunctionalComparison({ deResult: primaryDe }) : null;
      const metabolicComparison = primaryDe
        ? runMetabolicComparison({ deResult: primaryDe, modality: opt.detectedModality })
        : null;
      const tfRegulonActivity = primaryDe ? runTfRegulonActivity({ deResult: primaryDe }) : null;
      const cellCellCommunication =
        resolvedTargets.length >= 2
          ? runCellCellCommunication({ datasets: [dsObj], targets: resolvedTargets })
          : null;
      const cellCycleScoring =
        resolvedTargets.length >= 2
          ? runCellCycleScoring({
              datasets: [dsObj],
              refTarget: resolvedTargets[0],
              queryTarget: resolvedTargets[1],
            })
          : null;
      const cellStateAssessment =
        resolvedTargets.length >= 2
          ? runCellStateAssessment({
              datasets: [dsObj],
              refTarget: resolvedTargets[0],
              queryTarget: resolvedTargets[1],
              isScRna: isSc,
            })
          : null;
      const coexpressionHubNetwork =
        resolvedTargets.length >= 2
          ? runCoexpressionHubNetwork({
              datasets: [dsObj],
              refTarget: resolvedTargets[0],
              queryTarget: resolvedTargets[1],
              deResult: primaryDe,
            })
          : null;
      const deepThinking = primaryDe
        ? await runDeepThinkingDiscovery({
            deResult: primaryDe,
            researchContext: loaded.meta.description,
            allowExternalLookup: false,
          })
        : null;

      const mockComparison = {
        id: `sandbox_${benchmarkId}`,
        title: loaded.meta.name,
        researchObjective: `Reference validation preview: ${loaded.meta.description}`,
        selectionMode: 'AUTOMATIC',
        privacyTier: 'PRIVATE_CLOUD',
        targets: resolvedTargets,
        candidates: idResult.candidates,
        checkpoints: [],
      };

      const report = generateComparisonReport({
        comparison: mockComparison,
        datasets: [dsObj],
        plan,
        executionResults: {
          differentialExpression: primaryDe ? [primaryDe] : [],
          pathwayEnrichment,
          functionalComparison,
          metabolicComparison,
          tfRegulonActivity,
          cellCellCommunication,
          cellCycleScoring,
          cellStateAssessment,
          coexpressionHubNetwork,
          proteinAndLiterature: { uniprotAnnotations: [], literatureCitations: [] },
          deepThinking,
          telemetry: [],
        },
      });

      return res.json({
        sandboxMode: true,
        benchmark: loaded.meta,
        dataset: { ...dsObj, standardizedData: undefined },
        optimizationReport: opt.optimizationReport,
        candidates: idResult.candidates,
        targets: resolvedTargets,
        plan,
        differentialExpression: primaryDe,
        pathwayEnrichment,
        functionalComparison,
        tfRegulonActivity,
        cellCellCommunication,
        cellCycleScoring,
        cellStateAssessment,
        coexpressionHubNetwork,
        deepThinking,
        report,
      });
    } catch (err) {
      return res.status(400).json({ error: 'BENCHMARK_ERROR', message: err.message });
    }
  });

  // =========================================================================
  // AUTHENTICATED RESEARCHER WORKFLOW APIs (§17 REST Contract)
  // =========================================================================
  app.get('/api/v1/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  app.get('/api/v1/comparisons', requireAuth, async (req, res) => {
    try {
      const db = getDb();
      const snap = await db.collection('comparisons').where('ownerId', '==', req.user.uid).get();
      const items = snap.docs
        .map((d) => d.data())
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      res.json({ comparisons: items });
    } catch (err) {
      res.status(500).json({ error: 'LIST_FAILED', message: err.message });
    }
  });

  // POST /api/v1/comparisons
  app.post('/api/v1/comparisons', requireAuth, async (req, res) => {
    try {
      const schema = z.object({
        title: z.string().min(2).max(200),
        researchObjective: z.string().min(5).max(4000),
        selectionMode: z.enum(['MANUAL', 'AUTOMATIC', 'HYBRID']).optional(),
        privacyTier: z.enum(['USER_LOCAL', 'INSTITUTION_SERVER', 'PRIVATE_CLOUD', 'EXTERNAL_SERVICE']).optional(),
      });
      const body = schema.parse(req.body);
      const comparison = await createComparison({ ownerId: req.user.uid, ...body });
      res.status(201).json({ comparison });
    } catch (err) {
      res.status(400).json({ error: 'CREATE_COMPARISON_FAILED', message: err.message });
    }
  });

  app.get('/api/v1/comparisons/:id', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    const datasets = await loadComparisonDatasets(req.user.uid, cmp.datasetIds);
    res.json({
      comparison: cmp,
      datasets: datasets.map((d) => ({ ...d, standardizedData: undefined })),
    });
  });

  // POST /api/v1/comparisons/:id/datasets — Supports File Upload, SSRF-Safe URL, Benchmark, or Combined Input
  app.post('/api/v1/comparisons/:id/datasets', requireAuth, upload.single('file'), async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      const sensitivityTier = ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED_PHI'].includes(req.body?.sensitivityTier)
        ? req.body.sensitivityTier
        : 'INTERNAL';
      const userAnnotations = req.body?.annotations
        ? typeof req.body.annotations === 'string'
          ? JSON.parse(req.body.annotations)
          : req.body.annotations
        : {};

      let filename;
      let buffer;
      let sourceType;
      let sourceOrigin;

      if (req.file) {
        filename = req.file.originalname;
        buffer = req.file.buffer;
        sourceType = 'FILE_UPLOAD';
        sourceOrigin = `User File Upload (${req.file.originalname})`;
      } else if (req.body?.benchmarkId) {
        const loaded = loadBuiltinBenchmark(req.body.benchmarkId);
        if (!loaded) return res.status(404).json({ error: 'BENCHMARK_NOT_FOUND', message: 'Unknown benchmark ID.' });
        filename = loaded.meta.filename;
        buffer = loaded.buffer;
        sourceType = 'BENCHMARK';
        sourceOrigin = loaded.meta.sourceProvenance;
      } else if (req.body?.url) {
        try {
          const fetched = await safeFetchBiologicalUrl(req.body.url);
          filename = req.body.name || fetched.filename;
          buffer = fetched.buffer;
          sourceType = 'URL';
          sourceOrigin = fetched.finalUrl;
          await recordAuditLog({
            actorUid: req.user.uid,
            action: 'URL_INGESTION_FETCH',
            decision: 'ALLOW',
            resourceType: 'comparison',
            resourceId: cmp.id,
            reason: `Validated HTTPS URL ingestion (${fetched.sizeBytes} bytes).`,
          });
        } catch (ssrfErr) {
          await recordAuditLog({
            actorUid: req.user.uid,
            action: 'URL_INGESTION_SSRF_CHECK',
            decision: 'DENY',
            resourceType: 'comparison',
            resourceId: cmp.id,
            reason: ssrfErr.message,
          });
          return res.status(400).json({ error: 'URL_SECURITY_REJECTED', message: ssrfErr.message });
        }
      } else if (req.body?.inlineText && req.body?.filename) {
        filename = String(req.body.filename);
        buffer = Buffer.from(String(req.body.inlineText), 'utf8');
        sourceType = 'FILE_UPLOAD';
        sourceOrigin = `Inline pasted matrix (${filename})`;
      } else {
        return res.status(400).json({
          error: 'MISSING_INPUT',
          message: 'Provide a multipart file, secure HTTPS url, benchmarkId, or inlineText + filename.',
        });
      }

      const storageMeta = rawArtifactStore.saveImmutable(req.user.uid, filename, buffer);
      const result = await attachAndOptimizeDataset({
        comparison: cmp,
        ownerId: req.user.uid,
        filename,
        buffer,
        sourceType,
        sourceOrigin,
        sensitivityTier,
        storageMeta,
        userAnnotations,
      });

      res.status(201).json({
        dataset: { ...result.dataset, standardizedData: undefined },
        optimizationReport: result.dataset.optimizationReport,
        comparison: result.comparison,
      });
    } catch (err) {
      res.status(400).json({ error: 'INGESTION_OPTIMIZATION_FAILED', message: err.message });
    }
  });

  // POST /api/v1/comparisons/:id/gene-sets — Attach custom Broad Institute .gmt gene sets
  app.post('/api/v1/comparisons/:id/gene-sets', requireAuth, upload.single('file'), async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      let gmtText = '';
      let sourceName = 'Custom User GMT';
      if (req.file) {
        gmtText = req.file.buffer.toString('utf8');
        sourceName = req.file.originalname || 'Uploaded GMT';
      } else if (req.body?.gmtText) {
        gmtText = String(req.body.gmtText);
        sourceName = String(req.body.sourceName || 'Pasted Custom GMT');
      } else {
        return res.status(400).json({ error: 'MISSING_GMT', message: 'Upload a .gmt file or provide gmtText.' });
      }

      const result = await attachCustomGmtGeneSets({ comparison: cmp, gmtText, sourceName });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: 'GMT_PARSE_FAILED', message: err.message });
    }
  });

  // POST /api/v1/comparisons/:id/optimize-data (Confirm Checkpoint 1 / re-inspect)
  app.post('/api/v1/comparisons/:id/optimize-data', requireAuth, async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      const updated = await confirmOptimizationCheckpoint({
        comparison: cmp,
        ownerId: req.user.uid,
        approvedMappings: req.body?.approvedMappings || {},
        speciesOverride: req.body?.speciesOverride || null,
        feedbackNote: req.body?.feedbackNote || '',
      });
      res.json({ comparison: updated });
    } catch (err) {
      res.status(400).json({ error: 'OPTIMIZE_CONFIRM_FAILED', message: err.message });
    }
  });

  // GET /api/v1/comparisons/:id/optimization-report
  app.get('/api/v1/comparisons/:id/optimization-report', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    const datasets = await loadComparisonDatasets(req.user.uid, cmp.datasetIds);
    res.json({
      comparisonId: cmp.id,
      reports: datasets.map((d) => ({
        datasetId: d.id,
        name: d.name,
        sha256: d.sha256,
        sensitivityTier: d.sensitivityTier,
        sourceType: d.sourceType,
        optimizationReport: d.optimizationReport,
      })),
    });
  });

  // POST /api/v1/comparisons/:id/identify
  app.post('/api/v1/comparisons/:id/identify', requireAuth, async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      const result = await runCellIdentification({
        comparison: cmp,
        ownerId: req.user.uid,
        selectionMode: req.body?.selectionMode,
        manualTargets: req.body?.manualTargets || [],
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: 'IDENTIFICATION_FAILED', message: err.message });
    }
  });

  // GET /api/v1/comparisons/:id/candidates
  app.get('/api/v1/comparisons/:id/candidates', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    res.json({ comparisonId: cmp.id, selectionMode: cmp.selectionMode, candidates: cmp.candidates || [] });
  });

  // POST /api/v1/comparisons/:id/confirm-targets (Resolve Checkpoint 2)
  app.post('/api/v1/comparisons/:id/confirm-targets', requireAuth, async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      const updated = await confirmComparisonTargets({
        comparison: cmp,
        ownerId: req.user.uid,
        confirmedTargets: req.body?.targets || [],
        saveProfiles: req.body?.saveProfiles !== false,
        feedbackNote: req.body?.feedbackNote || '',
      });
      res.json({ comparison: updated });
    } catch (err) {
      res.status(400).json({ error: 'CONFIRM_TARGETS_FAILED', message: err.message });
    }
  });

  // GET /api/v1/comparisons/:id/availability
  app.get('/api/v1/comparisons/:id/availability', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    res.json({
      comparisonId: cmp.id,
      availability: cmp.availabilityRecords || [],
      comparability: cmp.comparabilityAssessments || null,
    });
  });

  // POST /api/v1/comparisons/:id/plan
  app.post('/api/v1/comparisons/:id/plan', requireAuth, async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      const result = await generateComparisonPlan({
        comparison: cmp,
        ownerId: req.user.uid,
        userOverrides: req.body?.overrides || {},
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: 'PLANNING_FAILED', message: err.message });
    }
  });

  // GET /api/v1/comparisons/:id/plan
  app.get('/api/v1/comparisons/:id/plan', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    res.json({ comparisonId: cmp.id, plan: cmp.plan || null });
  });

  // POST /api/v1/comparisons/:id/plan/confirm (Resolve Checkpoint 3)
  app.post('/api/v1/comparisons/:id/plan/confirm', requireAuth, async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      const updated = await confirmComparisonPlan({
        comparison: cmp,
        ownerId: req.user.uid,
        userOverrides: req.body?.overrides || {},
        feedbackNote: req.body?.feedbackNote || '',
      });
      res.json({ comparison: updated });
    } catch (err) {
      res.status(400).json({ error: 'PLAN_CONFIRM_FAILED', message: err.message });
    }
  });

  // POST /api/v1/comparisons/:id/execute
  app.post('/api/v1/comparisons/:id/execute', requireAuth, async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });

      const updated = await executeComparisonWorkflow({ comparison: cmp, ownerId: req.user.uid });
      res.json({ comparison: updated });
    } catch (err) {
      res.status(400).json({ error: 'EXECUTION_FAILED', message: err.message });
    }
  });

  // POST /api/v1/comparisons/:id/cancel
  app.post('/api/v1/comparisons/:id/cancel', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    const db = getDb();
    const now = new Date().toISOString();
    const updated = { ...cmp, state: 'CANCELLED', updatedAt: now };
    await db.collection('comparisons').doc(cmp.id).set(updated);
    res.json({ comparison: updated });
  });

  // POST /api/v1/comparisons/:id/feedback (Researcher Feedback Loop -> Track B)
  app.post('/api/v1/comparisons/:id/feedback', requireAuth, async (req, res) => {
    try {
      const cmp = await getOwnedComparison(req.params.id, req.user.uid);
      if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
      if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
      const result = await recordResearcherFeedback({
        comparison: cmp,
        rating: req.body?.rating,
        category: req.body?.category,
        comment: req.body?.comment,
        stage: req.body?.stage || 'POST_REPORT',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: 'FEEDBACK_FAILED', message: err.message });
    }
  });

  // GET /api/v1/comparisons/:id/status
  app.get('/api/v1/comparisons/:id/status', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    res.json({
      comparisonId: cmp.id,
      state: cmp.state,
      stageIndex: cmp.stageIndex,
      checkpoints: cmp.checkpoints || [],
      executionSummary: cmp.executionSummary || null,
      executionLogs: cmp.executionLogs || [],
      updatedAt: cmp.updatedAt,
    });
  });

  // GET /api/v1/comparisons/:id/results
  app.get('/api/v1/comparisons/:id/results', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    res.json({ comparisonId: cmp.id, state: cmp.state, results: cmp.results || null });
  });

  // GET /api/v1/comparisons/:id/report (supports ?format=csv or json)
  app.get('/api/v1/comparisons/:id/report', requireAuth, async (req, res) => {
    const cmp = await getOwnedComparison(req.params.id, req.user.uid);
    if (!cmp) return res.status(404).json({ error: 'NOT_FOUND', message: 'Comparison not found.' });
    if (cmp === 'FORBIDDEN') return res.status(403).json({ error: 'FORBIDDEN', message: 'Access denied.' });
    if (!cmp.report) return res.status(404).json({ error: 'REPORT_NOT_READY', message: 'Execute the comparison first.' });

    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ucca_de_${cmp.id}.csv"`);
      return res.send(exportDifferentialExpressionCsv(cmp.report));
    }
    return res.json({ comparisonId: cmp.id, report: cmp.report });
  });

  // =========================================================================
  // DATASETS, CELL PROFILES & PUBLIC DATABASE CONNECTORS
  // =========================================================================
  app.get('/api/v1/datasets', requireAuth, async (req, res) => {
    const db = getDb();
    const snap = await db.collection('datasets').where('ownerId', '==', req.user.uid).get();
    const datasets = snap.docs
      .map((d) => ({ ...d.data(), standardizedData: undefined }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.json({ datasets });
  });

  app.get('/api/v1/datasets/:id/raw', requireAuth, async (req, res) => {
    const db = getDb();
    const snap = await db.collection('datasets').doc(req.params.id).get();
    if (!snap.exists) return res.status(404).json({ error: 'NOT_FOUND' });
    const ds = snap.data();
    if (ds.ownerId !== req.user.uid) return res.status(403).json({ error: 'FORBIDDEN' });
    const raw = rawArtifactStore.readImmutable(req.user.uid, ds.storageKey);
    if (!raw) return res.status(404).json({ error: 'RAW_OBJECT_NOT_FOUND' });
    res.setHeader('Content-Disposition', `attachment; filename="${ds.name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.setHeader('X-Content-SHA256', ds.sha256);
    res.send(raw);
  });

  app.get('/api/v1/cell-profiles', requireAuth, async (req, res) => {
    const db = getDb();
    const snap = await db.collection('cell_profiles').where('ownerId', '==', req.user.uid).get();
    res.json({ profiles: snap.docs.map((d) => d.data()) });
  });

  app.get('/api/v1/databases/query', requireAuth, async (req, res) => {
    try {
      const connector = String(req.query.connector || 'ncbi_geo');
      const q = String(req.query.q || '');
      const result = await queryPublicDatabase(connector, q);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: 'PUBLIC_DB_QUERY_FAILED', message: err.message });
    }
  });

  // =========================================================================
  // PRIVACY GRANTS & 3-LEVEL EXTERNAL WHITELIST MANAGEMENT (§10)
  // =========================================================================
  app.get('/api/v1/privacy/grants', requireAuth, async (req, res) => {
    const db = getDb();
    const snap = await db.collection('privacy_grants').where('ownerId', '==', req.user.uid).get();
    res.json({ grants: snap.docs.map((d) => d.data()) });
  });

  app.post('/api/v1/privacy/grants', requireAuth, async (req, res) => {
    try {
      const schema = z.object({
        provider: z.string().min(2).max(80),
        serviceModelId: z.string().min(2).max(120),
        noTrainingVerified: z.boolean(),
        retentionPolicy: z.enum(['ZERO_RETENTION', 'NO_TRAINING_STANDARD_RETENTION']),
        allowedDataCategories: z.array(z.string()).min(1),
        allowedFields: z.array(z.string()).min(1),
        purpose: z.string().min(3).max(400),
        taskScopeId: z.string().nullable().optional(),
        expiresInDays: z.number().min(1).max(365).default(30),
      });
      const body = schema.parse(req.body);

      // Fail-closed: prohibit raw matrices or patient PII in external grant creation
      const forbidden = [...body.allowedDataCategories, ...body.allowedFields].filter((f) =>
        ['raw_expression_matrix', 'raw_counts', 'patient_pii'].includes(f)
      );
      if (forbidden.length > 0) {
        return res.status(400).json({
          error: 'PRIVACY_POLICY_VIOLATION',
          message: `Cannot authorize external transfer of prohibited data categories: ${forbidden.join(', ')}.`,
        });
      }
      if (!body.noTrainingVerified) {
        return res.status(400).json({
          error: 'NO_TRAINING_POLICY_REQUIRED',
          message: 'External providers MUST have verified no-training policies before whitelisting.',
        });
      }

      const db = getDb();
      const id = `grt_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date();
      const expiresAt = new Date(now.getTime() + body.expiresInDays * 86400 * 1000).toISOString();
      const grant = {
        id,
        ownerId: req.user.uid,
        provider: body.provider,
        serviceModelId: body.serviceModelId,
        noTrainingVerified: body.noTrainingVerified,
        retentionPolicy: body.retentionPolicy,
        allowedDataCategories: body.allowedDataCategories,
        allowedFields: body.allowedFields,
        purpose: body.purpose,
        taskScopeId: body.taskScopeId || null,
        status: 'ACTIVE',
        expiresAt,
        createdAt: now.toISOString(),
      };
      await db.collection('privacy_grants').doc(id).set(grant);
      await recordAuditLog({
        actorUid: req.user.uid,
        action: 'EXTERNAL_GRANT_CREATED',
        decision: 'ALLOW',
        resourceType: 'privacy_grant',
        resourceId: id,
        reason: `3-level grant created for ${grant.provider}/${grant.serviceModelId} (${grant.retentionPolicy}).`,
        metadata: { provider: grant.provider },
      });
      res.status(201).json({ grant });
    } catch (err) {
      res.status(400).json({ error: 'GRANT_CREATE_FAILED', message: err.message });
    }
  });

  app.post('/api/v1/privacy/grants/:id/revoke', requireAuth, async (req, res) => {
    const db = getDb();
    const ref = db.collection('privacy_grants').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'NOT_FOUND' });
    const g = snap.data();
    if (g.ownerId !== req.user.uid) return res.status(403).json({ error: 'FORBIDDEN' });
    const updated = { ...g, status: 'REVOKED', revokedAt: new Date().toISOString() };
    await ref.set(updated);
    await recordAuditLog({
      actorUid: req.user.uid,
      action: 'EXTERNAL_GRANT_REVOKED',
      decision: 'INFO',
      resourceType: 'privacy_grant',
      resourceId: g.id,
      reason: 'User revoked external service authorization.',
    });
    res.json({ grant: updated });
  });

  app.post('/api/v1/privacy/evaluate', requireAuth, async (req, res) => {
    const db = getDb();
    const snap = await db.collection('privacy_grants').where('ownerId', '==', req.user.uid).get();
    const grants = snap.docs.map((d) => d.data());
    const decision = evaluatePrivacyRouting({
      datasetSensitivity: req.body?.datasetSensitivity || 'CONFIDENTIAL',
      requestedEnvironment: req.body?.requestedEnvironment || 'EXTERNAL_SERVICE',
      skillManifest: req.body?.skillManifest || {
        id: 'external_llm_semantic_mapper',
        privacyManifest: {
          allowedEnvironments: ['EXTERNAL_SERVICE'],
          requiresExternalCall: true,
          outboundFields: req.body?.requestedFields || ['column_headers'],
        },
      },
      grants,
      comparisonId: req.body?.comparisonId || null,
      requestedExternalService: req.body?.requestedExternalService || null,
      requestedFields: req.body?.requestedFields || ['column_headers'],
    });
    res.json({ decision });
  });

  app.get('/api/v1/privacy/audit-logs', requireAuth, async (req, res) => {
    const db = getDb();
    const snap = await db.collection('audit_logs').where('actorUid', '==', req.user.uid).get();
    const logs = snap.docs
      .map((d) => d.data())
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 50);
    res.json({ auditLogs: logs });
  });

  // =========================================================================
  // TRACK B: DEVELOPER MONITORING & OPTIMIZATION APIs (Strict Role Boundary)
  // =========================================================================
  app.get('/api/v1/developer/dashboard', requireDeveloper, async (_req, res) => {
    try {
      const summary = await getDeveloperDashboardSummary();
      res.json(summary);
    } catch (err) {
      res.status(500).json({ error: 'DEV_DASHBOARD_FAILED', message: err.message });
    }
  });

  app.post('/api/v1/developer/suggestions', requireDeveloper, async (req, res) => {
    try {
      const suggestion = await createManualOrDetectedSuggestion(req.body, req.user.uid);
      res.status(201).json({ suggestion });
    } catch (err) {
      const status = String(err.message).includes('POLICY_GUARD_BLOCKED') ? 403 : 400;
      res.status(status).json({ error: 'SUGGESTION_REJECTED', message: err.message });
    }
  });

  app.post('/api/v1/developer/suggestions/:id/review', requireDeveloper, async (req, res) => {
    try {
      const suggestion = await reviewSuggestion(req.params.id, {
        developerUser: req.user,
        notes: req.body?.notes || '',
      });
      res.json({ suggestion });
    } catch (err) {
      res.status(400).json({ error: 'REVIEW_FAILED', message: err.message });
    }
  });

  app.post('/api/v1/developer/suggestions/:id/approve', requireDeveloper, async (req, res) => {
    try {
      const result = await approveSuggestion(req.params.id, {
        developerUser: req.user,
        notes: req.body?.notes || '',
      });
      res.json(result);
    } catch (err) {
      const status = String(err.message).includes('POLICY_GUARD_BLOCKED') ? 403 : 400;
      res.status(status).json({ error: 'APPROVE_FAILED', message: err.message });
    }
  });

  app.post('/api/v1/developer/suggestions/:id/reject', requireDeveloper, async (req, res) => {
    try {
      const suggestion = await rejectSuggestion(req.params.id, {
        developerUser: req.user,
        notes: req.body?.notes || '',
      });
      res.json({ suggestion });
    } catch (err) {
      res.status(400).json({ error: 'REJECT_FAILED', message: err.message });
    }
  });

  app.post('/api/v1/developer/config-versions/:id/rollback', requireDeveloper, async (req, res) => {
    try {
      const rolledBack = await rollbackConfiguration(req.params.id, {
        developerUser: req.user,
        reason: req.body?.reason || 'Developer rollback',
      });
      res.json({ configurationVersion: rolledBack });
    } catch (err) {
      res.status(400).json({ error: 'ROLLBACK_FAILED', message: err.message });
    }
  });

  app.get('/api/v1/developer/config/active', requireDeveloper, async (_req, res) => {
    const active = await getActiveConfiguration();
    res.json({ configurationVersion: active });
  });

  // =========================================================================
  // STATIC FRONTEND SPA SERVING (dist/)
  // =========================================================================
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR, { maxAge: '1h', index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('[UCCA Server Error]', err);
    res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected server error occurred.' });
  });

  return app;
}

// Start HTTP server only when invoked directly (`node server.js`)
const isDirectMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectMain) {
  const app = createApp();
  const port = Number(process.env.PORT || 8080);
  const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  app.listen(port, host, () => {
    console.log(`UCCA Platform listening on http://localhost:${port}`);
  });
}
