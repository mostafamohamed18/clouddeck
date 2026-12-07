import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Multiselect, { type MultiselectProps } from "@cloudscape-design/components/multiselect";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import { ErrorAlert } from "../../components/Alerts";
import { CodeEditor } from "../../components/CodeEditor";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner } from "../kit";
import { Tags } from "../kit/TagsTable";
import { PolicyMultiselect, Permissions } from "./Shared";
import { B, S, TRUST_PRESETS, deleteGroupCascade, deletePolicyCascade, deleteRoleCascade, deleteUserCascade, iam, iamNameOk, jsonError, list, policyText, trustFor } from "./common";

/* eslint-disable @typescript-eslint/no-explicit-any */
const isAwsManaged = (arn: string) => arn.includes(":aws:policy/");

/** Delete button + type-to-confirm modal for detail pages. */
function DeleteButton({ noun, name, warning, run, after }: { noun: string; name: string; warning?: string; run: () => Promise<unknown>; after: string }) {
  const [open, setOpen] = useState(false);
  const { flash } = useApp();
  const nav = useNavigate();
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="delete">
        Delete
      </Button>
      {open && (
        <DeleteModal
          visible
          noun={noun}
          names={[name]}
          warning={warning}
          onCancel={() => setOpen(false)}
          onConfirm={async () => {
            await run();
            flash({ type: "success", content: `Deleted ${noun.toLowerCase()} ${name}.` });
            nav(after);
          }}
        />
      )}
    </>
  );
}

/* ---------------- Dashboard ---------------- */
export function Dashboard() {
  const { data } = useLoader(async () => {
    const s = await iam("GetAccountSummary").then((r) => r.SummaryMap ?? {}).catch(() => ({}));
    const who = await import("../../api").then(({ api }) => api.invoke<any>("sts", "GetCallerIdentity")).catch(() => ({}));
    return { s, who };
  }, []);
  const s = data?.s ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Dashboard", href: B })}>
      <SpaceBetween size="l">
        <Header variant="h1">IAM Dashboard</Header>
        <Section title="IAM resources">
          <KV
            columns={4}
            items={[
              ["User groups", <RLink to={`${B}/groups`}>{s.Groups ?? "-"}</RLink>],
              ["Users", <RLink to={`${B}/users`}>{s.Users ?? "-"}</RLink>],
              ["Roles", <RLink to={`${B}/roles`}>{s.Roles ?? "-"}</RLink>],
              ["Customer managed policies", <RLink to={`${B}/policies`}>{s.Policies ?? "-"}</RLink>],
            ]}
          />
        </Section>
        <Section title="Account">
          <KV items={[["Account ID", data?.who?.Account], ["Caller ARN", data?.who?.Arn], ["Caller user ID", data?.who?.UserId]]} />
        </Section>
      </SpaceBetween>
    </Page>
  );
}

/* ---------------- Users ---------------- */
export function UserList() {
  return (
    <ListPage
      s={S}
      title="Users"
      testId="users"
      load={() => list("ListUsers", "Users")}
      trackBy="UserName"
      multi
      createText="Create user"
      createHref={`${B}/users/create`}
      crumbs={crumbs(S, { text: "Users", href: `${B}/users` })}
      columns={[
        { id: "n", header: "User name", sortingField: "UserName", cell: (u) => <RLink to={`${B}/users/${encodeURIComponent(u.UserName)}`} data-testid="user-link">{u.UserName}</RLink> },
        { id: "p", header: "Path", cell: (u) => u.Path },
        { id: "c", header: "Created", sortingField: "CreateDate", cell: (u) => fmtDate(u.CreateDate) },
        { id: "a", header: "ARN", cell: (u) => u.Arn },
      ]}
      remove={{ noun: "User", name: (u) => u.UserName, warning: "Its access keys, policies and group memberships are removed too.", run: (u) => deleteUserCascade(u.UserName) }}
    />
  );
}

export function CreateUser() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [groups, setGroups] = useState<readonly MultiselectProps.Option[]>([]);
  const [pols, setPols] = useState<readonly MultiselectProps.Option[]>([]);
  const { data: gs } = useLoader(() => list("ListGroups", "Groups").catch(() => []), []);
  return (
    <FormPage
      s={S}
      title="Create user"
      submitText="Create user"
      crumbs={crumbs(S, { text: "Users", href: `${B}/users` }, { text: "Create user", href: `${B}/users/create` })}
      onCancel={() => nav(`${B}/users`)}
      validate={() => (!iamNameOk(name) ? "User name: up to 64 letters, digits and + = , . @ _ -" : null)}
      onSubmit={async () => {
        await iam("CreateUser", { UserName: name });
        for (const g of groups) await iam("AddUserToGroup", { UserName: name, GroupName: g.value });
        for (const p of pols) await iam("AttachUserPolicy", { UserName: name, PolicyArn: p.value });
        nav(`${B}/users/${encodeURIComponent(name)}`);
      }}
    >
      <Container header={<Header variant="h2">User details</Header>}>
        <FormField label="User name" data-testid="field-name">
          <Input value={name} onChange={(e) => setName(e.detail.value)} />
        </FormField>
      </Container>
      <Container header={<Header variant="h2">Permissions - optional</Header>}>
        <SpaceBetween size="m">
          <FormField label="Add to groups">
            <Multiselect selectedOptions={groups} onChange={(e) => setGroups(e.detail.selectedOptions)} options={(gs ?? []).map((g: any) => ({ value: g.GroupName, label: g.GroupName }))} placeholder="Choose groups" empty="No groups" />
          </FormField>
          <FormField label="Attach policies directly">
            <PolicyMultiselect value={pols} onChange={setPols} testId="policy-picker" />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function AccessKeys({ user }: { user: string }) {
  const keys = useLoader(() => list("ListAccessKeys", "AccessKeyMetadata", { UserName: user }), [user]);
  const { run, busy } = useRunner();
  const [created, setCreated] = useState<any | null>(null);
  return (
    <>
      <Table
        header={
          <Header
            variant="h2"
            counter={`(${keys.data?.length ?? 0})`}
            description="Access keys sign programmatic requests to the connected emulator. A user can have two."
            actions={
              <Button
                loading={busy === "c"}
                disabled={(keys.data?.length ?? 0) >= 2}
                data-testid="create-access-key"
                onClick={() => run("c", async () => setCreated((await iam("CreateAccessKey", { UserName: user })).AccessKey)).then(keys.reload)}
              >
                Create access key
              </Button>
            }
          >
            Access keys
          </Header>
        }
        loading={keys.loading}
        items={keys.data ?? []}
        columnDefinitions={[
          { id: "id", header: "Access key ID", cell: (k: any) => k.AccessKeyId },
          { id: "st", header: "Status", cell: (k: any) => k.Status },
          { id: "c", header: "Created", cell: (k: any) => fmtDate(k.CreateDate) },
          {
            id: "x",
            header: "",
            cell: (k: any) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={() => run("s", async () => (await iam("UpdateAccessKey", { UserName: user, AccessKeyId: k.AccessKeyId, Status: k.Status === "Active" ? "Inactive" : "Active" }), `Updated ${k.AccessKeyId}.`)).then(keys.reload)}>
                  {k.Status === "Active" ? "Deactivate" : "Activate"}
                </Button>
                <Button variant="inline-link" onClick={() => run("d", async () => (await iam("DeleteAccessKey", { UserName: user, AccessKeyId: k.AccessKeyId }), `Deleted ${k.AccessKeyId}.`)).then(keys.reload)}>
                  Delete
                </Button>
              </SpaceBetween>
            ),
          },
        ]}
        empty={<Box color="text-body-secondary">No access keys.</Box>}
      />
      {created && (
        <Modal visible header="Access key created" onDismiss={() => setCreated(null)} footer={<Box float="right"><Button variant="primary" onClick={() => setCreated(null)}>Done</Button></Box>}>
          <SpaceBetween size="m">
            <Alert type="warning">This is the only time the secret access key can be viewed. Copy it now. These are keys for the connected emulator, not for a real cloud account.</Alert>
            <KV columns={1} items={[["Access key ID", <code data-testid="new-key-id">{created.AccessKeyId}</code>], ["Secret access key", <code data-testid="new-key-secret">{created.SecretAccessKey}</code>]]} />
          </SpaceBetween>
        </Modal>
      )}
    </>
  );
}

function GroupsOfUser({ user }: { user: string }) {
  const mine = useLoader(() => list("ListGroupsForUser", "Groups", { UserName: user }), [user]);
  const all = useLoader(() => list("ListGroups", "Groups").catch(() => []), []);
  const [add, setAdd] = useState<{ value?: string; label?: string } | null>(null);
  const { run, busy } = useRunner();
  const mineNames = new Set((mine.data ?? []).map((g: any) => g.GroupName));
  return (
    <Table
      header={<Header variant="h2" counter={`(${mine.data?.length ?? 0})`}>Groups</Header>}
      loading={mine.loading}
      items={mine.data ?? []}
      columnDefinitions={[
        { id: "n", header: "Group name", cell: (g: any) => <RLink to={`${B}/groups/${encodeURIComponent(g.GroupName)}`}>{g.GroupName}</RLink> },
        { id: "x", header: "", cell: (g: any) => <Button variant="inline-link" onClick={() => run("r", async () => (await iam("RemoveUserFromGroup", { UserName: user, GroupName: g.GroupName }), `Removed from ${g.GroupName}.`)).then(mine.reload)}>Remove</Button> },
      ]}
      empty={<Box color="text-body-secondary">Not a member of any group.</Box>}
      footer={
        <SpaceBetween direction="horizontal" size="xs">
          <Select selectedOption={add} onChange={(e) => setAdd(e.detail.selectedOption)} options={(all.data ?? []).filter((g: any) => !mineNames.has(g.GroupName)).map((g: any) => ({ value: g.GroupName, label: g.GroupName }))} placeholder="Choose a group" empty="No other groups" />
          <Button disabled={!add} loading={busy === "a"} onClick={() => run("a", async () => (await iam("AddUserToGroup", { UserName: user, GroupName: add!.value }), `Added to ${add!.value}.`)).then(() => (setAdd(null), mine.reload()))}>
            Add user to group
          </Button>
        </SpaceBetween>
      }
    />
  );
}

export function UserDetail() {
  const { name = "" } = useParams();
  const u = useLoader(() => iam("GetUser", { UserName: name }).then((r) => r.User), [name]);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Users", href: `${B}/users` }, { text: name, href: `${B}/users/${encodeURIComponent(name)}` })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<DeleteButton noun="User" name={name} warning="Its access keys, policies and group memberships are removed too." run={() => deleteUserCascade(name)} after={`${B}/users`} />}>
          {name}
        </Header>
        {u.error ? <ErrorAlert error={u.error} onRetry={u.reload} /> : null}
        <Section title="Summary">
          <KV items={[["ARN", u.data?.Arn], ["Created", fmtDate(u.data?.CreateDate)], ["User ID", u.data?.UserId], ["Path", u.data?.Path]]} />
        </Section>
        <Tabs
          tabs={[
            { id: "permissions", label: "Permissions", content: <Permissions kind="User" name={name} /> },
            { id: "groups", label: "Groups", content: <GroupsOfUser user={name} /> },
            { id: "credentials", label: "Security credentials", content: <AccessKeys user={name} /> },
            { id: "tags", label: "Tags", content: <Tags tags={u.data?.Tags} loading={u.loading} /> },
          ]}
        />
      </SpaceBetween>
    </Page>
  );
}

/* ---------------- Groups ---------------- */
export function GroupList() {
  return (
    <ListPage
      s={S}
      title="User groups"
      testId="groups"
      load={() => list("ListGroups", "Groups")}
      trackBy="GroupName"
      createText="Create group"
      createHref={`${B}/groups/create`}
      crumbs={crumbs(S, { text: "User groups", href: `${B}/groups` })}
      columns={[
        { id: "n", header: "Group name", sortingField: "GroupName", cell: (g) => <RLink to={`${B}/groups/${encodeURIComponent(g.GroupName)}`} data-testid="group-link">{g.GroupName}</RLink> },
        { id: "c", header: "Created", cell: (g) => fmtDate(g.CreateDate) },
        { id: "a", header: "ARN", cell: (g) => g.Arn },
      ]}
      remove={{ noun: "User group", name: (g) => g.GroupName, warning: "Members are removed from the group and its policies detached.", run: (g) => deleteGroupCascade(g.GroupName) }}
    />
  );
}

export function CreateGroup() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [pols, setPols] = useState<readonly MultiselectProps.Option[]>([]);
  return (
    <FormPage
      s={S}
      title="Create user group"
      submitText="Create group"
      crumbs={crumbs(S, { text: "User groups", href: `${B}/groups` }, { text: "Create", href: `${B}/groups/create` })}
      onCancel={() => nav(`${B}/groups`)}
      validate={() => (!iamNameOk(name, 128) ? "Group name: up to 128 letters, digits and + = , . @ _ -" : null)}
      onSubmit={async () => {
        await iam("CreateGroup", { GroupName: name });
        for (const p of pols) await iam("AttachGroupPolicy", { GroupName: name, PolicyArn: p.value });
        nav(`${B}/groups/${encodeURIComponent(name)}`);
      }}
    >
      <Container header={<Header variant="h2">Name the group</Header>}>
        <FormField label="User group name" data-testid="field-name">
          <Input value={name} onChange={(e) => setName(e.detail.value)} />
        </FormField>
      </Container>
      <Container header={<Header variant="h2">Attach permissions policies - optional</Header>}>
        <PolicyMultiselect value={pols} onChange={setPols} />
      </Container>
    </FormPage>
  );
}

export function GroupDetail() {
  const { name = "" } = useParams();
  const g = useLoader(() => iam("GetGroup", { GroupName: name }, true), [name]);
  const { run } = useRunner();
  return (
    <Page s={S} crumbs={crumbs(S, { text: "User groups", href: `${B}/groups` }, { text: name, href: `${B}/groups/${encodeURIComponent(name)}` })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<DeleteButton noun="User group" name={name} run={() => deleteGroupCascade(name)} after={`${B}/groups`} />}>
          {name}
        </Header>
        {g.error ? <ErrorAlert error={g.error} onRetry={g.reload} /> : null}
        <Section title="Summary">
          <KV items={[["ARN", g.data?.Group?.Arn], ["Created", fmtDate(g.data?.Group?.CreateDate)], ["Members", g.data?.Users?.length]]} />
        </Section>
        <Tabs
          tabs={[
            {
              id: "users",
              label: "Users",
              content: (
                <Table
                  header={<Header variant="h2">Users in this group</Header>}
                  items={g.data?.Users ?? []}
                  columnDefinitions={[
                    { id: "n", header: "User name", cell: (u: any) => <RLink to={`${B}/users/${encodeURIComponent(u.UserName)}`}>{u.UserName}</RLink> },
                    { id: "x", header: "", cell: (u: any) => <Button variant="inline-link" onClick={() => run("r", async () => (await iam("RemoveUserFromGroup", { GroupName: name, UserName: u.UserName }), `Removed ${u.UserName}.`)).then(g.reload)}>Remove</Button> },
                  ]}
                  empty={<Box color="text-body-secondary">No users. Add users from a user's Groups tab.</Box>}
                />
              ),
            },
            { id: "permissions", label: "Permissions", content: <Permissions kind="Group" name={name} /> },
          ]}
        />
      </SpaceBetween>
    </Page>
  );
}

/* ---------------- Roles ---------------- */
export function RoleList() {
  return (
    <ListPage
      s={S}
      title="Roles"
      testId="roles"
      load={() => list("ListRoles", "Roles")}
      trackBy="RoleName"
      createText="Create role"
      createHref={`${B}/roles/create`}
      crumbs={crumbs(S, { text: "Roles", href: `${B}/roles` })}
      columns={[
        { id: "n", header: "Role name", sortingField: "RoleName", cell: (r) => <RLink to={`${B}/roles/${encodeURIComponent(r.RoleName)}`} data-testid="role-link">{r.RoleName}</RLink> },
        {
          id: "t",
          header: "Trusted entities",
          cell: (r) => {
            try {
              const d = JSON.parse(policyText(r.AssumeRolePolicyDocument));
              return (d.Statement ?? []).flatMap((s: any) => Object.values(s.Principal ?? {}).flat()).join(", ") || "-";
            } catch {
              return "-";
            }
          },
        },
        { id: "c", header: "Created", sortingField: "CreateDate", cell: (r) => fmtDate(r.CreateDate) },
      ]}
      remove={{ noun: "Role", name: (r) => r.RoleName, warning: "Its policies are detached and it is removed from instance profiles.", run: (r) => deleteRoleCascade(r.RoleName) }}
    />
  );
}

export function CreateRole() {
  const nav = useNavigate();
  const [kind, setKind] = useState("service");
  const [svc, setSvc] = useState("lambda.amazonaws.com");
  const [custom, setCustom] = useState(trustFor("lambda.amazonaws.com"));
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [pols, setPols] = useState<readonly MultiselectProps.Option[]>([]);
  const trust = kind === "service" ? trustFor(svc) : custom;
  return (
    <FormPage
      s={S}
      title="Create role"
      submitText="Create role"
      crumbs={crumbs(S, { text: "Roles", href: `${B}/roles` }, { text: "Create role", href: `${B}/roles/create` })}
      onCancel={() => nav(`${B}/roles`)}
      validate={() => (!iamNameOk(name) ? "Role name: up to 64 letters, digits and + = , . @ _ -" : jsonError(trust))}
      onSubmit={async () => {
        const p: Record<string, unknown> = { RoleName: name, AssumeRolePolicyDocument: trust };
        if (desc) p.Description = desc;
        await iam("CreateRole", p);
        for (const x of pols) await iam("AttachRolePolicy", { RoleName: name, PolicyArn: x.value });
        nav(`${B}/roles/${encodeURIComponent(name)}`);
      }}
    >
      <Container header={<Header variant="h2" description="Who can assume this role.">Trusted entity</Header>}>
        <SpaceBetween size="m">
          <RadioGroup
            value={kind}
            onChange={(e) => setKind(e.detail.value)}
            items={[
              { value: "service", label: "Service", description: "Let a service (Lambda, EC2, …) act with this role." },
              { value: "custom", label: "Custom trust policy", description: "Write the trust policy yourself." },
            ]}
          />
          {kind === "service" ? (
            <FormField label="Use case">
              <Select selectedOption={{ value: svc, label: TRUST_PRESETS[svc] }} onChange={(e) => setSvc(e.detail.selectedOption.value!)} options={Object.entries(TRUST_PRESETS).map(([v, l]) => ({ value: v, label: l, description: v }))} />
            </FormField>
          ) : (
            <CodeEditor value={custom} onChange={setCustom} ariaLabel="Trust policy" height={240} />
          )}
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Permissions policies - optional</Header>}>
        <PolicyMultiselect value={pols} onChange={setPols} />
      </Container>
      <Container header={<Header variant="h2">Role details</Header>}>
        <SpaceBetween size="m">
          <FormField label="Role name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          <FormField label="Description - optional">
            <Input value={desc} onChange={(e) => setDesc(e.detail.value)} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function TrustTab({ role, doc, reload }: { role: string; doc: string; reload: () => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const { run, busy } = useRunner();
  const err = edit !== null ? jsonError(edit) : null;
  return (
    <Container
      header={
        <Header
          variant="h2"
          actions={
            edit === null ? (
              <Button onClick={() => setEdit(doc)}>Edit trust policy</Button>
            ) : (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
                <Button variant="primary" disabled={!!err} loading={!!busy} onClick={() => run("t", async () => (await iam("UpdateAssumeRolePolicy", { RoleName: role, PolicyDocument: edit }), "Updated the trust policy.")).then((ok) => ok && (setEdit(null), reload()))}>
                  Update policy
                </Button>
              </SpaceBetween>
            )
          }
        >
          Trusted entities
        </Header>
      }
    >
      {edit === null ? (
        <pre className="cd-pre">{doc}</pre>
      ) : (
        <SpaceBetween size="s">
          {err && <Alert type="error">{err}</Alert>}
          <CodeEditor value={edit} onChange={setEdit} ariaLabel="Trust policy" />
        </SpaceBetween>
      )}
    </Container>
  );
}

export function RoleDetail() {
  const { name = "" } = useParams();
  const r = useLoader(() => iam("GetRole", { RoleName: name }).then((x) => x.Role), [name]);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Roles", href: `${B}/roles` }, { text: name, href: `${B}/roles/${encodeURIComponent(name)}` })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<DeleteButton noun="Role" name={name} run={() => deleteRoleCascade(name)} after={`${B}/roles`} />}>
          {name}
        </Header>
        {r.error ? <ErrorAlert error={r.error} onRetry={r.reload} /> : null}
        <Section title="Summary">
          <KV
            items={[
              ["ARN", r.data?.Arn, "role-arn"],
              ["Created", fmtDate(r.data?.CreateDate)],
              ["Description", r.data?.Description],
              ["Maximum session duration", r.data?.MaxSessionDuration ? `${r.data.MaxSessionDuration / 3600} hour(s)` : "-"],
              ["Role ID", r.data?.RoleId],
              ["Path", r.data?.Path],
            ]}
          />
        </Section>
        <Tabs
          tabs={[
            { id: "permissions", label: "Permissions", content: <Permissions kind="Role" name={name} /> },
            { id: "trust", label: "Trust relationships", content: <TrustTab role={name} doc={policyText(r.data?.AssumeRolePolicyDocument)} reload={r.reload} /> },
            { id: "tags", label: "Tags", content: <Tags tags={r.data?.Tags} loading={r.loading} /> },
          ]}
        />
      </SpaceBetween>
    </Page>
  );
}

/* ---------------- Policies ---------------- */
export function PolicyList() {
  const [scope, setScope] = useState("Local");
  return (
    <ListPage
      key={scope}
      s={S}
      title="Policies"
      testId="policies"
      load={() => list("ListPolicies", "Policies", { Scope: scope })}
      trackBy="Arn"
      createText="Create policy"
      createHref={`${B}/policies/create`}
      crumbs={crumbs(S, { text: "Policies", href: `${B}/policies` })}
      buttons={
        <Select
          selectedOption={{ value: scope, label: scope === "Local" ? "Customer managed" : scope === "AWS" ? "Managed by the provider" : "All types" }}
          onChange={(e) => setScope(e.detail.selectedOption.value!)}
          options={[
            { value: "Local", label: "Customer managed" },
            { value: "AWS", label: "Managed by the provider" },
            { value: "All", label: "All types" },
          ]}
        />
      }
      columns={[
        { id: "n", header: "Policy name", sortingField: "PolicyName", cell: (p) => <RLink to={`${B}/policies/view?arn=${encodeURIComponent(p.Arn)}`} data-testid="policy-link">{p.PolicyName}</RLink> },
        { id: "t", header: "Type", cell: (p) => (isAwsManaged(p.Arn) ? "Managed by the provider" : "Customer managed") },
        { id: "u", header: "Attached entities", cell: (p) => p.AttachmentCount ?? 0 },
        { id: "d", header: "Description", cell: (p) => p.Description ?? "-" },
      ]}
      remove={{ noun: "Policy", name: (p) => p.PolicyName, warning: "It is detached from all users, groups and roles first.", run: (p) => deletePolicyCascade(p.Arn) }}
    />
  );
}

export function CreatePolicy() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [doc, setDoc] = useState(JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: ["s3:GetObject"], Resource: "*" }] }, null, 2));
  return (
    <FormPage
      s={S}
      title="Create policy"
      submitText="Create policy"
      crumbs={crumbs(S, { text: "Policies", href: `${B}/policies` }, { text: "Create policy", href: `${B}/policies/create` })}
      onCancel={() => nav(`${B}/policies`)}
      validate={() => (!iamNameOk(name, 128) ? "Policy name: up to 128 letters, digits and + = , . @ _ -" : jsonError(doc))}
      onSubmit={async () => {
        const p: Record<string, unknown> = { PolicyName: name, PolicyDocument: doc };
        if (desc) p.Description = desc;
        const r = await iam("CreatePolicy", p);
        nav(`${B}/policies/view?arn=${encodeURIComponent(r.Policy.Arn)}`);
      }}
    >
      <Container header={<Header variant="h2">Policy editor</Header>}>
        <CodeEditor value={doc} onChange={setDoc} ariaLabel="Policy document" />
      </Container>
      <Container header={<Header variant="h2">Policy details</Header>}>
        <SpaceBetween size="m">
          <FormField label="Policy name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          <FormField label="Description - optional">
            <Input value={desc} onChange={(e) => setDesc(e.detail.value)} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

export function PolicyDetail() {
  const [q] = useSearchParams();
  const arn = q.get("arn") ?? "";
  const { run, busy } = useRunner();
  const [edit, setEdit] = useState<string | null>(null);
  const p = useLoader(async () => {
    const pol = (await iam("GetPolicy", { PolicyArn: arn })).Policy;
    const ver = await iam("GetPolicyVersion", { PolicyArn: arn, VersionId: pol.DefaultVersionId }).then((v) => v.PolicyVersion).catch(() => null);
    const vers = await list("ListPolicyVersions", "Versions", { PolicyArn: arn }).catch(() => []);
    const ents = await iam("ListEntitiesForPolicy", { PolicyArn: arn }, true).catch(() => ({}));
    return { pol, doc: policyText(ver?.Document), vers, ents };
  }, [arn]);
  const aws = isAwsManaged(arn);
  const err = edit !== null ? jsonError(edit) : null;
  const name = p.data?.pol?.PolicyName ?? arn.split("/").pop() ?? arn;
  const ents = p.data?.ents ?? {};
  const entities = [
    ...(ents.PolicyUsers ?? []).map((u: any) => ({ t: "User", n: u.UserName, href: `${B}/users/${encodeURIComponent(u.UserName)}` })),
    ...(ents.PolicyGroups ?? []).map((g: any) => ({ t: "Group", n: g.GroupName, href: `${B}/groups/${encodeURIComponent(g.GroupName)}` })),
    ...(ents.PolicyRoles ?? []).map((r: any) => ({ t: "Role", n: r.RoleName, href: `${B}/roles/${encodeURIComponent(r.RoleName)}` })),
  ];
  const save = () =>
    run("v", async () => {
      // keep at most 5 versions, like IAM requires: drop the oldest non-default one first
      const vs = (p.data?.vers ?? []).filter((v: any) => !v.IsDefaultVersion);
      if ((p.data?.vers ?? []).length >= 5 && vs.length) await iam("DeletePolicyVersion", { PolicyArn: arn, VersionId: vs[vs.length - 1].VersionId });
      await iam("CreatePolicyVersion", { PolicyArn: arn, PolicyDocument: edit, SetAsDefault: true });
      return "Saved a new default version.";
    }).then((ok) => ok && (setEdit(null), p.reload()));
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Policies", href: `${B}/policies` }, { text: name, href: location.pathname + location.search })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={aws ? undefined : <DeleteButton noun="Policy" name={name} warning="It is detached from all users, groups and roles first." run={() => deletePolicyCascade(arn)} after={`${B}/policies`} />}>
          {name}
        </Header>
        {p.error ? <ErrorAlert error={p.error} onRetry={p.reload} /> : null}
        <Section title="Policy details">
          <KV items={[["Type", aws ? "Managed by the provider" : "Customer managed"], ["ARN", arn], ["Default version", p.data?.pol?.DefaultVersionId], ["Created", fmtDate(p.data?.pol?.CreateDate)], ["Edited", fmtDate(p.data?.pol?.UpdateDate)], ["Description", p.data?.pol?.Description]]} />
        </Section>
        <Tabs
          tabs={[
            {
              id: "permissions",
              label: "Permissions",
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      actions={
                        aws ? undefined : edit === null ? (
                          <Button onClick={() => setEdit(p.data?.doc ?? "")} data-testid="edit-policy">
                            Edit
                          </Button>
                        ) : (
                          <SpaceBetween direction="horizontal" size="xs">
                            <Button variant="link" onClick={() => setEdit(null)}>
                              Cancel
                            </Button>
                            <Button variant="primary" disabled={!!err} loading={!!busy} onClick={save} data-testid="save-policy">
                              Save changes
                            </Button>
                          </SpaceBetween>
                        )
                      }
                    >
                      Permissions defined in this policy
                    </Header>
                  }
                >
                  {edit === null ? (
                    <pre className="cd-pre" data-testid="policy-doc">{p.data?.doc || (p.loading ? "Loading…" : "-")}</pre>
                  ) : (
                    <SpaceBetween size="s">
                      {err && <Alert type="error">{err}</Alert>}
                      <CodeEditor value={edit} onChange={setEdit} ariaLabel="Policy document" />
                    </SpaceBetween>
                  )}
                </Container>
              ),
            },
            {
              id: "entities",
              label: "Entities attached",
              content: (
                <Table
                  header={<Header variant="h2" counter={`(${entities.length})`}>Entities attached</Header>}
                  items={entities}
                  columnDefinitions={[
                    { id: "n", header: "Entity name", cell: (e) => <RLink to={e.href}>{e.n}</RLink> },
                    { id: "t", header: "Entity type", cell: (e) => e.t },
                  ]}
                  empty={<Box color="text-body-secondary">Not attached to any entity.</Box>}
                />
              ),
            },
            {
              id: "versions",
              label: "Policy versions",
              content: (
                <Table
                  header={<Header variant="h2" counter={`(${p.data?.vers.length ?? 0})`}>Policy versions</Header>}
                  items={p.data?.vers ?? []}
                  columnDefinitions={[
                    { id: "v", header: "Version", cell: (v: any) => `${v.VersionId}${v.IsDefaultVersion ? " (Default)" : ""}` },
                    { id: "c", header: "Created", cell: (v: any) => fmtDate(v.CreateDate) },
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
