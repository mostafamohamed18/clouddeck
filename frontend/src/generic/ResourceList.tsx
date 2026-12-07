import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { RLink } from "../components/RLink";
import { useCollection } from "@cloudscape-design/collection-hooks";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import CollectionPreferences from "@cloudscape-design/components/collection-preferences";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Pagination from "@cloudscape-design/components/pagination";
import PropertyFilter from "@cloudscape-design/components/property-filter";
import SpaceBetween from "@cloudscape-design/components/space-between";
import SplitPanel from "@cloudscape-design/components/split-panel";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import { api, type ResourceDef, type ServiceDetail } from "../api";
import { ErrorAlert, NotSupported, isNotSupported } from "../components/Alerts";
import { Cell } from "../components/Status";
import { PageLayout } from "../shell/Layout";
import { useApp } from "../state";
import { humanize, itemLabel, itemRef, paramsFor, shortId, toQuery, type Item } from "../util";
import { DeleteModal } from "./DeleteModal";
import { useLoader, useService } from "./hooks";
import { ItemSummary } from "./ItemSummary";
import { ServiceNav } from "./ServiceNav";

interface Row {
  __key: string;
  __raw: Item;
  [k: string]: unknown;
}

export function extractItems(r: ResourceDef, data: Record<string, unknown>): Item[] {
  if (r.listOp === "DescribeInstances" && Array.isArray(data.Reservations)) {
    return (data.Reservations as { Instances?: Item[] }[]).flatMap((x) => x.Instances ?? []);
  }
  const v = data[r.itemKey];
  return Array.isArray(v) ? (v as Item[]) : [];
}

function prefsKey(svc: string, res: string) {
  return `clouddeck.prefs.${svc}.${res}`;
}

export default function ResourceList() {
  const { service = "", resource = "" } = useParams();
  const { svc, error: svcErr } = useService(service);
  const r = svc?.resources.find((x) => x.id === resource);
  if (svcErr) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><ErrorAlert error={svcErr} /></PageLayout>;
  if (!svc) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><Box>Loading…</Box></PageLayout>;
  if (!r)
    return (
      <PageLayout breadcrumbs={[{ text: svc.shortName, href: `/s/${service}` }]} navigation={<ServiceNav svc={svc} />}>
        <ErrorAlert error={{ code: "NotFound", message: `${service} has no resource type ${resource}` }} />
      </PageLayout>
    );
  return <ResourceListInner key={`${service}/${resource}`} svc={svc} r={r} />;
}

function ResourceListInner({ svc, r }: { svc: ServiceDetail; r: ResourceDef }) {
  const { meta, flash, visit } = useApp();
  const nav = useNavigate();
  const [search, setSearch] = useSearchParams();
  const parent = useMemo(() => {
    const p: Record<string, string> = {};
    for (const k of r.listRequires) {
      const v = search.get(`parent.${k}`);
      if (v) p[k] = v;
    }
    return p;
  }, [search, r]);
  const parentReady = r.listRequires.every((k) => parent[k]);
  const [draftParent, setDraftParent] = useState<Record<string, string>>(parent);
  useEffect(() => visit(svc.name), [svc.name, visit]);

  const { data, error, loading, reload } = useLoader(async () => {
    if (!parentReady) return [] as Item[];
    const out = await api.invoke(svc.name, r.listOp, parent, { paginate: r.paginated, maxItems: 1000 });
    return extractItems(r, out);
  }, [svc.name, r.listOp, JSON.stringify(parent), parentReady]);

  // ---------------------------------------------------------------- columns
  const stored = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(prefsKey(svc.name, r.id)) || "null");
    } catch {
      return null;
    }
  }, [svc.name, r.id]);
  const fields: string[] = useMemo(() => {
    if (r.itemIsScalar) return ["__value"];
    // The identifier is always the first (linked) column.
    const f = r.idField ? [r.idField, ...r.columns.filter((c) => c !== r.idField)] : [...r.columns];
    // Add other scalar fields seen in data (emulators may return extra members).
    for (const it of (data ?? []).slice(0, 20)) {
      if (typeof it === "object")
        for (const [k, v] of Object.entries(it)) if (!f.includes(k) && v !== null && typeof v !== "object" && f.length < 14) f.push(k);
    }
    return f;
  }, [r, data]);
  const [prefs, setPrefs] = useState<{ pageSize: number; visible?: string[]; wrapLines: boolean }>(
    stored ?? { pageSize: 25, wrapLines: false },
  );
  const visible = prefs.visible?.filter((v) => fields.includes(v)).length ? prefs.visible!.filter((v) => fields.includes(v)) : fields.slice(0, 7);

  const rows: Row[] = useMemo(
    () =>
      (data ?? []).map((it, i) => {
        if (typeof it !== "object") return { __key: String(it), __raw: it, __value: shortId(String(it)), __full: String(it) };
        const key = itemLabel(r, it) + (r.arnField && it[r.arnField] ? `|${it[r.arnField]}` : "") + `#${i}`;
        return { __key: key, __raw: it, ...it } as Row;
      }),
    [data, r],
  );

  const detailHref = (row: Row) => `/s/${svc.name}/r/${r.id}/item?${toQuery(itemRef(r, row.__raw, parent))}`;

  const colDefs: TableProps.ColumnDefinition<Row>[] = fields.map((f, idx) => ({
    id: f,
    header: f === "__value" ? r.singular : humanize(f),
    sortingField: f,
    cell: (row) =>
      idx === 0 ? (
        <RLink to={detailHref(row)} data-testid="row-link">
          {f === "__value" ? String(row.__value) : String(row[f] ?? itemLabel(r, row.__raw))}
        </RLink>
      ) : (
        <Cell field={f} value={row[f]} />
      ),
  }));

  const initialFilter = search.get("filter");
  const { items, collectionProps, propertyFilterProps, paginationProps, filteredItemsCount, actions } = useCollection(rows, {
    propertyFiltering: {
      filteringProperties: fields.map((f) => ({
        key: f,
        propertyLabel: f === "__value" ? r.singular : humanize(f),
        groupValuesLabel: `${humanize(f)} values`,
        operators: [":", "!:", "=", "!="],
      })),
      empty: <Empty r={r} svcName={svc.name} parent={parent} readOnly={!!meta?.readOnly} />,
      noMatch: (
        <Box textAlign="center" color="inherit">
          <b>No matches</b>
          <Box variant="p" color="inherit">No resources match the filter.</Box>
          <Button onClick={() => actions.setPropertyFiltering({ tokens: [], operation: "and" })}>Clear filter</Button>
        </Box>
      ),
    },
    pagination: { pageSize: prefs.pageSize },
    sorting: {},
    selection: { trackBy: "__key" },
  });
  useEffect(() => {
    if (initialFilter) actions.setPropertyFiltering({ tokens: [{ operator: ":", value: initialFilter }], operation: "and" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFilter]);

  const selected = (collectionProps.selectedItems ?? []) as Row[];
  const [deleting, setDeleting] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const canDelete = !!r.deleteOp && !meta?.readOnly && selected.length > 0 && selected.every((s) => paramsFor(r, r.deleteOp, itemRef(r, s.__raw, parent)));
  const canEdit = !!r.updateOp && !meta?.readOnly && selected.length === 1;
  const unsupported = isNotSupported(error);

  const doDelete = async () => {
    const failures: string[] = [];
    for (const s of selected) {
      const params = paramsFor(r, r.deleteOp, itemRef(r, s.__raw, parent));
      if (!params) continue;
      try {
        await api.invoke(svc.name, r.deleteOp!, params);
      } catch (e) {
        failures.push(`${itemLabel(r, s.__raw)}: ${(e as Error).message}`);
      }
    }
    setDeleting(false);
    actions.setSelectedItems([]);
    if (failures.length) flash({ type: "error", header: "Some deletions failed", content: failures.join("; ") });
    else flash({ type: "success", content: `Deleted ${selected.length} ${r.singular.toLowerCase()}${selected.length > 1 ? "s" : ""}.` });
    reload();
  };

  const breadcrumbs = [
    { text: "CloudDeck", href: "/" },
    { text: svc.shortName, href: `/s/${svc.name}` },
    { text: r.label, href: `/s/${svc.name}/r/${r.id}` },
  ];

  const one = selected.length === 1 ? selected[0] : null;
  return (
    <PageLayout
      breadcrumbs={breadcrumbs}
      navigation={<ServiceNav svc={svc} />}
      contentType="table"
      splitPanelOpen={splitOpen && !!one}
      onSplitPanelToggle={setSplitOpen}
      splitPanel={
        one ? (
          <SplitPanel header={itemLabel(r, one.__raw)} closeBehavior="hide">
            <ItemSummary item={one.__raw} r={r} />
          </SplitPanel>
        ) : undefined
      }
    >
      <SpaceBetween size="m">
        {svc.status === "unsupported" && <NotSupported what={svc.fullName} />}
        {r.listRequires.length > 0 && (
          <Container header={<Header variant="h2" description={`${r.listOp} needs these parameters.`}>Parent</Header>}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const n = new URLSearchParams(search);
                for (const k of r.listRequires) {
                  if (draftParent[k]) n.set(`parent.${k}`, draftParent[k]);
                  else n.delete(`parent.${k}`);
                }
                setSearch(n);
              }}
            >
              <Form actions={<Button variant="primary" formAction="submit">Load</Button>}>
                <SpaceBetween size="s" direction="horizontal">
                  {r.listRequires.map((k) => (
                    <FormField key={k} label={humanize(k)}>
                      <Input value={draftParent[k] ?? ""} onChange={(e) => setDraftParent({ ...draftParent, [k]: e.detail.value })} />
                    </FormField>
                  ))}
                </SpaceBetween>
              </Form>
            </form>
          </Container>
        )}
        {error && !unsupported ? <ErrorAlert error={error} onRetry={reload} /> : null}
        <Table<Row>
          {...collectionProps}
          data-testid="resource-table"
          items={items}
          columnDefinitions={colDefs}
          columnDisplay={fields.map((f) => ({ id: f, visible: visible.includes(f) }))}
          loading={loading}
          loadingText={`Loading ${r.label.toLowerCase()}`}
          selectionType={r.deleteOp || r.updateOp ? "multi" : "single"}
          onSelectionChange={(e) => {
            collectionProps.onSelectionChange?.(e);
            if (e.detail.selectedItems.length === 1) setSplitOpen(true);
          }}
          wrapLines={prefs.wrapLines}
          stickyHeader
          variant="full-page"
          resizableColumns
          empty={
            unsupported ? (
              <NotSupported what={r.listOp} error={error} />
            ) : !parentReady ? (
              <Box textAlign="center" color="inherit">Enter the parent parameters above.</Box>
            ) : (
              <Empty r={r} svcName={svc.name} parent={parent} readOnly={!!meta?.readOnly} />
            )
          }
          header={
            <Header
              variant="awsui-h1-sticky"
              counter={data ? (selected.length ? `(${selected.length}/${rows.length})` : `(${rows.length})`) : undefined}
              description={`${svc.fullName} · ${r.listOp}`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} loading={loading} data-testid="refresh" />
                  <ButtonDropdown
                    data-testid="actions"
                    items={[
                      { id: "view", text: "View details", disabled: !one },
                      { id: "edit", text: `Edit (${r.updateOp ?? "n/a"})`, disabled: !canEdit },
                      { id: "delete", text: "Delete", disabled: !canDelete },
                    ]}
                    onItemClick={(e) => {
                      if (e.detail.id === "view" && one) nav(detailHref(one));
                      if (e.detail.id === "edit" && one) nav(`/s/${svc.name}/r/${r.id}/edit?${toQuery(itemRef(r, one.__raw, parent))}`);
                      if (e.detail.id === "delete") setDeleting(true);
                    }}
                  >
                    Actions
                  </ButtonDropdown>
                  {r.createOp && !meta?.readOnly && (
                    <Button
                      variant="primary"
                      data-testid="create"
                      onClick={() => nav(`/s/${svc.name}/r/${r.id}/create?${toQuery(Object.fromEntries(Object.entries(parent).map(([k, v]) => [`$parent.${k}`, v])))}`)}
                    >
                      Create {r.singular.toLowerCase()}
                    </Button>
                  )}
                </SpaceBetween>
              }
            >
              {r.label}
            </Header>
          }
          filter={
            <PropertyFilter
              {...propertyFilterProps}
              countText={`${filteredItemsCount} match${filteredItemsCount === 1 ? "" : "es"}`}
              filteringPlaceholder={`Find ${r.label.toLowerCase()}`}
              expandToViewport
            />
          }
          pagination={<Pagination {...paginationProps} />}
          preferences={
            <CollectionPreferences
              title="Preferences"
              confirmLabel="Confirm"
              cancelLabel="Cancel"
              preferences={{ pageSize: prefs.pageSize, wrapLines: prefs.wrapLines, contentDisplay: fields.map((f) => ({ id: f, visible: visible.includes(f) })) }}
              pageSizePreference={{ title: "Page size", options: [10, 25, 50, 100].map((n) => ({ value: n, label: `${n} resources` })) }}
              wrapLinesPreference={{ label: "Wrap lines", description: "Show full cell content" }}
              contentDisplayPreference={{ title: "Columns", options: fields.map((f) => ({ id: f, label: f === "__value" ? r.singular : humanize(f), alwaysVisible: f === fields[0] })) }}
              onConfirm={(e) => {
                const n = {
                  pageSize: e.detail.pageSize ?? 25,
                  wrapLines: !!e.detail.wrapLines,
                  visible: (e.detail.contentDisplay ?? []).filter((c) => c.visible).map((c) => c.id),
                };
                setPrefs(n);
                localStorage.setItem(prefsKey(svc.name, r.id), JSON.stringify(n));
              }}
            />
          }
        />
      </SpaceBetween>
      <DeleteModal
        visible={deleting}
        noun={r.singular}
        names={selected.map((s) => itemLabel(r, s.__raw))}
        onCancel={() => setDeleting(false)}
        onConfirm={doDelete}
      />
    </PageLayout>
  );
}

function Empty({ r, svcName, parent, readOnly }: { r: ResourceDef; svcName: string; parent: Record<string, string>; readOnly: boolean }) {
  const nav = useNavigate();
  return (
    <Box textAlign="center" color="inherit">
      <b>No {r.label.toLowerCase()}</b>
      <Box variant="p" color="inherit">
        No {r.label.toLowerCase()} found in this region.
      </Box>
      {r.createOp && !readOnly && (
        <Button
          onClick={() =>
            nav(`/s/${svcName}/r/${r.id}/create?${toQuery(Object.fromEntries(Object.entries(parent).map(([k, v]) => [`$parent.${k}`, v])))}`)
          }
        >
          Create {r.singular.toLowerCase()}
        </Button>
      )}
    </Box>
  );
}
