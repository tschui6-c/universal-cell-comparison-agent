import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Database,
  FileUp,
  Globe,
  Play,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { ComparisonRecord, DatasetRecord, SystemOverview } from '../types/ucca';
import { OrchestratorStateTrack } from './ScientificCharts';
import { ReportViewer } from './ReportViewer';
import { SpotlightOverlay, TourStepConfig } from './SpotlightTour';

const STEPS = [
  { num: 1, title: 'Objective' },
  { num: 2, title: 'Data Input' },
  { num: 3, title: 'QC Checkpoint 1' },
  { num: 4, title: 'Cells Checkpoint 2' },
  { num: 5, title: 'Plan Checkpoint 3' },
  { num: 6, title: 'Execution' },
  { num: 7, title: 'Results & Report' },
];

const ENTITY_LEVELS = [
  'EXPERIMENTAL_GROUP',
  'CELL_TYPE',
  'CELL_POPULATION',
  'CELL_CLUSTER',
  'CELL_LINE',
  'CELL_STATE',
  'INDIVIDUAL_CELL',
];

const ONCOLOGY_DEMO_BENCHMARK_ID = 'tumor_drug_response';
const ONCOLOGY_DEMO_TITLE = 'Clinical Oncology Drug-Response: Drug-Treated vs Untreated Tumor Cells';
const ONCOLOGY_DEMO_OBJECTIVE =
  'Compare Bulk RNA-seq gene expression, cell-cycle arrest (MKI67/TOP2A/CDK1), p53/apoptosis activation (CDKN1A/CASP3/BAX), and adaptive ABC drug-efflux resistance (ABCB1/ABCG2/ABCC1) between drug-treated and untreated human tumor replicates (n=4/group).';

export const ComparisonWizard: React.FC<{
  overview: SystemOverview | null;
  initialComparison?: ComparisonRecord | null;
  isSignedIn?: boolean;
  tourActive?: boolean;
  onExitTour?: () => void;
  onStartTour?: () => void;
  onComparisonUpdated: (cmp: ComparisonRecord) => void;
}> = ({
  overview,
  initialComparison = null,
  isSignedIn = false,
  tourActive = false,
  onExitTour,
  onStartTour,
  onComparisonUpdated,
}) => {
  const [step, setStep] = useState<number>(initialComparison ? Math.min(7, Math.max(1, initialComparison.stageIndex || 1)) : 1);
  const [comparison, setComparison] = useState<ComparisonRecord | null>(initialComparison);
  const [attachedDatasets, setAttachedDatasets] = useState<DatasetRecord[]>([]);
  const [sandboxTourMode, setSandboxTourMode] = useState<boolean>(false);
  const [sandboxPayload, setSandboxPayload] = useState<any>(null);
  const [tourShowDeepThinking, setTourShowDeepThinking] = useState<boolean>(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Step 1 form
  const [title, setTitle] = useState(initialComparison?.title || ONCOLOGY_DEMO_TITLE);
  const [objective, setObjective] = useState(initialComparison?.researchObjective || ONCOLOGY_DEMO_OBJECTIVE);
  const [selectionMode, setSelectionMode] = useState<'MANUAL' | 'AUTOMATIC' | 'HYBRID'>(initialComparison?.selectionMode || 'HYBRID');
  const [privacyTier, setPrivacyTier] = useState<'USER_LOCAL' | 'INSTITUTION_SERVER' | 'PRIVATE_CLOUD' | 'EXTERNAL_SERVICE'>(
    initialComparison?.privacyTier || 'PRIVATE_CLOUD'
  );

  // Step 2 inputs
  const [sensitivityTier, setSensitivityTier] = useState<'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED_PHI'>('PUBLIC');
  const [urlInput, setUrlInput] = useState('');
  const [dbConnector, setDbConnector] = useState('ncbi_geo');
  const [dbQuery, setDbQuery] = useState('GSE157994');
  const [dbResults, setDbResults] = useState<any>(null);
  const [gmtText, setGmtText] = useState('');

  // Step 3 Checkpoint 1 inputs
  const [speciesOverride, setSpeciesOverride] = useState('');
  const [cp1Feedback, setCp1Feedback] = useState('');

  // Step 4 Checkpoint 2 inputs
  const [candidateEdits, setCandidateEdits] = useState<Record<string, { label: string; entityLevel: string; action: string; ontologyId?: string | null }>>({});
  const [manualLabelHint, setManualLabelHint] = useState('');
  const [manualGroupHint, setManualGroupHint] = useState('');
  const [cp2Feedback, setCp2Feedback] = useState('');

  // Step 5 Checkpoint 3 inputs
  const [fdrThreshold, setFdrThreshold] = useState(0.05);
  const [log2FcThreshold, setLog2FcThreshold] = useState(1.0);
  const [disabledSkills, setDisabledSkills] = useState<string[]>([]);
  const [cp3Feedback, setCp3Feedback] = useState('');

  // When Spotlight Guided Tour launches, reset wizard cleanly and auto-populate the clinical tumor drug-response example
  useEffect(() => {
    if (tourActive) {
      setStep(1);
      setTourShowDeepThinking(false);
      setComparison(null);
      setAttachedDatasets([]);
      setSandboxPayload(null);
      setSandboxTourMode(!isSignedIn);
      setTitle(ONCOLOGY_DEMO_TITLE);
      setObjective(ONCOLOGY_DEMO_OBJECTIVE);
      setSelectionMode('HYBRID');
      setPrivacyTier('PRIVATE_CLOUD');
      setErrorMsg(null);
      setInfoMsg(
        '8 步交互式聚光灯演练已启动：已自动填入“临床肿瘤用药 vs 未用药（Bulk RNA-seq）”研究目标，请跟随高亮区域一步步体验真实计算与深度思考推理。'
      );
    }
  }, [tourActive, isSignedIn]);

  const syncComparison = (cmp: ComparisonRecord) => {
    setComparison(cmp);
    if (!sandboxTourMode) {
      onComparisonUpdated(cmp);
    }
  };

  // Step 1: Create comparison
  const startSandboxComparison = (note?: string) => {
    const now = new Date().toISOString();
    const demoCmp: ComparisonRecord = {
      id: `guided_oncology_${Date.now().toString(36)}`,
      ownerId: 'guided-sandbox',
      title,
      researchObjective: objective,
      selectionMode,
      privacyTier,
      state: 'CREATED',
      stageIndex: 2,
      datasetIds: [],
      candidates: [],
      targets: [],
      checkpoints: [],
      executionLogs: [{ timestamp: now, state: 'CREATED', message: 'Initialized Guided Oncology Drug-Response comparison.' }],
      createdAt: now,
      updatedAt: now,
    };
    setSandboxTourMode(true);
    setComparison(demoCmp);
    setErrorMsg(null);
    setInfoMsg(
      (note ? `${note} ` : '') +
        '步骤 1 完成（免登录真实统计沙盒模式）！接下来请在步骤 2 挂载“临床肿瘤用药”参考矩阵。'
    );
    setStep(2);
  };

  const handleCreateComparison = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      if (!isSignedIn && (tourActive || sandboxTourMode)) {
        startSandboxComparison();
        return;
      }

      const res = await apiRequest<{ comparison: ComparisonRecord }>('/api/v1/comparisons', {
        method: 'POST',
        body: { title, researchObjective: objective, selectionMode, privacyTier },
      });
      syncComparison(res.comparison);
      setInfoMsg(`Created comparison ${res.comparison.id}. Now attach files, secure HTTPS URLs, or reference benchmarks.`);
      setStep(2);
    } catch (err: any) {
      if (tourActive && err?.status === 401) {
        // Guided tour must never dead-end on an auth issue: continue in the no-login sandbox.
        startSandboxComparison('登录凭证暂不可用，演练已自动切换为免登录沙盒模式。');
      } else {
        setErrorMsg(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  // Step 2A: File Upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !comparison) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('sensitivityTier', sensitivityTier);
      const res = await apiRequest<{ dataset: DatasetRecord; comparison: ComparisonRecord }>(
        `/api/v1/comparisons/${comparison.id}/datasets`,
        { method: 'POST', body: fd, isFormData: true }
      );
      setAttachedDatasets((prev) => [...prev, res.dataset]);
      syncComparison(res.comparison);
      setInfoMsg(`Ingested & standardized "${res.dataset.name}" (${res.dataset.detectedFormat} / ${res.dataset.detectedModality}).`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  // Step 2B: Load Built-in Benchmark Dataset
  const handleLoadBenchmark = async (benchmarkId: string) => {
    if (!comparison) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (sandboxTourMode) {
        const preview = await apiRequest<any>('/api/v1/sandbox/benchmark-preview', {
          method: 'POST',
          body: { benchmarkId },
          requireAuth: false,
        });
        setSandboxPayload(preview);
        const ds: DatasetRecord = preview.dataset;
        setAttachedDatasets([ds]);
        const now = new Date().toISOString();
        setComparison((prev) =>
          prev
            ? {
                ...prev,
                state: 'NEEDS_USER_INPUT',
                stageIndex: 3,
                datasetIds: [ds.id],
                executionLogs: [
                  ...(prev.executionLogs || []),
                  {
                    timestamp: now,
                    state: 'OPTIMIZING_DATA',
                    message: `Ingested "${ds.name}" (${ds.detectedFormat} / ${ds.detectedModality}, SHA-256 ${ds.sha256.slice(0, 12)}...).`,
                  },
                ],
                updatedAt: now,
              }
            : prev
        );
        setInfoMsg(`已挂载真实肿瘤用药基准矩阵 "${ds.name}"（${preview.optimizationReport?.dimensions?.features} 基因 × ${preview.optimizationReport?.dimensions?.observations} 样本，QC: ${preview.optimizationReport?.qcMetrics?.qualityGrade}）。请点击右下角进入 Checkpoint 1 质控核验！`);
        return;
      }

      const res = await apiRequest<{ dataset: DatasetRecord; comparison: ComparisonRecord }>(
        `/api/v1/comparisons/${comparison.id}/datasets`,
        { method: 'POST', body: { benchmarkId, sensitivityTier: 'PUBLIC' } }
      );
      setAttachedDatasets((prev) => [...prev, res.dataset]);
      syncComparison(res.comparison);
      setInfoMsg(`Loaded benchmark "${res.dataset.name}". Proceed to Checkpoint 1 to verify standardization & QC.`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Step 2C: Secure HTTPS URL Ingestion
  const handleUrlIngest = async () => {
    if (!comparison || !urlInput.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ dataset: DatasetRecord; comparison: ComparisonRecord }>(
        `/api/v1/comparisons/${comparison.id}/datasets`,
        { method: 'POST', body: { url: urlInput.trim(), sensitivityTier } }
      );
      setAttachedDatasets((prev) => [...prev, res.dataset]);
      syncComparison(res.comparison);
      setUrlInput('');
      setInfoMsg(`Securely fetched & optimized dataset from HTTPS URL (${res.dataset.name}).`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Step 2D: Public DB Lookup
  const handleDbLookup = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest(`/api/v1/databases/query?connector=${encodeURIComponent(dbConnector)}&q=${encodeURIComponent(dbQuery)}`);
      setDbResults(res);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Step 2E: Attach Custom .gmt Gene Sets (file upload or pasted Broad .gmt text)
  const handleGmtFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !comparison) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest<{ comparison: ComparisonRecord; addedCount: number }>(
        `/api/v1/comparisons/${comparison.id}/gene-sets`,
        { method: 'POST', body: fd, isFormData: true }
      );
      syncComparison(res.comparison);
      setInfoMsg(`Attached ${res.addedCount} custom gene set(s) from "${file.name}" for GSEA NES & Hypergeometric ORA.`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleAttachGmtText = async () => {
    if (!comparison || !gmtText.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ comparison: ComparisonRecord; addedCount: number }>(
        `/api/v1/comparisons/${comparison.id}/gene-sets`,
        { method: 'POST', body: { gmtText: gmtText.trim(), sourceName: 'Pasted Custom GMT' } }
      );
      syncComparison(res.comparison);
      setGmtText('');
      setInfoMsg(`Attached ${res.addedCount} custom gene set(s) to this comparison for GSEA NES & ORA.`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Step 3: Confirm Checkpoint 1 & Trigger Cell Identification
  const handleConfirmCheckpoint1 = async () => {
    if (!comparison) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (sandboxTourMode && sandboxPayload) {
        const initEdits: Record<string, any> = {};
        for (const c of sandboxPayload.candidates || []) {
          initEdits[c.candidateId] = {
            label: c.proposedLabel,
            entityLevel: c.entityLevel,
            action: 'CONFIRM',
            ontologyId: c.ontologyId,
          };
        }
        setCandidateEdits(initEdits);
        const now = new Date().toISOString();
        setComparison((prev) =>
          prev
            ? {
                ...prev,
                state: 'NEEDS_USER_INPUT',
                stageIndex: 4,
                candidates: sandboxPayload.candidates || [],
                executionLogs: [
                  ...(prev.executionLogs || []),
                  { timestamp: now, state: 'IDENTIFYING_TARGETS', message: `Confirmed Checkpoint 1 QC; identified ${(sandboxPayload.candidates || []).length} experimental groups (Untreated vs DrugTreated).` },
                ],
                updatedAt: now,
              }
            : prev
        );
        setStep(4);
        return;
      }

      await apiRequest(`/api/v1/comparisons/${comparison.id}/optimize-data`, {
        method: 'POST',
        body: { speciesOverride: speciesOverride || null, feedbackNote: cp1Feedback },
      });
      const manualTargets =
        manualGroupHint.trim() && manualLabelHint.trim()
          ? [{ sourceGroupKey: manualGroupHint.trim(), label: manualLabelHint.trim() }]
          : [];
      const idRes = await apiRequest<{ comparison: ComparisonRecord; candidates: any[] }>(
        `/api/v1/comparisons/${comparison.id}/identify`,
        { method: 'POST', body: { selectionMode, manualTargets } }
      );
      const initEdits: Record<string, any> = {};
      for (const c of idRes.candidates || []) {
        initEdits[c.candidateId] = {
          label: c.proposedLabel,
          entityLevel: c.entityLevel,
          action: 'CONFIRM',
          ontologyId: c.ontologyId,
        };
      }
      setCandidateEdits(initEdits);
      syncComparison(idRes.comparison);
      setStep(4);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Step 4: Confirm Checkpoint 2 Targets -> Generate Comparison Plan
  const handleConfirmCheckpoint2 = async () => {
    if (!comparison) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (sandboxTourMode && sandboxPayload) {
        const now = new Date().toISOString();
        setComparison((prev) =>
          prev
            ? {
                ...prev,
                state: 'VALIDATING_PLAN',
                stageIndex: 5,
                targets: sandboxPayload.targets || [],
                plan: sandboxPayload.plan,
                executionLogs: [
                  ...(prev.executionLogs || []),
                  { timestamp: now, state: 'VALIDATING_PLAN', message: `Targets confirmed; comparability=${sandboxPayload.plan?.comparability?.overallClassification}; routed applicable scientific Skills.` },
                ],
                updatedAt: now,
              }
            : prev
        );
        setStep(5);
        return;
      }

      const targetsPayload = (comparison.candidates || []).map((c: any) => {
        const ed = candidateEdits[c.candidateId] || {
          label: c.proposedLabel,
          entityLevel: c.entityLevel,
          action: 'CONFIRM',
          ontologyId: c.ontologyId,
        };
        return {
          datasetId: c.datasetId,
          sourceGroupKey: c.sourceGroupKey,
          label: ed.label,
          entityLevel: ed.entityLevel,
          ontologyId: ed.ontologyId,
          species: c.species,
          observationCount: c.observationCount,
          action: ed.action,
        };
      });

      await apiRequest(`/api/v1/comparisons/${comparison.id}/confirm-targets`, {
        method: 'POST',
        body: { targets: targetsPayload, saveProfiles: true, feedbackNote: cp2Feedback },
      });

      const planRes = await apiRequest<{ comparison: ComparisonRecord }>(`/api/v1/comparisons/${comparison.id}/plan`, {
        method: 'POST',
        body: { overrides: { fdrThreshold, log2FcThreshold, disabledSkillIds: disabledSkills } },
      });
      syncComparison(planRes.comparison);
      setStep(5);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Step 5: Confirm Checkpoint 3 Plan -> Execute Scientific Computation
  const handleApproveAndExecute = async () => {
    if (!comparison) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (sandboxTourMode && sandboxPayload) {
        const t0 = new Date().toISOString();
        setComparison((prev) =>
          prev
            ? {
                ...prev,
                state: 'EXECUTING',
                stageIndex: 6,
                executionLogs: [
                  ...(prev.executionLogs || []),
                  { timestamp: t0, state: 'EXECUTING', message: 'Running DESeq2 Median-of-Ratios + Welch t-test + BH-FDR + Leave-One-Out + Jacobi 2D PCA...' },
                  { timestamp: t0, state: 'EXECUTING', message: 'Running Exact Hypergeometric ORA + Subramanian Pre-ranked ES across GO/Reactome oncology pathways...' },
                ],
                updatedAt: t0,
              }
            : prev
        );
        setStep(6);
        await new Promise((r) => window.setTimeout(r, 650));
        const t1 = new Date().toISOString();
        setComparison((prev) =>
          prev
            ? {
                ...prev,
                state: 'COMPLETED',
                stageIndex: 7,
                report: sandboxPayload.report,
                executionLogs: [
                  ...(prev.executionLogs || []),
                  { timestamp: t1, state: 'COMPLETED', message: 'Generated 16-section reproducible oncology drug-response report.' },
                ],
                updatedAt: t1,
              }
            : prev
        );
        setStep(7);
        return;
      }

      const confirmed = await apiRequest<{ comparison: ComparisonRecord }>(
        `/api/v1/comparisons/${comparison.id}/plan/confirm`,
        {
          method: 'POST',
          body: {
            overrides: { fdrThreshold, log2FcThreshold, disabledSkillIds: disabledSkills },
            feedbackNote: cp3Feedback,
          },
        }
      );
      syncComparison(confirmed.comparison);
      setStep(6);

      const executed = await apiRequest<{ comparison: ComparisonRecord }>(
        `/api/v1/comparisons/${comparison.id}/execute`,
        { method: 'POST' }
      );
      syncComparison(executed.comparison);
      setStep(7);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleSkill = (skillId: string) => {
    setDisabledSkills((prev) => (prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]));
  };

  // Build contextual Spotlight tour step matching the current real wizard stage
  const activeTourStep: TourStepConfig | null = (() => {
    if (!tourActive) return null;
    if (step === 1) {
      return {
        id: 'tour-step-1',
        targetSelector: '[data-tour-id="tour-step-1-submit"]',
        stepBadge: '演练步骤 1 / 7 · 研究目标与隐私边界',
        progressPct: 14,
        title: '已自动填入“临床肿瘤用药”研究目标',
        body: '上方表单已预填好典型肿瘤药物对比问题（给药 vs 未用药，评估增殖抑制、p53 凋亡与 ABC 耐药外排）并默认锁定 Private Cloud 隐私边界。',
        scientificTip: 'UCCA 不是通用聊天框，而是目标驱动的科研状态机：您先定下科学问题与隐私边界，后续每一步都会围绕它动态规划。',
        actionHint: '点击高亮按钮初始化分析',
        autoActionLabel: '帮我点这一步',
      };
    }
    if (step === 2 && attachedDatasets.length === 0) {
      return {
        id: 'tour-step-2a',
        targetSelector: '[data-tour-id="tour-step-2-benchmark"]',
        stepBadge: '演练步骤 2 / 7 · 数据导入（挂载样本）',
        progressPct: 28,
        title: '一键挂载“临床肿瘤药物处理”真实矩阵',
        body: '平时您可以在上方上传自己的 CSV/TSV/XLSX/H5AD 或安全 HTTPS 链接；本次演练我们直接点击高亮卡片，挂载 44 基因 × 8 样本的肿瘤用药数据。',
        scientificTip: '原始文件入库时会自动计算 SHA-256 哈希不可变存证，并实时探测数据模态（Bulk vs scRNA）、物种与表达单位。',
        actionHint: '点击卡片里的 Attach to Comparison',
        autoActionLabel: '帮我挂载肿瘤数据',
      };
    }
    if (step === 2 && attachedDatasets.length > 0) {
      return {
        id: 'tour-step-2b',
        targetSelector: '[data-tour-id="tour-step-2-next"]',
        stepBadge: '演练步骤 2 / 7 · 数据已入库',
        progressPct: 40,
        title: '数据已通过格式解析并完成 SHA-256 存证',
        body: '下方表格已显示刚挂载的肿瘤用药矩阵（CSV / bulk_rnaseq / Homo sapiens / QC: GOOD）。现在点击高亮按钮进入第一道人工把关。',
        scientificTip: 'UCCA 允许同时挂载多个数据集做联合对比；若跨物种未做同源映射，系统将在后续自动拦截防误算。',
        actionHint: '点击高亮按钮进入 Checkpoint 1',
        autoActionLabel: '进入 Checkpoint 1',
      };
    }
    if (step === 3) {
      return {
        id: 'tour-step-3',
        targetSelector: '[data-tour-id="tour-step-3-confirm"]',
        stepBadge: '演练步骤 3 / 7 · QC Checkpoint 1',
        progressPct: 54,
        title: '人工核验数据质控（44 基因 · 8 样本 · 0% 缺失）',
        body: '请看上方自动生成的质控卡片：系统已识别出物种为 Homo sapiens、单位为 raw_counts，且缺失率为 0%。确认无误后点击高亮按钮触发细胞分组识别。',
        scientificTip: '任何表头语义不明或异常缺失都不会让 AI 偷偷猜，必须停在 Checkpoint 1 由研究者拍板。',
        actionHint: '点击确认 Checkpoint 1',
        autoActionLabel: '确认质控并识别分组',
      };
    }
    if (step === 4) {
      return {
        id: 'tour-step-4',
        targetSelector: '[data-tour-id="tour-step-4-confirm"]',
        stepBadge: '演练步骤 4 / 7 · 细胞分组 Checkpoint 2',
        progressPct: 68,
        title: '确认对比目标：Untreated vs DrugTreated（各 n=4）',
        body: '系统自动识别出两组实验队列（各 4 个生物学重复），并明确标注层级为 EXPERIMENTAL_GROUP。您平时可在此改名、剔除或做身份冲突检查。',
        scientificTip: '严格区分 Bulk 重复样本（EXPERIMENTAL_GROUP）与单细胞（CELL_CLUSTER），避免把单细胞误当独立生物学重复。',
        actionHint: '点击确认目标并生成分析计划',
        autoActionLabel: '确认目标并生成计划',
      };
    }
    if (step === 5) {
      return {
        id: 'tour-step-5',
        targetSelector: '[data-tour-id="tour-step-5-execute"]',
        stepBadge: '演练步骤 5 / 7 · 分析计划与隐私审批 CP3',
        progressPct: 84,
        title: '审阅动态路由的 Skills 与隐私放行状态',
        body: '系统已判定本任务为 DIRECTLY_COMPARABLE，自动勾选 Bulk 差异表达、通路富集、功能代理与代谢对比，并如实把缺少数据的空间/显微模块标为 UNAVAILABLE。',
        scientificTip: '点击执行后，云端引擎将实时运行 DESeq2 Median-of-Ratios + Welch t + BH-FDR + 留一法稳定性 + 超几何 ORA + Subramanian ES。',
        actionHint: '点击审批并启动真实云端计算',
        autoActionLabel: '启动真实统计计算',
      };
    }
    if (step === 7 && comparison?.report && !tourShowDeepThinking) {
      return {
        id: 'tour-step-7',
        targetSelector: '[data-tour-id="tour-step-7-report"]',
        stepBadge: '演练步骤 7 / 8 · 16 章节可交互科研报告',
        progressPct: 88,
        title: '肿瘤用药真实计算完成！先看火山图与通路富集',
        body: '把鼠标悬停到下方火山图红蓝点上，可精读增殖抑制（MKI67/TOP2A ↓）、p53 凋亡激活（CDKN1A/CASP3 ↑）与耐药外排（ABCB1/ABCG2 ↑）及 100% LOO 稳定性；看家基因 ACTB/GAPDH 稳如磐石（log2FC ≈ 0）！',
        scientificTip: '看完基础统计还不够——点击右下角，让我们进一步进入第 8 步【🧠 深度思考】，挖掘隐藏跨桥假说！',
        actionHint: '点击右侧按钮进入第 8 步深度思考',
        autoActionLabel: '进入第 8 步：🧠 深度思考',
      };
    }
    if (step === 7 && comparison?.report && tourShowDeepThinking) {
      return {
        id: 'tour-step-8',
        targetSelector: '[data-tour-id="tour-step-8-deep-thinking"]',
        stepBadge: '演练步骤 8 / 8 · 🧠 深度思考与隐藏假说发现',
        progressPct: 100,
        title: '🎉 Swanson A → B → C 跨桥发现隐藏老药与机制假说！',
        body: '系统自动从耐药基因 ABCB1 (+3.54) 跨桥推演出“心血管钙通道阻滞剂（如 Verapamil）联用逆转耐药”的间接类比，并从 CDKN1A/MDM2 推出“衰老清除（Senolytic）”策略！点击面板右上角还可实时连网深挖 STRING + Europe PMC + Open Targets。',
        scientificTip: '演练结束后，您还可以随时点左侧栏「Deep Thinking Lab / 深度思考」手动输入 AATF、GLP1R 等任意基因现场试玩！',
        actionHint: '恭喜完成全部 8 步实战演练！',
      };
    }
    return null;
  })();

  const handleTourAutoAction = () => {
    if (busy) return;
    if (step === 1) {
      void handleCreateComparison();
    } else if (step === 2 && attachedDatasets.length === 0) {
      void handleLoadBenchmark(ONCOLOGY_DEMO_BENCHMARK_ID);
    } else if (step === 2 && attachedDatasets.length > 0) {
      setStep(3);
    } else if (step === 3) {
      void handleConfirmCheckpoint1();
    } else if (step === 4) {
      void handleConfirmCheckpoint2();
    } else if (step === 5) {
      void handleApproveAndExecute();
    } else if (step === 7 && !tourShowDeepThinking) {
      setTourShowDeepThinking(true);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>New Cell Comparison Workflow</h1>
          <p className="page-subtitle">
            Objective-driven bioinformatics analysis with mandatory human-in-the-loop Checkpoints (QC, Cell Identity, Plan & Privacy).
          </p>
        </div>
        <div className="row-gap">
          {!tourActive && onStartTour && (
            <button type="button" className="btn btn-sm" onClick={onStartTour}>
              <Compass size={14} /> 启动 7 步肿瘤用药演练
            </button>
          )}
          {comparison && (
            <div style={{ textAlign: 'right' }}>
              <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{comparison.id}</div>
              <span className="badge badge-teal">{comparison.state}</span>
            </div>
          )}
        </div>
      </div>

      {tourActive && (
        <div className="tour-banner row-between no-print">
          <span>
            <strong>🔦 7 步聚光灯实战演练进行中</strong> · 案例：临床肿瘤给药 vs 未用药（Bulk RNA-seq，真实云端统计计算
            {sandboxTourMode ? ' · 免登录沙盒模式' : ' · 已登录持久化模式'}）
          </span>
          <button type="button" className="btn btn-sm" onClick={() => onExitTour?.()}>
            退出引导
          </button>
        </div>
      )}

      {/* 7-Step Stepper */}
      <div className="wizard-stepper">
        {STEPS.map((s) => (
          <button
            key={s.num}
            type="button"
            className={`step-pill ${step === s.num ? 'current' : step > s.num ? 'done' : ''}`}
            onClick={() => comparison && setStep(s.num)}
            disabled={!comparison && s.num > 1}
          >
            <span className="step-num">STEP {s.num}</span>
            <span className="step-name">{s.title}</span>
          </button>
        ))}
      </div>

      {comparison && (
        <div style={{ marginBottom: 16 }}>
          <OrchestratorStateTrack currentState={comparison.state} />
        </div>
      )}

      {errorMsg && <div className="alert-banner error" role="alert">{errorMsg}</div>}
      {infoMsg && <div className="alert-banner success">{infoMsg}</div>}

      {/* STEP 1: RESEARCH OBJECTIVE */}
      {step === 1 && (
        <form onSubmit={handleCreateComparison} className="surface-card">
          <h2 style={{ marginBottom: 14 }}>Step 1 — Define Research Objective & Privacy Boundary</h2>
          <div className="field-group">
            <label className="field-label" htmlFor="cmp-title">Comparison Title</label>
            <input id="cmp-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="cmp-objective">Scientific Research Question</label>
            <textarea
              id="cmp-objective"
              className="textarea"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              required
            />
          </div>
          <div className="grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="cmp-selmode">Cell Selection Mode</label>
              <select id="cmp-selmode" className="select" value={selectionMode} onChange={(e) => setSelectionMode(e.target.value as any)}>
                <option value="HYBRID">Hybrid (User hints + Computational Marker & Ontology Evidence)</option>
                <option value="AUTOMATIC">Automatic Identification (Marker Enrichment + Cell Ontology)</option>
                <option value="MANUAL">Manual Selection (User-specified comparison targets)</option>
              </select>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="cmp-privacy">Hybrid Privacy Execution Tier</label>
              <select id="cmp-privacy" className="select" value={privacyTier} onChange={(e) => setPrivacyTier(e.target.value as any)}>
                <option value="PRIVATE_CLOUD">Private Cloud Processing (Default)</option>
                <option value="USER_LOCAL">User-Side Local Processing Boundary</option>
                <option value="INSTITUTION_SERVER">Institution Server Boundary</option>
                <option value="EXTERNAL_SERVICE">Authorized External Services (Requires 3-Tier Whitelist)</option>
              </select>
            </div>
          </div>
          <button type="submit" className="btn btn-primary" data-tour-id="tour-step-1-submit" disabled={busy}>
            {busy ? 'Initializing...' : 'Initialize Comparison & Continue to Data Input'}
          </button>
        </form>
      )}

      {/* STEP 2: DATA INPUT */}
      {step === 2 && comparison && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="grid-2">
            {/* A. File Upload + Sensitivity */}
            <div className="surface-card">
              <div className="row-gap" style={{ marginBottom: 10 }}>
                <FileUp size={17} color="var(--accent-teal)" />
                <h3>A. Upload Biological Dataset</h3>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 0 }}>
                Supports CSV, TSV, TXT, XLSX, JSON, FASTA, H5AD/HDF5, and Microscopy PNG/JPEG/TIFF. Raw files are stored immutably with SHA-256 verification.
              </p>
              <div className="field-group">
                <label className="field-label" htmlFor="ds-sensitivity">Data Sensitivity Classification</label>
                <select id="ds-sensitivity" className="select" value={sensitivityTier} onChange={(e) => setSensitivityTier(e.target.value as any)}>
                  <option value="PUBLIC">PUBLIC — Open benchmark or published cohort</option>
                  <option value="INTERNAL">INTERNAL — Lab experimental data</option>
                  <option value="CONFIDENTIAL">CONFIDENTIAL — Unpublished proprietary assay</option>
                  <option value="RESTRICTED_PHI">RESTRICTED_PHI — Blocked from cloud/external egress</option>
                </select>
              </div>
              <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.json,.fa,.fasta,.h5ad,.h5,.png,.jpg,.jpeg,.tif,.tiff" onChange={handleFileUpload} disabled={busy} />
            </div>

            {/* B. Secure HTTPS URL Input */}
            <div className="surface-card">
              <div className="row-gap" style={{ marginBottom: 10 }}>
                <Globe size={17} color="var(--accent-blue)" />
                <h3>B. SSRF-Protected HTTPS Dataset URL</h3>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 0 }}>
                Enforces HTTPS allowlist, private CIDR/localhost blocking, DNS rebinding validation, max 3 redirects, 15s timeout, and MIME/magic-byte verification.
              </p>
              <div className="row-gap">
                <input
                  type="url"
                  className="input"
                  placeholder="https://raw.githubusercontent.com/.../counts.csv"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                />
                <button type="button" className="btn" onClick={handleUrlIngest} disabled={busy || !urlInput.trim()}>
                  Fetch URL
                </button>
              </div>
            </div>
          </div>

          {/* C. Built-in Scientific Reference Datasets */}
          <div className="surface-card">
            <h3 style={{ marginBottom: 10 }}>C. Load Real Reference Scientific Benchmark Datasets (Combined Input Supported)</h3>
            <div className="grid-3">
              {(overview?.benchmarks || []).map((bm) => (
                <div
                  key={bm.id}
                  data-tour-id={bm.id === ONCOLOGY_DEMO_BENCHMARK_ID ? 'tour-step-2-benchmark' : undefined}
                  style={{ border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 12 }}
                >
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="badge badge-blue">{bm.modality}</span>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{bm.species}</span>
                  </div>
                  <strong style={{ fontSize: 13, display: 'block', marginBottom: 4 }}>{bm.name}</strong>
                  <p style={{ fontSize: 12, color: 'var(--ink-muted)', margin: '0 0 10px' }}>{bm.description}</p>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => handleLoadBenchmark(bm.id)} disabled={busy}>
                    Attach to Comparison
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* D. Public Biological Database Query */}
          <div className="surface-card">
            <div className="row-gap" style={{ marginBottom: 10 }}>
              <Database size={17} color="var(--accent-teal)" />
              <h3>D. Public Biological Database Connectors (NCBI GEO, UniProt, Ensembl, Reactome, PubMed)</h3>
            </div>
            <div className="row-gap">
              <select className="select" style={{ maxWidth: 220 }} value={dbConnector} onChange={(e) => setDbConnector(e.target.value)}>
                {(overview?.databaseConnectors || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.status})</option>
                ))}
              </select>
              <input className="input" style={{ maxWidth: 280 }} value={dbQuery} onChange={(e) => setDbQuery(e.target.value)} placeholder="e.g. GSE157994, ISG15, STAT1" />
              <button type="button" className="btn" onClick={handleDbLookup} disabled={busy}>
                Query Database
              </button>
            </div>
            {dbResults && (
              <pre className="diff-block" style={{ marginTop: 10, maxHeight: 180 }}>
                {JSON.stringify(dbResults.records || dbResults, null, 2)}
              </pre>
            )}
          </div>

          {/* E. Optional Custom .gmt Gene Set Upload / Paste */}
          <div className="surface-card">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <div className="row-gap">
                <FileUp size={17} color="var(--accent-teal)" />
                <h3>E. Optional Custom Gene Sets (.gmt — Broad Institute Format)</h3>
              </div>
              <span className="badge badge-teal">
                Built-in: MSigDB Hallmark 50 + GO/Reactome ({(overview?.geneSetLibrary?.hallmark50Count || 50) + (overview?.geneSetLibrary?.goReactomeCount || 11)}) · Custom: {comparison.customGeneSets?.length || 0}
              </span>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 0 }}>
              Upload a <code>.gmt</code> file or paste tab-delimited lines (<code>SET_NAME&#9;DESCRIPTION&#9;GENE1&#9;GENE2...</code>). Custom gene sets are evaluated alongside Hallmark 50 with 400-permutation Pre-ranked GSEA (ES/NES/FDR) and exact Hypergeometric ORA.
            </p>
            <div className="grid-2">
              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="gmt-file-upload">Upload .gmt File</label>
                <input id="gmt-file-upload" type="file" accept=".gmt,.txt,.tsv" onChange={handleGmtFileUpload} disabled={busy} />
              </div>
              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="gmt-paste-text">Or Paste Tab-Delimited .gmt Lines</label>
                <div className="row-gap" style={{ alignItems: 'flex-start' }}>
                  <textarea
                    id="gmt-paste-text"
                    className="textarea"
                    style={{ minHeight: 58, fontFamily: 'monospace', fontSize: 11.5 }}
                    placeholder={'MY_CUSTOM_ISG_PANEL\tLab custom antiviral set\tISG15\tIFIT1\tMX1\tOAS1\tSTAT1'}
                    value={gmtText}
                    onChange={(e) => setGmtText(e.target.value)}
                  />
                  <button type="button" className="btn btn-sm" onClick={handleAttachGmtText} disabled={busy || !gmtText.trim()}>
                    Add GMT
                  </button>
                </div>
              </div>
            </div>
            {(comparison.customGeneSets || []).length > 0 && (
              <div style={{ marginTop: 8, fontSize: 12, color: 'var(--ink-secondary)' }}>
                <strong>Attached Custom Sets:</strong>{' '}
                {(comparison.customGeneSets || []).map((g) => `${g.name} (${g.genes.length} genes)`).join(' · ')}
              </div>
            )}
          </div>

          {/* Attached Datasets Summary */}
          <div className="surface-card">
            <div className="row-between">
              <h3>Attached Datasets ({attachedDatasets.length})</h3>
              <button
                type="button"
                className="btn btn-primary"
                data-tour-id="tour-step-2-next"
                disabled={attachedDatasets.length === 0 || busy}
                onClick={() => setStep(3)}
              >
                Proceed to Checkpoint 1: Data Verification & QC
              </button>
            </div>
            {attachedDatasets.length > 0 && (
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Dataset</th>
                      <th>Source</th>
                      <th>Format / Modality</th>
                      <th>Species</th>
                      <th>QC Grade</th>
                      <th>SHA-256</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attachedDatasets.map((d) => (
                      <tr key={d.id}>
                        <td><strong>{d.name}</strong></td>
                        <td><span className="badge badge-slate">{d.sourceType}</span></td>
                        <td className="mono">{d.detectedFormat} / {d.detectedModality}</td>
                        <td>{d.speciesInfo?.species}</td>
                        <td>
                          <span className={`badge ${d.optimizationReport?.qcMetrics?.qualityGrade === 'GOOD' ? 'badge-teal' : 'badge-amber'}`}>
                            {d.optimizationReport?.qcMetrics?.qualityGrade || 'CHECKED'}
                          </span>
                        </td>
                        <td className="mono" style={{ fontSize: 11 }}>{d.sha256.slice(0, 14)}...</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 3: CHECKPOINT 1 — DATA VERIFICATION & OPTIMIZATION REPORT */}
      {step === 3 && comparison && (
        <div className="surface-card">
          <div className="checkpoint-box">
            <div className="row-gap" style={{ marginBottom: 4 }}>
              <AlertTriangle size={17} color="var(--accent-amber)" />
              <strong>Checkpoint 1 — Data Standardization, Semantic Mapping & Quality Control</strong>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Parsed deterministically by local bioinformatics rules and curated biological ontologies (HGNC / NCBI Taxonomy). Low-confidence semantic mappings (&lt;85%) or QC warnings pause here for researcher confirmation before Cell Identification.
            </p>
          </div>

          {attachedDatasets.map((ds) => {
            const rep = ds.optimizationReport || {};
            return (
              <div key={ds.id} style={{ border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 14, marginBottom: 14 }}>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <h3>{ds.name}</h3>
                  <div className="row-gap">
                    <span className="badge badge-teal">{rep.detectedFormat}</span>
                    <span className="badge badge-blue">{rep.detectedModality}</span>
                    <span className="badge badge-slate">Unit: {rep.identifiedSchema?.unitDetection?.unit || 'N/A'}</span>
                  </div>
                </div>
                <div className="grid-4" style={{ marginBottom: 10 }}>
                  <div className="stat-card">
                    <div className="stat-label">Features</div>
                    <div className="stat-value">{rep.dimensions?.features ?? '—'}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Observations</div>
                    <div className="stat-value">{rep.dimensions?.observations ?? '—'}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Missing Rate</div>
                    <div className="stat-value">{rep.qcMetrics?.missingRatePct ?? 0}%</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Detected Species</div>
                    <div className="stat-value" style={{ fontSize: 15 }}>{ds.speciesInfo?.species}</div>
                  </div>
                </div>

                {(rep.warnings || []).length > 0 && (
                  <div className="alert-banner warn">
                    <strong>QC Warnings:</strong>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                      {rep.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}
                    </ul>
                  </div>
                )}

                {(rep.uncertainMappings || []).length > 0 && (
                  <div className="alert-banner">
                    <strong>Uncertain Semantic Mappings (Confirmation Recommended):</strong>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                      {rep.uncertainMappings.map((u: any, i: number) => (
                        <li key={i} className="mono" style={{ fontSize: 12 }}>
                          {u.originalColumn} → {u.proposedConcept} ({Math.round(u.confidence * 100)}%)
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}

          <div className="grid-3">
            <div className="field-group">
              <label className="field-label" htmlFor="sp-override">Optional Species Override</label>
              <select id="sp-override" className="select" value={speciesOverride} onChange={(e) => setSpeciesOverride(e.target.value)}>
                <option value="">Keep detected species</option>
                <option value="Homo sapiens">Homo sapiens (Human)</option>
                <option value="Mus musculus">Mus musculus (Mouse)</option>
              </select>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="manual-grp">Optional Manual Target Hint (Group Key)</label>
              <input id="manual-grp" className="input" placeholder="e.g. Cluster_A" value={manualGroupHint} onChange={(e) => setManualGroupHint(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="manual-lbl">Optional Manual Target Label (Conflict Test)</label>
              <input id="manual-lbl" className="input" placeholder="e.g. B cell (triggers conflict check)" value={manualLabelHint} onChange={(e) => setManualLabelHint(e.target.value)} />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cp1-fb">Checkpoint 1 Review Note (Optional)</label>
            <input id="cp1-fb" className="input" placeholder="Record any QC/mapping notes..." value={cp1Feedback} onChange={(e) => setCp1Feedback(e.target.value)} />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            data-tour-id="tour-step-3-confirm"
            onClick={handleConfirmCheckpoint1}
            disabled={busy}
          >
            <CheckCircle2 size={15} /> {busy ? 'Running Cell Identification...' : 'Confirm Checkpoint 1 & Identify Cells'}
          </button>
        </div>
      )}

      {/* STEP 4: CHECKPOINT 2 — FLEXIBLE HYBRID CELL SELECTION */}
      {step === 4 && comparison && (
        <div className="surface-card">
          <div className="checkpoint-box">
            <div className="row-gap" style={{ marginBottom: 4 }}>
              <AlertTriangle size={17} color="var(--accent-amber)" />
              <strong>Checkpoint 2 — Flexible Hybrid Cell Identity & Entity-Level Confirmation</strong>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Confirm, rename, reject, select an alternative Cell Ontology candidate, or mark Unknown. Individual cells, clusters, cell types, cell states, and experimental groups are strictly separated.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
            {(comparison.candidates || []).map((c: any) => {
              const ed = candidateEdits[c.candidateId] || {
                label: c.proposedLabel,
                entityLevel: c.entityLevel,
                action: 'CONFIRM',
                ontologyId: c.ontologyId,
              };
              const updateEdit = (patch: Partial<typeof ed>) =>
                setCandidateEdits((prev) => ({ ...prev, [c.candidateId]: { ...ed, ...patch } }));

              return (
                <div
                  key={c.candidateId}
                  style={{
                    border: c.conflictDetected ? '1px solid var(--accent-crimson)' : '1px solid var(--border-hairline)',
                    borderRadius: 8,
                    padding: 14,
                    background: c.conflictDetected ? '#fff5f7' : '#ffffff',
                  }}
                >
                  <div className="row-between" style={{ marginBottom: 8 }}>
                    <div>
                      <strong>{c.sourceGroupKey}</strong>{' '}
                      <span className={`badge ${c.selectionOrigin === 'AUTOMATIC_UNSUPERVISED_CLUSTERING' ? 'badge-amber' : 'badge-blue'}`}>
                        {c.selectionOrigin === 'AUTOMATIC_UNSUPERVISED_CLUSTERING' ? '自动无监督聚类结果' : c.selectionOrigin}
                      </span>{' '}
                      {c.ontologyId && <span className="badge badge-teal">{c.ontologyId}</span>}{' '}
                      {c.enrichedStateAnnotation && (
                        <span className="badge badge-slate" title={`Enriched biological state: ${c.enrichedStateAnnotation.label}`}>
                          State: {c.enrichedStateAnnotation.ontologyId}
                        </span>
                      )}{' '}
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        n={c.observationCount} · confidence {Math.round(c.confidence * 100)}%
                      </span>
                    </div>
                    <select className="select" style={{ maxWidth: 190 }} value={ed.action} onChange={(e) => updateEdit({ action: e.target.value })}>
                      <option value="CONFIRM">Confirm Target</option>
                      <option value="SELECT_ALTERNATIVE">Use Edited / Alternative</option>
                      <option value="MARK_UNKNOWN">Mark as Unknown</option>
                      <option value="REJECT">Reject / Exclude</option>
                    </select>
                  </div>

                  {c.conflictDetected && (
                    <div className="alert-banner error" style={{ marginBottom: 8 }}>
                      <strong>Identity Conflict Detected:</strong> {c.conflictDetails}
                    </div>
                  )}

                  <div className="grid-2" style={{ marginBottom: 8 }}>
                    <input className="input" value={ed.label} onChange={(e) => updateEdit({ label: e.target.value })} />
                    <select className="select" value={ed.entityLevel} onChange={(e) => updateEdit({ entityLevel: e.target.value })}>
                      {ENTITY_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>{lvl}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {(c.supportingEvidence || []).map((ev: any, idx: number) => (
                      <div key={idx}>
                        <span className="badge badge-slate" style={{ marginRight: 6 }}>{ev.type}</span>
                        {ev.summary}
                      </div>
                    ))}
                  </div>

                  {(c.alternativeCandidates || []).length > 0 && (
                    <div className="row-gap" style={{ marginTop: 8 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Alternatives:</span>
                      {c.alternativeCandidates.map((alt: any) => (
                        <button
                          key={alt.ontologyId}
                          type="button"
                          className="btn btn-sm"
                          onClick={() => updateEdit({ label: `${c.sourceGroupKey} (${alt.label})`, ontologyId: alt.ontologyId, entityLevel: alt.entityLevel, action: 'SELECT_ALTERNATIVE' })}
                        >
                          {alt.label} ({alt.ontologyId}, {Math.round(alt.confidence * 100)}%)
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cp2-fb">Checkpoint 2 Feedback / Provenance Note</label>
            <input id="cp2-fb" className="input" placeholder="Optional note stored in reusable Cell Profile history..." value={cp2Feedback} onChange={(e) => setCp2Feedback(e.target.value)} />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            data-tour-id="tour-step-4-confirm"
            onClick={handleConfirmCheckpoint2}
            disabled={busy}
          >
            <CheckCircle2 size={15} /> {busy ? 'Assessing Comparability & Planning...' : 'Confirm Targets & Build Comparison Plan'}
          </button>
        </div>
      )}

      {/* STEP 5: CHECKPOINT 3 — EDITABLE COMPARISON PLAN & PRIVACY APPROVAL */}
      {step === 5 && comparison?.plan && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="checkpoint-box">
            <div className="row-gap" style={{ marginBottom: 4 }}>
              <ShieldCheck size={17} color="var(--accent-amber)" />
              <strong>Checkpoint 3 — Review Comparability, Selected Skills & Privacy Boundaries</strong>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Adjust FDR / log2FC cutoffs or toggle optional eligible Skills. Essential scientific comparability locks and fail-closed privacy blocks cannot be bypassed.
            </p>
          </div>

          {/* Comparability Assessment */}
          <div className="surface-card">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <h3>Comparability Assessment</h3>
              <span
                className={`badge ${
                  comparison.plan.comparability.overallClassification === 'DIRECTLY_COMPARABLE'
                    ? 'badge-teal'
                    : comparison.plan.comparability.overallClassification === 'NOT_COMPARABLE'
                    ? 'badge-crimson'
                    : 'badge-amber'
                }`}
              >
                {comparison.plan.comparability.overallClassification}
              </span>
            </div>
            <div className="grid-2">
              {(comparison.plan.comparability.dimensions || []).map((dim: any) => (
                <div key={dim.dimension} style={{ border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 12 }}>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <strong className="mono">{dim.dimension}</strong>
                    <span className="badge badge-slate">{dim.classification}</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
                    {[...(dim.biologicalFactors || []), ...(dim.technicalFactors || [])].map((f: string, idx: number) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                  {dim.remediation && (
                    <div style={{ marginTop: 6, fontSize: 12, color: 'var(--accent-crimson)' }}>
                      <strong>Remediation:</strong> {dim.remediation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Parameters + Dynamic Skill Router */}
          <div className="surface-card">
            <div className="row-gap" style={{ marginBottom: 12 }}>
              <Sliders size={16} color="var(--accent-teal)" />
              <h3>Statistical Parameters & Dynamic Skill Router</h3>
            </div>
            <div className="grid-3" style={{ marginBottom: 14 }}>
              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="p-fdr">BH-FDR Cutoff</label>
                <input id="p-fdr" type="number" step="0.01" min="0.001" max="0.5" className="input" value={fdrThreshold} onChange={(e) => setFdrThreshold(Number(e.target.value))} />
              </div>
              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="p-fc">|log2 Fold Change| Cutoff</label>
                <input id="p-fc" type="number" step="0.1" min="0" max="10" className="input" value={log2FcThreshold} onChange={(e) => setLog2FcThreshold(Number(e.target.value))} />
              </div>
              <div className="field-group" style={{ marginBottom: 0 }}>
                <label className="field-label" htmlFor="cp3-fb">Checkpoint 3 Plan Feedback</label>
                <input id="cp3-fb" className="input" placeholder="Optional rationale for edits..." value={cp3Feedback} onChange={(e) => setCp3Feedback(e.target.value)} />
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Include</th>
                    <th>Scientific Skill</th>
                    <th>Status & Rationale</th>
                    <th>Compute</th>
                    <th>Privacy Router</th>
                  </tr>
                </thead>
                <tbody>
                  {(comparison.plan.skillAssignments || []).map((sk: any) => {
                    const eligible = sk.selectionStatus === 'SELECTED' || sk.selectionStatus === 'DESELECTED_BY_USER';
                    const checked = eligible && !disabledSkills.includes(sk.skillId);
                    return (
                      <tr key={sk.skillId}>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!eligible}
                            onChange={() => toggleSkill(sk.skillId)}
                          />
                        </td>
                        <td>
                          <strong>{sk.skillName}</strong>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>v{sk.version}</div>
                        </td>
                        <td>
                          <span className={`badge ${checked ? 'badge-teal' : sk.selectionStatus.startsWith('BLOCKED') ? 'badge-crimson' : 'badge-slate'}`}>
                            {checked ? 'SELECTED' : sk.selectionStatus}
                          </span>
                          <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 3 }}>{sk.rationale}</div>
                        </td>
                        <td className="mono" style={{ fontSize: 11.5 }}>{sk.computeRequirements?.assignedProvider}</td>
                        <td>
                          <span className={`badge ${sk.privacyRequirements?.decision === 'ALLOW' ? 'badge-teal' : 'badge-crimson'}`}>
                            {sk.privacyRequirements?.decision}
                          </span>
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>{sk.executionEnvironment}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {!comparison.plan.validator.canExecute && (
              <div className="alert-banner error" style={{ marginTop: 12 }}>
                <strong>Plan Validator Blocked Execution:</strong> {comparison.plan.validator.errors.join(' ')}
              </div>
            )}

            <div className="row-between" style={{ marginTop: 14 }}>
              <button type="button" className="btn" onClick={() => setStep(4)}>Back to Cell Selection</button>
              <button
                type="button"
                className="btn btn-primary"
                data-tour-id="tour-step-5-execute"
                disabled={!comparison.plan.validator.canExecute || busy}
                onClick={handleApproveAndExecute}
              >
                <Play size={15} /> {busy ? 'Executing Scientific Analysis...' : 'Approve Plan & Execute Computation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 6: EXECUTION TRACE */}
      {step === 6 && comparison && (
        <div className="surface-card">
          <h3>Step 6 — Executing Scientific Modules</h3>
          <p style={{ color: 'var(--ink-muted)' }}>
            Running authorized scientific computations on local CPU compute adapter and validating statistical assumptions...
          </p>
          <pre className="diff-block">
            {(comparison.executionLogs || []).map((l) => `[${l.timestamp}] ${l.state}: ${l.message}`).join('\n')}
          </pre>
        </div>
      )}

      {/* STEP 7: RESULTS & 16-SECTION REPORT */}
      {step === 7 && comparison?.report && (
        <div data-tour-id="tour-step-7-report">
          <ReportViewer
            comparisonId={sandboxTourMode ? undefined : comparison.id}
            report={comparison.report}
            isSandbox={sandboxTourMode}
          />
        </div>
      )}

      <SpotlightOverlay
        activeStep={activeTourStep}
        busy={busy}
        isFinalStep={step === 7 && tourShowDeepThinking}
        onAutoAction={step < 7 || (step === 7 && !tourShowDeepThinking) ? handleTourAutoAction : undefined}
        onExit={() => {
          setTourShowDeepThinking(false);
          onExitTour?.();
        }}
      />
    </div>
  );
};
