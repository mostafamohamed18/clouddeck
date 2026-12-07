"""`clouddeck serve | doctor | version | config`."""

from __future__ import annotations

import argparse
import getpass
import json
import os
import socket
import sys
from pathlib import Path

from . import __version__


def _common(p: argparse.ArgumentParser) -> None:
    p.add_argument("--config", help="config file (default: $CLOUDDECK_CONFIG or /etc/clouddeck/config.toml)")
    p.add_argument("--host")
    p.add_argument("--port", type=int)
    p.add_argument("--allowed-hosts", help="comma-separated Host header allow-list")
    p.add_argument("--read-only", action="store_true", default=None)
    p.add_argument("--endpoint", help="emulator endpoint URL")
    p.add_argument("--backend-type", help="auto|aws-emulator|localstack|ministack|floci|moto|generic")
    p.add_argument("--emulator-dir", help="AWS Emulator home (contains emulator_credentials, ca.pem)")
    p.add_argument("--ca-bundle")
    p.add_argument("--region")


def _settings(a: argparse.Namespace):
    from .config import load_settings

    cli = {
        k: getattr(a, k, None)
        for k in (
            "config",
            "host",
            "port",
            "allowed_hosts",
            "read_only",
            "endpoint",
            "backend_type",
            "emulator_dir",
            "ca_bundle",
            "region",
        )
    }
    return load_settings(cli)


def cmd_serve(a) -> int:
    import uvicorn

    from .app import create_app

    s = _settings(a)
    if s.host not in ("127.0.0.1", "localhost", "::1") and not s.auth.enabled:
        print(
            f"warning: listening on {s.host} without authentication (set CLOUDDECK_AUTH to require a login)",
            file=sys.stderr,
        )
    uvicorn.run(
        create_app(s), host=s.host, port=s.port, log_level=s.log_level, proxy_headers=False, server_header=False
    )
    return 0


def cmd_version(_a) -> int:
    import botocore

    print(f"clouddeck {__version__} (botocore {botocore.__version__}, python {sys.version.split()[0]})")
    return 0


def cmd_config(a) -> int:
    if a.action == "hash-password":
        import bcrypt

        pw = os.environ.get("CLOUDDECK_PASSWORD") or getpass.getpass("Password: ")
        if not os.environ.get("CLOUDDECK_PASSWORD") and getpass.getpass("Repeat: ") != pw:
            print("passwords differ", file=sys.stderr)
            return 1
        print(bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode())
        return 0
    s = _settings(a)
    print(json.dumps(s.public(), indent=2))
    return 0


def cmd_doctor(a) -> int:
    from .backends import Backend

    s = _settings(a)
    ok = True

    def report(good: bool, what: str, fix: str = "") -> None:
        nonlocal ok
        ok = ok and good
        print(f"[{'ok' if good else 'FAIL'}] {what}")
        if not good and fix:
            print(f"       fix: {fix}")

    print(f"clouddeck {__version__}; config file: {s.config_file or '(none, using defaults/env)'}")
    # port
    try:
        fam = socket.AF_INET6 if ":" in s.host else socket.AF_INET
        with socket.socket(fam, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind((s.host, s.port))
        report(True, f"{s.host}:{s.port} is free")
    except OSError as e:
        report(
            False,
            f"cannot bind {s.host}:{s.port}: {e}",
            "stop the process using the port (ss -ltnp) or set CLOUDDECK_PORT / --port",
        )
    if s.host not in ("127.0.0.1", "localhost", "::1"):
        print(f"[info] listening on {s.host}; allowed hosts: {', '.join(s.allowed_hosts)}")
        if not s.auth.enabled:
            print("[warn] network-exposed without login; consider CLOUDDECK_AUTH (clouddeck config hash-password)")
    # endpoints
    for e in s.endpoints:
        b = Backend(e, s.default_region)
        print(f"-- endpoint {e.name}: {e.url} (type {e.type})")
        if b.emulator_dir:
            for f in ("emulator_credentials", "ca.pem"):
                p = b.emulator_dir / f
                readable = os.access(p, os.R_OK)
                report(
                    readable,
                    f"{p} readable by uid {os.getuid()}",
                    "grant read access (see docs/configuration.md) or set CLOUDDECK_EMULATOR_DIR to a synced copy",
                )
        elif e.type in ("auto", "aws-emulator") and e.url.startswith("https"):
            report(
                False,
                "no AWS Emulator directory found",
                "set CLOUDDECK_EMULATOR_DIR, or CLOUDDECK_CA_BUNDLE + CLOUDDECK_ACCESS_KEY_ID/SECRET",
            )
        if b.creds and b.creds.ca_bundle:
            report(
                Path(b.creds.ca_bundle).is_file(),
                f"CA bundle {b.creds.ca_bundle}",
                "point CLOUDDECK_CA_BUNDLE at the emulator's ca.pem",
            )
        info = b.detect()
        report(
            info["reachable"],
            f"reachable ({info.get('detail') or 'ok'})",
            "start the emulator or fix CLOUDDECK_ENDPOINT",
        )
        if info["reachable"]:
            report(
                info["healthy"], f"healthy; detected type {info['type']}; credentials from {info['credentialSource']}"
            )
            try:
                ident = b.call("sts", "GetCallerIdentity", {})
                report(True, f"signed request ok (account {ident.get('Account')})")
            except Exception as ex:  # noqa: BLE001
                report(
                    False,
                    f"signed request failed: {str(ex)[:200]}",
                    "credentials are stale or wrong; restart clouddeck after the emulator restarts, "
                    "or check emulator_credentials",
                )
    print("all checks passed" if ok else "some checks failed")
    return 0 if ok else 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="clouddeck", description="Web console for AWS-compatible emulators")
    sub = ap.add_subparsers(dest="cmd")
    p = sub.add_parser("serve", help="run the web console")
    _common(p)
    p.set_defaults(fn=cmd_serve)
    p = sub.add_parser("doctor", help="check configuration, emulator, credentials, port and permissions")
    _common(p)
    p.set_defaults(fn=cmd_doctor)
    p = sub.add_parser("version", help="print version")
    p.set_defaults(fn=cmd_version)
    p = sub.add_parser("config", help="show effective config, or hash a login password")
    p.add_argument("action", nargs="?", choices=["show", "hash-password"], default="show")
    _common(p)
    p.set_defaults(fn=cmd_config)
    a = ap.parse_args(argv)
    if not getattr(a, "fn", None):
        ap.print_help()
        return 2
    try:
        return a.fn(a)
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
