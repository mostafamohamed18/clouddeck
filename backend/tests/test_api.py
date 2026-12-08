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
        if op == "CreateVpc" and "VpcEncryptionControl" in params:
            raise ClientError(
                {
                    "Error": {
                        "Code": "NotImplemented",
                        "Message": "operation CreateVpc with a VPC encryption control configuration is scaffolded "
                        "but not implemented in this emulator",
                    },
                    "ResponseMetadata": {"HTTPStatusCode": 501},
                },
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
            {},
            env={
                "CLOUDDECK_ENDPOINT": "http://127.0.0.1:1",
                "CLOUDDECK_STATE_DIR": str(tmp_path / "state"),
                **(env or {}),
            },
            config_file=str(tmp_path / "none.toml"),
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
    # Nothing about the server or its emulator endpoints before login; only "am I logged in".
    assert c.get("/api/meta").status_code == 401
    assert c.get("/api/auth/me").json() == {"authEnabled": True, "user": None}
    assert c.post("/api/auth/login", json={"username": "me", "password": "bad"}, headers=H).status_code == 401
    assert c.post("/api/auth/login", json={"username": "me", "password": "pw"}, headers=H).status_code == 200
    assert c.get("/api/services").status_code == 200
    assert c.get("/api/meta").status_code == 200
    assert c.get("/api/auth/me").json() == {"authEnabled": True, "user": "me"}


def test_feature_level_501_does_not_mark_operation_unsupported(client):
    c, _ = client()
    params = {"CidrBlock": "10.0.0.0/16", "VpcEncryptionControl": {"Mode": "monitor"}}
    r = c.post("/api/invoke/ec2/CreateVpc", json={"params": params}, headers=H)
    body = r.json()["error"]
    assert r.status_code == 501 and body["partial"] is True and "encryption control" in body["message"]
    ops = {o["name"]: o["status"] for o in c.get("/api/services/ec2").json()["operations"]}
    assert ops["CreateVpc"] != "unsupported"
    c.post("/api/invoke/gamelift/ListFleets", json={}, headers=H)
    ops = {o["name"]: o["status"] for o in c.get("/api/services/gamelift").json()["operations"]}
    assert ops["ListFleets"] == "unsupported"


def test_feature_gap_learned_persisted_and_mapped(client, tmp_path):
    c, _ = client()
    params = {"CidrBlock": "10.0.0.0/16", "VpcEncryptionControl": {"Mode": "monitor"}}
    c.post("/api/invoke/ec2/CreateVpc", json={"params": params}, headers=H)
    gaps = c.get("/api/services/ec2/operations/CreateVpc").json()["featureGaps"]
    assert gaps[0]["members"] == ["VpcEncryptionControl"]
    assert "encryption control" in gaps[0]["feature"]
    # survives a restart (new app, same state dir)
    c2, _ = client()
    assert c2.get("/api/services/ec2/operations/CreateVpc").json()["featureGaps"][0]["members"] == [
        "VpcEncryptionControl"
    ]
    assert c2.get("/api/services/ec2/operations/CreateSubnet").json()["featureGaps"] == []


def test_base64_blob_params_are_decoded(client):
    c, calls = client()
    r = c.post(
        "/api/invoke/lambda/CreateFunction",
        json={
            "params": {
                "FunctionName": "f",
                "Role": "arn:aws:iam::000000000000:role/r",
                "Code": {"ZipFile": {"$base64": "UEsDBA=="}},
            }
        },
        headers=H,
    )
    assert r.status_code == 200, r.text
    assert calls[-1][2]["Code"]["ZipFile"] == b"PK\x03\x04"
