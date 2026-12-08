from __future__ import annotations

import re

from .betis_academy import is_during_betis_training
from .time_utils import BUSINESS_TIME_ZONE


def annotate_match_revenue(payload: dict, *, match_fee_amount: float) -> dict:
    fee = round(float(match_fee_amount), 2)
    minimum_people = (payload.get("analysis") or {}).get("minimum_unique_people", 0)
    for day in payload.get("items") or []:
        for window in day.get("windows") or []:
            scheduled = window.get("window_type") == "scheduled"
            if not scheduled and is_during_betis_training(window.get("starts_at"), window.get("ends_at")):
                window["within_academy_training"] = True
            academy = window.get("category") == "academy" or re.search(
                r"academia|curso", window.get("tournament") or "", re.IGNORECASE
            )
            has_evidence = (
                window.get("window_status") == "scheduled_with_evidence"
                and (window.get("max_unique_people") or 0) >= minimum_people
            )
            window["fee_amount"] = fee if scheduled and has_evidence and not academy else 0.0
    payload["revenue_policy"] = {
        "match_fee_amount": fee,
        "time_zone": BUSINESS_TIME_ZONE.key if hasattr(BUSINESS_TIME_ZONE, "key") else "America/Mexico_City",
    }
    return payload
