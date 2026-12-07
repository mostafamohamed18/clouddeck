"""Endpoint runtime: credential/CA resolution, backend-type detection, boto clients.

AWS Emulator regenerates its CA and credentials on every start, so they are read
from its directory at startup and re-read whenever a call fails with an auth or
TLS error (then the call is retried once).
"""

from __future__ import annotations

import configparser
import logging
import ssl
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import botocore.session
import httpx
from botocore.config import Config
from botocore.exceptions import ClientError, EndpointConnectionError, SSLError

from .config import EndpointConfig

log = logging.getLogger("clouddeck.backends")

AUTH_ERROR_CODES = {
    "InvalidClientTokenId",
    "UnrecognizedClientException",
    "SignatureDoesNotMatch",
    "InvalidAccessKeyId",
    "AuthFailure",
    "InvalidSignatureException",
    "IncompleteSignature",
    "MissingAuthenticationToken",
    "ExpiredToken",
    "AccessDenied",
}


def default_emulator_dirs(url: str) -> list[Path]:
    port = urlparse(url).port
    dirs = []
    if port:
        dirs.append(Path.home() / ".aws" / "emulator" / str(port))
    dirs.append(Path("/var/lib/aws-emulator"))
    if port:
        dirs.append(Path("/var/lib/aws-emulator") / str(port))
    return dirs


@dataclass
class ResolvedCreds:
    access_key_id: str
    secret_access_key: str
    ca_bundle: str | None
    region: str | None
    source: str
    loaded_at: float


class Backend:
    """One configured endpoint."""

    def __init__(self, cfg: EndpointConfig, default_region: str):
        self.cfg = cfg
        self.default_region = default_region
        self._lock = threading.RLock()
        self._clients: dict[tuple[str, str], Any] = {}
        self._session = botocore.session.get_session()
        self.detected_type: str | None = None
        self.creds: ResolvedCreds | None = None
        self.emulator_dir: Path | None = None
        self.reload()

    # ------------------------------------------------------------------ creds
    def _find_emulator_dir(self) -> Path | None:
        if self.cfg.emulator_dir:
            return Path(self.cfg.emulator_dir)
        for d in default_emulator_dirs(self.cfg.url):
            if (d / "emulator_credentials").is_file():
                return d
        return None

    def reload(self) -> None:
        """(Re)resolve credentials + CA and drop cached clients."""
        with self._lock:
            ak, sk = self.cfg.access_key_id, self.cfg.secret_access_key
            ca, region, source = self.cfg.ca_bundle, self.cfg.region, "config"
            edir = None
            if self.cfg.type in ("auto", "aws-emulator"):
                edir = self._find_emulator_dir()
            if edir is not None:
                try:
                    cp = configparser.ConfigParser()
                    cp.read(edir / "emulator_credentials")
                    if not ak and cp.has_section("default"):
                        ak = cp["default"].get("aws_access_key_id")
                        sk = cp["default"].get("aws_secret_access_key")
                        source = f"emulator-dir:{edir}"
                    if not ca and (edir / "ca.pem").is_file():
                        ca = str(edir / "ca.pem")
                    if not region:
                        cc = configparser.ConfigParser()
                        cc.read(edir / "config")
                        if cc.has_section("default"):
                            region = cc["default"].get("region")
                except (OSError, configparser.Error) as e:
                    log.warning("cannot read emulator dir %s: %s", edir, e)
            if not ak:
                ak, sk, source = "test", "test", "default-test"
            self.emulator_dir = edir
            self.creds = ResolvedCreds(ak, sk or "test", ca, region, source, time.time())
            for c in self._clients.values():
                try:
                    c.close()
                except Exception:
                    pass
            self._clients.clear()

    @property
    def verify(self) -> Any:
        if not self.cfg.url.startswith("https"):
            return None
        if not self.cfg.verify_tls:
            return False
        return self.creds.ca_bundle if self.creds and self.creds.ca_bundle else True

    @property
    def region(self) -> str:
        return (self.creds.region if self.creds else None) or self.default_region

    # ------------------------------------------------------------------ clients
    def client(self, service: str, region: str | None = None):
        region = region or self.region
        key = (service, region)
        with self._lock:
            c = self._clients.get(key)
            if c is None:
                c = self._session.create_client(
                    service,
                    region_name=region,
                    endpoint_url=self.cfg.url,
                    verify=self.verify,
                    aws_access_key_id=self.creds.access_key_id,
                    aws_secret_access_key=self.creds.secret_access_key,
                    config=Config(
                        retries={"max_attempts": 2, "mode": "standard"},
                        connect_timeout=5,
                        read_timeout=60,
                        inject_host_prefix=False,
                        s3={"addressing_style": "path"},
                        user_agent_extra="clouddeck",
                    ),
                )
                self._clients[key] = c
            return c

    def call(
        self,
        service: str,
        operation: str,
        params: dict,
        region: str | None = None,
        paginate: bool = False,
        max_items: int | None = None,
    ) -> Any:
        """Invoke an operation; on auth/TLS failure reload creds and retry once."""
        return self.run(lambda: self._call(service, operation, params, region, paginate, max_items))

    def run(self, fn):
        """Run fn() (which uses self.client); on auth/TLS failure reload CA/credentials and retry once.
        The emulator regenerates both on every restart, so this keeps long-running sessions working."""
        for attempt in (0, 1):
            try:
                return fn()
            except (SSLError, ssl.SSLError) as e:
                if attempt:
                    raise
                log.info("TLS error talking to %s (%s); reloading CA/credentials", self.cfg.name, e)
                self.reload()
            except ClientError as e:
                code = e.response.get("Error", {}).get("Code", "")
                if attempt or code not in AUTH_ERROR_CODES or self.emulator_dir is None:
                    raise
                log.info("auth error %s from %s; reloading credentials", code, self.cfg.name)
                self.reload()
        raise RuntimeError("unreachable")

    def _call(self, service, operation, params, region, paginate, max_items):
        c = self.client(service, region)
        py = botocore.xform_name(operation)
        if paginate and c.can_paginate(py):
            pager = c.get_paginator(py)
            cfg = {"MaxItems": max_items} if max_items else {}
            result = pager.paginate(**params, PaginationConfig=cfg).build_full_result()
            return result
        return getattr(c, py)(**params)

    # ------------------------------------------------------------------ detect
    def _health_get(self, path: str) -> httpx.Response:
        """GET a health route; on TLS failure reload CA (emulator restarted) and retry once."""
        url = self.cfg.url.rstrip("/") + path
        for attempt in (0, 1):
            verify = self.verify if self.verify is not None else True
            try:
                return httpx.get(url, verify=verify, timeout=4.0)
            except httpx.ConnectError as e:
                if attempt or self.emulator_dir is None or "SSL" not in str(e).upper():
                    raise
                self.reload()
        raise RuntimeError("unreachable")

    def detect(self) -> dict[str, Any]:
        """Health check + backend type detection. Never raises."""
        info: dict[str, Any] = {
            "name": self.cfg.name,
            "url": self.cfg.url,
            "reachable": False,
            "type": self.cfg.type,
            "healthy": False,
            "detail": None,
        }
        probes = [
            ("aws-emulator", "/__admin/health"),
            ("localstack", "/_localstack/health"),
            ("moto", "/moto-api/data.json"),
        ]
        for typ, path in probes:
            if self.cfg.type not in ("auto", typ):
                continue
            try:
                r = self._health_get(path)
            except httpx.HTTPError as e:
                info["detail"] = str(e)[:300]
                continue
            info["reachable"] = True
            if r.status_code != 200 or (typ == "aws-emulator" and r.text.strip() != "ok"):
                continue
            info.update(type=typ, healthy=True, detail=None)
            if typ == "localstack":
                try:
                    info["detail"] = {"version": r.json().get("version")}
                except ValueError:
                    pass
            break
        if not info["healthy"]:
            # Unknown backend (MiniStack, Floci, ...): an STS call is the liveness signal.
            try:
                self.call("sts", "GetCallerIdentity", {})
                info.update(
                    reachable=True,
                    healthy=True,
                    detail=None,
                    type=self.cfg.type if self.cfg.type != "auto" else "generic",
                )
            except Exception as e:  # noqa: BLE001
                if info["detail"] is None:
                    info["detail"] = str(e)[:300]
        self.detected_type = info["type"] if info["healthy"] else None
        info["credentialSource"] = self.creds.source if self.creds else None
        info["caBundle"] = self.creds.ca_bundle if self.creds else None
        info["region"] = self.region
        return info


class BackendManager:
    def __init__(self, endpoints: list[EndpointConfig], default: str, default_region: str):
        self.default = default
        self._backends = {e.name: Backend(e, default_region) for e in endpoints}

    def get(self, name: str | None = None) -> Backend:
        name = name or self.default
        if name not in self._backends:
            raise KeyError(f"unknown endpoint {name!r}")
        return self._backends[name]

    def names(self) -> list[str]:
        return list(self._backends)

    def all(self) -> list[Backend]:
        return list(self._backends.values())


def is_unsupported(err: Exception) -> bool:
    if isinstance(err, ClientError):
        md = err.response.get("ResponseMetadata", {})
        code = err.response.get("Error", {}).get("Code", "")
        return md.get("HTTPStatusCode") == 501 or code in ("NotImplemented", "NotImplementedException")
    return False


def is_unreachable(err: Exception) -> bool:
    return isinstance(err, (EndpointConnectionError, SSLError))
