from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime

from .time_utils import business_time


MATCH_EXPECTED_HOURS_STATE_KEY = "match_expected_hours"
CLOCK_PATTERN = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]")


@dataclass(frozen=True)
class MatchExpectedHours:
    starts_at: str = "07:00"
    ends_at: str = "19:00"

    def __post_init__(self) -> None:
        if not all(isinstance(value, str) and CLOCK_PATTERN.fullmatch(value) for value in (self.starts_at, self.ends_at)):
            raise ValueError("Ingresa las dos horas en formato HH:MM, usando la hora de la sede.")
        if self.starts_at == self.ends_at:
            raise ValueError("La hora de inicio y la de cierre deben ser distintas.")

    def includes(self, timestamp: str | None) -> bool:
        try:
            time_at_site = business_time(datetime.fromisoformat(str(timestamp).replace("Z", "+00:00"))).strftime("%H:%M")
        except (ValueError, OverflowError):
            return False
        if self.starts_at < self.ends_at:
            return self.starts_at <= time_at_site < self.ends_at
        return time_at_site >= self.starts_at or time_at_site < self.ends_at

    def as_dict(self) -> dict[str, str]:
        return {"starts_at": self.starts_at, "ends_at": self.ends_at, "time_zone": "America/Mexico_City"}
