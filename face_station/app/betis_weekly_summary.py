"""Persist closed Betis days and publish small weekly UI summaries."""

import argparse
import json
import os
import sqlite3
import tempfile
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path

from .betis_academy import betis_days_report, betis_schedule
from .betis_registration import registration_coverage
from .nocturno_summary import ReadOnlyStation
from .time_utils import BUSINESS_TIME_ZONE


def publish_week(path: Path, payload: str):
    fd, temp = tempfile.mkstemp(prefix=".weekly-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            file.write(payload)
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def migrate_weekly_rows(db):
    legacy = db.execute("""
        select 1 from sqlite_master where type='table' and name='betis_weekly_summary'
    """).fetchone()
    if not legacy or db.execute("select 1 from betis_daily_summary limit 1").fetchone():
        return
    with db:
        for calculated, payload in db.execute("select calculated_at,summary_json from betis_weekly_summary"):
            db.executemany("""
                insert or ignore into betis_daily_summary (day,calculated_at,summary_json) values (?,?,?)
            """, [(day["day"], calculated, json.dumps(day)) for day in json.loads(payload)["days"]])


def awaiting_crops(source, days):
    blocks = {weekday: row["blocks"] for row in betis_schedule() for weekday in row["weekdays"]}
    waiting = set()
    with source.read_connection() as db:
        for day in days:
            for block in blocks.get(day.weekday(), ()):
                if db.execute("""
                    select 1 from crop_processing_queue
                    where status in ('pending','processing') and captured_at>=? and captured_at<? limit 1
                """, (f"{day}T{block['starts_at']}", f"{day}T{block['ends_at']}")).fetchone():
                    waiting.add(day)
                    break
    return waiting


def first_academy_evidence(source):
    with source.read_connection() as db:
        earliest = db.execute("""
            select min(day) from (
                select min(capture_date) as day from crop_processing_stats
                union all select min(evidence_date) from daily_detection_stats
                union all select min(analysis_date) from match_analysis_days
            )
        """).fetchone()[0]
    return date.fromisoformat(earliest) if earliest else None


def refresh_registration(data: Path, output: Path) -> bool:
    source = ReadOnlyStation(data)
    today = datetime.now(BUSINESS_TIME_ZONE).date()
    try:
        first = first_academy_evidence(source)
        payload = registration_coverage(source, first or today, today)
        output.parent.mkdir(parents=True, exist_ok=True)
        publish_week(output, json.dumps(payload, separators=(",", ":")))
        return True
    except (OSError, sqlite3.Error) as error:
        print(f"Betis: no se pudo actualizar la cobertura de registros: {error}", flush=True)
        return False


def refresh_weeks(data: Path, output: Path) -> bool:
    source = ReadOnlyStation(data)
    now = datetime.now(BUSINESS_TIME_ZONE)
    today = now.date()
    current_monday = today - timedelta(days=today.weekday())
    first = first_academy_evidence(source)
    if not first:
        return True

    first_monday = first - timedelta(days=first.weekday())
    output.mkdir(parents=True, exist_ok=True)
    cache = data / "betis-academy" / "weekly-summary.sqlite3"
    success = True
    with closing(sqlite3.connect(cache, timeout=10)) as db:
        db.execute("""
            create table if not exists betis_daily_summary (
                day text primary key,
                calculated_at text not null,
                summary_json text not null
            )
        """)
        migrate_weekly_rows(db)
        week = current_monday
        while week >= first_monday:
            workweek = [week + timedelta(days=offset) for offset in range(5)]
            days = [day for day in workweek if day < today]
            path = output / f"{week}.json"
            saved = {
                day: (calculated, json.loads(payload)) for day, calculated, payload in db.execute("""
                    select day,calculated_at,summary_json from betis_daily_summary
                    where day>=? and day<=?
                """, (week.isoformat(), (week + timedelta(days=4)).isoformat()))
            }
            max_age = timedelta(hours=1 if (current_monday - week).days <= 14 else 24)
            dirty = [
                day for day in days
                if day.isoformat() not in saved or now - datetime.fromisoformat(saved[day.isoformat()][0]) >= max_age
            ]
            try:
                waiting = awaiting_crops(source, dirty) if dirty else set()
                ready = [day for day in dirty if day not in waiting]
                if ready:
                    rows = betis_days_report(source, ready)["days"]
                    calculated = datetime.now(BUSINESS_TIME_ZONE).isoformat()
                    with db:
                        db.executemany("""
                            insert into betis_daily_summary (day,calculated_at,summary_json) values (?,?,?)
                            on conflict(day) do update set
                                calculated_at=excluded.calculated_at, summary_json=excluded.summary_json
                        """, [(day["day"], calculated, json.dumps(day)) for day in rows])
                    saved.update({day["day"]: (calculated, day) for day in rows})
                    print(f"Betis: {len(rows)} días guardados para la semana del {week}", flush=True)
                rows = [saved[day.isoformat()][1] for day in days if day.isoformat() in saved]
                payload = json.dumps({"days": rows}, separators=(",", ":"))
                if not path.is_file() or path.read_text(encoding="utf-8") != payload:
                    publish_week(path, payload)
            except (OSError, sqlite3.Error) as error:
                success = False
                print(f"Betis: no se pudo actualizar {week}: {error}", flush=True)
            week -= timedelta(days=7)
    return success


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    data = args.data_dir.resolve()
    output = args.output.resolve()
    weekly_ok = refresh_weeks(data, output)
    registration_ok = refresh_registration(data, output.parent / "registration.json")
    return 0 if weekly_ok and registration_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
