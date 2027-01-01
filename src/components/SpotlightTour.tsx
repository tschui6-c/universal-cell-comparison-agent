import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Compass, FlaskConical, Play, Sparkles, X } from 'lucide-react';

export interface TourStepConfig {
  id: string;
  targetSelector: string;
  stepBadge: string;
  progressPct: number;
  title: string;
  body: string;
  scientificTip: string;
  actionHint: string;
  autoActionLabel?: string;
}

export const ONBOARDING_STORAGE_KEY = 'ucca_oncology_tour_seen_v1';

/**
 * First-visit Welcome Onboarding Modal introducing the Clinical Oncology Drug-Response
 * 7-Step Interactive Spotlight Walkthrough.
 */
export const OnboardingWelcomeModal: React.FC<{
  open: boolean;
  isSignedIn: boolean;
  onStartTour: () => void;
  onDismiss: () => void;
}> = ({ open, isSignedIn, onStartTour, onDismiss }) => {
  if (!open) return null;

  return (
    <div className="onboarding-backdrop no-print" role="dialog" aria-modal="true" aria-labelledby="ucca-welcome-title">
      <div className="onboarding-modal">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <span className="badge badge-teal" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Sparkles size={12} /> 新手实战操作指南 · INTERACTIVE WALKTHROUGH
          </span>
          <button type="button" className="tour-icon-btn" onClick={onDismiss} aria-label="Close welcome guide">
            <X size={16} />
          </button>
        </div>

        <h2 id="ucca-welcome-title" style={{ marginBottom: 8 }}>
          欢迎使用 UCCA — 3 分钟交互式实战演练（含深度思考推理）
        </h2>
        <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
          如果您是第一次打开本平台，系统将以一个最典型的<strong>临床肿瘤药物处理（Bulk RNA-seq）真实案例</strong>，通过<strong>聚光灯高亮（Spotlight）</strong>手把手带您走完 8 步全流程：跑出火山图、2D PCA、通路富集，并进一步体验<strong>🧠 Deep Thinking 跨桥假说推理</strong>！
        </p>

        <div className="onboarding-case-box">
          <div className="row-gap" style={{ marginBottom: 6 }}>
            <FlaskConical size={16} color="var(--accent-teal)" />
            <strong style={{ fontSize: 13.5 }}>典型演练案例：肿瘤细胞给药 vs 未用药对照组（人源，n=4/组）</strong>
          </div>
          <ul style={{ margin: '0', paddingLeft: 18, fontSize: 12.5, color: 'var(--ink-secondary)', display: 'grid', gap: 4 }}>
            <li>
              <strong>增殖抑制 &amp; 凋亡激活</strong>：<span className="mono">MKI67 / TOP2A</span> 下调，<span className="mono">CDKN1A / CASP3 / BAX</span> 显著上调
            </li>
            <li>
              <strong>耐药外排预警</strong>：ABC 药物外排泵 <span className="mono">ABCB1 / ABCG2</span> 上调（同时验证 <span className="mono">ACTB / GAPDH</span> 零偏移）
            </li>
            <li>
              <strong>🧠 深度思考隐藏推论</strong>：通过 Swanson <span className="mono">A → B → C</span> 跨桥从 <span className="mono">ABCB1</span> 自动推演出“跨界老药联用逆转耐药”与“衰老清除（Senolytic）”假说！
            </li>
          </ul>
        </div>

        <div className="onboarding-steps-preview">
          <span>① 填目标</span>
          <span>→</span>
          <span>② 挂肿瘤表</span>
          <span>→</span>
          <span>③ 质控 CP1</span>
          <span>→</span>
          <span>④ 分组 CP2</span>
          <span>→</span>
          <span>⑤ 审批 CP3</span>
          <span>→</span>
          <span>⑥ 云端实算</span>
          <span>→</span>
          <span>⑦ 火山图/通路</span>
          <span>→</span>
          <span style={{ color: 'var(--accent-teal)' }}>⑧ 🧠深度思考</span>
        </div>

        <p style={{ margin: '10px 0 16px', fontSize: 12, color: 'var(--ink-muted)' }}>
          {isSignedIn
            ? '✅ 您已登录 Google 账号：本次演练将直接保存到您的个人对比历史中。'
            : '🔓 无需登录即可体验：系统将调用云端真实统计引擎完成全流程交互演示（随时可从左侧栏重新启动，或直接进入 Deep Thinking Lab 自由探索 AATF 等任意基因）。'}
        </p>

        <div className="row-between">
          <button type="button" className="btn" onClick={onDismiss}>
            跳过，先自己探索
          </button>
          <button type="button" id="btn-start-spotlight-tour" className="btn btn-primary" onClick={onStartTour}>
            <Play size={15} /> 立即开始 8 步聚光灯交互演练
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Live 4-panel Spotlight Backdrop + Floating Coach Card positioned around any real DOM target.
 * Leaves the highlighted element completely clickable so the user performs the real action!
 */
export const SpotlightOverlay: React.FC<{
  activeStep: TourStepConfig | null;
  busy?: boolean;
  isFinalStep?: boolean;
  onAutoAction?: () => void;
  onExit: () => void;
}> = ({ activeStep, busy = false, isFinalStep = false, onAutoAction, onExit }) => {
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!activeStep) {
      setRect(null);
      return;
    }

    let rafId = 0;
    const findAndMeasure = (shouldScroll = false) => {
      const el = document.querySelector(activeStep.targetSelector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return;
      }
      if (shouldScroll) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setRect(r);
      }
    };

    // Initial locate + gentle scroll into view
    findAndMeasure(true);
    const t1 = window.setTimeout(() => findAndMeasure(false), 180);
    const t2 = window.setTimeout(() => findAndMeasure(false), 450);

    const handleSync = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => findAndMeasure(false));
    };

    window.addEventListener('scroll', handleSync, true);
    window.addEventListener('resize', handleSync);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleSync, true);
      window.removeEventListener('resize', handleSync);
    };
  }, [activeStep?.id, activeStep?.targetSelector]);

  if (!activeStep) return null;

  const pad = 8;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const hole = rect
    ? {
        top: Math.max(0, rect.top - pad),
        left: Math.max(0, rect.left - pad),
        right: Math.min(vw, rect.right + pad),
        bottom: Math.min(vh, rect.bottom + pad),
      }
    : null;

  // Smart coach card positioning: place below target if space allows, else above, clamped to viewport
  const cardWidth = Math.min(390, vw - 24);
  let cardStyle: React.CSSProperties = {
    position: 'fixed',
    bottom: 20,
    right: 20,
    width: cardWidth,
    zIndex: 1002,
  };

  if (hole) {
    const spaceBelow = vh - hole.bottom;
    const spaceAbove = hole.top;
    const idealLeft = Math.max(12, Math.min(vw - cardWidth - 12, hole.left));
    if (spaceBelow >= 235) {
      cardStyle = {
        position: 'fixed',
        top: hole.bottom + 14,
        left: idealLeft,
        width: cardWidth,
        zIndex: 1002,
      };
    } else if (spaceAbove >= 235) {
      cardStyle = {
        position: 'fixed',
        bottom: vh - hole.top + 14,
        left: idealLeft,
        width: cardWidth,
        zIndex: 1002,
      };
    } else {
      cardStyle = {
        position: 'fixed',
        bottom: 16,
        right: 16,
        width: cardWidth,
        zIndex: 1002,
      };
    }
  }

  return (
    <div className="tour-overlay no-print" aria-live="polite">
      {/* 4 non-overlapping translucent backdrop strips around the spotlight hole so the real target remains 100% clickable */}
      {hole && (
        <>
          <div className="spotlight-mask" style={{ top: 0, left: 0, right: 0, height: hole.top }} />
          <div className="spotlight-mask" style={{ top: hole.bottom, left: 0, right: 0, bottom: 0 }} />
          <div
            className="spotlight-mask"
            style={{ top: hole.top, left: 0, width: hole.left, height: Math.max(0, hole.bottom - hole.top) }}
          />
          <div
            className="spotlight-mask"
            style={{
              top: hole.top,
              left: hole.right,
              right: 0,
              height: Math.max(0, hole.bottom - hole.top),
            }}
          />
          {/* Glowing pulse border framing the target */}
          <div
            className="spotlight-ring"
            style={{
              top: hole.top,
              left: hole.left,
              width: Math.max(0, hole.right - hole.left),
              height: Math.max(0, hole.bottom - hole.top),
            }}
          />
        </>
      )}

      {/* Floating Coach Card */}
      <div className="tour-coach-card" style={cardStyle} role="dialog" aria-label={activeStep.title}>
        <div className="row-between" style={{ marginBottom: 8 }}>
          <span className="badge badge-teal" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Compass size={12} /> {activeStep.stepBadge}
          </span>
          <button type="button" className="tour-icon-btn" onClick={onExit} title="退出引导">
            <X size={15} />
          </button>
        </div>

        <div className="tour-progress-track">
          <div className="tour-progress-fill" style={{ width: `${activeStep.progressPct}%` }} />
        </div>

        <h4 style={{ fontSize: 15, margin: '8px 0 6px', color: 'var(--ink-primary)' }}>{activeStep.title}</h4>
        <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
          {activeStep.body}
        </p>

        <div className="tour-sci-tip">
          <strong>科学原理：</strong>
          {activeStep.scientificTip}
        </div>

        <div className="row-between" style={{ marginTop: 12 }}>
          <span style={{ fontSize: 11.5, color: 'var(--accent-teal)', fontWeight: 600 }}>
            👆 {activeStep.actionHint}
          </span>
          <div className="row-gap">
            {isFinalStep ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={onExit}>
                <CheckCircle2 size={14} /> 完成演练，自由探索报告
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-sm" onClick={onExit}>
                  退出引导
                </button>
                {onAutoAction && (
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={onAutoAction}>
                    {busy ? '运行中...' : activeStep.autoActionLabel || '帮我点这一步'} <ArrowRight size={13} />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
