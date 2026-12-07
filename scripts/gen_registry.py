#!/usr/bin/env python3
"""Generate services.json: which services/operations an AWS-compatible emulator supports.

Strategy (the emulator ships no coverage list, only /__admin/health):
  * Every botocore service model is enumerated.
  * Only READ-ONLY operations (List/Describe/Get/Search/Head/Lookup/BatchGet...) are
    invoked, with schema-valid placeholder input (fake IDs, never real resources).
    Mutating operations are never called by this script.
  * Classification per probed operation:
      501 / NotImplemented             -> "unsupported"
      2xx, or a semantic 4xx (NotFound) -> "supported"
      generic input-validation 4xx     -> "inconclusive" (validation runs before
                                          the not-implemented check in some emulators)
  * A service is "supported" if any probed op is supported, "unsupported" if every
    probed op returned 501, else "unknown". Unprobed (mutating) ops inherit nothing;
    the CloudDeck backend detects 501 at runtime and shows a banner.

All connection settings come from CLI flags / CLOUDDECK_* env vars; nothing is
environment-specific in this file.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import configparser
import datetime as dt
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

import botocore.session
from botocore.config import Config
from botocore.exceptions import ClientError

READ_PREFIXES = ("List", "Describe", "Get", "Search", "Head", "Lookup", "BatchGet", "Query", "Scan")
# Read-prefixed ops that are not side-effect free, or are too heavy, to call blindly.
SKIP_OPS = re.compile(r"^(GetSessionToken|GetFederationToken|GetObjectTorrent|GetMedia|GetClip|"
                      r"GetHLSStreamingSessionURL|GetDASHStreamingSessionURL|GetIdToken|"
                      r"GetCredentialsForIdentity|GetOpenIdToken.*|GetAuthorizationToken|"
                      r"GetLoginPassword|GetPasswordData|GetConsoleScreenshot|GetRandomPassword|"
                      r"GetSecretValue|BatchGetSecretValue|GetParameters?WithDecryption)$")
GENERIC_VALIDATION = re.compile(r"validation error(s)? detected|Invalid request body|"
                                r"must contain the parameter|is not valid|failed to satisfy",
                                re.I)
PLACEHOLDER = "clouddeckprobe0"


def detect_emulator_dir(endpoint: str) -> Path | None:
    port = urlparse(endpoint).port
    cands = []
    if port:
        cands.append(Path.home() / ".aws" / "emulator" / str(port))
    cands.append(Path("/var/lib/aws-emulator"))
    for c in cands:
        if (c / "emulator_credentials").is_file():
            return c
    return None


def load_settings(a: argparse.Namespace) -> dict:
    endpoint = a.endpoint or os.environ.get("CLOUDDECK_ENDPOINT", "https://127.0.0.1:9297")
    edir = a.emulator_dir or os.environ.get("CLOUDDECK_EMULATOR_DIR")
    edir = Path(edir) if edir else detect_emulator_dir(endpoint)
    ak = a.access_key or os.environ.get("CLOUDDECK_ACCESS_KEY_ID")
    sk = a.secret_key or os.environ.get("CLOUDDECK_SECRET_ACCESS_KEY")
    ca = a.ca_bundle or os.environ.get("CLOUDDECK_CA_BUNDLE")
    region = a.region or os.environ.get("CLOUDDECK_REGION")
    if edir:
        cp = configparser.ConfigParser()
        cp.read(edir / "emulator_credentials")
        if not ak and cp.has_section("default"):
            ak = cp["default"].get("aws_access_key_id")
            sk = cp["default"].get("aws_secret_access_key")
        if not ca and (edir / "ca.pem").is_file():
            ca = str(edir / "ca.pem")
        if not region:
            cfg = configparser.ConfigParser()
            cfg.read(edir / "config")
            if cfg.has_section("default"):
                region = cfg["default"].get("region")
    return {
        "endpoint": endpoint,
        "access_key": ak or "test",
        "secret_key": sk or "test",
        "verify": ca if ca else (False if endpoint.startswith("https") else None),
        "region": region or "us-east-1",
    }


# --------------------------------------------------------------------------- dummies
def dummy(shape, name: str = "", depth: int = 0):
    t = shape.type_name
    if depth > 6:
        return None
    if t == "structure":
        out = {}
        for m in shape.required_members:
            v = dummy(shape.members[m], m, depth + 1)
            if v is not None:
                out[m] = v
        return out
    if t == "list":
        mn = shape.metadata.get("min", 0)
        if mn == 0:
            return []
        v = dummy(shape.member, name, depth + 1)
        return [v] * int(mn) if v is not None else []
    if t == "map":
        return {}
    if t == "string":
        if shape.enum:
            return shape.enum[0]
        low = name.lower()
        if low.endswith("arn") or low.endswith("arns"):
            s = f"arn:aws:iam::000000000000:role/{PLACEHOLDER}"
        elif "accountid" in low or low == "awsaccountid":
            s = "000000000000"
        elif "url" in low:
            s = f"https://127.0.0.1/000000000000/{PLACEHOLDER}"
        else:
            s = PLACEHOLDER
        mn, mx = shape.metadata.get("min", 0), shape.metadata.get("max")
        if len(s) < mn:
            s = s + "0" * (mn - len(s))
        if mx and len(s) > mx:
            s = s[: int(mx)]
        return s
    if t in ("integer", "long"):
        return int(shape.metadata.get("min", 1) or 1)
    if t in ("float", "double"):
        return float(shape.metadata.get("min", 1) or 1)
    if t == "boolean":
        return False
    if t == "timestamp":
        return dt.datetime(2020, 1, 1, tzinfo=dt.timezone.utc)
    if t == "blob":
        return b"x"
    return None


def classify(status: int | None, code: str, msg: str) -> str:
    if status == 501 or code in ("NotImplemented", "NotImplementedException"):
        return "unsupported"
    if status is None:
        return "error"
    if 200 <= status < 300:
        return "supported"
    if status in (400, 422) and GENERIC_VALIDATION.search(msg or ""):
        return "inconclusive"
    if 400 <= status < 500:
        return "supported"
    return "error"


# --------------------------------------------------------------------------- probe
def make_client(svc: str, st: dict):
    return botocore.session.get_session().create_client(
        svc,
        region_name=st["region"],
        endpoint_url=st["endpoint"],
        verify=st["verify"],
        aws_access_key_id=st["access_key"],
        aws_secret_access_key=st["secret_key"],
        config=Config(retries={"max_attempts": 1}, connect_timeout=5, read_timeout=20,
                      parameter_validation=False, inject_host_prefix=False,
                      s3={"addressing_style": "path"}),
    )


def probe_op(client, op_model) -> dict:
    params = dummy(op_model.input_shape) if op_model.input_shape else {}
    method = getattr(client, botocore.xform_name(op_model.name))
    t0 = time.monotonic()
    status, code, msg = None, "", ""
    try:
        r = method(**(params or {}))
        status = r.get("ResponseMetadata", {}).get("HTTPStatusCode", 200)
        if hasattr(r.get("Body"), "close"):
            r["Body"].close()
    except ClientError as e:
        status = e.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
        code = e.response.get("Error", {}).get("Code", "")
        msg = str(e.response.get("Error", {}).get("Message", ""))
    except Exception as e:  # transport / parsing errors
        code, msg = type(e).__name__, str(e)[:200]
    return {"result": classify(status, code, msg), "http": status, "code": code,
            "ms": int((time.monotonic() - t0) * 1000)}


def probe_service(svc: str, ops: list, st: dict) -> dict:
    """Probe one service sequentially with a single client (bounded memory)."""
    out = {}
    if not ops:
        return out
    client = make_client(svc, st)
    try:
        for o in ops:
            try:
                out[o.name] = probe_op(client, o)
            except Exception as e:
                out[o.name] = {"result": "error", "http": None, "code": type(e).__name__, "ms": 0}
    finally:
        client.close()
    return out


def is_probeable(op_model) -> bool:
    n = op_model.name
    if not n.startswith(READ_PREFIXES) or SKIP_OPS.match(n):
        return False
    if op_model.has_event_stream_output or op_model.has_event_stream_input:
        return False
    if op_model.http.get("method", "POST") in ("PUT", "DELETE", "PATCH"):
        return False
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--endpoint"); ap.add_argument("--emulator-dir"); ap.add_argument("--ca-bundle")
    ap.add_argument("--access-key"); ap.add_argument("--secret-key"); ap.add_argument("--region")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "backend" / "clouddeck" / "data" / "services.json"))
    ap.add_argument("--categories", default=str(Path(__file__).resolve().parent / "categories.json"))
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--max-ops-per-service", type=int, default=0, help="0 = all read ops")
    ap.add_argument("--services", help="comma-separated subset (default: all botocore services)")
    a = ap.parse_args()

    st = load_settings(a)
    sess = botocore.session.get_session()
    services = a.services.split(",") if a.services else sess.get_available_services()
    cats = json.loads(Path(a.categories).read_text()) if Path(a.categories).is_file() else {}
    svc_cat = {s: c for c, lst in cats.items() for s in lst}

    plan, models = {}, {}
    for s in services:
        m = sess.get_service_model(s)
        models[s] = m
        pr = [m.operation_model(o) for o in m.operation_names]
        pr = [o for o in pr if is_probeable(o)]
        # prefer ops without required input first (most reliable signal)
        pr.sort(key=lambda o: (bool(o.input_shape and o.input_shape.required_members), o.name))
        if a.max_ops_per_service:
            pr = pr[: a.max_ops_per_service]
        plan[s] = pr

    total = sum(len(v) for v in plan.values())
    print(f"probing {total} read operations across {len(services)} services at {st['endpoint']}",
          file=sys.stderr)
    results: dict[str, dict[str, dict]] = {}
    with cf.ThreadPoolExecutor(a.workers) as ex:
        futs = {ex.submit(probe_service, s, plan[s], st): s for s in services}
        for i, f in enumerate(cf.as_completed(futs), 1):
            results[futs[f]] = f.result()
            if i % 50 == 0:
                print(f"  {i}/{len(services)} services", file=sys.stderr)

    out_services = {}
    for s in services:
        m = models[s]
        r = results[s]
        vals = [x["result"] for x in r.values()]
        if "supported" in vals:
            status = "supported"
        elif vals and all(v == "unsupported" for v in vals):
            status = "unsupported"
        else:
            status = "unknown"
        ops = {}
        for o in m.operation_names:
            ops[o] = r[o]["result"] if o in r else "unprobed"
        out_services[s] = {
            "name": s,
            "fullName": m.metadata.get("serviceFullName", s),
            "abbrev": m.metadata.get("serviceAbbreviation", ""),
            "protocol": m.protocol,
            "apiVersion": m.api_version,
            "global": m.metadata.get("globalEndpoint") is not None,
            "category": svc_cat.get(s, "Other"),
            "status": status,
            "operations": ops,
        }

    version = None
    try:
        import subprocess
        version = subprocess.run(["aws-emulator", "--version"], capture_output=True, text=True,
                                 timeout=10).stdout.splitlines()[0].split(":", 1)[1].strip()
    except Exception:
        pass
    doc = {
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "botocoreVersion": botocore.__version__,
        "emulatorVersion": version,
        "method": "read-only probe; see scripts/gen_registry.py",
        "services": out_services,
    }
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(doc, indent=1, sort_keys=True))

    # summary
    from collections import Counter
    sc = Counter(v["status"] for v in out_services.values())
    oc = Counter(x for v in out_services.values() for x in v["operations"].values())
    print(json.dumps({"services": dict(sc), "operations": dict(oc), "out": a.out}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
