import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  ExternalLink,
  FlaskConical,
  Globe,
  Link2,
  Pill,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

/**
 * Interactive SVG Swanson A -> B -> C Knowledge Bridge Graph
 * Column A (Observed Gene) --[Solid 1-Hop Direct]--> Column B (Bridge) --[Dashed 2-Hop Analogy]--> Column C (Hidden Discovery)
 */
const ABCBridgeSvgGraph: React.FC<{
  hypotheses: any[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}> = ({ hypotheses, selectedId, onSelect }) => {
  if (!hypotheses || hypotheses.length === 0) return null;

  const rows = hypotheses.slice(0, 5);
  const W = 760;
  const rowH = 74;
  const H = Math.max(145, 48 + rows.length * rowH);

  const colA = { x: 16, w: 196 };
  const colB = { x: 266, w: 222 };
  const colC = { x: 540, w: 204 };

  const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  return (
    <div className="chart-container" style={{ marginBottom: 14 }}>
      <div className="row-between" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>Swanson A → B → C 跨桥推理知识图谱（点击任意路径查看详情）</strong>
        <div className="row-gap" style={{ fontSize: 11.5 }}>
          <span className="badge badge-teal">实线：1 跳直接证据</span>
          <span className="badge badge-amber">虚线：2 跳间接类比 / 隐藏假说</span>
        </div>
      </div>

      <div style={{ width: '100%', overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: 560, height: 'auto', display: 'block' }} role="img" aria-label="Swanson ABC Literature Discovery Graph">
          <defs>
            <marker id="ucca-arrow-direct" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e" />
            </marker>
            <marker id="ucca-arrow-indirect" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#b45309" />
            </marker>
          </defs>

          {/* Column Headers */}
          <text x={colA.x + colA.w / 2} y={18} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f766e">
            起点 A · 实验观测异常
          </text>
          <text x={colB.x + colB.w / 2} y={18} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1d4ed8">
            桥梁 B · 1 跳互作 / 通路机制
          </text>
          <text x={colC.x + colC.w / 2} y={18} textAnchor="middle" fontSize="11" fontWeight="700" fill="#b45309">
            隐藏 C · 2 跳跨桥假说 / 老药类比
          </text>

          {rows.map((h, idx) => {
            const y = 32 + idx * rowH;
            const cy = y + 26;
            const isSel = selectedId === h.id || (!selectedId && idx === 0);
            const isDrug = h.bridgeType === 'DRUG_REPURPOSING_ANALOGY';

            return (
              <g
                key={h.id}
                onClick={() => onSelect(h.id)}
                style={{ cursor: 'pointer', opacity: isSel ? 1 : 0.72 }}
              >
                {/* Edge A -> B (Solid Direct) */}
                <line
                  x1={colA.x + colA.w}
                  y1={cy}
                  x2={colB.x - 4}
                  y2={cy}
                  stroke="#0f766e"
                  strokeWidth={isSel ? 2.2 : 1.5}
                  markerEnd="url(#ucca-arrow-direct)"
                />
                <text x={(colA.x + colA.w + colB.x) / 2} y={cy - 6} textAnchor="middle" fontSize="9.5" fill="#0f766e">
                  1-Hop
                </text>

                {/* Edge B -> C (Dashed Indirect Analogy) */}
                <line
                  x1={colB.x + colB.w}
                  y1={cy}
                  x2={colC.x - 4}
                  y2={cy}
                  stroke="#b45309"
                  strokeWidth={isSel ? 2.2 : 1.5}
                  strokeDasharray="5 3"
                  markerEnd="url(#ucca-arrow-indirect)"
                />
                <text x={(colB.x + colB.w + colC.x) / 2} y={cy - 6} textAnchor="middle" fontSize="9.5" fill="#b45309">
                  {isDrug ? '老药类比' : '跨桥推理'}
                </text>

                {/* Node A */}
                <rect
                  x={colA.x}
                  y={y}
                  width={colA.w}
                  height={52}
                  rx={8}
                  fill={isSel ? '#e6f4f2' : '#f8fafc'}
                  stroke={isSel ? '#0f766e' : '#cbd5e1'}
                  strokeWidth={isSel ? 1.8 : 1}
                />
                <text x={colA.x + 10} y={y + 21} fontSize="11.5" fontWeight="700" fill="#0f172a">
                  {truncate(h.chain?.A?.label || h.matchedGenes?.join('/'), 22)}
                </text>
                <text x={colA.x + 10} y={y + 39} fontSize="9.5" fill="#475569">
                  {truncate(h.observedSignal || h.chain?.A?.detail || '', 26)}
                </text>

                {/* Node B */}
                <rect
                  x={colB.x}
                  y={y}
                  width={colB.w}
                  height={52}
                  rx={8}
                  fill={isSel ? '#e8f0fe' : '#f8fafc'}
                  stroke={isSel ? '#1d4ed8' : '#cbd5e1'}
                  strokeWidth={isSel ? 1.8 : 1}
                />
                <text x={colB.x + 10} y={y + 21} fontSize="11" fontWeight="700" fill="#0f172a">
                  {truncate(h.chain?.B?.label || 'Bridge', 25)}
                </text>
                <text x={colB.x + 10} y={y + 39} fontSize="9.5" fill="#475569">
                  {truncate(h.chain?.B?.detail || '', 29)}
                </text>

                {/* Node C */}
                <rect
                  x={colC.x}
                  y={y}
                  width={colC.w}
                  height={52}
                  rx={8}
                  fill={isSel ? '#fef4e3' : '#f8fafc'}
                  stroke={isSel ? '#b45309' : '#cbd5e1'}
                  strokeWidth={isSel ? 1.8 : 1}
                />
                <text x={colC.x + 10} y={y + 21} fontSize="11" fontWeight="700" fill="#0f172a">
                  {truncate(h.chain?.C?.label || 'Hidden Hypothesis', 23)}
                </text>
                <text x={colC.x + 10} y={y + 39} fontSize="9.5" fill="#b45309" fontWeight="600">
                  置信度 {h.confidenceScore}/100 · {isDrug ? '跨界老药' : '隐藏机制'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

/**
 * Reusable Deep Thinking Report Panel (embedded inside Step 7 ReportViewer AND DeepThinkingLab)
 */
export const DeepThinkingSection: React.FC<{
  deepThinking: any;
  allowLiveRefresh?: boolean;
}> = ({ deepThinking, allowLiveRefresh = true }) => {
  const [liveData, setLiveData] = useState<any>(deepThinking);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    setLiveData(deepThinking);
    setSelectedId(deepThinking?.hypotheses?.[0]?.id || null);
  }, [deepThinking]);

  if (!liveData) return null;

  const hypotheses = liveData.hypotheses || [];
  const directEvidence = liveData.directEvidence || [];
  const activeHyp = hypotheses.find((h: any) => h.id === selectedId) || hypotheses[0] || null;

  const handleLiveEnrich = async () => {
    const genes = (liveData.queriedGenes || []).slice(0, 6);
    if (genes.length === 0) return;
    setLoadingLive(true);
    setLiveError(null);
    try {
      const res = await apiRequest<{ result: any }>('/api/v1/deep-thinking/explore', {
        method: 'POST',
        body: {
          genes,
          researchContext: liveData.researchContext || '',
          enableLiveWebSearch: true,
        },
        requireAuth: false,
      });
      setLiveData(res.result);
      setSelectedId(res.result?.hypotheses?.[0]?.id || null);
    } catch (err: any) {
      setLiveError(err.message);
    } finally {
      setLoadingLive(false);
    }
  };

  return (
    <div className="surface-card" data-tour-id="tour-step-8-deep-thinking" style={{ borderColor: 'rgba(15, 118, 110, 0.32)' }}>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <div className="row-gap">
          <Brain size={19} color="var(--accent-teal)" />
          <div>
            <h3 style={{ fontSize: 16 }}>Deep Thinking · 深度思考与隐藏假说推理（Swanson A → B → C）</h3>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              结合 1 跳直接证据 + 2 跳分子跨桥 / 跨适应症老药类比（仅发公开基因符号，零原始数据泄露）
            </div>
          </div>
        </div>
        <div className="row-gap no-print">
          <span className="badge badge-amber">AI_HYPOTHESIS · 需湿实验验证</span>
          {allowLiveRefresh && (liveData.queriedGenes || []).length > 0 && (
            <button type="button" className="btn btn-sm btn-primary" onClick={handleLiveEnrich} disabled={loadingLive}>
              <Globe size={13} /> {loadingLive ? '正在实时检索 3700万+ 文献库...' : '实时连网深挖 (STRING + Europe PMC + Open Targets)'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Bar */}
      <div className="grid-4" style={{ marginBottom: 12 }}>
        <div className="stat-card">
          <div className="stat-label">1 跳直接证据</div>
          <div className="stat-value" style={{ fontSize: 20 }}>{liveData.summary?.directEvidenceCount ?? directEvidence.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">2 跳隐藏假说总数</div>
          <div className="stat-value" style={{ fontSize: 20, color: 'var(--accent-teal)' }}>{liveData.summary?.hiddenHypothesisCount ?? hypotheses.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">分子机制跨桥 / 老药类比</div>
          <div className="stat-value" style={{ fontSize: 18 }}>
            {liveData.summary?.molecularBridgeCount ?? 0} / {liveData.summary?.drugRepurposingCount ?? 0}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">公网实时检索源</div>
          <div className="stat-value" style={{ fontSize: 13 }}>
            {(liveData.summary?.liveSourcesQueried || []).length > 0
              ? liveData.summary.liveSourcesQueried.join(' · ')
              : '内置精选图谱（可点右上实时深挖）'}
          </div>
        </div>
      </div>

      {liveError && <div className="alert-banner warn">{liveError}</div>}

      {/* Interactive SVG A -> B -> C Reasoning Graph */}
      <ABCBridgeSvgGraph hypotheses={hypotheses} selectedId={selectedId} onSelect={setSelectedId} />

      {/* Selected Hypothesis Deep-Dive Card */}
      {activeHyp ? (
        <div
          style={{
            border: '1.5px solid var(--accent-teal)',
            borderRadius: 10,
            padding: 15,
            background: '#fbfefd',
            marginBottom: 14,
          }}
        >
          <div className="row-between" style={{ marginBottom: 8 }}>
            <div className="row-gap">
              {activeHyp.bridgeType === 'DRUG_REPURPOSING_ANALOGY' ? (
                <span className="badge badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Pill size={12} /> 间接类比 · 老药新用 / 联合增敏假说
                </span>
              ) : (
                <span className="badge badge-teal" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Link2 size={12} /> 分子跨桥 · 隐藏调控机制假说
                </span>
              )}
              {activeHyp.liveVerified && <span className="badge badge-blue">LIVE API 已实时增强</span>}
            </div>
            <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-teal)' }}>
              桥接置信度：{activeHyp.confidenceScore} / 100
            </span>
          </div>

          {/* 3-Box A -> B -> C Chain */}
          <div className="grid-3" style={{ marginBottom: 12 }}>
            <div style={{ background: '#ffffff', border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 10 }}>
              <div className="mono" style={{ fontSize: 10.5, color: 'var(--accent-teal)', fontWeight: 700 }}>起点 A · 实验观测</div>
              <strong style={{ fontSize: 13, display: 'block', marginTop: 2 }}>{activeHyp.chain?.A?.label}</strong>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>{activeHyp.observedSignal}</div>
            </div>
            <div style={{ background: '#ffffff', border: '1px solid var(--accent-blue)', borderRadius: 8, padding: 10 }}>
              <div className="mono" style={{ fontSize: 10.5, color: 'var(--accent-blue)', fontWeight: 700 }}>桥梁 B · 1 跳实证</div>
              <strong style={{ fontSize: 13, display: 'block', marginTop: 2 }}>{activeHyp.chain?.B?.label}</strong>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>{activeHyp.chain?.B?.detail}</div>
            </div>
            <div style={{ background: '#fffbeb', border: '1px solid var(--accent-amber)', borderRadius: 8, padding: 10 }}>
              <div className="mono" style={{ fontSize: 10.5, color: 'var(--accent-amber)', fontWeight: 700 }}>隐藏推论 C · 2 跳发现</div>
              <strong style={{ fontSize: 13, display: 'block', marginTop: 2 }}>{activeHyp.chain?.C?.label}</strong>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>{activeHyp.chain?.C?.detail}</div>
            </div>
          </div>

          <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--ink-primary)', lineHeight: 1.6 }}>
            <strong>隐藏推理结论：</strong>
            {activeHyp.hiddenHypothesis}
          </p>
          <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--ink-secondary)' }}>
            <strong>类比/跨桥逻辑：</strong>
            {activeHyp.analogyRationale}
          </p>

          {/* Live Open Targets Known Clinical Drugs if retrieved */}
          {(activeHyp.liveKnownDrugs || []).length > 0 && (
            <div style={{ marginBottom: 10, padding: 10, background: '#ffffff', border: '1px solid var(--border-hairline)', borderRadius: 8 }}>
              <strong style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
                Open Targets 实时检索到的临床药物记录（可用于跨适应症类比）：
              </strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {activeHyp.liveKnownDrugs.map((d: any, i: number) => (
                  <a
                    key={i}
                    href={d.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="badge badge-blue"
                    style={{ textDecoration: 'none' }}
                  >
                    {d.drugName} (Phase {d.clinicalPhase} · {d.indication}) ↗
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Wet-Lab Validation Suggestions + Verifiable References */}
          <div className="grid-2">
            <div style={{ background: '#ffffff', border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 10 }}>
              <strong style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                <FlaskConical size={13} color="var(--accent-teal)" /> 建议湿实验验证方案
              </strong>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, color: 'var(--ink-secondary)' }}>
                {(activeHyp.validationExperiments || []).map((v: string, i: number) => (
                  <li key={i} style={{ marginBottom: 3 }}>{v}</li>
                ))}
              </ul>
            </div>

            <div style={{ background: '#ffffff', border: '1px solid var(--border-hairline)', borderRadius: 8, padding: 10 }}>
              <strong style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>可溯源权威证据与文献链接</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(activeHyp.references || []).map((ref: any, i: number) => (
                  <a
                    key={i}
                    href={ref.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 12, color: 'var(--accent-blue)', textDecoration: 'none', display: 'flex', alignItems: 'flex-start', gap: 5 }}
                  >
                    <ExternalLink size={12} style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>
                      <strong className="mono">[{ref.accession}]</strong> {ref.title}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="alert-banner">
          暂未在内置种子图谱中匹配到特定跨桥，请点击右上角 <strong>「实时连网深挖」</strong> 从 STRING + Europe PMC + Open Targets 现场探索 2 跳关联！
        </div>
      )}

      {/* Direct 1-Hop Evidence Summary List */}
      {directEvidence.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <h4 style={{ fontSize: 13, marginBottom: 6 }}>1 跳直接相关证据摘要（Direct Evidence）</h4>
          <div style={{ display: 'grid', gap: 6 }}>
            {directEvidence.slice(0, 4).map((ev: any) => (
              <div key={ev.id} style={{ border: '1px solid var(--border-hairline)', borderRadius: 6, padding: '8px 10px', fontSize: 12 }}>
                <span className="badge badge-blue" style={{ marginRight: 6 }}>{ev.evidenceSource}</span>
                <strong>{ev.bridgeTarget}</strong> — <span style={{ color: 'var(--ink-secondary)' }}>{ev.summary}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ fontSize: 11.5, color: 'var(--accent-amber)', display: 'flex', alignItems: 'center', gap: 6 }}>
        <AlertTriangle size={14} />
        <span>{liveData.mandatoryCaveat}</span>
      </div>
    </div>
  );
};

/**
 * Standalone Deep Thinking Lab Page (accessible directly from left Sidebar!)
 * Lets any researcher test arbitrary genes (e.g., AATF, PSPC1, GLP1R, ABCB1) live!
 */
export const DeepThinkingLab: React.FC<{
  presets: Array<{ id: string; label: string; genes: string[]; context: string }>;
}> = ({ presets }) => {
  const [geneInput, setGeneInput] = useState('AATF, PSPC1');
  const [contextInput, setContextInput] = useState('Explore hidden 2-hop molecular bridges (e.g., nuclear paraspeckle NEAT1 lncRNA) and cross-indication drug analogies.');
  const [liveWeb, setLiveWeb] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const runExplore = async (genesArr?: string[], ctxStr?: string) => {
    const parsedGenes = (genesArr || geneInput.split(/[\s,，;；]+/))
      .map((g) => g.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 12);
    if (parsedGenes.length === 0) {
      setErrorMsg('请输入至少 1 个基因符号（如 AATF、ABCB1、GLP1R）。');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ result: any }>('/api/v1/deep-thinking/explore', {
        method: 'POST',
        body: {
          genes: parsedGenes,
          researchContext: ctxStr ?? contextInput,
          enableLiveWebSearch: liveWeb,
        },
        requireAuth: false,
      });
      setResult(res.result);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Auto-load AATF -> PSPC1 -> NEAT1 showcase on first open
  useEffect(() => {
    void runExplore(['AATF', 'PSPC1'], 'Molecular Bridge Example: AATF–PSPC1 coupling to nuclear paraspeckle NEAT1 lncRNA.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Deep Thinking Lab · 深度思考与隐藏假说实验室</h1>
          <p className="page-subtitle">
            基于 Swanson A → B → C 文献跨桥发现与 Open Targets 老药新用类比，输入任意基因即可在 1–2 秒内穿透 3,700 万+ 预索引文献库与蛋白互作网络，挖掘肉眼难以察觉的隐藏机制与跨界药物假说。
          </p>
        </div>
        <span className="badge badge-teal" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Sparkles size={13} /> SKILL #17 · ZERO RAW MATRIX EGRESS
        </span>
      </div>

      {/* Quick Presets + Search Form */}
      <div className="surface-card" style={{ marginBottom: 16 }}>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 6 }}>
            ⚡ 一键体验经典跨桥与类比案例：
          </div>
          <div className="row-gap">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => {
                  setGeneInput(p.genes.join(', '));
                  setContextInput(p.context);
                  void runExplore(p.genes, p.context);
                }}
              >
                <ArrowRight size={12} /> {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid-2">
          <div className="field-group" style={{ marginBottom: 10 }}>
            <label className="field-label" htmlFor="dt-genes">输入异常基因符号（逗号或空格分隔，最多 12 个）</label>
            <input
              id="dt-genes"
              className="input mono"
              value={geneInput}
              onChange={(e) => setGeneInput(e.target.value)}
              placeholder="例如：AATF, PSPC1 或 ABCB1, CDKN1A 或 GLP1R"
            />
          </div>
          <div className="field-group" style={{ marginBottom: 10 }}>
            <label className="field-label" htmlFor="dt-ctx">研究背景说明（可选）</label>
            <input
              id="dt-ctx"
              className="input"
              value={contextInput}
              onChange={(e) => setContextInput(e.target.value)}
              placeholder="例如：肿瘤耐药机制探索 / 核体应激通路挖掘"
            />
          </div>
        </div>

        <div className="row-between">
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={liveWeb} onChange={(e) => setLiveWeb(e.target.checked)} />
            <span>启用公网实时深挖（STRING 物理互作 + Europe PMC 文献库 + Open Targets 临床药物，仅发基因名）</span>
          </label>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void runExplore()}>
            <Search size={15} /> {busy ? '正在执行 A→B→C 跨桥推理...' : '启动深度思考推理'}
          </button>
        </div>
      </div>

      {/* How It Works Mini Transparency Card */}
      <div className="surface-card" style={{ marginBottom: 16, background: 'var(--bg-subtle)' }}>
        <div className="grid-3" style={{ fontSize: 12 }}>
          <div>
            <strong>① 预索引秒查（非逐篇读 PDF）</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
              向 Europe PMC（3,700 万+ 论文）、STRING 互作库与 Open Targets 知识图谱发只读 API 请求，秒级拉回结构化实体。
            </div>
          </div>
          <div>
            <strong>② 1 跳直接 + 2 跳跨桥类比</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
              先锁定物理搭档/核心通路 B，再沿高特异性桥梁发现隐藏分子 C（如 NEAT1 旁斑）或跨适应症老药。
            </div>
          </div>
          <div>
            <strong>③ 零泄露 + 零幻觉溯源</strong>
            <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>
              仅发送公开基因代号，不传任何实验矩阵；每条结论强制附带真实 PMID / Open Targets 链接与湿实验验证清单。
            </div>
          </div>
        </div>
      </div>

      {errorMsg && <div className="alert-banner error" role="alert">{errorMsg}</div>}
      {result && <DeepThinkingSection deepThinking={result} allowLiveRefresh={false} />}
    </div>
  );
};
