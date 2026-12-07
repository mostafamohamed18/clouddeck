"""Layer-2 backend plugins: extra endpoints a hand-built service page needs
(e.g. streaming S3 uploads/downloads). Each plugin module exposes
`register(app, state)`; modules are listed in PLUGINS."""

from __future__ import annotations

import importlib

PLUGINS: list[str] = ["s3", "lambda_"]


def register_plugins(app, state) -> None:
    for name in PLUGINS:
        importlib.import_module(f"{__name__}.{name}").register(app, state)
