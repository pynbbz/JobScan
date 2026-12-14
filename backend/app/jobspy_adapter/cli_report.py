from __future__ import annotations

import json
import sys

from .introspection import get_capabilities, get_contract_health


def main() -> None:
    caps = get_capabilities()
    health = get_contract_health()
    payload = {
        "jobspy_version": caps.jobspy_version,
        "jobspy_source": caps.jobspy_source,
        "healthy": health.healthy,
        "sites": [s.id for s in caps.sites],
        "countries": [c.id for c in caps.countries],
        "job_types": [j.id for j in caps.job_types],
        "supported_params": caps.supported_params,
        "extra_params": [p.name for p in caps.extra_params],
        "job_post_fields": caps.job_post_fields,
        "discovered_extra_fields": caps.discovered_extra_fields,
    }
    print(json.dumps(payload, indent=2))
    if not health.healthy:
        sys.exit(1)


if __name__ == "__main__":
    main()
