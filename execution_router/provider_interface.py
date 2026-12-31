"""
Provider-Independent Compute & GPU Router Interface (execution_router/provider_interface.py)
Supports: Local CPU (Active), Institution Server (Pending Config), External GPU Cloud (~USD 100 cap, Pending Config).
"""

from __future__ import annotations

import os
from abc import ABC, abstractmethod
from typing import Any, Dict, List


class ComputeProvider(ABC):
    @abstractmethod
    def status(self) -> Dict[str, Any]:
        raise NotImplementedError


class LocalCPUAdapter(ComputeProvider):
    def status(self) -> Dict[str, Any]:
        return {
            "id": "local_cpu",
            "type": "CPU",
            "status": "ACTIVE",
            "cpu_cores": os.cpu_count() or 1,
            "gpu_available": False,
        }


class ExternalGPUCloudAdapter(ComputeProvider):
    """
    Provider-independent adapter for the ~USD 100 cloud GPU allocation.
    Does NOT invent provider specs, GPU SKU, or credentials.
    """

    def is_configured(self) -> bool:
        return all(
            [
                os.getenv("UCCA_GPU_ENABLED", "").lower() == "true",
                bool(os.getenv("UCCA_GPU_PROVIDER")),
                bool(os.getenv("UCCA_GPU_API_ENDPOINT")),
                bool(os.getenv("UCCA_GPU_API_KEY")),
            ]
        )

    def status(self) -> Dict[str, Any]:
        return {
            "id": "external_gpu_cloud",
            "type": "GPU",
            "status": "CONFIGURED_UNVERIFIED" if self.is_configured() else "PENDING_EXTERNAL_CONFIGURATION",
            "provider": os.getenv("UCCA_GPU_PROVIDER") or "Unconfirmed",
            "sku": os.getenv("UCCA_GPU_SKU") or "Unconfirmed",
            "budget_cap_usd": float(os.getenv("UCCA_GPU_BUDGET_CAP_USD", "100")),
            "required_env_vars": [
                "UCCA_GPU_ENABLED=true",
                "UCCA_GPU_PROVIDER",
                "UCCA_GPU_API_ENDPOINT",
                "UCCA_GPU_API_KEY",
                "UCCA_GPU_SKU",
                "UCCA_GPU_HOURLY_USD",
            ],
        }


class InstitutionServerAdapter(ComputeProvider):
    def status(self) -> Dict[str, Any]:
        configured = bool(os.getenv("UCCA_INSTITUTION_HOST") and os.getenv("UCCA_INSTITUTION_TOKEN"))
        return {
            "id": "institution_server",
            "type": "INSTITUTION_SERVER",
            "status": "CONFIGURED" if configured else "PENDING_EXTERNAL_CONFIGURATION",
            "required_env_vars": ["UCCA_INSTITUTION_HOST", "UCCA_INSTITUTION_TOKEN"],
        }


class ComputeInventoryRouter:
    def __init__(self) -> None:
        self.cpu = LocalCPUAdapter()
        self.gpu = ExternalGPUCloudAdapter()
        self.institution = InstitutionServerAdapter()

    def inventory(self) -> List[Dict[str, Any]]:
        return [self.cpu.status(), self.gpu.status(), self.institution.status()]

    def route_workload(self, modality: str, row_count: int = 0, requires_gpu: bool = False) -> Dict[str, Any]:
        if requires_gpu or modality == "microscopy_segmentation" or row_count > 100_000:
            if self.gpu.is_configured():
                return {"target": "external_gpu_cloud", "status": "ROUTED_GPU"}
            if requires_gpu:
                return {
                    "target": "gpu_unavailable",
                    "status": "PENDING_EXTERNAL_CONFIGURATION",
                    "reason": "GPU provider credentials have not yet been configured.",
                }
        return {"target": "local_cpu", "status": "ROUTED_CPU"}
