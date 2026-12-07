import { useState } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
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
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner, type Service } from "../kit";
import { StateGraph, statusFromHistory } from "./Graph";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/stepfunctions";
const S: Service = { name: "stepfunctions", short: "Step Functions", nav: [{ text: "State machines", href: B }] };
const sfn = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("stepfunctions", op, params);
const smHref = (arn: string) => `${B}/state-machine?arn=${encodeURIComponent(arn)}`;
const exHref = (arn: string) => `${B}/execution?arn=${encodeURIComponent(arn)}`;
const SAMPLE = {
  Comment: "A Hello World example with a choice",
  StartAt: "Greet",
  States: {
    Greet: { Type: "Pass", Result: { greeting: "Hello from CloudDeck" }, ResultPath: "$.result", Next: "IsLoud" },
    IsLoud: { Type: "Choice", Choices: [{ Variable: "$.loud", BooleanEquals: true, Next: "Shout" }], Default: "Done" },
    Shout: { Type: "Pass", Result: "HELLO!", ResultPath: "$.shout", Next: "Done" },
    Done: { Type: "Succeed" },
  },
};

function parse(t: string): { def: any; err: string | null } {
  try {
    const d = JSON.parse(t);
    if (!d.StartAt || typeof d.States !== "object") return { def: d, err: "A definition needs StartAt and States." };
    if (!d.States[d.StartAt]) return { def: d, err: `StartAt "${d.StartAt}" is not one of the states.` };
    return { def: d, err: null };
  } catch (e) {
    return { def: null, err: `Not valid JSON: ${(e as Error).message}` };
  }
}

function Machines() {
  return (
    <ListPage
      s={S}
      title="State machines"
      testId="state-machines"
      load={() => api.invoke<any>("stepfunctions", "ListStateMachines", {}, { paginate: true, maxItems: 1000 }).then((r) => r.stateMachines ?? [])}
      trackBy="stateMachineArn"
      createText="Create state machine"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "State machines", href: B })}
      columns={[
        { id: "n", header: "Name", sortingField: "name", cell: (m) => <RLink to={smHref(m.stateMachineArn)} data-testid="sm-link">{m.name}</RLink> },
        { id: "t", header: "Type", cell: (m) => m.type },
        { id: "c", header: "Creation date", sortingField: "creationDate", cell: (m) => fmtDate(m.creationDate) },
      ]}
      remove={{ noun: "State machine", name: (m) => m.name, run: (m) => sfn("DeleteStateMachine", { stateMachineArn: m.stateMachineArn }) }}
    />
  );
}

function DefinitionEditor({ text, setText }: { text: string; setText: (t: string) => void }) {
  const { def, err } = parse(text);
  return (
    <ColumnLayout columns={2}>
      <CodeEditor value={text} onChange={setText} height={460} ariaLabel="State machine definition" />
      <div>
        {err ? <ErrorAlert error={{ code: "Invalid definition", message: err }} /> : <StateGraph definition={def} />}
      </div>
    </ColumnLayout>
  );
}

function CreateMachine() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [type, setType] = useState("STANDARD");
  const [text, setText] = useState(JSON.stringify(SAMPLE, null, 2));
  const [roleMode, setRoleMode] = useState("new");
  const [role, setRole] = useState<{ value?: string; label?: string } | null>(null);
  const { data: roles } = useLoader(() => api.invoke<any>("iam", "ListRoles", {}, { paginate: true }).then((r) => r.Roles ?? []).catch(() => []), []);
  return (
    <FormPage
      s={S}
      title="Create state machine"
      submitText="Create"
      crumbs={crumbs(S, { text: "State machines", href: B }, { text: "Create", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^[a-zA-Z0-9_-]{1,80}$/.test(name) ? "Name: 1-80 letters, digits, - and _." : parse(text).err ?? (roleMode === "existing" && !role ? "Choose a role." : null))}
      onSubmit={async () => {
        let roleArn = role?.value;
        if (roleMode === "new") {
          const rn = `StepFunctions-${name}-role-${Math.random().toString(36).slice(2, 8)}`;
          const trust = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "states.amazonaws.com" }, Action: "sts:AssumeRole" }] });
          roleArn = (await api.invoke<any>("iam", "CreateRole", { RoleName: rn, AssumeRolePolicyDocument: trust, Description: `Execution role for state machine ${name} (created by CloudDeck)` })).Role.Arn;
        }
        const r = await sfn("CreateStateMachine", { name, type, definition: text, roleArn });
        nav(smHref(r.stateMachineArn));
      }}
    >
      <Container header={<Header variant="h2" description="Amazon States Language (JSON). The graph updates as you type.">Definition</Header>}>
        <DefinitionEditor text={text} setText={setText} />
      </Container>
      <Container header={<Header variant="h2">Settings</Header>}>
        <SpaceBetween size="l">
          <FormField label="State machine name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          <FormField label="Type">
            <RadioGroup value={type} onChange={(e) => setType(e.detail.value)} items={[{ value: "STANDARD", label: "Standard", description: "Durable, exactly-once, long-running." }, { value: "EXPRESS", label: "Express", description: "High-volume, short-lived." }]} />
          </FormField>
          <FormField label="Execution role">
            <RadioGroup value={roleMode} onChange={(e) => setRoleMode(e.detail.value)} items={[{ value: "new", label: "Create a new role" }, { value: "existing", label: "Use an existing role" }]} />
          </FormField>
          {roleMode === "existing" && <Select selectedOption={role} onChange={(e) => setRole(e.detail.selectedOption)} options={(roles ?? []).map((r: any) => ({ value: r.Arn, label: r.RoleName }))} filteringType="auto" placeholder="Choose a role" />}
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function StartModal({ arn, onClose }: { arn: string; onClose: () => void }) {
  const nav = useNavigate();
  const { run, busy } = useRunner();
  const [name, setName] = useState("");
  const [input, setInput] = useState('{\n  "loud": true\n}');
  let bad: string | null = null;
  try {
    JSON.parse(input);
  } catch (e) {
    bad = (e as Error).message;
  }
  return (
    <Modal
      visible
      size="large"
      header="Start execution"
      onDismiss={onClose}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={!!bad || (!!name && !/^[a-zA-Z0-9_-]{1,80}$/.test(name))} loading={!!busy} data-testid="confirm-start" onClick={() => run("s", async () => { const r = await sfn("StartExecution", { stateMachineArn: arn, input, ...(name ? { name } : {}) }); nav(exHref(r.executionArn)); })}>
              Start execution
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Name - optional" description="Left empty, a unique ID is generated.">
          <Input value={name} onChange={(e) => setName(e.detail.value)} />
        </FormField>
        <FormField label="Input (JSON)" errorText={bad ?? undefined}>
          <CodeEditor value={input} onChange={setInput} height={200} ariaLabel="Execution input" />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

function MachineDetail() {
  const [qs] = useSearchParams();
  const arn = qs.get("arn") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const { run, busy } = useRunner();
  const [start, setStart] = useState(false);
  const [del, setDel] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const m = useLoader(() => sfn("DescribeStateMachine", { stateMachineArn: arn }), [arn]);
  const ex = useLoader(() => api.invoke<any>("stepfunctions", "ListExecutions", { stateMachineArn: arn }, { paginate: true, maxItems: 200 }).then((r) => r.executions ?? []), [arn]);
  const d: any = m.data ?? {};
  const def = d.definition ? parse(d.definition).def : null;
  return (
    <Page s={S} crumbs={crumbs(S, { text: "State machines", href: B }, { text: d.name ?? arn.split(":").pop()!, href: smHref(arn) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<SpaceBetween direction="horizontal" size="xs"><Button onClick={() => setDel(true)} data-testid="delete-sm">Delete</Button><Button onClick={() => setEdit(JSON.stringify(def ?? {}, null, 2))} disabled={!def}>Edit</Button><Button variant="primary" onClick={() => setStart(true)} data-testid="start-execution">Start execution</Button></SpaceBetween>}>
          {d.name ?? arn.split(":").pop()}
        </Header>
        {m.error ? <ErrorAlert error={m.error} onRetry={m.reload} /> : null}
        <Section title="Details">
          <KV columns={3} items={[["ARN", d.stateMachineArn], ["Type", d.type], ["Status", d.status], ["IAM role", d.roleArn], ["Creation date", fmtDate(d.creationDate)]]} />
        </Section>
        {edit !== null ? (
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="link" onClick={() => setEdit(null)}>Cancel</Button>
                    <Button variant="primary" disabled={!!parse(edit).err} loading={busy === "u"} onClick={() => run("u", async () => (await sfn("UpdateStateMachine", { stateMachineArn: arn, definition: edit }), "Saved the definition.")).then((ok) => ok && (setEdit(null), m.reload()))}>Save</Button>
                  </SpaceBetween>
                }
              >
                Edit definition
              </Header>
            }
          >
            <DefinitionEditor text={edit} setText={setEdit} />
          </Container>
        ) : (
          <Tabs
            tabs={[
              {
                id: "executions",
                label: "Executions",
                content: (
                  <div data-testid="executions-table">
                    <Table
                      header={<Header variant="h2" counter={`(${ex.data?.length ?? 0})`} actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={ex.reload} />}>Executions</Header>}
                      loading={ex.loading}
                      items={ex.data ?? []}
                      columnDefinitions={[
                        { id: "n", header: "Name", cell: (e: any) => <RLink to={exHref(e.executionArn)}>{e.name}</RLink> },
                        { id: "s", header: "Status", cell: (e: any) => <Cell field="status" value={e.status} /> },
                        { id: "st", header: "Started", cell: (e: any) => fmtDate(e.startDate) },
                        { id: "en", header: "End time", cell: (e: any) => fmtDate(e.stopDate) },
                      ]}
                      empty={<Box color="text-body-secondary">No executions. Start one.</Box>}
                    />
                  </div>
                ),
              },
              { id: "graph", label: "Graph", content: <Container>{def ? <StateGraph definition={def} /> : null}</Container> },
              { id: "definition", label: "Definition", content: <Section title="Definition"><pre className="cd-pre">{def ? JSON.stringify(def, null, 2) : ""}</pre></Section> },
            ]}
          />
        )}
      </SpaceBetween>
      {start && <StartModal arn={arn} onClose={() => setStart(false)} />}
      {del && <DeleteModal visible noun="State machine" names={[d.name ?? arn]} onCancel={() => setDel(false)} onConfirm={async () => { await sfn("DeleteStateMachine", { stateMachineArn: arn }); flash({ type: "success", content: `Deleted ${d.name}.` }); nav(B); }} />}
    </Page>
  );
}

function ExecutionDetail() {
  const [qs] = useSearchParams();
  const arn = qs.get("arn") ?? "";
  const { run, busy } = useRunner();
  const [sel, setSel] = useState<string | undefined>();
  const ex = useLoader(() => sfn("DescribeExecution", { executionArn: arn }), [arn]);
  const hist = useLoader(() => api.invoke<any>("stepfunctions", "GetExecutionHistory", { executionArn: arn }, { paginate: true, maxItems: 2000 }).then((r) => r.events ?? []), [arn]);
  const sm = useLoader(() => (ex.data?.stateMachineArn ? sfn("DescribeStateMachine", { stateMachineArn: ex.data.stateMachineArn }) : Promise.resolve(null)), [ex.data?.stateMachineArn]);
  const d: any = ex.data ?? {};
  const def = sm.data?.definition ? parse(sm.data.definition).def : null;
  const status = statusFromHistory(hist.data ?? []);
  const reload = () => (ex.reload(), hist.reload());
  const stepEvents = (hist.data ?? []).filter((e: any) => !sel || e.stateEnteredEventDetails?.name === sel || e.stateExitedEventDetails?.name === sel);
  const pretty = (s?: string) => {
    try {
      return JSON.stringify(JSON.parse(s ?? ""), null, 2);
    } catch {
      return s ?? "";
    }
  };
  return (
    <Page s={S} crumbs={crumbs(S, { text: "State machines", href: B }, ...(d.stateMachineArn ? [{ text: d.stateMachineArn.split(":").pop(), href: smHref(d.stateMachineArn) }] : []), { text: d.name ?? "Execution", href: exHref(arn) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<SpaceBetween direction="horizontal" size="xs"><Button iconName="refresh" ariaLabel="Refresh" onClick={reload} data-testid="refresh-execution" />{d.status === "RUNNING" && <Button loading={busy === "s"} onClick={() => run("s", async () => (await sfn("StopExecution", { executionArn: arn }), "Stopped the execution.")).then(reload)}>Stop execution</Button>}</SpaceBetween>}>
          {d.name ?? arn.split(":").pop()}
        </Header>
        {ex.error ? <ErrorAlert error={ex.error} onRetry={ex.reload} /> : null}
        <Section title="Details">
          <KV columns={4} items={[["Status", <Cell field="status" value={d.status} />, "execution-status"], ["Started", fmtDate(d.startDate)], ["End time", fmtDate(d.stopDate)], ["Error", d.error], ["Cause", d.cause]]} />
        </Section>
        <ColumnLayout columns={2}>
          <Container header={<Header variant="h2" description="Click a state to filter its events.">Graph view</Header>}>{def ? <StateGraph definition={def} status={status} selected={sel} onSelect={(s) => setSel(sel === s ? undefined : s)} /> : <Box>Loading…</Box>}</Container>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Input</Header>}><pre className="cd-pre">{pretty(d.input)}</pre></Container>
            <Container header={<Header variant="h2">Output</Header>}><pre className="cd-pre" data-testid="execution-output">{d.output ? pretty(d.output) : "-"}</pre></Container>
          </SpaceBetween>
        </ColumnLayout>
        <div data-testid="history">
          <Table
            header={<Header variant="h2" counter={`(${stepEvents.length})`} description={sel ? `Events of ${sel}` : undefined}>Events</Header>}
            loading={hist.loading}
            items={stepEvents}
            wrapLines
            columnDefinitions={[
              { id: "id", header: "ID", width: 60, cell: (e: any) => e.id },
              { id: "t", header: "Type", cell: (e: any) => e.type },
              { id: "s", header: "Step", cell: (e: any) => e.stateEnteredEventDetails?.name ?? e.stateExitedEventDetails?.name ?? "-" },
              { id: "ts", header: "Timestamp", cell: (e: any) => fmtDate(e.timestamp) },
            ]}
          />
        </div>
      </SpaceBetween>
    </Page>
  );
}

function SfnRoutes() {
  return (
    <Routes>
      <Route index element={<Machines />} />
      <Route path="create" element={<CreateMachine />} />
      <Route path="state-machine" element={<MachineDetail />} />
      <Route path="execution" element={<ExecutionDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "stepfunctions", Routes: SfnRoutes });
