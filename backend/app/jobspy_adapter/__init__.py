"""
Anti-Corruption Adapter Layer for speedyapply/JobSpy.

This package is the ONLY place in JobScan that imports `jobspy`.
Everything outside this package interacts strictly with stable v1 schemas.
"""

from .introspection import (
    CORE_JOB_FIELDS,
    get_capabilities,
    get_contract_health,
    get_jobspy_version,
    get_supported_scrape_params,
)
from .normalizer import normalize_dataframe
from .runner import build_scrape_kwargs, normalize_proxies, normalize_proxy, scrape_single_site
from .updater import BOOT_ID, get_system_status, trigger_update_and_restart

__all__ = [
    "BOOT_ID",
    "CORE_JOB_FIELDS",
    "build_scrape_kwargs",
    "get_capabilities",
    "get_contract_health",
    "get_jobspy_version",
    "get_supported_scrape_params",
    "get_system_status",
    "normalize_dataframe",
    "normalize_proxies",
    "normalize_proxy",
    "scrape_single_site",
    "trigger_update_and_restart",
]
