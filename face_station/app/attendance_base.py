"""Small, read-only attendance directory; never reads crop files or vectors."""

from __future__ import annotations

import json
import re
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .store import LocalStore


def attendance_month_bounds(month: str, months: int = 1) -> tuple[date, date]:
    """Calendar month, or six calendar months ending in the selected month."""
    if months not in (1, 6) or not re.fullmatch(r"\d{4}-\d{2}", month):
        raise ValueError("Selecciona un mes válido y un periodo de uno o seis meses.")
    try:
        last = datetime.strptime(month, "%Y-%m").date().replace(day=1)
        month_index = last.year * 12 + last.month - 1
        start_year, start_month = divmod(month_index - months + 1, 12)
        end_year, end_month = divmod(month_index + 1, 12)
        return date(start_year, start_month + 1, 1), date(end_year, end_month + 1, 1)
    except ValueError as exc:
        raise ValueError("El periodo de asistencia no es válido.") from exc


def attendance_base(
    store: LocalStore,
    month: str,
    *,
    months: int = 1,
    query: str = "",
    order: str = "attendance",
    offset: int = 0,
    limit: int = 50,
) -> dict:
    start, end = attendance_month_bounds(month, months)
    orders = {
        "attendance": "attendance_days desc,last_date desc,name collate nocase,subject_key",
        "recent": "last_date desc,attendance_days desc,name collate nocase,subject_key",
        "name": "name collate nocase,subject_key",
    }
    if order not in orders:
        raise ValueError("Orden de asistencia no válido.")
    safe_offset = max(0, int(offset))
    safe_limit = min(100, max(1, int(limit)))
    normalized = " ".join(str(query or "").split()).lower()[:100]
    search = "%" + normalized.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    # All summaries and the bounded page use the same SQLite statement/snapshot.
    # Presence records are tiny and indexed by date. Do not join face_crops or
    # read paths/embeddings to render this directory.
    sql = f"""
        with attendees as (
            select presence.subject_key,subject.temporary_name as name,
                   subject.status,count(distinct presence.presence_date) as attendance_days,
                   min(presence.presence_date) as first_date,
                   max(presence.presence_date) as last_date,
                   coalesce(sum(presence.detection_count),0) as detection_count
            from daily_presence presence
            join unknown_subjects subject on subject.subject_id=presence.subject_key
            where presence.subject_kind='unknown'
              and presence.presence_date>=? and presence.presence_date<?
              and subject.status in ('candidate','consolidated')
              and coalesce(subject.linked_person_key,'')=''
              and coalesce(subject.merged_into,'')=''
              and (?='' or lower(subject.temporary_name) like ? escape '\\')
            group by presence.subject_key
        )
        select (select count(*) from attendees) as total,
               (select coalesce(sum(attendance_days),0) from attendees) as attendance_days,
               (select json_group_array(json_object(
                   'subject_key',subject_key,'name',name,'status',status,
                   'attendance_days',attendance_days,'first_date',first_date,
                   'last_date',last_date,'detection_count',detection_count
               )) from (
                   select * from attendees order by {orders[order]} limit ? offset ?
               )) as items_json
    """
    with store.read_connection() as db:
        row = db.execute(sql, (start.isoformat(), end.isoformat(), normalized, search, safe_limit, safe_offset)).fetchone()
    return {
        "month": month,
        "months": months,
        "start_date": start.isoformat(),
        "end_date": (end - timedelta(days=1)).isoformat(),
        "items": json.loads(row["items_json"] or "[]"),
        "total": int(row["total"]),
        "summary": {"people": int(row["total"]), "attendance_days": int(row["attendance_days"])},
        "offset": safe_offset,
        "limit": safe_limit,
    }
