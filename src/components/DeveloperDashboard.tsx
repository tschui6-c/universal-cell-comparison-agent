import React, { useEffect, useState } from 'react';
import { Activity, Check, GitBranch, RefreshCw, RotateCcw, ShieldOff, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

export const DeveloperDashboard: React.FC<{ isSignedIn: boolean }> = ({ isSignedIn }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [suggestionFilter, setSuggestionFilter] = useState<'PENDING' | 'REJECTED' | 'APPROVED' | 'ALL'>('PENDING');

  const loadDashboard = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest('/api/v1/developer/dashboard');
      setData(res);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSignedIn) {
      loadDashboard();
    }
  }, [isSignedIn]);

  const handleAction = async (path: string, body: any = {}) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(path, { method: 'POST', body });
      setStatusMsg('Developer governance action completed and logged.');
      await loadDashboard();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleTestPolicyGuard = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest('/api/v1/developer/suggestions', {
        method: 'POST',
        body: {
          affectedComponent: 'security/privacy_router/whitelist',
          issueDescription: 'Simulated attempt to weaken privacy policy automatically',
          rationale: 'Should be blocked by Security Policy Guard',
        },
      });
    } catch (err: any) {
      setStatusMsg(`Policy Guard Verified (Blocked as expected): ${err.message}`);
    }
  };

  const handleGenerateDemoSuggestion = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest('/api/v1/developer/suggestions', {
        method: 'POST',
        body: {
          affectedComponent: 'agent/data_optimization/semantic_mapper',
          issueDescription: 'Recurring custom column alias "gene_symbol_hgnc" triggered Checkpoint 1 manual confirmation.',
          proposedModification: {
            path: 'semanticMapping.confidenceAutoApproveThreshold',
            previousValue: data?.activeConfig?.configPayload?.semanticMapping?.confidenceAutoApproveThreshold ?? 0.85,
            proposedValue: 0.82,
            additionalAliases: { gene_symbol: ['gene_symbol_hgnc', 'official_symbol'] },
          },
          diff: '- semanticMapping.confidenceAutoApproveThreshold: 0.85\n+ semanticMapping.confidenceAutoApproveThreshold: 0.82\n+ semanticMapping.aliases.gene_symbol += ["gene_symbol_hgnc", "official_symbol"]',
          rationale: 'Adding verified HGNC alias improves auto-mapping precision without relaxing scientific validation.',
          expectedImpact: 'Reduces Checkpoint 1 friction by ~30% on GEO-formatted count tables.',
          risks: 'Low risk; all changes pass staging schema checks and remain revertible via version rollback.',
        },
      });
      setStatusMsg('Generated new optimization suggestion awaiting developer review.');
      await loadDashboard();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Developer Monitoring & Agent Optimization Console</h1>
          <p className="page-subtitle">
            Track B parallel non-blocking telemetry, optimization suggestion governance, staging validation, and versioned configuration rollback.
          </p>
        </div>
        <div className="row-gap">
          <button type="button" className="btn btn-sm" onClick={handleTestPolicyGuard}>
            <ShieldOff size={14} /> Verify Security Lock
          </button>
          <button type="button" className="btn btn-sm" onClick={handleGenerateDemoSuggestion}>
            <Sparkles size={14} /> Propose Config Optimization
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={loadDashboard} disabled={loading}>
            <RefreshCw size={14} /> {loading ? 'Refreshing...' : 'Refresh Telemetry'}
          </button>
        </div>
      </div>

      {/* Mandatory Metadata-Only Isolation Notice */}
      <div className="alert-banner warn">
        <strong>Metadata-Only Developer Isolation Enforced:</strong> Developers cannot inspect raw biological files, expression matrices, patient data, or private URLs. Every record below passes through the allowlist <code>MetadataPrivacyFilter</code>.
      </div>

      {errorMsg && <div className="alert-banner error" role="alert">{errorMsg}</div>}
      {statusMsg && <div className="alert-banner success">{statusMsg}</div>}

      {!data && !errorMsg && (
        <div className="surface-card">
          <p style={{ margin: '0 0 10px', color: 'var(--ink-secondary)' }}>
            Sign in with an authorized Developer account to load Track B metadata telemetry and configuration versions.
          </p>
          <button type="button" className="btn btn-primary" onClick={loadDashboard}>
            Authenticate & Load Developer Console
          </button>
        </div>
      )}

      {data && (
        <>
          {/* KPI Metrics */}
          <div className="grid-4" style={{ marginBottom: 16 }}>
            <div className="stat-card">
              <div className="stat-label">Tracked Events (Metadata-Only)</div>
              <div className="stat-value">{data.metrics.totalEvents}</div>
              <div className="stat-meta">Non-blocking Track B stream</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Error Rate / Avg Latency</div>
              <div className="stat-value">{data.metrics.errorRatePct}%</div>
              <div className="stat-meta">Avg stage duration: {data.metrics.avgExecutionMs} ms</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Researcher Feedback Avg</div>
              <div className="stat-value">
                {data.metrics.avgResearcherFeedbackRating !== null ? `${data.metrics.avgResearcherFeedbackRating} / 5` : '—'}
              </div>
              <div className="stat-meta">Anonymized post-report ratings</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Active Config Version</div>
              <div className="stat-value">{data.metrics.activeConfigVersion}</div>
              <div className="stat-meta">{data.metrics.pendingSuggestions} proposal(s) awaiting review</div>
            </div>
          </div>

          {/* Optimization Suggestions Review Queue */}
          {(() => {
            const allSuggestions = data.suggestions || [];
            const pendingList = allSuggestions.filter((s: any) => s.status === 'PENDING_REVIEW' || s.status === 'IN_REVIEW');
            const rejectedList = allSuggestions.filter((s: any) => s.status === 'REJECTED');
            const approvedList = allSuggestions.filter((s: any) => s.status === 'APPROVED');
            const visibleSuggestions =
              suggestionFilter === 'PENDING'
                ? pendingList
                : suggestionFilter === 'REJECTED'
                ? rejectedList
                : suggestionFilter === 'APPROVED'
                ? approvedList
                : allSuggestions;

            return (
              <div className="surface-card">
                <div className="row-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                  <div className="row-gap">
                    <Activity size={17} color="var(--accent-teal)" />
                    <h3>Agent Optimization Suggestions (Monitoring → Suggestion → Staging → Approval → Versioned Release)</h3>
                  </div>
                  <div className="row-gap">
                    <button
                      type="button"
                      className={`btn btn-sm ${suggestionFilter === 'PENDING' ? 'btn-primary' : ''}`}
                      onClick={() => setSuggestionFilter('PENDING')}
                    >
                      Pending ({pendingList.length})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${suggestionFilter === 'REJECTED' ? 'btn-primary' : ''}`}
                      onClick={() => setSuggestionFilter('REJECTED')}
                    >
                      Rejected ({rejectedList.length})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${suggestionFilter === 'APPROVED' ? 'btn-primary' : ''}`}
                      onClick={() => setSuggestionFilter('APPROVED')}
                    >
                      Approved ({approvedList.length})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${suggestionFilter === 'ALL' ? 'btn-primary' : ''}`}
                      onClick={() => setSuggestionFilter('ALL')}
                    >
                      All ({allSuggestions.length})
                    </button>
                  </div>
                </div>

                {visibleSuggestions.length === 0 ? (
                  <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
                    {suggestionFilter === 'PENDING'
                      ? 'No pending optimization suggestions. Rejected suggestions are suppressed from re-appearing automatically.'
                      : `No ${suggestionFilter.toLowerCase()} suggestions found.`}
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {visibleSuggestions.map((sug: any) => (
                      <div key={sug.id} style={{ border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 14 }}>
                        <div className="row-between" style={{ marginBottom: 8 }}>
                          <div>
                            <span className="mono" style={{ fontWeight: 600 }}>{sug.proposalId}</span>{' '}
                            <span className="badge badge-blue">{sug.affectedComponent}</span>{' '}
                            <span
                              className={`badge ${
                                sug.status === 'APPROVED'
                                  ? 'badge-teal'
                                  : sug.status === 'REJECTED'
                                  ? 'badge-crimson'
                                  : 'badge-amber'
                              }`}
                            >
                              {sug.status}
                            </span>
                            {sug.status === 'REJECTED' && (
                              <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--ink-muted)' }}>
                                (Suppressed from auto-regeneration)
                              </span>
                            )}
                          </div>
                          {(sug.status === 'PENDING_REVIEW' || sug.status === 'IN_REVIEW') && (
                            <div className="row-gap">
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleAction(`/api/v1/developer/suggestions/${sug.id}/review`, { notes: 'Staging checks inspected' })}
                              >
                                Mark In Review
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => handleAction(`/api/v1/developer/suggestions/${sug.id}/approve`, { notes: 'Approved for versioned release' })}
                              >
                                <Check size={13} /> Approve & Release Version
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => handleAction(`/api/v1/developer/suggestions/${sug.id}/reject`, { notes: 'Rejected by developer' })}
                              >
                                <X size={13} /> Reject
                              </button>
                            </div>
                          )}
                        </div>

                        <p style={{ margin: '0 0 8px', fontSize: 13 }}><strong>Issue:</strong> {sug.issueDescription}</p>
                        {sug.diff && <pre className="diff-block" style={{ marginBottom: 8 }}>{sug.diff}</pre>}
                        <div className="grid-3" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          <div><strong>Rationale:</strong> {sug.rationale}</div>
                          <div><strong>Expected Impact:</strong> {sug.expectedImpact}</div>
                          <div><strong>Risks:</strong> {sug.risks}</div>
                        </div>
                        {sug.stagingTestResults && (
                          <div className="row-gap" style={{ marginTop: 8 }}>
                            <span className={`badge ${sug.stagingTestResults.passedAll ? 'badge-teal' : 'badge-crimson'}`}>
                              Staging Checks: {sug.stagingTestResults.passedAll ? 'PASSED' : 'FAILED'}
                            </span>
                            {(sug.stagingTestResults.checks || []).map((c: any) => (
                              <span key={c.name} className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                                {c.passed ? '✓' : '✗'} {c.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Configuration Versions & One-Click Rollback */}
          <div className="grid-2" style={{ marginTop: 16 }}>
            <div className="surface-card">
              <div className="row-gap" style={{ marginBottom: 10 }}>
                <GitBranch size={17} color="var(--accent-teal)" />
                <h3>Versioned Configurations & Rollback</h3>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Version</th>
                      <th>Summary</th>
                      <th>Approved By</th>
                      <th>State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.configurationVersions || []).map((v: any) => (
                      <tr key={v.id}>
                        <td className="mono" style={{ fontWeight: 600 }}>{v.versionTag}</td>
                        <td style={{ fontSize: 12 }}>{v.changeSummary}</td>
                        <td className="mono" style={{ fontSize: 11 }}>{v.approvedBy}</td>
                        <td>
                          {v.isActive ? (
                            <span className="badge badge-teal">ACTIVE</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => handleAction(`/api/v1/developer/config-versions/${v.id}/rollback`, { reason: 'Developer console rollback' })}
                            >
                              <RotateCcw size={12} /> Rollback
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Skill Usage & Metadata Decision Stream */}
            <div className="surface-card">
              <h3 style={{ marginBottom: 10 }}>Metadata-Only Decision Event Stream</h3>
              <div className="row-gap" style={{ marginBottom: 10 }}>
                {Object.entries(data.metrics.skillUsage || {}).map(([sk, cnt]) => (
                  <span key={sk} className="badge badge-blue">{sk}: {String(cnt)}</span>
                ))}
              </div>
              <div className="table-wrap" style={{ maxHeight: 280 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Task ID</th>
                      <th>Stage</th>
                      <th>Duration</th>
                      <th>Config</th>
                      <th>Error Cat.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.recentEvents || []).slice(0, 15).map((ev: any) => (
                      <tr key={ev.id}>
                        <td className="mono" style={{ fontSize: 11 }}>{ev.taskId}</td>
                        <td className="mono" style={{ fontSize: 11 }}>{ev.stage}</td>
                        <td className="mono" style={{ fontSize: 11 }}>{ev.durationMs}ms</td>
                        <td className="mono" style={{ fontSize: 11 }}>{ev.configVersion}</td>
                        <td>
                          <span className={`badge ${ev.errorCategory === 'NONE' ? 'badge-slate' : 'badge-crimson'}`}>
                            {ev.errorCategory}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
