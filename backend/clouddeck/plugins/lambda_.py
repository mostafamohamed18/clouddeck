"""Lambda plugin: read a function's deployment package as files, and build a zip from files.

The package URL that GetFunction returns points at the emulator itself; it is fetched here
(with the emulator's CA) because the browser can't reach or trust it directly. Only URLs on
the configured endpoint's own origin are fetched.
"""

from __future__ import annotations

import base64
import io
import zipfile
from urllib.parse import urlsplit

import httpx
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Body, Request

from ..app import ApiError
from .s3 import _err

MAX_ZIP = 50 * 1024 * 1024
MAX_TEXT = 512 * 1024  # larger files are listed but not opened in the editor


def _origin(u: str) -> tuple[str, str, int | None]:
    p = urlsplit(u)
    return p.scheme, (p.hostname or "").lower(), p.port or (443 if p.scheme == "https" else 80)


def files_from_zip(data: bytes) -> list[dict]:
    out = []
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            entry: dict = {"path": info.filename, "size": info.file_size}
            if info.file_size <= MAX_TEXT:
                raw = z.read(info)
                try:
                    entry["text"] = raw.decode("utf-8")
                except UnicodeDecodeError:
                    entry["base64"] = base64.b64encode(raw).decode()
            out.append(entry)
    return out


def zip_files(files: list[dict]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            path = str(f.get("path", "")).replace("\\", "/").lstrip("/")
            if not path or ".." in path.split("/"):
                raise ApiError(400, "BadFileName", f"invalid file name {f.get('path')!r}")
            if "text" in f:
                data = str(f["text"]).encode("utf-8")
            elif "base64" in f:
                data = base64.b64decode(f["base64"])
            else:
                raise ApiError(400, "BadFile", f"file {path!r} has no content")
            info = zipfile.ZipInfo(path, date_time=(2020, 1, 1, 0, 0, 0))
            info.external_attr = 0o644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data)
    return buf.getvalue()


def register(app, st) -> None:
    r = APIRouter(prefix="/api/plugins/lambda")

    @r.get("/code")
    def code(req: Request, function: str, qualifier: str | None = None):
        b, region = st.ctx(req)
        params = {"FunctionName": function, **({"Qualifier": qualifier} if qualifier else {})}
        try:
            fn = b.run(lambda: b.client("lambda", region).get_function(**params))
        except (ClientError, BotoCoreError) as e:
            raise _err(e) from None
        loc = (fn.get("Code") or {}).get("Location")
        if not loc:
            return {
                "packageType": fn.get("Configuration", {}).get("PackageType"),
                "files": [],
                "note": "no code location",
            }
        if _origin(loc) != _origin(b.cfg.url):
            return {"files": [], "note": "code is stored outside the emulator endpoint; not fetched"}
        try:
            with httpx.Client(verify=b.verify, timeout=60) as h:
                resp = h.get(loc)
                resp.raise_for_status()
                data = resp.content
        except httpx.HTTPError as e:
            raise ApiError(502, "CodeDownloadFailed", f"could not download the deployment package: {e}") from None
        if len(data) > MAX_ZIP:
            raise ApiError(413, "PackageTooLarge", "deployment package is larger than 50 MB")
        try:
            return {"files": files_from_zip(data), "size": len(data)}
        except zipfile.BadZipFile:
            raise ApiError(502, "BadZip", "the deployment package is not a zip file") from None

    @r.post("/zip")
    def make_zip(body: dict = Body(...)):
        files = body.get("files")
        if not isinstance(files, list) or not files:
            raise ApiError(400, "BadRequest", "files must be a non-empty list")
        data = zip_files(files)
        if len(data) > MAX_ZIP:
            raise ApiError(413, "PackageTooLarge", "deployment package is larger than 50 MB")
        return {"zip": {"$base64": base64.b64encode(data).decode()}, "size": len(data)}

    app.include_router(r)
