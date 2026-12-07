import { useState } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Checkbox from "@cloudscape-design/components/checkbox";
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
import { Tags } from "../kit/TagsTable";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/cloudformation";
const S: Service = { name: "cloudformation", short: "CloudFormation", nav: [{ text: "Stacks", href: B }] };
const cfn = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("cloudformation", op, params);
const stHref = (name: string) => `${B}/stack?name=${encodeURIComponent(name)}`;
const SAMPLE = `AWSTemplateFormatVersion: "2010-09-09"
Description: A queue and a parameter
Parameters:
  Stage:
    Type: String
    Default: dev
Resources:
  Queue:
    Type: AWS::SQS::Queue
  Setting:
    Type: AWS::SSM::Parameter
    Properties:
      Name: !Sub "/\${AWS::StackName}/stage"
      Type: String
      Value: !Ref Stage
Outputs:
  QueueUrl:
    Value: !Ref Queue
`;

/** Parameter names and defaults from a JSON or (simple) YAML template, for the form. */
function templateParams(body: string): { name: string; def: string }[] {
  try {
    const t = JSON.parse(body);
    return Object.entries<any>(t.Parameters ?? {}).map(([name, p]) => ({ name, def: p.Default !== undefined ? String(p.Default) : "" }));
  } catch {
    /* YAML: read the top-level Parameters block by indentation */
  }
  const out: { name: string; def: string }[] = [];
  const lines = body.split(/\r?\n/);
  const i = lines.findIndex((l) => /^Parameters:\s*$/.test(l));
  if (i < 0) return out;
  let cur: { name: string; def: string } | null = null;
  for (const l of lines.slice(i + 1)) {
    if (/^\S/.test(l)) break;
    const m = l.match(/^ {2}([A-Za-z0-9]+):\s*$/);
    if (m) out.push((cur = { name: m[1], def: "" }));
    const d = l.match(/^ {4}Default:\s*(.*)$/);
    if (d && cur) cur.def = d[1].replace(/^["']|["']$/g, "");
  }
  return out;
}

function Stacks() {
  return (
    <ListPage
      s={S}
      title="Stacks"
      testId="stacks"
      load={() => api.invoke<any>("cloudformation", "DescribeStacks", {}, { paginate: true, maxItems: 1000 }).then((r) => r.Stacks ?? [])}
      trackBy="StackId"
      createText="Create stack"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Stacks", href: B })}
      columns={[
        { id: "n", header: "Stack name", sortingField: "StackName", cell: (s) => <RLink to={stHref(s.StackName)} data-testid="stack-link">{s.StackName}</RLink> },
        { id: "s", header: "Status", cell: (s) => <Cell field="StackStatus" value={s.StackStatus} /> },
        { id: "c", header: "Created time", sortingField: "CreationTime", cell: (s) => fmtDate(s.CreationTime) },
        { id: "d", header: "Description", cell: (s) => s.Description || "-" },
      ]}
      remove={{ noun: "Stack", name: (s) => s.StackName, warning: "All resources the stack created are deleted.", run: (s) => cfn("DeleteStack", { StackName: s.StackName }) }}
    />
  );
}

function StackForm({ update }: { update?: string }) {
  const nav = useNavigate();
  const [name, setName] = useState(update ?? "");
  const existing = useLoader(async () => {
    if (!update) return null;
    const [t, d] = await Promise.all([cfn("GetTemplate", { StackName: update }), cfn("DescribeStacks", { StackName: update })]);
    return { body: typeof t.TemplateBody === "string" ? t.TemplateBody : JSON.stringify(t.TemplateBody, null, 2), params: d.Stacks?.[0]?.Parameters ?? [] };
  }, [update]);
  const [body, setBody] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [iam, setIam] = useState(false);
  const tpl = body ?? existing.data?.body ?? (update ? "" : SAMPLE);
  const params = templateParams(tpl);
  const val = (p: { name: string; def: string }) => vals[p.name] ?? existing.data?.params.find((x: any) => x.ParameterKey === p.name)?.ParameterValue ?? p.def;
  return (
    <FormPage
      s={S}
      title={update ? `Update stack ${update}` : "Create stack"}
      submitText={update ? "Update stack" : "Create stack"}
      crumbs={crumbs(S, { text: "Stacks", href: B }, { text: update ? "Update" : "Create stack", href: "#" })}
      onCancel={() => nav(update ? stHref(update) : B)}
      validate={() => (!/^[a-zA-Z][-a-zA-Z0-9]{0,127}$/.test(name) ? "Stack name: start with a letter; letters, digits and hyphens." : !tpl.trim() ? "Enter a template." : null)}
      onSubmit={async () => {
        const p: Record<string, unknown> = { StackName: name, TemplateBody: tpl, Parameters: params.map((x) => ({ ParameterKey: x.name, ParameterValue: val(x) })) };
        if (iam) p.Capabilities = ["CAPABILITY_IAM", "CAPABILITY_NAMED_IAM", "CAPABILITY_AUTO_EXPAND"];
        await cfn(update ? "UpdateStack" : "CreateStack", p);
        nav(stHref(name));
      }}
    >
      <Container header={<Header variant="h2" description="YAML or JSON.">Template</Header>}>
        {existing.error ? <ErrorAlert error={existing.error} /> : <CodeEditor value={tpl} onChange={setBody} language={tpl.trim().startsWith("{") ? "json" : "yaml"} height={360} ariaLabel="Template" />}
      </Container>
      <Container header={<Header variant="h2">Stack details</Header>}>
        <SpaceBetween size="l">
          <FormField label="Stack name" data-testid="field-name">
            <Input value={name} disabled={!!update} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          {params.map((p) => (
            <FormField key={p.name} label={`Parameter: ${p.name}`} data-testid={`param-${p.name}`}>
              <Input value={val(p)} onChange={(e) => setVals({ ...vals, [p.name]: e.detail.value })} />
            </FormField>
          ))}
          <Checkbox checked={iam} onChange={(e) => setIam(e.detail.checked)}>
            I acknowledge that this template may create IAM resources (capabilities).
          </Checkbox>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function UpdateStack() {
  const [qs] = useSearchParams();
  return <StackForm update={qs.get("name") ?? ""} />;
}

function StackDetail() {
  const [qs] = useSearchParams();
  const name = qs.get("name") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const { run, busy } = useRunner();
  const [del, setDel] = useState(false);
  const st = useLoader(() => cfn("DescribeStacks", { StackName: name }).then((r) => r.Stacks?.[0]), [name]);
  const events = useLoader(() => api.invoke<any>("cloudformation", "DescribeStackEvents", { StackName: name }, { paginate: true, maxItems: 500 }).then((r) => r.StackEvents ?? []), [name]);
  const res = useLoader(() => api.invoke<any>("cloudformation", "ListStackResources", { StackName: name }, { paginate: true }).then((r) => r.StackResourceSummaries ?? []), [name]);
  const tpl = useLoader(() => cfn("GetTemplate", { StackName: name }).then((r) => (typeof r.TemplateBody === "string" ? r.TemplateBody : JSON.stringify(r.TemplateBody, null, 2))), [name]);
  const s: any = st.data ?? {};
  const reload = () => (st.reload(), events.reload(), res.reload());
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Stacks", href: B }, { text: name, href: stHref(name) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} data-testid="refresh-stack" />
              <Button onClick={() => setDel(true)} data-testid="delete-stack">Delete</Button>
              <Button onClick={() => nav(`${B}/update?name=${encodeURIComponent(name)}`)}>Update</Button>
              {s.StackStatus?.endsWith("_IN_PROGRESS") && s.StackStatus.startsWith("UPDATE") && (
                <Button loading={busy === "c"} onClick={() => run("c", async () => (await cfn("CancelUpdateStack", { StackName: name }), "Cancelling the update.")).then(reload)}>Cancel update</Button>
              )}
            </SpaceBetween>
          }
        >
          {name}
        </Header>
        {st.error ? <ErrorAlert error={st.error} onRetry={st.reload} /> : null}
        <Section title="Overview">
          <KV columns={3} items={[["Status", <Cell field="StackStatus" value={s.StackStatus} />, "stack-status"], ["Status reason", s.StackStatusReason], ["Created", fmtDate(s.CreationTime)], ["Stack ID", s.StackId], ["Description", s.Description], ["Last updated", fmtDate(s.LastUpdatedTime)], ["Termination protection", s.EnableTerminationProtection ? "Activated" : "Deactivated"]]} />
        </Section>
        <Tabs
          tabs={[
            {
              id: "events",
              label: "Events",
              content: (
                <Table
                  loading={events.loading}
                  items={events.data ?? []}
                  wrapLines
                  columnDefinitions={[
                    { id: "t", header: "Timestamp", cell: (e: any) => fmtDate(e.Timestamp) },
                    { id: "l", header: "Logical ID", cell: (e: any) => e.LogicalResourceId },
                    { id: "s", header: "Status", cell: (e: any) => <Cell field="ResourceStatus" value={e.ResourceStatus} /> },
                    { id: "r", header: "Status reason", cell: (e: any) => e.ResourceStatusReason ?? "-" },
                  ]}
                  empty={<Box color="text-body-secondary">No events.</Box>}
                />
              ),
            },
            {
              id: "resources",
              label: "Resources",
              content: (
                <div data-testid="stack-resources">
                <Table
                  loading={res.loading}
                  items={res.data ?? []}
                  columnDefinitions={[
                    { id: "l", header: "Logical ID", cell: (r: any) => r.LogicalResourceId },
                    { id: "p", header: "Physical ID", cell: (r: any) => r.PhysicalResourceId ?? "-" },
                    { id: "t", header: "Type", cell: (r: any) => r.ResourceType },
                    { id: "s", header: "Status", cell: (r: any) => <Cell field="ResourceStatus" value={r.ResourceStatus} /> },
                  ]}
                  empty={<Box color="text-body-secondary">No resources.</Box>}
                />
                </div>
              ),
            },
            {
              id: "outputs",
              label: "Outputs",
              content: (
                <div data-testid="stack-outputs">
                <Table
                  items={s.Outputs ?? []}
                  columnDefinitions={[
                    { id: "k", header: "Key", cell: (o: any) => o.OutputKey },
                    { id: "v", header: "Value", cell: (o: any) => o.OutputValue },
                    { id: "d", header: "Description", cell: (o: any) => o.Description ?? "-" },
                    { id: "e", header: "Export name", cell: (o: any) => o.ExportName ?? "-" },
                  ]}
                  empty={<Box color="text-body-secondary">No outputs.</Box>}
                />
                </div>
              ),
            },
            {
              id: "parameters",
              label: "Parameters",
              content: (
                <Table
                  items={s.Parameters ?? []}
                  columnDefinitions={[
                    { id: "k", header: "Key", cell: (p: any) => p.ParameterKey },
                    { id: "v", header: "Value", cell: (p: any) => p.ParameterValue },
                  ]}
                  empty={<Box color="text-body-secondary">No parameters.</Box>}
                />
              ),
            },
            { id: "template", label: "Template", content: <Section title="Template">{tpl.error ? <ErrorAlert error={tpl.error} /> : <pre className="cd-pre">{tpl.data ?? "Loading…"}</pre>}</Section> },
            { id: "tags", label: "Tags", content: <Tags tags={s.Tags} loading={st.loading} /> },
          ]}
        />
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="Stack"
          names={[name]}
          warning="All resources the stack created are deleted."
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await cfn("DeleteStack", { StackName: name });
            flash({ type: "success", content: `Deleting stack ${name}.` });
            nav(B);
          }}
        />
      )}
    </Page>
  );
}

function CfnRoutes() {
  return (
    <Routes>
      <Route index element={<Stacks />} />
      <Route path="create" element={<StackForm />} />
      <Route path="update" element={<UpdateStack />} />
      <Route path="stack" element={<StackDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "cloudformation", Routes: CfnRoutes });
