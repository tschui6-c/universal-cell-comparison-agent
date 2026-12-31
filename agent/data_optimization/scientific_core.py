"""
Universal Cell Comparison Agent (UCCA) — Python Bioinformatics Reference Engine
Provides real SciPy/NumPy/Pandas statistical verification, FastAPI service layer,
and provider-independent GPU / R-DESeq2 / Scanpy / Squidpy adapters for self-hosted deployments.
"""

from __future__ import annotations

import hashlib
import math
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple


@dataclass
class OptimizationSummary:
    filename: str
    detected_format: str
    detected_modality: str
    features: int
    observations: int
    groups: Dict[str, int]
    missing_values: int
    duplicate_ids: int
    species: str
    unit_scale: str
    warnings: List[str] = field(default_factory=list)
    sha256: str = ""


def benjamini_hochberg(p_values: List[Optional[float]]) -> List[Optional[float]]:
    """Exact Benjamini-Hochberg step-up FDR correction preserving None values."""
    indexed = [(p, idx) for idx, p in enumerate(p_values) if p is not None and math.isfinite(p)]
    m = len(indexed)
    result: List[Optional[float]] = [None] * len(p_values)
    if m == 0:
        return result
    indexed.sort(key=lambda x: x[0])
    min_q = 1.0
    for i in range(m - 1, -1, -1):
        rank = i + 1
        raw_q = (indexed[i][0] * m) / rank
        min_q = min(min_q, raw_q)
        result[indexed[i][1]] = max(0.0, min(1.0, min_q))
    return result


def run_bulk_de_python(
    genes: List[str],
    ref_matrix: Dict[str, List[float]],
    query_matrix: Dict[str, List[float]],
    fdr_threshold: float = 0.05,
    log2fc_threshold: float = 1.0,
) -> Dict[str, Any]:
    """
    Reference Python Bulk RNA-seq DE computation using SciPy Welch's t-test
    on log2(CPM + 1) transformed expression values.
    """
    import statistics
    from scipy import stats  # type: ignore

    n_ref = len(next(iter(ref_matrix.values()))) if ref_matrix else 0
    n_qry = len(next(iter(query_matrix.values()))) if query_matrix else 0
    total_obs = n_ref + n_qry

    # DESeq2 Median-of-Ratios (Anders & Huber, 2010) eliminates library composition bias
    geom_means: Dict[str, float] = {}
    pos_genes: List[str] = []
    for g in genes:
        all_vals = list(ref_matrix[g]) + list(query_matrix[g])
        if all(math.isfinite(v) and v > 0 for v in all_vals):
            geom_means[g] = math.exp(sum(math.log(v) for v in all_vals) / len(all_vals))
            pos_genes.append(g)

    if len(pos_genes) >= 3:
        size_factors = []
        for idx in range(total_obs):
            ratios = [
                (ref_matrix[g][idx] if idx < n_ref else query_matrix[g][idx - n_ref]) / geom_means[g]
                for g in pos_genes
            ]
            size_factors.append(statistics.median(ratios) or 1.0)
    else:
        sums = [
            sum(max(0.0, ref_matrix[g][i] if i < n_ref else query_matrix[g][i - n_ref]) for g in genes) or 1.0
            for i in range(total_obs)
        ]
        med_sum = statistics.median(sums) or 1.0
        size_factors = [s / med_sum for s in sums]

    underpowered = n_ref < 2 or n_qry < 2
    rows: List[Dict[str, Any]] = []
    raw_p: List[Optional[float]] = []

    for g in genes:
        r_vals = [math.log2(max(0.0, ref_matrix[g][i]) / size_factors[i] + 1.0) for i in range(n_ref)]
        q_vals = [math.log2(max(0.0, query_matrix[g][i]) / size_factors[n_ref + i] + 1.0) for i in range(n_qry)]
        m_ref = sum(r_vals) / max(1, len(r_vals))
        m_qry = sum(q_vals) / max(1, len(q_vals))
        lfc = m_qry - m_ref

        p_val: Optional[float] = None
        t_stat: Optional[float] = None
        if not underpowered:
            res = stats.ttest_ind(q_vals, r_vals, equal_var=False)
            t_stat = float(res.statistic) if math.isfinite(res.statistic) else None
            p_val = float(res.pvalue) if math.isfinite(res.pvalue) else 1.0

        raw_p.append(p_val)
        rows.append(
            {
                "gene": g,
                "mean_ref_log2_cpm": round(m_ref, 4),
                "mean_query_log2_cpm": round(m_qry, 4),
                "log2_fold_change": round(lfc, 4),
                "t_stat": round(t_stat, 4) if t_stat is not None else None,
                "p_value": p_val,
            }
        )

    fdrs = benjamini_hochberg(raw_p)
    for row, q in zip(rows, fdrs):
        row["fdr"] = q
        sig = q is not None and q <= fdr_threshold and abs(row["log2_fold_change"]) >= log2fc_threshold
        row["significant"] = sig
        row["direction"] = "NS" if not sig else ("UP" if row["log2_fold_change"] > 0 else "DOWN")

    rows.sort(key=lambda r: (r["p_value"] is None, r["p_value"] if r["p_value"] is not None else 1.0))
    return {
        "method": "SciPy Welch t-test on log2(CPM+1) + BH-FDR",
        "underpowered": underpowered,
        "sample_sizes": {"reference": n_ref, "query": n_qry},
        "genes": rows,
    }


def hypergeom_ora_python(k: int, M: int, K: int, N: int) -> float:
    """Exact upper-tail hypergeometric p-value P(X >= k) using SciPy."""
    from scipy.stats import hypergeom  # type: ignore

    if k <= 0:
        return 1.0
    return float(hypergeom.sf(k - 1, M, K, N))


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
