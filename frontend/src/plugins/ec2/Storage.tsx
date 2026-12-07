import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { Cell } from "../../components/Status";
import { useLoader } from "../../generic/hooks";
import { FormPage, ListPage, crumbs, fmtDate, useRunner } from "../kit";
import { B, S, ec2, instances, nameSpec, nameTag, withName } from "./common";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Pick an instance (and device name) — used for volume attach and Elastic IP associate. */
function InstancePicker({ title, withDevice, onCancel, onPick }: { title: string; withDevice?: boolean; onCancel: () => void; onPick: (id: string, device: string) => Promise<void> }) {
  const { data } = useLoader(() => instances().then((x) => x.filter((i) => ["running", "stopped", "pending"].includes(i.State?.Name))), []);
  const [sel, setSel] = useState<SelectProps.Option | null>(null);
  const [dev, setDev] = useState("/dev/sdf");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
            <Button
              variant="primary"
              disabled={!sel}
              loading={busy}
              data-testid="pick-confirm"
              onClick={async () => {
                setBusy(true);
                try {
                  await onPick(sel!.value!, dev);
                } catch (e) {
                  setErr((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              {title.split(" ")[0]}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Instance" errorText={err}>
          <Select selectedOption={sel} onChange={(e) => setSel(e.detail.selectedOption)} options={(data ?? []).map((i) => ({ value: i.InstanceId, label: withName(i.InstanceId, i), description: `${i.State?.Name} · ${i.Placement?.AvailabilityZone}` }))} statusType={data ? "finished" : "loading"} empty="No instances" data-testid="pick-instance" />
        </FormField>
        {withDevice && (
          <FormField label="Device name">
            <Input value={dev} onChange={(e) => setDev(e.detail.value)} />
          </FormField>
        )}
      </SpaceBetween>
    </Modal>
  );
}

export function VolumeList() {
  const [attach, setAttach] = useState<any | null>(null);
  const [key, setKey] = useState(0);
  return (
    <>
      <ListPage
        key={key}
        s={S}
        title="Volumes"
        testId="volumes"
        load={() => ec2("DescribeVolumes", {}, true).then((r) => r.Volumes ?? [])}
        trackBy="VolumeId"
        createText="Create volume"
        createHref={`${B}/volumes/create`}
        crumbs={crumbs(S, { text: "Volumes", href: `${B}/volumes` })}
        columns={[
          { id: "name", header: "Name", cell: (v) => nameTag(v) || "-" },
          { id: "id", header: "Volume ID", sortingField: "VolumeId", cell: (v) => v.VolumeId },
          { id: "type", header: "Type", cell: (v) => v.VolumeType },
          { id: "size", header: "Size", sortingField: "Size", cell: (v) => `${v.Size} GiB` },
          { id: "state", header: "Volume state", cell: (v) => <Cell field="State" value={v.State} /> },
          { id: "az", header: "Availability Zone", cell: (v) => v.AvailabilityZone },
          { id: "att", header: "Attached resources", cell: (v) => (v.Attachments ?? []).map((a: any) => `${a.InstanceId} (${a.Device})`).join(", ") || "-" },
          { id: "created", header: "Created", cell: (v) => fmtDate(v.CreateTime) },
        ]}
        actions={[
          { id: "attach", text: "Attach volume", enabled: (s) => s.length === 1 && s[0].State === "available", run: (s) => setAttach(s[0]) },
          { id: "detach", text: "Detach volume", enabled: (s) => s.length === 1 && s[0].State === "in-use", run: async (s) => (await ec2("DetachVolume", { VolumeId: s[0].VolumeId }), `Detaching ${s[0].VolumeId}.`) },
        ]}
        remove={{ noun: "Volume", name: (v) => v.VolumeId, run: (v) => ec2("DeleteVolume", { VolumeId: v.VolumeId }) }}
      />
      {attach && (
        <InstancePicker
          title="Attach volume"
          withDevice
          onCancel={() => setAttach(null)}
          onPick={async (id, dev) => {
            await ec2("AttachVolume", { VolumeId: attach.VolumeId, InstanceId: id, Device: dev });
            setAttach(null);
            setKey((k) => k + 1);
          }}
        />
      )}
    </>
  );
}

export function CreateVolume() {
  const nav = useNavigate();
  const [type, setType] = useState("gp3");
  const [size, setSize] = useState("8");
  const [az, setAz] = useState<SelectProps.Option | null>(null);
  const [name, setName] = useState("");
  const { data: azs } = useLoader(() => ec2("DescribeAvailabilityZones").then((r) => (r.AvailabilityZones ?? []).map((z: any) => z.ZoneName as string)), []);
  useEffect(() => {
    if (azs?.[0] && !az) setAz({ value: azs[0], label: azs[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [azs]);
  return (
    <FormPage
      s={S}
      title="Create volume"
      submitText="Create volume"
      crumbs={crumbs(S, { text: "Volumes", href: `${B}/volumes` }, { text: "Create", href: `${B}/volumes/create` })}
      onCancel={() => nav(`${B}/volumes`)}
      validate={() => (!(Number(size) >= 1) ? "Size must be at least 1 GiB." : !az ? "Choose an Availability Zone." : null)}
      onSubmit={async () => {
        await ec2("CreateVolume", { VolumeType: type, Size: Number(size), AvailabilityZone: az!.value, TagSpecifications: nameSpec("volume", name) });
        nav(`${B}/volumes`);
      }}
    >
      <Container header={<Header variant="h2">Volume settings</Header>}>
        <SpaceBetween size="m">
          <FormField label="Volume type">
            <Select selectedOption={{ value: type, label: type }} onChange={(e) => setType(e.detail.selectedOption.value!)} options={["gp3", "gp2", "io1", "io2", "st1", "sc1", "standard"].map((t) => ({ value: t, label: t }))} />
          </FormField>
          <FormField label="Size (GiB)" data-testid="field-size">
            <Input type="number" value={size} onChange={(e) => setSize(e.detail.value)} />
          </FormField>
          <FormField label="Availability Zone">
            <Select selectedOption={az} onChange={(e) => setAz(e.detail.selectedOption)} options={(azs ?? []).map((z: string) => ({ value: z, label: z }))} />
          </FormField>
          <FormField label="Name - optional">
            <Input value={name} onChange={(e) => setName(e.detail.value)} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

export function ElasticIpList() {
  const [assoc, setAssoc] = useState<any | null>(null);
  const [key, setKey] = useState(0);
  const { run, busy } = useRunner();
  return (
    <>
      <ListPage
        key={key}
        s={S}
        title="Elastic IP addresses"
        testId="eips"
        load={() => ec2("DescribeAddresses").then((r) => r.Addresses ?? [])}
        trackBy="AllocationId"
        crumbs={crumbs(S, { text: "Elastic IPs", href: `${B}/elastic-ips` })}
        description="Static public IPv4 addresses you can move between instances."
        columns={[
          { id: "name", header: "Name", cell: (a) => nameTag(a) || "-" },
          { id: "ip", header: "Allocated IPv4 address", sortingField: "PublicIp", cell: (a) => a.PublicIp },
          { id: "id", header: "Allocation ID", cell: (a) => a.AllocationId },
          { id: "inst", header: "Associated instance ID", cell: (a) => a.InstanceId ?? "-" },
          { id: "priv", header: "Private IP address", cell: (a) => a.PrivateIpAddress ?? "-" },
          { id: "assoc", header: "Association ID", cell: (a) => a.AssociationId ?? "-" },
        ]}
        actions={[
          { id: "associate", text: "Associate Elastic IP address", enabled: (s) => s.length === 1 && !s[0].AssociationId, run: (s) => setAssoc(s[0]) },
          { id: "disassociate", text: "Disassociate Elastic IP address", enabled: (s) => s.length === 1 && !!s[0].AssociationId, run: async (s) => (await ec2("DisassociateAddress", { AssociationId: s[0].AssociationId }), `Disassociated ${s[0].PublicIp}.`) },
        ]}
        remove={{ noun: "Elastic IP address", name: (a) => a.PublicIp, warning: "Releasing gives the address back; you may not get the same address again.", run: (a) => ec2("ReleaseAddress", { AllocationId: a.AllocationId }) }}
        buttons={
          <Button
            loading={busy === "alloc"}
            onClick={() => run("alloc", async () => `Allocated ${(await ec2("AllocateAddress", { Domain: "vpc" })).PublicIp}.`).then(() => setKey((k) => k + 1))}
            data-testid="allocate-eip"
          >
            Allocate Elastic IP address
          </Button>
        }
      />
      {assoc && (
        <InstancePicker
          title="Associate Elastic IP address"
          onCancel={() => setAssoc(null)}
          onPick={async (id) => {
            await ec2("AssociateAddress", { AllocationId: assoc.AllocationId, InstanceId: id });
            setAssoc(null);
            setKey((k) => k + 1);
          }}
        />
      )}
    </>
  );
}
