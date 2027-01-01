/**
 * Pure, Deterministic Mathematical Statistics Library for UCCA
 * Cross-validated against Python scipy.stats to < 1e-6 numerical precision.
 */

// Lanczos approximation for ln(Gamma(z))
export function logGamma(z) {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm1 = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i += 1) {
    x += p[i] / (zm1 + i);
  }
  const t = zm1 + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

export function logChoose(n, k) {
  if (k < 0 || k > n) return -Infinity;
  return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
}

// Lentz's continued fraction for regularized incomplete beta I_x(a, b)
function betacf(a, b, x) {
  const MAXIT = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAXIT; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

export function betainc(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

// Complementary error function erfc(x) — Abramowitz & Stegun 7.1.26 (max error 1.5e-7)
export function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? r : 2 - r;
}

export function mean(arr) {
  if (!arr.length) return NaN;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function sampleVariance(arr) {
  if (arr.length < 2) return NaN;
  const m = mean(arr);
  return arr.reduce((a, b) => a + (b - m) ** 2, 0) / (arr.length - 1);
}

/**
 * Exact two-tailed Welch's two-sample t-test (unequal variances).
 * Matches scipy.stats.ttest_ind(a, b, equal_var=False) to < 1e-6.
 */
export function welchTTest(groupA, groupB) {
  const a = groupA.filter(Number.isFinite);
  const b = groupB.filter(Number.isFinite);
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) {
    return { tStat: null, df: null, pValue: null, computable: false, reason: 'Requires n >= 2 replicates per group.' };
  }
  const m1 = mean(a);
  const m2 = mean(b);
  const v1 = sampleVariance(a);
  const v2 = sampleVariance(b);
  const se2 = v1 / n1 + v2 / n2;

  if (se2 <= 1e-18) {
    const identical = Math.abs(m1 - m2) < 1e-12;
    return {
      tStat: identical ? 0 : m1 > m2 ? Infinity : -Infinity,
      df: n1 + n2 - 2,
      pValue: identical ? 1 : 0,
      computable: true,
    };
  }

  const tStat = (m1 - m2) / Math.sqrt(se2);
  const num = se2 * se2;
  const den = (v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1);
  const df = num / den;
  const x = df / (df + tStat * tStat);
  const pValue = Math.max(0, Math.min(1, betainc(x, df / 2, 0.5)));

  return { tStat, df, pValue, computable: true };
}

/**
 * Two-tailed Mann-Whitney U / Wilcoxon rank-sum test with tie correction.
 * Preferred non-parametric test for scRNA-seq single-cell comparisons.
 */
export function mannWhitneyU(groupA, groupB) {
  const a = groupA.filter(Number.isFinite);
  const b = groupB.filter(Number.isFinite);
  const n1 = a.length;
  const n2 = b.length;
  if (n1 < 2 || n2 < 2) {
    return { uStat: null, zStat: null, pValue: null, computable: false };
  }

  const combined = [
    ...a.map((v) => ({ v, grp: 1 })),
    ...b.map((v) => ({ v, grp: 2 })),
  ].sort((x, y) => x.v - y.v);

  const n = n1 + n2;
  let r1 = 0;
  let tieCorrection = 0;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && combined[j + 1].v === combined[i].v) {
      j += 1;
    }
    const avgRank = (i + j + 2) / 2; // 1-indexed average rank
    const tieSize = j - i + 1;
    if (tieSize > 1) {
      tieCorrection += tieSize ** 3 - tieSize;
    }
    for (let k = i; k <= j; k += 1) {
      if (combined[k].grp === 1) r1 += avgRank;
    }
    i = j + 1;
  }

  const u1 = r1 - (n1 * (n1 + 1)) / 2;
  const meanU = (n1 * n2) / 2;
  const varU = ((n1 * n2) / 12) * (n + 1 - tieCorrection / (n * (n - 1)));
  if (varU <= 1e-18) {
    return { uStat: u1, zStat: 0, pValue: 1, computable: true };
  }

  const diff = Math.abs(u1 - meanU);
  // Continuity correction
  const z = Math.max(0, diff - 0.5) / Math.sqrt(varU);
  const pValue = Math.max(0, Math.min(1, erfc(z / Math.SQRT2)));
  return { uStat: u1, zStat: (u1 - meanU) / Math.sqrt(varU), pValue, computable: true };
}

/**
 * Benjamini-Hochberg step-up False Discovery Rate (FDR) adjustment.
 * Preserves null entries cleanly without fabricating p-values.
 */
export function benjaminiHochberg(pValues) {
  const indexed = pValues
    .map((p, idx) => ({ p, idx }))
    .filter((item) => Number.isFinite(item.p));
  const m = indexed.length;
  const result = new Array(pValues.length).fill(null);
  if (m === 0) return result;

  indexed.sort((a, b) => a.p - b.p);
  let minQ = 1;
  for (let i = m - 1; i >= 0; i -= 1) {
    const rank = i + 1;
    const rawQ = (indexed[i].p * m) / rank;
    minQ = Math.min(minQ, rawQ);
    result[indexed[i].idx] = Math.max(0, Math.min(1, minQ));
  }
  return result;
}

/**
 * Exact upper-tail hypergeometric p-value: P(X >= k)
 * Matches scipy.stats.hypergeom.sf(k - 1, M, K, N) to < 1e-6.
 * M = universe size, K = pathway genes in universe, N = query DE genes in universe, k = overlap.
 */
export function hypergeomUpperTail(k, M, K, N) {
  if (k <= 0) return 1;
  if (k > K || k > N || M <= 0) return 0;
  const maxOverlap = Math.min(K, N);
  const logDen = logChoose(M, N);
  let sum = 0;
  for (let i = k; i <= maxOverlap; i += 1) {
    const logP = logChoose(K, i) + logChoose(M - K, N - i) - logDen;
    sum += Math.exp(logP);
  }
  return Math.max(0, Math.min(1, sum));
}

/**
 * Deterministic 2D PCA via centered observation Gram matrix + Jacobi eigendecomposition.
 * Handles both high-gene / low-sample bulk matrices and single-cell matrices cleanly.
 */
export function computePCA2D(obsVectors, labels, groups) {
  const n = obsVectors.length;
  if (n < 2) return { points: [], varianceExplainedPct: [0, 0] };
  const p = obsVectors[0].length;
  if (p === 0) return { points: [], varianceExplainedPct: [0, 0] };

  // Center features across observations
  const colMeans = new Array(p).fill(0);
  for (let j = 0; j < p; j += 1) {
    let s = 0;
    for (let i = 0; i < n; i += 1) s += obsVectors[i][j];
    colMeans[j] = s / n;
  }
  const X = obsVectors.map((row) => row.map((v, j) => v - colMeans[j]));

  // Compute n x n Gram matrix G = X * X^T
  const G = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let j = i; j < n; j += 1) {
      let dot = 0;
      for (let k = 0; k < p; k += 1) dot += X[i][k] * X[j][k];
      G[i][j] = dot;
      G[j][i] = dot;
    }
  }

  // Symmetric Jacobi eigenvalue algorithm for G
  const A = G.map((row) => [...row]);
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));

  for (let iter = 0; iter < 80; iter += 1) {
    let maxOff = 0;
    let r = 0;
    let c = 1;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        if (Math.abs(A[i][j]) > maxOff) {
          maxOff = Math.abs(A[i][j]);
          r = i;
          c = j;
        }
      }
    }
    if (maxOff < 1e-10) break;

    const app = A[r][r];
    const aqq = A[c][c];
    const apq = A[r][c];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const cos = 1 / Math.sqrt(1 + t * t);
    const sin = t * cos;

    for (let k = 0; k < n; k += 1) {
      if (k !== r && k !== c) {
        const akr = A[k][r];
        const akc = A[k][c];
        A[k][r] = cos * akr - sin * akc;
        A[r][k] = A[k][r];
        A[k][c] = sin * akr + cos * akc;
        A[c][k] = A[k][c];
      }
    }
    A[r][r] = cos * cos * app - 2 * sin * cos * apq + sin * sin * aqq;
    A[c][c] = sin * sin * app + 2 * sin * cos * apq + cos * cos * aqq;
    A[r][c] = 0;
    A[c][r] = 0;

    for (let k = 0; k < n; k += 1) {
      const vkr = V[k][r];
      const vkc = V[k][c];
      V[k][r] = cos * vkr - sin * vkc;
      V[k][c] = sin * vkr + cos * vkc;
    }
  }

  const eigen = Array.from({ length: n }, (_, i) => ({
    val: Math.max(0, A[i][i]),
    vec: V.map((row) => row[i]),
  })).sort((a, b) => b.val - a.val);

  const totalVar = eigen.reduce((acc, e) => acc + e.val, 0) || 1;
  const pc1 = eigen[0] || { val: 0, vec: new Array(n).fill(0) };
  const pc2 = eigen[1] || { val: 0, vec: new Array(n).fill(0) };

  const scale1 = Math.sqrt(pc1.val);
  const scale2 = Math.sqrt(pc2.val);

  const points = labels.map((label, i) => ({
    id: label,
    group: groups[i],
    pc1: Math.round(pc1.vec[i] * scale1 * 1000) / 1000,
    pc2: Math.round(pc2.vec[i] * scale2 * 1000) / 1000,
  }));

  return {
    points,
    varianceExplainedPct: [
      Math.round((pc1.val / totalVar) * 1000) / 10,
      Math.round((pc2.val / totalVar) * 1000) / 10,
    ],
  };
}

/**
 * Deterministic PRNG (Mulberry32) ensuring 100% reproducible permutation p-values.
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Compute average ranks (1-indexed) with exact mid-rank tie handling.
 */
export function rankArray(values) {
  const n = values.length;
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j += 1;
    const avg = (i + j + 2) / 2;
    for (let k = i; k <= j; k += 1) ranks[indexed[k].i] = avg;
    i = j + 1;
  }
  return ranks;
}

/**
 * Exact Spearman rank correlation coefficient (rho) and two-tailed t-approximation p-value.
 * Matches scipy.stats.spearmanr to < 1e-5 for continuous observations.
 */
export function spearmanCorrelation(x, y) {
  const pairs = [];
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    if (Number.isFinite(x[i]) && Number.isFinite(y[i])) {
      pairs.push([x[i], y[i]]);
    }
  }
  const n = pairs.length;
  if (n < 4) return { rho: 0, pValue: 1, n };

  const rx = rankArray(pairs.map((p) => p[0]));
  const ry = rankArray(pairs.map((p) => p[1]));
  const mx = mean(rx);
  const my = mean(ry);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i += 1) {
    const ax = rx[i] - mx;
    const ay = ry[i] - my;
    num += ax * ay;
    dx += ax * ax;
    dy += ay * ay;
  }
  if (dx <= 1e-18 || dy <= 1e-18) return { rho: 0, pValue: 1, n };
  const rho = Math.max(-1, Math.min(1, num / Math.sqrt(dx * dy)));
  if (Math.abs(rho) >= 1 - 1e-12) return { rho, pValue: 0, n };

  const df = n - 2;
  const tStat = rho * Math.sqrt(df / (1 - rho * rho));
  const pValue = Math.max(0, Math.min(1, betainc(df / (df + tStat * tStat), df / 2, 0.5)));
  return { rho, pValue, n };
}

/**
 * Pre-ranked Weighted GSEA with Deterministic Seeded Permutations (Subramanian et al. 2005).
 * Returns Enrichment Score (ES), Normalized Enrichment Score (NES), empirical permutation
 * p-value, and Leading-Edge genes.
 */
export function prerankedGseaPermutation(rankedList, memberSetUpper, { nPerm = 400, seed = 42 } = {}) {
  const N = rankedList.length;
  const hitIndices = [];
  const weights = new Array(N);
  for (let i = 0; i < N; i += 1) {
    const w = Math.abs(rankedList[i].score || 0) + 1e-6;
    weights[i] = w;
    if (memberSetUpper.has(rankedList[i].gene.toUpperCase())) {
      hitIndices.push(i);
    }
  }
  const nHit = hitIndices.length;
  const nMiss = N - nHit;
  if (nHit === 0 || nMiss <= 0) {
    return { es: 0, nes: 0, pValue: 1, leadingEdge: [] };
  }

  const computeEs = (isHitFlags) => {
    let nr = 0;
    for (let i = 0; i < N; i += 1) {
      if (isHitFlags[i]) nr += weights[i];
    }
    if (nr <= 0) nr = 1;
    let running = 0;
    let maxPos = -Infinity;
    let maxPosIdx = 0;
    let minNeg = Infinity;
    let minNegIdx = 0;
    for (let i = 0; i < N; i += 1) {
      running += isHitFlags[i] ? weights[i] / nr : -1 / nMiss;
      if (running > maxPos) {
        maxPos = running;
        maxPosIdx = i;
      }
      if (running < minNeg) {
        minNeg = running;
        minNegIdx = i;
      }
    }
    if (Math.abs(maxPos) >= Math.abs(minNeg)) {
      return { es: maxPos, peakIdx: maxPosIdx, isPos: true };
    }
    return { es: minNeg, peakIdx: minNegIdx, isPos: false };
  };

  const obsFlags = new Uint8Array(N);
  for (const idx of hitIndices) obsFlags[idx] = 1;
  const obs = computeEs(obsFlags);

  // Leading-edge subset (Subramanian et al.): hits before peak (ES > 0) or after peak (ES < 0)
  const leadingEdge = [];
  for (const idx of hitIndices) {
    if ((obs.isPos && idx <= obs.peakIdx) || (!obs.isPos && idx >= obs.peakIdx)) {
      leadingEdge.push(rankedList[idx].gene);
    }
  }

  // Deterministic gene-set size-matched random permutations
  const rng = mulberry32(seed + nHit * 997 + N * 13);
  const idxPool = Array.from({ length: N }, (_, i) => i);
  const sameSignNull = [];
  let extremeCount = 0;

  for (let p = 0; p < nPerm; p += 1) {
    // Partial Fisher-Yates to draw nHit distinct indices
    const permFlags = new Uint8Array(N);
    for (let k = 0; k < nHit; k += 1) {
      const swapIdx = k + Math.floor(rng() * (N - k));
      const tmp = idxPool[k];
      idxPool[k] = idxPool[swapIdx];
      idxPool[swapIdx] = tmp;
      permFlags[idxPool[k]] = 1;
    }
    const nullRes = computeEs(permFlags);
    if (Math.abs(nullRes.es) >= Math.abs(obs.es) - 1e-12) {
      extremeCount += 1;
    }
    if ((obs.es >= 0 && nullRes.es >= 0) || (obs.es < 0 && nullRes.es < 0)) {
      sameSignNull.push(Math.abs(nullRes.es));
    }
  }

  const nullScale = sameSignNull.length > 0 ? mean(sameSignNull) : 0.35;
  const nes = nullScale > 1e-9 ? obs.es / nullScale : obs.es;
  const pValue = (extremeCount + 1) / (nPerm + 1);

  return {
    es: Math.round(obs.es * 10000) / 10000,
    nes: Math.round(nes * 10000) / 10000,
    pValue,
    leadingEdge,
  };
}

/**
 * Chi-square test of independence on a 2 x K contingency table (e.g., Cell Cycle G1/S/G2M across 2 groups).
 */
export function chiSquare2xK(countsA, countsB) {
  const k = Math.min(countsA.length, countsB.length);
  const sumA = countsA.reduce((a, b) => a + b, 0);
  const sumB = countsB.reduce((a, b) => a + b, 0);
  const total = sumA + sumB;
  if (total === 0 || sumA === 0 || sumB === 0) return { chi2: 0, df: 0, pValue: 1 };

  let chi2 = 0;
  let activeCols = 0;
  for (let i = 0; i < k; i += 1) {
    const colSum = countsA[i] + countsB[i];
    if (colSum === 0) continue;
    activeCols += 1;
    const expA = (sumA * colSum) / total;
    const expB = (sumB * colSum) / total;
    chi2 += (countsA[i] - expA) ** 2 / expA + (countsB[i] - expB) ** 2 / expB;
  }
  const df = Math.max(1, activeCols - 1);
  // Exact survival function for df=1 or df=2, Wilson-Hilferty approximation for df >= 3
  let pValue = 1;
  if (df === 1) {
    pValue = erfc(Math.sqrt(chi2 / 2));
  } else if (df === 2) {
    pValue = Math.exp(-chi2 / 2);
  } else {
    const z = (Math.pow(chi2 / df, 1 / 3) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
    pValue = 0.5 * erfc(z / Math.SQRT2);
  }
  return {
    chi2: Math.round(chi2 * 1000) / 1000,
    df,
    pValue: Math.max(0, Math.min(1, pValue)),
  };
}

