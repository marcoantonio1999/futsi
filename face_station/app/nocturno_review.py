from __future__ import annotations

import json
import os
import re
import tempfile
import unicodedata
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote, urlsplit

import requests
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .time_utils import BUSINESS_TIME_ZONE as LOCAL_TIME

ROLE_API = "https://futsi.onrender.com/api/public/game-roles/"
ROLE_HOSTS = {"futsi.bpoweracademy.mx", "futsi-web.onrender.com", "futsi.onrender.com"}
MAX_ROLE_BYTES = 128 * 1024
SAVED_ROLE_FILENAME = "jornada-1.json"
SAVED_ROLES_FILENAME = "roles.json"
DETECTION_MARGIN_MINUTES = 25
HISTORICAL_TEAM_ALIASES = {
    "bacachos": "bacachos fc",
    "coquetos fc": "los coquetos",
}


def name_key(value: str) -> str:
    plain = unicodedata.normalize("NFKD", value.casefold())
    return " ".join(
        "".join(c if c.isalnum() else " " for c in plain if not unicodedata.combining(c)).split()
    )


def display_player_name(value: str) -> str:
    return " ".join(unicodedata.normalize("NFC", value).split()).title()


def team_key(value: str) -> str:
    return re.sub(r"\bf c\b", "fc", name_key(value))


def roster_team_key(name: str, roster_keys) -> str:
    key = team_key(name)
    return key if key in roster_keys else HISTORICAL_TEAM_ALIASES.get(key, key)


class ReviewRequest(BaseModel):
    day: date
    starts_at: time
    ends_at: time
    home: str = Field(min_length=1, max_length=160)
    away: str = Field(min_length=1, max_length=160)
    shift_minutes: int = Field(default=0, ge=-60, le=60)


class RoleLink(BaseModel):
    link: str = Field(min_length=1, max_length=400)


def role_token(link: str) -> str:
    try:
        url = urlsplit(link.strip())
    except ValueError as exc:
        raise ValueError("El enlace del rol no es válido.") from exc
    if url.scheme != "https" or url.netloc not in ROLE_HOSTS:
        raise ValueError("Usa el enlace de Compartir rol de Inscripciones B Power.")
    fragment = unquote(url.fragment)
    path = unquote(url.path)
    token = fragment.removeprefix("/rol-de-juego/") if fragment.startswith("/rol-de-juego/") else (
        path.removeprefix("/api/public/game-roles/").rstrip("/") if path.startswith("/api/public/game-roles/") else ""
    )
    if not re.fullmatch(r"[0-9]{1,18}\.[A-Za-z0-9_-]{20,90}", token):
        raise ValueError("Usa el enlace de Compartir rol de la Jornada 1.")
    return token


def normalize_role(payload: dict, *, allow_empty: bool = False) -> dict:
    try:
        tournament = payload["tournament"]
        site = payload["site"]
        starts_on = date.fromisoformat(payload["starts_on"])
        number = payload["number"]
        if type(number) is not int or not 1 <= number <= 60 or "nocturno" not in name_key(tournament).split():
            raise HTTPException(400, "El rol debe corresponder a una jornada del Nocturno.")
        matches = payload["matches"]
        if not isinstance(matches, list) or len(matches) > 60 or (not matches and not allow_empty):
            raise ValueError()
        cleaned = []
        for match in matches:
            day = date.fromisoformat(match["scheduled_on"])
            start = time.fromisoformat(match["starts_at"])
            end = time.fromisoformat(match["ends_at"])
            home = match["home_team__name"].strip()
            away = match["away_team__name"].strip()
            if (
                start.utcoffset() is not None or end.utcoffset() is not None
                or end <= start or not home or not away or team_key(home) == team_key(away)
            ):
                raise ValueError()
            cleaned.append({
                "day": day.isoformat(), "starts_at": start.isoformat(timespec="minutes"),
                "ends_at": end.isoformat(timespec="minutes"), "home": home, "away": away,
                "played": match.get("played") is True,
            })
        return {
            "number": number, "tournament": tournament, "site": site, "starts_on": starts_on.isoformat(),
            "matches": sorted(cleaned, key=lambda row: (row["day"], row["starts_at"], row["home"])),
        }
    except (KeyError, TypeError, ValueError, AttributeError, OverflowError) as exc:
        raise HTTPException(400, "El rol no tiene partidos programados válidos para esa jornada.") from exc


def fetch_role(link: str) -> dict:
    try:
        token = role_token(link)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    try:
        with requests.get(f"{ROLE_API}{token}/", allow_redirects=False, stream=True, timeout=(4, 8)) as response:
            if response.status_code == 404:
                raise HTTPException(404, "Inscripciones B Power no encontró ese enlace.")
            if response.status_code != 200:
                raise HTTPException(502, "Inscripciones B Power no devolvió el rol.")
            content = bytearray()
            for chunk in response.iter_content(8192):
                content.extend(chunk)
                if len(content) > MAX_ROLE_BYTES:
                    raise ValueError()
            payload = json.loads(content)
    except (requests.RequestException, ValueError) as exc:
        raise HTTPException(502, "No se pudo leer el rol de Inscripciones B Power.") from exc
    return normalize_role(payload)


def load_roster(store) -> dict:
    path = store.data_dir / "nocturno-review" / "historical-roster.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise HTTPException(503, "El padrón histórico del Nocturno no está instalado en esta estación.") from exc


def local_timestamp(value: str) -> datetime:
    result = datetime.fromisoformat(value)
    return result.astimezone(LOCAL_TIME) if result.tzinfo else result.replace(tzinfo=LOCAL_TIME)


def compare_match(
    store, request: ReviewRequest, *, counts_only: bool = False, include_evidence: bool = True,
) -> tuple[dict, list[int]]:
    if request.starts_at.tzinfo or request.ends_at.tzinfo:
        raise HTTPException(400, "Indica dos equipos y un horario local válido.")
    shift = timedelta(minutes=request.shift_minutes)
    start = datetime.combine(request.day, request.starts_at, LOCAL_TIME) + shift
    end = datetime.combine(request.day, request.ends_at, LOCAL_TIME) + shift
    if not timedelta(0) < end - start <= timedelta(hours=3):
        raise HTTPException(400, "El inicio y el fin deben definir un partido de hasta tres horas.")
    margin = timedelta(minutes=DETECTION_MARGIN_MINUTES)
    start -= margin
    end += margin

    roster = load_roster(store)
    teams = {team_key(team): {name_key(name): name for name in names} for team, names in roster.items()}
    wanted = {roster_team_key(name, teams): name for name in (request.home, request.away)}
    if len(wanted) != 2:
        raise HTTPException(400, "Indica dos equipos distintos.")
    memberships = defaultdict(set)
    for team, names in teams.items():
        for name in names:
            memberships[name].add(team)
    possible = set().union(*(teams.get(team, {}) for team in wanted))
    roster_names = {name: label for names in teams.values() for name, label in names.items()}
    known_times = defaultdict(set)
    crop_candidates = defaultdict(list)
    unknown_times = defaultdict(set)
    unknown_names = {}
    unknown_queue_crops = defaultdict(list)
    capture_exists = False
    pending = False
    days = (start.date().isoformat(), end.date().isoformat())
    bounds = (start.isoformat(timespec="seconds")[:19], end.isoformat(timespec="seconds")[:19])
    with store.read_connection() as db:
        db.execute("begin")
        people = {}
        roster_matches_by_display = defaultdict(set)
        roster_matches_by_person = {}
        profile_photos = {}
        collaborators = set()
        for row in db.execute("select person_key,person_type,name,name_override,team_name,photo_path from people"):
            if row["person_type"] == "collaborator":
                collaborators.add(row["person_key"])
            if include_evidence and row["photo_path"]:
                profile_photos[row["person_key"]] = row["photo_path"]
            display_name = row["name_override"] or row["name"] or row["person_key"]
            people[row["person_key"]] = (display_name, row["team_name"], set())
            if row["person_type"] != "player":
                continue
            keys = {name_key(value) for value in (row["name"], row["name_override"]) if value}
            historical_teams = set().union(*(memberships.get(key, set()) for key in keys))
            people[row["person_key"]] = (display_name, row["team_name"], historical_teams)
            roster_matches_by_display[name_key(display_name)].update(keys & memberships.keys())
            roster_matches_by_person[row["person_key"]] = keys & possible

        # Use exact normalized names. A unique roster name also unifies explicitly renamed profiles.
        group_by_person = {}
        fixture_names_by_group = defaultdict(set)
        for person, (display_name, _, _) in people.items():
            display_key = name_key(display_name)
            historical_names = roster_matches_by_display.get(display_key, set())
            fixture_names = historical_names & possible
            aliases = fixture_names if len(fixture_names) == 1 else historical_names
            group = next(iter(aliases)) if len(aliases) == 1 else display_key
            group_by_person[person] = group or person
            fixture_names_by_group[group_by_person[person]].update(roster_matches_by_person.get(person, ()))

        roster_identity_by_group = {
            group: next(iter(names)) for group, names in fixture_names_by_group.items() if len(names) == 1
        }
        eligible_groups = {
            group: name for group, name in roster_identity_by_group.items() if len(memberships[name]) == 1
        }

        if counts_only:
            started = start <= datetime.now(LOCAL_TIME)
            eligible = {
                person: eligible_groups[group] for person, group in group_by_person.items()
                if person not in collaborators and group in eligible_groups
            }
            detected = detected_roster_names(db, eligible, bounds) if started and eligible else set()
            return {"teams": [
                {"roster_size": len(teams.get(key, {})),
                 "detected_count": len(detected.intersection(teams.get(key, {}))) if started else None}
                for key in wanted
            ]}, []

        # Capture timestamps are stored in the station's local time, with the offset attached.
        for table, timestamp, kind, key, status, evidence in (
            ("crop_processing_queue", "captured_at", "result_kind", "result_key", "q.status",
             "0 as evidence_selected, q.det_score as quality, '' as evidence_reason"),
            ("face_crops", "seen_at", "subject_kind", "subject_key", "'processed'",
             "q.evidence_selected, q.quality, q.evidence_reason"),
        ):
            for row in db.execute(f"""
                select q.{timestamp} as seen, {status} as state, q.{kind} as kind, q.{key} as identity,
                    u.status as unknown_status, u.temporary_name, u.merged_into, u.linked_person_key,
                    q.id as crop_id, q.crop_path, {evidence}
                from {table} q left join unknown_subjects u
                  on q.{kind}='unknown' and q.{key}=u.subject_id
                where substr(q.{timestamp},1,10) in (?,?)
                  and substr(q.{timestamp},1,19)>=? and substr(q.{timestamp},1,19)<?
            """, (*days, *bounds)):
                capture_exists = True
                if row["state"] in {"pending", "processing", "error"}:
                    pending = True
                if row["state"] != "processed":
                    continue
                seen = local_timestamp(row["seen"])
                crop = None
                if include_evidence and row["crop_path"] and row["evidence_reason"] != "manual_rejected":
                    crop = (bool(row["evidence_selected"]), row["quality"] or 0, row["crop_id"], row["crop_path"])
                person = None
                if row["kind"] == "known":
                    person = row["identity"]
                elif row["kind"] == "unknown" and not row["merged_into"]:
                    if row["unknown_status"] == "linked":
                        person = row["linked_person_key"]
                    elif row["unknown_status"] == "consolidated" and row["identity"]:
                        subject = row["identity"]
                        unknown_times[subject].add(seen)
                        unknown_names[subject] = row["temporary_name"] or f"Desconocido {subject}"
                        if crop and table == "face_crops":
                            crop_candidates[subject].append(crop)
                        elif crop:
                            unknown_queue_crops[subject].append(crop)
                if not person or person in collaborators:
                    continue
                known_times[person].add(seen)
                if crop and table == "face_crops":
                    crop_candidates[person].append(crop)
        if not capture_exists:
            capture_exists = bool(db.execute("""
                select 1 from match_evidence_videos
                where analysis_date in (?,?) and started_at<>'' and finished_at<>''
                  and substr(started_at,1,19)<? and substr(finished_at,1,19)>?
                limit 1
            """, (*days, bounds[1], bounds[0])).fetchone())
        window_ids = [
            row["id"] for row in db.execute("""
                select distinct w.id from match_analysis_windows w
                join match_evidence_window_links l on l.window_id=w.id
                join match_evidence_videos v on v.id=l.evidence_video_id
                where w.analysis_date in (?,?) and w.window_type='unscheduled'
                  and v.evidence_status='retained' and v.started_at<>'' and v.finished_at<>''
                  and substr(v.started_at,1,19)<? and substr(v.finished_at,1,19)>?
            """, (*days, bounds[1], bounds[0]))
        ] if include_evidence else []

    if start > datetime.now(LOCAL_TIME):
        coverage = "future"
    elif pending:
        coverage = "pending"
    elif known_times or unknown_times:
        coverage = "recorded"
    else:
        coverage = "capture_only" if capture_exists else "missing"
    faces_dir = store.faces_dir.resolve()

    def best_crop(candidates, root):
        for _, _, candidate_id, crop_path in sorted(candidates, reverse=True):
            path = Path(crop_path).resolve()
            if path.is_relative_to(root) and path.is_file():
                return candidate_id
        return None

    def detection(name, times, candidates):
        return {
            "name": name, "first": min(times).isoformat(), "last": max(times).isoformat(),
            "crop_id": best_crop(candidates, faces_dir),
        }

    detected_groups = defaultdict(set)
    for person in known_times:
        detected_groups[group_by_person.get(person, person)].add(person)

    entries_by_roster_name = {}
    other_known = []
    ambiguous = set()
    for group, persons in detected_groups.items():
        historical_name = roster_identity_by_group.get(group)
        matched_name = eligible_groups.get(group)
        profiles = [people.get(person, (person, "", set())) for person in sorted(persons)]
        label = roster_names.get(historical_name or group, profiles[0][0])
        entry = detection(
            display_player_name(label),
            set().union(*(known_times[person] for person in persons)),
            (crop for person in persons for crop in crop_candidates[person]),
        )
        photos = {profile_photos[person]: person for person in sorted(persons) if person in profile_photos}
        if len(photos) == 1:
            entry["profile_person_key"] = next(iter(photos.values()))
        if matched_name:
            entries_by_roster_name[matched_name] = entry
            continue
        if historical_name:
            ambiguous.add(historical_name)
        registered_teams = sorted({team for _, team, _ in profiles if team}, key=str.casefold)
        historical_teams = set().union(*(teams for _, _, teams in profiles))
        other_known.append({
            **entry,
            "registered_team": ", ".join(registered_teams),
            "historical_teams": sorted(team for team in roster if team_key(team) in historical_teams),
        })

    results = []
    for key, team in wanted.items():
        names = teams.get(key, {})
        players = [entries_by_roster_name[name] for name in sorted(names.keys() & entries_by_roster_name.keys())]
        results.append({"team": team, "roster_size": len(names), "players": players})
    other_known.sort(key=lambda player: name_key(player["name"]))
    unknowns = []
    if not include_evidence:
        unknowns = [
            {**detection(unknown_names[subject], times, ()), "subject_id": subject}
            for subject, times in unknown_times.items()
        ]
    elif unknown_times:
        spool_dir = store.spool_dir.resolve()
        with store.read_connection() as db:
            for subject, times in sorted(unknown_times.items(), key=lambda item: min(item[1])):
                entry = detection(unknown_names[subject], times, crop_candidates[subject])
                entry["subject_id"] = subject
                if not entry["crop_id"]:
                    entry["queue_crop_id"] = best_crop(unknown_queue_crops[subject], spool_dir)
                if not entry["crop_id"] and not entry["queue_crop_id"]:
                    candidates = db.execute("""
                        select evidence_selected, quality, id, crop_path from face_crops
                        where subject_kind='unknown' and subject_key=? and crop_path<>''
                          and evidence_reason<>'manual_rejected'
                          and (substr(seen_at,1,19)<? or substr(seen_at,1,19)>=?)
                    """, (subject, *bounds))
                    entry["reference_crop_id"] = best_crop(
                        ((bool(selected), quality or 0, crop_id, path) for selected, quality, crop_id, path in candidates),
                        faces_dir,
                    )
                unknowns.append(entry)
    return {
        "starts_at": start.isoformat(), "ends_at": end.isoformat(), "coverage": coverage,
        "detection_margin_minutes": DETECTION_MARGIN_MINUTES,
        "known_count": len(detected_groups), "unknown_count": len(unknowns), "unknowns": unknowns,
        "known_names_normalized": True,
        "teams": results, "ambiguous_count": len(ambiguous),
        "matched_known_count": len(entries_by_roster_name), "other_known": other_known,
    }, window_ids


def detected_roster_names(db, eligible, bounds) -> set[str]:
    placeholders = ",".join("?" for _ in eligible)
    linked = {
        row["subject_id"]: row["linked_person_key"] for row in db.execute(f"""
            select subject_id, linked_person_key from unknown_subjects
            where status='linked' and coalesce(merged_into,'')=''
              and linked_person_key in ({placeholders})
        """, tuple(eligible))
    }
    detected = set()
    for table, timestamp, kind, key, processed in (
        ("crop_processing_queue", "captured_at", "result_kind", "result_key", "and status='processed'"),
        ("face_crops", "seen_at", "subject_kind", "subject_key", ""),
    ):
        for subject_kind, subjects in (("known", eligible), ("unknown", linked)):
            if not subjects:
                continue
            placeholders = ",".join("?" for _ in subjects)
            for row in db.execute(f"""
                select distinct {key} as identity from {table}
                where {kind}=? and {key} in ({placeholders}) {processed}
                  and {timestamp}>=? and {timestamp}<?
            """, (subject_kind, *subjects, *bounds)):
                identity = row["identity"]
                detected.add(eligible[linked[identity]] if subject_kind == "unknown" else eligible[identity])
    return detected


def nocturno_review_router(runtime) -> APIRouter:
    router = APIRouter(prefix="/api/nocturno-review")
    directory = runtime.store.data_dir / "nocturno-review"
    role_path = directory / SAVED_ROLE_FILENAME
    roles_path = directory / SAVED_ROLES_FILENAME

    def save_json(path, data: dict) -> dict:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, temp_name = tempfile.mkstemp(prefix=f".{path.stem}-", suffix=".json", dir=path.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle, ensure_ascii=False)
            os.replace(temp_name, path)
        finally:
            if os.path.exists(temp_name):
                os.unlink(temp_name)
        return data

    def read_json(path):
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return None
        except (OSError, ValueError) as exc:
            raise HTTPException(503, "No se pudo leer el rol guardado.") from exc

    @router.get("/role")
    def saved_role():
        return read_json(role_path)

    @router.get("/roles")
    def saved_roles():
        snapshot = read_json(roles_path)
        legacy = saved_role()
        roles = snapshot["roles"] if snapshot else []
        if legacy and all(role["number"] != legacy.get("number", 1) for role in roles):
            roles.append({**legacy, "number": legacy.get("number", 1)})
        roster_keys = {team_key(team) for team, players in load_roster(runtime.store).items() if players}
        return {
            "roles": sorted(roles, key=lambda role: role["number"]),
            "synced_at": snapshot["synced_at"] if snapshot else None,
            "teams_in_roster": sorted({team for role in roles for match in role["matches"]
                                      for team in (match["home"], match["away"])
                                      if roster_team_key(team, roster_keys) in roster_keys}),
        }

    @router.get("/rounds/{number}/counts")
    def round_counts(number: int):
        role = next((role for role in saved_roles()["roles"] if role["number"] == number), None)
        if role is None:
            raise HTTPException(404, "No se encontró la jornada.")
        return [
            {"match": match, **compare_match(runtime.store, ReviewRequest(**match), counts_only=True)[0]}
            for match in role["matches"]
        ]

    @router.post("/roles/import")
    def import_roles(payload: dict):
        incoming = payload.get("roles")
        if not isinstance(incoming, list) or not 1 <= len(incoming) <= 60:
            raise HTTPException(400, "Envía las jornadas del Nocturno.")
        roles = [normalize_role(role, allow_empty=True) for role in incoming]
        if len({role["number"] for role in roles}) != len(roles):
            raise HTTPException(400, "El rol contiene números de jornada repetidos.")
        if len({(role["tournament"], role["site"]) for role in roles}) != 1:
            raise HTTPException(400, "Las jornadas deben ser del mismo torneo y sede.")
        save_json(roles_path, {
            "roles": roles,
            "synced_at": datetime.now(timezone.utc).isoformat(),
        })
        return saved_roles()

    @router.post("/role")
    def load_role_from_link(payload: RoleLink):
        return save_json(role_path, fetch_role(payload.link))

    @router.post("/import")
    def import_role(payload: dict):
        return save_json(role_path, normalize_role(payload))

    @router.post("/match")
    def match_review(payload: ReviewRequest):
        report, window_ids = compare_match(runtime.store, payload)
        videos = {}
        for window_id in window_ids:
            for item in runtime.match_window_videos(window_id) or []:
                if local_timestamp(item["started_at"]) < local_timestamp(report["ends_at"]) and (
                    local_timestamp(item["finished_at"]) > local_timestamp(report["starts_at"])
                ):
                    videos.setdefault(item["video_id"], dict(item, window_id=window_id))
        report["videos"] = sorted(videos.values(), key=lambda item: item["started_at"])
        return report

    return router
