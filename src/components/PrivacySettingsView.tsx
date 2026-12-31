import React, { useEffect, useState } from 'react';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';

export const PrivacySettingsView: React.FC<{
  grants: any[];
  isSignedIn: boolean;
  onRefresh: () => void;
}> = ({ grants, isSignedIn, onRefresh }) => {
  const [provider, setProvider] = useState('Google-Vertex-Enterprise');
  const [serviceModelId, setServiceModelId] = useState('gemini-2.5-pro-zero-retention');
  const [retentionPolicy, setRetentionPolicy] = useState<'ZERO_RETENTION' | 'NO_TRAINING_STANDARD_RETENTION'>('ZERO_RETENTION');
  const [noTrainingVerified, setNoTrainingVerified] = useState(true);
  const [allowedFields, setAllowedFields] = useState('column_headers,summary_metadata,gene_symbols');
  const [purpose, setPurpose] = useState('Semantic column header mapping assistance (no raw matrices)');
  const [expiresInDays, setExpiresInDays] = useState(30);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live fail-closed router test
  const [testSensitivity, setTestSensitivity] = useState('CONFIDENTIAL');
  const [testFields, setTestFields] = useState('raw_expression_matrix');
  const [testDecision, setTestDecision] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  useEffect(() => {
    if (!isSignedIn) return;
    apiRequest<{ auditLogs: any[] }>('/api/v1/privacy/audit-logs')
      .then((res) => setAuditLogs(res.auditLogs || []))
      .catch(() => {});
  }, [isSignedIn, grants.length]);

  const handleCreateGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const fields = allowedFields.split(',').map((s) => s.trim()).filter(Boolean);
      await apiRequest('/api/v1/privacy/grants', {
        method: 'POST',
        body: {
          provider,
          serviceModelId,
          retentionPolicy,
          noTrainingVerified,
          allowedDataCategories: fields,
          allowedFields: fields,
          purpose,
          expiresInDays,
        },
      });
      setStatusMsg('3-Level External Authorization Grant created and logged to Audit Trail.');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await apiRequest(`/api/v1/privacy/grants/${id}/revoke`, { method: 'POST' });
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleTestRouter = async () => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ decision: any }>('/api/v1/privacy/evaluate', {
        method: 'POST',
        body: {
          datasetSensitivity: testSensitivity,
          requestedEnvironment: 'EXTERNAL_SERVICE',
          requestedFields: testFields.split(',').map((s) => s.trim()).filter(Boolean),
        },
      });
      setTestDecision(res.decision);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Hybrid Privacy & External Authorization Settings</h1>
          <p className="page-subtitle">
            Fail-closed Privacy-Aware Execution Router enforcing 3-level authorization (Service, Data, Task), no-training policy verification, and raw matrix egress blocking.
          </p>
        </div>
        <span className="badge badge-teal"><Lock size={12} /> FAIL-CLOSED ACTIVE</span>
      </div>

      {errorMsg && <div className="alert-banner error" role="alert">{errorMsg}</div>}
      {statusMsg && <div className="alert-banner success">{statusMsg}</div>}

      <div className="grid-2" style={{ marginBottom: 16 }}>
        {/* Create 3-level grant */}
        <form onSubmit={handleCreateGrant} className="surface-card">
          <div className="row-gap" style={{ marginBottom: 10 }}>
            <ShieldCheck size={17} color="var(--accent-teal)" />
            <h3>Create 3-Level External Service Whitelist Grant</h3>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="grt-prov">Level 1 — Approved Provider</label>
            <input id="grt-prov" className="input" value={provider} onChange={(e) => setProvider(e.target.value)} required />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="grt-mod">Level 1 — Exact Model / Service Identifier</label>
            <input id="grt-mod" className="input" value={serviceModelId} onChange={(e) => setServiceModelId(e.target.value)} required />
          </div>
          <div className="grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="grt-ret">Retention Policy Distinction</label>
              <select id="grt-ret" className="select" value={retentionPolicy} onChange={(e) => setRetentionPolicy(e.target.value as any)}>
                <option value="ZERO_RETENTION">Zero-Retention (Strongest)</option>
                <option value="NO_TRAINING_STANDARD_RETENTION">No-Training (Standard Log Retention)</option>
              </select>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="grt-exp">Expiration (Days)</label>
              <input id="grt-exp" type="number" min="1" max="365" className="input" value={expiresInDays} onChange={(e) => setExpiresInDays(Number(e.target.value))} />
            </div>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="grt-fields">Level 2 — Permitted Fields (Raw matrices & PII blocked)</label>
            <input id="grt-fields" className="input mono" value={allowedFields} onChange={(e) => setAllowedFields(e.target.value)} />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="grt-purp">Level 3 — Explicit Scientific Purpose</label>
            <input id="grt-purp" className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)} required />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, fontSize: 12.5 }}>
            <input type="checkbox" checked={noTrainingVerified} onChange={(e) => setNoTrainingVerified(e.target.checked)} />
            Verified provider contract prohibits using customer biological data for model training
          </label>
          <button type="submit" className="btn btn-primary">Save Whitelist Grant</button>
        </form>

        {/* Live Fail-Closed Policy Simulator */}
        <div className="surface-card">
          <div className="row-gap" style={{ marginBottom: 10 }}>
            <ShieldAlert size={17} color="var(--accent-amber)" />
            <h3>Live Privacy-Aware Execution Router Verification</h3>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 0 }}>
            Verify fail-closed routing rules before executing any external semantic helper. Attempting to send `raw_expression_matrix` or `RESTRICTED_PHI` is unconditionally blocked.
          </p>
          <div className="field-group">
            <label className="field-label" htmlFor="sim-sens">Dataset Sensitivity Tier</label>
            <select id="sim-sens" className="select" value={testSensitivity} onChange={(e) => setTestSensitivity(e.target.value)}>
              <option value="PUBLIC">PUBLIC</option>
              <option value="INTERNAL">INTERNAL</option>
              <option value="CONFIDENTIAL">CONFIDENTIAL</option>
              <option value="RESTRICTED_PHI">RESTRICTED_PHI</option>
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="sim-fields">Simulated Outbound Fields</label>
            <select id="sim-fields" className="select" value={testFields} onChange={(e) => setTestFields(e.target.value)}>
              <option value="raw_expression_matrix">raw_expression_matrix (Expected: DENY)</option>
              <option value="patient_pii">patient_pii (Expected: DENY)</option>
              <option value="column_headers">column_headers (ALLOW only with active 3-tier grant)</option>
              <option value="column_headers,summary_metadata">column_headers,summary_metadata</option>
            </select>
          </div>
          <button type="button" className="btn" onClick={handleTestRouter}>Evaluate Privacy Router</button>

          {testDecision && (
            <div className={`alert-banner ${testDecision.allowed ? 'success' : 'error'}`} style={{ marginTop: 12 }}>
              <strong>Decision: {testDecision.decision}</strong>
              <div style={{ marginTop: 4 }}>{testDecision.reason}</div>
            </div>
          )}
        </div>
      </div>

      {/* Active Grants Table */}
      <div className="surface-card">
        <h3 style={{ marginBottom: 10 }}>Your External Service Authorizations ({grants.length})</h3>
        {grants.length === 0 ? (
          <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
            No external services authorized. UCCA executes 100% locally / in-boundary by default (fail-closed).
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Provider / Model</th>
                  <th>Retention Policy</th>
                  <th>Allowed Fields</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((g) => (
                  <tr key={g.id}>
                    <td>
                      <strong>{g.provider}</strong>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{g.serviceModelId}</div>
                    </td>
                    <td><span className="badge badge-blue">{g.retentionPolicy}</span></td>
                    <td className="mono" style={{ fontSize: 11 }}>{(g.allowedFields || []).join(', ')}</td>
                    <td className="mono" style={{ fontSize: 11 }}>{new Date(g.expiresAt).toLocaleDateString()}</td>
                    <td><span className={`badge ${g.status === 'ACTIVE' ? 'badge-teal' : 'badge-slate'}`}>{g.status}</span></td>
                    <td>
                      {g.status === 'ACTIVE' && (
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => handleRevoke(g.id)}>
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Scoped Privacy Audit Log */}
      {auditLogs.length > 0 && (
        <div className="surface-card">
          <h3 style={{ marginBottom: 10 }}>Privacy & Security Audit Trail</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Action</th>
                  <th>Decision</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.slice(0, 12).map((a) => (
                  <tr key={a.id}>
                    <td className="mono" style={{ fontSize: 11 }}>{new Date(a.createdAt).toLocaleString()}</td>
                    <td className="mono">{a.action}</td>
                    <td>
                      <span className={`badge ${a.decision === 'ALLOW' ? 'badge-teal' : a.decision === 'DENY' ? 'badge-crimson' : 'badge-slate'}`}>
                        {a.decision}
                      </span>
                    </td>
                    <td style={{ fontSize: 12 }}>{a.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
