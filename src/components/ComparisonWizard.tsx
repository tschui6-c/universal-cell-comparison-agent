import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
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

export const ComparisonWizard: React.FC<{
  overview: SystemOverview | null;
  initialComparison?: ComparisonRecord | null;
  onComparisonUpdated: (cmp: ComparisonRecord) => void;
}> = ({ overview, initialComparison = null, onComparisonUpdated }) => {
  const [step, setStep] = useState<number>(initialComparison ? Math.min(7, Math.max(1, initialComparison.stageIndex || 1)) : 1);
  const [comparison, setComparison] = useState<ComparisonRecord | null>(initialComparison);
  const [attachedDatasets, setAttachedDatasets] = useState<DatasetRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Step 1 form
  const [title, setTitle] = useState(initialComparison?.title || 'Interferon-Stimulated vs Control Human Cells');
  const [objective, setObjective] = useState(
    initialComparison?.researchObjective ||
      'Compare gene expression, pathway activation, and functional cell states between interferon-treated and untreated control replicates, verifying statistical robustness and comparability.'
  );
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

  const syncComparison = (cmp: ComparisonRecord) => {
    setComparison(cmp);
    onComparisonUpdated(cmp);
  };

  // Step 1: Create comparison
  const handleCreateComparison = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ comparison: ComparisonRecord }>('/api/v1/comparisons', {
        method: 'POST',
        body: { title, researchObjective: objective, selectionMode, privacyTier },
      });
      syncComparison(res.comparison);
      setInfoMsg(`Created comparison ${res.comparison.id}. Now attach files, secure HTTPS URLs, or reference benchmarks.`);
      setStep(2);
    } catch (err: any) {
      setErrorMsg(err.message);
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>New Cell Comparison Workflow</h1>
          <p className="page-subtitle">
            Objective-driven bioinformatics analysis with mandatory human-in-the-loop Checkpoints (QC, Cell Identity, Plan & Privacy).
          </p>
        </div>
        {comparison && (
          <div style={{ textAlign: 'right' }}>
            <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{comparison.id}</div>
            <span className="badge badge-teal">{comparison.state}</span>
          </div>
        )}
      </div>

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
          <button type="submit" className="btn btn-primary" disabled={busy}>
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
                <div key={bm.id} style={{ border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 12 }}>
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

          <button type="button" className="btn btn-primary" onClick={handleConfirmCheckpoint1} disabled={busy}>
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
                      <span className="badge badge-blue">{c.selectionOrigin}</span>{' '}
                      {c.ontologyId && <span className="badge badge-teal">{c.ontologyId}</span>}{' '}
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

          <button type="button" className="btn btn-primary" onClick={handleConfirmCheckpoint2} disabled={busy}>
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
        <ReportViewer comparisonId={comparison.id} report={comparison.report} />
      )}
    </div>
  );
};
