import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs from "@cloudscape-design/components/tabs";
import { api, ApiError, type ResourceDef, type ServiceDetail } from "../api";
import { ErrorAlert, NotSupported } from "../components/Alerts";
import { JsonView } from "../components/JsonView";
import { PageLayout } from "../shell/Layout";
import { useApp } from "../state";
import { fromQuery, paramsFor, parentFrom, refLabel, toQuery, type Item } from "../util";
import { DeleteModal } from "./DeleteModal";
import { useLoader, useService } from "./hooks";
import { findTags, ItemSummary, normalizeTags, TagsTable } from "./ItemSummary";
import { extractItems } from "./ResourceList";
import { ServiceNav } from "./ServiceNav";

export default function ResourceDetail() {
  const { service = "", resource = "" } = useParams();
  const { svc, error } = useService(service);
  const r = svc?.resources.find((x) => x.id === resource);
  if (error) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><ErrorAlert error={error} /></PageLayout>;
  if (!svc || !r) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><Box>Loading…</Box></PageLayout>;
  return <Detail svc={svc} r={r} />;
}

/** Unwrap single-key Get responses like {"Function": {...}} / {"Table": {...}}. */
function unwrap(d: Record<string, unknown>): Record<string, unknown> {
  const keys = Object.keys(d);
  if (keys.length === 1 && d[keys[0]] && typeof d[keys[0]] === "object" && !Array.isArray(d[keys[0]]))
    return d[keys[0]] as Record<string, unknown>;
  return d;
}

function Detail({ svc, r }: { svc: ServiceDetail; r: ResourceDef }) {
  const loc = useLocation();
  const nav = useNavigate();
  const { meta, flash } = useApp();
  const ref = useMemo(() => fromQuery(loc.search), [loc.search]);
  const parent = parentFrom(ref);
  const label = refLabel(ref, r);
  const getParams = paramsFor(r, r.getOp, ref);

  // Detail: the Get/Describe op when we can address it, else the matching list item.
  const { data, error, loading, reload } = useLoader(async () => {
    let listItem: Item | undefined;
    const fromList = async () => {
      const out = await api.invoke(svc.name, r.listOp, parent, { paginate: r.paginated, maxItems: 1000 });
      return extractItems(r, out).find((it) =>
        typeof it !== "object" ? it === ref["$item"] : Object.entries(ref).every(([k, v]) => k.startsWith("$") || String(it[k]) === v),
      );
    };
    if (getParams) {
      try {
        const g = await api.invoke(svc.name, r.getOp!, { ...(r.defaults?.[r.getOp!] ?? {}), ...getParams });
        return { item: undefined as Item | undefined, get: g as Record<string, unknown> };
      } catch (e) {
        if (!(e instanceof ApiError && e.notSupported)) throw e;
      }
    }
    listItem = await fromList();
    if (listItem === undefined) throw new ApiError({ code: "NotFound", message: `${r.singular} ${label} was not found`, http: 404 });
    return { item: listItem, get: undefined };
  }, [svc.name, r.id, loc.search]);

  const tagsParams = paramsFor(r, r.tagsOp, ref);
  const tagsQ = useLoader(async () => {
    if (!tagsParams) return null;
    const out = await api.invoke(svc.name, r.tagsOp!, tagsParams);
    for (const k of ["Tags", "tags", "TagList", "TagSet", "ResourceTags"]) {
      const t = normalizeTags((out as Record<string, unknown>)[k]);
      if (t) return t;
    }
    return [];
  }, [svc.name, r.tagsOp, loc.search]);

  const body = data?.get ? unwrap(data.get) : data?.item;
  const tags = tagsQ.data ?? findTags(body) ?? findTags(data?.get) ?? [];
  const deleteParams = paramsFor(r, r.deleteOp, ref);
  const [deleting, setDeleting] = useState(false);

  const breadcrumbs = [
    { text: "CloudDeck", href: "/" },
    { text: svc.shortName, href: `/s/${svc.name}` },
    { text: r.label, href: `/s/${svc.name}/r/${r.id}?${toQuery(Object.fromEntries(Object.entries(parent).map(([k, v]) => [`parent.${k}`, v])))}` },
    { text: label, href: loc.pathname + loc.search },
  ];

  return (
    <PageLayout breadcrumbs={breadcrumbs} navigation={<ServiceNav svc={svc} />}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          description={`${r.singular} · ${data?.get ? r.getOp : r.listOp}`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={() => { reload(); tagsQ.reload(); }} />
              {r.updateOp && !meta?.readOnly && paramsFor(r, r.updateOp, ref) && (
                <Button onClick={() => nav(`/s/${svc.name}/r/${r.id}/edit${loc.search}`)}>Edit</Button>
              )}
              {deleteParams && !meta?.readOnly && (
                <Button onClick={() => setDeleting(true)} data-testid="detail-delete">Delete</Button>
              )}
            </SpaceBetween>
          }
        >
          {label}
        </Header>
        {error ? <ErrorAlert error={error} onRetry={reload} /> : null}
        {loading && !body && <Box>Loading…</Box>}
        {body !== undefined && (
          <Tabs
            tabs={[
              {
                id: "details",
                label: "Details",
                content: (
                  <Container header={<Header variant="h2">Details</Header>}>
                    <ItemSummary item={body} r={r} />
                  </Container>
                ),
              },
              {
                id: "tags",
                label: `Tags (${tags.length})`,
                content: (
                  <Container header={<Header variant="h2" counter={`(${tags.length})`} description={r.tagsOp ? `From ${r.tagsOp}` : undefined}>Tags</Header>}>
                    {tagsQ.error && (tagsQ.error as ApiError).notSupported ? <NotSupported what={r.tagsOp!} /> : <TagsTable tags={tags} loading={tagsQ.loading && !!tagsParams} />}
                  </Container>
                ),
              },
              {
                id: "json",
                label: "JSON",
                content: <JsonView value={data?.get ?? body} testId="detail-json" />,
              },
            ]}
          />
        )}
      </SpaceBetween>
      <DeleteModal
        visible={deleting}
        noun={r.singular}
        names={[label]}
        onCancel={() => setDeleting(false)}
        onConfirm={async () => {
          await api.invoke(svc.name, r.deleteOp!, deleteParams!);
          flash({ type: "success", content: `Deleted ${r.singular.toLowerCase()} ${label}.` });
          nav(breadcrumbs[2].href);
        }}
      />
    </PageLayout>
  );
}
