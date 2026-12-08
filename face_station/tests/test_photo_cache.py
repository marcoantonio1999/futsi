from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import requests
from PIL import Image

from face_station.app import photo_cache
from face_station.app.futsi_client import FutsiClient
from face_station.app.store import LocalStore


def test_portrait_download_is_independent_of_vectors_and_reuses_local_file(tmp_path, monkeypatch):
    store = LocalStore(tmp_path)
    with store.connection() as db:
        db.execute("INSERT INTO people(person_key,person_type,remote_id,name,photo_url,reference_version,embedding,updated_at) VALUES ('player:1','player',1,'Persona','/photo/','v1',?,'2026-11-18')", (b'original-vector',))
    downloads = []

    def download(person, directory):
        downloads.append(person['person_key'])
        path = directory / 'portrait.jpg'
        Image.new('RGB', (20, 20)).save(path)
        return path

    client = SimpleNamespace(download_reference=download, session=Mock())
    monkeypatch.setattr(photo_cache, 'FutsiClient', lambda *args: client)
    config = SimpleNamespace(api_url='https://example.invalid', station_token='test', reference_proxy_url='')
    assert photo_cache.cache_portraits(store, config)['saved'] == 1
    assert photo_cache.cache_portraits(store, config)['saved'] == 0
    assert downloads == ['player:1']
    with store.connection() as db:
        row = db.execute('SELECT photo_path,embedding FROM people').fetchone()
        assert Path(row['photo_path']).is_file()
        assert row['embedding'] == b'original-vector'


def test_changed_version_during_download_cannot_publish_stale_photo(tmp_path, monkeypatch):
    store = LocalStore(tmp_path)
    with store.connection() as db:
        db.execute("INSERT INTO people(person_key,person_type,remote_id,name,photo_url,reference_version,updated_at) VALUES ('player:2','player',2,'Persona','/photo/','v1','2026-11-18')")

    def download(person, directory):
        with store.connection() as db:
            db.execute("UPDATE people SET reference_version='v2'")
        path = directory / 'portrait.jpg'
        Image.new('RGB', (20, 20)).save(path)
        return path

    monkeypatch.setattr(photo_cache, 'FutsiClient', lambda *args: SimpleNamespace(download_reference=download, session=Mock()))
    config = SimpleNamespace(api_url='https://example.invalid', station_token='test', reference_proxy_url='')
    assert photo_cache.cache_portraits(store, config)['saved'] == 0
    with store.connection() as db:
        assert db.execute('SELECT photo_path FROM people').fetchone()[0] == ''


def test_media_portrait_falls_back_to_authenticated_api_only_after_proxy_404(tmp_path):
    client = FutsiClient('https://example.invalid', 'test', 'https://proxy.invalid')
    response = requests.Response()
    response.status_code = 404
    response.url = 'https://proxy.invalid'
    client.session.post = Mock(return_value=response)
    client._request = Mock(return_value=SimpleNamespace(content=b'portrait'))
    path = client.download_reference({'person_key': 'player:1', 'photo_url': '/photo/'}, tmp_path)
    assert path.read_bytes() == b'portrait'
    client._request.assert_called_once_with('GET', '/photo/')


def test_proxy_authorization_failure_does_not_fall_back(tmp_path):
    import pytest
    client = FutsiClient('https://example.invalid', 'test', 'https://proxy.invalid')
    response = requests.Response()
    response.status_code = 403
    client.session.post = Mock(return_value=response)
    client._request = Mock()
    with pytest.raises(requests.HTTPError):
        client.download_reference({'person_key': 'player:1', 'photo_url': '/photo/'}, tmp_path)
    client._request.assert_not_called()


def test_r2_portrait_uses_authenticated_api_without_storage_proxy(tmp_path):
    client = FutsiClient('https://example.invalid', 'test', 'https://proxy.invalid')
    client.session.post = Mock()
    client._request = Mock(return_value=SimpleNamespace(content=b'portrait'))
    client.download_reference({'person_key': 'player:1', 'photo_url': '/photo/', 'reference_version': '2026-11-18:r2://private/portrait'}, tmp_path)
    client.session.post.assert_not_called()
    client._request.assert_called_once_with('GET', '/photo/')


def test_prepared_portrait_is_reused_without_network(tmp_path):
    photo = tmp_path / 'portraits' / 'saved.jpg'
    photo.parent.mkdir()
    photo.write_bytes(b'portrait')
    client = FutsiClient('https://example.invalid', 'test', 'https://proxy.invalid')
    client.session.post = Mock()
    client._request = Mock()
    result = client.download_reference({'person_key': 'player:1', 'photo_path': str(photo), 'photo_url': '/photo/'}, tmp_path)
    assert result == photo.resolve()
    client.session.post.assert_not_called()
    client._request.assert_not_called()
