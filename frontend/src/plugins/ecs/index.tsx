import { useState } from "react";
import { Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Multiselect from "@cloudscape-design/components/multiselect";
import Toggle from "@cloudscape-design/components/toggle";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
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

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/ecs";
const S: Service = { name: "ecs", short: "ECS", nav: [{ text: "Clusters", href: B }, { text: "Task definitions", href: `${B}/task-definitions` }] };
const ecs = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("ecs", op, params);
const last = (arn: string) => arn.split("/").pop() ?? arn;
const cHref = (c: string) => `${B}/clusters/${encodeURIComponent(c)}`;
const tdHref = (family: string) => `${B}/task-definitions/${encodeURIComponent(family)}`;
const SAMPLE_TD = {
  family: "my-app",
  networkMode: "awsvpc",
  requiresCompatibilities: ["FARGATE"],
  cpu: "256",
  memory: "512",
  containerDefinitions: [{ name: "web", image: "public.ecr.aws/nginx/nginx:latest", essential: true, portMappings: [{ containerPort: 80, protocol: "tcp" }] }],
};

async function clusters(): Promise<any[]> {
  const arns: string[] = (await api.invoke<any>("ecs", "ListClusters", {}, { paginate: true })).clusterArns ?? [];
  if (!arns.length) return [];
  const out: any[] = [];
  for (let i = 0; i < arns.length; i += 100) out.push(...((await ecs("DescribeClusters", { clusters: arns.slice(i, i + 100) })).clusters ?? []));
  return out;
}

function Clusters() {
  return (
    <ListPage
      s={S}
      title="Clusters"
      testId="clusters"
      load={clusters}
      trackBy="clusterArn"
      createText="Create cluster"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Clusters", href: B })}
      columns={[
        { id: "n", header: "Cluster", sortingField: "clusterName", cell: (c) => <RLink to={cHref(c.clusterName)} data-testid="cluster-link">{c.clusterName}</RLink> },
        { id: "s", header: "Status", cell: (c) => <Cell field="status" value={c.status} /> },
        { id: "sv", header: "Services", cell: (c) => c.activeServicesCount ?? 0 },
        { id: "r", header: "Running tasks", cell: (c) => c.runningTasksCount ?? 0 },
        { id: "p", header: "Pending tasks", cell: (c) => c.pendingTasksCount ?? 0 },
      ]}
      remove={{ noun: "Cluster", name: (c) => c.clusterName, warning: "Delete its services first; a cluster with active services can't be deleted.", run: (c) => ecs("DeleteCluster", { cluster: c.clusterArn }) }}
    />
  );
}

function CreateCluster() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  return (
    <FormPage
      s={S}
      title="Create cluster"
      submitText="Create"
      crumbs={crumbs(S, { text: "Clusters", href: B }, { text: "Create cluster", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^[a-zA-Z0-9_-]{1,255}$/.test(name) ? "Cluster name: letters, digits, - and _." : null)}
      onSubmit={async () => {
        await ecs("CreateCluster", { clusterName: name });
        nav(cHref(name));
      }}
    >
      <Container header={<Header variant="h2">Cluster configuration</Header>}>
        <FormField label="Cluster name" data-testid="field-name">
          <Input value={name} onChange={(e) => setName(e.detail.value)} />
        </FormField>
      </Container>
    </FormPage>
  );
}

function useTaskDefinitions() {
  return useLoader(() => api.invoke<any>("ecs", "ListTaskDefinitions", { status: "ACTIVE", sort: "DESC" }, { paginate: true, maxItems: 1000 }).then((r) => (r.taskDefinitionArns ?? []) as string[]), []);
}

interface Net {
  subnets: string[];
  groups: string[];
  publicIp: boolean;
}

/** Whether a task definition uses awsvpc networking (then tasks need subnets + security groups). */
function useNetworkMode(td: string) {
  return useLoader(() => (td ? ecs("DescribeTaskDefinition", { taskDefinition: td }).then((r) => r.taskDefinition?.networkMode as string) : Promise.resolve("")), [td]);
}

/** Subnets and security groups for awsvpc tasks; starts with the default VPC's subnets and group. */
function NetworkFields({ net, setNet }: { net: Net | null; setNet: (n: Net) => void }) {
  const opts = useLoader(async () => {
    const [vpcs, subnets, groups] = await Promise.all([
      api.invoke<any>("ec2", "DescribeVpcs", {}).then((r) => r.Vpcs ?? []),
      api.invoke<any>("ec2", "DescribeSubnets", {}, { paginate: true }).then((r) => r.Subnets ?? []),
      api.invoke<any>("ec2", "DescribeSecurityGroups", {}, { paginate: true }).then((r) => r.SecurityGroups ?? []),
    ]);
    const def = vpcs.find((v: any) => v.IsDefault)?.VpcId;
    if (!net) setNet({ subnets: subnets.filter((x: any) => x.VpcId === def).map((x: any) => x.SubnetId), groups: groups.filter((g: any) => g.VpcId === def && g.GroupName === "default").map((g: any) => g.GroupId), publicIp: false });
    return { subnets, groups };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = net ?? { subnets: [], groups: [], publicIp: false };
  const so: { value: string; label: string; description: string }[] = (opts.data?.subnets ?? []).map((x: any) => ({ value: x.SubnetId, label: x.SubnetId, description: `${x.VpcId} · ${x.CidrBlock} · ${x.AvailabilityZone}` }));
  const go: { value: string; label: string; description: string }[] = (opts.data?.groups ?? []).map((g: any) => ({ value: g.GroupId, label: `${g.GroupId} (${g.GroupName})`, description: g.VpcId }));
  return (
    <SpaceBetween size="m">
      <Box variant="awsui-key-label">Networking (the task definition uses awsvpc)</Box>
      {opts.error ? <ErrorAlert error={opts.error} /> : null}
      <FormField label="Subnets" errorText={net && !n.subnets.length ? "Choose at least one subnet." : undefined}>
        <Multiselect selectedOptions={so.filter((o) => n.subnets.includes(o.value))} onChange={(e) => setNet({ ...n, subnets: e.detail.selectedOptions.map((o) => o.value!) })} options={so} statusType={opts.loading ? "loading" : "finished"} placeholder="Choose subnets" data-testid="pick-subnets" />
      </FormField>
      <FormField label="Security groups">
        <Multiselect selectedOptions={go.filter((o) => n.groups.includes(o.value))} onChange={(e) => setNet({ ...n, groups: e.detail.selectedOptions.map((o) => o.value!) })} options={go} statusType={opts.loading ? "loading" : "finished"} placeholder="Choose security groups" />
      </FormField>
      <Toggle checked={n.publicIp} onChange={(e) => setNet({ ...n, publicIp: e.detail.checked })}>Assign public IP</Toggle>
    </SpaceBetween>
  );
}

const netParams = (mode: string | null | undefined, net: Net | null) =>
  mode === "awsvpc" && net ? { networkConfiguration: { awsvpcConfiguration: { subnets: net.subnets, securityGroups: net.groups, assignPublicIp: net.publicIp ? "ENABLED" : "DISABLED" } } } : {};

function ServiceModal({ cluster, onClose }: { cluster: string; onClose: (changed: boolean) => void }) {
  const { run, busy } = useRunner();
  const tds = useTaskDefinitions();
  const [name, setName] = useState("");
  const [td, setTd] = useState("");
  const [count, setCount] = useState("1");
  const [launch, setLaunch] = useState("FARGATE");
  const [net, setNet] = useState<Net | null>(null);
  const mode = useNetworkMode(td);
  const needNet = mode.data === "awsvpc";
  return (
    <Modal
      visible
      header="Create service"
      onDismiss={() => onClose(false)}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={() => onClose(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!/^[a-zA-Z0-9_-]{1,255}$/.test(name) || !td || !(Number(count) >= 0) || (needNet && !net?.subnets.length)}
              loading={!!busy}
              data-testid="confirm-service"
              onClick={() => run("s", async () => (await ecs("CreateService", { cluster, serviceName: name, taskDefinition: td, desiredCount: Number(count), launchType: launch, ...netParams(mode.data, net) }), `Created service ${name}.`)).then((ok) => ok && onClose(true))}
            >
              Create
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Task definition" description={tds.data && !tds.data.length ? "Register a task definition first." : undefined}>
          <Select selectedOption={td ? { value: td, label: last(td) } : null} onChange={(e) => setTd(e.detail.selectedOption.value!)} options={(tds.data ?? []).map((a) => ({ value: a, label: last(a) }))} placeholder="Choose a task definition" statusType={tds.loading ? "loading" : "finished"} data-testid="pick-td" />
        </FormField>
        <FormField label="Service name" data-testid="service-name">
          <Input value={name} onChange={(e) => setName(e.detail.value)} />
        </FormField>
        <FormField label="Launch type">
          <Select selectedOption={{ value: launch, label: launch }} onChange={(e) => setLaunch(e.detail.selectedOption.value!)} options={["FARGATE", "EC2", "EXTERNAL"].map((x) => ({ value: x, label: x }))} />
        </FormField>
        <FormField label="Desired tasks">
          <Input type="number" value={count} onChange={(e) => setCount(e.detail.value)} />
        </FormField>
        {needNet && <NetworkFields net={net} setNet={setNet} />}
      </SpaceBetween>
    </Modal>
  );
}

function Services({ cluster }: { cluster: string }) {
  const { run } = useRunner();
  const [add, setAdd] = useState(false);
  const [scale, setScale] = useState<{ svc: any; n: string } | null>(null);
  const svcs = useLoader(async () => {
    const arns: string[] = (await api.invoke<any>("ecs", "ListServices", { cluster }, { paginate: true })).serviceArns ?? [];
    const out: any[] = [];
    for (let i = 0; i < arns.length; i += 10) out.push(...((await ecs("DescribeServices", { cluster, services: arns.slice(i, i + 10) })).services ?? []));
    return out;
  }, [cluster]);
  return (
    <>
      <div data-testid="services-table">
      <Table
        header={<Header variant="h2" counter={`(${svcs.data?.length ?? 0})`} actions={<SpaceBetween direction="horizontal" size="xs"><Button iconName="refresh" ariaLabel="Refresh" onClick={svcs.reload} /><Button onClick={() => setAdd(true)} data-testid="create-service">Create service</Button></SpaceBetween>}>Services</Header>}
        loading={svcs.loading}
        items={svcs.data ?? []}
        columnDefinitions={[
          { id: "n", header: "Service name", cell: (s: any) => s.serviceName },
          { id: "st", header: "Status", cell: (s: any) => <Cell field="status" value={s.status} /> },
          { id: "td", header: "Task definition", cell: (s: any) => last(s.taskDefinition ?? "") },
          { id: "c", header: "Tasks (desired/running/pending)", cell: (s: any) => `${s.desiredCount} / ${s.runningCount} / ${s.pendingCount}` },
          { id: "l", header: "Launch type", cell: (s: any) => s.launchType ?? "-" },
          {
            id: "x",
            header: "",
            cell: (s: any) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => setScale({ svc: s, n: String(s.desiredCount) })}>Update desired tasks</Button>
                <Button variant="inline-link" onClick={() => run("d", async () => (await ecs("DeleteService", { cluster, service: s.serviceArn, force: true }), `Deleting service ${s.serviceName}.`)).then(svcs.reload)}>Delete</Button>
              </SpaceBetween>
            ),
          },
        ]}
        empty={<Box color="text-body-secondary">No services.</Box>}
      />
      </div>
      {add && <ServiceModal cluster={cluster} onClose={(c) => (setAdd(false), c && svcs.reload())} />}
      {scale && (
        <Modal visible header={`Update ${scale.svc.serviceName}`} onDismiss={() => setScale(null)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => setScale(null)}>Cancel</Button><Button variant="primary" disabled={!(Number(scale.n) >= 0)} onClick={() => run("u", async () => (await ecs("UpdateService", { cluster, service: scale.svc.serviceArn, desiredCount: Number(scale.n) }), "Updated the service.")).then((ok) => ok && (setScale(null), svcs.reload()))}>Update</Button></SpaceBetween></Box>}>
          <FormField label="Desired tasks"><Input type="number" value={scale.n} onChange={(e) => setScale({ ...scale, n: e.detail.value })} /></FormField>
        </Modal>
      )}
    </>
  );
}

function Tasks({ cluster }: { cluster: string }) {
  const { run } = useRunner();
  const [runTd, setRunTd] = useState<string | null>(null);
  const [net, setNet] = useState<Net | null>(null);
  const mode = useNetworkMode(runTd ?? "");
  const tds = useTaskDefinitions();
  const tasks = useLoader(async () => {
    const arns: string[] = (await api.invoke<any>("ecs", "ListTasks", { cluster }, { paginate: true })).taskArns ?? [];
    return arns.length ? ((await ecs("DescribeTasks", { cluster, tasks: arns.slice(0, 100) })).tasks ?? []) : [];
  }, [cluster]);
  return (
    <>
      <Table
        header={<Header variant="h2" counter={`(${tasks.data?.length ?? 0})`} actions={<SpaceBetween direction="horizontal" size="xs"><Button iconName="refresh" ariaLabel="Refresh" onClick={tasks.reload} /><Button onClick={() => setRunTd("")}>Run new task</Button></SpaceBetween>}>Tasks</Header>}
        loading={tasks.loading}
        items={tasks.data ?? []}
        columnDefinitions={[
          { id: "id", header: "Task", cell: (t: any) => last(t.taskArn) },
          { id: "s", header: "Last status", cell: (t: any) => <Cell field="lastStatus" value={t.lastStatus} /> },
          { id: "d", header: "Desired status", cell: (t: any) => t.desiredStatus },
          { id: "td", header: "Task definition", cell: (t: any) => last(t.taskDefinitionArn ?? "") },
          { id: "g", header: "Started by", cell: (t: any) => t.group ?? t.startedBy ?? "-" },
          { id: "c", header: "Created", cell: (t: any) => fmtDate(t.createdAt) },
          { id: "x", header: "", cell: (t: any) => (t.desiredStatus !== "STOPPED" ? <Button variant="inline-link" onClick={() => run("st", async () => (await ecs("StopTask", { cluster, task: t.taskArn, reason: "Stopped from CloudDeck" }), "Stopping the task.")).then(tasks.reload)}>Stop</Button> : null) },
        ]}
        empty={<Box color="text-body-secondary">No tasks.</Box>}
      />
      {runTd !== null && (
        <Modal visible header="Run task" onDismiss={() => setRunTd(null)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => setRunTd(null)}>Cancel</Button><Button variant="primary" disabled={!runTd || (mode.data === "awsvpc" && !net?.subnets.length)} onClick={() => run("r", async () => (await ecs("RunTask", { cluster, taskDefinition: runTd, count: 1, ...netParams(mode.data, net) }), "Started a task.")).then((ok) => ok && (setRunTd(null), tasks.reload()))}>Run</Button></SpaceBetween></Box>}>
          <SpaceBetween size="m">
          <FormField label="Task definition">
            <Select selectedOption={runTd ? { value: runTd, label: last(runTd) } : null} onChange={(e) => setRunTd(e.detail.selectedOption.value!)} options={(tds.data ?? []).map((a) => ({ value: a, label: last(a) }))} placeholder="Choose a task definition" />
          </FormField>
          {mode.data === "awsvpc" && <NetworkFields net={net} setNet={setNet} />}
          </SpaceBetween>
        </Modal>
      )}
    </>
  );
}

function Cluster() {
  const { name = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const c = useLoader(() => ecs("DescribeClusters", { clusters: [name], include: ["STATISTICS", "SETTINGS"] }).then((r) => r.clusters?.[0] ?? Promise.reject({ code: "ClusterNotFoundException", message: `Cluster ${name} not found.` })), [name]);
  const d: any = c.data ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Clusters", href: B }, { text: name, href: cHref(name) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<Button onClick={() => setDel(true)} data-testid="delete-cluster">Delete cluster</Button>}>{name}</Header>
        {c.error ? <ErrorAlert error={c.error} onRetry={c.reload} /> : null}
        <Section title="Cluster overview">
          <KV columns={4} items={[["ARN", d.clusterArn], ["Status", <Cell field="status" value={d.status} />], ["Services", d.activeServicesCount], ["Running tasks", d.runningTasksCount], ["Pending tasks", d.pendingTasksCount], ["Container instances", d.registeredContainerInstancesCount], ["Capacity providers", d.capacityProviders?.join(", ")]]} />
        </Section>
        <Tabs
          tabs={[
            { id: "services", label: "Services", content: <Services cluster={name} /> },
            { id: "tasks", label: "Tasks", content: <Tasks cluster={name} /> },
          ]}
        />
      </SpaceBetween>
      {del && <DeleteModal visible noun="Cluster" names={[name]} warning="Delete its services first; a cluster with active services can't be deleted." onCancel={() => setDel(false)} onConfirm={async () => { await ecs("DeleteCluster", { cluster: name }); flash({ type: "success", content: `Deleted cluster ${name}.` }); nav(B); }} />}
    </Page>
  );
}

/* ---------------- Task definitions ---------------- */
function TaskDefinitions() {
  return (
    <ListPage
      s={S}
      title="Task definitions"
      testId="task-definitions"
      load={() => api.invoke<any>("ecs", "ListTaskDefinitionFamilies", { status: "ACTIVE" }, { paginate: true, maxItems: 1000 }).then((r) => (r.families ?? []).map((f: string) => ({ family: f })))}
      trackBy="family"
      createText="Create new task definition"
      createHref={`${B}/task-definitions/create`}
      crumbs={crumbs(S, { text: "Task definitions", href: `${B}/task-definitions` })}
      columns={[{ id: "f", header: "Task definition", sortingField: "family", cell: (f) => <RLink to={tdHref(f.family)} data-testid="td-link">{f.family}</RLink> }]}
    />
  );
}

function CreateTaskDefinition() {
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const from = qs.get("from");
  const base = useLoader(() => (from ? ecs("DescribeTaskDefinition", { taskDefinition: from }).then((r) => r.taskDefinition) : Promise.resolve(null)), [from]);
  const [text, setText] = useState<string | null>(null);
  const initial = base.data
    ? JSON.stringify(Object.fromEntries(Object.entries(base.data).filter(([k]) => ["family", "taskRoleArn", "executionRoleArn", "networkMode", "containerDefinitions", "volumes", "placementConstraints", "requiresCompatibilities", "cpu", "memory", "runtimePlatform"].includes(k))), null, 2)
    : JSON.stringify(SAMPLE_TD, null, 2);
  const body = text ?? initial;
  return (
    <FormPage
      s={S}
      title={from ? `Create new revision of ${last(from)}` : "Create new task definition"}
      submitText="Create"
      crumbs={crumbs(S, { text: "Task definitions", href: `${B}/task-definitions` }, { text: "Create", href: "#" })}
      onCancel={() => nav(`${B}/task-definitions`)}
      validate={() => {
        try {
          const j = JSON.parse(body);
          return !j.family ? "The task definition needs a family." : !Array.isArray(j.containerDefinitions) || !j.containerDefinitions.length ? "Add at least one container definition." : null;
        } catch (e) {
          return `Not valid JSON: ${(e as Error).message}`;
        }
      }}
      onSubmit={async () => {
        const r = await ecs("RegisterTaskDefinition", JSON.parse(body));
        nav(tdHref(r.taskDefinition.family));
      }}
    >
      <Container header={<Header variant="h2" description="The RegisterTaskDefinition request as JSON.">Task definition JSON</Header>}>
        <CodeEditor value={body} onChange={setText} height={420} ariaLabel="Task definition JSON" />
      </Container>
    </FormPage>
  );
}

function TaskDefinitionFamily() {
  const { family = "" } = useParams();
  const nav = useNavigate();
  const { run } = useRunner();
  const revs = useLoader(() => api.invoke<any>("ecs", "ListTaskDefinitions", { familyPrefix: family, sort: "DESC" }, { paginate: true }).then((r) => ((r.taskDefinitionArns ?? []) as string[]).filter((a) => last(a).startsWith(`${family}:`))), [family]);
  const [sel, setSel] = useState<string | null>(null);
  const cur = sel ?? revs.data?.[0] ?? null;
  const td = useLoader(() => (cur ? ecs("DescribeTaskDefinition", { taskDefinition: cur }).then((r) => r.taskDefinition) : Promise.resolve(null)), [cur]);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Task definitions", href: `${B}/task-definitions` }, { text: family, href: tdHref(family) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={cur ? <Button variant="primary" onClick={() => nav(`${B}/task-definitions/create?from=${encodeURIComponent(cur)}`)}>Create new revision</Button> : undefined}>{family}</Header>
        <Table
          header={<Header variant="h2" counter={`(${revs.data?.length ?? 0})`}>Revisions</Header>}
          loading={revs.loading}
          items={(revs.data ?? []).map((a) => ({ a }))}
          selectionType="single"
          selectedItems={cur ? [{ a: cur }] : []}
          trackBy="a"
          onSelectionChange={(e) => setSel(e.detail.selectedItems[0]?.a ?? null)}
          columnDefinitions={[
            { id: "r", header: "Revision", cell: (x) => last(x.a) },
            { id: "x", header: "", cell: (x) => <Button variant="inline-link" onClick={() => run("dr", async () => (await ecs("DeregisterTaskDefinition", { taskDefinition: x.a }), `Deregistered ${last(x.a)}.`)).then(() => (setSel(null), revs.reload()))}>Deregister</Button> },
          ]}
          empty={<Box color="text-body-secondary">No active revisions.</Box>}
        />
        {td.data && (
          <Section title={`${td.data.family}:${td.data.revision}`}>
            <SpaceBetween size="m">
              <KV columns={4} items={[["Status", td.data.status], ["Network mode", td.data.networkMode], ["CPU", td.data.cpu], ["Memory", td.data.memory], ["Compatibilities", td.data.requiresCompatibilities?.join(", ")], ["Task role", td.data.taskRoleArn], ["Execution role", td.data.executionRoleArn], ["Registered", fmtDate(td.data.registeredAt)]]} />
              <Table
                variant="embedded"
                header={<Header variant="h3">Containers</Header>}
                items={td.data.containerDefinitions ?? []}
                columnDefinitions={[
                  { id: "n", header: "Name", cell: (c: any) => c.name },
                  { id: "i", header: "Image", cell: (c: any) => c.image },
                  { id: "p", header: "Ports", cell: (c: any) => (c.portMappings ?? []).map((p: any) => `${p.containerPort}/${p.protocol ?? "tcp"}`).join(", ") || "-" },
                  { id: "e", header: "Essential", cell: (c: any) => (c.essential === false ? "No" : "Yes") },
                ]}
              />
              <pre className="cd-pre">{JSON.stringify(td.data, null, 2)}</pre>
            </SpaceBetween>
          </Section>
        )}
      </SpaceBetween>
    </Page>
  );
}

function EcsRoutes() {
  return (
    <Routes>
      <Route index element={<Clusters />} />
      <Route path="create" element={<CreateCluster />} />
      <Route path="clusters/:name" element={<Cluster />} />
      <Route path="task-definitions" element={<TaskDefinitions />} />
      <Route path="task-definitions/create" element={<CreateTaskDefinition />} />
      <Route path="task-definitions/:family" element={<TaskDefinitionFamily />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "ecs", Routes: EcsRoutes });
