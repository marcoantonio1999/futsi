"""Local, access-key protected review of the two Betis pilot days."""
from __future__ import annotations

import json
import os
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import RLock

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse


def unassigned_comparison_router(data_dir: Path) -> APIRouter:
    router = APIRouter(prefix="/revision-desconocidos-b", include_in_schema=False)
    folder = data_dir / "betis-academy" / "comparacion-b-20261124-26"
    lock = RLock()
    headers = {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": (
            "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; "
            "script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
        ),
    }
    decisions_path = folder / "decisiones.json"

    def authorize(access: str) -> None:
        try:
            key = (folder / "access.txt").read_text(encoding="ascii").strip()
        except OSError:
            key = ""
        if not key or not access.isascii() or not secrets.compare_digest(access, key):
            raise HTTPException(404)

    def read_decisions() -> dict:
        try:
            return json.loads(decisions_path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}

    @router.get("/{access}")
    def page(access: str):
        authorize(access)
        return FileResponse(folder / "Revision.html", headers=headers)

    @router.get("/{access}/grupos")
    def groups_page(access: str):
        authorize(access)
        return FileResponse(folder / "Grupos.html", headers=headers)

    @router.get("/{access}/edad")
    def age_page(access: str):
        authorize(access)
        return FileResponse(folder / "Edad.html", headers=headers)

    @router.get("/{access}/edad/candidatos")
    def age_candidates(access: str):
        authorize(access)
        return FileResponse(folder / "edades-candidatos.json", media_type="application/json", headers=headers)

    @router.get("/{access}/edad/fotos/{photo}")
    def age_photo(access: str, photo: str):
        authorize(access)
        if not re.fullmatch(r"(?:24|26)-G[0-9]+-[1-3]\.jpg", photo):
            raise HTTPException(404)
        image = folder / "edades-fotos" / photo
        if not image.is_file():
            raise HTTPException(404)
        return FileResponse(image, media_type="image/jpeg", headers=headers)

    @router.get("/{access}/decisiones")
    def get_decisions(access: str):
        authorize(access)
        with lock:
            return JSONResponse(read_decisions(), headers=headers)

    @router.post("/{access}/decisiones")
    def save_decision(access: str, body: dict):
        authorize(access)
        pair, value = body.get("pair"), body.get("value")
        if not isinstance(pair, str):
            raise HTTPException(422, "Decisión inválida.")
        if pair.startswith("edad:"):
            allowed = ("minor", "adult", "uncertain", "pending")
            manifest = folder / "edades-candidatos.json"
            key = pair.removeprefix("edad:")
        else:
            allowed = ("same", "different", "pending")
            manifest = folder / "pares.json"
            key = pair
        if value not in allowed:
            raise HTTPException(422, "Decisión inválida.")
        if key not in json.loads(manifest.read_text(encoding="utf-8")):
            raise HTTPException(404, "La comparación ya no está disponible.")

        with lock:
            decisions = read_decisions()
            if value == "pending":
                decisions.pop(pair, None)
            else:
                decisions[pair] = {"value": value, "saved_at": datetime.now(timezone.utc).isoformat()}
            with NamedTemporaryFile(dir=folder, mode="w", encoding="utf-8", delete=False) as temporary:
                json.dump(decisions, temporary, ensure_ascii=False, indent=2)
                staged = Path(temporary.name)
            try:
                os.replace(staged, decisions_path)
            finally:
                staged.unlink(missing_ok=True)
        return JSONResponse({"pair": pair, "value": value}, headers=headers)

    return router
