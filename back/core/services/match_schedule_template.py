from __future__ import annotations

from datetime import time

from django.db import transaction

from core.models import Site, SiteMatchScheduleBlock


MATCH_SCHEDULE_DAY_START_MINUTE = 8 * 60
MATCH_SCHEDULE_DAY_END_MINUTE = 24 * 60
MATCH_SCHEDULE_CATEGORIES = frozenset({"academy", "registered"})

# Plantilla inicial de la sede actual. Cada sede obtiene su propia copia al
# guardar por primera vez; después de eso no comparte filas con otra sede.
DEFAULT_MATCH_WEEKLY_SCHEDULE = {
    0: (
        ("20:00", 50, "Femenil"),
        ("20:50", 50, "Femenil"),
        ("21:40", 50, "Femenil"),
        ("22:30", 50, "Nocturno"),
    ),
    1: (
        ("20:00", 50, "Premier"),
        ("20:50", 50, "Premier"),
        ("21:40", 50, "Femenil"),
        ("22:30", 50, "Nocturno"),
    ),
    2: (
        ("20:00", 50, "Premier"),
        ("20:50", 50, "Premier"),
        ("21:40", 50, "Nocturno"),
        ("22:30", 50, "Nocturno"),
    ),
    3: (
        ("20:00", 50, "Premier"),
        ("20:50", 50, "Premier"),
        ("21:40", 50, "Nocturno"),
        ("22:30", 50, "Nocturno"),
    ),
    4: (
        ("19:40", 50, "Brasileña"),
        ("20:30", 50, "Brasileña"),
        ("21:20", 50, "Brasileña"),
        ("22:10", 50, "Brasileña"),
        ("23:00", 50, "Brasileña"),
    ),
    5: (
        ("08:00", 60, "Renta"),
        ("09:00", 50, "Española"),
        ("09:50", 50, "Española"),
        ("10:40", 50, "Española"),
        ("11:30", 50, "Española"),
        ("12:20", 50, "Española"),
        ("13:10", 50, "Española"),
        ("14:00", 60, "Horario disponible"),
        ("15:00", 50, "Europa"),
        ("15:50", 50, "Europa"),
        ("16:40", 50, "Europa"),
        ("17:30", 50, "Europa"),
        ("18:20", 50, "Europa"),
        ("19:10", 50, "Europa"),
        ("20:00", 50, "Europa"),
        ("20:50", 50, "Europa"),
        ("21:40", 50, "Europa"),
    ),
    6: (
        ("08:00", 60, "Renta"),
        ("09:00", 60, "Renta"),
        ("10:00", 60, "Renta"),
        ("11:00", 60, "Renta"),
        ("12:00", 60, "Renta"),
        ("13:00", 60, "Renta"),
        ("14:00", 60, "Horario disponible"),
        ("15:00", 50, "UEFA"),
        ("15:50", 50, "UEFA"),
        ("16:40", 50, "UEFA"),
        ("17:30", 50, "UEFA"),
        ("18:20", 50, "UEFA"),
        ("19:10", 50, "UEFA"),
        ("20:00", 50, "UEFA"),
        ("20:50", 50, "UEFA"),
        ("21:40", 50, "UEFA"),
    ),
}


def _clock_minute(value: object) -> int:
    normalized = str(value or "").strip()
    parts = normalized.split(":")
    if len(parts) != 2:
        raise ValueError(f"Hora de plantilla no válida: {normalized}.")
    try:
        hours, minutes = (int(part) for part in parts)
    except ValueError as exc:
        raise ValueError(f"Hora de plantilla no válida: {normalized}.") from exc
    if hours < 0 or hours > 23 or minutes < 0 or minutes > 59:
        raise ValueError(f"Hora de plantilla no válida: {normalized}.")
    return hours * 60 + minutes


def _clock_text(minutes: int) -> str:
    if minutes == MATCH_SCHEDULE_DAY_END_MINUTE:
        return "24:00"
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def default_match_schedule_items() -> list[dict]:
    items: list[dict] = []
    for weekday, slots in DEFAULT_MATCH_WEEKLY_SCHEDULE.items():
        for index, (starts_at, duration, label) in enumerate(slots, start=1):
            start_minute = _clock_minute(starts_at)
            items.append(
                {
                    "id": -((weekday + 1) * 1_000 + index),
                    "weekday": weekday,
                    "starts_at": starts_at,
                    "ends_at": _clock_text(start_minute + duration),
                    "duration_minutes": duration,
                    "category": "registered",
                    "label": label,
                }
            )
    return items


def normalize_match_schedule_items(items: object) -> list[dict]:
    if not isinstance(items, list) or not items:
        raise ValueError("La plantilla necesita al menos un horario.")

    normalized: list[dict] = []
    for raw in items:
        if not isinstance(raw, dict):
            raise ValueError("Cada horario debe ser un objeto.")
        try:
            weekday = int(raw.get("weekday"))
        except (TypeError, ValueError) as exc:
            raise ValueError("Cada horario necesita un día de la semana.") from exc
        if weekday < 0 or weekday > 6:
            raise ValueError("El día de la semana debe estar entre lunes y domingo.")

        start_minute = _clock_minute(raw.get("starts_at"))
        try:
            duration = int(raw.get("duration_minutes") or 50)
        except (TypeError, ValueError) as exc:
            raise ValueError("La duración de cada horario debe ser un número.") from exc
        if start_minute < MATCH_SCHEDULE_DAY_START_MINUTE:
            raise ValueError("Los horarios no pueden iniciar antes de las 08:00.")
        if duration < 30 or duration > 180:
            raise ValueError("Cada bloque debe durar entre 30 y 180 minutos.")
        if start_minute + duration > MATCH_SCHEDULE_DAY_END_MINUTE:
            raise ValueError("Los horarios no pueden terminar después de las 24:00.")

        category = str(raw.get("category") or "registered").strip().lower()
        if category not in MATCH_SCHEDULE_CATEGORIES:
            raise ValueError("La categoría debe ser academia o partido registrado.")
        label = " ".join(str(raw.get("label") or "").split())[:120]
        if not label:
            label = "Academia" if category == "academy" else "Partido registrado"
        normalized.append(
            {
                "weekday": weekday,
                "starts_at": _clock_text(start_minute),
                "ends_at": _clock_text(start_minute + duration),
                "duration_minutes": duration,
                "category": category,
                "label": label,
            }
        )

    normalized.sort(key=lambda item: (item["weekday"], item["starts_at"]))
    previous_by_day: dict[int, dict] = {}
    for item in normalized:
        previous = previous_by_day.get(item["weekday"])
        start_minute = _clock_minute(item["starts_at"])
        if previous:
            previous_end = _clock_minute(previous["starts_at"]) + int(
                previous["duration_minutes"]
            )
            if start_minute < previous_end:
                raise ValueError("La plantilla contiene horarios traslapados en el mismo día.")
        previous_by_day[item["weekday"]] = item
    return normalized


def site_match_schedule_template_payload(site: Site) -> dict:
    rows = list(site.match_schedule_blocks.all())
    customized = bool(rows)
    if customized:
        items = [
            {
                "id": row.id,
                "weekday": row.weekday,
                "starts_at": row.starts_at.strftime("%H:%M"),
                "ends_at": _clock_text(
                    row.starts_at.hour * 60
                    + row.starts_at.minute
                    + row.duration_minutes
                ),
                "duration_minutes": row.duration_minutes,
                "category": row.category,
                "label": row.label,
            }
            for row in rows
        ]
        updated_at = max(row.updated_at for row in rows).isoformat()
    else:
        items = default_match_schedule_items()
        updated_at = ""
    return {
        "site_id": site.id,
        "site_name": site.name,
        "items": items,
        "customized": customized,
        "day_start": "08:00",
        "day_end": "24:00",
        "updated_at": updated_at,
    }


@transaction.atomic
def replace_site_match_schedule_template(site: Site, items: object) -> dict:
    normalized = normalize_match_schedule_items(items)
    SiteMatchScheduleBlock.objects.filter(site=site).delete()
    SiteMatchScheduleBlock.objects.bulk_create(
        [
            SiteMatchScheduleBlock(
                site=site,
                weekday=item["weekday"],
                starts_at=time.fromisoformat(item["starts_at"]),
                duration_minutes=item["duration_minutes"],
                category=item["category"],
                label=item["label"],
            )
            for item in normalized
        ]
    )
    return site_match_schedule_template_payload(site)
