"""
Heavyweight Skill Adapter: Trajectory Inference & RNA Velocity (Upgrade Path 2B)
Target tools: Monocle3 (R) / scVelo / CellRank (Python).
Requires self-hosted Docker or GPU/HPC server with spliced/unspliced AnnData layers.
"""

from __future__ import annotations

import importlib.util
from typing import Any, Dict


def check_trajectory_availability() -> Dict[str, Any]:
    has_scvelo = importlib.util.find_spec("scvelo") is not None
    has_scanpy = importlib.util.find_spec("scanpy") is not None
    return {
        "skill_id": "trajectory_rna_velocity",
        "tools": ["scVelo", "CellRank", "Monocle3"],
        "status": "AVAILABLE_UNVERIFIED" if (has_scvelo and has_scanpy) else "PENDING_EXTERNAL_CONTAINER",
        "required_inputs": ["AnnData (.h5ad) with spliced and unspliced count layers"],
        "compute_recommendation": "Self-hosted Python/GPU container (Docker / HPC)",
    }
