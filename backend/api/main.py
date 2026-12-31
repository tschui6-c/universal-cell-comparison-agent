"""
Self-Hosted FastAPI Backend Reference (backend/api/main.py)
Mirrors the live Cloud Run REST contract for institutional PostgreSQL + Redis + Python deployments.
"""

from __future__ import annotations

import csv
import io
import os
from typing import Any, Dict, List

try:
    from fastapi import FastAPI, File, HTTPException, UploadFile
    from pydantic import BaseModel
except ImportError:  # Allows importing module metadata without FastAPI installed in minimal envs
    FastAPI = None  # type: ignore
    BaseModel = object  # type: ignore

from agent.data_optimization.scientific_core import run_bulk_de_python, sha256_bytes
from execution_router.provider_interface import ComputeInventoryRouter

compute_router = ComputeInventoryRouter()


def create_fastapi_app() -> Any:
    if FastAPI is None:
        raise RuntimeError("Install requirements.txt (fastapi, uvicorn, scipy, pandas) to run the Python FastAPI server.")

    app = FastAPI(
        title="Universal Cell Comparison Agent (UCCA) — Self-Hosted Python API",
        version="1.0.0",
        description="Institutional / Docker bioinformatics API backed by PostgreSQL, SciPy/Scanpy, and provider-independent Compute Router.",
    )

    @app.get("/api/health")
    def health() -> Dict[str, Any]:
        return {
            "status": "healthy",
            "runtime": "python-fastapi",
            "database_configured": bool(os.getenv("DATABASE_URL")),
            "compute": compute_router.inventory(),
        }

    @app.post("/api/v1/python/bulk-de")
    async def run_bulk_de_endpoint(
        file: UploadFile = File(...),
        reference_prefix: str = "Control",
        query_prefix: str = "IFN_Treated",
        fdr_threshold: float = 0.05,
        log2fc_threshold: float = 1.0,
    ) -> Dict[str, Any]:
        raw = await file.read()
        checksum = sha256_bytes(raw)
        reader = csv.reader(io.StringIO(raw.decode("utf-8")))
        rows = list(reader)
        if len(rows) < 2:
            raise HTTPException(status_code=400, detail="CSV must contain header and at least one gene row.")

        headers = [h.strip() for h in rows[0]]
        ref_cols = [i for i, h in enumerate(headers[1:], start=1) if h.startswith(reference_prefix)]
        qry_cols = [i for i, h in enumerate(headers[1:], start=1) if h.startswith(query_prefix)]
        if not ref_cols or not qry_cols:
            raise HTTPException(
                status_code=400,
                detail=f"Could not match sample columns with prefixes '{reference_prefix}' and '{query_prefix}'.",
            )

        genes: List[str] = []
        ref_mat: Dict[str, List[float]] = {}
        qry_mat: Dict[str, List[float]] = {}
        for row in rows[1:]:
            if not row or not row[0].strip():
                continue
            g = row[0].strip()
            genes.append(g)
            ref_mat[g] = [float(row[i]) for i in ref_cols]
            qry_mat[g] = [float(row[i]) for i in qry_cols]

        result = run_bulk_de_python(genes, ref_mat, qry_mat, fdr_threshold, log2fc_threshold)
        return {"sha256": checksum, "filename": file.filename, "result": result}

    return app
