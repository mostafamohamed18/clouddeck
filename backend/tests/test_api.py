import pytest
from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

from clouddeck.app import create_app
from clouddeck.backends import Backend
from clouddeck.config import load_settings

H = {"x-clouddeck": "1"}


@pytest.fixture
def client(monkeypatch, tmp_path):
    calls = []

    def fake_call(self, service, op, params, region=None, paginate=False, max_items=None):
        calls.append((service, op, params, region))
        if op == "ListFleets":
            raise ClientError(
                {"Error": {"Code": "NotImplemented", "Message": "nope"}, "ResponseMetadata": {"HTTPStatusCode": 501}},
                op,
            )
        if op == "GetQueueUrl":
            raise ClientError(
                {
                    "Error": {"Code": "QueueDoesNotExist", "Message": "missing"},
                    "ResponseMetadata": {"HTTPStatusCode": 400},
                },
                op,
            )
        return {"Buckets": [{"Name": "b1"}], "ResponseMetadata": {}}

    monkeypatch.setattr(Backend, "call", fake_call)
    monkeypatch.setattr(Backend, "reload", lambda self: setattr(self, "creds", None) or None)

    def make(env=None):
        s = load_settings(
            {}, env={"CLOUDDECK_ENDPOINT": "http://127.0.0.1:1", **(env or {})}, config_file=str(tmp_path / "none.toml")
        )
        return TestClient(create_app(s), base_url="http://127.0.0.1"), calls

    return make


def test_invoke_ok_and_region_header(client):
    c, calls = client()
    r = c.post("/api/invoke/s3/ListBuckets", json={}, headers={**H, "x-clouddeck-region": "eu-west-1"})
    assert r.status_code == 200 and r.json()["result"]["Buckets"][0]["Name"] == "b1"
    assert calls[-1][3] == "eu-west-1"


def test_not_supported_maps_to_501_banner(client):
    c, _ = client()
    r = c.post("/api/invoke/gamelift/ListFleets", json={}, headers=H)
    assert r.status_code == 501 and r.json()["error"]["notSupported"] is True


def test_client_error_passthrough(client):
    c, _ = client()
    r = c.post("/api/invoke/sqs/GetQueueUrl", json={"params": {"QueueName": "x"}}, headers=H)
    assert r.status_code == 400 and r.json()["error"]["code"] == "QueueDoesNotExist"


def test_csrf_header_required(client):
    c, _ = client()
    assert c.post("/api/invoke/s3/ListBuckets", json={}).status_code == 403


def test_unknown_service_and_op(client):
    c, _ = client()
    assert c.post("/api/invoke/nope/ListX", json={}, headers=H).status_code == 404
    assert c.post("/api/invoke/s3/NoSuchOp", json={}, headers=H).status_code == 404


def test_read_only_blocks_writes(client):
    c, calls = client({"CLOUDDECK_READ_ONLY": "1"})
    n = len(calls)
    assert c.post("/api/invoke/s3/DeleteBucket", json={"params": {"Bucket": "b"}}, headers=H).status_code == 403
    assert len(calls) == n
    assert c.post("/api/invoke/s3/ListBuckets", json={}, headers=H).status_code == 200


def test_untrusted_host_rejected(client):
    c, _ = client()
    assert c.get("/api/meta", headers={"host": "evil.example"}).status_code == 400
    c, _ = client({"CLOUDDECK_ALLOWED_HOSTS": "myhost"})
    assert c.get("/api/meta", headers={"host": "myhost:3000"}).status_code == 200


def test_auth(client):
    import bcrypt

    h = bcrypt.hashpw(b"pw", bcrypt.gensalt(4)).decode()
    c, _ = client({"CLOUDDECK_AUTH": f"me:{h}"})
    assert c.get("/api/services").status_code == 401
    assert c.post("/api/auth/login", json={"username": "me", "password": "bad"}, headers=H).status_code == 401
    assert c.post("/api/auth/login", json={"username": "me", "password": "pw"}, headers=H).status_code == 200
    assert c.get("/api/services").status_code == 200
