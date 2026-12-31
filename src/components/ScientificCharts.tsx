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
        {/* Axes */}
        <line x1={pad.left} y1={H - pad.bottom} x2={W - pad.right} y2={H - pad.bottom} stroke="#94a3b8" />
        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={H - pad.bottom} stroke="#94a3b8" />

        {/* Threshold guidelines */}
        <line x1={scaleX(log2FcThreshold)} y1={pad.top} x2={scaleX(log2FcThreshold)} y2={H - pad.bottom} stroke="#cbd5e1" strokeDasharray="4 4" />
        <line x1={scaleX(-log2FcThreshold)} y1={pad.top} x2={scaleX(-log2FcThreshold)} y2={H - pad.bottom} stroke="#cbd5e1" strokeDasharray="4 4" />
        {pLineY > pad.top && pLineY < H - pad.bottom && (
          <line x1={pad.left} y1={pLineY} x2={W - pad.right} y2={pLineY} stroke="#cbd5e1" strokeDasharray="4 4" />
        )}

        {/* Points */}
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

        {/* Top gene labels */}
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

        {/* Axis labels */}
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
    significantOverlapCount: number;
    genesInUniverse: number;
    meanLog2FC: number;
    enrichmentScore: number;
    pValue: number;
    fdr: number;
    significant: boolean;
    overlapGenes: string[];
  }>;
}> = ({ pathways = [] }) => {
  const top = pathways.slice(0, 8);
  if (top.length === 0) {
    return (
      <div className="chart-container">
        <p style={{ color: 'var(--ink-muted)', margin: 0 }}>No curated pathways had sufficient overlapping universe genes.</p>
      </div>
    );
  }

  const maxNegLog = Math.max(1.5, ...top.map((p) => -Math.log10(Math.max(p.fdr || p.pValue || 1, 1e-12))));

  return (
    <div className="chart-container">
      <strong style={{ fontSize: 13, display: 'block', marginBottom: 10 }}>
        Pathway Enrichment (Hypergeometric ORA & Pre-ranked ES)
      </strong>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {top.map((pw) => {
          const score = -Math.log10(Math.max(pw.fdr || pw.pValue || 1, 1e-12));
          const widthPct = Math.max(4, Math.min(100, (score / maxNegLog) * 100));
          const barColor = pw.meanLog2FC >= 0 ? '#be123c' : '#1d4ed8';
          return (
            <div key={pw.pathwayId} style={{ fontSize: 12 }}>
              <div className="row-between" style={{ marginBottom: 3 }}>
                <span>
                  <strong>{pw.name}</strong>{' '}
                  <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                    [{pw.pathwayId}]
                  </span>
                </span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                  overlap {pw.significantOverlapCount}/{pw.genesInUniverse} · ES={pw.enrichmentScore} · FDR=
                  {pw.fdr !== null ? pw.fdr.toExponential(2) : 'N/A'}
                </span>
              </div>
              <div style={{ height: 8, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                <div style={{ width: `${widthPct}%`, height: '100%', background: barColor, borderRadius: 999 }} />
              </div>
              {pw.overlapGenes?.length > 0 && (
                <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  Genes: {pw.overlapGenes.join(', ')}
                </div>
              )}
            </div>
          );
        })}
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
