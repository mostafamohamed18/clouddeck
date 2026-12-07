import type { ResourceDef } from "./api";

export type Item = Record<string, unknown> | string;

/** Values an item carries in URLs: the fields any fieldMap references, plus parents. */
export function itemRef(r: ResourceDef, item: Item, parent: Record<string, string>): Record<string, string> {
  const q: Record<string, string> = {};
  if (typeof item !== "object") {
    q["$item"] = String(item);
  } else {
    const fields = new Set<string>();
    if (r.idField) fields.add(r.idField);
    if (r.arnField) fields.add(r.arnField);
    for (const fm of Object.values(r.fieldMap)) for (const v of Object.values(fm)) if (!v.startsWith("$")) fields.add(v);
    for (const f of fields) {
      const v = item[f];
      if (v !== undefined && v !== null && typeof v !== "object") q[f] = String(v);
    }
  }
  for (const [k, v] of Object.entries(parent)) q[`$parent.${k}`] = v;
  return q;
}

/** Build operation params from a fieldMap and an item reference. Returns null if incomplete. */
export function paramsFor(r: ResourceDef, op: string | null, ref: Record<string, string>): Record<string, string> | null {
  if (!op) return null;
  const fm = r.fieldMap[op];
  if (!fm) return null;
  const out: Record<string, string> = {};
  for (const [param, src] of Object.entries(fm)) {
    const v = ref[src];
    if (v === undefined || v === "") return null;
    out[param] = v;
  }
  return out;
}

export function itemLabel(r: ResourceDef, item: Item): string {
  if (typeof item !== "object") return shortId(String(item));
  const id = r.idField ? item[r.idField] : undefined;
  if (id !== undefined && id !== null) return String(id);
  const nameTag = Array.isArray(item.Tags)
    ? (item.Tags as { Key?: string; Value?: string }[]).find((t) => t.Key === "Name")?.Value
    : undefined;
  return nameTag ?? JSON.stringify(item).slice(0, 60);
}

/** Queue URLs etc.: show the last path segment. */
export function shortId(s: string): string {
  if (/^https?:\/\//.test(s)) return s.replace(/\/+$/, "").split("/").pop() || s;
  return s;
}

export function refLabel(ref: Record<string, string>, r: ResourceDef): string {
  if (ref["$item"]) return shortId(ref["$item"]);
  return (r.idField && ref[r.idField]) || (r.arnField && ref[r.arnField]) || Object.values(ref)[0] || "";
}

export function toQuery(ref: Record<string, string>): string {
  return new URLSearchParams(ref).toString();
}
export function fromQuery(search: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(search).entries());
}
export function parentFrom(ref: Record<string, string>): Record<string, string> {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(ref)) if (k.startsWith("$parent.")) p[k.slice(8)] = v;
  return p;
}

const TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
export function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "-";
  if (typeof v === "string" && TS_RE.test(v)) {
    const d = new Date(v);
    return isNaN(d.getTime()) ? v : d.toLocaleString();
  }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export type StatusKind = "success" | "error" | "warning" | "info" | "stopped" | "pending" | "in-progress";
export function statusKind(v: string): StatusKind {
  const s = v.toLowerCase();
  if (/(fail|error|unhealthy|impaired|rollback_complete|denied|invalid)/.test(s)) return "error";
  if (/(pending|creating|updating|deleting|starting|stopping|in_progress|in-progress|provisioning|modifying|rebooting)/.test(s))
    return "in-progress";
  if (/(stopped|terminated|deleted|disabled|inactive|shutting)/.test(s)) return "stopped";
  if (/(warn|degraded|insufficient)/.test(s)) return "warning";
  if (/(available|active|running|enabled|complete|succeeded|ok|healthy|in-use|ready|issued|attached|associated)/.test(s))
    return "success";
  return "info";
}
export function isStatusField(name: string): boolean {
  return /(status|state)$/i.test(name) && !/reason|message|code$/i.test(name);
}

export function humanize(s: string): string {
  return s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
}
