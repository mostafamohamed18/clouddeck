import { useState } from "react";
import { Route, Routes, useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner, type Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/kinesis";
const S: Service = { name: "kinesis", short: "Kinesis", nav: [{ text: "Data streams", href: B }] };
const kin = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("kinesis", op, params);
const sHref = (n: string) => `${B}/streams/${encodeURIComponent(n)}`;
const utf8b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
/** Record data arrives as text when it is UTF-8, otherwise as {$base64}. */
const dataText = (d: any) => (typeof d === "string" ? d : d?.$base64 ? `(binary, base64) ${d.$base64}` : "");

async function streams(): Promise<any[]> {
  const names: string[] = (await api.invoke<any>("kinesis", "ListStreams", {}, { paginate: true, maxItems: 1000 })).StreamNames ?? [];
  return Promise.all(names.map((n) => kin("DescribeStreamSummary", { StreamName: n }).then((r) => r.StreamDescriptionSummary).catch(() => ({ StreamName: n }))));
}

function Streams() {
  return (
    <ListPage
      s={S}
      title="Data streams"
      testId="streams"
      load={streams}
      trackBy="StreamName"
      createText="Create data stream"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Data streams", href: B })}
      columns={[
        { id: "n", header: "Data stream name", sortingField: "StreamName", cell: (s) => <RLink to={sHref(s.StreamName)} data-testid="stream-link">{s.StreamName}</RLink> },
        { id: "s", header: "Status", cell: (s) => <Cell field="StreamStatus" value={s.StreamStatus} /> },
        { id: "m", header: "Capacity mode", cell: (s) => s.StreamModeDetails?.StreamMode ?? "-" },
        { id: "o", header: "Open shards", cell: (s) => s.OpenShardCount ?? "-" },
        { id: "r", header: "Retention", cell: (s) => (s.RetentionPeriodHours ? `${s.RetentionPeriodHours} hours` : "-") },
        { id: "c", header: "Created", cell: (s) => fmtDate(s.StreamCreationTimestamp) },
      ]}
      remove={{ noun: "Data stream", name: (s) => s.StreamName, warning: "Its records are deleted.", run: (s) => kin("DeleteStream", { StreamName: s.StreamName, EnforceConsumerDeletion: true }) }}
    />
  );
}

function CreateStream() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [mode, setMode] = useState("ON_DEMAND");
  const [shards, setShards] = useState("1");
  return (
    <FormPage
      s={S}
      title="Create data stream"
      submitText="Create data stream"
      crumbs={crumbs(S, { text: "Data streams", href: B }, { text: "Create", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^[a-zA-Z0-9_.-]{1,128}$/.test(name) ? "Name: 1-128 letters, digits, _ . -." : mode === "PROVISIONED" && !(Number(shards) >= 1 && Number(shards) <= 500) ? "Shards: 1-500." : null)}
      onSubmit={async () => {
        await kin("CreateStream", { StreamName: name, StreamModeDetails: { StreamMode: mode }, ...(mode === "PROVISIONED" ? { ShardCount: Number(shards) } : {}) });
        nav(sHref(name));
      }}
    >
      <Container header={<Header variant="h2">Data stream configuration</Header>}>
        <SpaceBetween size="l">
          <FormField label="Data stream name" data-testid="field-name"><Input value={name} onChange={(e) => setName(e.detail.value)} /></FormField>
          <FormField label="Capacity mode">
            <RadioGroup value={mode} onChange={(e) => setMode(e.detail.value)} items={[{ value: "ON_DEMAND", label: "On-demand", description: "Scales automatically." }, { value: "PROVISIONED", label: "Provisioned", description: "You choose the number of shards." }]} />
          </FormField>
          {mode === "PROVISIONED" && <FormField label="Provisioned shards"><Input type="number" value={shards} onChange={(e) => setShards(e.detail.value)} /></FormField>}
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function DataViewer({ stream, shards }: { stream: string; shards: any[] }) {
  const { run, busy } = useRunner();
  const [key, setKey] = useState("key-1");
  const [data, setData] = useState("");
  const [shard, setShard] = useState<string>("");
  const [pos, setPos] = useState("TRIM_HORIZON");
  const [records, setRecords] = useState<any[] | null>(null);
  const cur = shard || shards[0]?.ShardId || "";
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2" actions={<Button variant="primary" disabled={!data || !key} loading={busy === "p"} data-testid="put-record" onClick={() => run("p", async () => { const r = await kin("PutRecord", { StreamName: stream, PartitionKey: key, Data: { $base64: utf8b64(data) } }); setData(""); return `Put record ${r.SequenceNumber} into ${r.ShardId}.`; })}>Put record</Button>}>Put record</Header>}>
        <SpaceBetween size="m">
          <FormField label="Partition key"><Input value={key} onChange={(e) => setKey(e.detail.value)} /></FormField>
          <FormField label="Data (UTF-8)"><Textarea value={data} onChange={(e) => setData(e.detail.value)} rows={3} data-testid="record-data" /></FormField>
        </SpaceBetween>
      </Container>
      <Container
        header={
          <Header
            variant="h2"
            description="Reads up to 100 records from one shard."
            actions={
              <Button
                loading={busy === "g"}
                disabled={!cur}
                data-testid="get-records"
                onClick={() =>
                  run("g", async () => {
                    const it = (await kin("GetShardIterator", { StreamName: stream, ShardId: cur, ShardIteratorType: pos })).ShardIterator;
                    setRecords((await kin("GetRecords", { ShardIterator: it, Limit: 100 })).Records ?? []);
                  })
                }
              >
                Get records
              </Button>
            }
          >
            Data viewer
          </Header>
        }
      >
        <SpaceBetween size="m">
          <SpaceBetween direction="horizontal" size="s">
            <FormField label="Shard"><Select selectedOption={cur ? { value: cur, label: cur } : null} onChange={(e) => setShard(e.detail.selectedOption.value!)} options={shards.map((s) => ({ value: s.ShardId, label: s.ShardId }))} /></FormField>
            <FormField label="Starting position"><Select selectedOption={{ value: pos, label: pos === "TRIM_HORIZON" ? "Trim horizon (oldest)" : "Latest" }} onChange={(e) => setPos(e.detail.selectedOption.value!)} options={[{ value: "TRIM_HORIZON", label: "Trim horizon (oldest)" }, { value: "LATEST", label: "Latest" }]} /></FormField>
          </SpaceBetween>
          {records && (
            <div data-testid="records">
              <Table
                variant="embedded"
                items={records}
                wrapLines
                columnDefinitions={[
                  { id: "pk", header: "Partition key", cell: (r: any) => r.PartitionKey },
                  { id: "d", header: "Data", cell: (r: any) => <span style={{ fontFamily: "monospace", whiteSpace: "pre-wrap" }}>{dataText(r.Data)}</span> },
                  { id: "t", header: "Arrival", cell: (r: any) => fmtDate(r.ApproximateArrivalTimestamp) },
                  { id: "s", header: "Sequence number", cell: (r: any) => r.SequenceNumber },
                ]}
                empty={<Box color="text-body-secondary">No records in this shard from that position.</Box>}
              />
            </div>
          )}
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  );
}

function StreamDetail() {
  const { name = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const s = useLoader(() => kin("DescribeStreamSummary", { StreamName: name }).then((r) => r.StreamDescriptionSummary), [name]);
  const shards = useLoader(() => api.invoke<any>("kinesis", "ListShards", { StreamName: name }, { paginate: true }).then((r) => r.Shards ?? []), [name]);
  const d: any = s.data ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Data streams", href: B }, { text: name, href: sHref(name) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<SpaceBetween direction="horizontal" size="xs"><Button iconName="refresh" ariaLabel="Refresh" onClick={() => (s.reload(), shards.reload())} /><Button onClick={() => setDel(true)} data-testid="delete-stream">Delete</Button></SpaceBetween>}>{name}</Header>
        {s.error ? <ErrorAlert error={s.error} onRetry={s.reload} /> : null}
        <Section title="Data stream summary">
          <KV columns={4} items={[["Status", <Cell field="StreamStatus" value={d.StreamStatus} />, "stream-status"], ["Capacity mode", d.StreamModeDetails?.StreamMode], ["ARN", d.StreamARN], ["Open shards", d.OpenShardCount], ["Retention", d.RetentionPeriodHours ? `${d.RetentionPeriodHours} hours` : "-"], ["Encryption", d.EncryptionType], ["Consumers", d.ConsumerCount], ["Created", fmtDate(d.StreamCreationTimestamp)]]} />
        </Section>
        <Tabs
          tabs={[
            { id: "data", label: "Data viewer", content: d.StreamStatus === "ACTIVE" || d.StreamStatus === "UPDATING" ? <DataViewer stream={name} shards={shards.data ?? []} /> : <Box color="text-body-secondary">The stream is {d.StreamStatus ?? "loading"}. Refresh when it is active.</Box> },
            {
              id: "shards",
              label: "Shards",
              content: (
                <Table
                  loading={shards.loading}
                  items={shards.data ?? []}
                  columnDefinitions={[
                    { id: "i", header: "Shard ID", cell: (x: any) => x.ShardId },
                    { id: "p", header: "Parent", cell: (x: any) => x.ParentShardId ?? "-" },
                    { id: "h", header: "Hash key range", cell: (x: any) => `${x.HashKeyRange?.StartingHashKey} – ${x.HashKeyRange?.EndingHashKey}` },
                    { id: "s", header: "Status", cell: (x: any) => (x.SequenceNumberRange?.EndingSequenceNumber ? "Closed" : "Open") },
                  ]}
                />
              ),
            },
          ]}
        />
      </SpaceBetween>
      {del && <DeleteModal visible noun="Data stream" names={[name]} warning="Its records are deleted." onCancel={() => setDel(false)} onConfirm={async () => { await kin("DeleteStream", { StreamName: name, EnforceConsumerDeletion: true }); flash({ type: "success", content: `Deleting ${name}.` }); nav(B); }} />}
    </Page>
  );
}

function KinesisRoutes() {
  return (
    <Routes>
      <Route index element={<Streams />} />
      <Route path="create" element={<CreateStream />} />
      <Route path="streams/:name" element={<StreamDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "kinesis", Routes: KinesisRoutes });
