"""Registration coverage based on distinct academy attendance dates."""

from collections import defaultdict
from datetime import date, timedelta

from .betis_academy import _sightings, betis_schedule


def registration_coverage(store, first: date, today: date) -> dict:
    """Use the current student links and age reviews for the entire period."""
    blocks = {weekday: row["blocks"] for row in betis_schedule() for weekday in row["weekdays"]}
    slots = []
    day = first
    while day <= today:
        slots.extend((day.isoformat(), block["starts_at"], block["ends_at"])
                     for block in blocks.get(day.weekday(), ()))
        day += timedelta(days=1)

    by_month = defaultdict(lambda: defaultdict(set))
    if slots:
        with store.read_connection() as db:
            for row in _sightings(db, slots, photos=False):
                registered = row["person_key"] is not None
                if registered or row["age_group"] == "minor":
                    attended_on = row["day"]
                    identity = (registered, row["key"])
                    by_month[attended_on[:7]][identity].add(attended_on)

    months = {}
    cumulative = set()
    month = first.replace(day=1)
    current_month = today.replace(day=1)
    while month <= current_month:
        key = month.strftime("%Y-%m")
        seen = by_month[key]
        frequent = {identity for identity, days in seen.items() if len(days) >= 4}
        cumulative.update(frequent)
        months[key] = {
            "regular": {
                "registered": sum(registered for registered, _ in frequent),
                "total": len(frequent),
            },
            "trial": len(seen) - len(frequent),
            "cumulative": {
                "registered": sum(registered for registered, _ in cumulative),
                "total": len(cumulative),
            },
        }
        month = (month.replace(day=28) + timedelta(days=4)).replace(day=1)
    return {"months": months}
