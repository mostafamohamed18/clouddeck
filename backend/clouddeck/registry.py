"""Service registry: probed support data (services.json) + resource types derived
from botocore service models + support detected at runtime (HTTP 501)."""

from __future__ import annotations

import functools
import html
import json
import re
import threading
from importlib import resources as ires
from pathlib import Path
from typing import Any

import botocore
import botocore.session

READ_PREFIXES = (
    "List",
    "Describe",
    "Get",
    "Search",
    "Head",
    "Lookup",
    "BatchGet",
    "Query",
    "Scan",
    "Select",
    "Check",
    "Estimate",
    "Preview",
    "Validate",
    "Test",
    "Simulate",
    "Filter",
    "Download",
    "Export",
    "Verify",
)
ALWAYS_READ = {"GetCallerIdentity"}
NOISE_LIST_OPS = re.compile(r"^(ListTags.*|ListTagsForResource|DescribeTags|ListTagKeys|ListTagValues)$")
TAG_OPS = (
    "ListTagsForResource",
    "ListTags",
    "ListTagsOfResource",
    "ListResourceTags",
    "DescribeTags",
    "GetTags",
    "ListTagsForStream",
    "ListQueueTags",
    "GetBucketTagging",
    "ListTagsLogGroup",
)
PAGE_KEYS = {
    "NextToken",
    "nextToken",
    "Marker",
    "NextMarker",
    "ContinuationToken",
    "NextContinuationToken",
    "IsTruncated",
    "MaxResults",
    "MaxItems",
    "Limit",
    "PageToken",
    "NextPageToken",
    "ResponseMetadata",
    "LastEvaluatedKey",
    "LastEvaluatedTableName",
    "KeyCount",
}


def is_read_op(name: str) -> bool:
    return name in ALWAYS_READ or name.startswith(READ_PREFIXES)


def clean_doc(doc: str | None, limit: int = 400) -> str:
    if not doc:
        return ""
    t = re.sub(r"<[^>]+>", " ", doc)
    t = html.unescape(re.sub(r"\s+", " ", t)).strip()
    return t if len(t) <= limit else t[: limit - 1].rsplit(" ", 1)[0] + "…"


def singulars(noun: str) -> list[str]:
    out = []
    if noun.endswith("ies"):
        out.append(noun[:-3] + "y")
    if noun.endswith(("sses", "xes", "ches", "shes", "uses", "ases")):
        out.append(noun[:-2])
    if noun.endswith("s") and not noun.endswith("ss"):
        out.append(noun[:-1])
    if noun.endswith("Names") or noun.endswith("Ids") or noun.endswith("Arns") or noun.endswith("Urls"):
        base = re.sub(r"(Names|Ids|Arns|Urls)$", "", noun)
        out.append(base)
    out.append(noun)
    seen, res = set(), []
    for x in out:
        if x and x not in seen:
            seen.add(x)
            res.append(x)
    return res


def humanize(name: str) -> str:
    s = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", name)
    return s.strip()


class Registry:
    def __init__(self, registry_file: str | None = None):
        self._session = botocore.session.get_session()
        if registry_file:
            data = json.loads(Path(registry_file).read_text())
        else:
            data = json.loads(ires.files("clouddeck").joinpath("data/services.json").read_text())
        self.meta = {k: v for k, v in data.items() if k != "services"}
        self.probed: dict[str, dict] = data.get("services", {})
        self.examples: dict[str, dict] = {
            k: v
            for k, v in json.loads(ires.files("clouddeck").joinpath("data/examples.json").read_text()).items()
            if not k.startswith("_")
        }
        self.constraints: dict[str, dict] = {
            k: v
            for k, v in json.loads(ires.files("clouddeck").joinpath("data/constraints.json").read_text()).items()
            if not k.startswith("_")
        }
        self.available = set(self._session.get_available_services())
        self._runtime: dict[tuple[str, str, str], str] = {}  # (endpoint, svc, op) -> status
        self._lock = threading.Lock()

    # -------------------------------------------------------------- runtime
    def mark(self, endpoint: str, service: str, op: str, status: str) -> None:
        with self._lock:
            self._runtime[(endpoint, service, op)] = status

    def op_status(self, endpoint: str, service: str, op: str) -> str:
        rt = self._runtime.get((endpoint, service, op))
        if rt:
            return rt
        return self.probed.get(service, {}).get("operations", {}).get(op, "unprobed")

    def service_status(self, endpoint: str, service: str) -> str:
        rts = [v for (e, s, _), v in self._runtime.items() if e == endpoint and s == service]
        if "supported" in rts:
            return "supported"
        return self.probed.get(service, {}).get("status", "unknown")

    # -------------------------------------------------------------- models
    @functools.lru_cache(maxsize=512)
    def model(self, service: str):
        return self._session.get_service_model(service)

    def regions(self) -> list[str]:
        return sorted(self._session.get_available_regions("ec2")) or ["us-east-1"]

    def services(self, endpoint: str) -> list[dict[str, Any]]:
        out = []
        for name in sorted(self.available):
            p = self.probed.get(name, {})
            if p:
                full, cat = p.get("fullName", name), p.get("category", "Other")
            else:
                m = self.model(name)
                full, cat = m.metadata.get("serviceFullName", name), "Other"
            out.append(
                {
                    "name": name,
                    "fullName": full,
                    "shortName": short_name(full, p.get("abbrev", "")),
                    "category": cat,
                    "status": self.service_status(endpoint, name),
                }
            )
        return out

    def service_detail(self, endpoint: str, service: str) -> dict[str, Any]:
        m = self.model(service)
        p = self.probed.get(service, {})
        ops = []
        for o in m.operation_names:
            om = m.operation_model(o)
            ops.append(
                {
                    "name": o,
                    "read": is_read_op(o),
                    "status": self.op_status(endpoint, service, o),
                    "paginated": self.can_paginate(service, o),
                    "doc": clean_doc(om.documentation, 200),
                    "streamingOutput": bool(om.has_streaming_output),
                }
            )
        return {
            "name": service,
            "fullName": m.metadata.get("serviceFullName", service),
            "shortName": short_name(m.metadata.get("serviceFullName", service), p.get("abbrev", "")),
            "category": p.get("category", "Other"),
            "status": self.service_status(endpoint, service),
            "apiVersion": m.api_version,
            "protocol": m.protocol,
            "global": bool(p.get("global")),
            "resources": self.resources(service),
            "operations": ops,
        }

    @functools.lru_cache(maxsize=512)
    def _paginators(self, service: str) -> dict:
        try:
            return self._session.get_paginator_model(service)._paginator_config
        except Exception:  # noqa: BLE001
            return {}

    def can_paginate(self, service: str, op: str) -> bool:
        return op in self._paginators(service)

    # -------------------------------------------------------------- resources
    @functools.lru_cache(maxsize=512)
    def resources(self, service: str) -> list[dict[str, Any]]:
        m = self.model(service)
        names = set(m.operation_names)
        found: dict[str, dict] = {}
        for op in sorted(m.operation_names):
            paged_get = op.startswith("Get") and self.can_paginate(service, op)  # e.g. apigateway GetRestApis
            if not (op.startswith(("List", "Describe")) or paged_get) or NOISE_LIST_OPS.match(op):
                continue
            om = m.operation_model(op)
            if om.has_streaming_output or not om.output_shape:
                continue
            noun = op[4:] if op.startswith("List") else op[3:] if op.startswith("Get") else op[8:]
            if not noun:
                continue
            item_key, item_shape = self._pick_list_member(om.output_shape, noun)
            if not item_key:
                continue
            required = list(om.input_shape.required_members) if om.input_shape else []
            sing = singulars(noun)
            # If both ListX and DescribeX exist, keep the one with fewer required inputs / List first.
            key = sing[0] if sing else noun
            res = {
                "id": key,
                "label": humanize(noun),
                "singular": humanize(sing[0]) if sing else humanize(noun),
                "listOp": op,
                "listRequires": required,
                "itemKey": item_key,
                "itemIsScalar": item_shape.type_name != "structure",
                "paginated": self.can_paginate(service, op),
                "columns": self._columns(item_shape),
                "idField": None,
                "arnField": None,
                "getOp": None,
                "createOp": None,
                "updateOp": None,
                "deleteOp": None,
                "tagsOp": None,
                "fieldMap": {},
                "defaults": {},
                "_sing": sing,
            }
            if item_shape.type_name == "structure":
                res["idField"] = self._id_field(item_shape, sing)
                if res["idField"]:
                    res["columns"] = [res["idField"]] + [c for c in res["columns"] if c != res["idField"]][:6]
                strs = [f for f, sh in item_shape.members.items() if sh.type_name == "string"]
                pref = [f"{x}Arn" for x in sing] + ["Arn", "arn", "ResourceArn"]
                res["arnField"] = next((f for f in pref if f in strs), None) or next(
                    (
                        f
                        for f in strs
                        if f.lower().endswith("arn")
                        and len(f) <= 3 + max(len(x) for x in sing)
                        and any(f.startswith(x) for x in sing)
                    ),
                    None,
                )
            for s in sing:
                for cand in (f"Get{s}", f"Describe{s}", f"Get{s}Attributes", f"Get{s}Configuration"):
                    if cand in names and cand != op and not res["getOp"]:
                        res["getOp"] = cand
                for cand in (f"Create{s}", f"Put{s}", f"Register{s}", f"Run{s}", f"Allocate{s}", f"Import{s}"):
                    if cand in names and not res["createOp"]:
                        res["createOp"] = cand
                for cand in (
                    f"Update{s}",
                    f"Modify{s}",
                    f"Update{s}Configuration",
                    f"Set{s}Attributes",
                    f"Modify{s}Attribute",
                    f"Modify{s}Attributes",
                ):
                    if cand in names and not res["updateOp"]:
                        res["updateOp"] = cand
                for cand in (f"Delete{s}", f"Deregister{s}", f"Terminate{s}", f"Release{s}", f"Remove{s}"):
                    if cand in names and not res["deleteOp"]:
                        res["deleteOp"] = cand
            for t in TAG_OPS:
                if t in names:
                    res["tagsOp"] = t
                    break
            # Field mapping from list item to each op's required inputs.
            for k in ("getOp", "updateOp", "deleteOp", "tagsOp"):
                if res[k]:
                    fm = self._map_fields(m, res[k], item_shape, res, strict=(k == "tagsOp"), partial=(k == "updateOp"))
                    if fm is None:
                        res[k] = None
                    else:
                        res["fieldMap"][res[k]] = fm
            if res["getOp"]:
                d = self._get_defaults(m, res["getOp"])
                if d:
                    res["defaults"][res["getOp"]] = d
            res.pop("_sing")
            prev = found.get(key)
            rank = (len(required), not op.startswith("List"))
            if prev is None or rank < (len(prev["listRequires"]), not prev["listOp"].startswith("List")):
                found[key] = res
        return sorted(found.values(), key=lambda r: (len(r["listRequires"]) > 0, r["label"]))

    def _get_defaults(self, m, op: str) -> dict[str, Any]:
        """Optional inputs a Get op needs to return anything useful (SQS/SNS-style
        `AttributeNames: ["All"]`)."""
        inp = m.operation_model(op).input_shape
        out: dict[str, Any] = {}
        if inp is None:
            return out
        for name, sh in inp.members.items():
            if name in inp.required_members or sh.type_name != "list":
                continue
            enum = getattr(sh.member, "enum", None) or []
            if name in ("AttributeNames", "MessageAttributeNames") and "All" in enum:
                out[name] = ["All"]
        return out

    def _pick_list_member(self, out_shape, noun: str):
        cands = []
        for name, sh in out_shape.members.items():
            if name in PAGE_KEYS or sh.type_name != "list":
                continue
            score = 0
            if name.lower() == noun.lower():
                score += 10
            elif noun.lower() in name.lower() or name.lower() in noun.lower():
                score += 5
            if sh.member.type_name == "structure":
                score += 1
            cands.append((score, name, sh.member))
        if not cands:
            return None, None
        cands.sort(key=lambda c: -c[0])
        return cands[0][1], cands[0][2]

    def _columns(self, item_shape) -> list[str]:
        if item_shape.type_name != "structure":
            return []
        scal = [
            n
            for n, s in item_shape.members.items()
            if s.type_name in ("string", "integer", "long", "boolean", "timestamp", "double", "float")
        ]

        def rank(n: str) -> tuple:
            low = n.lower()
            return (
                0
                if low.endswith("name")
                else 1
                if low.endswith("id")
                else 2
                if "status" in low or "state" in low
                else 3
                if "time" in low or "date" in low
                else 5
                if low.endswith("arn")
                else 4,
                n,
            )

        return sorted(scal, key=rank)[:7]

    def _id_field(self, item_shape, sing: list[str]) -> str | None:
        members = {f: sh for f, sh in item_shape.members.items() if sh.type_name == "string"}
        order = [f"{x}{suf}" for suf in ("Name", "Id", "Identifier") for x in sing]
        order += ["Name", "Id", "name", "id", "Identifier", "Key", "Url"]
        order += [f"{x}Arn" for x in sing] + ["Arn", "arn"]
        for f in order:
            if f in members:
                return f
        for f in members:
            if f.lower().endswith(("name", "id")):
                return f
        return None

    def _map_fields(
        self, m, op: str, item_shape, res, strict: bool = False, partial: bool = False
    ) -> dict[str, str] | None:
        """Map each required input of `op` to a list-item field ("$item" for scalar items).
        Inputs named in the list op's own required inputs map to "$parent.<name>".
        partial=True (update ops): inputs that cannot be mapped are left to the user's form."""
        om = m.operation_model(op)
        req = list(om.input_shape.required_members) if om.input_shape else []
        fm: dict[str, str] = {}
        fields = list(item_shape.members) if item_shape.type_name == "structure" else []
        low = {f.lower(): f for f in fields}
        if strict and item_shape.type_name != "structure":
            return None
        for r in req:
            if r in res["listRequires"]:
                fm[r] = f"$parent.{r}"
            elif item_shape.type_name != "structure":
                own = [x for x in req if x not in res["listRequires"]]
                if len(own) == 1:
                    fm[r] = "$item"
                elif partial and "$item" not in fm.values() and r.lower().endswith(("url", "name", "id", "arn")):
                    fm[r] = "$item"
                elif not partial:
                    return None
            elif r in item_shape.members:
                fm[r] = r
            elif r.lower() in low:
                fm[r] = low[r.lower()]
            elif (r.lower().endswith("arn") or (strict and r in ("Resource", "ResourceId"))) and res.get("arnField"):
                fm[r] = res["arnField"]
            elif strict:
                return None
            elif res.get("idField") and (
                r in res["_sing"]
                or (
                    r.lower().endswith(("name", "id", "identifier"))
                    and (not partial or r in ("Name", "Id") or any(r.startswith(x) for x in res["_sing"]))
                )
            ):
                fm[r] = res["idField"]
            elif not partial:
                return None
        # Optional inputs that name this resource exactly (e.g. EC2 DeleteKeyPair(KeyPairId)).
        if om.input_shape and item_shape.type_name == "structure":
            for f in (res.get("idField"), res.get("arnField")):
                if f and f in om.input_shape.members and f not in fm:
                    fm[f] = f
        if not any(not v.startswith("$parent.") for v in fm.values()):
            return None  # nothing identifies the item: never call with empty/parent-only params
        return fm

    # -------------------------------------------------------------- shapes
    def input_shape(self, service: str, op: str) -> dict[str, Any]:
        om = self.model(service).operation_model(op)
        shapes: dict[str, Any] = {}
        root = self._ser(om.input_shape, shapes) if om.input_shape else None
        return {
            "operation": op,
            "root": root,
            "shapes": shapes,
            "doc": clean_doc(om.documentation, 800),
            "read": is_read_op(op),
            "constraints": self.constraints.get(f"{service}.{op}", {}),
            "example": self.examples.get(f"{service}.{op}", {}),
        }

    def _ser(self, sh, shapes: dict) -> str:
        name = sh.name
        if name in shapes:
            return name
        d: dict[str, Any] = {"type": sh.type_name}
        shapes[name] = d
        md = sh.metadata
        for k in ("min", "max", "pattern"):
            if k in md:
                d[k] = md[k]
        if sh.type_name == "string" and sh.enum:
            d["enum"] = list(sh.enum)
        if sh.type_name == "structure":
            d["required"] = list(sh.required_members)
            d["members"] = {}
            for mn, ms in sh.members.items():
                d["members"][mn] = {
                    "shape": self._ser(ms, shapes),
                    "doc": clean_doc(ms.documentation, 300),
                    "sensitive": bool(ms.metadata.get("sensitive")),
                }
            if getattr(sh, "is_document_type", False):
                d["type"] = "document"
        elif sh.type_name == "list":
            d["member"] = self._ser(sh.member, shapes)
        elif sh.type_name == "map":
            d["key"] = self._ser(sh.key, shapes)
            d["value"] = self._ser(sh.value, shapes)
        return name


def short_name(full: str, abbrev: str) -> str:
    s = abbrev or full
    s = re.sub(r"^(Amazon|AWS)\s+", "", s)
    return s.strip()
