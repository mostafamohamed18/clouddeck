"""Feature gaps: options of an operation that the emulator does not implement.

An emulator may implement an operation but not every option of it; AWS Emulator then
answers HTTP 501 "operation CreateVpc with a VPC encryption control configuration is
scaffolded but not implemented". This module maps such feature phrases onto the
operation's input members (possibly nested), so the UI can flag those fields.

Gaps are recorded only from real 501 answers ("confirmed"), persisted in the state
directory so they survive restarts. (Scanning the emulator binary for such phrases was
tried and rejected: it named options that work and missed ones that don't.)
"""

from __future__ import annotations

import json
import re
import threading
import time
from pathlib import Path
from typing import Any

STOP = {
    "a",
    "an",
    "the",
    "with",
    "for",
    "on",
    "of",
    "or",
    "and",
    "to",
    "as",
    "from",
    "in",
    "that",
    "is",
    "configuration",
    "configurations",
    "specification",
    "specifications",
    "settings",
    "setting",
    "option",
    "options",
    "parameter",
    "parameters",
    "request",
    "requested",
    "chosen",
    "uses",
}
SYNONYMS = {"ipv6": "ipv6", "ip": "ip", "dns": "dns", "mfa": "mfa", "pool": "pool"}

FEATURE_501 = re.compile(r"^operation (?P<op>[A-Za-z0-9]+) (?P<prep>with|for) (?P<feat>.+?) is scaffolded", re.I)


def tokens(text: str) -> list[str]:
    """Lowercase word tokens; CamelCase is split (VpcEncryptionControl -> vpc encryption control)."""
    t = re.sub(r"IPv([46])", r" Ipv\1 ", text)
    t = re.sub(r"\b(IPAM|VPC|DNS|MFA|KMS|ARN|CIDR|ACL)\b", lambda m: " " + m.group(1).capitalize() + " ", t)
    t = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", t)
    words = re.findall(r"[a-z0-9]+", t.lower())
    return [SYNONYMS.get(w, w) for w in words if w not in STOP]


def _walk(shape, path: str, depth: int, seen: tuple, out: list) -> None:
    if depth > 3 or shape is None:
        return
    if shape.type_name == "structure":
        if shape.name in seen:
            return
        for name, m in shape.members.items():
            p = f"{path}.{name}" if path else name
            out.append((p, name, m))
            _walk(m, p, depth + 1, seen + (shape.name,), out)
    elif shape.type_name == "list":
        _walk(shape.member, f"{path}[]", depth, seen, out)


def map_feature(op_model, feature: str) -> list[str]:
    """Best input member path(s) for a feature phrase, or [] if nothing fits well."""
    ftoks = set(tokens(feature))
    if not ftoks or op_model.input_shape is None:
        return []
    cands: list[tuple[float, int, str]] = []
    paths: list = []
    _walk(op_model.input_shape, "", 0, (), paths)
    for path, name, _shape in paths:
        mt = tokens(name)
        if not mt:
            continue
        hit = sum(1 for t in mt if t in ftoks)
        # Strict: every word of the member name must appear in the phrase, and at least two.
        # A wrong mark on a field that works is worse than no mark (the op-level note remains).
        if hit == len(mt) and hit >= 2:
            cands.append((hit / len(ftoks), hit, path))
    if not cands:
        return []
    cands.sort(key=lambda c: (-c[0], -c[1], c[2].count(".")))
    best = [c for c in cands if c[:2] == cands[0][:2]]
    depth = min(c[2].count(".") + c[2].count("[]") for c in best)
    return [c[2] for c in best if c[2].count(".") + c[2].count("[]") == depth][:2]


def parse_feature_501(op: str, message: str) -> str | None:
    """'operation CreateVpc with a VPC encryption control configuration is scaffolded...' -> phrase."""
    m = FEATURE_501.match((message or "").strip())
    if not m or m.group("op").lower() != op.lower():
        return None
    return f"{m.group('prep').lower()} {m.group('feat').strip()}"


class FeatureGaps:
    """Per-endpoint store of confirmed gaps, persisted as JSON in the state directory."""

    def __init__(self, state_dir: str | None):
        self._lock = threading.Lock()
        self._file = Path(state_dir) / "feature-gaps.json" if state_dir else None
        self.confirmed: dict[str, dict[str, list[dict]]] = {}  # endpoint -> "svc.Op" -> [...]
        if self._file and self._file.is_file():
            try:
                self.confirmed = json.loads(self._file.read_text())
            except (OSError, ValueError):
                self.confirmed = {}

    def learn(self, endpoint: str, service: str, op_model, message: str) -> dict | None:
        feat = parse_feature_501(op_model.name, message)
        if not feat:
            return None
        entry = {
            "feature": feat,
            "members": map_feature(op_model, feat),
            "message": message,
            "learnedAt": int(time.time()),
        }
        key = f"{service}.{op_model.name}"
        with self._lock:
            lst = self.confirmed.setdefault(endpoint, {}).setdefault(key, [])
            if not any(e["feature"] == feat for e in lst):
                lst.append(entry)
                self._save()
        return entry

    def _save(self) -> None:
        if not self._file:
            return
        try:
            self._file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self._file.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.confirmed, indent=1, sort_keys=True))
            tmp.replace(self._file)
        except OSError:
            pass  # read-only state dir: keep in memory only

    def for_op(self, endpoint: str, service: str, op: str) -> list[dict[str, Any]]:
        return list(self.confirmed.get(endpoint, {}).get(f"{service}.{op}", []))
