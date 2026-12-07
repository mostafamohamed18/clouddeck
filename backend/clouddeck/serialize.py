"""Make boto responses JSON-safe."""

from __future__ import annotations

import base64
import datetime as dt
from decimal import Decimal
from typing import Any

MAX_STREAM_BYTES = 1024 * 1024


def jsonable(v: Any) -> Any:
    if isinstance(v, dict):
        return {str(k): jsonable(x) for k, x in v.items() if k != "ResponseMetadata"}
    if isinstance(v, (list, tuple, set)):
        return [jsonable(x) for x in v]
    if isinstance(v, (dt.datetime, dt.date)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, (bytes, bytearray)):
        try:
            return bytes(v).decode("utf-8")
        except UnicodeDecodeError:
            return {"$base64": base64.b64encode(bytes(v)).decode()}
    if hasattr(v, "read") and hasattr(v, "close"):  # StreamingBody
        try:
            data = v.read(MAX_STREAM_BYTES + 1)
        finally:
            v.close()
        out = jsonable(data[:MAX_STREAM_BYTES])
        if len(data) > MAX_STREAM_BYTES:
            return {"$truncated": True, "content": out}
        return out
    if hasattr(v, "__iter__") and type(v).__name__ == "EventStream":
        return {"$eventStream": True}
    return v


def decode_blobs(shape: Any, v: Any, depth: int = 0) -> Any:
    """Turn {"$base64": "..."} into bytes wherever the input shape expects a blob
    (the inverse of jsonable), e.g. a Lambda deployment package."""
    if shape is None or depth > 20:
        return v
    t = shape.type_name
    if t == "blob" and isinstance(v, dict) and set(v) == {"$base64"}:
        try:
            return base64.b64decode(v["$base64"], validate=True)
        except (ValueError, TypeError):
            return v
    if t == "structure" and isinstance(v, dict):
        return {k: decode_blobs(shape.members.get(k), x, depth + 1) for k, x in v.items()}
    if t == "list" and isinstance(v, list):
        return [decode_blobs(shape.member, x, depth + 1) for x in v]
    if t == "map" and isinstance(v, dict):
        return {k: decode_blobs(shape.value, x, depth + 1) for k, x in v.items()}
    return v
