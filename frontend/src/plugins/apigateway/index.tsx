import { useState } from "react";
import { Route, Routes, useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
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
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner, type Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/apigateway";
const S: Service = { name: "apigateway", short: "API Gateway", nav: [{ text: "APIs", href: B }] };
const apigw = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("apigateway", op, params);
const aHref = (id: string) => `${B}/apis/${encodeURIComponent(id)}`;
const METHODS = ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS", "ANY"];

function Apis() {
  return (
    <ListPage
      s={S}
      title="APIs"
      testId="apis"
      load={() => api.invoke<any>("apigateway", "GetRestApis", {}, { paginate: true, maxItems: 500 }).then((r) => r.items ?? [])}
      trackBy="id"
      createText="Create API"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "APIs", href: B })}
      columns={[
        { id: "n", header: "Name", sortingField: "name", cell: (a) => <RLink to={aHref(a.id)} data-testid="api-link">{a.name}</RLink> },
        { id: "d", header: "Description", cell: (a) => a.description || "-" },
        { id: "i", header: "ID", cell: (a) => a.id },
        { id: "t", header: "API endpoint type", cell: (a) => a.endpointConfiguration?.types?.join(", ") ?? "-" },
        { id: "c", header: "Created", sortingField: "createdDate", cell: (a) => fmtDate(a.createdDate) },
      ]}
      remove={{ noun: "API", name: (a) => a.name, run: (a) => apigw("DeleteRestApi", { restApiId: a.id }) }}
    />
  );
}

function CreateApi() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [type, setType] = useState("REGIONAL");
  return (
    <FormPage
      s={S}
      title="Create REST API"
      submitText="Create API"
      crumbs={crumbs(S, { text: "APIs", href: B }, { text: "Create API", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!name.trim() ? "API name is required." : null)}
      onSubmit={async () => {
        const r = await apigw("CreateRestApi", { name, description: desc || undefined, endpointConfiguration: { types: [type] } });
        nav(aHref(r.id));
      }}
    >
      <Container header={<Header variant="h2">API details</Header>}>
        <SpaceBetween size="l">
          <FormField label="API name" data-testid="field-name"><Input value={name} onChange={(e) => setName(e.detail.value)} /></FormField>
          <FormField label="Description - optional"><Input value={desc} onChange={(e) => setDesc(e.detail.value)} /></FormField>
          <FormField label="API endpoint type"><RadioGroup value={type} onChange={(e) => setType(e.detail.value)} items={[{ value: "REGIONAL", label: "Regional" }, { value: "EDGE", label: "Edge-optimized" }, { value: "PRIVATE", label: "Private" }]} /></FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function ResourceModal({ apiId, resources, onClose }: { apiId: string; resources: any[]; onClose: (c: boolean) => void }) {
  const { run, busy } = useRunner();
  const [parent, setParent] = useState(resources.find((r) => r.path === "/")?.id ?? "");
  const [part, setPart] = useState("");
  const ok = /^(\{[a-zA-Z0-9._-]+\+?\}|[a-zA-Z0-9._-]+)$/.test(part);
  return (
    <Modal visible header="Create resource" onDismiss={() => onClose(false)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => onClose(false)}>Cancel</Button><Button variant="primary" disabled={!ok || !parent} loading={!!busy} data-testid="confirm-resource" onClick={() => run("r", async () => (await apigw("CreateResource", { restApiId: apiId, parentId: parent, pathPart: part }), "Created the resource.")).then((x) => x && onClose(true))}>Create resource</Button></SpaceBetween></Box>}>
      <SpaceBetween size="m">
        <FormField label="Resource path (parent)"><Select selectedOption={parent ? { value: parent, label: resources.find((r) => r.id === parent)?.path } : null} onChange={(e) => setParent(e.detail.selectedOption.value!)} options={resources.map((r) => ({ value: r.id, label: r.path }))} /></FormField>
        <FormField label="Resource name" constraintText="A path segment, or {param} / {proxy+}." data-testid="resource-name"><Input value={part} onChange={(e) => setPart(e.detail.value)} placeholder="items" /></FormField>
      </SpaceBetween>
    </Modal>
  );
}

function MethodModal({ apiId, resource, onClose }: { apiId: string; resource: any; onClose: (c: boolean) => void }) {
  const { run, busy } = useRunner();
  const { region } = useApp();
  const [method, setMethod] = useState("GET");
  const [kind, setKind] = useState("MOCK");
  const [url, setUrl] = useState("");
  const [fn, setFn] = useState("");
  const [mock, setMock] = useState('{"message": "Hello from CloudDeck"}');
  const fns = useLoader(() => api.invoke<any>("lambda", "ListFunctions", {}).then((r) => r.Functions ?? []).catch(() => []), []);
  const bad = kind === "HTTP_PROXY" && !/^https?:\/\//.test(url) ? "Enter an http(s) URL." : kind === "AWS_PROXY" && !fn ? "Choose a function." : null;
  const create = () =>
    run("m", async () => {
      const base = { restApiId: apiId, resourceId: resource.id, httpMethod: method };
      await apigw("PutMethod", { ...base, authorizationType: "NONE" });
      if (kind === "MOCK") {
        await apigw("PutIntegration", { ...base, type: "MOCK", requestTemplates: { "application/json": '{"statusCode": 200}' } });
        await apigw("PutMethodResponse", { ...base, statusCode: "200" });
        await apigw("PutIntegrationResponse", { ...base, statusCode: "200", responseTemplates: { "application/json": mock } });
      } else if (kind === "HTTP_PROXY") {
        await apigw("PutIntegration", { ...base, type: "HTTP_PROXY", integrationHttpMethod: method === "ANY" ? "ANY" : method, uri: url });
      } else {
        await apigw("PutIntegration", { ...base, type: "AWS_PROXY", integrationHttpMethod: "POST", uri: `arn:aws:apigateway:${region}:lambda:path/2015-03-31/functions/${fn}/invocations` });
      }
      return `Created ${method} ${resource.path}.`;
    }).then((x) => x && onClose(true));
  return (
    <Modal visible size="medium" header={`Create method on ${resource.path}`} onDismiss={() => onClose(false)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => onClose(false)}>Cancel</Button><Button variant="primary" disabled={!!bad} loading={!!busy} data-testid="confirm-method" onClick={create}>Create method</Button></SpaceBetween></Box>}>
      <SpaceBetween size="m">
        <FormField label="Method type"><Select selectedOption={{ value: method, label: method }} onChange={(e) => setMethod(e.detail.selectedOption.value!)} options={METHODS.map((m) => ({ value: m, label: m }))} /></FormField>
        <FormField label="Integration type"><RadioGroup value={kind} onChange={(e) => setKind(e.detail.value)} items={[{ value: "MOCK", label: "Mock", description: "Return a fixed response." }, { value: "HTTP_PROXY", label: "HTTP proxy" }, { value: "AWS_PROXY", label: "Lambda proxy" }]} /></FormField>
        {kind === "MOCK" && <FormField label="Response body (200)"><Input value={mock} onChange={(e) => setMock(e.detail.value)} /></FormField>}
        {kind === "HTTP_PROXY" && <FormField label="Endpoint URL"><Input value={url} onChange={(e) => setUrl(e.detail.value)} placeholder="https://example.com/items" /></FormField>}
        {kind === "AWS_PROXY" && <FormField label="Lambda function"><Select selectedOption={fn ? { value: fn, label: fn.split(":").pop() } : null} onChange={(e) => setFn(e.detail.selectedOption.value!)} options={(fns.data ?? []).map((f: any) => ({ value: f.FunctionArn, label: f.FunctionName }))} placeholder="Choose a function" /></FormField>}
      </SpaceBetween>
    </Modal>
  );
}

function ResourcesTab({ apiId }: { apiId: string }) {
  const { run } = useRunner();
  const res = useLoader(() => api.invoke<any>("apigateway", "GetResources", { restApiId: apiId, embed: ["methods"] }, { paginate: true, maxItems: 500 }).then((r) => (r.items ?? []).sort((a: any, b: any) => a.path.localeCompare(b.path))), [apiId]);
  const [sel, setSel] = useState<any | null>(null);
  const [addRes, setAddRes] = useState(false);
  const [addM, setAddM] = useState(false);
  const cur = sel ? (res.data ?? []).find((r: any) => r.id === sel.id) : null;
  const rows: { key: string; r: any; m: string | null }[] = (res.data ?? []).flatMap((r: any) => [{ key: r.id, r, m: null }, ...Object.keys(r.resourceMethods ?? {}).map((m) => ({ key: `${r.id}-${m}`, r, m }))]);
  return (
    <>
      <div data-testid="resources-table">
        <Table
          header={
            <Header
              variant="h2"
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button disabled={!cur || cur.path === "/"} onClick={() => run("dr", async () => (await apigw("DeleteResource", { restApiId: apiId, resourceId: cur.id }), `Deleted ${cur.path}.`)).then(() => (setSel(null), res.reload()))}>Delete resource</Button>
                  <Button disabled={!cur} onClick={() => setAddM(true)} data-testid="create-method">Create method</Button>
                  <Button variant="primary" onClick={() => setAddRes(true)} data-testid="create-resource">Create resource</Button>
                </SpaceBetween>
              }
            >
              Resources
            </Header>
          }
          loading={res.loading}
          items={rows}
          trackBy="key"
          selectionType="single"
          selectedItems={cur ? rows.filter((x) => x.r.id === cur.id && !x.m) : []}
          isItemDisabled={(x) => !!x.m}
          onSelectionChange={(e) => setSel(e.detail.selectedItems[0]?.r ?? null)}
          columnDefinitions={[
            { id: "p", header: "Resource / method", cell: (x) => (x.m ? <span style={{ paddingLeft: 24 }}>{x.m}</span> : <b>{x.r.path}</b>) },
            { id: "i", header: "Integration", cell: (x) => (x.m ? x.r.resourceMethods[x.m]?.methodIntegration?.type ?? "-" : "") },
            {
              id: "x",
              header: "",
              cell: (x) => (x.m ? <Button variant="inline-link" onClick={() => run("dm", async () => (await apigw("DeleteMethod", { restApiId: apiId, resourceId: x.r.id, httpMethod: x.m }), `Deleted ${x.m} ${x.r.path}.`)).then(res.reload)}>Delete</Button> : null),
            },
          ]}
        />
      </div>
      {addRes && res.data && <ResourceModal apiId={apiId} resources={res.data} onClose={(c) => (setAddRes(false), c && res.reload())} />}
      {addM && cur && <MethodModal apiId={apiId} resource={cur} onClose={(c) => (setAddM(false), c && res.reload())} />}
    </>
  );
}

function StagesTab({ apiId }: { apiId: string }) {
  const { meta, endpoint, region } = useApp();
  const { run, busy } = useRunner();
  const stages = useLoader(() => apigw("GetStages", { restApiId: apiId }).then((r) => r.item ?? []), [apiId]);
  const [deploy, setDeploy] = useState<string | null>(null);
  const ep = meta?.endpoints.find((e) => e.name === endpoint)?.url;
  const url = (stage: string) => (ep ? `${ep}/restapis/${apiId}/${stage}/_user_request_/` : `https://${apiId}.execute-api.${region}.amazonaws.com/${stage}/`);
  return (
    <>
      <div data-testid="stages-table">
        <Table
          header={<Header variant="h2" counter={`(${stages.data?.length ?? 0})`} actions={<Button variant="primary" onClick={() => setDeploy("dev")} data-testid="deploy-api">Deploy API</Button>}>Stages</Header>}
          loading={stages.loading}
          items={stages.data ?? []}
          columnDefinitions={[
            { id: "n", header: "Stage", cell: (s: any) => s.stageName },
            { id: "d", header: "Deployment", cell: (s: any) => s.deploymentId },
            { id: "u", header: "Invoke URL", cell: (s: any) => <span style={{ fontFamily: "monospace" }}>{url(s.stageName)}</span> },
            { id: "c", header: "Last updated", cell: (s: any) => fmtDate(s.lastUpdatedDate ?? s.createdDate) },
            { id: "x", header: "", cell: (s: any) => <Button variant="inline-link" onClick={() => run("ds", async () => (await apigw("DeleteStage", { restApiId: apiId, stageName: s.stageName }), `Deleted stage ${s.stageName}.`)).then(stages.reload)}>Delete</Button> },
          ]}
          empty={<Box color="text-body-secondary">Not deployed yet.</Box>}
        />
      </div>
      {deploy !== null && (
        <Modal visible header="Deploy API" onDismiss={() => setDeploy(null)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => setDeploy(null)}>Cancel</Button><Button variant="primary" disabled={!/^[a-zA-Z0-9_-]{1,128}$/.test(deploy)} loading={!!busy} data-testid="confirm-deploy" onClick={() => run("d", async () => (await apigw("CreateDeployment", { restApiId: apiId, stageName: deploy }), `Deployed to stage ${deploy}.`)).then((x) => x && (setDeploy(null), stages.reload()))}>Deploy</Button></SpaceBetween></Box>}>
          <FormField label="Stage" description="A new or existing stage name."><Input value={deploy} onChange={(e) => setDeploy(e.detail.value)} /></FormField>
        </Modal>
      )}
    </>
  );
}

function ApiDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const a = useLoader(() => apigw("GetRestApi", { restApiId: id }), [id]);
  const d: any = a.data ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "APIs", href: B }, { text: d.name ?? id, href: aHref(id) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<Button onClick={() => setDel(true)} data-testid="delete-api">Delete API</Button>}>{d.name ?? id}</Header>
        {a.error ? <ErrorAlert error={a.error} onRetry={a.reload} /> : null}
        <Section title="API details">
          <KV columns={4} items={[["API ID", d.id], ["Description", d.description], ["Endpoint type", d.endpointConfiguration?.types?.join(", ")], ["Created", fmtDate(d.createdDate)]]} />
        </Section>
        <Tabs
          tabs={[
            { id: "resources", label: "Resources", content: <ResourcesTab apiId={id} /> },
            { id: "stages", label: "Stages", content: <StagesTab apiId={id} /> },
          ]}
        />
      </SpaceBetween>
      {del && <DeleteModal visible noun="API" names={[d.name ?? id]} onCancel={() => setDel(false)} onConfirm={async () => { await apigw("DeleteRestApi", { restApiId: id }); flash({ type: "success", content: `Deleted API ${d.name}.` }); nav(B); }} />}
    </Page>
  );
}

function ApigwRoutes() {
  return (
    <Routes>
      <Route index element={<Apis />} />
      <Route path="create" element={<CreateApi />} />
      <Route path="apis/:id" element={<ApiDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "apigateway", Routes: ApigwRoutes });
