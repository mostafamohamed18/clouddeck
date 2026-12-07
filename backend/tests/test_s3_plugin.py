"""S3 plugin endpoints, against an in-memory fake S3 client."""

import io

import pytest
from fastapi.testclient import TestClient

from clouddeck.app import create_app
from clouddeck.backends import Backend
from clouddeck.config import load_settings

H = {"x-clouddeck": "1"}


class FakeS3:
    def __init__(self, store):
        self.store = store

    def get_object(self, Bucket, Key):
        data = self.store[(Bucket, Key)]
        return {"Body": io.BytesIO(data), "ContentLength": len(data)}

    def put_object(self, Bucket, Key, Body, ContentType=None):
        self.store[(Bucket, Key)] = Body.read()

    def head_bucket(self, Bucket):
        return {}

    def get_paginator(self, name):
        store = self.store

        class P:
            def paginate(self, Bucket, Prefix):
                yield {"Contents": [{"Key": k} for (b, k) in sorted(store) if b == Bucket and k.startswith(Prefix)]}

        return P()

    def delete_objects(self, Bucket, Delete):
        for o in Delete["Objects"]:
            self.store.pop((Bucket, o["Key"]), None)
        return {}


@pytest.fixture
def s3(monkeypatch, tmp_path):
    store: dict = {}
    monkeypatch.setattr(Backend, "client", lambda self, service, region=None: FakeS3(store))
    monkeypatch.setattr(Backend, "reload", lambda self: None)

    def make(env=None):
        s = load_settings(
            {},
            env={"CLOUDDECK_ENDPOINT": "http://127.0.0.1:1", "CLOUDDECK_STATE_DIR": str(tmp_path), **(env or {})},
            config_file=str(tmp_path / "none.toml"),
        )
        return TestClient(create_app(s), base_url="http://127.0.0.1")

    return make, store


def test_upload_download_delete_prefix(s3):
    make, store = s3
    c = make()
    files = [("files", ("a.txt", b"hello", "text/plain")), ("files", ("sub/b.bin", b"\x00\x01", "application/x"))]
    r = c.post("/api/plugins/s3/upload", data={"bucket": "bk", "prefix": "docs"}, files=files, headers=H)
    assert r.status_code == 200, r.text
    assert r.json()["uploaded"] == ["docs/a.txt", "docs/sub/b.bin"]

    r = c.get("/api/plugins/s3/download", params={"bucket": "bk", "key": "docs/a.txt"})
    assert r.content == b"hello"
    assert "attachment" in r.headers["content-disposition"]
    assert r.headers["content-type"] == "application/octet-stream"

    # prefix must be a folder; empty prefix needs the explicit emptyBucket flag
    assert (
        c.post("/api/plugins/s3/delete-prefix", json={"bucket": "bk", "prefix": "docs"}, headers=H).status_code == 400
    )
    assert c.post("/api/plugins/s3/delete-prefix", json={"bucket": "bk", "prefix": ""}, headers=H).status_code == 400
    r = c.post("/api/plugins/s3/delete-prefix", json={"bucket": "bk", "prefix": "docs/sub/"}, headers=H)
    assert r.json()["deleted"] == 1 and list(store) == [("bk", "docs/a.txt")]


def test_upload_rejects_traversal_csrf_and_read_only(s3):
    make, store = s3
    c = make()
    bad = [("files", ("../x", b"1", "text/plain"))]
    assert c.post("/api/plugins/s3/upload", data={"bucket": "bk"}, files=bad, headers=H).status_code == 400
    ok = [("files", ("x", b"1", "text/plain"))]
    assert c.post("/api/plugins/s3/upload", data={"bucket": "bk"}, files=ok).status_code == 403  # no CSRF header
    ro = make({"CLOUDDECK_READ_ONLY": "true"})
    assert ro.post("/api/plugins/s3/upload", data={"bucket": "bk"}, files=ok, headers=H).status_code == 403
    assert not store


def test_lambda_zip_roundtrip_and_traversal(s3):
    import base64 as b64

    from clouddeck.plugins.lambda_ import files_from_zip

    make, _ = s3
    c = make()
    r = c.post("/api/plugins/lambda/zip", json={"files": [{"path": "index.py", "text": "x = 1\n"}]}, headers=H)
    assert r.status_code == 200, r.text
    files = files_from_zip(b64.b64decode(r.json()["zip"]["$base64"]))
    assert files == [{"path": "index.py", "size": 6, "text": "x = 1\n"}]
    bad = c.post("/api/plugins/lambda/zip", json={"files": [{"path": "../x", "text": ""}]}, headers=H)
    assert bad.status_code == 400
