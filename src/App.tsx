import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  Activity,
  Brain,
  Compass,
  Cpu,
  Database,
  ExternalLink,
  FileBarChart2,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  PlusCircle,
  Shield,
  Terminal,
} from 'lucide-react';
import {
  OperationType,
  auth,
  db,
  getStandaloneBrowserUrl,
  handleFirestoreError,
  isEmbeddedIframe,
  signInWithGooglePopup,
  signOutUser,
} from './lib/firebase';
import { apiRequest } from './lib/api';
import { ComparisonRecord, DatasetRecord, NavTab, SystemOverview } from './types/ucca';
import { ComparisonWizard } from './components/ComparisonWizard';
import { ReportViewer } from './components/ReportViewer';
import { PrivacySettingsView } from './components/PrivacySettingsView';
import { DeveloperDashboard } from './components/DeveloperDashboard';
import { ONBOARDING_STORAGE_KEY, OnboardingWelcomeModal } from './components/SpotlightTour';
import { DeepThinkingLab } from './components/DeepThinkingPanel';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showStandaloneLink, setShowStandaloneLink] = useState(isEmbeddedIframe());

  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [comparisons, setComparisons] = useState<ComparisonRecord[]>([]);
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [cellProfiles, setCellProfiles] = useState<any[]>([]);
  const [privacyGrants, setPrivacyGrants] = useState<any[]>([]);

  const [selectedComparison, setSelectedComparison] = useState<ComparisonRecord | null>(null);
  const [selectedReport, setSelectedReport] = useState<{ id?: string; report: any; isSandbox?: boolean } | null>(null);
  const [sandboxLoading, setSandboxLoading] = useState(false);

  // First-visit Welcome Modal & 7-Step Spotlight Walkthrough state
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(() => {
    try {
      return !window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
    } catch {
      return true;
    }
  });
  const [tourActive, setTourActive] = useState<boolean>(false);

  const dismissWelcome = () => {
    setWelcomeOpen(false);
    try {
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors in restricted iframes
    }
  };

  const launchSpotlightTour = () => {
    dismissWelcome();
    setSelectedComparison(null);
    setActiveTab('new_comparison');
    setTourActive(true);
  };

  // Load public system overview
  const refreshOverview = async () => {
    try {
      const data = await apiRequest<SystemOverview>('/api/v1/system/overview', { requireAuth: false });
      setOverview(data);
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    refreshOverview();
  }, []);

  // Firebase Auth listener + strictly authenticated Firestore realtime listeners
  useEffect(() => {
    let unsubComparisons: (() => void) | null = null;
    let unsubDatasets: (() => void) | null = null;
    let unsubProfiles: (() => void) | null = null;
    let unsubGrants: (() => void) | null = null;

    const cleanupListeners = () => {
      unsubComparisons?.();
      unsubDatasets?.();
      unsubProfiles?.();
      unsubGrants?.();
      unsubComparisons = null;
      unsubDatasets = null;
      unsubProfiles = null;
      unsubGrants = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      cleanupListeners();
      setUser(currentUser);
      setAuthReady(true);
      refreshOverview();

      if (!currentUser) {
        setComparisons([]);
        setDatasets([]);
        setCellProfiles([]);
        setPrivacyGrants([]);
        return;
      }

      // Realtime owner-scoped Firestore queries (matching firestore.rules exactly)
      unsubComparisons = onSnapshot(
        query(collection(db, 'comparisons'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as ComparisonRecord)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
          setComparisons(items);
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'comparisons');
          } catch {
            // Logged via structured FirestoreErrorInfo
          }
        }
      );

      unsubDatasets = onSnapshot(
        query(collection(db, 'datasets'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as DatasetRecord)
            .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
          setDatasets(items);
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'datasets');
          } catch {
            // Logged via structured FirestoreErrorInfo
          }
        }
      );

      unsubProfiles = onSnapshot(
        query(collection(db, 'cell_profiles'), where('ownerId', '==', currentUser.uid)),
        (snap) => setCellProfiles(snap.docs.map((d) => d.data())),
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'cell_profiles');
          } catch {
            // Logged via structured FirestoreErrorInfo
          }
        }
      );

      unsubGrants = onSnapshot(
        query(collection(db, 'privacy_grants'), where('ownerId', '==', currentUser.uid)),
        (snap) => setPrivacyGrants(snap.docs.map((d) => d.data())),
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'privacy_grants');
          } catch {
            // Logged via structured FirestoreErrorInfo
          }
        }
      );
    });

    return () => {
      cleanupListeners();
      unsubAuth();
    };
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    const res = await signInWithGooglePopup();
    if (!res.ok) {
      if (res.needsStandaloneTab) setShowStandaloneLink(true);
      if (res.errorMessage) setAuthError(res.errorMessage);
    }
  };

  // Run real public benchmark computation without requiring login first (unpersisted preview)
  const runLiveBenchmarkPreview = async (benchmarkId: string) => {
    setSandboxLoading(true);
    setAuthError(null);
    try {
      const res = await apiRequest('/api/v1/sandbox/benchmark-preview', {
        method: 'POST',
        body: { benchmarkId },
        requireAuth: false,
      });
      setSelectedReport({ report: res.report, isSandbox: true });
      setActiveTab('reports');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setSandboxLoading(false);
    }
  };

  const completedReports = comparisons.filter((c) => c.report);

  return (
    <div className="app-shell">
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="brand-block">
          <div className="brand-title">
            <span className="brand-mark">UC</span>
            <span>UCCA Platform</span>
          </div>
          <div className="brand-subtitle">Universal Cell Comparison Agent</div>
        </div>

        <div>
          <div className="nav-section-label">Researcher Workspace</div>
          <nav className="nav-list" aria-label="Researcher Navigation">
            <button
              type="button"
              id="nav-dashboard"
              className={`nav-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveTab('dashboard')}
            >
              <LayoutDashboard size={16} /> Dashboard
            </button>
            <button
              type="button"
              id="nav-new-comparison"
              className={`nav-btn ${activeTab === 'new_comparison' ? 'active' : ''}`}
              onClick={() => {
                setSelectedComparison(null);
                setActiveTab('new_comparison');
              }}
            >
              <PlusCircle size={16} /> New Comparison
            </button>
            <button
              type="button"
              id="nav-deep-thinking"
              className={`nav-btn ${activeTab === 'deep_thinking' ? 'active' : ''}`}
              onClick={() => {
                setTourActive(false);
                setActiveTab('deep_thinking');
              }}
            >
              <Brain size={16} /> Deep Thinking Lab / 深度思考
            </button>
            <button
              type="button"
              id="nav-datasets"
              className={`nav-btn ${activeTab === 'datasets' ? 'active' : ''}`}
              onClick={() => setActiveTab('datasets')}
            >
              <Database size={16} /> Datasets & Cell Profiles
            </button>
            <button
              type="button"
              id="nav-reports"
              className={`nav-btn ${activeTab === 'reports' ? 'active' : ''}`}
              onClick={() => setActiveTab('reports')}
            >
              <FileBarChart2 size={16} /> Reports ({completedReports.length})
            </button>
            <button
              type="button"
              id="nav-privacy"
              className={`nav-btn ${activeTab === 'privacy' ? 'active' : ''}`}
              onClick={() => setActiveTab('privacy')}
            >
              <Shield size={16} /> Privacy Settings
            </button>
            <button
              type="button"
              id="nav-guided-tour"
              className={`nav-btn ${tourActive ? 'active' : ''}`}
              onClick={launchSpotlightTour}
            >
              <Compass size={16} /> Interactive Guide / 8 步实战演练
            </button>
          </nav>
        </div>

        <div>
          <div className="nav-section-label">Engineering Governance</div>
          <nav className="nav-list" aria-label="Developer Navigation">
            <button
              type="button"
              id="nav-developer"
              className={`nav-btn ${activeTab === 'developer' ? 'dev-active' : ''}`}
              onClick={() => setActiveTab('developer')}
            >
              <Terminal size={16} /> Developer Console
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          {authReady && user ? (
            <>
              <div className="user-pill">
                <strong>{user.displayName || 'Authenticated Researcher'}</strong>
                <span>{user.email}</span>
                {overview?.authenticatedUser?.role === 'developer' && (
                  <span className="badge badge-amber" style={{ marginTop: 6 }}>DEVELOPER ROLE</span>
                )}
              </div>
              <button type="button" className="btn btn-sm" onClick={signOutUser}>
                <LogOut size={14} /> Sign Out
              </button>
            </>
          ) : (
            <>
              <button type="button" id="btn-google-signin" className="btn btn-primary btn-sm" onClick={handleSignIn}>
                <LogIn size={14} /> Sign in with Google
              </button>
              {showStandaloneLink && (
                <a
                  href={getStandaloneBrowserUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm"
                  style={{ fontSize: 11.5 }}
                >
                  <ExternalLink size={13} /> Open in Browser to Sign In
                </a>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="main-area">
        {authError && (
          <div className="alert-banner warn" role="alert">
            {authError}{' '}
            <a href={getStandaloneBrowserUrl()} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: 'inherit' }}>
              Open in Browser to Sign In
            </a>
          </div>
        )}

        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div>
            <div className="page-header">
              <div>
                <h1>Universal Cell Comparison Agent</h1>
                <p className="page-subtitle">
                  Modular, privacy-aware bioinformatics analysis platform. Compare cells, cell populations, clusters, cell states, and experimental cohorts with deterministic statistics, Cell Ontology verification, and reproducible 16-section reports.
                </p>
              </div>
              <div className="row-gap">
                <button type="button" className="btn" onClick={launchSpotlightTour}>
                  <Compass size={16} /> 7 步肿瘤用药交互演练
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setTourActive(false);
                    setSelectedComparison(null);
                    setActiveTab('new_comparison');
                  }}
                >
                  <PlusCircle size={16} /> Start New Comparison
                </button>
              </div>
            </div>

            {/* Overview KPI Cards */}
            <div className="grid-4" style={{ marginBottom: 20 }}>
              <div className="stat-card">
                <div className="stat-label">Saved Comparisons</div>
                <div className="stat-value">{comparisons.length}</div>
                <div className="stat-meta">{completedReports.length} completed report(s)</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Standardized Datasets</div>
                <div className="stat-value">{datasets.length}</div>
                <div className="stat-meta">{cellProfiles.length} reusable cell profile(s)</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Registered Scientific Skills</div>
                <div className="stat-value">{overview?.skillRegistry?.length ?? 16}</div>
                <div className="stat-meta">
                  Hallmark {overview?.geneSetLibrary?.hallmark50Count ?? 50} + GO/Reactome + .gmt
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Active Compute Infrastructure</div>
                <div className="stat-value" style={{ fontSize: 16 }}>
                  {overview?.computeInventory?.providers?.[0]?.cpuCores || 1} vCPU Active
                </div>
                <div className="stat-meta">External GPU Adapter: Pending Config</div>
              </div>
            </div>

            {/* Instant Real Benchmark Sandbox Preview (Works before Sign-In!) */}
            <div className="surface-card">
              <div className="row-between" style={{ marginBottom: 10 }}>
                <div className="row-gap">
                  <FlaskConical size={18} color="var(--accent-teal)" />
                  <h2>Interactive Reference Benchmarks (Real Statistical Execution)</h2>
                </div>
                <span className="badge badge-teal">ZERO FABRICATED OUTPUTS</span>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--ink-secondary)' }}>
                Inspect UCCA's live statistical engine immediately on curated human Bulk RNA-seq and scRNA-seq reference datasets, or sign in with Google to upload your own matrices and persist multi-checkpoint workflows.
              </p>
              <div className="grid-3">
                {(overview?.benchmarks || []).map((bm) => (
                  <div key={bm.id} style={{ border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="row-between">
                      <span className="badge badge-blue">{bm.modality}</span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{bm.species}</span>
                    </div>
                    <strong style={{ fontSize: 13.5 }}>{bm.name}</strong>
                    <p style={{ fontSize: 12, color: 'var(--ink-muted)', margin: 0, flexGrow: 1 }}>{bm.description}</p>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={sandboxLoading}
                      onClick={() => runLiveBenchmarkPreview(bm.id)}
                    >
                      {sandboxLoading ? 'Computing...' : 'Run Live Benchmark Preview'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Comparisons + Compute Infrastructure */}
            <div className="grid-2" style={{ marginTop: 16 }}>
              <div className="surface-card">
                <div className="row-between" style={{ marginBottom: 10 }}>
                  <h3>Recent Comparison Workflows</h3>
                  {!user && <span className="badge badge-slate">Sign in to view saved history</span>}
                </div>
                {comparisons.length === 0 ? (
                  <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
                    No saved comparisons yet. Click <strong>Start New Comparison</strong> to launch the 7-step Checkpoint workflow.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Title</th>
                          <th>State</th>
                          <th>Mode</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {comparisons.slice(0, 8).map((c) => (
                          <tr key={c.id}>
                            <td>
                              <strong>{c.title}</strong>
                              <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{c.id}</div>
                            </td>
                            <td>
                              <span className={`badge ${c.state === 'COMPLETED' ? 'badge-teal' : c.state === 'NEEDS_USER_INPUT' ? 'badge-amber' : 'badge-slate'}`}>
                                {c.state}
                              </span>
                            </td>
                            <td className="mono" style={{ fontSize: 11 }}>{c.selectionMode}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => {
                                  if (c.report) {
                                    setSelectedReport({ id: c.id, report: c.report });
                                    setActiveTab('reports');
                                  } else {
                                    setSelectedComparison(c);
                                    setActiveTab('new_comparison');
                                  }
                                }}
                              >
                                {c.report ? 'Open Report' : 'Resume'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="surface-card">
                <div className="row-gap" style={{ marginBottom: 10 }}>
                  <Cpu size={17} color="var(--accent-teal)" />
                  <h3>Available Computing Infrastructure</h3>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 0 }}>
                  {overview?.computeInventory?.routingPolicy}
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(overview?.computeInventory?.providers || []).map((p) => (
                    <div key={p.id} style={{ border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 10 }}>
                      <div className="row-between">
                        <strong style={{ fontSize: 13 }}>{p.name}</strong>
                        <span className={`badge ${p.status === 'ACTIVE' ? 'badge-teal' : 'badge-amber'}`}>
                          {p.status}
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 4 }}>
                        {p.type === 'CPU'
                          ? `${p.cpuCores} vCPU · ${p.freeMemoryMb}/${p.totalMemoryMb} MiB RAM free`
                          : p.type === 'GPU'
                          ? `Budget Cap: USD ${p.budgetCapUsd} · Provider: ${p.provider}`
                          : 'Institutional HPC / Slurm adapter template'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: NEW COMPARISON WIZARD */}
        {activeTab === 'new_comparison' && (
          <ComparisonWizard
            overview={overview}
            initialComparison={selectedComparison}
            isSignedIn={Boolean(user)}
            tourActive={tourActive}
            onExitTour={() => setTourActive(false)}
            onStartTour={launchSpotlightTour}
            onComparisonUpdated={(cmp) => setSelectedComparison(cmp)}
          />
        )}

        {/* TAB 2B: STANDALONE DEEP THINKING LAB */}
        {activeTab === 'deep_thinking' && (
          <DeepThinkingLab
            presets={
              overview?.deepThinkingPresets || [
                {
                  id: 'preset_aatf',
                  label: 'AATF → PSPC1 → 旁斑 lncRNA',
                  genes: ['AATF', 'PSPC1'],
                  context: 'Molecular Bridge Example: AATF–PSPC1 coupling to nuclear paraspeckle NEAT1 lncRNA.',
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
              ]
            }
          />
        )}

        {/* TAB 3: DATASETS & CELL PROFILES */}
        {activeTab === 'datasets' && (
          <div>
            <div className="page-header">
              <div>
                <h1>Datasets & Reusable Cell Profiles</h1>
                <p className="page-subtitle">
                  Immutable SHA-256 dataset provenance, standardization quality grades, and versioned Cell Ontology profiles.
                </p>
              </div>
            </div>

            <div className="surface-card">
              <h3 style={{ marginBottom: 10 }}>Your Standardized Datasets ({datasets.length})</h3>
              {datasets.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', margin: 0 }}>No persisted datasets yet. Attach datasets inside New Comparison.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Origin</th>
                        <th>Format / Modality</th>
                        <th>Species</th>
                        <th>Sensitivity</th>
                        <th>SHA-256</th>
                      </tr>
                    </thead>
                    <tbody>
                      {datasets.map((d) => (
                        <tr key={d.id}>
                          <td><strong>{d.name}</strong></td>
                          <td style={{ fontSize: 12 }}>{d.sourceOrigin || d.sourceType}</td>
                          <td className="mono">{d.detectedFormat} / {d.detectedModality}</td>
                          <td>{d.speciesInfo?.species}</td>
                          <td><span className="badge badge-slate">{d.sensitivityTier}</span></td>
                          <td className="mono" style={{ fontSize: 11 }}>{d.sha256.slice(0, 16)}...</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="surface-card">
              <h3 style={{ marginBottom: 10 }}>Reusable Cell Profiles ({cellProfiles.length})</h3>
              {cellProfiles.length === 0 ? (
                <p style={{ color: 'var(--ink-muted)', margin: 0 }}>Confirmed targets from Checkpoint 2 are saved here with ontology provenance and update history.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Profile Label</th>
                        <th>Entity Level</th>
                        <th>Ontology ID</th>
                        <th>Species</th>
                        <th>History Revisions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cellProfiles.map((p) => (
                        <tr key={p.id}>
                          <td><strong>{p.label}</strong></td>
                          <td><span className="badge badge-blue">{p.entityLevel}</span></td>
                          <td className="mono">{p.ontologyId}</td>
                          <td>{p.species}</td>
                          <td className="mono">{(p.updateHistory || []).length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: REPORTS */}
        {activeTab === 'reports' && (
          <div>
            <div className="page-header">
              <div>
                <h1>Scientific Comparison Reports</h1>
                <p className="page-subtitle">
                  16-section reproducible bioinformatics reports with interactive charts, epistemic source tags, and downloadable tables.
                </p>
              </div>
              {completedReports.length > 0 && (
                <select
                  className="select"
                  style={{ maxWidth: 340 }}
                  value={selectedReport?.id || ''}
                  onChange={(e) => {
                    const found = completedReports.find((c) => c.id === e.target.value);
                    if (found) setSelectedReport({ id: found.id, report: found.report });
                  }}
                >
                  <option value="">Select saved comparison report...</option>
                  {completedReports.map((c) => (
                    <option key={c.id} value={c.id}>{c.title} ({c.id})</option>
                  ))}
                </select>
              )}
            </div>

            {selectedReport?.report ? (
              <ReportViewer
                comparisonId={selectedReport.id}
                report={selectedReport.report}
                isSandbox={selectedReport.isSandbox}
              />
            ) : completedReports[0]?.report ? (
              <ReportViewer comparisonId={completedReports[0].id} report={completedReports[0].report} />
            ) : (
              <div className="surface-card">
                <p style={{ margin: '0 0 12px', color: 'var(--ink-secondary)' }}>
                  No report selected yet. Run a comparison workflow or launch a live Reference Benchmark Preview from the Dashboard.
                </p>
                <button type="button" className="btn btn-primary" onClick={() => runLiveBenchmarkPreview('bulk_interferon_response')}>
                  <Activity size={15} /> Preview Bulk RNA-seq Interferon Benchmark Report
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: PRIVACY SETTINGS */}
        {activeTab === 'privacy' && (
          <PrivacySettingsView grants={privacyGrants} isSignedIn={Boolean(user)} onRefresh={refreshOverview} />
        )}

        {/* TAB 6: DEVELOPER MONITORING CONSOLE */}
        {activeTab === 'developer' && <DeveloperDashboard isSignedIn={Boolean(user)} />}
      </main>

      <OnboardingWelcomeModal
        open={welcomeOpen}
        isSignedIn={Boolean(user)}
        onStartTour={launchSpotlightTour}
        onDismiss={dismissWelcome}
      />
    </div>
  );
};

export default App;
