import { useState } from "react";
import { Navigate, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import LineChart from "@cloudscape-design/components/line-chart";
import Modal from "@cloudscape-design/components/modal";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtBytes, fmtDate, useRunner, type Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/cloudwatch";
const S: Service = {
  name: "cloudwatch",
  short: "CloudWatch",
  nav: [
    { section: "Logs", links: [{ text: "Log groups", href: `${B}/logs` }] },
    { section: "Alarms", links: [{ text: "All alarms", href: `${B}/alarms` }] },
    { section: "Metrics", links: [{ text: "All metrics", href: `${B}/metrics` }] },
  ],
};
const logs = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("logs", op, params);
const cw = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("cloudwatch", op, params);
const gHref = (g: string) => `${B}/logs/group?name=${encodeURIComponent(g)}`;
const sHref = (g: string, s: string) => `${B}/logs/stream?group=${encodeURIComponent(g)}&stream=${encodeURIComponent(s)}`;
const RETENTION = [0, 1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288, 3653];
const retLabel = (d?: number) => (d ? `${d} day(s)` : "Never expire");

/* ---------------- Logs ---------------- */
function LogGroups() {
  return (
    <ListPage
      s={S}
      title="Log groups"
      testId="log-groups"
      load={() => api.invoke<any>("logs", "DescribeLogGroups", {}, { paginate: true, maxItems: 2000 }).then((r) => r.logGroups ?? [])}
      trackBy="logGroupName"
      multi
      createText="Create log group"
      createHref={`${B}/logs/create`}
      crumbs={crumbs(S, { text: "Log groups", href: `${B}/logs` })}
      columns={[
        { id: "n", header: "Log group", sortingField: "logGroupName", cell: (g) => <RLink to={gHref(g.logGroupName)} data-testid="log-group-link">{g.logGroupName}</RLink> },
        { id: "r", header: "Retention", cell: (g) => retLabel(g.retentionInDays) },
        { id: "s", header: "Stored bytes", cell: (g) => fmtBytes(g.storedBytes ?? 0) },
        { id: "c", header: "Creation time", sortingField: "creationTime", cell: (g) => fmtDate(g.creationTime) },
      ]}
      remove={{ noun: "Log group", name: (g) => g.logGroupName, warning: "All log streams and events in it are deleted.", run: (g) => logs("DeleteLogGroup", { logGroupName: g.logGroupName }) }}
    />
  );
}

function CreateLogGroup() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [ret, setRet] = useState(0);
  return (
    <FormPage
      s={S}
      title="Create log group"
      submitText="Create"
      crumbs={crumbs(S, { text: "Log groups", href: `${B}/logs` }, { text: "Create", href: `${B}/logs/create` })}
      onCancel={() => nav(`${B}/logs`)}
      validate={() => (!/^[a-zA-Z0-9_\-/.#]{1,512}$/.test(name) ? "Name: 1-512 letters, digits and _ - / . #." : null)}
      onSubmit={async () => {
        await logs("CreateLogGroup", { logGroupName: name });
        if (ret) await logs("PutRetentionPolicy", { logGroupName: name, retentionInDays: ret });
        nav(gHref(name));
      }}
    >
      <Container header={<Header variant="h2">Log group details</Header>}>
        <SpaceBetween size="l">
          <FormField label="Log group name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="/my/app" />
          </FormField>
          <FormField label="Retention setting">
            <Select selectedOption={{ value: String(ret), label: retLabel(ret) }} onChange={(e) => setRet(Number(e.detail.selectedOption.value))} options={RETENTION.map((d) => ({ value: String(d), label: retLabel(d) }))} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function LogGroup() {
  const [qs] = useSearchParams();
  const name = qs.get("name") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const { run, busy } = useRunner();
  const [del, setDel] = useState(false);
  const [newStream, setNewStream] = useState<string | null>(null);
  const [ret, setRet] = useState<number | null>(null);
  const g = useLoader(() => logs("DescribeLogGroups", { logGroupNamePrefix: name }).then((r) => (r.logGroups ?? []).find((x: any) => x.logGroupName === name) ?? Promise.reject({ code: "ResourceNotFoundException", message: `Log group ${name} does not exist.` })), [name]);
  const streams = useLoader(() => api.invoke<any>("logs", "DescribeLogStreams", { logGroupName: name, orderBy: "LastEventTime", descending: true }, { paginate: true, maxItems: 500 }).then((r) => r.logStreams ?? []), [name]);
  const d: any = g.data ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Log groups", href: `${B}/logs` }, { text: name, href: gHref(name) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<SpaceBetween direction="horizontal" size="xs"><Button onClick={() => nav(`${B}/logs/search?group=${encodeURIComponent(name)}`)}>Search log group</Button><Button onClick={() => setDel(true)} data-testid="delete-log-group">Delete</Button></SpaceBetween>}>
          {name}
        </Header>
        {g.error ? <ErrorAlert error={g.error} onRetry={g.reload} /> : null}
        <Section title="Log group details" actions={<Button onClick={() => setRet(d.retentionInDays ?? 0)} data-testid="edit-retention">Edit retention</Button>}>
          <KV columns={3} items={[["Retention", retLabel(d.retentionInDays), "retention"], ["Stored bytes", fmtBytes(d.storedBytes ?? 0)], ["Creation time", fmtDate(d.creationTime)], ["ARN", d.arn], ["Metric filters", d.metricFilterCount ?? 0], ["KMS key", d.kmsKeyId]]} />
        </Section>
        <div data-testid="log-streams">
        <Table
          header={
            <Header variant="h2" counter={`(${streams.data?.length ?? 0})`} actions={<SpaceBetween direction="horizontal" size="xs"><Button iconName="refresh" ariaLabel="Refresh" onClick={streams.reload} /><Button onClick={() => setNewStream("")}>Create log stream</Button></SpaceBetween>}>
              Log streams
            </Header>
          }
          loading={streams.loading}
          items={streams.data ?? []}
          columnDefinitions={[
            { id: "n", header: "Log stream", cell: (s: any) => <RLink to={sHref(name, s.logStreamName)} data-testid="log-stream-link">{s.logStreamName}</RLink> },
            { id: "l", header: "Last event time", cell: (s: any) => fmtDate(s.lastEventTimestamp) },
            { id: "c", header: "Created", cell: (s: any) => fmtDate(s.creationTime) },
            { id: "x", header: "", cell: (s: any) => <Button variant="inline-link" onClick={() => run("ds", async () => (await logs("DeleteLogStream", { logGroupName: name, logStreamName: s.logStreamName }), `Deleted ${s.logStreamName}.`)).then(streams.reload)}>Delete</Button> },
          ]}
          empty={<Box color="text-body-secondary">No log streams.</Box>}
        />
        </div>
      </SpaceBetween>
      {newStream !== null && (
        <Modal visible header="Create log stream" onDismiss={() => setNewStream(null)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => setNewStream(null)}>Cancel</Button><Button variant="primary" disabled={!newStream || /[:*]/.test(newStream)} loading={busy === "cs"} onClick={() => run("cs", async () => (await logs("CreateLogStream", { logGroupName: name, logStreamName: newStream }), `Created ${newStream}.`)).then((ok) => ok && (setNewStream(null), streams.reload()))}>Create</Button></SpaceBetween></Box>}>
          <FormField label="Log stream name" constraintText="Can't contain : or *.">
            <Input value={newStream} onChange={(e) => setNewStream(e.detail.value)} />
          </FormField>
        </Modal>
      )}
      {ret !== null && (
        <Modal visible header="Edit retention setting" onDismiss={() => setRet(null)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => setRet(null)}>Cancel</Button><Button variant="primary" loading={busy === "r"} data-testid="save-retention" onClick={() => run("r", async () => (ret ? await logs("PutRetentionPolicy", { logGroupName: name, retentionInDays: ret }) : await logs("DeleteRetentionPolicy", { logGroupName: name }), "Saved the retention setting.")).then((ok) => ok && (setRet(null), g.reload()))}>Save</Button></SpaceBetween></Box>}>
          <FormField label="Expire events after">
            <Select selectedOption={{ value: String(ret), label: retLabel(ret) }} onChange={(e) => setRet(Number(e.detail.selectedOption.value))} options={RETENTION.map((x) => ({ value: String(x), label: retLabel(x) }))} data-testid="retention-select" />
          </FormField>
        </Modal>
      )}
      {del && (
        <DeleteModal visible noun="Log group" names={[name]} warning="All log streams and events in it are deleted." onCancel={() => setDel(false)} onConfirm={async () => { await logs("DeleteLogGroup", { logGroupName: name }); flash({ type: "success", content: `Deleted log group ${name}.` }); nav(`${B}/logs`); }} />
      )}
    </Page>
  );
}

const RANGES: [string, number][] = [["Last 5 minutes", 5], ["Last 1 hour", 60], ["Last 12 hours", 720], ["Last 1 day", 1440], ["Last 1 week", 10080], ["All time", 0]];

/** Events of one stream, or a filter over the whole group when no stream is given. */
function Events({ group, stream }: { group: string; stream?: string }) {
  const [filter, setFilter] = useState("");
  const [applied, setApplied] = useState("");
  const [range, setRange] = useState(stream ? 0 : 60);
  const ev = useLoader(async () => {
    const start = range ? Date.now() - range * 60_000 : undefined;
    if (stream && !applied) {
      const r = await logs("GetLogEvents", { logGroupName: group, logStreamName: stream, startFromHead: false, limit: 1000, ...(start ? { startTime: start } : {}) });
      return r.events ?? [];
    }
    const r = await api.invoke<any>("logs", "FilterLogEvents", { logGroupName: group, ...(stream ? { logStreamNames: [stream] } : {}), ...(applied ? { filterPattern: applied } : {}), ...(start ? { startTime: start } : {}) }, { paginate: true, maxItems: 1000 });
    return r.events ?? [];
  }, [group, stream, applied, range]);
  return (
    <div data-testid="log-events">
    <Table
      header={
        <Header variant="h2" counter={`(${ev.data?.length ?? 0})`} actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={ev.reload} data-testid="refresh-events" />}>
          Log events
        </Header>
      }
      filter={
        <SpaceBetween direction="horizontal" size="xs">
          <div style={{ minWidth: 360 }} onKeyDown={(e) => e.key === "Enter" && setApplied(filter)}>
            <TextFilter filteringText={filter} onChange={(e) => (setFilter(e.detail.filteringText), e.detail.filteringText === "" && setApplied(""))} filteringPlaceholder='Filter events (press Enter), e.g. ERROR or "exact phrase"' data-testid="event-filter" />
          </div>
          <Select selectedOption={{ value: String(range), label: RANGES.find((r) => r[1] === range)![0] }} onChange={(e) => setRange(Number(e.detail.selectedOption.value))} options={RANGES.map(([l, v]) => ({ value: String(v), label: l }))} />
        </SpaceBetween>
      }
      loading={ev.loading}
      items={ev.data ?? []}
      wrapLines
      columnDefinitions={[
        { id: "t", header: "Timestamp", width: 220, cell: (e: any) => fmtDate(e.timestamp) },
        ...(stream ? [] : [{ id: "s", header: "Log stream", width: 220, cell: (e: any) => <RLink to={sHref(group, e.logStreamName)}>{e.logStreamName}</RLink> }]),
        { id: "m", header: "Message", cell: (e: any) => <span style={{ fontFamily: "monospace", whiteSpace: "pre-wrap" }}>{e.message}</span> },
      ]}
      empty={ev.error ? <ErrorAlert error={ev.error} /> : <Box color="text-body-secondary">No events in this time range.</Box>}
    />
    </div>
  );
}

function LogStream() {
  const [qs] = useSearchParams();
  const group = qs.get("group") ?? "";
  const stream = qs.get("stream") ?? "";
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Log groups", href: `${B}/logs` }, { text: group, href: gHref(group) }, { text: stream, href: sHref(group, stream) })}>
      <SpaceBetween size="l">
        <Header variant="h1">{stream}</Header>
        <Events group={group} stream={stream} />
      </SpaceBetween>
    </Page>
  );
}

function LogSearch() {
  const [qs] = useSearchParams();
  const group = qs.get("group") ?? "";
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Log groups", href: `${B}/logs` }, { text: group, href: gHref(group) }, { text: "Search", href: "#" })}>
      <SpaceBetween size="l">
        <Header variant="h1" description="Events from every stream in the group.">Search: {group}</Header>
        <Events group={group} />
      </SpaceBetween>
    </Page>
  );
}

/* ---------------- Alarms ---------------- */
const STAT = ["Average", "Sum", "Minimum", "Maximum", "SampleCount"];
const CMP: [string, string][] = [["GreaterThanThreshold", ">"], ["GreaterThanOrEqualToThreshold", ">="], ["LessThanThreshold", "<"], ["LessThanOrEqualToThreshold", "<="]];

function Alarms() {
  return (
    <ListPage
      s={S}
      title="Alarms"
      testId="alarms"
      load={() => api.invoke<any>("cloudwatch", "DescribeAlarms", {}, { paginate: true, maxItems: 1000 }).then((r) => [...(r.MetricAlarms ?? []), ...(r.CompositeAlarms ?? [])])}
      trackBy="AlarmName"
      multi
      createText="Create alarm"
      createHref={`${B}/alarms/create`}
      crumbs={crumbs(S, { text: "Alarms", href: `${B}/alarms` })}
      columns={[
        { id: "n", header: "Name", sortingField: "AlarmName", cell: (a) => a.AlarmName },
        { id: "s", header: "State", cell: (a) => <Cell field="StateValue" value={a.StateValue} /> },
        { id: "u", header: "Last state update", cell: (a) => fmtDate(a.StateUpdatedTimestamp) },
        { id: "c", header: "Conditions", cell: (a) => (a.MetricName ? `${a.MetricName} ${CMP.find((c) => c[0] === a.ComparisonOperator)?.[1] ?? a.ComparisonOperator} ${a.Threshold} for ${a.EvaluationPeriods} datapoint(s) within ${a.Period * a.EvaluationPeriods}s` : a.AlarmRule ?? "-") },
        { id: "a", header: "Actions", cell: (a) => (a.ActionsEnabled ? "Actions enabled" : "No actions") },
      ]}
      remove={{ noun: "Alarm", name: (a) => a.AlarmName, run: (a) => cw("DeleteAlarms", { AlarmNames: [a.AlarmName] }) }}
    />
  );
}

function CreateAlarm() {
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const [a, setA] = useState({ name: "", ns: qs.get("namespace") ?? "", metric: qs.get("metric") ?? "", dims: qs.get("dims") ?? "", stat: "Average", period: "300", cmp: "GreaterThanThreshold", threshold: "", periods: "1", topic: "" });
  const set = (k: keyof typeof a) => (e: { detail: { value: string } }) => setA({ ...a, [k]: e.detail.value });
  const { data: topics } = useLoader(() => api.invoke<any>("sns", "ListTopics", {}, { paginate: true }).then((r) => (r.Topics ?? []).map((t: any) => t.TopicArn)).catch(() => []), []);
  return (
    <FormPage
      s={S}
      title="Create alarm"
      submitText="Create alarm"
      crumbs={crumbs(S, { text: "Alarms", href: `${B}/alarms` }, { text: "Create alarm", href: `${B}/alarms/create` })}
      onCancel={() => nav(`${B}/alarms`)}
      validate={() =>
        !a.name ? "Alarm name is required." : !a.ns || !a.metric ? "Namespace and metric name are required." : a.threshold === "" || !Number.isFinite(Number(a.threshold)) ? "Threshold must be a number." : !(Number(a.period) >= 10) ? "Period must be at least 10 seconds." : !(Number(a.periods) >= 1) ? "Datapoints must be at least 1." : a.dims && !a.dims.split(",").every((d) => /^[^=]+=.+$/.test(d.trim())) ? "Dimensions: Name=Value pairs separated by commas." : null
      }
      onSubmit={async () => {
        const dims = a.dims ? a.dims.split(",").map((d) => { const [Name, ...v] = d.trim().split("="); return { Name, Value: v.join("=") }; }) : [];
        await cw("PutMetricAlarm", { AlarmName: a.name, Namespace: a.ns, MetricName: a.metric, Dimensions: dims, Statistic: a.stat, Period: Number(a.period), EvaluationPeriods: Number(a.periods), Threshold: Number(a.threshold), ComparisonOperator: a.cmp, ...(a.topic ? { AlarmActions: [a.topic] } : {}) });
        nav(`${B}/alarms`);
      }}
    >
      <Container header={<Header variant="h2">Metric</Header>}>
        <ColumnLayout columns={2}>
          <FormField label="Namespace" data-testid="field-namespace"><Input value={a.ns} onChange={set("ns")} placeholder="AWS/Lambda" /></FormField>
          <FormField label="Metric name" data-testid="field-metric"><Input value={a.metric} onChange={set("metric")} placeholder="Errors" /></FormField>
          <FormField label="Dimensions - optional" constraintText="Name=Value, comma separated"><Input value={a.dims} onChange={set("dims")} placeholder="FunctionName=my-function" /></FormField>
          <FormField label="Statistic"><Select selectedOption={{ value: a.stat, label: a.stat }} onChange={(e) => setA({ ...a, stat: e.detail.selectedOption.value! })} options={STAT.map((s) => ({ value: s, label: s }))} /></FormField>
          <FormField label="Period (seconds)"><Input type="number" value={a.period} onChange={set("period")} /></FormField>
        </ColumnLayout>
      </Container>
      <Container header={<Header variant="h2">Conditions</Header>}>
        <ColumnLayout columns={3}>
          <FormField label="Whenever the metric is"><Select selectedOption={{ value: a.cmp, label: CMP.find((c) => c[0] === a.cmp)![1] }} onChange={(e) => setA({ ...a, cmp: e.detail.selectedOption.value! })} options={CMP.map(([v, l]) => ({ value: v, label: l, description: v }))} /></FormField>
          <FormField label="Threshold" data-testid="field-threshold"><Input type="number" value={a.threshold} onChange={set("threshold")} /></FormField>
          <FormField label="Datapoints to alarm"><Input type="number" value={a.periods} onChange={set("periods")} /></FormField>
        </ColumnLayout>
      </Container>
      <Container header={<Header variant="h2">Notification and name</Header>}>
        <SpaceBetween size="l">
          <FormField label="Send a notification to (SNS topic) - optional">
            <Select selectedOption={a.topic ? { value: a.topic, label: a.topic.split(":").pop() } : { value: "", label: "None" }} onChange={(e) => setA({ ...a, topic: e.detail.selectedOption.value! })} options={[{ value: "", label: "None" }, ...(topics ?? []).map((t: string) => ({ value: t, label: t.split(":").pop(), description: t }))]} />
          </FormField>
          <FormField label="Alarm name" data-testid="field-name"><Input value={a.name} onChange={set("name")} /></FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

/* ---------------- Metrics ---------------- */
function Metrics() {
  const nav = useNavigate();
  const [ns, setNs] = useState<string | null>(null);
  const [sel, setSel] = useState<any | null>(null);
  const [stat, setStat] = useState("Average");
  const [hours, setHours] = useState(3);
  const all = useLoader(() => api.invoke<any>("cloudwatch", "ListMetrics", {}, { paginate: true, maxItems: 5000 }).then((r) => r.Metrics ?? []), []);
  const namespaces: string[] = [...new Set<string>((all.data ?? []).map((m: any) => m.Namespace as string))].sort();
  const metrics = (all.data ?? []).filter((m: any) => m.Namespace === ns);
  const data = useLoader(async () => {
    if (!sel) return null;
    const end = new Date();
    const start = new Date(end.getTime() - hours * 3600_000);
    const period = Math.max(60, Math.ceil((hours * 3600) / 300 / 60) * 60);
    const r = await cw("GetMetricStatistics", { Namespace: sel.Namespace, MetricName: sel.MetricName, Dimensions: sel.Dimensions ?? [], StartTime: start.toISOString(), EndTime: end.toISOString(), Period: period, Statistics: [stat] });
    return (r.Datapoints ?? []).map((d: any) => ({ x: new Date(d.Timestamp), y: d[stat] })).sort((p: any, q: any) => p.x - q.x);
  }, [sel, stat, hours]);
  const dimText = (m: any) => (m.Dimensions ?? []).map((d: any) => `${d.Name}=${d.Value}`).join(", ");
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Metrics", href: `${B}/metrics` })}>
      <SpaceBetween size="l">
        <Header variant="h1" description="Pick a namespace, then a metric to graph it.">Metrics</Header>
        {all.error ? <ErrorAlert error={all.error} onRetry={all.reload} /> : null}
        {sel && (
          <Container
            header={
              <Header
                variant="h2"
                description={dimText(sel) || "No dimensions"}
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Select selectedOption={{ value: stat, label: stat }} onChange={(e) => setStat(e.detail.selectedOption.value!)} options={STAT.map((s) => ({ value: s, label: s }))} />
                    <Select selectedOption={{ value: String(hours), label: `${hours}h` }} onChange={(e) => setHours(Number(e.detail.selectedOption.value))} options={[1, 3, 12, 24, 72, 168].map((h) => ({ value: String(h), label: `${h}h` }))} />
                    <Button onClick={() => nav(`${B}/alarms/create?namespace=${encodeURIComponent(sel.Namespace)}&metric=${encodeURIComponent(sel.MetricName)}&dims=${encodeURIComponent(dimText(sel))}`)}>Create alarm</Button>
                  </SpaceBetween>
                }
              >
                {sel.Namespace} · {sel.MetricName}
              </Header>
            }
          >
            <LineChart
              series={[{ title: `${sel.MetricName} (${stat})`, type: "line", data: data.data ?? [] }]}
              xScaleType="time"
              height={260}
              statusType={data.loading ? "loading" : data.error ? "error" : "finished"}
              hideFilter
              empty={<Box color="text-body-secondary">No datapoints in this time range.</Box>}
              i18nStrings={{ xTickFormatter: (d) => (d as Date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }}
            />
          </Container>
        )}
        <Tabs
          activeTabId={ns ? "metrics" : "namespaces"}
          onChange={(e) => e.detail.activeTabId === "namespaces" && setNs(null)}
          tabs={[
            {
              id: "namespaces",
              label: "Namespaces",
              content: (
                <Table
                  loading={all.loading}
                  items={namespaces.map((n) => ({ n, c: (all.data ?? []).filter((m: any) => m.Namespace === n).length }))}
                  columnDefinitions={[
                    { id: "n", header: "Namespace", cell: (x) => <Button variant="inline-link" onClick={() => setNs(x.n)}>{x.n}</Button> },
                    { id: "c", header: "Metrics", cell: (x) => x.c },
                  ]}
                  empty={<Box color="text-body-secondary">No metrics yet. Services publish metrics as they are used.</Box>}
                />
              ),
            },
            {
              id: "metrics",
              label: ns ?? "Metrics",
              disabled: !ns,
              content: (
                <Table
                  items={metrics}
                  columnDefinitions={[
                    { id: "m", header: "Metric name", cell: (m: any) => <Button variant="inline-link" onClick={() => setSel(m)}>{m.MetricName}</Button> },
                    { id: "d", header: "Dimensions", cell: (m: any) => dimText(m) || "-" },
                  ]}
                />
              ),
            },
          ]}
        />
      </SpaceBetween>
    </Page>
  );
}

function CwRoutes() {
  return (
    <Routes>
      <Route index element={<LogGroups />} />
      <Route path="logs" element={<LogGroups />} />
      <Route path="logs/create" element={<CreateLogGroup />} />
      <Route path="logs/group" element={<LogGroup />} />
      <Route path="logs/stream" element={<LogStream />} />
      <Route path="logs/search" element={<LogSearch />} />
      <Route path="alarms" element={<Alarms />} />
      <Route path="alarms/create" element={<CreateAlarm />} />
      <Route path="metrics" element={<Metrics />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "cloudwatch", Routes: CwRoutes });

/* The Logs service has its own registry entry: send its key pages to the hand-built ones. */
function LogsRoutes() {
  return (
    <Routes>
      <Route index element={<LogGroups />} />
      <Route path="r/LogGroup" element={<LogGroups />} />
      <Route path="r/LogGroup/item" element={<LogGroupFromQuery />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}
function LogGroupFromQuery() {
  const [qs] = useSearchParams();
  const g = qs.get("logGroupName");
  return <Navigate to={g ? gHref(g) : `${B}/logs`} replace />;
}
registerPlugin({ service: "logs", Routes: LogsRoutes });
