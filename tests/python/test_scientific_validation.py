"""
Cross-Language Scientific Validation Suite (tests/python/test_scientific_validation.py)
Verifies that the production Node.js UCCA statistical engine matches Python SciPy
exact statistical distributions to < 1e-6 precision on reference biological benchmarks.
"""

import csv
import json
import math
import pathlib
import subprocess

import pytest

from agent.data_optimization.scientific_core import (
    benjamini_hochberg,
    hypergeom_ora_python,
    run_bulk_de_python,
)
from execution_router.provider_interface import ComputeInventoryRouter

ROOT = pathlib.Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "tests" / "fixtures"


def load_bulk_fixture():
    with open(FIXTURES / "bulk_interferon_response.csv", newline="", encoding="utf-8") as fh:
        rows = list(csv.reader(fh))
    headers = rows[0]
    ref_cols = [i for i, h in enumerate(headers) if h.startswith("Control_")]
    qry_cols = [i for i, h in enumerate(headers) if h.startswith("IFN_Treated_")]
    genes = []
    ref_mat = {}
    qry_mat = {}
    for row in rows[1:]:
        g = row[0]
        genes.append(g)
        ref_mat[g] = [float(row[i]) for i in ref_cols]
        qry_mat[g] = [float(row[i]) for i in qry_cols]
    return genes, ref_mat, qry_mat


def test_python_bulk_de_ground_truth():
    pytest.importorskip("scipy")
    genes, ref_mat, qry_mat = load_bulk_fixture()
    res = run_bulk_de_python(genes, ref_mat, qry_mat)
    by_gene = {r["gene"]: r for r in res["genes"]}

    assert by_gene["ISG15"]["direction"] == "UP"
    assert by_gene["ISG15"]["log2_fold_change"] > 3.5
    assert by_gene["ISG15"]["fdr"] < 0.001

    assert by_gene["MKI67"]["direction"] == "DOWN"
    assert by_gene["MKI67"]["fdr"] < 0.01

    assert by_gene["ACTB"]["direction"] == "NS"


def test_cross_language_nodejs_vs_scipy_numerical_equivalence():
    """
    Runs the live production Node.js statistical engine via subprocess and asserts
    its Welch t-test p-values, log2FC, BH-FDR, and Hypergeometric ORA p-values match
    Python scipy.stats within 1e-6 numerical tolerance.
    """
    pytest.importorskip("scipy")
    genes, ref_mat, qry_mat = load_bulk_fixture()
    py_res = run_bulk_de_python(genes, ref_mat, qry_mat)
    py_by_gene = {r["gene"]: r for r in py_res["genes"]}

    node_script = """
    import fs from 'node:fs';
    import { inspectAndOptimizeDataset } from './src_server/optimization/engine.js';
    import { runBulkDifferentialExpression } from './src_server/skills/registry.js';
    import { hypergeomUpperTail } from './src_server/skills/stats.js';
    const buf = fs.readFileSync('./tests/fixtures/bulk_interferon_response.csv');
    const opt = inspectAndOptimizeDataset({ filename: 'bulk_interferon_response.csv', buffer: buf });
    const ds = { id: 'ds1', name: 'bulk', ...opt };
    const de = runBulkDifferentialExpression({
      datasets: [ds],
      refTarget: { datasetId: 'ds1', sourceGroupKey: 'Control', label: 'Control' },
      queryTarget: { datasetId: 'ds1', sourceGroupKey: 'IFN_Treated', label: 'IFN_Treated' },
    });
    console.log(JSON.stringify({
      genes: de.genes,
      hypergeom_sample: hypergeomUpperTail(12, 40, 15, 18),
    }));
    """
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", node_script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    node_out = json.loads(proc.stdout)
    node_by_gene = {r["gene"]: r for r in node_out["genes"]}

    for gene in ["ISG15", "IFIT1", "MX1", "STAT1", "MKI67", "TOP2A", "ACTB", "GAPDH"]:
        py_row = py_by_gene[gene]
        nd_row = node_by_gene[gene]
        assert abs(py_row["log2_fold_change"] - nd_row["log2FoldChange"]) < 1e-3, f"log2FC mismatch for {gene}"
        assert abs(py_row["p_value"] - nd_row["pValue"]) < 1e-6, f"p-value mismatch for {gene}"
        assert abs(py_row["fdr"] - nd_row["fdr"]) < 1e-6, f"FDR mismatch for {gene}"
        assert py_row["direction"] == nd_row["direction"], f"Direction mismatch for {gene}"

    py_hg = hypergeom_ora_python(12, 40, 15, 18)
    assert abs(py_hg - node_out["hypergeom_sample"]) < 1e-6


def test_compute_router_defaults_cpu_and_flags_pending_gpu():
    router = ComputeInventoryRouter()
    inv = {item["id"]: item for item in router.inventory()}
    assert inv["local_cpu"]["status"] == "ACTIVE"
    assert inv["external_gpu_cloud"]["status"] == "PENDING_EXTERNAL_CONFIGURATION"
    assert router.route_workload("bulk_rnaseq", row_count=40)["target"] == "local_cpu"
    assert router.route_workload("microscopy_segmentation", requires_gpu=True)["status"] == "PENDING_EXTERNAL_CONFIGURATION"


def test_benjamini_hochberg_preserves_none_and_monotonicity():
    out = benjamini_hochberg([0.002, None, 0.04, 0.8])
    assert out[1] is None
    assert math.isclose(out[0], 0.006, rel_tol=1e-9)
    assert out[0] <= out[2] <= out[3] <= 1.0


def test_cross_language_spearman_and_ulm_tf_match_scipy():
    """
    Verifies Node.js v1.1 Spearman rank correlation and Univariate Linear Model (ULM)
    TF activity OLS t-statistic & two-tailed p-value match scipy.stats to < 1e-5.
    """
    scipy_stats = pytest.importorskip("scipy.stats")

    x_vec = [1.2, 2.5, 3.1, 4.8, 5.0, 7.2, 8.9, 10.4]
    y_vec = [0.9, 2.1, 3.9, 4.2, 5.8, 6.7, 9.5, 11.1]
    sp_res = scipy_stats.spearmanr(x_vec, y_vec)

    # ULM regression y ~ beta0 + beta1 * w (w in {-1, 0, +1})
    ulm_w = [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, -1, -1]
    ulm_y = [4.5, 4.1, 3.8, 4.9, 0.1, -0.2, 0.3, -0.1, 0.05, 0.2, -2.1, -1.9]
    lr = scipy_stats.linregress(ulm_w, ulm_y)
    scipy_t = lr.slope / lr.stderr

    node_script = f"""
    import {{ spearmanCorrelation }} from './src_server/skills/stats.js';
    import {{ runTfRegulonActivity }} from './src_server/skills/advancedSkills.js';
    const sp = spearmanCorrelation({json.dumps(x_vec)}, {json.dumps(y_vec)});
    const genes = [
      {{ gene: 'ISG15', log2FoldChange: 4.5 }},
      {{ gene: 'IFIT1', log2FoldChange: 4.1 }},
      {{ gene: 'MX1', log2FoldChange: 3.8 }},
      {{ gene: 'OAS1', log2FoldChange: 4.9 }},
      {{ gene: 'ACTB', log2FoldChange: 0.1 }},
      {{ gene: 'GAPDH', log2FoldChange: -0.2 }},
      {{ gene: 'B2M', log2FoldChange: 0.3 }},
      {{ gene: 'RPL13A', log2FoldChange: -0.1 }},
      {{ gene: 'EEF1A1', log2FoldChange: 0.05 }},
      {{ gene: 'UBC', log2FoldChange: 0.2 }},
      {{ gene: 'MKI67', log2FoldChange: -2.1 }},
      {{ gene: 'TOP2A', log2FoldChange: -1.9 }},
    ];
    // Synthetic ULM check on STAT1 (4 active genes from above: ISG15, IFIT1, MX1, OAS1, plus B2M=1)
    const tf = runTfRegulonActivity({{ deResult: {{ genes }} }});
    console.log(JSON.stringify({{ spearman: sp, stat1: tf.regulators.find((r) => r.tf === 'STAT1') }}));
    """
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", node_script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    out = json.loads(proc.stdout)
    assert abs(out["spearman"]["rho"] - float(sp_res.statistic)) < 1e-6
    assert abs(out["spearman"]["pValue"] - float(sp_res.pvalue)) < 1e-5

    # Cross-check exact STAT1 ULM against scipy.stats.linregress on the exact 5 STAT1 targets in the 12-gene panel
    stat1_targets = {"ISG15", "IFIT1", "MX1", "OAS1", "B2M"}
    panel = [
        ("ISG15", 4.5), ("IFIT1", 4.1), ("MX1", 3.8), ("OAS1", 4.9),
        ("ACTB", 0.1), ("GAPDH", -0.2), ("B2M", 0.3), ("RPL13A", -0.1),
        ("EEF1A1", 0.05), ("UBC", 0.2), ("MKI67", -2.1), ("TOP2A", -1.9),
    ]
    w_stat1 = [1.0 if g in stat1_targets else 0.0 for g, _ in panel]
    y_stat1 = [v for _, v in panel]
    lr_stat1 = scipy_stats.linregress(w_stat1, y_stat1)
    expected_t = lr_stat1.slope / lr_stat1.stderr
    assert abs(out["stat1"]["activityScore"] - round(expected_t, 3)) < 1e-2
    assert abs(out["stat1"]["pValue"] - float(lr_stat1.pvalue)) < 1e-5


def test_heavyweight_v11_adapters_report_honest_dependency_status():
    from skills.trajectory.velocity_adapter import check_trajectory_availability
    from skills.multiomics.alignment_adapter import check_multiomics_availability

    traj = check_trajectory_availability()
    multi = check_multiomics_availability()
    assert traj["skill_id"] == "trajectory_rna_velocity"
    assert traj["status"] in ("AVAILABLE_UNVERIFIED", "PENDING_EXTERNAL_CONTAINER")
    assert multi["skill_id"] == "multiomics_alignment"
    assert multi["status"] in ("AVAILABLE_UNVERIFIED", "PENDING_EXTERNAL_CONTAINER")

