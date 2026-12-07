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
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Toggle from "@cloudscape-design/components/toggle";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtBytes, fmtDate, useRunner, type Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/ecr";
const S: Service = { name: "ecr", short: "ECR", nav: [{ section: "Private registry", links: [{ text: "Repositories", href: B }] }] };
const ecr = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("ecr", op, params);
const rHref = (n: string) => `${B}/repositories/${n.split("/").map(encodeURIComponent).join("/")}`;

function Repositories() {
  return (
    <ListPage
      s={S}
      title="Private repositories"
      testId="repositories"
      load={() => api.invoke<any>("ecr", "DescribeRepositories", {}, { paginate: true, maxItems: 1000 }).then((r) => r.repositories ?? [])}
      trackBy="repositoryName"
      createText="Create repository"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Repositories", href: B })}
      columns={[
        { id: "n", header: "Repository name", sortingField: "repositoryName", cell: (r) => <RLink to={rHref(r.repositoryName)} data-testid="repo-link">{r.repositoryName}</RLink> },
        { id: "u", header: "URI", cell: (r) => r.repositoryUri },
        { id: "c", header: "Created at", sortingField: "createdAt", cell: (r) => fmtDate(r.createdAt) },
        { id: "m", header: "Tag immutability", cell: (r) => (r.imageTagMutability === "IMMUTABLE" ? "Enabled" : "Disabled") },
        { id: "s", header: "Scan on push", cell: (r) => (r.imageScanningConfiguration?.scanOnPush ? "Enabled" : "Disabled") },
      ]}
      remove={{ noun: "Repository", name: (r) => r.repositoryName, warning: "Its images are deleted too.", run: (r) => ecr("DeleteRepository", { repositoryName: r.repositoryName, force: true }) }}
    />
  );
}

function CreateRepository() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [immutable, setImmutable] = useState("MUTABLE");
  const [scan, setScan] = useState(false);
  return (
    <FormPage
      s={S}
      title="Create repository"
      submitText="Create repository"
      crumbs={crumbs(S, { text: "Repositories", href: B }, { text: "Create", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^(?:[a-z0-9]+(?:[._-][a-z0-9]+)*\/)*[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(name) || name.length < 2 || name.length > 256 ? "Name: 2-256 lowercase letters, digits and . _ - /, e.g. team/app." : null)}
      onSubmit={async () => {
        await ecr("CreateRepository", { repositoryName: name, imageTagMutability: immutable, imageScanningConfiguration: { scanOnPush: scan } });
        nav(rHref(name));
      }}
    >
      <Container header={<Header variant="h2">General settings</Header>}>
        <SpaceBetween size="l">
          <FormField label="Repository name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="namespace/repo-name" />
          </FormField>
          <FormField label="Image tag mutability">
            <RadioGroup value={immutable} onChange={(e) => setImmutable(e.detail.value)} items={[{ value: "MUTABLE", label: "Mutable", description: "Tags can be overwritten." }, { value: "IMMUTABLE", label: "Immutable", description: "Tags can't be overwritten." }]} />
          </FormField>
          <Toggle checked={scan} onChange={(e) => setScan(e.detail.checked)}>Scan images on push</Toggle>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function PushCommands({ repo, onClose }: { repo: any; onClose: () => void }) {
  const { meta, endpoint, region } = useApp();
  const ep = meta?.endpoints.find((e) => e.name === endpoint);
  const host = repo.repositoryUri.split("/")[0];
  const epArg = ep ? ` --endpoint-url ${ep.url}` : "";
  const cmds = [
    `aws ecr get-login-password --region ${region}${epArg} | docker login --username AWS --password-stdin ${host}`,
    `docker build -t ${repo.repositoryName} .`,
    `docker tag ${repo.repositoryName}:latest ${repo.repositoryUri}:latest`,
    `docker push ${repo.repositoryUri}:latest`,
  ];
  return (
    <Modal visible size="large" header={`Push commands for ${repo.repositoryName}`} onDismiss={onClose} footer={<Box float="right"><Button variant="primary" onClick={onClose}>Close</Button></Box>}>
      <SpaceBetween size="m">
        <Box>Use the AWS CLI and Docker, pointed at the connected emulator. Whether Docker can reach {host} depends on how the emulator serves its registry.</Box>
        {cmds.map((c, i) => (
          <div key={i}>
            <Box variant="awsui-key-label">{i + 1}.</Box>
            <pre className="cd-pre">{c}</pre>
          </div>
        ))}
      </SpaceBetween>
    </Modal>
  );
}

function Images({ repo }: { repo: string }) {
  const { run, busy } = useRunner();
  const [sel, setSel] = useState<any[]>([]);
  const imgs = useLoader(() => api.invoke<any>("ecr", "DescribeImages", { repositoryName: repo }, { paginate: true, maxItems: 1000 }).then((x) => (x.imageDetails ?? []).sort((a: any, b: any) => String(b.imagePushedAt).localeCompare(String(a.imagePushedAt)))), [repo]);
  return (
    <Table
      header={
        <Header
          variant="h2"
          counter={`(${imgs.data?.length ?? 0})`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={imgs.reload} />
              <Button disabled={!sel.length} loading={busy === "d"} onClick={() => run("d", async () => (await ecr("BatchDeleteImage", { repositoryName: repo, imageIds: sel.map((i) => ({ imageDigest: i.imageDigest })) }), `Deleted ${sel.length} image(s).`)).then(() => (setSel([]), imgs.reload()))}>
                Delete
              </Button>
            </SpaceBetween>
          }
        >
          Images
        </Header>
      }
      selectionType="multi"
      selectedItems={sel}
      onSelectionChange={(e) => setSel(e.detail.selectedItems)}
      trackBy="imageDigest"
      loading={imgs.loading}
      items={imgs.data ?? []}
      columnDefinitions={[
        { id: "t", header: "Image tags", cell: (i: any) => i.imageTags?.join(", ") || "<untagged>" },
        { id: "p", header: "Pushed at", cell: (i: any) => fmtDate(i.imagePushedAt) },
        { id: "s", header: "Size", cell: (i: any) => fmtBytes(i.imageSizeInBytes ?? 0) },
        { id: "d", header: "Digest", cell: (i: any) => i.imageDigest },
      ]}
      empty={<Box color="text-body-secondary">No images. Use the push commands to push one.</Box>}
    />
  );
}

function Repository({ name }: { name: string }) {
  const nav = useNavigate();
  const { flash } = useApp();
  const [push, setPush] = useState(false);
  const [del, setDel] = useState(false);
  const r = useLoader(() => ecr("DescribeRepositories", { repositoryNames: [name] }).then((x) => x.repositories?.[0]), [name]);
  const pol = useLoader(() => ecr("GetRepositoryPolicy", { repositoryName: name }).then((x) => x.policyText as string).catch((e) => (e?.code === "RepositoryPolicyNotFoundException" ? "" : Promise.reject(e))), [name]);
  const life = useLoader(() => ecr("GetLifecyclePolicy", { repositoryName: name }).then((x) => x.lifecyclePolicyText as string).catch((e) => (e?.code === "LifecyclePolicyNotFoundException" ? "" : Promise.reject(e))), [name]);
  const d: any = r.data ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Repositories", href: B }, { text: name, href: rHref(name) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<SpaceBetween direction="horizontal" size="xs"><Button onClick={() => setDel(true)} data-testid="delete-repo">Delete</Button><Button disabled={!r.data} onClick={() => setPush(true)} data-testid="push-commands">View push commands</Button></SpaceBetween>}>
          {name}
        </Header>
        {r.error ? <ErrorAlert error={r.error} onRetry={r.reload} /> : null}
        <Section title="General information">
          <KV columns={3} items={[["URI", d.repositoryUri, "repo-uri"], ["ARN", d.repositoryArn], ["Created at", fmtDate(d.createdAt)], ["Tag immutability", d.imageTagMutability === "IMMUTABLE" ? "Enabled" : "Disabled"], ["Scan on push", d.imageScanningConfiguration?.scanOnPush ? "Enabled" : "Disabled"], ["Encryption", d.encryptionConfiguration?.encryptionType]]} />
        </Section>
        <Tabs
          tabs={[
            {
              id: "images",
              label: "Images",
              content: <Images repo={name} />,
            },
            { id: "permissions", label: "Permissions", content: <Section title="Repository policy">{pol.error ? <ErrorAlert error={pol.error} /> : <pre className="cd-pre">{pol.data ? JSON.stringify(JSON.parse(pol.data), null, 2) : pol.loading ? "Loading…" : "No repository policy."}</pre>}</Section> },
            { id: "lifecycle", label: "Lifecycle policy", content: <Section title="Lifecycle policy">{life.error ? <ErrorAlert error={life.error} /> : <pre className="cd-pre">{life.data ? JSON.stringify(JSON.parse(life.data), null, 2) : life.loading ? "Loading…" : "No lifecycle policy."}</pre>}</Section> },
          ]}
        />
      </SpaceBetween>
      {push && r.data && <PushCommands repo={r.data} onClose={() => setPush(false)} />}
      {del && (
        <DeleteModal visible noun="Repository" names={[name]} warning="Its images are deleted too." onCancel={() => setDel(false)} onConfirm={async () => { await ecr("DeleteRepository", { repositoryName: name, force: true }); flash({ type: "success", content: `Deleted repository ${name}.` }); nav(B); }} />
      )}
    </Page>
  );
}

function EcrRoutes() {
  return (
    <Routes>
      <Route index element={<Repositories />} />
      <Route path="create" element={<CreateRepository />} />
      <Route path="repositories/*" element={<RepoSplat />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}
/** Repository names may contain "/", so the rest of the path is the name. */
function RepoSplat() {
  const p = useParams();
  return <Repository name={decodeURIComponent(p["*"] ?? "")} />;
}

registerPlugin({ service: "ecr", Routes: EcrRoutes });
