import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Multiselect from "@cloudscape-design/components/multiselect";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner } from "../kit";
import { Tags } from "../kit/TagsTable";
import { B, S, ec2, instances, keyPairs, nameSpec, nameTag, securityGroups, subnets, vpcs, withName } from "./common";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ids = (sel: any[]) => sel.map((i) => i.InstanceId);
const stateIs = (...st: string[]) => (sel: any[]) => sel.length > 0 && sel.every((i) => st.includes(i.State?.Name));

export function InstanceList() {
  return (
    <ListPage
      s={S}
      title="Instances"
      testId="instances"
      load={instances}
      trackBy="InstanceId"
      multi
      createText="Launch instances"
      createHref={`${B}/instances/launch`}
      crumbs={crumbs(S, { text: "Instances", href: `${B}/instances` })}
      columns={[
        { id: "name", header: "Name", cell: (i) => nameTag(i) || "-", sortingComparator: (a, b) => nameTag(a).localeCompare(nameTag(b)) },
        { id: "id", header: "Instance ID", sortingField: "InstanceId", cell: (i) => <RLink to={`${B}/instances/${i.InstanceId}`} data-testid="instance-link">{i.InstanceId}</RLink> },
        { id: "state", header: "Instance state", cell: (i) => <Cell field="State" value={i.State?.Name} /> },
        { id: "type", header: "Instance type", sortingField: "InstanceType", cell: (i) => i.InstanceType },
        { id: "az", header: "Availability Zone", cell: (i) => i.Placement?.AvailabilityZone ?? "-" },
        { id: "pubip", header: "Public IPv4", cell: (i) => i.PublicIpAddress ?? "-" },
        { id: "privip", header: "Private IPv4", cell: (i) => i.PrivateIpAddress ?? "-" },
        { id: "launch", header: "Launch time", sortingField: "LaunchTime", cell: (i) => fmtDate(i.LaunchTime) },
      ]}
      actions={[
        { id: "start", text: "Start instance", enabled: stateIs("stopped"), run: async (s) => (await ec2("StartInstances", { InstanceIds: ids(s) }), `Starting ${ids(s).join(", ")}.`) },
        { id: "stop", text: "Stop instance", enabled: stateIs("running", "pending"), run: async (s) => (await ec2("StopInstances", { InstanceIds: ids(s) }), `Stopping ${ids(s).join(", ")}.`) },
        { id: "reboot", text: "Reboot instance", enabled: stateIs("running"), run: async (s) => (await ec2("RebootInstances", { InstanceIds: ids(s) }), `Rebooting ${ids(s).join(", ")}.`) },
      ]}
      remove={{
        noun: "Instance",
        name: (i) => i.InstanceId,
        warning: "Terminating an instance deletes it and, by default, its root volume. This can't be undone.",
        run: (i) => ec2("TerminateInstances", { InstanceIds: [i.InstanceId] }),
      }}
    />
  );
}

const COMMON_TYPES = ["t3.nano", "t3.micro", "t3.small", "t3.medium", "t2.micro", "t3a.micro", "t4g.micro", "m5.large", "c5.large", "r5.large"];

export function LaunchInstance() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [image, setImage] = useState<SelectProps.Option | null>(null);
  const [type, setType] = useState<SelectProps.Option>({ value: "t3.micro", label: "t3.micro" });
  const [key, setKey] = useState<SelectProps.Option>({ value: "", label: "Proceed without a key pair" });
  const [vpc, setVpc] = useState<SelectProps.Option | null>(null);
  const [subnet, setSubnet] = useState<SelectProps.Option | null>(null);
  const [sgs, setSgs] = useState<readonly SelectProps.Option[]>([]);
  const [size, setSize] = useState("8");
  const [count, setCount] = useState("1");
  const [userData, setUserData] = useState("");
  const { data } = useLoader(async () => {
    const [imgs, types, kps, v, sn, sg] = await Promise.all([
      ec2("DescribeImages", { Owners: ["amazon", "self"] }).then((r) => r.Images ?? []).catch(() => []),
      ec2("DescribeInstanceTypes", {}, true).then((r) => (r.InstanceTypes ?? []).map((t: any) => t.InstanceType)).catch(() => COMMON_TYPES),
      keyPairs().catch(() => []),
      vpcs().catch(() => []),
      subnets().catch(() => []),
      securityGroups().catch(() => []),
    ]);
    return { imgs, types, kps, v, sn, sg };
  }, []);
  const img = data?.imgs.find((i: any) => i.ImageId === image?.value);
  useEffect(() => {
    if (!data) return;
    if (!image && data.imgs[0]) setImage({ value: data.imgs[0].ImageId, label: data.imgs[0].Name ?? data.imgs[0].ImageId, description: data.imgs[0].ImageId });
    const def = data.v.find((x: any) => x.IsDefault) ?? data.v[0];
    if (!vpc && def) setVpc({ value: def.VpcId, label: withName(def.VpcId, def) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const vpcSubnets = useMemo(() => (data?.sn ?? []).filter((s: any) => s.VpcId === vpc?.value), [data, vpc]);
  const vpcSgs = useMemo(() => (data?.sg ?? []).filter((g: any) => g.VpcId === vpc?.value), [data, vpc]);
  useEffect(() => {
    setSubnet(vpcSubnets[0] ? { value: vpcSubnets[0].SubnetId, label: `${withName(vpcSubnets[0].SubnetId, vpcSubnets[0])} · ${vpcSubnets[0].AvailabilityZone} · ${vpcSubnets[0].CidrBlock}` } : null);
    const d = vpcSgs.find((g: any) => g.GroupName === "default");
    setSgs(d ? [{ value: d.GroupId, label: `${d.GroupName} (${d.GroupId})` }] : []);
  }, [vpcSubnets, vpcSgs]);

  const imageOpts = (data?.imgs ?? []).map((i: any) => ({ value: i.ImageId, label: i.Name ?? i.ImageId, description: `${i.ImageId} · ${i.Architecture ?? ""} · ${i.PlatformDetails ?? ""}` }));
  const typeOpts = [...new Set([...COMMON_TYPES.filter((t) => data?.types.includes(t)), ...(data?.types ?? [])])].map((t: string) => ({ value: t, label: t }));

  return (
    <FormPage
      s={S}
      title="Launch an instance"
      submitText="Launch instance"
      crumbs={crumbs(S, { text: "Instances", href: `${B}/instances` }, { text: "Launch an instance", href: `${B}/instances/launch` })}
      onCancel={() => nav(`${B}/instances`)}
      validate={() => (!image ? "Choose an image (AMI)." : !subnet ? "Choose a subnet." : Number(count) < 1 ? "Number of instances must be at least 1." : null)}
      onSubmit={async () => {
        const p: Record<string, unknown> = {
          ImageId: image!.value,
          InstanceType: type.value,
          MinCount: Number(count),
          MaxCount: Number(count),
          SubnetId: subnet!.value,
          SecurityGroupIds: sgs.map((s) => s.value),
        };
        if (key.value) p.KeyName = key.value;
        if (userData) p.UserData = userData;
        if (name) p.TagSpecifications = nameSpec("instance", name);
        if (img?.RootDeviceName && size) p.BlockDeviceMappings = [{ DeviceName: img.RootDeviceName, Ebs: { VolumeSize: Number(size), VolumeType: "gp3", DeleteOnTermination: true } }];
        const r = await ec2("RunInstances", p);
        const id = r.Instances?.[0]?.InstanceId;
        nav(id && Number(count) === 1 ? `${B}/instances/${id}` : `${B}/instances`);
      }}
    >
      <Container header={<Header variant="h2">Name and tags</Header>}>
        <FormField label="Name" data-testid="field-name">
          <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="e.g. My web server" />
        </FormField>
      </Container>
      <Container header={<Header variant="h2" description="An image (AMI) contains the operating system and software for the instance.">Application and OS image</Header>}>
        <FormField label="Image" data-testid="field-image">
          <Select selectedOption={image} onChange={(e) => setImage(e.detail.selectedOption)} options={imageOpts} filteringType="auto" placeholder="Choose an image" statusType={data ? "finished" : "loading"} />
        </FormField>
      </Container>
      <Container header={<Header variant="h2">Instance type</Header>}>
        <FormField label="Instance type" data-testid="field-type">
          <Select selectedOption={type} onChange={(e) => setType(e.detail.selectedOption)} options={typeOpts} filteringType="auto" virtualScroll />
        </FormField>
      </Container>
      <Container header={<Header variant="h2" description="Used to connect to the instance over SSH.">Key pair (login)</Header>}>
        <FormField label="Key pair name" data-testid="field-key" secondaryControl={<Button formAction="none" onClick={() => nav(`${B}/key-pairs/create`)}>Create new key pair</Button>}>
          <Select
            selectedOption={key}
            onChange={(e) => setKey(e.detail.selectedOption)}
            options={[{ value: "", label: "Proceed without a key pair" }, ...(data?.kps ?? []).map((k: any) => ({ value: k.KeyName, label: k.KeyName, description: k.KeyType }))]}
          />
        </FormField>
      </Container>
      <Container header={<Header variant="h2">Network settings</Header>}>
        <SpaceBetween size="m">
          <FormField label="VPC" data-testid="field-vpc">
            <Select selectedOption={vpc} onChange={(e) => setVpc(e.detail.selectedOption)} options={(data?.v ?? []).map((v: any) => ({ value: v.VpcId, label: withName(v.VpcId, v), description: `${v.CidrBlock}${v.IsDefault ? " · default" : ""}` }))} />
          </FormField>
          <FormField label="Subnet" data-testid="field-subnet">
            <Select
              selectedOption={subnet}
              onChange={(e) => setSubnet(e.detail.selectedOption)}
              options={vpcSubnets.map((s: any) => ({ value: s.SubnetId, label: `${withName(s.SubnetId, s)} · ${s.AvailabilityZone} · ${s.CidrBlock}` }))}
              empty="This VPC has no subnets"
            />
          </FormField>
          <FormField label="Security groups" data-testid="field-sgs">
            <Multiselect selectedOptions={sgs} onChange={(e) => setSgs(e.detail.selectedOptions)} options={vpcSgs.map((g: any) => ({ value: g.GroupId, label: `${g.GroupName} (${g.GroupId})`, description: g.Description }))} placeholder="Choose security groups" />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Configure storage</Header>}>
        <FormField label="Root volume size (GiB, gp3)" description={img?.RootDeviceName ? `Device ${img.RootDeviceName}` : "Uses the image's default when the root device is unknown."}>
          <Input type="number" value={size} onChange={(e) => setSize(e.detail.value)} />
        </FormField>
      </Container>
      <Container header={<Header variant="h2">Advanced details</Header>}>
        <SpaceBetween size="m">
          <FormField label="Number of instances">
            <Input type="number" value={count} onChange={(e) => setCount(e.detail.value)} />
          </FormField>
          <FormField label="User data - optional" description="Script run at first boot (plain text; encoded for you).">
            <Textarea value={userData} onChange={(e) => setUserData(e.detail.value)} rows={4} placeholder={"#!/bin/bash\necho hello"} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

export function InstanceDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const { run, busy } = useRunner();
  const [term, setTerm] = useState(false);
  const { data: i, error, loading, reload } = useLoader(() => ec2("DescribeInstances", { InstanceIds: [id] }).then((r) => r.Reservations?.[0]?.Instances?.[0] ?? null), [id]);
  const console_ = useLoader(() => ec2("GetConsoleOutput", { InstanceId: id, Latest: true }).then((r) => (r.Output ? atob(r.Output) : "")), [id]);
  const st = i?.State?.Name;
  const act = (op: string, verb: string) => run(op, async () => (await ec2(op, { InstanceIds: [id] }), `${verb} ${id}.`)).then(reload);
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Instances", href: `${B}/instances` }, { text: id, href: `${B}/instances/${id}` })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          description={i ? <Cell field="State" value={st} /> : undefined}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
              <ButtonDropdown
                loading={!!busy}
                data-testid="instance-state"
                items={[
                  { id: "StopInstances", text: "Stop instance", disabled: st !== "running" },
                  { id: "StartInstances", text: "Start instance", disabled: st !== "stopped" },
                  { id: "RebootInstances", text: "Reboot instance", disabled: st !== "running" },
                  { id: "terminate", text: "Terminate (delete) instance", disabled: !i || st === "terminated" },
                ]}
                onItemClick={(e) =>
                  e.detail.id === "terminate" ? setTerm(true) : act(e.detail.id, { StopInstances: "Stopping", StartInstances: "Starting", RebootInstances: "Rebooting" }[e.detail.id]!)
                }
              >
                Instance state
              </ButtonDropdown>
            </SpaceBetween>
          }
        >
          {i ? withName(id, i) : id}
        </Header>
        {error ? <ErrorAlert error={error} onRetry={reload} /> : null}
        {!loading && !i && !error ? <Box>Instance not found.</Box> : null}
        {i && (
          <>
            <Section title="Instance summary">
              <KV
                columns={4}
                items={[
                  ["Instance ID", i.InstanceId],
                  ["Instance state", <Cell field="State" value={st} />, "instance-state-value"],
                  ["Instance type", i.InstanceType],
                  ["AMI ID", i.ImageId],
                  ["Public IPv4 address", i.PublicIpAddress],
                  ["Private IPv4 address", i.PrivateIpAddress],
                  ["Public DNS", i.PublicDnsName],
                  ["Private DNS", i.PrivateDnsName],
                  ["VPC ID", i.VpcId && <RLink to={`${B}/vpcs/${i.VpcId}`}>{i.VpcId}</RLink>],
                  ["Subnet ID", i.SubnetId],
                  ["Availability Zone", i.Placement?.AvailabilityZone],
                  ["Key pair", i.KeyName],
                  ["Launch time", fmtDate(i.LaunchTime)],
                  ["Platform", i.PlatformDetails],
                  ["Architecture", i.Architecture],
                  ["IAM role", i.IamInstanceProfile?.Arn],
                ]}
              />
            </Section>
            <Tabs
              tabs={[
                {
                  id: "security",
                  label: "Security",
                  content: (
                    <Table
                      header={<Header variant="h2">Security groups</Header>}
                      items={i.SecurityGroups ?? []}
                      columnDefinitions={[
                        { id: "id", header: "Group ID", cell: (g: any) => <RLink to={`${B}/security-groups/${g.GroupId}`}>{g.GroupId}</RLink> },
                        { id: "n", header: "Name", cell: (g: any) => g.GroupName },
                      ]}
                    />
                  ),
                },
                {
                  id: "networking",
                  label: "Networking",
                  content: (
                    <Table
                      header={<Header variant="h2">Network interfaces</Header>}
                      items={i.NetworkInterfaces ?? []}
                      columnDefinitions={[
                        { id: "id", header: "Interface ID", cell: (n: any) => n.NetworkInterfaceId },
                        { id: "ip", header: "Private IP", cell: (n: any) => n.PrivateIpAddress },
                        { id: "pub", header: "Public IP", cell: (n: any) => n.Association?.PublicIp ?? "-" },
                        { id: "sn", header: "Subnet", cell: (n: any) => n.SubnetId },
                        { id: "mac", header: "MAC", cell: (n: any) => n.MacAddress },
                      ]}
                    />
                  ),
                },
                {
                  id: "storage",
                  label: "Storage",
                  content: (
                    <Table
                      header={<Header variant="h2" description={`Root device: ${i.RootDeviceName ?? "-"}`}>Block devices</Header>}
                      items={i.BlockDeviceMappings ?? []}
                      columnDefinitions={[
                        { id: "v", header: "Volume ID", cell: (b: any) => b.Ebs?.VolumeId },
                        { id: "d", header: "Device name", cell: (b: any) => b.DeviceName },
                        { id: "s", header: "Attachment status", cell: (b: any) => b.Ebs?.Status },
                        { id: "t", header: "Delete on termination", cell: (b: any) => String(b.Ebs?.DeleteOnTermination ?? "-") },
                      ]}
                    />
                  ),
                },
                { id: "tags", label: "Tags", content: <Tags tags={i.Tags} /> },
                {
                  id: "console",
                  label: "Console output",
                  content: (
                    <Section title="System log" actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={console_.reload} />}>
                      {console_.error ? <ErrorAlert error={console_.error} /> : <pre className="cd-pre">{console_.data || (console_.loading ? "Loading…" : "No output yet.")}</pre>}
                    </Section>
                  ),
                },
              ]}
            />
          </>
        )}
      </SpaceBetween>
      {term && (
        <DeleteModal
          visible
          verb="Terminate"
          noun="Instance"
          names={[id]}
          warning="The instance and (by default) its root volume are deleted. This can't be undone."
          onCancel={() => setTerm(false)}
          onConfirm={async () => {
            await ec2("TerminateInstances", { InstanceIds: [id] });
            flash({ type: "success", content: `Terminating ${id}.` });
            setTerm(false);
            nav(`${B}/instances`);
          }}
        />
      )}
    </Page>
  );
}
