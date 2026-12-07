"""S3 plugin: streaming upload/download and recursive prefix delete for the object browser."""

from __future__ import annotations

from urllib.parse import quote

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Body, File, Form, Request, UploadFile
from fastapi.responses import StreamingResponse

from ..app import ApiError
from ..backends import is_unsupported

CHUNK = 1024 * 1024


def _err(e: Exception) -> ApiError:
    if isinstance(e, ClientError):
        if is_unsupported(e):
            return ApiError(
                501,
                "NotSupported",
                "not supported by this emulator",
                notSupported=True,
                upstreamMessage=e.response.get("Error", {}).get("Message"),
            )
        err = e.response.get("Error", {})
        status = e.response.get("ResponseMetadata", {}).get("HTTPStatusCode") or 400
        return ApiError(status, err.get("Code") or "ClientError", err.get("Message") or str(e))
    return ApiError(502, type(e).__name__, str(e))


def register(app, st) -> None:
    r = APIRouter(prefix="/api/plugins/s3")

    def writable():
        if st.settings.read_only:
            raise ApiError(403, "ReadOnlyMode", "CloudDeck is running in read-only mode")

    @r.get("/download")
    def download(req: Request, bucket: str, key: str):
        b, region = st.ctx(req)
        try:
            obj = b.run(lambda: b.client("s3", region).get_object(Bucket=bucket, Key=key))
        except (ClientError, BotoCoreError) as e:
            raise _err(e) from None
        body = obj["Body"]

        def stream():
            try:
                while chunk := body.read(CHUNK):
                    yield chunk
            finally:
                body.close()

        name = key.rstrip("/").rsplit("/", 1)[-1] or "download"
        headers = {
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}",
            "X-Content-Type-Options": "nosniff",
        }
        if obj.get("ContentLength") is not None:
            headers["Content-Length"] = str(obj["ContentLength"])
        # Always download (never render) to avoid serving active content from the console origin.
        return StreamingResponse(stream(), media_type="application/octet-stream", headers=headers)

    @r.post("/upload")
    def upload(req: Request, bucket: str = Form(...), prefix: str = Form(""), files: list[UploadFile] = File(...)):
        writable()
        b, region = st.ctx(req)
        if prefix and not prefix.endswith("/"):
            prefix += "/"
        done = []
        for f in files:
            # Browsers send folder uploads as relative paths ("dir/sub/file.txt").
            name = (f.filename or "file").replace("\\", "/").lstrip("/")
            if ".." in name.split("/"):
                raise ApiError(400, "BadFileName", f"invalid file name {f.filename!r}")
            key = prefix + name
            extra = {"ContentType": f.content_type} if f.content_type else {}

            def put(f=f, key=key, extra=extra):
                f.file.seek(0)  # a retry after a credential reload re-reads from the start
                b.client("s3", region).put_object(Bucket=bucket, Key=key, Body=f.file, **extra)

            try:
                b.run(put)
            except (ClientError, BotoCoreError) as e:
                raise _err(e) from None
            done.append(key)
        return {"uploaded": done}

    @r.post("/delete-prefix")
    def delete_prefix(req: Request, body: dict = Body(...)):
        """Delete every object under a folder prefix ("a/b/"), or all objects when emptying a bucket."""
        writable()
        b, region = st.ctx(req)
        bucket, prefix = str(body.get("bucket", "")), str(body.get("prefix", ""))
        if not bucket:
            raise ApiError(400, "BadRequest", "bucket is required")
        if prefix == "" and body.get("emptyBucket") is not True:
            raise ApiError(400, "BadRequest", "set emptyBucket=true to delete every object in the bucket")
        if prefix and not prefix.endswith("/"):
            raise ApiError(400, "BadRequest", "prefix must end with '/'")
        deleted, errors = 0, []
        try:
            b.run(lambda: b.client("s3", region).head_bucket(Bucket=bucket))  # refresh creds up front
            c = b.client("s3", region)
            for page in c.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
                keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
                if not keys:
                    continue
                out = c.delete_objects(Bucket=bucket, Delete={"Objects": keys, "Quiet": True})
                errs = out.get("Errors", [])
                errors += [f"{e.get('Key')}: {e.get('Message')}" for e in errs]
                deleted += len(keys) - len(errs)
        except (ClientError, BotoCoreError) as e:
            raise _err(e) from None
        return {"deleted": deleted, "errors": errors[:20]}

    app.include_router(r)
