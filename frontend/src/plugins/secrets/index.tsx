import { useState } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner, type Service } from "../kit";
import { Tags } from "../kit/TagsTable";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/secretsmanager";
const S: Service = { name: "secretsmanager", short: "Secrets Manager", nav: [{ text: "Secrets", href: B }] };
const sm = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("secretsmanager", op, params);
const sHref = (id: string) => `${B}/secret?id=${encodeURIComponent(id)}`;
type KVRow = { key: string; value: string };

/** Key/value rows <-> secret string; returns null when the string isn't a flat JSON object. */
function toRows(s: string): KVRow[] | null {
  try {
    const o = JSON.parse(s);
    if (o && typeof o === "object" && !Array.isArray(o) && Object.values(o).every((v) => typeof v !== "object" || v === null)) return Object.entries(o).map(([key, value]) => ({ key, value: String(value) }));
  } catch {
    /* plaintext */
  }
  return null;
}
const fromRows = (rows: KVRow[]) => JSON.stringify(Object.fromEntries(rows.filter((r) => r.key).map((r) => [r.key, r.value])));

function ValueEditor({ mode, setMode, rows, setRows, text, setText }: { mode: string; setMode: (m: string) => void; rows: KVRow[]; setRows: (r: KVRow[]) => void; text: string; setText: (t: string) => void }) {
  return (
    <SpaceBetween size="m">
      <SegmentedControl
        selectedId={mode}
        onChange={(e) => {
          if (e.detail.selectedId === "plain") setText(fromRows(rows));
          else setRows(toRows(text) ?? [{ key: "", value: text }]);
          setMode(e.detail.selectedId);
        }}
        options={[
          { id: "kv", text: "Key/value" },
          { id: "plain", text: "Plaintext" },
        ]}
      />
      {mode === "kv" ? (
        <AttributeEditor
          items={rows}
          addButtonText="Add row"
          removeButtonText="Remove"
          onAddButtonClick={() => setRows([...rows, { key: "", value: "" }])}
          onRemoveButtonClick={(e) => setRows(rows.filter((_, i) => i !== e.detail.itemIndex))}
          definition={[
            { label: "Secret key", control: (r, i) => <Input value={r.key} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, key: e.detail.value } : x)))} /> },
            { label: "Secret value", control: (r, i) => <Input type="password" value={r.value} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.detail.value } : x)))} /> },
          ]}
          empty="No rows."
        />
      ) : (
        <Textarea value={text} onChange={(e) => setText(e.detail.value)} rows={6} data-testid="secret-plaintext" />
      )}
    </SpaceBetween>
  );
}

function SecretList() {
  return (
    <ListPage
      s={S}
      title="Secrets"
      testId="secrets"
      load={() => api.invoke<any>("secretsmanager", "ListSecrets", { IncludePlannedDeletion: true }, { paginate: true, maxItems: 1000 }).then((r) => r.SecretList ?? [])}
      trackBy="ARN"
      createText="Store a new secret"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Secrets", href: B })}
      columns={[
        { id: "n", header: "Secret name", sortingField: "Name", cell: (s) => <RLink to={sHref(s.ARN)} data-testid="secret-link">{s.Name}</RLink> },
        { id: "d", header: "Description", cell: (s) => s.Description || "-" },
        { id: "st", header: "Status", cell: (s) => (s.DeletedDate ? `Scheduled for deletion` : "Active") },
        { id: "r", header: "Last retrieved", cell: (s) => fmtDate(s.LastAccessedDate) },
        { id: "c", header: "Last changed", cell: (s) => fmtDate(s.LastChangedDate) },
      ]}
    />
  );
}

function CreateSecret() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [mode, setMode] = useState("kv");
  const [rows, setRows] = useState<KVRow[]>([{ key: "", value: "" }]);
  const [text, setText] = useState("");
  const [kms, setKms] = useState("");
  const value = mode === "kv" ? fromRows(rows) : text;
  return (
    <FormPage
      s={S}
      title="Store a new secret"
      submitText="Store"
      crumbs={crumbs(S, { text: "Secrets", href: B }, { text: "Store a new secret", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^[a-zA-Z0-9/_+=.@-]{1,512}$/.test(name) ? "Secret name: 1-512 characters (letters, digits and /_+=.@-)." : mode === "kv" ? (rows.some((r) => r.key) ? null : "Add at least one key/value row.") : text ? null : "Enter the secret value.")}
      onSubmit={async () => {
        const p: Record<string, unknown> = { Name: name, SecretString: value };
        if (desc) p.Description = desc;
        if (kms) p.KmsKeyId = kms;
        const r = await sm("CreateSecret", p);
        nav(sHref(r.ARN));
      }}
    >
      <Container header={<Header variant="h2">Secret value</Header>}>
        <ValueEditor mode={mode} setMode={setMode} rows={rows} setRows={setRows} text={text} setText={setText} />
      </Container>
      <Container header={<Header variant="h2">Secret details</Header>}>
        <SpaceBetween size="m">
          <FormField label="Secret name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="prod/app/database" />
          </FormField>
          <FormField label="Description - optional">
            <Input value={desc} onChange={(e) => setDesc(e.detail.value)} />
          </FormField>
          <FormField label="Encryption key - optional" description="KMS key ID, alias or ARN. Empty uses the default key.">
            <Input value={kms} onChange={(e) => setKms(e.detail.value)} placeholder="alias/my-key" />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function SecretDetail() {
  const [qs] = useSearchParams();
  const id = qs.get("id") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const { run, busy } = useRunner();
  const d = useLoader(() => sm("DescribeSecret", { SecretId: id }), [id]);
  const [val, setVal] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ mode: string; rows: KVRow[]; text: string } | null>(null);
  const [del, setDel] = useState(false);
  const [days, setDays] = useState("7");
  const [force, setForce] = useState("schedule");
  const s: any = d.data ?? {};
  const retrieve = () => run("v", async () => setVal((await sm("GetSecretValue", { SecretId: id })).SecretString ?? "(binary secret)"));
  const rows = val !== null ? toRows(val) : null;
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Secrets", href: B }, { text: s.Name ?? id, href: sHref(id) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            s.DeletedDate ? (
              <Button onClick={() => run("c", async () => (await sm("RestoreSecret", { SecretId: id }), "Cancelled the deletion.")).then(d.reload)}>Cancel deletion</Button>
            ) : (
              <Button onClick={() => setDel(true)} data-testid="delete-secret">
                Actions: Delete secret
              </Button>
            )
          }
        >
          {s.Name ?? id}
        </Header>
        {d.error ? <ErrorAlert error={d.error} onRetry={d.reload} /> : null}
        {s.DeletedDate ? <ErrorAlert error={{ code: "Scheduled for deletion", message: `This secret will be deleted on ${fmtDate(s.DeletedDate)}. Cancel the deletion to use it again.` }} /> : null}
        <Section title="Secret details">
          <KV columns={3} items={[["Encryption key", s.KmsKeyId ?? "aws/secretsmanager (default)"], ["Secret name", s.Name], ["Secret ARN", s.ARN], ["Description", s.Description], ["Created", fmtDate(s.CreatedDate)], ["Last changed", fmtDate(s.LastChangedDate)]]} />
        </Section>
        <Tabs
          tabs={[
            {
              id: "overview",
              label: "Overview",
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      actions={
                        <SpaceBetween direction="horizontal" size="xs">
                          {val === null ? (
                            <Button loading={busy === "v"} onClick={retrieve} data-testid="retrieve">
                              Retrieve secret value
                            </Button>
                          ) : (
                            <Button onClick={() => setVal(null)}>Hide</Button>
                          )}
                          <Button
                            disabled={val === null}
                            onClick={() => setEdit({ mode: rows ? "kv" : "plain", rows: rows ?? [{ key: "", value: "" }], text: val ?? "" })}
                            data-testid="edit-value"
                          >
                            Edit
                          </Button>
                        </SpaceBetween>
                      }
                    >
                      Secret value
                    </Header>
                  }
                >
                  {val === null ? (
                    <Box color="text-body-secondary">The value is hidden. Retrieve it to view or edit.</Box>
                  ) : rows ? (
                    <div data-testid="secret-rows">
                    <Table
                      variant="embedded"
                      items={rows}
                      columnDefinitions={[
                        { id: "k", header: "Secret key", cell: (r) => r.key },
                        { id: "v", header: "Secret value", cell: (r) => r.value },
                      ]}
                    />
                    </div>
                  ) : (
                    <pre className="cd-pre" data-testid="secret-text">{val}</pre>
                  )}
                </Container>
              ),
            },
            {
              id: "versions",
              label: "Versions",
              content: (
                <Table
                  header={<Header variant="h2">Versions</Header>}
                  items={Object.entries(s.VersionIdsToStages ?? {}).map(([v, st]) => ({ v, st: (st as string[]).join(", ") }))}
                  columnDefinitions={[
                    { id: "v", header: "Version ID", cell: (x) => x.v },
                    { id: "s", header: "Staging labels", cell: (x) => x.st },
                  ]}
                />
              ),
            },
            { id: "rotation", label: "Rotation", content: <Section title="Rotation configuration"><KV items={[["Rotation", s.RotationEnabled ? "Enabled" : "Disabled"], ["Rotation function", s.RotationLambdaARN], ["Last rotated", fmtDate(s.LastRotatedDate)]]} /></Section> },
            { id: "tags", label: "Tags", content: <Tags tags={s.Tags} loading={d.loading} /> },
          ]}
        />
      </SpaceBetween>
      {edit && (
        <Modal
          visible
          size="large"
          header="Edit secret value"
          onDismiss={() => setEdit(null)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy === "save"}
                  data-testid="save-value"
                  onClick={() =>
                    run("save", async () => {
                      const v = edit.mode === "kv" ? fromRows(edit.rows) : edit.text;
                      await sm("PutSecretValue", { SecretId: id, SecretString: v });
                      setVal(v);
                      return "Saved a new version of the secret.";
                    }).then((ok) => {
                      if (ok) {
                        setEdit(null);
                        d.reload();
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
          <ValueEditor mode={edit.mode} setMode={(m) => setEdit({ ...edit, mode: m })} rows={edit.rows} setRows={(r) => setEdit({ ...edit, rows: r })} text={edit.text} setText={(t) => setEdit({ ...edit, text: t })} />
        </Modal>
      )}
      {del && (
        <Modal
          visible
          header="Delete secret"
          onDismiss={() => setDel(false)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDel(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={force === "schedule" && !(Number(days) >= 7 && Number(days) <= 30)}
                  loading={busy === "del"}
                  data-testid="confirm-delete-secret"
                  onClick={() =>
                    run("del", async () => {
                      await sm("DeleteSecret", force === "now" ? { SecretId: id, ForceDeleteWithoutRecovery: true } : { SecretId: id, RecoveryWindowInDays: Number(days) });
                      return force === "now" ? "Deleted the secret." : `Scheduled the secret for deletion in ${days} days.`;
                    }).then((ok) => {
                      if (ok) {
                        setDel(false);
                        if (force === "now") nav(B);
                        else d.reload();
                        flash({ type: "info", content: force === "now" ? "The secret can't be recovered." : "You can cancel the deletion until the waiting period ends." });
                      }
                    })
                  }
                >
                  Delete
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <RadioGroup
              value={force}
              onChange={(e) => setForce(e.detail.value)}
              items={[
                { value: "schedule", label: "Schedule deletion", description: "Wait 7-30 days; you can cancel during that time." },
                { value: "now", label: "Delete immediately", description: "No recovery window. This can't be undone." },
              ]}
            />
            {force === "schedule" && (
              <FormField label="Waiting period (days)" constraintText="7 to 30.">
                <Select selectedOption={{ value: days, label: days }} onChange={(e) => setDays(e.detail.selectedOption.value!)} options={["7", "14", "30"].map((x) => ({ value: x, label: x }))} />
              </FormField>
            )}
          </SpaceBetween>
        </Modal>
      )}
    </Page>
  );
}

function SecretsRoutes() {
  return (
    <Routes>
      <Route index element={<SecretList />} />
      <Route path="create" element={<CreateSecret />} />
      <Route path="secret" element={<SecretDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "secretsmanager", Routes: SecretsRoutes });
