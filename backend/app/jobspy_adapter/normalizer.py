from __future__ import annotations

import hashlib
import math
import re
from datetime import date, datetime
from enum import Enum
from typing import Any

import pandas as pd

from ..schemas import NormalizedJob
from .introspection import CORE_JOB_FIELDS

ANNUAL_FACTORS: dict[str, float] = {
    "hourly": 2080.0,
    "daily": 260.0,
    "weekly": 52.0,
    "monthly": 12.0,
    "yearly": 1.0,
}

_CORE_SET = frozenset(CORE_JOB_FIELDS)


def _is_null(val: Any) -> bool:
    if val is None:
        return True
    if isinstance(val, float) and math.isnan(val):
        return True
    try:
        res = pd.isna(val)
        if isinstance(res, (bool,)):
            return res
    except Exception:
        pass
    return False


def _clean_str(val: Any) -> str | None:
    if _is_null(val):
        return None
    if isinstance(val, Enum):
        val = val.value
    text = str(val).strip()
    if not text or text.lower() in ("none", "nan", "nat"):
        return None
    return text


def _clean_float(val: Any) -> float | None:
    if _is_null(val):
        return None
    try:
        num = float(val)
        if math.isnan(num) or math.isinf(num):
            return None
        return round(num, 2)
    except (TypeError, ValueError):
        return None


def _clean_int(val: Any) -> int | None:
    num = _clean_float(val)
    if num is None:
        return None
    return int(round(num))


def _clean_bool(val: Any) -> bool | None:
    if _is_null(val):
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    text = str(val).strip().lower()
    if text in ("true", "1", "yes"):
        return True
    if text in ("false", "0", "no"):
        return False
    return None


def _clean_date(val: Any) -> str | None:
    if _is_null(val):
        return None
    if isinstance(val, datetime):
        return val.date().isoformat()
    if isinstance(val, date):
        return val.isoformat()
    text = _clean_str(val)
    if not text:
        return None
    # Trim timestamp portion if ISO datetime string
    if "T" in text:
        return text.split("T", 1)[0]
    if " " in text and len(text) >= 10:
        return text[:10]
    return text


def _clean_str_list(val: Any) -> list[str]:
    if _is_null(val):
        return []
    if isinstance(val, (list, tuple, set)):
        items: list[str] = []
        for item in val:
            cleaned = _clean_str(item)
            if cleaned:
                items.append(cleaned)
        return list(dict.fromkeys(items))
    text = _clean_str(val)
    if not text:
        return []
    parts = [p.strip() for p in text.split(",") if p.strip()]
    return list(dict.fromkeys(parts))


def _json_safe(val: Any) -> Any:
    if _is_null(val):
        return None
    if isinstance(val, Enum):
        return val.value
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if isinstance(val, (str, int, float, bool)):
        return val
    if isinstance(val, (list, tuple, set)):
        return [_json_safe(v) for v in val if not _is_null(v)]
    if isinstance(val, dict):
        return {str(k): _json_safe(v) for k, v in val.items() if not _is_null(v)}
    return str(val)


def _slug(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def _make_uid(
    site: str,
    job_id: str | None,
    job_url: str,
    title: str,
    company: str | None,
    location: str | None,
) -> str:
    anchor = job_id or job_url or f"{title}|{company or ''}|{location or ''}"
    digest = hashlib.sha256(f"{site.lower()}::{anchor}".encode("utf-8")).hexdigest()
    return digest[:16]


def _make_dedupe_key(title: str, company: str | None, location: str | None) -> str:
    # Normalize title + company + first location token (usually city) to catch cross-board duplicates
    city = (location or "").split(",")[0]
    raw = f"{_slug(title)}|{_slug(company)}|{_slug(city)}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def _annualize(amount: float | None, interval: str | None) -> float | None:
    if amount is None:
        return None
    key = (interval or "").lower()
    factor = ANNUAL_FACTORS.get(key)
    if factor is None:
        # Heuristic: if no interval given, amounts >= 15000 are typically annual
        return amount if amount >= 15000 else None
    return round(amount * factor, 2)


def normalize_dataframe(
    df: pd.DataFrame | None,
    fallback_site: str,
    description_format: str = "markdown",
) -> tuple[list[NormalizedJob], list[str], list[str]]:
    """
    Converts a raw JobSpy DataFrame into stable NormalizedJob records.

    Returns:
      (jobs, columns_returned, extra_columns_discovered)
    """
    if df is None or not isinstance(df, pd.DataFrame):
        return ([], [], [])

    columns_returned = [str(c) for c in df.columns]
    extra_columns = [c for c in columns_returned if c not in _CORE_SET]

    if df.empty:
        return ([], columns_returned, extra_columns)

    normalized: list[NormalizedJob] = []
    records = df.to_dict(orient="records")

    for row in records:
        site = (_clean_str(row.get("site")) or fallback_site).lower()
        title = _clean_str(row.get("title")) or "Untitled Position"
        job_url = _clean_str(row.get("job_url")) or _clean_str(row.get("job_url_direct")) or ""
        job_id = _clean_str(row.get("id"))
        company = _clean_str(row.get("company"))
        location = _clean_str(row.get("location"))

        interval = (_clean_str(row.get("interval")) or "").lower() or None
        min_amount = _clean_float(row.get("min_amount"))
        max_amount = _clean_float(row.get("max_amount"))

        extra_fields: dict[str, Any] = {}
        for col in extra_columns:
            safe_val = _json_safe(row.get(col))
            if safe_val is not None and safe_val != "" and safe_val != []:
                extra_fields[col] = safe_val

        normalized.append(
            NormalizedJob(
                uid=_make_uid(site, job_id, job_url, title, company, location),
                dedupe_key=_make_dedupe_key(title, company, location),
                id=job_id,
                site=site,
                job_url=job_url,
                job_url_direct=_clean_str(row.get("job_url_direct")),
                title=title,
                company=company,
                location=location,
                date_posted=_clean_date(row.get("date_posted")),
                job_type=_clean_str_list(row.get("job_type")),
                salary_source=_clean_str(row.get("salary_source")),
                interval=interval,
                min_amount=min_amount,
                max_amount=max_amount,
                currency=_clean_str(row.get("currency")),
                annualized_min=_annualize(min_amount, interval),
                annualized_max=_annualize(max_amount, interval),
                is_remote=_clean_bool(row.get("is_remote")),
                work_from_home_type=_clean_str(row.get("work_from_home_type")),
                job_level=_clean_str(row.get("job_level")),
                job_function=_clean_str(row.get("job_function")),
                listing_type=_clean_str(row.get("listing_type")),
                experience_range=_clean_str(row.get("experience_range")),
                vacancy_count=_clean_int(row.get("vacancy_count")),
                emails=_clean_str_list(row.get("emails")),
                skills=_clean_str_list(row.get("skills")),
                description=_clean_str(row.get("description")),
                description_format=description_format,
                company_industry=_clean_str(row.get("company_industry")),
                company_url=_clean_str(row.get("company_url")),
                company_url_direct=_clean_str(row.get("company_url_direct")),
                company_logo=_clean_str(row.get("company_logo")),
                company_addresses=_clean_str(row.get("company_addresses")),
                company_num_employees=_clean_str(row.get("company_num_employees")),
                company_revenue=_clean_str(row.get("company_revenue")),
                company_description=_clean_str(row.get("company_description")),
                company_rating=_clean_float(row.get("company_rating")),
                company_reviews_count=_clean_int(row.get("company_reviews_count")),
                extra_fields=extra_fields,
            )
        )

    return (normalized, columns_returned, extra_columns)
