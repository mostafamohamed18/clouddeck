import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";
import Table from "@cloudscape-design/components/table";

/** Read-only tags table; accepts [{Key,Value}], [{key,value}] or a {k: v} map. */
export function Tags({ tags, loading }: { tags: unknown; loading?: boolean }) {
  const rows: { k: string; v: string }[] = Array.isArray(tags)
    ? tags.map((t: Record<string, unknown>) => ({ k: String(t.Key ?? t.key ?? t.TagKey ?? ""), v: String(t.Value ?? t.value ?? t.TagValue ?? "") }))
    : tags && typeof tags === "object"
      ? Object.entries(tags as Record<string, unknown>).map(([k, v]) => ({ k, v: String(v) }))
      : [];
  return (
    <Table
      header={<Header variant="h2" counter={`(${rows.length})`}>Tags</Header>}
      items={rows}
      loading={loading}
      columnDefinitions={[
        { id: "k", header: "Key", cell: (r) => r.k },
        { id: "v", header: "Value", cell: (r) => r.v || "-" },
      ]}
      empty={<Box color="text-body-secondary">No tags.</Box>}
    />
  );
}
