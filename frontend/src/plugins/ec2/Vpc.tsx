import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { FormPage, KV, ListPage, Page, Section, crumbs, useRunner } from "../kit";
import { Tags } from "../kit/TagsTable";
import { B, S, ec2, nameSpec, nameTag, subnets, vpcs, withName } from "./common";

/* eslint-disable @typescript-eslint/no-explicit-any */
const cidrOk = (c: string) => /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.test(c) && c.split("/")[0].split(".").every((o) => Number(o) <= 255) && Number(c.split("/")[1]) <= 32;
const igws = (): Promise<any[]> => ec2("DescribeInternetGateways", {}, true).then((r) => r.InternetGateways ?? []);
const rtbs = (): Promise<any[]> => ec2("DescribeRouteTables", {}, true).then((r) => r.RouteTables ?? []);

function useVpcOptions() {
  const { data } = useLoader(() => vpcs().catch(() => []), []);
  return { vpcList: data ?? [], options: (data ?? []).map((v: any) => ({ value: v.VpcId, label: withName(v.VpcId, v), description: `${v.CidrBlock}${v.IsDefault ? " · default" : ""}` })) };
}

/* ---------------- VPCs ---------------- */
export function VpcList() {
  return (
    <ListPage
      s={S}
      title="Your VPCs"
      testId="vpcs"
      load={vpcs}
      trackBy="VpcId"
      createText="Create VPC"
      createHref={`${B}/vpcs/create`}
      crumbs={crumbs(S, { text: "Your VPCs", href: `${B}/vpcs` })}
      columns={[
        { id: "name", header: "Name", cell: (v) => nameTag(v) || "-" },
        { id: "id", header: "VPC ID", sortingField: "VpcId", cell: (v) => <RLink to={`${B}/vpcs/${v.VpcId}`} data-testid="vpc-link">{v.VpcId}</RLink> },
        { id: "state", header: "State", cell: (v) => <Cell field="State" value={v.State} /> },
        { id: "cidr", header: "IPv4 CIDR", cell: (v) => v.CidrBlock },
        { id: "default", header: "Default VPC", cell: (v) => (v.IsDefault ? "Yes" : "No") },
        { id: "dhcp", header: "DHCP option set", cell: (v) => v.DhcpOptionsId ?? "-" },
        { id: "tenancy", header: "Tenancy", cell: (v) => v.InstanceTenancy },
      ]}
      remove={{ noun: "VPC", name: (v) => v.VpcId, warning: "Delete the VPC's subnets, gateways and non-default security groups first.", run: (v) => ec2("DeleteVpc", { VpcId: v.VpcId }) }}
    />
  );
}

export function CreateVpc() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [cidr, setCidr] = useState("10.0.0.0/16");
  const [tenancy, setTenancy] = useState("default");
  return (
    <FormPage
      s={S}
      title="Create VPC"
      submitText="Create VPC"
      crumbs={crumbs(S, { text: "Your VPCs", href: `${B}/vpcs` }, { text: "Create VPC", href: `${B}/vpcs/create` })}
      onCancel={() => nav(`${B}/vpcs`)}
      validate={() => (!cidrOk(cidr) ? "Enter an IPv4 CIDR block such as 10.0.0.0/16." : Number(cidr.split("/")[1]) < 16 || Number(cidr.split("/")[1]) > 28 ? "The block size must be between /16 and /28." : null)}
      onSubmit={async () => {
        const r = await ec2("CreateVpc", { CidrBlock: cidr, InstanceTenancy: tenancy, TagSpecifications: nameSpec("vpc", name) });
        nav(`${B}/vpcs/${r.Vpc.VpcId}`);
      }}
    >
      <Container header={<Header variant="h2">VPC settings</Header>}>
        <SpaceBetween size="m">
          <FormField label="Name tag - optional" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="my-vpc" />
          </FormField>
          <FormField label="IPv4 CIDR" constraintText="Block size between /16 and /28." data-testid="field-cidr">
            <Input value={cidr} onChange={(e) => setCidr(e.detail.value.trim())} />
          </FormField>
          <FormField label="Tenancy">
            <Select selectedOption={{ value: tenancy, label: tenancy === "default" ? "Default" : "Dedicated" }} onChange={(e) => setTenancy(e.detail.selectedOption.value!)} options={[{ value: "default", label: "Default" }, { value: "dedicated", label: "Dedicated" }]} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

export function VpcDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const { data, error, reload } = useLoader(async () => {
    const [v, sn, rt, gw, sg] = await Promise.all([
      ec2("DescribeVpcs", { VpcIds: [id] }).then((r) => r.Vpcs?.[0]),
      ec2("DescribeSubnets", { Filters: [{ Name: "vpc-id", Values: [id] }] }, true).then((r) => r.Subnets ?? []),
      ec2("DescribeRouteTables", { Filters: [{ Name: "vpc-id", Values: [id] }] }, true).then((r) => r.RouteTables ?? []),
      ec2("DescribeInternetGateways", { Filters: [{ Name: "attachment.vpc-id", Values: [id] }] }).then((r) => r.InternetGateways ?? []),
      ec2("DescribeSecurityGroups", { Filters: [{ Name: "vpc-id", Values: [id] }] }, true).then((r) => r.SecurityGroups ?? []),
    ]);
    return { v, sn, rt, gw, sg };
  }, [id]);
  const v = data?.v;
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Your VPCs", href: `${B}/vpcs` }, { text: id, href: `${B}/vpcs/${id}` })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<Button onClick={() => setDel(true)} disabled={v?.IsDefault} data-testid="delete-vpc">Delete VPC</Button>}>
          {v ? withName(id, v) : id}
        </Header>
        {error ? <ErrorAlert error={error} onRetry={reload} /> : null}
        {v && (
          <Section title="Details">
            <KV
              columns={4}
              items={[
                ["VPC ID", v.VpcId],
                ["State", <Cell field="State" value={v.State} />],
                ["IPv4 CIDR", v.CidrBlock],
                ["Default VPC", v.IsDefault ? "Yes" : "No"],
                ["Tenancy", v.InstanceTenancy],
                ["DHCP option set", v.DhcpOptionsId],
                ["Main route table", data?.rt.find((r: any) => r.Associations?.some((a: any) => a.Main))?.RouteTableId],
                ["Owner ID", v.OwnerId],
              ]}
            />
          </Section>
        )}
        <Tabs
          tabs={[
            {
              id: "subnets",
              label: `Subnets (${data?.sn.length ?? 0})`,
              content: (
                <Table
                  items={data?.sn ?? []}
                  columnDefinitions={[
                    { id: "id", header: "Subnet ID", cell: (s: any) => withName(s.SubnetId, s) },
                    { id: "cidr", header: "IPv4 CIDR", cell: (s: any) => s.CidrBlock },
                    { id: "az", header: "Availability Zone", cell: (s: any) => s.AvailabilityZone },
                    { id: "ips", header: "Available IPv4 addresses", cell: (s: any) => s.AvailableIpAddressCount },
                  ]}
                  empty={<Box color="text-body-secondary">No subnets.</Box>}
                />
              ),
            },
            {
              id: "rt",
              label: `Route tables (${data?.rt.length ?? 0})`,
              content: (
                <Table
                  items={data?.rt ?? []}
                  columnDefinitions={[
                    { id: "id", header: "Route table ID", cell: (r: any) => <RLink to={`${B}/route-tables/${r.RouteTableId}`}>{withName(r.RouteTableId, r)}</RLink> },
                    { id: "main", header: "Main", cell: (r: any) => (r.Associations?.some((a: any) => a.Main) ? "Yes" : "No") },
                    { id: "routes", header: "Routes", cell: (r: any) => (r.Routes ?? []).length },
                  ]}
                />
              ),
            },
            {
              id: "gw",
              label: "Internet gateways",
              content: (
                <Table items={data?.gw ?? []} columnDefinitions={[{ id: "id", header: "Internet gateway ID", cell: (g: any) => withName(g.InternetGatewayId, g) }]} empty={<Box color="text-body-secondary">No internet gateway attached.</Box>} />
              ),
            },
            {
              id: "sg",
              label: "Security groups",
              content: (
                <Table
                  items={data?.sg ?? []}
                  columnDefinitions={[
                    { id: "id", header: "Group ID", cell: (g: any) => <RLink to={`${B}/security-groups/${g.GroupId}`}>{g.GroupId}</RLink> },
                    { id: "n", header: "Name", cell: (g: any) => g.GroupName },
                  ]}
                />
              ),
            },
            { id: "tags", label: "Tags", content: <Tags tags={v?.Tags} /> },
          ]}
        />
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="VPC"
          names={[id]}
          warning="Subnets, attached gateways and non-default security groups must be deleted first."
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await ec2("DeleteVpc", { VpcId: id });
            flash({ type: "success", content: `Deleted ${id}.` });
            nav(`${B}/vpcs`);
          }}
        />
      )}
    </Page>
  );
}

/* ---------------- Subnets ---------------- */
export function SubnetList() {
  return (
    <ListPage
      s={S}
      title="Subnets"
      testId="subnets"
      load={subnets}
      trackBy="SubnetId"
      createText="Create subnet"
      createHref={`${B}/subnets/create`}
      crumbs={crumbs(S, { text: "Subnets", href: `${B}/subnets` })}
      columns={[
        { id: "name", header: "Name", cell: (s) => nameTag(s) || "-" },
        { id: "id", header: "Subnet ID", sortingField: "SubnetId", cell: (s) => s.SubnetId },
        { id: "state", header: "State", cell: (s) => <Cell field="State" value={s.State} /> },
        { id: "vpc", header: "VPC", cell: (s) => <RLink to={`${B}/vpcs/${s.VpcId}`}>{s.VpcId}</RLink> },
        { id: "cidr", header: "IPv4 CIDR", sortingField: "CidrBlock", cell: (s) => s.CidrBlock },
        { id: "az", header: "Availability Zone", sortingField: "AvailabilityZone", cell: (s) => s.AvailabilityZone },
        { id: "ips", header: "Available IPv4 addresses", cell: (s) => s.AvailableIpAddressCount },
        { id: "def", header: "Default subnet", cell: (s) => (s.DefaultForAz ? "Yes" : "No") },
      ]}
      remove={{ noun: "Subnet", name: (s) => s.SubnetId, run: (s) => ec2("DeleteSubnet", { SubnetId: s.SubnetId }) }}
    />
  );
}

export function CreateSubnet() {
  const nav = useNavigate();
  const { vpcList, options } = useVpcOptions();
  const [vpc, setVpc] = useState<SelectProps.Option | null>(null);
  const [name, setName] = useState("");
  const [cidr, setCidr] = useState("");
  const [az, setAz] = useState<SelectProps.Option>({ value: "", label: "No preference" });
  const { data: azs } = useLoader(() => ec2("DescribeAvailabilityZones").then((r) => (r.AvailabilityZones ?? []).map((z: any) => z.ZoneName as string)), []);
  useEffect(() => {
    const d = vpcList.find((v: any) => !v.IsDefault) ?? vpcList[0];
    if (d && !vpc) setVpc({ value: d.VpcId, label: withName(d.VpcId, d) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vpcList]);
  const vcidr = vpcList.find((v: any) => v.VpcId === vpc?.value)?.CidrBlock;
  return (
    <FormPage
      s={S}
      title="Create subnet"
      submitText="Create subnet"
      crumbs={crumbs(S, { text: "Subnets", href: `${B}/subnets` }, { text: "Create subnet", href: `${B}/subnets/create` })}
      onCancel={() => nav(`${B}/subnets`)}
      validate={() => (!vpc ? "Choose a VPC." : !cidrOk(cidr) ? `Enter an IPv4 CIDR block inside the VPC's range${vcidr ? ` (${vcidr})` : ""}, e.g. a /24.` : null)}
      onSubmit={async () => {
        const p: Record<string, unknown> = { VpcId: vpc!.value, CidrBlock: cidr, TagSpecifications: nameSpec("subnet", name) };
        if (az.value) p.AvailabilityZone = az.value;
        await ec2("CreateSubnet", p);
        nav(`${B}/subnets`);
      }}
    >
      <Container header={<Header variant="h2">Subnet settings</Header>}>
        <SpaceBetween size="m">
          <FormField label="VPC ID" description={vcidr ? `VPC CIDR: ${vcidr}` : undefined}>
            <Select selectedOption={vpc} onChange={(e) => setVpc(e.detail.selectedOption)} options={options} />
          </FormField>
          <FormField label="Subnet name - optional">
            <Input value={name} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          <FormField label="Availability Zone">
            <Select selectedOption={az} onChange={(e) => setAz(e.detail.selectedOption)} options={[{ value: "", label: "No preference" }, ...(azs ?? []).map((z: string) => ({ value: z, label: z }))]} />
          </FormField>
          <FormField label="IPv4 subnet CIDR block" data-testid="field-cidr">
            <Input value={cidr} onChange={(e) => setCidr(e.detail.value.trim())} placeholder={vcidr ? vcidr.replace(/\.\d+\.\d+\/\d+$/, ".1.0/24") : "10.0.1.0/24"} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

/* ---------------- Internet gateways ---------------- */
function VpcPicker({ title, onCancel, onPick }: { title: string; onCancel: () => void; onPick: (vpcId: string) => Promise<void> }) {
  const { options } = useVpcOptions();
  const [sel, setSel] = useState<SelectProps.Option | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal
      visible
      header={title}
      onDismiss={onCancel}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onCancel}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!sel} data-testid="pick-confirm" onClick={() => onPick(sel!.value!).catch((e) => setErr(e.message))}>
              {title.split(" ")[0]}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <FormField label="VPC" errorText={err}>
        <Select selectedOption={sel} onChange={(e) => setSel(e.detail.selectedOption)} options={options} data-testid="pick-vpc" />
      </FormField>
    </Modal>
  );
}

export function InternetGatewayList() {
  const [attach, setAttach] = useState<any | null>(null);
  const [key, setKey] = useState(0);
  const { run, busy } = useRunner();
  return (
    <>
      <ListPage
        key={key}
        s={S}
        title="Internet gateways"
        testId="igws"
        load={igws}
        trackBy="InternetGatewayId"
        crumbs={crumbs(S, { text: "Internet gateways", href: `${B}/internet-gateways` })}
        columns={[
          { id: "name", header: "Name", cell: (g) => nameTag(g) || "-" },
          { id: "id", header: "Internet gateway ID", sortingField: "InternetGatewayId", cell: (g) => g.InternetGatewayId },
          { id: "state", header: "State", cell: (g) => <Cell field="State" value={g.Attachments?.length ? "attached" : "detached"} /> },
          { id: "vpc", header: "VPC ID", cell: (g) => g.Attachments?.[0]?.VpcId ?? "-" },
        ]}
        buttons={
          <Button
            loading={busy === "c"}
            data-testid="create-igw"
            onClick={() => run("c", async () => `Created ${(await ec2("CreateInternetGateway")).InternetGateway.InternetGatewayId}.`).then(() => setKey((k) => k + 1))}
          >
            Create internet gateway
          </Button>
        }
        actions={[
          { id: "attach", text: "Attach to VPC", enabled: (s) => s.length === 1 && !s[0].Attachments?.length, run: (s) => setAttach(s[0]) },
          {
            id: "detach",
            text: "Detach from VPC",
            enabled: (s) => s.length === 1 && !!s[0].Attachments?.length,
            run: async (s) => (await ec2("DetachInternetGateway", { InternetGatewayId: s[0].InternetGatewayId, VpcId: s[0].Attachments[0].VpcId }), `Detached ${s[0].InternetGatewayId}.`),
          },
        ]}
        remove={{ noun: "Internet gateway", name: (g) => g.InternetGatewayId, warning: "Detach it from its VPC first.", run: (g) => ec2("DeleteInternetGateway", { InternetGatewayId: g.InternetGatewayId }) }}
      />
      {attach && (
        <VpcPicker
          title="Attach to VPC"
          onCancel={() => setAttach(null)}
          onPick={async (vpcId) => {
            await ec2("AttachInternetGateway", { InternetGatewayId: attach.InternetGatewayId, VpcId: vpcId });
            setAttach(null);
            setKey((k) => k + 1);
          }}
        />
      )}
    </>
  );
}

/* ---------------- NAT gateways ---------------- */
export function NatGatewayList() {
  return (
    <ListPage
      s={S}
      title="NAT gateways"
      testId="nats"
      load={() => ec2("DescribeNatGateways", {}, true).then((r) => r.NatGateways ?? [])}
      trackBy="NatGatewayId"
      createText="Create NAT gateway"
      createHref={`${B}/nat-gateways/create`}
      crumbs={crumbs(S, { text: "NAT gateways", href: `${B}/nat-gateways` })}
      columns={[
        { id: "name", header: "Name", cell: (n) => nameTag(n) || "-" },
        { id: "id", header: "NAT gateway ID", cell: (n) => n.NatGatewayId },
        { id: "type", header: "Connectivity type", cell: (n) => n.ConnectivityType },
        { id: "state", header: "State", cell: (n) => <Cell field="State" value={n.State} /> },
        { id: "ip", header: "Primary public IPv4", cell: (n) => n.NatGatewayAddresses?.[0]?.PublicIp ?? "-" },
        { id: "vpc", header: "VPC", cell: (n) => n.VpcId },
        { id: "subnet", header: "Subnet", cell: (n) => n.SubnetId },
      ]}
      remove={{ noun: "NAT gateway", name: (n) => n.NatGatewayId, run: (n) => ec2("DeleteNatGateway", { NatGatewayId: n.NatGatewayId }) }}
    />
  );
}

export function CreateNatGateway() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [subnet, setSubnet] = useState<SelectProps.Option | null>(null);
  const [type, setType] = useState("public");
  const [eip, setEip] = useState<SelectProps.Option | null>(null);
  const { data } = useLoader(async () => ({
    sn: await subnets().catch(() => []),
    eips: await ec2("DescribeAddresses").then((r) => (r.Addresses ?? []).filter((a: any) => !a.AssociationId)).catch(() => []),
  }), []);
  const { run, busy } = useRunner();
  return (
    <FormPage
      s={S}
      title="Create NAT gateway"
      submitText="Create NAT gateway"
      crumbs={crumbs(S, { text: "NAT gateways", href: `${B}/nat-gateways` }, { text: "Create", href: `${B}/nat-gateways/create` })}
      onCancel={() => nav(`${B}/nat-gateways`)}
      validate={() => (!subnet ? "Choose a subnet." : type === "public" && !eip ? "A public NAT gateway needs an Elastic IP. Allocate one." : null)}
      onSubmit={async () => {
        const p: Record<string, unknown> = { SubnetId: subnet!.value, ConnectivityType: type, TagSpecifications: nameSpec("natgateway", name) };
        if (type === "public") p.AllocationId = eip!.value;
        await ec2("CreateNatGateway", p);
        nav(`${B}/nat-gateways`);
      }}
    >
      <Container header={<Header variant="h2">NAT gateway settings</Header>}>
        <SpaceBetween size="m">
          <FormField label="Name - optional">
            <Input value={name} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          <FormField label="Subnet">
            <Select selectedOption={subnet} onChange={(e) => setSubnet(e.detail.selectedOption)} options={(data?.sn ?? []).map((s: any) => ({ value: s.SubnetId, label: withName(s.SubnetId, s), description: `${s.VpcId} · ${s.AvailabilityZone} · ${s.CidrBlock}` }))} filteringType="auto" />
          </FormField>
          <FormField label="Connectivity type">
            <Select selectedOption={{ value: type, label: type === "public" ? "Public" : "Private" }} onChange={(e) => setType(e.detail.selectedOption.value!)} options={[{ value: "public", label: "Public" }, { value: "private", label: "Private" }]} />
          </FormField>
          {type === "public" && (
            <FormField
              label="Elastic IP allocation ID"
              secondaryControl={
                <Button formAction="none" loading={busy === "a"} onClick={() => run("a", async () => {
                  const a = await ec2("AllocateAddress", { Domain: "vpc" });
                  setEip({ value: a.AllocationId, label: `${a.PublicIp} (${a.AllocationId})` });
                  return `Allocated ${a.PublicIp}.`;
                })}>
                  Allocate Elastic IP
                </Button>
              }
            >
              <Select selectedOption={eip} onChange={(e) => setEip(e.detail.selectedOption)} options={(data?.eips ?? []).map((a: any) => ({ value: a.AllocationId, label: `${a.PublicIp} (${a.AllocationId})` }))} empty="No unassociated Elastic IPs" />
            </FormField>
          )}
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

/* ---------------- Route tables ---------------- */
export function RouteTableList() {
  const [create, setCreate] = useState(false);
  const nav = useNavigate();
  return (
    <>
      <ListPage
        s={S}
        title="Route tables"
        testId="rtbs"
        load={rtbs}
        trackBy="RouteTableId"
        crumbs={crumbs(S, { text: "Route tables", href: `${B}/route-tables` })}
        buttons={<Button onClick={() => setCreate(true)} data-testid="create-rtb">Create route table</Button>}
        columns={[
          { id: "name", header: "Name", cell: (r) => nameTag(r) || "-" },
          { id: "id", header: "Route table ID", cell: (r) => <RLink to={`${B}/route-tables/${r.RouteTableId}`} data-testid="rtb-link">{r.RouteTableId}</RLink> },
          { id: "assoc", header: "Explicit subnet associations", cell: (r) => (r.Associations ?? []).filter((a: any) => a.SubnetId).length },
          { id: "main", header: "Main", cell: (r) => (r.Associations?.some((a: any) => a.Main) ? "Yes" : "No") },
          { id: "vpc", header: "VPC", cell: (r) => r.VpcId },
        ]}
        remove={{ noun: "Route table", name: (r) => r.RouteTableId, warning: "Disassociate its subnets first. The main route table can't be deleted.", run: (r) => ec2("DeleteRouteTable", { RouteTableId: r.RouteTableId }) }}
      />
      {create && (
        <VpcPicker
          title="Create route table"
          onCancel={() => setCreate(false)}
          onPick={async (vpcId) => {
            const r = await ec2("CreateRouteTable", { VpcId: vpcId });
            nav(`${B}/route-tables/${r.RouteTable.RouteTableId}`);
          }}
        />
      )}
    </>
  );
}

const target = (r: any) => r.GatewayId ?? r.NatGatewayId ?? r.InstanceId ?? r.NetworkInterfaceId ?? r.VpcPeeringConnectionId ?? r.TransitGatewayId ?? "-";
function targetParam(t: string): Record<string, string> {
  if (t.startsWith("nat-")) return { NatGatewayId: t };
  if (t.startsWith("i-")) return { InstanceId: t };
  if (t.startsWith("eni-")) return { NetworkInterfaceId: t };
  if (t.startsWith("pcx-")) return { VpcPeeringConnectionId: t };
  if (t.startsWith("tgw-")) return { TransitGatewayId: t };
  return { GatewayId: t };
}

export function RouteTableDetail() {
  const { id = "" } = useParams();
  const { run, busy } = useRunner();
  const [dest, setDest] = useState("0.0.0.0/0");
  const [tgt, setTgt] = useState<SelectProps.Option | null>(null);
  const [assoc, setAssoc] = useState<SelectProps.Option | null>(null);
  const { data, error, reload } = useLoader(async () => {
    const rt = await ec2("DescribeRouteTables", { RouteTableIds: [id] }).then((r) => r.RouteTables?.[0]);
    const [gw, nat, sn] = await Promise.all([
      ec2("DescribeInternetGateways", { Filters: [{ Name: "attachment.vpc-id", Values: [rt.VpcId] }] }).then((r) => r.InternetGateways ?? []).catch(() => []),
      ec2("DescribeNatGateways", { Filter: [{ Name: "vpc-id", Values: [rt.VpcId] }] }).then((r) => r.NatGateways ?? []).catch(() => []),
      ec2("DescribeSubnets", { Filters: [{ Name: "vpc-id", Values: [rt.VpcId] }] }, true).then((r) => r.Subnets ?? []).catch(() => []),
    ]);
    return { rt, gw, nat, sn };
  }, [id]);
  const rt = data?.rt;
  const targets = [...(data?.gw ?? []).map((g: any) => ({ value: g.InternetGatewayId, label: `Internet gateway ${g.InternetGatewayId}` })), ...(data?.nat ?? []).map((n: any) => ({ value: n.NatGatewayId, label: `NAT gateway ${n.NatGatewayId}` }))];
  const associated = new Set((rt?.Associations ?? []).map((a: any) => a.SubnetId).filter(Boolean));
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Route tables", href: `${B}/route-tables` }, { text: id, href: `${B}/route-tables/${id}` })}>
      <SpaceBetween size="l">
        <Header variant="h1">{rt ? withName(id, rt) : id}</Header>
        {error ? <ErrorAlert error={error} onRetry={reload} /> : null}
        {rt && (
          <>
            <Section title="Details">
              <KV columns={4} items={[["Route table ID", rt.RouteTableId], ["Main", rt.Associations?.some((a: any) => a.Main) ? "Yes" : "No"], ["VPC", rt.VpcId], ["Owner ID", rt.OwnerId]]} />
            </Section>
            <Tabs
              tabs={[
                {
                  id: "routes",
                  label: "Routes",
                  content: (
                    <div data-testid="routes-table">
                    <Table
                      header={
                        <Header variant="h2" counter={`(${rt.Routes?.length ?? 0})`}>
                          Routes
                        </Header>
                      }
                      items={rt.Routes ?? []}
                      columnDefinitions={[
                        { id: "d", header: "Destination", cell: (r: any) => r.DestinationCidrBlock ?? r.DestinationIpv6CidrBlock ?? r.DestinationPrefixListId },
                        { id: "t", header: "Target", cell: (r: any) => target(r) },
                        { id: "s", header: "Status", cell: (r: any) => <Cell field="State" value={r.State} /> },
                        {
                          id: "x",
                          header: "",
                          cell: (r: any) =>
                            r.GatewayId === "local" || !r.DestinationCidrBlock ? null : (
                              <Button variant="inline-link" onClick={() => run("del", async () => (await ec2("DeleteRoute", { RouteTableId: id, DestinationCidrBlock: r.DestinationCidrBlock }), `Removed route ${r.DestinationCidrBlock}.`)).then(reload)}>
                                Remove
                              </Button>
                            ),
                        },
                      ]}
                      footer={
                        <SpaceBetween direction="horizontal" size="xs" alignItems="end">
                          <FormField label="Destination">
                            <Input value={dest} onChange={(e) => setDest(e.detail.value.trim())} />
                          </FormField>
                          <FormField label="Target">
                            <Select selectedOption={tgt} onChange={(e) => setTgt(e.detail.selectedOption)} options={targets} placeholder="Choose a gateway" empty="Attach an internet or NAT gateway to this VPC first" data-testid="route-target" />
                          </FormField>
                          <Button disabled={!tgt || !cidrOk(dest)} loading={busy === "add"} data-testid="add-route" onClick={() => run("add", async () => (await ec2("CreateRoute", { RouteTableId: id, DestinationCidrBlock: dest, ...targetParam(tgt!.value!) }), `Added route ${dest}.`)).then(reload)}>
                            Add route
                          </Button>
                        </SpaceBetween>
                      }
                    />
                    </div>
                  ),
                },
                {
                  id: "assoc",
                  label: "Subnet associations",
                  content: (
                    <Table
                      header={<Header variant="h2">Explicit subnet associations</Header>}
                      items={(rt.Associations ?? []).filter((a: any) => a.SubnetId)}
                      columnDefinitions={[
                        { id: "s", header: "Subnet ID", cell: (a: any) => a.SubnetId },
                        { id: "i", header: "Association ID", cell: (a: any) => a.RouteTableAssociationId },
                        {
                          id: "x",
                          header: "",
                          cell: (a: any) => (
                            <Button variant="inline-link" onClick={() => run("dis", async () => (await ec2("DisassociateRouteTable", { AssociationId: a.RouteTableAssociationId }), `Disassociated ${a.SubnetId}.`)).then(reload)}>
                              Disassociate
                            </Button>
                          ),
                        },
                      ]}
                      empty={<Box color="text-body-secondary">No explicit associations; subnets without one use the main route table.</Box>}
                      footer={
                        <SpaceBetween direction="horizontal" size="xs" alignItems="end">
                          <FormField label="Subnet">
                            <Select selectedOption={assoc} onChange={(e) => setAssoc(e.detail.selectedOption)} options={(data?.sn ?? []).filter((s: any) => !associated.has(s.SubnetId)).map((s: any) => ({ value: s.SubnetId, label: withName(s.SubnetId, s), description: s.CidrBlock }))} placeholder="Choose a subnet" />
                          </FormField>
                          <Button disabled={!assoc} loading={busy === "as"} onClick={() => run("as", async () => (await ec2("AssociateRouteTable", { RouteTableId: id, SubnetId: assoc!.value }), `Associated ${assoc!.value}.`)).then(() => (setAssoc(null), reload()))}>
                            Associate
                          </Button>
                        </SpaceBetween>
                      }
                    />
                  ),
                },
                { id: "tags", label: "Tags", content: <Tags tags={rt.Tags} /> },
              ]}
            />
          </>
        )}
      </SpaceBetween>
    </Page>
  );
}
