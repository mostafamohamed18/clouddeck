// Building blocks shared by the hand-built (Layer 2) service pages.
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import Header from "@cloudscape-design/components/header";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table, { type TableProps } from "@cloudscape-design/components/table";
import TextFilter from "@cloudscape-design/components/text-filter";
import { useCollection } from "@cloudscape-design/collection-hooks";
import type { SideNavigationProps } from "@cloudscape-design/components/side-navigation";
import { ApiError } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { DeleteModal } from "../../generic/DeleteModal";
import { ServiceNav } from "../../generic/ServiceNav";
import { useLoader, useService } from "../../generic/hooks";
import { PageLayout, type Crumb } from "../../shell/Layout";
import { useApp } from "../../state";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface NavLink {
  text: string;
  href: string;
}

/** Service nav: hand-built pages first, then every generic resource type and the API Explorer. */
export function PluginNav({ service, links }: { service: string; links: (NavLink | { section: string; links: NavLink[] })[] }) {
  const { svc } = useService(service);
  const extra = useMemo<SideNavigationProps.Item[]>(
    () =>
      links.map((l) =>
        "section" in l
          ? { type: "section-group", title: l.section, items: l.links.map((x) => ({ type: "link", text: x.text, href: x.href })) }
          : { type: "link", text: l.text, href: l.href },
      ),
    [links],
  );
  return svc ? <ServiceNav svc={svc} extra={extra} /> : null;
}

export interface Service {
  name: string;
  short: string;
  nav: (NavLink | { section: string; links: NavLink[] })[];
}

export function crumbs(s: Service, ...rest: Crumb[]): Crumb[] {
  return [{ text: "CloudDeck", href: "/" }, { text: s.short, href: `/s/${s.name}` }, ...rest];
}

export function Page({ s, crumbs: c, children }: { s: Service; crumbs: Crumb[]; children: ReactNode }) {
  return (
    <PageLayout breadcrumbs={c} navigation={<PluginNav service={s.name} links={s.nav} />}>
      {children}
    </PageLayout>
  );
}

export function fmtDate(v: unknown): string {
  if (v === undefined || v === null || v === "") return "-";
  const d = typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(String(v));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString();
}

export function fmtBytes(n: unknown): string {
  if (typeof n !== "number") return "-";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) (v /= 1024), i++;
  return `${i ? v.toFixed(1) : v} ${u[i]}`;
}

export function tagValue(tags: unknown, key: string): string | undefined {
  if (!Array.isArray(tags)) return undefined;
  const t = tags.find((x: any) => (x?.Key ?? x?.key) === key);
  return t ? String(t.Value ?? t.value ?? "") : undefined;
}

/** Key/value grid used on detail pages. */
export function KV({ items, columns = 3 }: { items: [string, ReactNode, string?][]; columns?: 1 | 2 | 3 | 4 }) {
  return (
    <ColumnLayout columns={columns} variant="text-grid">
      {items.map(([k, v, testId]) => (
        <div key={k}>
          <Box variant="awsui-key-label">{k}</Box>
          <div data-testid={testId} style={{ wordBreak: "break-word" }}>
            {v === undefined || v === null || v === "" ? "-" : v}
          </div>
        </div>
      ))}
    </ColumnLayout>
  );
}

export function Section({ title, actions, children, description, testId }: { title: string; actions?: ReactNode; children: ReactNode; description?: string; testId?: string }) {
  return (
    <Container data-testid={testId} header={<Header variant="h2" actions={actions} description={description}>{title}</Header>}>
      {children}
    </Container>
  );
}

export interface Action<T> {
  id: string;
  text: string;
  /** enabled for this selection? default: exactly one item */
  enabled?: (sel: T[]) => boolean;
  run: (sel: T[]) => Promise<string | void> | string | void;
}

export interface ListPageProps<T> {
  s: Service;
  title: string;
  description?: ReactNode;
  load: () => Promise<T[]>;
  deps?: unknown[];
  trackBy: string;
  columns: TableProps.ColumnDefinition<T>[];
  createText?: string;
  createHref?: string;
  actions?: Action<T>[];
  remove?: { noun: string; name: (t: T) => string; run: (t: T) => Promise<unknown>; warning?: string };
  multi?: boolean;
  testId: string;
  /** extra content above the table */
  top?: ReactNode;
  /** extra header buttons (left of the create button) */
  buttons?: ReactNode;
  crumbs?: Crumb[];
}

/** Full-page resource table with filter, sort, pagination, actions and type-to-confirm delete. */
export function ListPage<T extends Record<string, any>>(p: ListPageProps<T>) {
  const nav = useNavigate();
  const { flash } = useApp();
  const { data, error, loading, reload } = useLoader(p.load, p.deps ?? []);
  const [del, setDel] = useState<T[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } = useCollection(data ?? [], {
    filtering: { empty: `No ${p.title.toLowerCase()}`, noMatch: "No matches" },
    pagination: { pageSize: 25 },
    sorting: {},
    selection: { trackBy: p.trackBy },
  });
  const sel = (collectionProps.selectedItems ?? []) as T[];
  const menu = [...(p.actions ?? []).map((a) => ({ id: a.id, text: a.text, disabled: !(a.enabled ?? ((s: T[]) => s.length === 1))(sel) })), ...(p.remove ? [{ id: "__delete", text: "Delete", disabled: !sel.length || (!p.multi && sel.length !== 1) }] : [])];
  const run = async (id: string) => {
    if (id === "__delete") return setDel(sel);
    const a = p.actions?.find((x) => x.id === id);
    if (!a) return;
    setBusy(true);
    try {
      const msg = await a.run(sel);
      if (msg) flash({ type: "success", content: msg });
      reload();
    } catch (e) {
      flash({ type: e instanceof ApiError && e.notSupported ? "info" : "error", header: (e as ApiError).code, content: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page s={p.s} crumbs={p.crumbs ?? crumbs(p.s, { text: p.title, href: location.pathname })}>
      <SpaceBetween size="m">
        {p.top}
        {error ? <ErrorAlert error={error} onRetry={reload} /> : null}
        <Table
          {...collectionProps}
          items={items}
          loading={loading}
          loadingText={`Loading ${p.title.toLowerCase()}`}
          selectionType={p.multi ? "multi" : "single"}
          trackBy={p.trackBy}
          variant="full-page"
          stickyHeader
          resizableColumns
          data-testid={p.testId}
          header={
            <Header
              variant="awsui-h1-sticky"
              counter={data ? `(${data.length})` : undefined}
              description={p.description}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
                  {menu.length ? (
                    <ButtonDropdown items={menu} onItemClick={(e) => run(e.detail.id)} loading={busy} disabled={!sel.length} data-testid={`${p.testId}-actions`}>
                      Actions
                    </ButtonDropdown>
                  ) : null}
                  {p.buttons}
                  {p.createHref ? (
                    <Button variant="primary" onClick={() => nav(p.createHref!)} data-testid={`${p.testId}-create`}>
                      {p.createText ?? "Create"}
                    </Button>
                  ) : null}
                </SpaceBetween>
              }
            >
              {p.title}
            </Header>
          }
          filter={<TextFilter {...filterProps} filteringPlaceholder={`Find ${p.title.toLowerCase()}`} countText={`${filteredItemsCount} matches`} />}
          pagination={<Pagination {...paginationProps} />}
          columnDefinitions={p.columns}
          empty={
            <Box textAlign="center" color="inherit" padding="l">
              <b>No {p.title.toLowerCase()}</b>
            </Box>
          }
        />
      </SpaceBetween>
      {del && p.remove && (
        <DeleteModal
          visible
          noun={p.remove.noun}
          names={del.map(p.remove.name)}
          warning={p.remove.warning}
          onCancel={() => setDel(null)}
          onConfirm={async () => {
            for (const t of del) await p.remove!.run(t);
            flash({ type: "success", content: `Deleted ${del.length === 1 ? p.remove!.name(del[0]) : `${del.length} ${p.remove!.noun.toLowerCase()}s`}.` });
            setDel(null);
            actions.setSelectedItems([]);
            reload();
          }}
        />
      )}
    </Page>
  );
}

/** Create/edit page: form with errors next to the submit button, in the flashbar, and scrolled into view. */
export function FormPage({
  s,
  title,
  crumbs: c,
  submitText,
  onSubmit,
  onCancel,
  children,
  validate,
}: {
  s: Service;
  title: string;
  crumbs: Crumb[];
  submitText: string;
  onSubmit: () => Promise<void>;
  onCancel: () => void;
  children: ReactNode;
  /** return an error message to block submit */
  validate?: () => string | null;
}) {
  const { flash } = useApp();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const submit = async () => {
    const v = validate?.();
    if (v) {
      setErr(new Error(v));
      requestAnimationFrame(() => document.querySelector('[data-testid="submit"]')?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await onSubmit();
    } catch (e) {
      setErr(e);
      flash({ type: e instanceof ApiError && e.notSupported ? "info" : "error", header: (e as ApiError).code ?? "Error", content: (e as Error).message });
      setBusy(false);
    }
  };
  return (
    <Page s={s} crumbs={c}>
      <form onSubmit={(e) => (e.preventDefault(), submit())}>
        <Form
          header={<Header variant="h1">{title}</Header>}
          errorText={err ? (err as Error).message : undefined}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={onCancel}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} data-testid="submit">
                {submitText}
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {err instanceof ApiError && err.notSupported ? <ErrorAlert error={err} /> : null}
            {children}
          </SpaceBetween>
        </Form>
      </form>
    </Page>
  );
}

/** Run an action with flash feedback; returns true on success. */
export function useRunner() {
  const { flash } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<string | void>) => {
    setBusy(id);
    try {
      const m = await fn();
      if (m) flash({ type: "success", content: m });
      return true;
    } catch (e) {
      flash({ type: e instanceof ApiError && e.notSupported ? "info" : "error", header: (e as ApiError).code ?? "Error", content: (e as Error).message });
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}
