import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { FormPage, KV, ListPage, Page, Section, crumbs, useRunner } from "../kit";
import { Tags } from "../kit/TagsTable";
import { B, S, ec2, nameSpec, securityGroups, vpcs, withName } from "./common";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** One editable rule row. */
export interface Rule {
  id?: string; // SecurityGroupRuleId of an existing rule
  type: string;
  protocol: string; // tcp | udp | icmp | -1
  from: string;
  to: string;
  source: string; // CIDR or sg-…
  description: string;
}
const PRESETS: Record<string, [string, number, number]> = {
  "All traffic": ["-1", -1, -1],
  SSH: ["tcp", 22, 22],
  HTTP: ["tcp", 80, 80],
  HTTPS: ["tcp", 443, 443],
  RDP: ["tcp", 3389, 3389],
  "MySQL/Aurora": ["tcp", 3306, 3306],
  PostgreSQL: ["tcp", 5432, 5432],
  "Custom TCP": ["tcp", 0, 0],
  "Custom UDP": ["udp", 0, 0],
  "All ICMP - IPv4": ["icmp", -1, -1],
};
function typeOf(p: string, f: number, t: number): string {
  for (const [k, [pp, ff, tt]] of Object.entries(PRESETS)) if (pp === p && ((ff === f && tt === t) || (pp !== "tcp" && pp !== "udp"))) if (!k.startsWith("Custom")) return k;
  return p === "udp" ? "Custom UDP" : p === "tcp" ? "Custom TCP" : p === "-1" ? "All traffic" : "All ICMP - IPv4";
}
export function ruleFromApi(r: any): Rule {
  const p = String(r.IpProtocol);
  return {
    id: r.SecurityGroupRuleId,
    protocol: p,
    from: String(r.FromPort ?? -1),
    to: String(r.ToPort ?? -1),
    type: typeOf(p, r.FromPort ?? -1, r.ToPort ?? -1),
    source: r.CidrIpv4 ?? r.CidrIpv6 ?? r.ReferencedGroupInfo?.GroupId ?? r.PrefixListId ?? "",
    description: r.Description ?? "",
  };
}
export function permission(r: Rule): Record<string, unknown> {
  const p: Record<string, unknown> = { IpProtocol: r.protocol };
  if (r.protocol !== "-1") {
    p.FromPort = Number(r.from);
    p.ToPort = Number(r.to);
  }
  const d = r.description ? { Description: r.description } : {};
  if (r.source.startsWith("sg-")) p.UserIdGroupPairs = [{ GroupId: r.source, ...d }];
  else if (r.source.includes(":")) p.Ipv6Ranges = [{ CidrIpv6: r.source, ...d }];
  else p.IpRanges = [{ CidrIp: r.source, ...d }];
  return p;
}
const same = (a: Rule, b: Rule) => a.protocol === b.protocol && a.from === b.from && a.to === b.to && a.source === b.source && a.description === b.description;
export function ruleError(r: Rule): string | null {
  if (!r.source) return "Source/destination is required.";
  if (!/^sg-|^pl-/.test(r.source) && !/^[\d.]+\/\d+$|^[0-9a-f:]+\/\d+$/i.test(r.source)) return `"${r.source}" is not a CIDR block or security group ID.`;
  if ((r.protocol === "tcp" || r.protocol === "udp") && (!(Number(r.from) >= 0 && Number(r.from) <= 65535) || !(Number(r.to) >= Number(r.from) && Number(r.to) <= 65535)))
    return "Port range must be 0-65535 (from ≤ to).";
  return null;
}

export function RuleEditor({ rules, onChange, label }: { rules: Rule[]; onChange: (r: Rule[]) => void; label: string }) {
  const set = (i: number, patch: Partial<Rule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <SpaceBetween size="s">
      {rules.length === 0 && <Box color="text-body-secondary">No {label} rules.</Box>}
      {rules.map((r, i) => {
        const custom = r.type.startsWith("Custom");
        return (
          <Grid key={i} gridDefinition={[{ colspan: 2 }, { colspan: 2 }, { colspan: 3 }, { colspan: 3 }, { colspan: 2 }]}>
            <FormField label={i === 0 ? "Type" : undefined}>
              <Select
                selectedOption={{ value: r.type, label: r.type }}
                options={Object.keys(PRESETS).map((k) => ({ value: k, label: k }))}
                onChange={(e) => {
                  const [p, f, t] = PRESETS[e.detail.selectedOption.value!];
                  set(i, { type: e.detail.selectedOption.value!, protocol: p, from: String(f), to: String(t) });
                }}
              />
            </FormField>
            <FormField label={i === 0 ? "Port range" : undefined}>
              <Input
                value={r.protocol === "-1" || r.protocol === "icmp" ? "All" : r.from === r.to ? r.from : `${r.from}-${r.to}`}
                disabled={!custom}
                onChange={(e) => {
                  const [f, t] = e.detail.value.split("-");
                  set(i, { from: f.trim(), to: (t ?? f).trim() });
                }}
              />
            </FormField>
            <FormField label={i === 0 ? "Source / destination" : undefined} errorText={ruleError(r)}>
              <Input value={r.source} placeholder="0.0.0.0/0 or sg-…" onChange={(e) => set(i, { source: e.detail.value.trim() })} data-testid={`rule-${label}-${i}-source`} />
            </FormField>
            <FormField label={i === 0 ? "Description - optional" : undefined}>
              <Input value={r.description} onChange={(e) => set(i, { description: e.detail.value })} />
            </FormField>
            <Box padding={{ top: i === 0 ? "xl" : "n" }}>
              <Button formAction="none" onClick={() => onChange(rules.filter((_, j) => j !== i))}>
                Delete
              </Button>
            </Box>
          </Grid>
        );
      })}
      <Button formAction="none" onClick={() => onChange([...rules, { type: "Custom TCP", protocol: "tcp", from: "0", to: "0", source: "", description: "" }])} data-testid={`add-${label}-rule`}>
        Add rule
      </Button>
    </SpaceBetween>
  );
}

/** Apply edited rules: revoke removed/changed existing ones, authorize new/changed ones. */
async function applyRules(groupId: string, egress: boolean, before: Rule[], after: Rule[]) {
  const kept = after.filter((r) => r.id && before.some((b) => b.id === r.id && same(b, r)));
  const revoke = before.filter((b) => !kept.some((k) => k.id === b.id)).map((b) => b.id!);
  const add = after.filter((r) => !kept.includes(r));
  if (revoke.length) await ec2(egress ? "RevokeSecurityGroupEgress" : "RevokeSecurityGroupIngress", { GroupId: groupId, SecurityGroupRuleIds: revoke });
  if (add.length) await ec2(egress ? "AuthorizeSecurityGroupEgress" : "AuthorizeSecurityGroupIngress", { GroupId: groupId, IpPermissions: add.map(permission) });
}

export function SecurityGroupList() {
  return (
    <ListPage
      s={S}
      title="Security Groups"
      testId="sgs"
      load={securityGroups}
      trackBy="GroupId"
      createText="Create security group"
      createHref={`${B}/security-groups/create`}
      crumbs={crumbs(S, { text: "Security Groups", href: `${B}/security-groups` })}
      columns={[
        { id: "id", header: "Security group ID", cell: (g) => <RLink to={`${B}/security-groups/${g.GroupId}`} data-testid="sg-link">{g.GroupId}</RLink> },
        { id: "name", header: "Security group name", sortingField: "GroupName", cell: (g) => g.GroupName },
        { id: "vpc", header: "VPC ID", cell: (g) => g.VpcId ?? "-" },
        { id: "desc", header: "Description", cell: (g) => g.Description },
        { id: "in", header: "Inbound rules", cell: (g) => (g.IpPermissions ?? []).length },
        { id: "out", header: "Outbound rules", cell: (g) => (g.IpPermissionsEgress ?? []).length },
      ]}
      remove={{ noun: "Security group", name: (g) => g.GroupId, run: (g) => ec2("DeleteSecurityGroup", { GroupId: g.GroupId }) }}
    />
  );
}

export function CreateSecurityGroup() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [vpc, setVpc] = useState<{ value?: string; label?: string } | null>(null);
  const [inb, setInb] = useState<Rule[]>([]);
  const [outb, setOutb] = useState<Rule[]>([{ type: "All traffic", protocol: "-1", from: "-1", to: "-1", source: "0.0.0.0/0", description: "" }]);
  const { data: vs } = useLoader(() => vpcs().catch(() => []), []);
  useEffect(() => {
    const d = vs?.find((v: any) => v.IsDefault) ?? vs?.[0];
    if (d && !vpc) setVpc({ value: d.VpcId, label: withName(d.VpcId, d) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vs]);
  return (
    <FormPage
      s={S}
      title="Create security group"
      submitText="Create security group"
      crumbs={crumbs(S, { text: "Security Groups", href: `${B}/security-groups` }, { text: "Create", href: `${B}/security-groups/create` })}
      onCancel={() => nav(`${B}/security-groups`)}
      validate={() =>
        !name ? "Security group name is required." : !desc ? "Description is required." : !vpc ? "Choose a VPC." : [...inb, ...outb].map(ruleError).find(Boolean) ?? null
      }
      onSubmit={async () => {
        const r = await ec2("CreateSecurityGroup", { GroupName: name, Description: desc, VpcId: vpc!.value, TagSpecifications: nameSpec("security-group", name) });
        const id = r.GroupId as string;
        if (inb.length) await ec2("AuthorizeSecurityGroupIngress", { GroupId: id, IpPermissions: inb.map(permission) });
        // New groups come with "all outbound"; replace it if the user changed outbound rules.
        const cur = await ec2("DescribeSecurityGroupRules", { Filters: [{ Name: "group-id", Values: [id] }] }).then((x) => (x.SecurityGroupRules ?? []).filter((y: any) => y.IsEgress).map(ruleFromApi));
        await applyRules(id, true, cur, outb.map((o) => cur.find((c: Rule) => same(c, o)) ?? o));
        nav(`${B}/security-groups/${id}`);
      }}
    >
      <Container header={<Header variant="h2">Basic details</Header>}>
        <SpaceBetween size="m">
          <FormField label="Security group name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="MyWebServerGroup" />
          </FormField>
          <FormField label="Description" data-testid="field-description">
            <Input value={desc} onChange={(e) => setDesc(e.detail.value)} placeholder="Allows SSH access to developers" />
          </FormField>
          <FormField label="VPC">
            <Select selectedOption={vpc} onChange={(e) => setVpc(e.detail.selectedOption)} options={(vs ?? []).map((v: any) => ({ value: v.VpcId, label: withName(v.VpcId, v), description: v.CidrBlock }))} />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Inbound rules</Header>}>
        <RuleEditor rules={inb} onChange={setInb} label="inbound" />
      </Container>
      <Container header={<Header variant="h2">Outbound rules</Header>}>
        <RuleEditor rules={outb} onChange={setOutb} label="outbound" />
      </Container>
    </FormPage>
  );
}

function RulesTab({ groupId, egress, rules, reload }: { groupId: string; egress: boolean; rules: Rule[]; reload: () => void }) {
  const [edit, setEdit] = useState<Rule[] | null>(null);
  const { run, busy } = useRunner();
  const label = egress ? "outbound" : "inbound";
  const errs = edit?.map(ruleError).filter(Boolean) ?? [];
  return (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${rules.length})`}
          actions={
            edit ? (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy === label}
                  disabled={errs.length > 0}
                  data-testid={`save-${label}`}
                  onClick={() => run(label, async () => (await applyRules(groupId, egress, rules, edit), `Saved ${label} rules.`)).then((ok) => ok && (setEdit(null), reload()))}
                >
                  Save rules
                </Button>
              </SpaceBetween>
            ) : (
              <Button onClick={() => setEdit(rules.map((r) => ({ ...r })))} data-testid={`edit-${label}`}>
                Edit {label} rules
              </Button>
            )
          }
        >
          {egress ? "Outbound rules" : "Inbound rules"}
        </Header>
      }
    >
      {edit ? (
        <RuleEditor rules={edit} onChange={setEdit} label={label} />
      ) : (
        <div data-testid={`${label}-rules`}>
        <Table
          variant="embedded"
          items={rules}
          columnDefinitions={[
            { id: "id", header: "Rule ID", cell: (r) => r.id },
            { id: "type", header: "Type", cell: (r) => r.type },
            { id: "proto", header: "Protocol", cell: (r) => (r.protocol === "-1" ? "All" : r.protocol.toUpperCase()) },
            { id: "port", header: "Port range", cell: (r) => (r.protocol === "-1" || Number(r.from) < 0 ? "All" : r.from === r.to ? r.from : `${r.from}-${r.to}`) },
            { id: "src", header: egress ? "Destination" : "Source", cell: (r) => r.source },
            { id: "desc", header: "Description", cell: (r) => r.description || "-" },
          ]}
          empty={<Box color="text-body-secondary">No {label} rules.</Box>}
        />
        </div>
      )}
    </Container>
  );
}

export function SecurityGroupDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const g = useLoader(() => ec2("DescribeSecurityGroups", { GroupIds: [id] }).then((r) => r.SecurityGroups?.[0] ?? null), [id]);
  const rules = useLoader(() => ec2("DescribeSecurityGroupRules", { Filters: [{ Name: "group-id", Values: [id] }] }, true).then((r) => (r.SecurityGroupRules ?? []) as any[]), [id]);
  const reload = () => (g.reload(), rules.reload());
  const inb = (rules.data ?? []).filter((r) => !r.IsEgress).map(ruleFromApi);
  const outb = (rules.data ?? []).filter((r) => r.IsEgress).map(ruleFromApi);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Security Groups", href: `${B}/security-groups` }, { text: id, href: `${B}/security-groups/${id}` })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<Button onClick={() => setDel(true)} data-testid="delete-sg">Delete</Button>}>
          {g.data ? `${id} - ${g.data.GroupName}` : id}
        </Header>
        {g.error ? <ErrorAlert error={g.error} onRetry={reload} /> : null}
        {rules.error ? <ErrorAlert error={rules.error} /> : null}
        {g.data && (
          <Section title="Details">
            <KV
              columns={4}
              items={[
                ["Security group name", g.data.GroupName],
                ["Security group ID", g.data.GroupId],
                ["Description", g.data.Description],
                ["VPC ID", g.data.VpcId],
                ["Owner", g.data.OwnerId],
                ["Inbound rules count", inb.length],
                ["Outbound rules count", outb.length],
              ]}
            />
          </Section>
        )}
        <Tabs
          tabs={[
            { id: "in", label: "Inbound rules", content: <RulesTab groupId={id} egress={false} rules={inb} reload={reload} /> },
            { id: "out", label: "Outbound rules", content: <RulesTab groupId={id} egress rules={outb} reload={reload} /> },
            { id: "tags", label: "Tags", content: <Tags tags={g.data?.Tags} /> },
          ]}
        />
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="Security group"
          names={[id]}
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await ec2("DeleteSecurityGroup", { GroupId: id });
            flash({ type: "success", content: `Deleted ${id}.` });
            nav(`${B}/security-groups`);
          }}
        />
      )}
    </Page>
  );
}
