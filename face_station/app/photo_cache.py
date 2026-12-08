"""Local portrait files for the UI, independent of recognition embeddings."""
from __future__ import annotations

import hashlib
import logging
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

from .futsi_client import FutsiClient

LOGGER = logging.getLogger("futsi.face_station")
_retry_after: dict[tuple[str, str], float] = {}


def cache_portraits(store, config, *, limit: int | None = None, workers: int = 4) -> dict:
    if not config.station_token:
        return {"saved": 0, "failed": 0, "pending": 0}
    with store.read_connection() as db:
        rows = [dict(row) for row in db.execute(
            "SELECT person_key,person_type,remote_id,photo_url,photo_path,reference_version "
            "FROM people WHERE active=1 AND photo_url<>'' ORDER BY person_key"
        )]
    pending = [r for r in rows if not r['photo_path'] or not Path(r['photo_path']).is_file()]
    available = [r for r in pending if _retry_after.get((r['person_key'], r['reference_version']), 0) <= time.monotonic()]
    selected = available if limit is None else available[:limit]

    def download(person):
        # Version-specific targets prevent an older concurrent download from
        # replacing a newer portrait. Database updates also check the version.
        version = hashlib.sha256((person['person_key'] + '\0' + person['reference_version'] + '\0' + person['photo_url']).encode()).hexdigest()
        directory = store.references_dir / 'portraits' / version
        client = FutsiClient(config.api_url, config.station_token, config.reference_proxy_url)
        try:
            directory.mkdir(parents=True, exist_ok=True)
            # Reuse a completed file after a crash between download and commit.
            files = list(directory.glob('*.jpg'))
            path = files[0] if files else client.download_reference(person, directory)
            try:
                with Image.open(path) as image:
                    image.verify()
            except Exception:
                path.unlink(missing_ok=True)
                raise
            with store.connection() as db:
                result = db.execute(
                    "UPDATE people SET photo_path=? WHERE person_key=? AND active=1 "
                    "AND reference_version=? AND photo_url=? AND photo_path=?",
                    (str(path), person['person_key'], person['reference_version'], person['photo_url'], person['photo_path']),
                )
                return result.rowcount
        finally:
            client.session.close()

    saved, failed = 0, 0
    with ThreadPoolExecutor(max_workers=workers, thread_name_prefix='futsi-portraits') as pool:
        futures = {pool.submit(download, row): row for row in selected}
        for future in as_completed(futures):
            try:
                saved += future.result()
            except Exception as exc:
                failed += 1
                row = futures[future]
                _retry_after[(row['person_key'], row['reference_version'])] = time.monotonic() + 3600
                # Do not log signed URLs, credentials, or HTTP exception bodies.
                LOGGER.warning('Foto local pendiente %s: %s', futures[future]['person_key'], type(exc).__name__)
    return {"saved": saved, "failed": failed, "pending": len(pending) - saved}


def run_portrait_cache(runtime) -> None:
    while not runtime._stop.is_set():
        try:
            result = cache_portraits(runtime.store, runtime.config_manager.config, limit=80)
            if result['saved']:
                LOGGER.info('Fotos locales: %s', result)
        except Exception as exc:
            LOGGER.warning('Cache de fotos pendiente: %s', type(exc).__name__)
        runtime._stop.wait(60)
