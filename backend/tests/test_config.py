import pytest

from clouddeck.config import load_settings


def test_defaults_are_safe(tmp_path):
    s = load_settings({}, env={}, config_file=str(tmp_path / "missing.toml"))
    assert s.host == "127.0.0.1"
    assert s.port == 3000
    assert s.read_only is False
    assert s.auth.enabled is False
    assert s.endpoint(None).url == "https://127.0.0.1:9297"


def test_precedence_cli_over_env_over_file(tmp_path):
    f = tmp_path / "c.toml"
    f.write_text('[server]\nhost = "10.0.0.1"\nport = 1111\nallowed_hosts = ["a"]\n')
    s = load_settings({}, env={}, config_file=str(f))
    assert (s.host, s.port, s.allowed_hosts) == ("10.0.0.1", 1111, ["a"])
    s = load_settings({}, env={"CLOUDDECK_PORT": "2222", "CLOUDDECK_ALLOWED_HOSTS": "x, y"}, config_file=str(f))
    assert (s.port, s.allowed_hosts) == (2222, ["x", "y"])
    s = load_settings({"port": 3333}, env={"CLOUDDECK_PORT": "2222"}, config_file=str(f))
    assert s.port == 3333


def test_named_endpoints(tmp_path):
    f = tmp_path / "c.toml"
    f.write_text(
        'default_endpoint = "ls"\n'
        '[endpoints.emu]\nurl = "https://127.0.0.1:9297"\ntype = "aws-emulator"\n'
        '[endpoints.ls]\nurl = "http://127.0.0.1:4566"\ntype = "localstack"\n'
    )
    s = load_settings({}, env={}, config_file=str(f))
    assert [e.name for e in s.endpoints] == ["emu", "ls"]
    assert s.endpoint(None).type == "localstack"
    # single-endpoint env vars modify the default endpoint
    s = load_settings({}, env={"CLOUDDECK_ENDPOINT": "http://h:1"}, config_file=str(f))
    assert s.endpoint("ls").url == "http://h:1" and s.endpoint("emu").url == "https://127.0.0.1:9297"


def test_auth_env_formats(tmp_path):
    h = "$2b$12$abcdefghijklmnopqrstuuJ0n0lUeh8mPq3T1mH1o1zS3Y8m2Wq9e"
    s = load_settings({}, env={"CLOUDDECK_AUTH": h}, config_file=str(tmp_path / "x"))
    assert s.auth.enabled and s.auth.username == "admin" and s.auth.password_hash == h
    s = load_settings({}, env={"CLOUDDECK_AUTH": f"ops:{h}"}, config_file=str(tmp_path / "x"))
    assert s.auth.username == "ops" and s.auth.password_hash == h


def test_bad_backend_type(tmp_path):
    with pytest.raises(ValueError):
        load_settings({}, env={"CLOUDDECK_BACKEND_TYPE": "nope"}, config_file=str(tmp_path / "x"))
