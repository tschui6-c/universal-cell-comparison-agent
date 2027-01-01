import React, { useMemo, useState } from 'react';

interface GenePoint {
  gene: string;
  log2FoldChange: number;
  pValue: number | null;
  fdr: number | null;
  negLog10P: number | null;
  significant: boolean;
  direction: 'UP' | 'DOWN' | 'NS';
  looStability?: number | null;
}

export const VolcanoPlot: React.FC<{
  genes: GenePoint[];
  fdrThreshold?: number;
  log2FcThreshold?: number;
  title?: string;
}> = ({ genes, fdrThreshold = 0.05, log2FcThreshold = 1.0, title = 'Volcano Plot (Differential Expression)' }) => {
  const [hovered, setHovered] = useState<GenePoint | null>(null);

  const valid = useMemo(
    () => genes.filter((g) => Number.isFinite(g.log2FoldChange) && Number.isFinite(g.negLog10P ?? NaN)),
    [genes]
  );

  if (valid.length === 0) {
    return (
      <div className="chart-container">
        <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
          Volcano plot unavailable (p-values withheld due to insufficient replicates or non-expression modality).
        </p>
      </div>
    );
  }

  const W = 540;
  const H = 310;
  const pad = { top: 24, right: 24, bottom: 42, left: 52 };
  const maxAbsX = Math.max(2, ...valid.map((g) => Math.abs(g.log2FoldChange))) * 1.1;
  const maxY = Math.max(2, ...valid.map((g) => g.negLog10P || 0)) * 1.12;

  const scaleX = (x: number) => pad.left + ((x + maxAbsX) / (2 * maxAbsX)) * (W - pad.left - pad.right);
  const scaleY = (y: number) => H - pad.bottom - (y / maxY) * (H - pad.top - pad.bottom);

  const pLineY = scaleY(-Math.log10(Math.max(fdrThreshold, 1e-6)));
  const topLabels = valid.filter((g) => g.significant).slice(0, 8);

  return (
    <div className="chart-container">
      <div className="row-between" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>{title}</strong>
        <div className="row-gap" style={{ fontSize: 11.5 }}>
          <span className="badge badge-crimson">UP ({valid.filter((g) => g.direction === 'UP').length})</span>
          <span className="badge badge-blue">DOWN ({valid.filter((g) => g.direction === 'DOWN').length})</span>
          <span className="badge badge-slate">NS ({valid.filter((g) => g.direction === 'NS').length})</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={title}>
        <line x1={pad.left} y1={H - pad.bottom} x2={W - pad.right} y2={H - pad.bottom} stroke="#94a3b8" />
        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={H - pad.bottom} stroke="#94a3b8" />

        <line x1={scaleX(log2FcThreshold)} y1={pad.top} x2={scaleX(log2FcThreshold)} y2={H - pad.bottom} stroke="#cbd5e1" strokeDasharray="4 4" />
        <line x1={scaleX(-log2FcThreshold)} y1={pad.top} x2={scaleX(-log2FcThreshold)} y2={H - pad.bottom} stroke="#cbd5e1" strokeDasharray="4 4" />
        {pLineY > pad.top && pLineY < H - pad.bottom && (
          <line x1={pad.left} y1={pLineY} x2={W - pad.right} y2={pLineY} stroke="#cbd5e1" strokeDasharray="4 4" />
        )}

        {valid.map((g) => {
          const cx = scaleX(g.log2FoldChange);
          const cy = scaleY(g.negLog10P || 0);
          const fill = g.direction === 'UP' ? '#be123c' : g.direction === 'DOWN' ? '#1d4ed8' : '#94a3b8';
          const isHov = hovered?.gene === g.gene;
          return (
            <circle
              key={g.gene}
              cx={cx}
              cy={cy}
              r={isHov ? 6.5 : g.significant ? 4.4 : 3.2}
              fill={fill}
              fillOpacity={g.significant ? 0.88 : 0.55}
              stroke={isHov ? '#0f172a' : 'none'}
              strokeWidth={1.5}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHovered(g)}
              onMouseLeave={() => setHovered(null)}
            />
          );
        })}

        {topLabels.map((g) => (
          <text
            key={`lbl_${g.gene}`}
            x={scaleX(g.log2FoldChange) + 6}
            y={scaleY(g.negLog10P || 0) - 4}
            fontSize="9.5"
            fontFamily="IBM Plex Mono, monospace"
            fill="#0f172a"
            style={{ pointerEvents: 'none' }}
          >
            {g.gene}
          </text>
        ))}

        <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#475569">
          log2 Fold Change (Query vs Reference)
        </text>
        <text
          x={15}
          y={H / 2}
          textAnchor="middle"
          fontSize="11"
          fill="#475569"
          transform={`rotate(-90 15 ${H / 2})`}
        >
          -log10(p-value)
        </text>
      </svg>

      <div style={{ minHeight: 22, marginTop: 6, fontSize: 12, color: 'var(--ink-secondary)' }} className="mono">
        {hovered ? (
          <span>
            <strong>{hovered.gene}</strong> · log2FC={hovered.log2FoldChange.toFixed(3)} · p=
            {hovered.pValue !== null ? hovered.pValue.toExponential(2) : 'N/A'} · FDR=
            {hovered.fdr !== null ? hovered.fdr.toExponential(2) : 'N/A'}
            {hovered.looStability !== null && hovered.looStability !== undefined
              ? ` · LOO=${Math.round(hovered.looStability * 100)}%`
              : ''}
          </span>
        ) : (
          <span style={{ color: 'var(--ink-muted)' }}>Hover any gene point to inspect exact statistics & LOO stability.</span>
        )}
      </div>
    </div>
  );
};

export const PCAPlot: React.FC<{
  pca?: { points: Array<{ id: string; group: string; pc1: number; pc2: number }>; varianceExplainedPct: [number, number] };
}> = ({ pca }) => {
  const [hovered, setHovered] = useState<string | null>(null);
  if (!pca || !pca.points || pca.points.length < 2) {
    return (
      <div className="chart-container">
        <p style={{ color: 'var(--ink-muted)', margin: 0 }}>PCA plot requires at least 2 observations.</p>
      </div>
    );
  }

  const W = 500;
  const H = 310;
  const pad = { top: 24, right: 24, bottom: 42, left: 52 };
  const xs = pca.points.map((p) => p.pc1);
  const ys = pca.points.map((p) => p.pc2);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(0.5, maxX - minX) * 1.25;
  const spanY = Math.max(0.5, maxY - minY) * 1.25;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  const scaleX = (x: number) => pad.left + ((x - (midX - spanX / 2)) / spanX) * (W - pad.left - pad.right);
  const scaleY = (y: number) => H - pad.bottom - ((y - (midY - spanY / 2)) / spanY) * (H - pad.top - pad.bottom);

  const uniqueGroups = Array.from(new Set(pca.points.map((p) => p.group)));
  const palette = ['#0f766e', '#be123c', '#1d4ed8', '#b45309', '#0369a1', '#4d7c0f'];

  return (
    <div className="chart-container">
      <div className="row-between" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>Principal Component Analysis (2D PCA)</strong>
        <div className="row-gap">
          {uniqueGroups.map((g, i) => (
            <span key={g} className="badge badge-slate" style={{ borderLeft: `4px solid ${palette[i % palette.length]}` }}>
              {g}
            </span>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="2D PCA Scatter Plot">
        <line x1={pad.left} y1={H - pad.bottom} x2={W - pad.right} y2={H - pad.bottom} stroke="#94a3b8" />
        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={H - pad.bottom} stroke="#94a3b8" />

        {pca.points.map((pt) => {
          const gIdx = uniqueGroups.indexOf(pt.group);
          const color = palette[gIdx % palette.length];
          const cx = scaleX(pt.pc1);
          const cy = scaleY(pt.pc2);
          return (
            <g key={pt.id} onMouseEnter={() => setHovered(`${pt.id} (${pt.group}) — PC1=${pt.pc1}, PC2=${pt.pc2}`)} onMouseLeave={() => setHovered(null)}>
              <circle cx={cx} cy={cy} r={5.5} fill={color} fillOpacity={0.85} stroke="#ffffff" strokeWidth={1.2} />
              {pca.points.length <= 16 && (
                <text x={cx + 7} y={cy + 3} fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#334155">
                  {pt.id}
                </text>
              )}
            </g>
          );
        })}

        <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#475569">
          PC1 ({pca.varianceExplainedPct[0]}% variance)
        </text>
        <text
          x={15}
          y={H / 2}
          textAnchor="middle"
          fontSize="11"
          fill="#475569"
          transform={`rotate(-90 15 ${H / 2})`}
        >
          PC2 ({pca.varianceExplainedPct[1]}% variance)
        </text>
      </svg>

      <div style={{ minHeight: 22, marginTop: 6, fontSize: 12, color: 'var(--ink-secondary)' }} className="mono">
        {hovered || <span style={{ color: 'var(--ink-muted)' }}>Hover observation dots to inspect sample/cell PC coordinates.</span>}
      </div>
    </div>
  );
};

export const PathwayDotPlot: React.FC<{
  pathways?: Array<{
    pathwayId: string;
    source: string;
    name: string;
    isCustomGmt?: boolean;
    significantOverlapCount: number;
    genesInUniverse: number;
    meanLog2FC: number;
    enrichmentScore: number;
    nes?: number;
    gseaPValue?: number;
    gseaFdr?: number;
    pValue: number;
    fdr: number;
    significant: boolean;
    overlapGenes: string[];
    leadingEdgeGenes?: string[];
  }>;
  libraryStats?: { hallmark50Count: number; goReactomeCount: number; customGmtCount: number; testedGeneSetsInUniverse: number };
}> = ({ pathways = [], libraryStats }) => {
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'HALLMARK' | 'GO_REACTOME' | 'CUSTOM'>('ALL');

  const filtered = useMemo(() => {
    const base = pathways.filter((p) => {
      if (sourceFilter === 'HALLMARK') return p.source === 'MSigDB Hallmark';
      if (sourceFilter === 'GO_REACTOME') return p.source !== 'MSigDB Hallmark' && !p.isCustomGmt;
      if (sourceFilter === 'CUSTOM') return Boolean(p.isCustomGmt);
      return true;
    });
    return base.slice(0, 12);
  }, [pathways, sourceFilter]);

  if (pathways.length === 0) {
    return (
      <div className="chart-container">
        <p style={{ color: 'var(--ink-muted)', margin: 0 }}>No gene sets had sufficient overlapping universe genes.</p>
      </div>
    );
  }

  const maxAbsNes = Math.max(1.8, ...filtered.map((p) => Math.abs(p.nes ?? p.enrichmentScore ?? 0)));

  return (
    <div className="chart-container">
      <div className="row-between" style={{ marginBottom: 10 }}>
        <div>
          <strong style={{ fontSize: 13 }}>
            MSigDB Hallmark 50 + GO/Reactome + Custom .gmt Enrichment (ORA + 400-Perm GSEA NES)
          </strong>
          {libraryStats && (
            <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
              Library: {libraryStats.hallmark50Count} Hallmark + {libraryStats.goReactomeCount} GO/Reactome + {libraryStats.customGmtCount} Custom GMT · {libraryStats.testedGeneSetsInUniverse} sets matched universe
            </div>
          )}
        </div>
        <div className="row-gap">
          <button type="button" className={`btn btn-sm ${sourceFilter === 'ALL' ? 'btn-primary' : ''}`} onClick={() => setSourceFilter('ALL')}>All</button>
          <button type="button" className={`btn btn-sm ${sourceFilter === 'HALLMARK' ? 'btn-primary' : ''}`} onClick={() => setSourceFilter('HALLMARK')}>Hallmark 50</button>
          <button type="button" className={`btn btn-sm ${sourceFilter === 'GO_REACTOME' ? 'btn-primary' : ''}`} onClick={() => setSourceFilter('GO_REACTOME')}>GO / Reactome</button>
          <button type="button" className={`btn btn-sm ${sourceFilter === 'CUSTOM' ? 'btn-primary' : ''}`} onClick={() => setSourceFilter('CUSTOM')}>Custom GMT</button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p style={{ color: 'var(--ink-muted)', margin: 0, fontSize: 12.5 }}>No gene sets matched this filter.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((pw) => {
            const nesVal = pw.nes ?? pw.enrichmentScore ?? 0;
            const widthPct = Math.max(5, Math.min(100, (Math.abs(nesVal) / maxAbsNes) * 100));
            const barColor = nesVal >= 0 ? '#be123c' : '#1d4ed8';
            return (
              <div key={pw.pathwayId} style={{ fontSize: 12 }}>
                <div className="row-between" style={{ marginBottom: 3 }}>
                  <span>
                    <span className={`badge ${pw.isCustomGmt ? 'badge-amber' : pw.source === 'MSigDB Hallmark' ? 'badge-teal' : 'badge-blue'}`} style={{ marginRight: 6 }}>
                      {pw.isCustomGmt ? 'CUSTOM GMT' : pw.source}
                    </span>
                    <strong>{pw.name}</strong>{' '}
                    <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                      [{pw.pathwayId}]
                    </span>
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                    NES={nesVal > 0 ? `+${nesVal.toFixed(2)}` : nesVal.toFixed(2)} · perm p=
                    {pw.gseaPValue !== undefined ? pw.gseaPValue.toFixed(3) : 'N/A'} · ORA-FDR=
                    {pw.fdr !== null ? pw.fdr.toExponential(2) : 'N/A'} ({pw.significantOverlapCount}/{pw.genesInUniverse})
                  </span>
                </div>
                <div style={{ height: 8, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{ width: `${widthPct}%`, height: '100%', background: barColor, borderRadius: 999 }} />
                </div>
                {(pw.leadingEdgeGenes?.length || pw.overlapGenes?.length) ? (
                  <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                    Leading Edge: {(pw.leadingEdgeGenes?.length ? pw.leadingEdgeGenes : pw.overlapGenes).slice(0, 8).join(', ')}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const TFRegulonChart: React.FC<{
  tfResult?: {
    method?: string;
    regulators?: Array<{
      tf: string;
      family: string;
      activityScore: number;
      pValue: number;
      fdr: number | null;
      significant: boolean;
      matchedTargetCount: number;
      direction: string;
      drivingTargets: Array<{ gene: string; log2FC: number; modeOfRegulation: string }>;
    }>;
  };
}> = ({ tfResult }) => {
  const regs = tfResult?.regulators?.slice(0, 10) || [];
  if (regs.length === 0) {
    return (
      <div className="chart-container">
        <p style={{ color: 'var(--ink-muted)', margin: 0 }}>Insufficient TF target overlap for Upstream TF Regulon inference.</p>
      </div>
    );
  }
  const maxAbs = Math.max(2, ...regs.map((r) => Math.abs(r.activityScore)));

  return (
    <div className="chart-container">
      <div className="row-between" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>Upstream Transcription Factor Activity (DoRothEA / ULM)</strong>
        <div className="row-gap">
          <span className="badge badge-crimson">Activated (+t)</span>
          <span className="badge badge-blue">Repressed (-t)</span>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {regs.map((r) => {
          const pct = Math.min(50, (Math.abs(r.activityScore) / maxAbs) * 50);
          const isPos = r.activityScore >= 0;
          return (
            <div key={r.tf} style={{ fontSize: 12 }}>
              <div className="row-between" style={{ marginBottom: 2 }}>
                <span>
                  <strong className="mono">{r.tf}</strong>{' '}
                  <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>{r.family}</span>
                </span>
                <span className="mono" style={{ fontSize: 11 }}>
                  t={isPos ? `+${r.activityScore.toFixed(2)}` : r.activityScore.toFixed(2)} · FDR=
                  {r.fdr !== null ? r.fdr.toExponential(2) : 'N/A'} · targets={r.matchedTargetCount}
                </span>
              </div>
              <div style={{ position: 'relative', height: 9, background: '#e2e8f0', borderRadius: 999 }}>
                <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#64748b' }} />
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: isPos ? '50%' : `${50 - pct}%`,
                    width: `${pct}%`,
                    background: isPos ? '#be123c' : '#1d4ed8',
                    borderRadius: 999,
                  }}
                />
              </div>
              <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                Top targets: {r.drivingTargets.slice(0, 5).map((t) => `${t.gene}(${t.log2FC > 0 ? '+' : ''}${t.log2FC})`).join(', ')}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CellCycleBarChart: React.FC<{
  cycleResult?: {
    confoundingAlert?: boolean;
    confoundingMessage?: string;
    phaseShiftTest?: { chi2: number; pValue: number };
    groupSummaries?: Array<{
      group: string;
      n: number;
      pct: { G1: number; S: number; G2M: number };
      meanSScore: number;
      meanG2mScore: number;
    }>;
    sGenesDetected?: string[];
    g2mGenesDetected?: string[];
  };
}> = ({ cycleResult }) => {
  const groups = cycleResult?.groupSummaries || [];
  if (groups.length === 0) {
    return (
      <div className="chart-container">
        <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
          Cell cycle phase scoring unavailable (no Tirosh S/G2M marker genes detected).
        </p>
      </div>
    );
  }

  return (
    <div className="chart-container">
      <div className="row-between" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>Cell Cycle Phase Distribution (Tirosh 2016 / Seurat Scoring)</strong>
        <div className="row-gap">
          <span className="badge badge-slate">G1</span>
          <span className="badge badge-amber">S</span>
          <span className="badge badge-crimson">G2/M</span>
        </div>
      </div>

      {cycleResult?.confoundingAlert ? (
        <div className="alert-banner error" style={{ fontSize: 12, marginBottom: 10 }}>
          {cycleResult.confoundingMessage}
        </div>
      ) : (
        <div className="alert-banner success" style={{ fontSize: 12, marginBottom: 10 }}>
          {cycleResult?.confoundingMessage}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {groups.map((g) => (
          <div key={g.group}>
            <div className="row-between" style={{ fontSize: 12, marginBottom: 3 }}>
              <strong>{g.group} (n={g.n})</strong>
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                G1 {g.pct.G1}% · S {g.pct.S}% · G2M {g.pct.G2M}% (S-score={g.meanSScore}, G2M={g.meanG2mScore})
              </span>
            </div>
            <div style={{ display: 'flex', height: 14, borderRadius: 6, overflow: 'hidden', background: '#e2e8f0' }}>
              <div style={{ width: `${g.pct.G1}%`, background: '#64748b' }} title={`G1: ${g.pct.G1}%`} />
              <div style={{ width: `${g.pct.S}%`, background: '#d97706' }} title={`S: ${g.pct.S}%`} />
              <div style={{ width: `${g.pct.G2M}%`, background: '#be123c' }} title={`G2M: ${g.pct.G2M}%`} />
            </div>
          </div>
        ))}
      </div>

      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 8 }}>
        S markers ({cycleResult?.sGenesDetected?.length || 0}): {(cycleResult?.sGenesDetected || []).slice(0, 5).join(', ')} · G2M markers ({cycleResult?.g2mGenesDetected?.length || 0}): {(cycleResult?.g2mGenesDetected || []).slice(0, 5).join(', ')}
      </div>
    </div>
  );
};

export const CoexpressionNetworkView: React.FC<{
  coexpResult?: {
    edgeCount?: number;
    moduleCount?: number;
    hubGenes?: Array<{
      gene: string;
      degree: number;
      weightedCentrality: number;
      moduleId: string;
      topPartners: string[];
    }>;
    edges?: Array<{ source: string; target: string; rho: number; sign: string }>;
  };
}> = ({ coexpResult }) => {
  const hubs = (coexpResult?.hubGenes || []).slice(0, 12);
  const edges = coexpResult?.edges || [];

  if (hubs.length === 0) {
    return (
      <div className="chart-container">
        <p style={{ color: 'var(--ink-muted)', margin: 0 }}>
          No significant Spearman co-expression edges (|rho| &gt;= 0.70, p &lt;= 0.05) detected.
        </p>
      </div>
    );
  }

  const W = 380;
  const H = 260;
  const cx = W / 2;
  const cy = H / 2;
  const R = 94;
  const hubSet = new Set(hubs.map((h) => h.gene));
  const coords = new Map<string, { x: number; y: number }>();
  hubs.forEach((h, i) => {
    const angle = (2 * Math.PI * i) / hubs.length - Math.PI / 2;
    coords.set(h.gene, { x: cx + R * Math.cos(angle), y: cy + R * Math.sin(angle) });
  });

  const visibleEdges = edges.filter((e) => hubSet.has(e.source) && hubSet.has(e.target)).slice(0, 35);
  const modColors: Record<string, string> = { M1: '#0f766e', M2: '#1d4ed8', M3: '#b45309', M4: '#be123c' };

  return (
    <div className="chart-container">
      <div className="row-between" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>Co-Expression Hub Gene Network (WGCNA-lite / Spearman)</strong>
        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
          {coexpResult?.moduleCount} module(s) · {coexpResult?.edgeCount} edges
        </span>
      </div>
      <div className="grid-2" style={{ alignItems: 'center' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Spearman Co-expression Hub Network">
          {visibleEdges.map((e, idx) => {
            const p1 = coords.get(e.source);
            const p2 = coords.get(e.target);
            if (!p1 || !p2) return null;
            return (
              <line
                key={idx}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={e.sign === 'POSITIVE' ? '#0f766e' : '#be123c'}
                strokeOpacity={0.35}
                strokeWidth={Math.max(1, Math.abs(e.rho) * 2)}
                strokeDasharray={e.sign === 'NEGATIVE' ? '3 3' : undefined}
              />
            );
          })}
          {hubs.map((h) => {
            const pt = coords.get(h.gene)!;
            const color = modColors[h.moduleId] || '#475569';
            return (
              <g key={h.gene}>
                <circle cx={pt.x} cy={pt.y} r={Math.min(10, 4.5 + h.degree * 0.45)} fill={color} stroke="#ffffff" strokeWidth={1.2} />
                <text x={pt.x} y={pt.y - 10} textAnchor="middle" fontSize="9" fontFamily="IBM Plex Mono, monospace" fill="#0f172a">
                  {h.gene}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Hub Gene</th>
                <th>Module</th>
                <th>kTotal</th>
                <th>Degree</th>
              </tr>
            </thead>
            <tbody>
              {hubs.slice(0, 8).map((h) => (
                <tr key={h.gene}>
                  <td className="mono" style={{ fontWeight: 600 }}>{h.gene}</td>
                  <td><span className="badge badge-teal">{h.moduleId}</span></td>
                  <td className="mono">{h.weightedCentrality}</td>
                  <td className="mono">{h.degree}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const OrchestratorStateTrack: React.FC<{ currentState: string }> = ({ currentState }) => {
  const stages = [
    'CREATED',
    'OPTIMIZING_DATA',
    'QUALITY_CHECKING',
    'IDENTIFYING_TARGETS',
    'PLANNING',
    'VALIDATING_PLAN',
    'EXECUTING',
    'GENERATING_REPORT',
    'COMPLETED',
  ];
  const activeIdx = stages.indexOf(currentState);
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {stages.map((st, idx) => {
        const isCurrent = st === currentState;
        const isPast = activeIdx >= 0 && idx < activeIdx;
        return (
          <span
            key={st}
            className={`badge ${
              isCurrent ? 'badge-teal' : isPast ? 'badge-blue' : 'badge-slate'
            }`}
          >
            {idx + 1}. {st}
          </span>
        );
      })}
      {['NEEDS_USER_INPUT', 'PARTIALLY_COMPLETED', 'FAILED', 'CANCELLED'].includes(currentState) && (
        <span className={`badge ${currentState === 'NEEDS_USER_INPUT' ? 'badge-amber' : 'badge-crimson'}`}>
          STATE: {currentState}
        </span>
      )}
    </div>
  );
};
