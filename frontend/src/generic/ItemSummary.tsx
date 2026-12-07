import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Table from "@cloudscape-design/components/table";
import Box from "@cloudscape-design/components/box";
import type { ResourceDef } from "../api";
import { Cell } from "../components/Status";
import { humanize, type Item } from "../util";

/** Scalar fields of an item as key/value pairs (nested values summarised). */
export function ItemSummary({ item, r, columns = 3 }: { item: Item | Record<string, unknown>; r?: ResourceDef; columns?: 1 | 2 | 3 | 4 }) {
  if (typeof item !== "object" || item === null)
    return <KeyValuePairs columns={1} items={[{ label: r?.singular ?? "Value", value: String(item) }]} />;
  const entries = Object.entries(item).filter(([k]) => k !== "ResponseMetadata");
  const scalar = entries.filter(([, v]) => v === null || typeof v !== "object");
  const nested = entries.filter(([k, v]) => v !== null && typeof v === "object" && !/^tags?$|^TagList$|^TagSet$/i.test(k));
  const order = (k: string) => (k === r?.idField ? 0 : k === r?.arnField ? 1 : /status|state/i.test(k) ? 2 : 3);
  scalar.sort((a, b) => order(a[0]) - order(b[0]));
  return (
    <KeyValuePairs
      columns={columns}
      items={[
        ...scalar.map(([k, v]) => ({ label: humanize(k), value: <Box variant="span"><Cell field={k} value={v} /></Box> })),
        ...nested.map(([k, v]) => ({
          label: humanize(k),
          value: Array.isArray(v) ? `${v.length} item${v.length === 1 ? "" : "s"} (see JSON)` : `${Object.keys(v as object).length} fields (see JSON)`,
        })),
      ]}
    />
  );
}

export interface Tag {
  key: string;
  value: string;
}

/** Normalise the many tag formats services use. */
export function normalizeTags(v: unknown): Tag[] | null {
  if (!v) return null;
  if (Array.isArray(v))
    return v.map((t: Record<string, unknown>) => ({ key: String(t.Key ?? t.key ?? t.TagKey ?? ""), value: String(t.Value ?? t.value ?? t.TagValue ?? "") }));
  if (typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([key, value]) => ({ key, value: String(value) }));
  return null;
}

export function findTags(obj: unknown): Tag[] | null {
  if (!obj || typeof obj !== "object") return null;
  for (const k of ["Tags", "tags", "TagList", "TagSet", "ResourceTags"]) {
    const t = normalizeTags((obj as Record<string, unknown>)[k]);
    if (t) return t;
  }
  return null;
}

export function TagsTable({ tags, loading }: { tags: Tag[]; loading?: boolean }) {
  return (
    <Table
      variant="embedded"
      loading={loading}
      loadingText="Loading tags"
      items={tags}
      columnDefinitions={[
        { id: "key", header: "Key", cell: (t) => t.key },
        { id: "value", header: "Value", cell: (t) => t.value || "-" },
      ]}
      empty={<Box textAlign="center" color="inherit">No tags</Box>}
    />
  );
}
