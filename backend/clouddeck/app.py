"""FastAPI application: generic API over every botocore service + the built frontend."""

from __future__ import annotations

import concurrent.futures as cf
import logging
import secrets
import threading
import time
from importlib import resources as ires
from pathlib import Path
from typing import Any

import bcrypt
from botocore.exceptions import BotoCoreError, ClientError, ParamValidationError
from fastapi import APIRouter, Body, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from itsdangerous import BadSignature, SignatureExpired, TimestampSigner
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import __version__
from .backends import Backend, BackendManager, is_unreachable, is_unsupported
from .config import Settings
from .features import FeatureGaps
from .registry import Registry, is_read_op
from .serialize import decode_blobs, jsonable

log = logging.getLogger("clouddeck")

SESSION_COOKIE = "clouddeck_session"
CSRF_HEADER = "x-clouddeck"
# Resource types summarised on Console Home and indexed for global search.
KEY_RESOURCES = [
    ("s3", "Bucket"),
    ("ec2", "Instance"),
    ("ec2", "Vpc"),
    ("lambda", "Function"),
    ("dynamodb", "Table"),
    ("sqs", "Queue"),
    ("sns", "Topic"),
    ("iam", "Role"),
    ("iam", "User"),
    ("kms", "Key"),
    ("secretsmanager", "Secret"),
    ("logs", "LogGroup"),
    ("ssm", "Parameter"),
    ("ecr", "Repository"),
    ("ecs", "Cluster"),
    ("rds", "DBInstance"),
    ("stepfunctions", "StateMachine"),
    ("kinesis", "Stream"),
    ("cloudformation", "Stack"),
    ("events", "Rule"),
    ("apigateway", "RestApi"),
    ("route53", "HostedZone"),
    ("cloudwatch", "Alarm"),
]


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, **extra: Any):
        self.status, self.code, self.message, self.extra = status, code, message, extra


def error_body(code: str, message: str, http: int, **extra: Any) -> dict:
    return {"error": {"code": code, "message": message, "http": http, **extra}}


# --------------------------------------------------------------------------- state
class State:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.registry = Registry(settings.registry_file)
        self.features = FeatureGaps(settings.state_dir)
        self.backends = BackendManager(settings.endpoints, settings.default_endpoint, settings.default_region)
        self.session_secret = settings.auth.session_secret or secrets.token_hex(32)
        self.signer = TimestampSigner(self.session_secret, salt="clouddeck-session")
        self._key_cache: dict[tuple[str, str], tuple[float, list[dict]]] = {}
        self._key_lock = threading.Lock()
        self._login_failures: dict[str, list[float]] = {}

    # ------------------------------------------------------------ invoke
    def invoke(
        self,
        backend: Backend,
        service: str,
        op: str,
        params: dict,
        region: str | None,
        paginate: bool = False,
        max_items: int | None = None,
    ) -> Any:
        if service not in self.registry.available:
            raise ApiError(404, "UnknownService", f"unknown service {service!r}")
        model = self.registry.model(service)
        if op not in model.operation_names:
            raise ApiError(404, "UnknownOperation", f"{service} has no operation {op!r}")
        if self.settings.read_only and not is_read_op(op):
            raise ApiError(403, "ReadOnlyMode", "CloudDeck is running in read-only mode")
        try:
            params = decode_blobs(model.operation_model(op).input_shape, params or {})
            result = backend.call(service, op, params, region=region, paginate=paginate, max_items=max_items)
        except ClientError as e:
            md = e.response.get("ResponseMetadata", {})
            err = e.response.get("Error", {})
            if is_unsupported(e):
                upstream = err.get("Message") or ""
                # "operation X with <feature> is scaffolded..." means only that input/feature is
                # missing; the operation itself works, so don't mark it unsupported.
                partial = is_feature_level_501(op, upstream)
                if partial:
                    self.features.learn(backend.cfg.name, service, model.operation_model(op), upstream)
                else:
                    self.registry.mark(backend.cfg.name, service, op, "unsupported")
                msg = (
                    f"{op} works, but not with the options sent: {upstream}"
                    if partial
                    else f"{op} is not supported by this emulator"
                )
                raise ApiError(
                    501, "NotSupported", msg, notSupported=True, partial=partial, upstreamMessage=upstream
                ) from None
            self.registry.mark(backend.cfg.name, service, op, "supported")
            raise ApiError(
                md.get("HTTPStatusCode") or 400, err.get("Code") or "ClientError", err.get("Message") or str(e)
            ) from None
        except ParamValidationError as e:
            raise ApiError(400, "ParamValidation", str(e)) from e
        except BotoCoreError as e:
            if is_unreachable(e):
                raise ApiError(502, "BackendUnreachable", str(e), unreachable=True) from e
            raise ApiError(502, type(e).__name__, str(e)) from e
        self.registry.mark(backend.cfg.name, service, op, "supported")
        return jsonable(result)

    # ------------------------------------------------------------ request context
    def ctx(self, req: Request) -> tuple[Backend, str]:
        """Endpoint + region for a request: X-CloudDeck-* headers, or query parameters
        (for plain links such as downloads, which cannot carry headers)."""
        name = req.headers.get("x-clouddeck-endpoint") or req.query_params.get("endpoint") or None
        try:
            b = self.backends.get(name)
        except KeyError:
            raise ApiError(400, "UnknownEndpoint", f"unknown endpoint {name!r}") from None
        region = req.headers.get("x-clouddeck-region") or req.query_params.get("region") or b.region
        if region not in self.registry.regions() and not region.replace("-", "").isalnum():
            raise ApiError(400, "BadRegion", f"invalid region {region!r}")
        return b, region

    # ------------------------------------------------------------ key resources
    def key_resources(self, backend: Backend, region: str, max_age: float = 30.0) -> list[dict]:
        ck = (backend.cfg.name, region)
        with self._key_lock:
            hit = self._key_cache.get(ck)
            if hit and time.time() - hit[0] < max_age:
                return hit[1]
        specs = []
        for svc, rid in KEY_RESOURCES:
            if self.registry.service_status(backend.cfg.name, svc) == "unsupported":
                continue
            r = next((x for x in self.registry.resources(svc) if x["id"] == rid and not x["listRequires"]), None)
            if r:
                specs.append((svc, r))

        def one(spec):
            svc, r = spec
            out = {"service": svc, "resource": r["id"], "label": r["label"], "count": None, "items": [], "error": None}
            try:
                data = self.invoke(backend, svc, r["listOp"], {}, region, paginate=r["paginated"], max_items=1000)
                items = extract_items(data, r)
                out["count"] = len(items)
                out["items"] = [item_ref(i, r) for i in items[:200]]
            except ApiError as e:
                out["error"] = e.code
            except Exception as e:  # noqa: BLE001
                out["error"] = type(e).__name__
            return out

        with cf.ThreadPoolExecutor(8) as ex:
            res = list(ex.map(one, specs))
        with self._key_lock:
            self._key_cache[ck] = (time.time(), res)
        return res


def is_feature_level_501(op: str, message: str) -> bool:
    """True when a 501 names a feature/parameter rather than the whole operation."""
    m = (message or "").strip().lower()
    prefix = f"operation {op.lower()} "
    if not m.startswith(prefix):
        return False
    return m[len(prefix) :].startswith("with ")


def extract_items(data: dict, r: dict) -> list:
    items = data.get(r["itemKey"], []) if isinstance(data, dict) else []
    if r["listOp"] == "DescribeInstances" and "Reservations" in data:  # EC2 nests instances
        items = [i for res in data["Reservations"] for i in res.get("Instances", [])]
    return items or []


def item_ref(item: Any, r: dict) -> dict:
    if not isinstance(item, dict):
        return {"id": str(item), "arn": None}
    idf = r["idField"] or ("InstanceId" if r["listOp"] == "DescribeInstances" else None)
    return {"id": str(item.get(idf, "")) if idf else None, "arn": item.get(r["arnField"]) if r["arnField"] else None}


# --------------------------------------------------------------------------- app
def create_app(settings: Settings) -> FastAPI:
    st = State(settings)
    app = FastAPI(title="CloudDeck", version=__version__, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.cd = st

    hosts = sorted(set(settings.allowed_hosts) | {"127.0.0.1", "localhost", "::1", "[::1]"})
    if "*" not in hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

    @app.exception_handler(ApiError)
    async def _api_error(_req: Request, e: ApiError):
        return JSONResponse(error_body(e.code, e.message, e.status, **e.extra), status_code=e.status)

    # ------------------------------------------------------------ auth + csrf
    def session_user(req: Request) -> str | None:
        tok = req.cookies.get(SESSION_COOKIE)
        if not tok:
            return None
        try:
            return st.signer.unsign(tok, max_age=settings.auth.session_hours * 3600).decode()
        except (BadSignature, SignatureExpired):
            return None

    @app.middleware("http")
    async def guard(req: Request, call_next):
        path = req.url.path
        if path.startswith("/api/"):
            if req.method not in ("GET", "HEAD", "OPTIONS") and req.headers.get(CSRF_HEADER) != "1":
                return JSONResponse(error_body("CsrfHeaderMissing", "missing X-CloudDeck header", 403), 403)
            if (
                settings.auth.enabled
                and path not in ("/api/auth/login", "/api/auth/me", "/api/meta")
                and not session_user(req)
            ):
                return JSONResponse(error_body("Unauthenticated", "login required", 401), 401)
        resp = await call_next(req)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "same-origin")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        return resp

    api = APIRouter(prefix="/api")

    ctx = st.ctx

    @api.post("/auth/login")
    def login(req: Request, body: dict = Body(...)):
        if not settings.auth.enabled:
            return {"ok": True, "user": None}
        ip = req.client.host if req.client else "?"
        now = time.time()
        fails = [t for t in st._login_failures.get(ip, []) if now - t < 300]
        if len(fails) >= 10:
            raise ApiError(429, "TooManyAttempts", "too many failed logins; wait 5 minutes")
        user, pw = str(body.get("username", "")), str(body.get("password", ""))
        ok = secrets.compare_digest(user, settings.auth.username) and bcrypt.checkpw(
            pw.encode(), settings.auth.password_hash.encode()
        )
        if not ok:
            st._login_failures[ip] = fails + [now]
            raise ApiError(401, "InvalidLogin", "invalid username or password")
        st._login_failures.pop(ip, None)
        resp = JSONResponse({"ok": True, "user": user})
        resp.set_cookie(
            SESSION_COOKIE,
            st.signer.sign(user).decode(),
            httponly=True,
            samesite="strict",
            secure=req.url.scheme == "https",
            max_age=settings.auth.session_hours * 3600,
        )
        return resp

    @api.post("/auth/logout")
    def logout():
        resp = JSONResponse({"ok": True})
        resp.delete_cookie(SESSION_COOKIE)
        return resp

    @api.get("/auth/me")
    def me(req: Request):
        return {"authEnabled": settings.auth.enabled, "user": session_user(req)}

    # ------------------------------------------------------------ meta
    @api.get("/meta")
    def meta():
        return {
            "version": __version__,
            "readOnly": settings.read_only,
            "authEnabled": settings.auth.enabled,
            "defaultEndpoint": settings.default_endpoint,
            "endpoints": [
                {"name": b.cfg.name, "url": b.cfg.url, "type": b.cfg.type, "region": b.region}
                for b in st.backends.all()
            ],
            "regions": st.registry.regions(),
            "registry": st.registry.meta,
        }

    @api.get("/health")
    def health(req: Request):
        b, _ = ctx(req)
        return b.detect()

    @api.get("/health/all")
    def health_all():
        with cf.ThreadPoolExecutor(4) as ex:
            return list(ex.map(lambda b: b.detect(), st.backends.all()))

    @api.post("/reload")
    def reload(req: Request):
        b, _ = ctx(req)
        b.reload()
        return b.detect()

    # ------------------------------------------------------------ registry
    @api.get("/services")
    def services(req: Request):
        b, _ = ctx(req)
        return st.registry.services(b.cfg.name)

    @api.get("/services/{service}")
    def service(req: Request, service: str):
        b, _ = ctx(req)
        if service not in st.registry.available:
            raise ApiError(404, "UnknownService", f"unknown service {service!r}")
        return st.registry.service_detail(b.cfg.name, service)

    @api.get("/services/{service}/operations/{op}")
    def op_shape(req: Request, service: str, op: str):
        b, _ = ctx(req)
        if service not in st.registry.available or op not in st.registry.model(service).operation_names:
            raise ApiError(404, "UnknownOperation", f"{service}.{op} not found")
        out = st.registry.input_shape(service, op)
        out["featureGaps"] = st.features.for_op(b.cfg.name, service, op)
        return out

    # ------------------------------------------------------------ generic invoke
    @api.post("/invoke/{service}/{op}")
    def invoke(req: Request, service: str, op: str, body: dict = Body(default={})):
        b, region = ctx(req)
        params = body.get("params") or {}
        if not isinstance(params, dict):
            raise ApiError(400, "BadParams", "params must be an object")
        max_items = body.get("maxItems")
        return {
            "result": st.invoke(
                b,
                service,
                op,
                params,
                region,
                paginate=bool(body.get("paginate")),
                max_items=int(max_items) if max_items else None,
            )
        }

    # ------------------------------------------------------------ home / search
    @api.get("/home/counts")
    def counts(req: Request, refresh: bool = False):
        b, region = ctx(req)
        data = st.key_resources(b, region, max_age=0 if refresh else 30)
        return [{k: v for k, v in d.items() if k != "items"} for d in data]

    @api.get("/search")
    def search(req: Request, q: str = ""):
        b, region = ctx(req)
        ql = q.strip().lower()
        if not ql:
            return {"services": [], "resources": []}
        svcs = []
        for s in st.registry.services(b.cfg.name):
            hay = f"{s['name']} {s['fullName']} {s['shortName']}".lower()
            if ql in hay:
                score = 0 if s["name"] == ql or s["shortName"].lower() == ql else 1 if s["name"].startswith(ql) else 2
                svcs.append((score, s))
        svcs.sort(key=lambda x: (x[0], x[1]["status"] != "supported", x[1]["name"]))
        res = []
        for group in st.key_resources(b, region):
            for it in group["items"]:
                text = f"{it['id'] or ''} {it['arn'] or ''}".lower()
                if ql in text:
                    res.append(
                        {"service": group["service"], "resource": group["resource"], "label": group["label"], **it}
                    )
        return {"services": [s for _, s in svcs[:20]], "resources": res[:50]}

    app.include_router(api)

    from .plugins import register_plugins

    register_plugins(app, st)

    # ------------------------------------------------------------ frontend
    static_dir = Path(str(ires.files("clouddeck").joinpath("static")))
    index = static_dir / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404)
        f = (static_dir / path).resolve()
        if path and f.is_file() and static_dir.resolve() in f.parents:
            headers = {"Cache-Control": "public, max-age=31536000, immutable"} if path.startswith("assets/") else {}
            return FileResponse(f, headers=headers)
        if index.is_file():
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return Response(
            "CloudDeck frontend is not built. Run `npm run build` in frontend/.",
            media_type="text/plain",
            status_code=503,
        )

    return app
