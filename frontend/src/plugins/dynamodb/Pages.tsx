import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import { api } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { CodeEditor } from "../../components/CodeEditor";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtBytes, fmtDate, useRunner, type Service } from "../kit";
import { Tags } from "../kit/TagsTable";
import { cellText, keyValue, marshalItem, unmarshalItem, type AV } from "./marshal";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const B = "/s/dynamodb";
export const S: Service = {
  name: "dynamodb",
  short: "DynamoDB",
  nav: [
    { text: "Dashboard", href: B },
    { text: "Tables", href: `${B}/tables` },
    { text: "Explore items", href: `${B}/explore` },
    { text: "PartiQL editor", href: `${B}/partiql` },
  ],
};
const ddb = <T = any>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("dynamodb", op, params);
const tableHref = (t: string) => `${B}/tables/${encodeURIComponent(t)}`;

async function tables(): Promise<any[]> {
  const names: string[] = (await api.invoke<any>("dynamodb", "ListTables", {}, { paginate: true, maxItems: 1000 })).TableNames ?? [];
  return Promise.all(names.map((n) => ddb("DescribeTable", { TableName: n }).then((r) => r.Table).catch(() => ({ TableName: n }))));
}
const keyOf = (t: any, type: "HASH" | "RANGE") => {
  const k = (t?.KeySchema ?? []).find((x: any) => x.KeyType === type)?.AttributeName;
  const ty = (t?.AttributeDefinitions ?? []).find((a: any) => a.AttributeName === k)?.AttributeType;
  return k ? { name: k as string, type: ty as string } : null;
};
const typeLabel = (t?: string) => ({ S: "String", N: "Number", B: "Binary" })[t ?? ""] ?? t ?? "";
const capacity = (t: any) => (t?.BillingModeSummary?.BillingMode === "PAY_PER_REQUEST" || (!t?.ProvisionedThroughput?.ReadCapacityUnits && t?.TableName) ? "On-demand" : `Provisioned (${t?.ProvisionedThroughput?.ReadCapacityUnits} RCU / ${t?.ProvisionedThroughput?.WriteCapacityUnits} WCU)`);

/* ---------------- Dashboard + list ---------------- */
export function Dashboard() {
  const { data } = useLoader(tables, []);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Dashboard", href: B })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<Button variant="primary" href={`${B}/tables/create`}>Create table</Button>}>
          DynamoDB Dashboard
        </Header>
        <Section title="Tables">
          <KV
            columns={3}
            items={[
              ["Tables", <RLink to={`${B}/tables`}>{data?.length ?? "-"}</RLink>],
              ["Items (approximate)", data ? data.reduce((a, t) => a + (t.ItemCount ?? 0), 0) : "-"],
              ["Storage (approximate)", data ? fmtBytes(data.reduce((a, t) => a + (t.TableSizeBytes ?? 0), 0)) : "-"],
            ]}
          />
        </Section>
      </SpaceBetween>
    </Page>
  );
}

export function TableList() {
  return (
    <ListPage
      s={S}
      title="Tables"
      testId="tables"
      load={tables}
      trackBy="TableName"
      createText="Create table"
      createHref={`${B}/tables/create`}
      crumbs={crumbs(S, { text: "Tables", href: `${B}/tables` })}
      columns={[
        { id: "n", header: "Name", sortingField: "TableName", cell: (t) => <RLink to={tableHref(t.TableName)} data-testid="table-link">{t.TableName}</RLink> },
        { id: "s", header: "Status", cell: (t) => <Cell field="Status" value={t.TableStatus} /> },
        { id: "pk", header: "Partition key", cell: (t) => (keyOf(t, "HASH") ? `${keyOf(t, "HASH")!.name} (${typeLabel(keyOf(t, "HASH")!.type)})` : "-") },
        { id: "sk", header: "Sort key", cell: (t) => (keyOf(t, "RANGE") ? `${keyOf(t, "RANGE")!.name} (${typeLabel(keyOf(t, "RANGE")!.type)})` : "-") },
        { id: "i", header: "Indexes", cell: (t) => (t.GlobalSecondaryIndexes?.length ?? 0) + (t.LocalSecondaryIndexes?.length ?? 0) },
        { id: "c", header: "Capacity mode", cell: (t) => capacity(t) },
        { id: "n2", header: "Item count", cell: (t) => t.ItemCount ?? "-" },
        { id: "z", header: "Size", cell: (t) => fmtBytes(t.TableSizeBytes) },
      ]}
      remove={{ noun: "Table", name: (t) => t.TableName, warning: "All items in the table are deleted.", run: (t) => ddb("DeleteTable", { TableName: t.TableName }) }}
    />
  );
}

/* ---------------- Create table ---------------- */
function KeyField({ label, name, type, onName, onType, optional, testId }: { label: string; name: string; type: string; onName: (v: string) => void; onType: (v: string) => void; optional?: boolean; testId: string }) {
  return (
    <FormField label={label} description={optional ? "Optional. Lets you sort and query items that share a partition key." : "The primary key's hash part; it decides where an item is stored."} data-testid={testId}>
      <SpaceBetween direction="horizontal" size="xs">
        <Input value={name} onChange={(e) => onName(e.detail.value)} placeholder={optional ? "Enter the sort key name" : "Enter the partition key name"} />
        <Select selectedOption={{ value: type, label: typeLabel(type) }} onChange={(e) => onType(e.detail.selectedOption.value!)} options={["S", "N", "B"].map((v) => ({ value: v, label: typeLabel(v) }))} />
      </SpaceBetween>
    </FormField>
  );
}

export function CreateTable() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [pk, setPk] = useState({ name: "", type: "S" });
  const [sk, setSk] = useState({ name: "", type: "S" });
  const [mode, setMode] = useState("PAY_PER_REQUEST");
  const [rcu, setRcu] = useState("5");
  const [wcu, setWcu] = useState("5");
  return (
    <FormPage
      s={S}
      title="Create table"
      submitText="Create table"
      crumbs={crumbs(S, { text: "Tables", href: `${B}/tables` }, { text: "Create table", href: `${B}/tables/create` })}
      onCancel={() => nav(`${B}/tables`)}
      validate={() =>
        !/^[a-zA-Z0-9_.-]{3,255}$/.test(name)
          ? "Table name: 3-255 characters (letters, digits, _ . -)."
          : !pk.name
            ? "Partition key name is required."
            : sk.name && sk.name === pk.name
              ? "The sort key must differ from the partition key."
              : mode === "PROVISIONED" && !(Number(rcu) >= 1 && Number(wcu) >= 1)
                ? "Read and write capacity must be at least 1."
                : null
      }
      onSubmit={async () => {
        const attrs = [{ AttributeName: pk.name, AttributeType: pk.type }];
        const schema = [{ AttributeName: pk.name, KeyType: "HASH" }];
        if (sk.name) {
          attrs.push({ AttributeName: sk.name, AttributeType: sk.type });
          schema.push({ AttributeName: sk.name, KeyType: "RANGE" });
        }
        const p: Record<string, unknown> = { TableName: name, AttributeDefinitions: attrs, KeySchema: schema, BillingMode: mode };
        if (mode === "PROVISIONED") p.ProvisionedThroughput = { ReadCapacityUnits: Number(rcu), WriteCapacityUnits: Number(wcu) };
        await ddb("CreateTable", p);
        nav(tableHref(name));
      }}
    >
      <Container header={<Header variant="h2">Table details</Header>}>
        <SpaceBetween size="l">
          <FormField label="Table name" constraintText="3-255 characters: letters, digits, underscore, hyphen and period." data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          <KeyField label="Partition key" testId="field-pk" name={pk.name} type={pk.type} onName={(v) => setPk({ ...pk, name: v })} onType={(v) => setPk({ ...pk, type: v })} />
          <KeyField label="Sort key - optional" testId="field-sk" optional name={sk.name} type={sk.type} onName={(v) => setSk({ ...sk, name: v })} onType={(v) => setSk({ ...sk, type: v })} />
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Read/write capacity settings</Header>}>
        <SpaceBetween size="m">
          <RadioGroup
            value={mode}
            onChange={(e) => setMode(e.detail.value)}
            items={[
              { value: "PAY_PER_REQUEST", label: "On-demand", description: "Pay per request; no capacity planning." },
              { value: "PROVISIONED", label: "Provisioned", description: "Set read and write capacity units." },
            ]}
          />
          {mode === "PROVISIONED" && (
            <ColumnLayout columns={2}>
              <FormField label="Read capacity units">
                <Input type="number" value={rcu} onChange={(e) => setRcu(e.detail.value)} />
              </FormField>
              <FormField label="Write capacity units">
                <Input type="number" value={wcu} onChange={(e) => setWcu(e.detail.value)} />
              </FormField>
            </ColumnLayout>
          )}
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

/* ---------------- Items explorer ---------------- */
interface ItemEdit {
  original: Record<string, AV> | null;
  text: string;
  typed: boolean;
}
function itemText(item: Record<string, AV>, typed: boolean) {
  return JSON.stringify(typed ? item : unmarshalItem(item), null, 2);
}
function parseItem(text: string, typed: boolean): Record<string, AV> {
  const v = JSON.parse(text);
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("An item is a JSON object.");
  return typed ? v : marshalItem(v);
}

export function ItemsExplorer({ table }: { table: any }) {
  const { run, busy } = useRunner();
  const { flash } = useApp();
  const pk = keyOf(table, "HASH");
  const sk = keyOf(table, "RANGE");
  const [mode, setMode] = useState("scan");
  const [index, setIndex] = useState("");
  const [pkVal, setPkVal] = useState("");
  const [skOp, setSkOp] = useState("=");
  const [skVal, setSkVal] = useState("");
  const [limit, setLimit] = useState("50");
  const [result, setResult] = useState<{ items: Record<string, AV>[]; last?: any; count: number; scanned: number } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [sel, setSel] = useState<Record<string, AV>[]>([]);
  const [edit, setEdit] = useState<ItemEdit | null>(null);
  const [delOpen, setDelOpen] = useState(false);
  const idx = [...(table.GlobalSecondaryIndexes ?? []), ...(table.LocalSecondaryIndexes ?? [])].find((i: any) => i.IndexName === index);
  const qpk = idx ? (() => {
    const n = idx.KeySchema.find((k: any) => k.KeyType === "HASH").AttributeName;
    return { name: n, type: table.AttributeDefinitions.find((a: any) => a.AttributeName === n)?.AttributeType };
  })() : pk;
  const qsk = idx ? (() => {
    const n = idx.KeySchema.find((k: any) => k.KeyType === "RANGE")?.AttributeName;
    return n ? { name: n, type: table.AttributeDefinitions.find((a: any) => a.AttributeName === n)?.AttributeType } : null;
  })() : sk;

  const fetchItems = async (start?: any) => {
    setErr(null);
    const p: Record<string, unknown> = { TableName: table.TableName, Limit: Number(limit) || 50 };
    if (index) p.IndexName = index;
    if (start) p.ExclusiveStartKey = start;
    let op = "Scan";
    if (mode === "query") {
      if (!pkVal) throw new Error(`Enter a value for the partition key ${qpk?.name}.`);
      op = "Query";
      const names: Record<string, string> = { "#pk": qpk!.name };
      const values: Record<string, AV> = { ":pk": keyValue(qpk!.type, pkVal) };
      let expr = "#pk = :pk";
      if (qsk && skVal) {
        names["#sk"] = qsk.name;
        values[":sk"] = keyValue(qsk.type, skVal);
        expr += skOp === "begins_with" ? " AND begins_with(#sk, :sk)" : ` AND #sk ${skOp} :sk`;
      }
      Object.assign(p, { KeyConditionExpression: expr, ExpressionAttributeNames: names, ExpressionAttributeValues: values });
    }
    const r = await ddb(op, p);
    setResult((prev) => ({
      items: start && prev ? [...prev.items, ...(r.Items ?? [])] : (r.Items ?? []),
      last: r.LastEvaluatedKey,
      count: (start && prev ? prev.count : 0) + (r.Count ?? 0),
      scanned: (start && prev ? prev.scanned : 0) + (r.ScannedCount ?? 0),
    }));
    setSel([]);
  };
  const go = (start?: any) => fetchItems(start).catch(setErr);

  const cols = useMemo(() => {
    const keys = [pk?.name, sk?.name].filter(Boolean) as string[];
    const rest = new Set<string>();
    for (const it of result?.items ?? []) for (const k of Object.keys(it)) if (!keys.includes(k)) rest.add(k);
    return [...keys, ...[...rest].sort().slice(0, 30)];
  }, [result, pk, sk]);
  const keyOfItem = (it: Record<string, AV>) => Object.fromEntries([pk, sk].filter(Boolean).map((k) => [k!.name, it[k!.name]]));
  const itemId = (it: Record<string, AV>) => JSON.stringify(keyOfItem(it));

  const save = () =>
    run("save", async () => {
      const item = parseItem(edit!.text, edit!.typed);
      for (const k of [pk, sk]) if (k && !(k.name in item)) throw new Error(`The item needs the key attribute "${k.name}".`);
      // a changed key means a new item: write it, then remove the old one
      if (edit!.original && itemId(edit!.original) !== itemId(item)) {
        await ddb("PutItem", { TableName: table.TableName, Item: item });
        await ddb("DeleteItem", { TableName: table.TableName, Key: keyOfItem(edit!.original) });
      } else await ddb("PutItem", { TableName: table.TableName, Item: item });
      return edit!.original ? "Saved the item." : "Created the item.";
    }).then((ok) => {
      if (ok) {
        setEdit(null);
        go();
      }
    });

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2" description="Scan reads the whole table; Query reads the items of one partition key value.">Scan or query items</Header>}>
        <SpaceBetween size="m">
          <SpaceBetween direction="horizontal" size="m" alignItems="end">
            <SegmentedControl selectedId={mode} onChange={(e) => setMode(e.detail.selectedId)} options={[{ id: "scan", text: "Scan" }, { id: "query", text: "Query" }]} />
            <FormField label="Table or index">
              <Select
                selectedOption={{ value: index, label: index ? `Index: ${index}` : `Table: ${table.TableName}` }}
                onChange={(e) => setIndex(e.detail.selectedOption.value!)}
                options={[{ value: "", label: `Table: ${table.TableName}` }, ...[...(table.GlobalSecondaryIndexes ?? []), ...(table.LocalSecondaryIndexes ?? [])].map((i: any) => ({ value: i.IndexName, label: `Index: ${i.IndexName}` }))]}
              />
            </FormField>
            <FormField label="Page size">
              <Input type="number" value={limit} onChange={(e) => setLimit(e.detail.value)} />
            </FormField>
          </SpaceBetween>
          {mode === "query" && qpk && (
            <SpaceBetween direction="horizontal" size="m" alignItems="end">
              <FormField label={`${qpk.name} (partition key)`}>
                <Input value={pkVal} onChange={(e) => setPkVal(e.detail.value)} placeholder={`Enter ${typeLabel(qpk.type).toLowerCase()}`} data-testid="query-pk" />
              </FormField>
              {qsk && (
                <>
                  <FormField label={`${qsk.name} (sort key) - optional`}>
                    <Select selectedOption={{ value: skOp, label: skOp }} onChange={(e) => setSkOp(e.detail.selectedOption.value!)} options={["=", "<", "<=", ">", ">=", "begins_with"].map((o) => ({ value: o, label: o }))} />
                  </FormField>
                  <FormField label="Value">
                    <Input value={skVal} onChange={(e) => setSkVal(e.detail.value)} />
                  </FormField>
                </>
              )}
            </SpaceBetween>
          )}
          <Box>
            <Button variant="primary" onClick={() => go()} data-testid="run-scan">
              Run
            </Button>
          </Box>
        </SpaceBetween>
      </Container>
      {err ? <ErrorAlert error={err} /> : null}
      {result && (
        <Table
          header={
            <Header
              variant="h2"
              counter={`(${result.items.length})`}
              description={`Returned ${result.count} item(s), scanned ${result.scanned}.`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button disabled={!sel.length} onClick={() => setDelOpen(true)} data-testid="delete-items">
                    Delete items
                  </Button>
                  <Button disabled={sel.length !== 1} onClick={() => setEdit({ original: sel[0], text: itemText(sel[0], false), typed: false })} data-testid="edit-item">
                    Edit item
                  </Button>
                  <Button variant="primary" onClick={() => setEdit({ original: null, text: JSON.stringify(Object.fromEntries([pk, sk].filter(Boolean).map((k) => [k!.name, k!.type === "N" ? 0 : ""]))), typed: false })} data-testid="create-item">
                    Create item
                  </Button>
                </SpaceBetween>
              }
            >
              Items returned
            </Header>
          }
          items={result.items}
          selectionType="multi"
          selectedItems={sel}
          onSelectionChange={(e) => setSel(e.detail.selectedItems)}
          trackBy={itemId}
          resizableColumns
          data-testid="items-table"
          columnDefinitions={cols.map((c) => ({ id: c, header: c, cell: (it: Record<string, AV>) => cellText(it[c]) }))}
          empty={<Box color="text-body-secondary">No items.</Box>}
          footer={
            result.last ? (
              <Box textAlign="center">
                <Button onClick={() => go(result.last)}>Load more</Button>
              </Box>
            ) : undefined
          }
        />
      )}
      {edit && (
        <Modal
          visible
          size="large"
          header={edit.original ? "Edit item" : "Create item"}
          onDismiss={() => setEdit(null)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy === "save"} onClick={save} data-testid="save-item">
                  {edit.original ? "Save changes" : "Create item"}
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="s">
            <Checkbox
              checked={edit.typed}
              onChange={(e) => {
                try {
                  const item = parseItem(edit.text, edit.typed);
                  setEdit({ ...edit, typed: e.detail.checked, text: itemText(item, e.detail.checked) });
                } catch (x) {
                  flash({ type: "error", header: "Fix the item first", content: (x as Error).message });
                }
              }}
            >
              View DynamoDB JSON (typed: {"{"}"S": "text"{"}"}, {"{"}"N": "1"{"}"}, …)
            </Checkbox>
            <CodeEditor value={edit.text} onChange={(t) => setEdit({ ...edit, text: t })} ariaLabel="Item" />
          </SpaceBetween>
        </Modal>
      )}
      {delOpen && (
        <DeleteModal
          visible
          noun="Item"
          names={sel.map((it) => Object.values(keyOfItem(it)).map(cellText).join(" / "))}
          confirmPhrase="delete"
          onCancel={() => setDelOpen(false)}
          onConfirm={async () => {
            for (const it of sel) await ddb("DeleteItem", { TableName: table.TableName, Key: keyOfItem(it) });
            setDelOpen(false);
            go();
          }}
        />
      )}
    </SpaceBetween>
  );
}

export function ExploreItems() {
  const { data } = useLoader(tables, []);
  const [t, setT] = useState<string | null>(null);
  const table = data?.find((x) => x.TableName === (t ?? data?.[0]?.TableName));
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Explore items", href: `${B}/explore` })}>
      <SpaceBetween size="l">
        <Header variant="h1">Explore items</Header>
        <FormField label="Table">
          <Select selectedOption={table ? { value: table.TableName, label: table.TableName } : null} onChange={(e) => setT(e.detail.selectedOption.value!)} options={(data ?? []).map((x) => ({ value: x.TableName, label: x.TableName }))} placeholder="Choose a table" empty="No tables" statusType={data ? "finished" : "loading"} />
        </FormField>
        {table && <ItemsExplorer key={table.TableName} table={table} />}
      </SpaceBetween>
    </Page>
  );
}

/* ---------------- Table detail ---------------- */
function SettingsTab({ table }: { table: string }) {
  const { run, busy } = useRunner();
  const ttl = useLoader(() => ddb("DescribeTimeToLive", { TableName: table }).then((r) => r.TimeToLiveDescription ?? {}), [table]);
  const pitr = useLoader(() => ddb("DescribeContinuousBackups", { TableName: table }).then((r) => r.ContinuousBackupsDescription ?? {}), [table]);
  const [attr, setAttr] = useState("expiresAt");
  const ttlOn = ttl.data?.TimeToLiveStatus === "ENABLED" || ttl.data?.TimeToLiveStatus === "ENABLING";
  const pitrOn = pitr.data?.PointInTimeRecoveryDescription?.PointInTimeRecoveryStatus === "ENABLED";
  return (
    <SpaceBetween size="l">
      <Section title="Time to Live (TTL)" description="Deletes items automatically after the time stored in an attribute (epoch seconds).">
        {ttl.error ? (
          <ErrorAlert error={ttl.error} />
        ) : (
          <SpaceBetween size="m">
            <KV columns={2} items={[["Status", ttl.data?.TimeToLiveStatus ?? (ttl.loading ? "…" : "DISABLED"), "ttl-status"], ["TTL attribute", ttl.data?.AttributeName]]} />
            <SpaceBetween direction="horizontal" size="xs" alignItems="end">
              {!ttlOn && (
                <FormField label="TTL attribute name">
                  <Input value={attr} onChange={(e) => setAttr(e.detail.value)} />
                </FormField>
              )}
              <Button
                loading={busy === "ttl"}
                data-testid="toggle-ttl"
                onClick={() =>
                  run("ttl", async () => (await ddb("UpdateTimeToLive", { TableName: table, TimeToLiveSpecification: { Enabled: !ttlOn, AttributeName: ttlOn ? ttl.data!.AttributeName : attr } }), ttlOn ? "Turned TTL off." : "Turned TTL on.")).then(ttl.reload)
                }
              >
                {ttlOn ? "Turn off" : "Turn on"}
              </Button>
            </SpaceBetween>
          </SpaceBetween>
        )}
      </Section>
      <Section title="Point-in-time recovery (PITR)" description="Continuous backups that let you restore the table to any second in the recovery window.">
        {pitr.error ? (
          <ErrorAlert error={pitr.error} />
        ) : (
          <SpaceBetween size="m">
            <KV columns={2} items={[["Status", pitrOn ? "On" : pitr.loading ? "…" : "Off"], ["Earliest restorable time", fmtDate(pitr.data?.PointInTimeRecoveryDescription?.EarliestRestorableDateTime)]]} />
            <Box>
              <Button loading={busy === "pitr"} onClick={() => run("pitr", async () => (await ddb("UpdateContinuousBackups", { TableName: table, PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: !pitrOn } }), pitrOn ? "Turned PITR off." : "Turned PITR on.")).then(pitr.reload)}>
                {pitrOn ? "Turn off" : "Turn on"}
              </Button>
            </Box>
          </SpaceBetween>
        )}
      </Section>
    </SpaceBetween>
  );
}

export function TableDetail() {
  const { name = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const t = useLoader(() => ddb("DescribeTable", { TableName: name }).then((r) => r.Table), [name]);
  const tags = useLoader(async () => (t.data?.TableArn ? (await ddb("ListTagsOfResource", { ResourceArn: t.data.TableArn })).Tags ?? [] : []), [t.data?.TableArn]);
  const pk = keyOf(t.data, "HASH");
  const sk = keyOf(t.data, "RANGE");
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Tables", href: `${B}/tables` }, { text: name, href: tableHref(name) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={t.reload} />
              <Button onClick={() => setDel(true)} data-testid="delete-table">
                Delete table
              </Button>
            </SpaceBetween>
          }
        >
          {name}
        </Header>
        {t.error ? <ErrorAlert error={t.error} onRetry={t.reload} /> : null}
        <Tabs
          tabs={[
            {
              id: "overview",
              label: "Overview",
              content: (
                <Section title="General information">
                  <KV
                    items={[
                      ["Partition key", pk ? `${pk.name} (${typeLabel(pk.type)})` : "-"],
                      ["Sort key", sk ? `${sk.name} (${typeLabel(sk.type)})` : "-"],
                      ["Capacity mode", capacity(t.data)],
                      ["Table status", <Cell field="Status" value={t.data?.TableStatus} />, "table-status"],
                      ["Item count", t.data?.ItemCount],
                      ["Table size", fmtBytes(t.data?.TableSizeBytes)],
                      ["Created", fmtDate(t.data?.CreationDateTime)],
                      ["Amazon Resource Name (ARN)", t.data?.TableArn],
                      ["Stream", t.data?.StreamSpecification?.StreamEnabled ? `${t.data.StreamSpecification.StreamViewType}` : "Off"],
                    ]}
                  />
                </Section>
              ),
            },
            { id: "items", label: "Explore items", content: t.data ? <ItemsExplorer table={t.data} /> : null },
            {
              id: "indexes",
              label: "Indexes",
              content: (
                <Table
                  header={<Header variant="h2">Secondary indexes</Header>}
                  items={[...(t.data?.GlobalSecondaryIndexes ?? []).map((i: any) => ({ ...i, kind: "Global" })), ...(t.data?.LocalSecondaryIndexes ?? []).map((i: any) => ({ ...i, kind: "Local" }))]}
                  columnDefinitions={[
                    { id: "n", header: "Name", cell: (i: any) => i.IndexName },
                    { id: "k", header: "Type", cell: (i: any) => i.kind },
                    { id: "s", header: "Status", cell: (i: any) => i.IndexStatus ?? "ACTIVE" },
                    { id: "p", header: "Partition key", cell: (i: any) => i.KeySchema?.find((k: any) => k.KeyType === "HASH")?.AttributeName },
                    { id: "r", header: "Sort key", cell: (i: any) => i.KeySchema?.find((k: any) => k.KeyType === "RANGE")?.AttributeName ?? "-" },
                    { id: "pr", header: "Projected attributes", cell: (i: any) => i.Projection?.ProjectionType },
                  ]}
                  empty={<Box color="text-body-secondary">No secondary indexes.</Box>}
                />
              ),
            },
            { id: "settings", label: "Additional settings", content: <SettingsTab table={name} /> },
            { id: "tags", label: "Tags", content: <Tags tags={tags.data} loading={tags.loading} /> },
          ]}
        />
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="Table"
          names={[name]}
          warning="All items in the table are deleted."
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await ddb("DeleteTable", { TableName: name });
            flash({ type: "success", content: `Deleting table ${name}.` });
            nav(`${B}/tables`);
          }}
        />
      )}
    </Page>
  );
}

/* ---------------- PartiQL ---------------- */
export function PartiQL() {
  const [stmt, setStmt] = useState("");
  const [rows, setRows] = useState<Record<string, AV>[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const { run, busy } = useRunner();
  const cols = [...new Set((rows ?? []).flatMap((r) => Object.keys(r)))].slice(0, 30);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "PartiQL editor", href: `${B}/partiql` })}>
      <SpaceBetween size="l">
        <Header variant="h1" description="Run SQL-compatible statements (SELECT, INSERT, UPDATE, DELETE) against your tables.">
          PartiQL editor
        </Header>
        <Container>
          <SpaceBetween size="s">
            <Textarea value={stmt} onChange={(e) => setStmt(e.detail.value)} rows={5} placeholder={'SELECT * FROM "my-table" WHERE pk = \'a\''} data-testid="partiql" />
            <Box>
              <Button
                variant="primary"
                loading={!!busy}
                disabled={!stmt.trim()}
                data-testid="run-partiql"
                onClick={() =>
                  run("q", async () => {
                    setErr(null);
                    try {
                      setRows((await ddb("ExecuteStatement", { Statement: stmt })).Items ?? []);
                    } catch (e) {
                      setErr(e);
                      setRows(null);
                    }
                  })
                }
              >
                Run
              </Button>
            </Box>
          </SpaceBetween>
        </Container>
        {err ? <ErrorAlert error={err} /> : null}
        {rows && (
          <Table
            header={<Header variant="h2" counter={`(${rows.length})`}>Items returned</Header>}
            items={rows}
            columnDefinitions={cols.map((c) => ({ id: c, header: c, cell: (r: Record<string, AV>) => cellText(r[c]) }))}
            empty={<Box color="text-body-secondary">The statement returned no items.</Box>}
            data-testid="partiql-results"
          />
        )}
      </SpaceBetween>
    </Page>
  );
}

