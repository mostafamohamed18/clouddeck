import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import { api } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { CodeEditor } from "../../components/CodeEditor";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtBytes, fmtDate, useRunner } from "../kit";
import { Tags } from "../kit/TagsTable";
import { B, RUNTIMES, S, TEMPLATES, b64decodeUtf8, family, fileToBase64, fnHref, lam, language, zipFiles, type CodeFile } from "./common";

/* eslint-disable @typescript-eslint/no-explicit-any */

async function functions(): Promise<any[]> {
  return (await api.invoke<any>("lambda", "ListFunctions", {}, { paginate: true, maxItems: 1000 })).Functions ?? [];
}
/** Run a change once the function is ready; Lambda rejects changes while an update is
 *  in progress (ResourceConflictException), so wait and retry briefly. */
async function whenReady<T>(name: string, fn: () => Promise<T>): Promise<T> {
  await waitUpdated(name);
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if ((e as { code?: string }).code !== "ResourceConflictException" || i >= 15) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
async function waitUpdated(name: string) {
  for (let i = 0; i < 30; i++) {
    const c = await lam("GetFunctionConfiguration", { FunctionName: name });
    if (c.LastUpdateStatus !== "InProgress" && c.State !== "Pending") return c;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

export function FunctionList() {
  return (
    <ListPage
      s={S}
      title="Functions"
      testId="functions"
      load={functions}
      trackBy="FunctionName"
      createText="Create function"
      createHref={`${B}/functions/create`}
      crumbs={crumbs(S, { text: "Functions", href: B })}
      columns={[
        { id: "n", header: "Function name", sortingField: "FunctionName", cell: (f) => <RLink to={fnHref(f.FunctionName)} data-testid="function-link">{f.FunctionName}</RLink> },
        { id: "d", header: "Description", cell: (f) => f.Description || "-" },
        { id: "p", header: "Package type", cell: (f) => f.PackageType ?? "Zip" },
        { id: "r", header: "Runtime", sortingField: "Runtime", cell: (f) => f.Runtime ?? "-" },
        { id: "m", header: "Last modified", sortingField: "LastModified", cell: (f) => fmtDate(f.LastModified) },
      ]}
      remove={{ noun: "Function", name: (f) => f.FunctionName, run: (f) => lam("DeleteFunction", { FunctionName: f.FunctionName }) }}
    />
  );
}

/* ---------------- Create ---------------- */
export function CreateFunction() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [runtime, setRuntime] = useState("python3.12");
  const [arch, setArch] = useState("x86_64");
  const [roleMode, setRoleMode] = useState("new");
  const [role, setRole] = useState<SelectProps.Option | null>(null);
  const { data: roles } = useLoader(() => api.invoke<any>("iam", "ListRoles", {}, { paginate: true, maxItems: 1000 }).then((r) => (r.Roles ?? []).filter((x: any) => !x.Path?.startsWith("/aws-service-role/"))).catch(() => []), []);
  const tpl = TEMPLATES[family(runtime)];
  return (
    <FormPage
      s={S}
      title="Create function"
      submitText="Create function"
      crumbs={crumbs(S, { text: "Functions", href: B }, { text: "Create function", href: `${B}/functions/create` })}
      onCancel={() => nav(B)}
      validate={() =>
        !/^[a-zA-Z0-9_-]{1,64}$/.test(name) ? "Function name: 1-64 letters, digits, hyphens and underscores." : roleMode === "existing" && !role ? "Choose an existing role." : !tpl ? `No starter code for ${runtime}; choose a Python, Node.js or Ruby runtime, or create the function from the API Explorer with your own package.` : null
      }
      onSubmit={async () => {
        let roleArn = role?.value;
        if (roleMode === "new") {
          const rn = `${name}-role-${Math.random().toString(36).slice(2, 8)}`;
          const trust = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] });
          roleArn = (await api.invoke<any>("iam", "CreateRole", { RoleName: rn, AssumeRolePolicyDocument: trust, Description: `Execution role for ${name} (created by CloudDeck)` })).Role.Arn;
          await api.invoke("iam", "AttachRolePolicy", { RoleName: rn, PolicyArn: "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" }).catch(() => undefined);
        }
        const zip = await zipFiles([{ path: tpl.file, text: tpl.code }]);
        await lam("CreateFunction", { FunctionName: name, Runtime: runtime, Role: roleArn, Handler: tpl.handler, Architectures: [arch], Code: { ZipFile: zip } });
        nav(fnHref(name));
      }}
    >
      <Container header={<Header variant="h2" description="Start with a simple function that returns its input.">Basic information</Header>}>
        <SpaceBetween size="l">
          <FormField label="Function name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="myFunctionName" />
          </FormField>
          <FormField label="Runtime" description={tpl ? `Starter file ${tpl.file}, handler ${tpl.handler}` : "No starter code for this runtime."}>
            <Select selectedOption={{ value: runtime, label: runtime }} onChange={(e) => setRuntime(e.detail.selectedOption.value!)} options={RUNTIMES.map((r) => ({ value: r, label: r }))} data-testid="field-runtime" />
          </FormField>
          <FormField label="Architecture">
            <RadioGroup value={arch} onChange={(e) => setArch(e.detail.value)} items={[{ value: "x86_64", label: "x86_64" }, { value: "arm64", label: "arm64" }]} />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2" description="The role the function runs with.">Execution role</Header>}>
        <SpaceBetween size="m">
          <RadioGroup
            value={roleMode}
            onChange={(e) => setRoleMode(e.detail.value)}
            items={[
              { value: "new", label: "Create a new role with basic Lambda permissions" },
              { value: "existing", label: "Use an existing role" },
            ]}
          />
          {roleMode === "existing" && (
            <FormField label="Existing role">
              <Select selectedOption={role} onChange={(e) => setRole(e.detail.selectedOption)} options={(roles ?? []).map((r: any) => ({ value: r.Arn, label: r.RoleName }))} filteringType="auto" placeholder="Choose a role" />
            </FormField>
          )}
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

/* ---------------- Code ---------------- */
function CodeTab({ fn, onDeployed }: { fn: any; onDeployed: () => void }) {
  const { run, busy } = useRunner();
  const { data, error, loading, reload } = useLoader(() => api.get<{ files: CodeFile[]; note?: string }>(`/api/plugins/lambda/code?function=${encodeURIComponent(fn.FunctionName)}`), [fn.FunctionName, fn.CodeSha256]);
  const [files, setFiles] = useState<CodeFile[]>([]);
  const [cur, setCur] = useState<string>("");
  const [dirty, setDirty] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!data) return;
    setFiles(data.files);
    const handlerFile = data.files.find((f) => f.text !== undefined && fn.Handler && f.path.startsWith(fn.Handler.split(".")[0] + "."));
    setCur(handlerFile?.path ?? data.files.find((f) => f.text !== undefined)?.path ?? "");
    setDirty(false);
  }, [data, fn.Handler]);
  const file = files.find((f) => f.path === cur);
  const deploy = () =>
    run("deploy", async () => {
      const zip = await zipFiles(files);
      await whenReady(fn.FunctionName, () => lam("UpdateFunctionCode", { FunctionName: fn.FunctionName, ZipFile: zip }));
      await waitUpdated(fn.FunctionName);
      setDirty(false);
      onDeployed();
      return `Deployed ${fn.FunctionName}.`;
    });
  return (
    <Container
      header={
        <Header
          variant="h2"
          description={dirty ? "Changes not deployed" : data ? `${files.length} file(s)` : undefined}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <input
                ref={upload}
                type="file"
                accept=".zip"
                hidden
                data-testid="upload-zip"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  run("zip", async () => {
                    const b64 = await fileToBase64(f);
                    await whenReady(fn.FunctionName, () => lam("UpdateFunctionCode", { FunctionName: fn.FunctionName, ZipFile: { $base64: b64 } }));
                    await waitUpdated(fn.FunctionName);
                    onDeployed();
                    reload();
                    return `Uploaded ${f.name}.`;
                  });
                }}
              />
              <Button onClick={() => upload.current?.click()} loading={busy === "zip"}>
                Upload from .zip file
              </Button>
              <Button variant="primary" disabled={!dirty} loading={busy === "deploy"} onClick={deploy} data-testid="deploy">
                Deploy
              </Button>
            </SpaceBetween>
          }
        >
          Code source
        </Header>
      }
    >
      {error ? (
        <ErrorAlert error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Box>Loading code…</Box>
      ) : data?.note ? (
        <Box color="text-body-secondary">The code can't be shown: {data.note}.</Box>
      ) : (
        <SpaceBetween size="s">
          <FormField label="File">
            <Select
              selectedOption={cur ? { value: cur, label: cur } : null}
              onChange={(e) => setCur(e.detail.selectedOption.value!)}
              options={files.map((f) => ({ value: f.path, label: f.path, description: f.text === undefined ? `binary or large (${fmtBytes(f.size)}), not editable` : fmtBytes(f.size), disabled: f.text === undefined }))}
            />
          </FormField>
          {file && file.text !== undefined ? (
            <CodeEditor
              value={file.text}
              language={language(file.path)}
              height={420}
              ariaLabel={`Code of ${file.path}`}
              onChange={(t) => {
                if (t === file.text) return;
                setFiles(files.map((f) => (f.path === cur ? { ...f, text: t } : f)));
                setDirty(true);
              }}
            />
          ) : (
            <Box color="text-body-secondary">No editable file.</Box>
          )}
        </SpaceBetween>
      )}
    </Container>
  );
}

/* ---------------- Test ---------------- */
function TestTab({ fn }: { fn: any }) {
  const { run, busy } = useRunner();
  const [event, setEvent] = useState(JSON.stringify({ key1: "value1", key2: "value2" }, null, 2));
  const [res, setRes] = useState<any | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const invoke = () =>
    run("invoke", async () => {
      try {
        JSON.parse(event);
      } catch (e) {
        setErr(`The event is not valid JSON: ${(e as Error).message}`);
        return;
      }
      setErr(null);
      const t0 = performance.now();
      const r = await lam("Invoke", { FunctionName: fn.FunctionName, Payload: event, LogType: "Tail" });
      setRes({ ...r, ms: Math.round(performance.now() - t0) });
    });
  const payload = typeof res?.Payload === "string" ? res.Payload : res?.Payload ? JSON.stringify(res.Payload) : "";
  let pretty = payload;
  try {
    pretty = JSON.stringify(JSON.parse(payload), null, 2);
  } catch {
    /* not JSON */
  }
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header variant="h2" description="Invoke the function with an event and see what it returns." actions={<Button variant="primary" loading={busy === "invoke"} onClick={invoke} data-testid="invoke">Test</Button>}>
            Test event
          </Header>
        }
      >
        <SpaceBetween size="s">
          {err && <ErrorAlert error={{ code: "InvalidEvent", message: err }} />}
          <CodeEditor value={event} onChange={setEvent} height={200} ariaLabel="Test event" />
        </SpaceBetween>
      </Container>
      {res && (
        <Container
          data-testid="invoke-result"
          header={
            <Header variant="h2" description={`Status ${res.StatusCode} · ${res.ms} ms round trip${res.ExecutedVersion ? ` · version ${res.ExecutedVersion}` : ""}`}>
              {res.FunctionError ? "Execution result: failed" : "Execution result: succeeded"}
            </Header>
          }
        >
          <SpaceBetween size="m">
            <div>
              <Box variant="awsui-key-label">Response</Box>
              <pre className="cd-pre" data-testid="invoke-payload">{pretty || "(empty)"}</pre>
            </div>
            <div>
              <Box variant="awsui-key-label">Log output (last 4 KB)</Box>
              <pre className="cd-pre" data-testid="invoke-logs">{res.LogResult ? b64decodeUtf8(res.LogResult) : "(none)"}</pre>
            </div>
          </SpaceBetween>
        </Container>
      )}
    </SpaceBetween>
  );
}

/* ---------------- Configuration ---------------- */
function GeneralConfig({ fn, reload }: { fn: any; reload: () => void }) {
  const { run, busy } = useRunner();
  const [edit, setEdit] = useState<any | null>(null);
  const save = () =>
    run("gen", async () => {
      const p: Record<string, unknown> = { FunctionName: fn.FunctionName, Description: edit.desc, MemorySize: Number(edit.mem), Timeout: Number(edit.timeout), Handler: edit.handler };
      await lam("UpdateFunctionConfiguration", p);
      await waitUpdated(fn.FunctionName);
      return "Saved general configuration.";
    }).then((ok) => {
      if (ok) {
        setEdit(null);
        reload();
      }
    });
  const bad = edit && (!(Number(edit.mem) >= 128 && Number(edit.mem) <= 10240) ? "Memory must be 128-10240 MB." : !(Number(edit.timeout) >= 1 && Number(edit.timeout) <= 900) ? "Timeout must be 1-900 seconds." : null);
  return (
    <Container
      header={
        <Header
          variant="h2"
          actions={
            edit ? (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
                <Button variant="primary" disabled={!!bad} loading={busy === "gen"} onClick={save} data-testid="save-general">
                  Save
                </Button>
              </SpaceBetween>
            ) : (
              <Button onClick={() => setEdit({ desc: fn.Description ?? "", mem: String(fn.MemorySize ?? 128), timeout: String(fn.Timeout ?? 3), handler: fn.Handler ?? "" })} data-testid="edit-general">
                Edit
              </Button>
            )
          }
        >
          General configuration
        </Header>
      }
    >
      {edit ? (
        <ColumnLayout columns={2}>
          <FormField label="Description">
            <Input value={edit.desc} onChange={(e) => setEdit({ ...edit, desc: e.detail.value })} />
          </FormField>
          <FormField label="Handler">
            <Input value={edit.handler} onChange={(e) => setEdit({ ...edit, handler: e.detail.value })} />
          </FormField>
          <FormField label="Memory (MB)" errorText={bad?.startsWith("Memory") ? bad : undefined} data-testid="field-memory">
            <Input type="number" value={edit.mem} onChange={(e) => setEdit({ ...edit, mem: e.detail.value })} />
          </FormField>
          <FormField label="Timeout (seconds)" errorText={bad?.startsWith("Timeout") ? bad : undefined} data-testid="field-timeout">
            <Input type="number" value={edit.timeout} onChange={(e) => setEdit({ ...edit, timeout: e.detail.value })} />
          </FormField>
        </ColumnLayout>
      ) : (
        <KV columns={4} items={[["Description", fn.Description], ["Memory", `${fn.MemorySize} MB`, "memory"], ["Timeout", `${fn.Timeout} sec`, "timeout"], ["Handler", fn.Handler], ["Ephemeral storage", `${fn.EphemeralStorage?.Size ?? 512} MB`], ["Architecture", fn.Architectures?.join(", ")], ["Package size", fmtBytes(fn.CodeSize)], ["Last modified", fmtDate(fn.LastModified)]]} />
      )}
    </Container>
  );
}

function EnvConfig({ fn, reload }: { fn: any; reload: () => void }) {
  const { run, busy } = useRunner();
  const cur = Object.entries(fn.Environment?.Variables ?? {}).map(([key, value]) => ({ key, value: String(value) }));
  const [edit, setEdit] = useState<{ key: string; value: string }[] | null>(null);
  return (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${cur.length})`}
          actions={
            edit ? (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy === "env"}
                  data-testid="save-env"
                  onClick={() =>
                    run("env", async () => {
                      const vars = Object.fromEntries(edit.filter((x) => x.key).map((x) => [x.key, x.value]));
                      await whenReady(fn.FunctionName, () => lam("UpdateFunctionConfiguration", { FunctionName: fn.FunctionName, Environment: { Variables: vars } }));
                      await waitUpdated(fn.FunctionName);
                      return "Saved environment variables.";
                    }).then((ok) => {
                      if (ok) {
                        setEdit(null);
                        reload();
                      }
                    })
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            ) : (
              <Button onClick={() => setEdit(cur.length ? cur : [{ key: "", value: "" }])} data-testid="edit-env">
                Edit
              </Button>
            )
          }
        >
          Environment variables
        </Header>
      }
    >
      {edit ? (
        <AttributeEditor
          items={edit}
          addButtonText="Add environment variable"
          removeButtonText="Remove"
          onAddButtonClick={() => setEdit([...edit, { key: "", value: "" }])}
          onRemoveButtonClick={(e) => setEdit(edit.filter((_, i) => i !== e.detail.itemIndex))}
          definition={[
            { label: "Key", control: (it, i) => <Input value={it.key} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, key: e.detail.value } : x)))} />, errorText: (it) => (it.key && !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(it.key) ? "Letters, digits and _; start with a letter." : undefined) },
            { label: "Value", control: (it, i) => <Input value={it.value} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, value: e.detail.value } : x)))} /> },
          ]}
          empty="No environment variables."
        />
      ) : (
        <Table
          variant="embedded"
          items={cur}
          columnDefinitions={[
            { id: "k", header: "Key", cell: (x) => x.key },
            { id: "v", header: "Value", cell: (x) => x.value },
          ]}
          empty={<Box color="text-body-secondary">No environment variables.</Box>}
        />
      )}
    </Container>
  );
}

function Triggers({ fn }: { fn: any }) {
  const { run, busy } = useRunner();
  const maps = useLoader(() => api.invoke<any>("lambda", "ListEventSourceMappings", { FunctionName: fn.FunctionName }, { paginate: true }).then((r) => r.EventSourceMappings ?? []), [fn.FunctionName]);
  const [add, setAdd] = useState<{ arn: string; batch: string } | null>(null);
  return (
    <>
      <Table
        header={
          <Header variant="h2" counter={`(${maps.data?.length ?? 0})`} description="Queues and streams that invoke this function." actions={<Button onClick={() => setAdd({ arn: "", batch: "10" })}>Add trigger</Button>}>
            Triggers (event source mappings)
          </Header>
        }
        loading={maps.loading}
        items={maps.data ?? []}
        columnDefinitions={[
          { id: "s", header: "Source", cell: (m: any) => m.EventSourceArn },
          { id: "st", header: "State", cell: (m: any) => <Cell field="State" value={m.State} /> },
          { id: "b", header: "Batch size", cell: (m: any) => m.BatchSize },
          { id: "x", header: "", cell: (m: any) => <Button variant="inline-link" onClick={() => run("d", async () => (await lam("DeleteEventSourceMapping", { UUID: m.UUID }), "Removed the trigger.")).then(maps.reload)}>Delete</Button> },
        ]}
        empty={<Box color="text-body-secondary">No triggers.</Box>}
      />
      {add && (
        <Modal
          visible
          header="Add trigger"
          onDismiss={() => setAdd(null)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setAdd(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={!add.arn.startsWith("arn:")}
                  loading={busy === "a"}
                  onClick={() =>
                    run("a", async () => {
                      const p: Record<string, unknown> = { FunctionName: fn.FunctionName, EventSourceArn: add.arn, BatchSize: Number(add.batch) || 10 };
                      if (/:(kinesis|dynamodb):/.test(add.arn)) p.StartingPosition = "LATEST";
                      await lam("CreateEventSourceMapping", p);
                      return "Added the trigger.";
                    }).then((ok) => {
                      if (ok) {
                        setAdd(null);
                        maps.reload();
                      }
                    })
                  }
                >
                  Add
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Source ARN" description="An SQS queue, Kinesis stream or DynamoDB stream ARN.">
              <Input value={add.arn} onChange={(e) => setAdd({ ...add, arn: e.detail.value.trim() })} placeholder="arn:aws:sqs:us-east-1:000000000000:my-queue" />
            </FormField>
            <FormField label="Batch size">
              <Input type="number" value={add.batch} onChange={(e) => setAdd({ ...add, batch: e.detail.value })} />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </>
  );
}

function PermissionsConfig({ fn }: { fn: any }) {
  const pol = useLoader(() => lam("GetPolicy", { FunctionName: fn.FunctionName }).then((r) => r.Policy as string).catch((e) => (e?.code === "ResourceNotFoundException" ? "" : Promise.reject(e))), [fn.FunctionName]);
  const roleName = fn.Role?.split("/").pop();
  return (
    <SpaceBetween size="l">
      <Section title="Execution role">
        <KV columns={1} items={[["Role", roleName ? <RLink to={`/s/iam/roles/${encodeURIComponent(roleName)}`}>{fn.Role}</RLink> : "-"]]} />
      </Section>
      <Section title="Resource-based policy" description="Who else may invoke this function.">
        {pol.error ? <ErrorAlert error={pol.error} /> : <pre className="cd-pre">{pol.data ? JSON.stringify(JSON.parse(pol.data), null, 2) : pol.loading ? "Loading…" : "No resource-based policy."}</pre>}
      </Section>
    </SpaceBetween>
  );
}

function VersionsTab({ fn }: { fn: any }) {
  const { run, busy } = useRunner();
  const vers = useLoader(() => api.invoke<any>("lambda", "ListVersionsByFunction", { FunctionName: fn.FunctionName }, { paginate: true }).then((r) => r.Versions ?? []), [fn.FunctionName]);
  const aliases = useLoader(() => api.invoke<any>("lambda", "ListAliases", { FunctionName: fn.FunctionName }, { paginate: true }).then((r) => r.Aliases ?? []), [fn.FunctionName]);
  const [alias, setAlias] = useState<{ name: string; version: string } | null>(null);
  return (
    <SpaceBetween size="l">
      <Table
        header={
          <Header variant="h2" counter={`(${vers.data?.length ?? 0})`} actions={<Button loading={busy === "p"} onClick={() => run("p", async () => `Published version ${(await whenReady(fn.FunctionName, () => lam("PublishVersion", { FunctionName: fn.FunctionName }))).Version}.`).then(vers.reload)} data-testid="publish-version">Publish new version</Button>}>
            Versions
          </Header>
        }
        loading={vers.loading}
        items={vers.data ?? []}
        columnDefinitions={[
          { id: "v", header: "Version", cell: (v: any) => v.Version },
          { id: "d", header: "Description", cell: (v: any) => v.Description || "-" },
          { id: "m", header: "Last modified", cell: (v: any) => fmtDate(v.LastModified) },
          { id: "s", header: "Code SHA-256", cell: (v: any) => v.CodeSha256 },
        ]}
      />
      <Table
        header={
          <Header variant="h2" counter={`(${aliases.data?.length ?? 0})`} actions={<Button onClick={() => setAlias({ name: "", version: "$LATEST" })}>Create alias</Button>}>
            Aliases
          </Header>
        }
        loading={aliases.loading}
        items={aliases.data ?? []}
        columnDefinitions={[
          { id: "n", header: "Name", cell: (a: any) => a.Name },
          { id: "v", header: "Version", cell: (a: any) => a.FunctionVersion },
          { id: "x", header: "", cell: (a: any) => <Button variant="inline-link" onClick={() => run("d", async () => (await lam("DeleteAlias", { FunctionName: fn.FunctionName, Name: a.Name }), `Deleted alias ${a.Name}.`)).then(aliases.reload)}>Delete</Button> },
        ]}
        empty={<Box color="text-body-secondary">No aliases.</Box>}
      />
      {alias && (
        <Modal
          visible
          header="Create alias"
          onDismiss={() => setAlias(null)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setAlias(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={!/^[a-zA-Z0-9_-]+$/.test(alias.name) || /^\d+$/.test(alias.name)}
                  loading={busy === "a"}
                  onClick={() =>
                    run("a", async () => (await whenReady(fn.FunctionName, () => lam("CreateAlias", { FunctionName: fn.FunctionName, Name: alias.name, FunctionVersion: alias.version })), `Created alias ${alias.name}.`)).then((ok) => {
                      if (ok) {
                        setAlias(null);
                        aliases.reload();
                      }
                    })
                  }
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Name" constraintText="Letters, digits, - and _; not only digits.">
              <Input value={alias.name} onChange={(e) => setAlias({ ...alias, name: e.detail.value })} />
            </FormField>
            <FormField label="Version">
              <Select selectedOption={{ value: alias.version, label: alias.version }} onChange={(e) => setAlias({ ...alias, version: e.detail.selectedOption.value! })} options={(vers.data ?? []).map((v: any) => ({ value: v.Version, label: v.Version }))} />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </SpaceBetween>
  );
}

export function FunctionDetail() {
  const { name = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const f = useLoader(() => lam("GetFunction", { FunctionName: name }), [name]);
  const fn = f.data?.Configuration;
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Functions", href: B }, { text: name, href: fnHref(name) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={f.reload} />
              <Button onClick={() => setDel(true)} data-testid="delete-function">
                Delete
              </Button>
            </SpaceBetween>
          }
        >
          {name}
        </Header>
        {f.error ? <ErrorAlert error={f.error} onRetry={f.reload} /> : null}
        {fn && (
          <>
            <Section title="Function overview">
              <KV columns={4} items={[["Runtime", fn.Runtime], ["State", <Cell field="State" value={fn.State ?? "Active"} />], ["Last update", fn.LastUpdateStatus], ["Function ARN", fn.FunctionArn], ["Description", fn.Description], ["Last modified", fmtDate(fn.LastModified)], ["Package type", fn.PackageType], ["Logs", <RLink to={`/s/logs/r/LogGroup/item?logGroupName=${encodeURIComponent(`/aws/lambda/${name}`)}`}>/aws/lambda/{name}</RLink>]]} />
            </Section>
            <Tabs
              tabs={[
                { id: "code", label: "Code", content: <CodeTab fn={fn} onDeployed={f.reload} /> },
                { id: "test", label: "Test", content: <TestTab fn={fn} /> },
                {
                  id: "configuration",
                  label: "Configuration",
                  content: (
                    <SpaceBetween size="l">
                      <GeneralConfig fn={fn} reload={f.reload} />
                      <EnvConfig fn={fn} reload={f.reload} />
                      <Triggers fn={fn} />
                      <PermissionsConfig fn={fn} />
                    </SpaceBetween>
                  ),
                },
                { id: "versions", label: "Versions and aliases", content: <VersionsTab fn={fn} /> },
                { id: "tags", label: "Tags", content: <Tags tags={f.data?.Tags} /> },
              ]}
            />
          </>
        )}
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="Function"
          names={[name]}
          warning="Its versions, aliases and triggers are deleted too. The execution role is kept."
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await lam("DeleteFunction", { FunctionName: name });
            flash({ type: "success", content: `Deleted function ${name}.` });
            nav(B);
          }}
        />
      )}
    </Page>
  );
}
