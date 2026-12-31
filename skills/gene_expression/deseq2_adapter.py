"""
Optional R/Bioconductor DESeq2 & edgeR Adapter (skills/gene_expression/deseq2_adapter.py)
Activated in self-hosted Docker / HPC containers where R and Bioconductor DESeq2 are installed.
"""

from __future__ import annotations

import shutil
from typing import Any, Dict


def check_r_deseq2_availability() -> Dict[str, Any]:
    rscript = shutil.which("Rscript")
    return {
        "tool": "DESeq2 (R/Bioconductor)",
        "rscript_path": rscript,
        "status": "AVAILABLE_UNVERIFIED" if rscript else "PENDING_EXTERNAL_CONTAINER",
        "fallback": "UCCA verified Python/Node Welch-t + BH-FDR + Leave-One-Out engine",
    }
