"""CloudDeck configuration.

Precedence (highest first): CLI flags > CLOUDDECK_* environment variables >
config file (CLOUDDECK_CONFIG or /etc/clouddeck/config.toml) > built-in defaults.

Nothing environment-specific lives in this file: the defaults are generic
(loopback bind, the AWS Emulator's documented default endpoint).
"""

from __future__ import annotations

import os
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

if sys.version_info >= (3, 11):
    import tomllib
else:  # pragma: no cover
    import tomli as tomllib

DEFAULT_CONFIG_FILE = "/etc/clouddeck/config.toml"
BACKEND_TYPES = ("auto", "aws-emulator", "localstack", "ministack", "floci", "moto", "generic")


@dataclass
class EndpointConfig:
    name: str = "default"
    url: str = "https://127.0.0.1:9297"
    type: str = "auto"  # one of BACKEND_TYPES
    emulator_dir: str | None = None  # AWS Emulator home (<dir>/emulator_credentials, ca.pem)
    ca_bundle: str | None = None
    access_key_id: str | None = None
    secret_access_key: str | None = None
    region: str | None = None
    verify_tls: bool = True

    def public(self) -> dict[str, Any]:
        d = asdict(self)
        d.pop("secret_access_key", None)
        d["access_key_id"] = (self.access_key_id[:4] + "…") if self.access_key_id else None
        return d


@dataclass
class AuthConfig:
    enabled: bool = False
    username: str = "admin"
    password_hash: str | None = None  # bcrypt hash
    session_secret: str | None = None  # random per process if unset
    session_hours: int = 12


@dataclass
class Settings:
    host: str = "127.0.0.1"
    port: int = 3000
    allowed_hosts: list[str] = field(default_factory=lambda: ["127.0.0.1", "localhost", "::1"])
    read_only: bool = False
    default_region: str = "us-east-1"
    log_level: str = "info"
    endpoints: list[EndpointConfig] = field(default_factory=lambda: [EndpointConfig()])
    default_endpoint: str = "default"
    auth: AuthConfig = field(default_factory=AuthConfig)
    registry_file: str | None = None  # override bundled services.json
    state_dir: str | None = None  # learned data (feature gaps); default ~/.local/state/clouddeck
    config_file: str | None = None  # where settings were loaded from (informational)

    def endpoint(self, name: str | None) -> EndpointConfig:
        name = name or self.default_endpoint
        for e in self.endpoints:
            if e.name == name:
                return e
        raise KeyError(name)

    def public(self) -> dict[str, Any]:
        return {
            "host": self.host,
            "port": self.port,
            "allowedHosts": self.allowed_hosts,
            "readOnly": self.read_only,
            "defaultRegion": self.default_region,
            "defaultEndpoint": self.default_endpoint,
            "endpoints": [e.public() for e in self.endpoints],
            "authEnabled": self.auth.enabled,
            "configFile": self.config_file,
        }


def _bool(v: Any) -> bool:
    if isinstance(v, bool):
        return v
    return str(v).strip().lower() in ("1", "true", "yes", "on")


def _list(v: Any) -> list[str]:
    if isinstance(v, list):
        return [str(x).strip() for x in v if str(x).strip()]
    return [x.strip() for x in str(v).split(",") if x.strip()]


def _apply_file(s: Settings, data: dict[str, Any]) -> None:
    srv = data.get("server", {})
    for k in ("host", "log_level"):
        if k in srv:
            setattr(s, k, str(srv[k]))
    if "port" in srv:
        s.port = int(srv["port"])
    if "allowed_hosts" in srv:
        s.allowed_hosts = _list(srv["allowed_hosts"])
    if "read_only" in srv:
        s.read_only = _bool(srv["read_only"])
    if "default_region" in data.get("aws", {}):
        s.default_region = data["aws"]["default_region"]
    eps = data.get("endpoints")
    if isinstance(eps, dict) and eps:
        s.endpoints = []
        for name, e in eps.items():
            s.endpoints.append(
                EndpointConfig(
                    name=name,
                    url=e.get("url", EndpointConfig.url),
                    type=e.get("type", "auto"),
                    emulator_dir=e.get("emulator_dir"),
                    ca_bundle=e.get("ca_bundle"),
                    access_key_id=e.get("access_key_id"),
                    secret_access_key=e.get("secret_access_key"),
                    region=e.get("region"),
                    verify_tls=_bool(e.get("verify_tls", True)),
                )
            )
        s.default_endpoint = data.get("default_endpoint", s.endpoints[0].name)
    a = data.get("auth", {})
    if a:
        s.auth.enabled = _bool(a.get("enabled", bool(a.get("password_hash"))))
        s.auth.username = a.get("username", s.auth.username)
        s.auth.password_hash = a.get("password_hash")
        s.auth.session_secret = a.get("session_secret")
        s.auth.session_hours = int(a.get("session_hours", s.auth.session_hours))
    if "registry_file" in data:
        s.registry_file = data["registry_file"]
    if "state_dir" in srv:
        s.state_dir = str(srv["state_dir"])


def _apply_env(s: Settings, env: dict[str, str]) -> None:
    g = env.get
    if g("CLOUDDECK_HOST"):
        s.host = g("CLOUDDECK_HOST")
    if g("CLOUDDECK_PORT"):
        s.port = int(g("CLOUDDECK_PORT"))
    if g("CLOUDDECK_ALLOWED_HOSTS"):
        s.allowed_hosts = _list(g("CLOUDDECK_ALLOWED_HOSTS"))
    if g("CLOUDDECK_READ_ONLY"):
        s.read_only = _bool(g("CLOUDDECK_READ_ONLY"))
    if g("CLOUDDECK_LOG_LEVEL"):
        s.log_level = g("CLOUDDECK_LOG_LEVEL")
    if g("CLOUDDECK_REGISTRY_FILE"):
        s.registry_file = g("CLOUDDECK_REGISTRY_FILE")
    if g("CLOUDDECK_STATE_DIR"):
        s.state_dir = g("CLOUDDECK_STATE_DIR")
    # The single-endpoint env vars modify the default endpoint.
    ep = s.endpoint(None)
    mapping = {
        "CLOUDDECK_ENDPOINT": "url",
        "CLOUDDECK_BACKEND_TYPE": "type",
        "CLOUDDECK_EMULATOR_DIR": "emulator_dir",
        "CLOUDDECK_CA_BUNDLE": "ca_bundle",
        "CLOUDDECK_ACCESS_KEY_ID": "access_key_id",
        "CLOUDDECK_SECRET_ACCESS_KEY": "secret_access_key",
        "CLOUDDECK_REGION": "region",
    }
    for k, attr in mapping.items():
        if g(k):
            setattr(ep, attr, g(k))
    if g("CLOUDDECK_VERIFY_TLS"):
        ep.verify_tls = _bool(g("CLOUDDECK_VERIFY_TLS"))
    if g("CLOUDDECK_REGION"):
        s.default_region = g("CLOUDDECK_REGION")
    auth = g("CLOUDDECK_AUTH")
    if auth:
        # Format: "<username>:<bcrypt-hash>" or just "<bcrypt-hash>" (username "admin"), or "off".
        if auth.lower() in ("off", "false", "0", "no"):
            s.auth.enabled = False
        else:
            user, h = ("", auth) if auth.startswith("$") else auth.split(":", 1)
            s.auth.enabled = True
            s.auth.password_hash = h
            if user:
                s.auth.username = user
    if g("CLOUDDECK_SESSION_SECRET"):
        s.auth.session_secret = g("CLOUDDECK_SESSION_SECRET")


def load_settings(
    cli: dict[str, Any] | None = None, env: dict[str, str] | None = None, config_file: str | None = None
) -> Settings:
    env = dict(os.environ) if env is None else env
    cli = {k: v for k, v in (cli or {}).items() if v is not None}
    s = Settings()
    path = config_file or cli.get("config") or env.get("CLOUDDECK_CONFIG") or DEFAULT_CONFIG_FILE
    p = Path(path)
    if p.is_file():
        with p.open("rb") as f:
            _apply_file(s, tomllib.load(f))
        s.config_file = str(p)
    _apply_env(s, env)
    # CLI flags
    if "host" in cli:
        s.host = cli["host"]
    if "port" in cli:
        s.port = int(cli["port"])
    if "allowed_hosts" in cli:
        s.allowed_hosts = _list(cli["allowed_hosts"])
    if cli.get("read_only"):
        s.read_only = True
    ep = s.endpoint(None)
    for flag, attr in (
        ("endpoint", "url"),
        ("emulator_dir", "emulator_dir"),
        ("ca_bundle", "ca_bundle"),
        ("region", "region"),
        ("backend_type", "type"),
    ):
        if flag in cli:
            setattr(ep, attr, cli[flag])
    if "region" in cli:
        s.default_region = cli["region"]
    if not s.state_dir:
        base = env.get("XDG_STATE_HOME") or str(Path.home() / ".local" / "state")
        s.state_dir = str(Path(base) / "clouddeck")
    if s.auth.enabled and not s.auth.password_hash:
        raise ValueError("auth enabled but no password_hash configured")
    for e in s.endpoints:
        if e.type not in BACKEND_TYPES:
            raise ValueError(f"endpoint {e.name}: unknown type {e.type!r} (expected one of {BACKEND_TYPES})")
    return s
