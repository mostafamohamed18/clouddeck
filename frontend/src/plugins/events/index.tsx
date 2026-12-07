import { useState } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Checkbox from "@cloudscape-design/components/checkbox";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { CodeEditor } from "../../components/CodeEditor";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, useRunner, type Service } from "../kit";
import { allowQueueSend } from "../kit/sqsPolicy";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/events";
const S: Service = { name: "events", short: "EventBridge", nav: [{ section: "Buses", links: [{ text: "Event buses", href: `${B}/buses` }, { text: "Rules", href: B }] }] };
const ev = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("events", op, params);
const ruleHref = (bus: string, name: string) => `${B}/rule?bus=${encodeURIComponent(bus)}&name=${encodeURIComponent(name)}`;
const SAMPLE_PATTERN = JSON.stringify({ source: ["my.app"], "detail-type": ["OrderPlaced"] }, null, 2);
const jsonErr = (t: string) => {
  try {
    JSON.parse(t);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

function useBuses() {
  return useLoader(() => api.invoke<any>("events", "ListEventBuses", {}, { paginate: true }).then((r) => (r.EventBuses ?? []) as any[]), []);
}

function Rules() {
  const [qs, setQs] = useSearchParams();
  const bus = qs.get("bus") ?? "default";
  const buses = useBuses();
  return (
    <ListPage
      key={bus}
      s={S}
      title="Rules"
      testId="rules"
      load={() => api.invoke<any>("events", "ListRules", { EventBusName: bus }, { paginate: true, maxItems: 1000 }).then((r) => r.Rules ?? [])}
      trackBy="Name"
      createText="Create rule"
      createHref={`${B}/create?bus=${encodeURIComponent(bus)}`}
      crumbs={crumbs(S, { text: "Rules", href: B })}
      top={
        <FormField label="Event bus">
          <Select selectedOption={{ value: bus, label: bus }} onChange={(e) => setQs({ bus: e.detail.selectedOption.value! })} options={(buses.data ?? [{ Name: "default" }]).map((b) => ({ value: b.Name, label: b.Name }))} />
        </FormField>
      }
      columns={[
        { id: "n", header: "Name", sortingField: "Name", cell: (r) => <RLink to={ruleHref(bus, r.Name)} data-testid="rule-link">{r.Name}</RLink> },
        { id: "s", header: "Status", cell: (r) => <Cell field="State" value={r.State} /> },
        { id: "t", header: "Type", cell: (r) => (r.ScheduleExpression ? "Scheduled" : "Event pattern") },
        { id: "d", header: "Description", cell: (r) => r.Description || "-" },
      ]}
      actions={[
        { id: "enable", text: "Enable", enabled: (s) => s.length === 1 && s[0].State !== "ENABLED", run: async (s) => (await ev("EnableRule", { Name: s[0].Name, EventBusName: bus }), `Enabled ${s[0].Name}.`) },
        { id: "disable", text: "Disable", enabled: (s) => s.length === 1 && s[0].State === "ENABLED", run: async (s) => (await ev("DisableRule", { Name: s[0].Name, EventBusName: bus }), `Disabled ${s[0].Name}.`) },
      ]}
      remove={{ noun: "Rule", name: (r) => r.Name, warning: "Its targets are removed first.", run: (r) => deleteRule(bus, r.Name) }}
    />
  );
}

async function deleteRule(bus: string, name: string) {
  const t = (await ev("ListTargetsByRule", { Rule: name, EventBusName: bus })).Targets ?? [];
  if (t.length) await ev("RemoveTargets", { Rule: name, EventBusName: bus, Ids: t.map((x: any) => x.Id) });
  await ev("DeleteRule", { Name: name, EventBusName: bus });
}

function CreateRule() {
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const buses = useBuses();
  const [bus, setBus] = useState(qs.get("bus") ?? "default");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [kind, setKind] = useState("pattern");
  const [pattern, setPattern] = useState(SAMPLE_PATTERN);
  const [schedule, setSchedule] = useState("rate(5 minutes)");
  return (
    <FormPage
      s={S}
      title="Create rule"
      submitText="Create rule"
      crumbs={crumbs(S, { text: "Rules", href: B }, { text: "Create rule", href: `${B}/create` })}
      onCancel={() => nav(`${B}?bus=${encodeURIComponent(bus)}`)}
      validate={() =>
        !/^[a-zA-Z0-9._-]{1,64}$/.test(name) ? "Rule name: 1-64 letters, digits, . _ -." : kind === "pattern" ? (jsonErr(pattern) ? `Event pattern is not valid JSON: ${jsonErr(pattern)}` : null) : /^(rate|cron)\(.+\)$/.test(schedule) ? null : "Schedule: rate(5 minutes) or cron(0 12 * * ? *)."
      }
      onSubmit={async () => {
        await ev("PutRule", { Name: name, EventBusName: bus, Description: desc || undefined, State: "ENABLED", ...(kind === "pattern" ? { EventPattern: pattern } : { ScheduleExpression: schedule }) });
        nav(ruleHref(bus, name));
      }}
    >
      <Container header={<Header variant="h2">Rule detail</Header>}>
        <SpaceBetween size="l">
          <FormField label="Name" data-testid="field-name"><Input value={name} onChange={(e) => setName(e.detail.value)} /></FormField>
          <FormField label="Description - optional"><Input value={desc} onChange={(e) => setDesc(e.detail.value)} /></FormField>
          <FormField label="Event bus">
            <Select selectedOption={{ value: bus, label: bus }} onChange={(e) => setBus(e.detail.selectedOption.value!)} options={(buses.data ?? [{ Name: "default" }]).map((b) => ({ value: b.Name, label: b.Name }))} />
          </FormField>
          <FormField label="Rule type">
            <RadioGroup value={kind} onChange={(e) => setKind(e.detail.value)} items={[{ value: "pattern", label: "Rule with an event pattern" }, { value: "schedule", label: "Schedule", description: "Only on the default bus." }]} />
          </FormField>
        </SpaceBetween>
      </Container>
      {kind === "pattern" ? (
        <Container header={<Header variant="h2" description="Events that match this JSON pattern are sent to the targets.">Event pattern</Header>}>
          <CodeEditor value={pattern} onChange={setPattern} height={220} ariaLabel="Event pattern" />
        </Container>
      ) : (
        <Container header={<Header variant="h2">Schedule</Header>}>
          <FormField label="Schedule expression" constraintText="rate(value unit) or cron(fields)"><Input value={schedule} onChange={(e) => setSchedule(e.detail.value)} /></FormField>
        </Container>
      )}
    </FormPage>
  );
}

function TargetModal({ bus, rule, ruleArn, onClose }: { bus: string; rule: string; ruleArn?: string; onClose: (changed: boolean) => void }) {
  const { run, busy } = useRunner();
  const [arn, setArn] = useState("");
  const [allow, setAllow] = useState(true);
  const isQueue = arn.startsWith("arn:aws:sqs:");
  const [id, setId] = useState(`target-${Math.random().toString(36).slice(2, 8)}`);
  const choices = useLoader(async () => {
    const [q, f, t, s] = await Promise.all([
      api.invoke<any>("sqs", "ListQueues", {}).then((r) => Promise.all((r.QueueUrls ?? []).map((u: string) => api.invoke<any>("sqs", "GetQueueAttributes", { QueueUrl: u, AttributeNames: ["QueueArn"] }).then((a) => ({ value: a.Attributes.QueueArn, label: `SQS: ${u.split("/").pop()}` }))))).catch(() => []),
      api.invoke<any>("lambda", "ListFunctions", {}).then((r) => (r.Functions ?? []).map((x: any) => ({ value: x.FunctionArn, label: `Lambda: ${x.FunctionName}` }))).catch(() => []),
      api.invoke<any>("sns", "ListTopics", {}).then((r) => (r.Topics ?? []).map((x: any) => ({ value: x.TopicArn, label: `SNS: ${x.TopicArn.split(":").pop()}` }))).catch(() => []),
      api.invoke<any>("stepfunctions", "ListStateMachines", {}).then((r) => (r.stateMachines ?? []).map((x: any) => ({ value: x.stateMachineArn, label: `Step Functions: ${x.name}` }))).catch(() => []),
    ]);
    return [...q, ...f, ...t, ...s] as { value: string; label: string }[];
  }, []);
  return (
    <Modal
      visible
      header="Add target"
      onDismiss={() => onClose(false)}
      footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => onClose(false)}>Cancel</Button><Button variant="primary" disabled={!arn.startsWith("arn:") || !id} loading={!!busy} data-testid="confirm-target" onClick={() => run("t", async () => { if (isQueue && allow && ruleArn) await allowQueueSend(arn, "events.amazonaws.com", ruleArn); const r = await ev("PutTargets", { Rule: rule, EventBusName: bus, Targets: [{ Id: id, Arn: arn }] }); if (r.FailedEntryCount) throw { code: r.FailedEntries[0].ErrorCode, message: r.FailedEntries[0].ErrorMessage }; return "Added the target."; }).then((ok) => ok && onClose(true))}>Add</Button></SpaceBetween></Box>}
    >
      <SpaceBetween size="m">
        <FormField label="Target">
          <Select selectedOption={arn ? { value: arn, label: choices.data?.find((c) => c.value === arn)?.label ?? arn } : null} onChange={(e) => setArn(e.detail.selectedOption.value!)} options={choices.data ?? []} statusType={choices.loading ? "loading" : "finished"} filteringType="auto" placeholder="Choose a queue, function, topic or state machine" data-testid="pick-target" />
        </FormField>
        <FormField label="Or a target ARN"><Input value={arn} onChange={(e) => setArn(e.detail.value.trim())} /></FormField>
        <FormField label="Target ID"><Input value={id} onChange={(e) => setId(e.detail.value)} /></FormField>
        {isQueue && (
          <Checkbox checked={allow} onChange={(e) => setAllow(e.detail.checked)} description="Adds a statement to the queue's access policy. Without it the queue rejects the rule's events." data-testid="allow-send">
            Allow this rule to send events to the queue
          </Checkbox>
        )}
      </SpaceBetween>
    </Modal>
  );
}

function RuleDetail() {
  const [qs] = useSearchParams();
  const bus = qs.get("bus") ?? "default";
  const name = qs.get("name") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const { run } = useRunner();
  const [add, setAdd] = useState(false);
  const [del, setDel] = useState(false);
  const r = useLoader(() => ev("DescribeRule", { Name: name, EventBusName: bus }), [bus, name]);
  const t = useLoader(() => ev("ListTargetsByRule", { Rule: name, EventBusName: bus }).then((x) => x.Targets ?? []), [bus, name]);
  const d: any = r.data ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Rules", href: `${B}?bus=${encodeURIComponent(bus)}` }, { text: name, href: ruleHref(bus, name) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<SpaceBetween direction="horizontal" size="xs"><Button onClick={() => run("tg", async () => (await ev(d.State === "ENABLED" ? "DisableRule" : "EnableRule", { Name: name, EventBusName: bus }), d.State === "ENABLED" ? "Disabled the rule." : "Enabled the rule.")).then(r.reload)}>{d.State === "ENABLED" ? "Disable" : "Enable"}</Button><Button onClick={() => setDel(true)} data-testid="delete-rule">Delete</Button></SpaceBetween>}>{name}</Header>
        {r.error ? <ErrorAlert error={r.error} onRetry={r.reload} /> : null}
        <Section title="Rule details">
          <KV columns={3} items={[["Status", <Cell field="State" value={d.State} />], ["Event bus", d.EventBusName ?? bus], ["Type", d.ScheduleExpression ? "Scheduled" : "Event pattern"], ["ARN", d.Arn], ["Description", d.Description], ["Schedule", d.ScheduleExpression]]} />
        </Section>
        <Tabs
          tabs={[
            {
              id: "targets",
              label: "Targets",
              content: (
                <div data-testid="targets-table">
                  <Table
                    header={<Header variant="h2" counter={`(${t.data?.length ?? 0})`} actions={<Button onClick={() => setAdd(true)} data-testid="add-target">Add target</Button>}>Targets</Header>}
                    loading={t.loading}
                    items={t.data ?? []}
                    columnDefinitions={[
                      { id: "id", header: "Target ID", cell: (x: any) => x.Id },
                      { id: "a", header: "ARN", cell: (x: any) => x.Arn },
                      { id: "x", header: "", cell: (x: any) => <Button variant="inline-link" onClick={() => run("rm", async () => (await ev("RemoveTargets", { Rule: name, EventBusName: bus, Ids: [x.Id] }), "Removed the target.")).then(t.reload)}>Remove</Button> },
                    ]}
                    empty={<Box color="text-body-secondary">No targets.</Box>}
                  />
                </div>
              ),
            },
            { id: "pattern", label: "Event pattern", content: <Section title="Event pattern"><pre className="cd-pre">{d.EventPattern ? JSON.stringify(JSON.parse(d.EventPattern), null, 2) : "-"}</pre></Section> },
          ]}
        />
      </SpaceBetween>
      {add && <TargetModal bus={bus} rule={name} ruleArn={d.Arn} onClose={(c) => (setAdd(false), c && t.reload())} />}
      {del && <DeleteModal visible noun="Rule" names={[name]} warning="Its targets are removed first." onCancel={() => setDel(false)} onConfirm={async () => { await deleteRule(bus, name); flash({ type: "success", content: `Deleted rule ${name}.` }); nav(`${B}?bus=${encodeURIComponent(bus)}`); }} />}
    </Page>
  );
}

function Buses() {
  const nav = useNavigate();
  const [send, setSend] = useState<string | null>(null);
  return (
    <>
      <ListPage
        s={S}
        title="Event buses"
        testId="buses"
        load={() => api.invoke<any>("events", "ListEventBuses", {}, { paginate: true }).then((r) => r.EventBuses ?? [])}
        trackBy="Name"
        createText="Create event bus"
        createHref={`${B}/buses/create`}
        crumbs={crumbs(S, { text: "Event buses", href: `${B}/buses` })}
        columns={[
          { id: "n", header: "Name", cell: (b) => <Button variant="inline-link" onClick={() => nav(`${B}?bus=${encodeURIComponent(b.Name)}`)}>{b.Name}</Button> },
          { id: "a", header: "ARN", cell: (b) => b.Arn },
        ]}
        actions={[{ id: "send", text: "Send events", enabled: (s) => s.length === 1, run: async (s) => void setSend(s[0].Name) }]}
        remove={{ noun: "Event bus", name: (b) => b.Name, warning: "Delete its rules first. The default bus can't be deleted.", run: (b) => ev("DeleteEventBus", { Name: b.Name }) }}
      />
      {send && <SendEvents bus={send} onClose={() => setSend(null)} />}
    </>
  );
}

function SendEvents({ bus, onClose }: { bus: string; onClose: () => void }) {
  const { run, busy } = useRunner();
  const [source, setSource] = useState("my.app");
  const [type, setType] = useState("OrderPlaced");
  const [detail, setDetail] = useState('{\n  "orderId": "1234"\n}');
  return (
    <Modal
      visible
      size="large"
      header={`Send events to ${bus}`}
      onDismiss={onClose}
      footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={onClose}>Close</Button><Button variant="primary" disabled={!!jsonErr(detail) || !source || !type} loading={!!busy} data-testid="send-event" onClick={() => run("s", async () => { const r = await ev("PutEvents", { Entries: [{ EventBusName: bus, Source: source, DetailType: type, Detail: detail }] }); if (r.FailedEntryCount) throw { code: r.Entries[0].ErrorCode, message: r.Entries[0].ErrorMessage }; return `Sent event ${r.Entries[0].EventId}.`; })}>Send</Button></SpaceBetween></Box>}
    >
      <SpaceBetween size="m">
        <FormField label="Event source"><Input value={source} onChange={(e) => setSource(e.detail.value)} /></FormField>
        <FormField label="Detail type"><Input value={type} onChange={(e) => setType(e.detail.value)} /></FormField>
        <FormField label="Event detail (JSON)" errorText={jsonErr(detail) ?? undefined}><CodeEditor value={detail} onChange={setDetail} height={160} ariaLabel="Event detail" /></FormField>
      </SpaceBetween>
    </Modal>
  );
}

function CreateBus() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  return (
    <FormPage
      s={S}
      title="Create event bus"
      submitText="Create"
      crumbs={crumbs(S, { text: "Event buses", href: `${B}/buses` }, { text: "Create", href: `${B}/buses/create` })}
      onCancel={() => nav(`${B}/buses`)}
      validate={() => (!/^[a-zA-Z0-9._-]{1,256}$/.test(name) || name === "default" ? "Name: letters, digits, . _ -; not 'default'." : null)}
      onSubmit={async () => {
        await ev("CreateEventBus", { Name: name });
        nav(`${B}/buses`);
      }}
    >
      <Container header={<Header variant="h2">Event bus detail</Header>}>
        <FormField label="Name" data-testid="field-name"><Input value={name} onChange={(e) => setName(e.detail.value)} /></FormField>
      </Container>
    </FormPage>
  );
}

function EventsRoutes() {
  return (
    <Routes>
      <Route index element={<Rules />} />
      <Route path="create" element={<CreateRule />} />
      <Route path="rule" element={<RuleDetail />} />
      <Route path="buses" element={<Buses />} />
      <Route path="buses/create" element={<CreateBus />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "events", Routes: EventsRoutes });
