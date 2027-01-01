import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, MessageSquarePlus, Printer } from 'lucide-react';
import {
  CellCycleBarChart,
  CoexpressionNetworkView,
  PCAPlot,
  PathwayDotPlot,
  TFRegulonChart,
  VolcanoPlot,
} from './ScientificCharts';
import { apiRequest } from '../lib/api';
import { DeepThinkingSection } from './DeepThinkingPanel';

const EPISTEMIC_BADGES: Record<string, { label: string; cls: string }> = {
  DIRECT_OBSERVATION: { label: 'DIRECT OBSERVATION', cls: 'badge-slate' },
  STATISTICAL_RESULT: { label: 'STATISTICAL RESULT', cls: 'badge-teal' },
  DATABASE_ANNOTATION: { label: 'DATABASE ANNOTATION', cls: 'badge-blue' },
  LITERATURE_EVIDENCE: { label: 'LITERATURE EVIDENCE', cls: 'badge-blue' },
  AI_HYPOTHESIS: { label: 'INDIRECT HYPOTHESIS', cls: 'badge-amber' },
};

export const ReportViewer: React.FC<{
  comparisonId?: string;
  report: any;
  isSandbox?: boolean;
  onFeedbackSubmitted?: () => void;
}> = ({ comparisonId, report, isSandbox = false, onFeedbackSubmitted }) => {
  const [geneFilter, setGeneFilter] = useState('');
  const [fbRating, setFbRating] = useState(5);
  const [fbCategory, setFbCategory] = useState('scientific_utility');
  const [fbComment, setFbComment] = useState('');
  const [fbStatus, setFbStatus] = useState<string | null>(null);
  const [submittingFb, setSubmittingFb] = useState(false);

  if (!report || !report.sections) {
    return (
      <div className="surface-card">
        <p style={{ margin: 0, color: 'var(--ink-muted)' }}>No comparison report available yet.</p>
      </div>
    );
  }

  const s = report.sections;
  const statSec = s['12_statisticalResults'] || {};
  const primaryDe = statSec.differentialExpression?.[0] || null;
  const pathwayRes = statSec.pathwayEnrichment || null;
  const tfRes = statSec.tfRegulonActivity || null;
  const commRes = statSec.cellCellCommunication || null;
  const cycleRes = statSec.cellCycleScoring || null;
  const stateRes = statSec.cellStateAssessment || null;
  const coexpRes = statSec.coexpressionHubNetwork || null;
  const interp = s['13_biologicalInterpretation'] || {};
  const lit = s['14_literatureEvidence'] || {};

  const filteredGenes = useMemo(() => {
    const list = primaryDe?.genes || [];
    if (!geneFilter.trim()) return list.slice(0, 40);
    const q = geneFilter.trim().toLowerCase();
    return list.filter((g: any) => String(g.gene).toLowerCase().includes(q)).slice(0, 40);
  }, [primaryDe, geneFilter]);

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.reportId || 'ucca_report'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCsv = () => {
    if (!primaryDe?.genes?.length) return;
    const header = 'gene,meanRefLog2,meanQueryLog2,log2FoldChange,pValue,fdr,looStability,direction';
    const rows = primaryDe.genes.map((g: any) =>
      [g.gene, g.meanRefLog2Cpm ?? '', g.meanQueryLog2Cpm ?? '', g.log2FoldChange ?? '', g.pValue ?? '', g.fdr ?? '', g.looStability ?? '', g.direction ?? ''].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.reportId || 'ucca_de'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comparisonId || isSandbox) return;
    setSubmittingFb(true);
    setFbStatus(null);
    try {
      await apiRequest(`/api/v1/comparisons/${comparisonId}/feedback`, {
        method: 'POST',
        body: { rating: fbRating, category: fbCategory, comment: fbComment, stage: 'POST_REPORT' },
      });
      setFbStatus('Feedback recorded. Anonymized utility signal forwarded to Track B Optimization Engine.');
      setFbComment('');
      onFeedbackSubmitted?.();
    } catch (err: any) {
      setFbStatus(`Failed to record feedback: ${err.message}`);
    } finally {
      setSubmittingFb(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header & Exports */}
      <div className="surface-card">
        <div className="row-between">
          <div>
            <span className="badge badge-teal" style={{ marginBottom: 6 }}>
              16-SECTION REPRODUCIBLE SCIENTIFIC REPORT ({s['10_toolsAndVersions']?.platformVersion || 'UCCA v1.1.0'})
            </span>
            <h2>{s['1_researchObjective']?.comparisonTitle || 'Cell Comparison Report'}</h2>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>
              {s['1_researchObjective']?.objective}
            </p>
            <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 6 }}>
              Report ID: {report.reportId} · Generated: {new Date(report.generatedAt).toLocaleString()} · Config:{' '}
              {s['10_toolsAndVersions']?.configVersion}
            </div>
          </div>
          <div className="row-gap no-print">
            <button type="button" className="btn btn-sm" onClick={downloadCsv} disabled={!primaryDe?.genes?.length}>
              <FileSpreadsheet size={14} /> Export DE CSV
            </button>
            <button type="button" className="btn btn-sm" onClick={downloadJson}>
              <Download size={14} /> Reproducibility JSON
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={14} /> Print / Save PDF
            </button>
          </div>
        </div>
      </div>

      {/* Key Visuals: Volcano + PCA */}
      {primaryDe && (
        <div className="grid-2">
          <VolcanoPlot
            genes={primaryDe.genes || []}
            fdrThreshold={primaryDe.summary?.fdrThreshold}
            log2FcThreshold={primaryDe.summary?.log2FcThreshold}
            title={`Volcano: ${primaryDe.comparisonPair}`}
          />
          <PCAPlot pca={primaryDe.pca} />
        </div>
      )}

      {/* MSigDB Hallmark 50 + GO/Reactome + Custom GMT Enrichment */}
      {pathwayRes && (
        <PathwayDotPlot pathways={pathwayRes.pathways} libraryStats={pathwayRes.geneSetLibraryStats} />
      )}

      {/* Deep Thinking: Swanson A -> B -> C Hidden Hypothesis Discovery */}
      {interp.deepThinking && <DeepThinkingSection deepThinking={interp.deepThinking} />}

      {/* NEW v1.1 SKILLS PANEL: Upstream TF Regulon Activity + Cell Cycle Phase Confounding */}
      {(tfRes || cycleRes) && (
        <div className="grid-2">
          {tfRes && <TFRegulonChart tfResult={tfRes} />}
          {cycleRes && <CellCycleBarChart cycleResult={cycleRes} />}
        </div>
      )}

      {/* NEW v1.1 SKILLS PANEL: Cell Fate & Stress States (6 Axes) + Ligand-Receptor Cell-Cell Communication */}
      {(stateRes || commRes) && (
        <div className="grid-2">
          {stateRes && (
            <div className="surface-card" style={{ marginTop: 0 }}>
              <div className="row-between" style={{ marginBottom: 8 }}>
                <h3>Cell Fate & Stress States (AUCell Rank-AUC + Z-Test)</h3>
                <span className="badge badge-amber">6 CORE AXES</span>
              </div>
              <p style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 0 }}>{stateRes.caveat}</p>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>State Program</th>
                      <th>Delta Z</th>
                      <th>Rank-AUC</th>
                      <th>FDR</th>
                      <th>Shift</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(stateRes.states || []).map((st: any) => (
                      <tr key={st.id}>
                        <td>
                          <strong>{st.name}</strong>
                          <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                            {st.matchedGenes?.length ? st.matchedGenes.slice(0, 5).join(', ') : 'No markers in panel'}
                          </div>
                        </td>
                        <td className="mono">{st.deltaScore !== null ? (st.deltaScore > 0 ? `+${st.deltaScore}` : st.deltaScore) : '—'}</td>
                        <td className="mono" style={{ fontSize: 11 }}>
                          {st.refRankAuc !== undefined && st.refRankAuc !== null ? `${st.refRankAuc}→${st.queryRankAuc}` : '—'}
                        </td>
                        <td className="mono" style={{ fontSize: 11 }}>{st.fdr !== null && st.fdr !== undefined ? st.fdr.toExponential(2) : '—'}</td>
                        <td>
                          <span className={`badge ${st.direction === 'ELEVATED_IN_QUERY' ? 'badge-crimson' : st.direction === 'LOWER_IN_QUERY' ? 'badge-blue' : 'badge-slate'}`}>
                            {st.direction || st.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {commRes && (
            <div className="surface-card" style={{ marginTop: 0 }}>
              <div className="row-between" style={{ marginBottom: 8 }}>
                <h3>Cell-Cell Communication (Ligand → Receptor)</h3>
                <span className="badge badge-blue">CellPhoneDB-lite</span>
              </div>
              <p style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 0 }}>
                {commRes.note || commRes.caveat}
              </p>
              {(commRes.interactions || []).length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', fontSize: 12.5, margin: 0 }}>
                  No cognate ligand-receptor pairs exceeded expression thresholds ({commRes.testedPairsCount || 0} pairs present in feature panel).
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Sender → Receiver</th>
                        <th>Ligand → Receptor</th>
                        <th>Score</th>
                        <th>Perm p</th>
                      </tr>
                    </thead>
                    <tbody>
                      {commRes.interactions.slice(0, 10).map((it: any) => (
                        <tr key={it.interactionId}>
                          <td style={{ fontSize: 12 }}>
                            <strong>{it.senderLabel}</strong> → <strong>{it.receiverLabel}</strong>
                            <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{it.pathway}</div>
                          </td>
                          <td className="mono" style={{ fontWeight: 600 }}>
                            {it.ligand} → {it.receptor}
                          </td>
                          <td className="mono">{it.communicationScore}</td>
                          <td className="mono">
                            <span className={`badge ${it.significant ? 'badge-teal' : 'badge-slate'}`}>
                              p={it.pValue.toFixed(3)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* NEW v1.1 SKILLS PANEL: Co-Expression Hub Gene Network */}
      {coexpRes && <CoexpressionNetworkView coexpResult={coexpRes} />}

      {/* Evidence-Tiered Biological Interpretation (Section 13) */}
      <div className="surface-card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h3>13. Evidence-Tiered Biological Interpretation</h3>
          <div className="row-gap">
            {Object.entries(EPISTEMIC_BADGES).map(([k, v]) => (
              <span key={k} className={`badge ${v.cls}`}>
                {v.label}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(interp.directObservations || []).map((item: any, idx: number) => (
            <div key={`obs_${idx}`} className="alert-banner" style={{ marginBottom: 0 }}>
              <span className="badge badge-slate" style={{ marginRight: 8 }}>DIRECT OBSERVATION</span>
              {item.statement}
            </div>
          ))}
          {(interp.statisticalFindings || []).map((item: any, idx: number) => (
            <div key={`stat_${idx}`} className="alert-banner success" style={{ marginBottom: 0 }}>
              <span className="badge badge-teal" style={{ marginRight: 8 }}>{item.epistemicTier}</span>
              {item.statement}
            </div>
          ))}
          {(interp.databaseAnnotations || []).map((item: any, idx: number) => (
            <div key={`db_${idx}`} className="alert-banner" style={{ marginBottom: 0, background: 'var(--accent-blue-soft)', color: '#1e3a8a' }}>
              <span className="badge badge-blue" style={{ marginRight: 8 }}>DATABASE ANNOTATION</span>
              {item.statement}
            </div>
          ))}
          {(interp.functionalProxyHypotheses || []).map((item: any, idx: number) => (
            <div key={`hyp_${idx}`} className="alert-banner warn" style={{ marginBottom: 0 }}>
              <span className="badge badge-amber" style={{ marginRight: 8 }}>INDIRECT HYPOTHESIS</span>
              {item.statement}
            </div>
          ))}
        </div>
      </div>

      {/* Section 12: Differential Expression Table */}
      {primaryDe && (
        <div className="surface-card">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <div>
              <h3>12. Statistical Results — {primaryDe.comparisonPair}</h3>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-muted)' }}>{primaryDe.method}</p>
            </div>
            <input
              type="text"
              className="input"
              style={{ maxWidth: 220 }}
              placeholder="Filter gene symbol..."
              value={geneFilter}
              onChange={(e) => setGeneFilter(e.target.value)}
            />
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Gene</th>
                  <th>Ref Mean (log2)</th>
                  <th>Query Mean (log2)</th>
                  <th>log2FC</th>
                  <th>p-value</th>
                  <th>BH-FDR</th>
                  <th>LOO Stability</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredGenes.map((g: any) => (
                  <tr key={g.gene}>
                    <td className="mono" style={{ fontWeight: 600 }}>{g.gene}</td>
                    <td className="mono">{g.meanRefLog2Cpm}</td>
                    <td className="mono">{g.meanQueryLog2Cpm}</td>
                    <td className="mono" style={{ color: g.log2FoldChange > 0 ? 'var(--accent-crimson)' : 'var(--accent-blue)', fontWeight: 600 }}>
                      {g.log2FoldChange > 0 ? '+' : ''}{g.log2FoldChange.toFixed(3)}
                    </td>
                    <td className="mono">{g.pValue !== null ? g.pValue.toExponential(2) : 'Withheld'}</td>
                    <td className="mono">{g.fdr !== null ? g.fdr.toExponential(2) : 'Withheld'}</td>
                    <td className="mono">{g.looStability !== null && g.looStability !== undefined ? `${Math.round(g.looStability * 100)}%` : '—'}</td>
                    <td>
                      <span className={`badge ${g.direction === 'UP' ? 'badge-crimson' : g.direction === 'DOWN' ? 'badge-blue' : 'badge-slate'}`}>
                        {g.direction}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sections 2-11, 14, 15, 16 Structured Summary */}
      <div className="grid-2">
        <div className="surface-card">
          <h3 style={{ marginBottom: 10 }}>8 & 9. Comparability & Skill Routing Provenance</h3>
          <div style={{ marginBottom: 10 }}>
            <span className="badge badge-teal">
              Overall: {s['8_comparabilityAssessment']?.overallClassification}
            </span>{' '}
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              Shared features: {s['8_comparabilityAssessment']?.sharedGeneCount} ({s['8_comparabilityAssessment']?.geneOverlapPct}%)
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Skill</th>
                  <th>Status</th>
                  <th>Compute / Privacy</th>
                </tr>
              </thead>
              <tbody>
                {(s['9_selectedAnalysisSkills']?.skillAssignments || []).map((sk: any) => (
                  <tr key={sk.skillId}>
                    <td>
                      <strong>{sk.skillName}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{sk.rationale}</div>
                    </td>
                    <td>
                      <span className={`badge ${sk.selectionStatus === 'SELECTED' ? 'badge-teal' : sk.selectionStatus.startsWith('BLOCKED') ? 'badge-crimson' : 'badge-slate'}`}>
                        {sk.selectionStatus}
                      </span>
                    </td>
                    <td className="mono" style={{ fontSize: 11 }}>
                      {sk.computeRequirements?.assignedProvider} · {sk.privacyRequirements?.decision}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="surface-card">
          <h3 style={{ marginBottom: 10 }}>14, 15 & 16. Literature, Limitations & Reproducibility</h3>
          <strong style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>Traceable Literature Citations</strong>
          {(lit.citations || []).length === 0 ? (
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 0 }}>No external literature references linked.</p>
          ) : (
            <ul style={{ margin: '0 0 12px', paddingLeft: 18, fontSize: 12.5 }}>
              {lit.citations.map((c: any) => (
                <li key={c.pmid} style={{ marginBottom: 4 }}>
                  <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-blue)' }}>
                    PMID:{c.pmid}
                  </a>{' '}
                  — {c.title} ({c.journal}, {c.pubDate})
                </li>
              ))}
            </ul>
          )}

          <strong style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>Scientific Limitations & Caveats</strong>
          <ul style={{ margin: '0 0 12px', paddingLeft: 18, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
            {(s['15_limitations']?.items || []).map((lim: string, i: number) => (
              <li key={i} style={{ marginBottom: 4 }}>{lim}</li>
            ))}
          </ul>

          <strong style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>Dataset Checksums & Checkpoints</strong>
          <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
            {(s['16_reproducibilityInformation']?.datasetChecksums || []).map((d: any) => (
              <div key={d.datasetId}>{d.name}: SHA-256 {d.sha256}</div>
            ))}
            <div>Plan ID: {s['16_reproducibilityInformation']?.planId} · Config: {s['16_reproducibilityInformation']?.configVersion}</div>
          </div>
        </div>
      </div>

      {/* Researcher Feedback Loop -> Track B Optimization Engine */}
      {!isSandbox && comparisonId && (
        <div className="surface-card no-print">
          <div className="row-gap" style={{ marginBottom: 8 }}>
            <MessageSquarePlus size={17} color="var(--accent-teal)" />
            <h3>Researcher Feedback Loop (Feeds Track B Optimization — Anonymized Metadata Only)</h3>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Rate scientific accuracy, checkpoint clarity, or routing quality. Only anonymized rating & category metadata are forwarded to the Developer Optimization Engine—never your private biological data or text notes.
          </p>
          <form onSubmit={submitFeedback} className="grid-3" style={{ alignItems: 'end' }}>
            <div className="field-group" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor="fb-rating">Scientific Utility Rating (1–5)</label>
              <select id="fb-rating" className="select" value={fbRating} onChange={(e) => setFbRating(Number(e.target.value))}>
                <option value={5}>5 — Publication-ready & accurate</option>
                <option value={4}>4 — Strong, minor threshold tuning helpful</option>
                <option value={3}>3 — Acceptable, needs better skill routing</option>
                <option value={2}>2 — Confusing mapping or weak comparability notes</option>
                <option value={1}>1 — Inaccurate or missed key biology</option>
              </select>
            </div>
            <div className="field-group" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor="fb-cat">Feedback Dimension</label>
              <select id="fb-cat" className="select" value={fbCategory} onChange={(e) => setFbCategory(e.target.value)}>
                <option value="scientific_utility">Statistical & Biological Utility</option>
                <option value="checkpoint_ergonomics">Checkpoint Ergonomics</option>
                <option value="semantic_mapping">Column / Schema Mapping</option>
                <option value="cell_identification">Cell Ontology Identification</option>
                <option value="pathway_relevance">Pathway Enrichment Relevance</option>
              </select>
            </div>
            <div className="row-gap">
              <input
                type="text"
                className="input"
                placeholder="Private lab notes (kept in your workspace only)..."
                value={fbComment}
                onChange={(e) => setFbComment(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={submittingFb}>
                {submittingFb ? 'Saving...' : 'Submit Feedback'}
              </button>
            </div>
          </form>
          {fbStatus && <div className="alert-banner success" style={{ marginTop: 10, marginBottom: 0 }}>{fbStatus}</div>}
        </div>
      )}
    </div>
  );
};
