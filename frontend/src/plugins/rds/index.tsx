import { useState } from "react";
import { Route, Routes, useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs from "@cloudscape-design/components/tabs";
import Checkbox from "@cloudscape-design/components/checkbox";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner, type Service } from "../kit";
import { Tags } from "../kit/TagsTable";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/rds";
const S: Service = { name: "rds", short: "RDS", nav: [{ text: "Databases", href: B }, { text: "Snapshots", href: `${B}/snapshots` }] };
const rds = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("rds", op, params);
const dbHref = (id: string) => `${B}/databases/${encodeURIComponent(id)}`;
const ENGINES: [string, string, number][] = [["postgres", "PostgreSQL", 5432], ["mysql", "MySQL", 3306], ["mariadb", "MariaDB", 3306]];
const CLASSES = ["db.t3.micro", "db.t3.small", "db.t3.medium", "db.t4g.micro", "db.m5.large", "db.r5.large"];
const idOk = (s: string) => /^[a-zA-Z](?!.*--)[a-zA-Z0-9-]{0,62}$/.test(s) && !s.endsWith("-");

function Databases() {
  return (
    <ListPage
      s={S}
      title="Databases"
      testId="databases"
      load={() => api.invoke<any>("rds", "DescribeDBInstances", {}, { paginate: true, maxItems: 1000 }).then((r) => r.DBInstances ?? [])}
      trackBy="DBInstanceIdentifier"
      createText="Create database"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Databases", href: B })}
      columns={[
        { id: "n", header: "DB identifier", sortingField: "DBInstanceIdentifier", cell: (d) => <RLink to={dbHref(d.DBInstanceIdentifier)} data-testid="db-link">{d.DBInstanceIdentifier}</RLink> },
        { id: "s", header: "Status", cell: (d) => <Cell field="DBInstanceStatus" value={d.DBInstanceStatus} /> },
        { id: "e", header: "Engine", cell: (d) => `${d.Engine} ${d.EngineVersion ?? ""}` },
        { id: "c", header: "Size", cell: (d) => d.DBInstanceClass },
        { id: "ep", header: "Endpoint", cell: (d) => (d.Endpoint ? `${d.Endpoint.Address}:${d.Endpoint.Port}` : "-") },
      ]}
    />
  );
}

function CreateDatabase() {
  const nav = useNavigate();
  const [f, setF] = useState({ id: "", engine: "postgres", version: "", cls: "db.t3.micro", storage: "20", user: "dbadmin", pass: "", pass2: "", dbname: "" });
  const set = (k: keyof typeof f) => (e: { detail: { value: string } }) => setF({ ...f, [k]: e.detail.value });
  const versions = useLoader(() => rds("DescribeDBEngineVersions", { Engine: f.engine }).then((r) => [...new Set<string>((r.DBEngineVersions ?? []).map((v: any) => v.EngineVersion))].reverse()).catch(() => [] as string[]), [f.engine]);
  return (
    <FormPage
      s={S}
      title="Create database"
      submitText="Create database"
      crumbs={crumbs(S, { text: "Databases", href: B }, { text: "Create database", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() =>
        !idOk(f.id) ? "DB identifier: start with a letter; letters, digits and single hyphens; up to 63." : !/^[a-zA-Z][a-zA-Z0-9_]{0,15}$/.test(f.user) ? "Master username: start with a letter; up to 16 letters, digits, _." : f.pass.length < 8 || /[/"@ ]/.test(f.pass) ? 'Master password: at least 8 characters, without / " @ or spaces.' : f.pass !== f.pass2 ? "The passwords don't match." : !(Number(f.storage) >= 20 && Number(f.storage) <= 65536) ? "Storage: 20-65536 GiB." : f.dbname && !/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(f.dbname) ? "Database name: start with a letter; letters, digits, _." : null
      }
      onSubmit={async () => {
        await rds("CreateDBInstance", { DBInstanceIdentifier: f.id, Engine: f.engine, ...(f.version ? { EngineVersion: f.version } : {}), DBInstanceClass: f.cls, AllocatedStorage: Number(f.storage), MasterUsername: f.user, MasterUserPassword: f.pass, ...(f.dbname ? { DBName: f.dbname } : {}) });
        nav(dbHref(f.id));
      }}
    >
      <Container header={<Header variant="h2">Engine options</Header>}>
        <ColumnLayout columns={2}>
          <FormField label="Engine type"><Select selectedOption={{ value: f.engine, label: ENGINES.find((e) => e[0] === f.engine)![1] }} onChange={(e) => setF({ ...f, engine: e.detail.selectedOption.value!, version: "" })} options={ENGINES.map(([v, l]) => ({ value: v, label: l }))} /></FormField>
          <FormField label="Engine version - optional"><Select selectedOption={f.version ? { value: f.version, label: f.version } : { value: "", label: "Default" }} onChange={(e) => setF({ ...f, version: e.detail.selectedOption.value! })} options={[{ value: "", label: "Default" }, ...(versions.data ?? []).map((v) => ({ value: v, label: v }))]} statusType={versions.loading ? "loading" : "finished"} filteringType="auto" /></FormField>
        </ColumnLayout>
      </Container>
      <Container header={<Header variant="h2">Settings</Header>}>
        <ColumnLayout columns={2}>
          <FormField label="DB instance identifier" data-testid="field-id"><Input value={f.id} onChange={set("id")} placeholder="database-1" /></FormField>
          <FormField label="Master username" data-testid="field-user"><Input value={f.user} onChange={set("user")} /></FormField>
          <FormField label="Master password" constraintText="At least 8 characters." data-testid="field-pass"><Input type="password" value={f.pass} onChange={set("pass")} /></FormField>
          <FormField label="Confirm master password" data-testid="field-pass2"><Input type="password" value={f.pass2} onChange={set("pass2")} /></FormField>
        </ColumnLayout>
      </Container>
      <Container header={<Header variant="h2">Instance and storage</Header>}>
        <ColumnLayout columns={3}>
          <FormField label="DB instance class"><Select selectedOption={{ value: f.cls, label: f.cls }} onChange={(e) => setF({ ...f, cls: e.detail.selectedOption.value! })} options={CLASSES.map((c) => ({ value: c, label: c }))} /></FormField>
          <FormField label="Allocated storage (GiB)"><Input type="number" value={f.storage} onChange={set("storage")} /></FormField>
          <FormField label="Initial database name - optional"><Input value={f.dbname} onChange={set("dbname")} /></FormField>
        </ColumnLayout>
      </Container>
    </FormPage>
  );
}

function DatabaseDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const { run, busy } = useRunner();
  const [del, setDel] = useState(false);
  const [snap, setSnap] = useState(true);
  const [confirm, setConfirm] = useState("");
  const [newSnap, setNewSnap] = useState<string | null>(null);
  const db = useLoader(() => rds("DescribeDBInstances", { DBInstanceIdentifier: id }).then((r) => r.DBInstances?.[0]), [id]);
  const d: any = db.data ?? {};
  const act = (label: string, op: string, msg: string, enabled: boolean) => (
    <Button disabled={!enabled} loading={busy === op} data-testid={op} onClick={() => run(op, async () => (await rds(op, { DBInstanceIdentifier: id }), msg)).then(db.reload)}>
      {label}
    </Button>
  );
  const st = d.DBInstanceStatus;
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Databases", href: B }, { text: id, href: dbHref(id) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={db.reload} data-testid="refresh-db" />
              {act("Stop", "StopDBInstance", "Stopping the database.", st === "available")}
              {act("Start", "StartDBInstance", "Starting the database.", st === "stopped")}
              {act("Reboot", "RebootDBInstance", "Rebooting the database.", st === "available")}
              <Button disabled={st !== "available"} onClick={() => setNewSnap(`${id}-snapshot-${new Date().toISOString().slice(0, 10)}`)}>Take snapshot</Button>
              <Button onClick={() => setDel(true)} data-testid="delete-db">Delete</Button>
            </SpaceBetween>
          }
        >
          {id}
        </Header>
        {db.error ? <ErrorAlert error={db.error} onRetry={db.reload} /> : null}
        <Section title="Summary">
          <KV columns={4} items={[["Status", <Cell field="DBInstanceStatus" value={st} />, "db-status"], ["Engine", `${d.Engine ?? ""} ${d.EngineVersion ?? ""}`], ["Class", d.DBInstanceClass], ["Region & AZ", d.AvailabilityZone]]} />
        </Section>
        <Tabs
          tabs={[
            { id: "connectivity", label: "Connectivity & security", content: <Section title="Endpoint & port"><KV columns={3} items={[["Endpoint", d.Endpoint?.Address, "db-endpoint"], ["Port", d.Endpoint?.Port], ["Master username", d.MasterUsername], ["Database name", d.DBName], ["VPC security groups", d.VpcSecurityGroups?.map((g: any) => g.VpcSecurityGroupId).join(", ")], ["Publicly accessible", d.PubliclyAccessible ? "Yes" : "No"]]} /></Section> },
            { id: "configuration", label: "Configuration", content: <Section title="Instance"><KV columns={3} items={[["DB instance ID", d.DBInstanceIdentifier], ["ARN", d.DBInstanceArn], ["Storage", d.AllocatedStorage ? `${d.AllocatedStorage} GiB (${d.StorageType ?? "-"})` : "-"], ["Multi-AZ", d.MultiAZ ? "Yes" : "No"], ["Backup retention", `${d.BackupRetentionPeriod ?? 0} day(s)`], ["Created", fmtDate(d.InstanceCreateTime)], ["Parameter group", d.DBParameterGroups?.map((p: any) => p.DBParameterGroupName).join(", ")], ["Deletion protection", d.DeletionProtection ? "Enabled" : "Disabled"]]} /></Section> },
            { id: "tags", label: "Tags", content: <Tags tags={d.TagList} loading={db.loading} /> },
          ]}
        />
      </SpaceBetween>
      {newSnap !== null && (
        <Modal visible header="Take DB snapshot" onDismiss={() => setNewSnap(null)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => setNewSnap(null)}>Cancel</Button><Button variant="primary" disabled={!idOk(newSnap)} onClick={() => run("snap", async () => (await rds("CreateDBSnapshot", { DBInstanceIdentifier: id, DBSnapshotIdentifier: newSnap }), `Creating snapshot ${newSnap}.`)).then((ok) => ok && setNewSnap(null))}>Take snapshot</Button></SpaceBetween></Box>}>
          <FormField label="Snapshot name"><Input value={newSnap} onChange={(e) => setNewSnap(e.detail.value)} /></FormField>
        </Modal>
      )}
      {del && (
        <Modal
          visible
          header={`Delete ${id}?`}
          onDismiss={() => setDel(false)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDel(false)}>Cancel</Button>
                <Button variant="primary" disabled={confirm !== "delete me"} loading={busy === "del"} data-testid="confirm-delete-db" onClick={() => run("del", async () => { await rds("DeleteDBInstance", { DBInstanceIdentifier: id, ...(snap ? { FinalDBSnapshotIdentifier: `${id}-final-${Date.now().toString(36)}` } : { SkipFinalSnapshot: true }), DeleteAutomatedBackups: true }); }).then((ok) => { if (ok !== false) { flash({ type: "success", content: `Deleting database ${id}.` }); nav(B); } })}>
                  Delete
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Checkbox checked={snap} onChange={(e) => setSnap(e.detail.checked)}>Create a final snapshot</Checkbox>
            <FormField label='To confirm deletion, type "delete me".' data-testid="delete-db-confirm"><Input value={confirm} onChange={(e) => setConfirm(e.detail.value)} placeholder="delete me" /></FormField>
          </SpaceBetween>
        </Modal>
      )}
    </Page>
  );
}

function Snapshots() {
  return (
    <ListPage
      s={S}
      title="Snapshots"
      testId="snapshots"
      load={() => api.invoke<any>("rds", "DescribeDBSnapshots", {}, { paginate: true, maxItems: 1000 }).then((r) => r.DBSnapshots ?? [])}
      trackBy="DBSnapshotIdentifier"
      multi
      crumbs={crumbs(S, { text: "Snapshots", href: `${B}/snapshots` })}
      columns={[
        { id: "n", header: "Snapshot name", sortingField: "DBSnapshotIdentifier", cell: (s) => s.DBSnapshotIdentifier },
        { id: "db", header: "DB instance", cell: (s) => <RLink to={dbHref(s.DBInstanceIdentifier)}>{s.DBInstanceIdentifier}</RLink> },
        { id: "t", header: "Snapshot creation time", sortingField: "SnapshotCreateTime", cell: (s) => fmtDate(s.SnapshotCreateTime) },
        { id: "s", header: "Status", cell: (s) => <Cell field="Status" value={s.Status} /> },
        { id: "ty", header: "Type", cell: (s) => s.SnapshotType },
        { id: "e", header: "Engine", cell: (s) => s.Engine },
      ]}
      remove={{ noun: "Snapshot", name: (s) => s.DBSnapshotIdentifier, run: (s) => rds("DeleteDBSnapshot", { DBSnapshotIdentifier: s.DBSnapshotIdentifier }) }}
    />
  );
}

function RdsRoutes() {
  return (
    <Routes>
      <Route index element={<Databases />} />
      <Route path="create" element={<CreateDatabase />} />
      <Route path="databases/:id" element={<DatabaseDetail />} />
      <Route path="snapshots" element={<Snapshots />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "rds", Routes: RdsRoutes });
