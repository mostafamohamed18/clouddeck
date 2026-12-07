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
import Textarea from "@cloudscape-design/components/textarea";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, useRunner, type Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/route53";
const S: Service = { name: "route53", short: "Route 53", nav: [{ text: "Hosted zones", href: B }] };
const r53 = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("route53", op, params);
const zid = (id: string) => id.replace(/^\/hostedzone\//, "");
const zHref = (id: string) => `${B}/zones/${encodeURIComponent(zid(id))}`;
const TYPES = ["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SRV", "PTR", "CAA", "SPF"];
const fqdn = (n: string) => (n.endsWith(".") ? n : `${n}.`);
/** Route 53 returns some characters as octal escapes, e.g. "\052" for "*". */
const unescape = (n: string) => n.replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));

function Zones() {
  return (
    <ListPage
      s={S}
      title="Hosted zones"
      testId="zones"
      load={() => api.invoke<any>("route53", "ListHostedZones", {}, { paginate: true, maxItems: 1000 }).then((r) => r.HostedZones ?? [])}
      trackBy="Id"
      createText="Create hosted zone"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Hosted zones", href: B })}
      columns={[
        { id: "n", header: "Hosted zone name", sortingField: "Name", cell: (z) => <RLink to={zHref(z.Id)} data-testid="zone-link">{z.Name}</RLink> },
        { id: "t", header: "Type", cell: (z) => (z.Config?.PrivateZone ? "Private" : "Public") },
        { id: "c", header: "Record count", cell: (z) => z.ResourceRecordSetCount },
        { id: "d", header: "Description", cell: (z) => z.Config?.Comment || "-" },
        { id: "i", header: "Hosted zone ID", cell: (z) => zid(z.Id) },
      ]}
      remove={{ noun: "Hosted zone", name: (z) => z.Name, warning: "Records other than the zone's NS and SOA are deleted first.", run: (z) => deleteZone(z.Id) }}
    />
  );
}

async function deleteZone(id: string) {
  const sets = (await api.invoke<any>("route53", "ListResourceRecordSets", { HostedZoneId: id }, { paginate: true })).ResourceRecordSets ?? [];
  const zone = (await r53("GetHostedZone", { Id: id })).HostedZone.Name;
  const extra = sets.filter((s: any) => !((s.Type === "NS" || s.Type === "SOA") && s.Name === zone));
  if (extra.length) await r53("ChangeResourceRecordSets", { HostedZoneId: id, ChangeBatch: { Changes: extra.map((s: any) => ({ Action: "DELETE", ResourceRecordSet: s })) } });
  await r53("DeleteHostedZone", { Id: id });
}

function CreateZone() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [priv, setPriv] = useState("public");
  const [vpc, setVpc] = useState("");
  const { data: vpcs } = useLoader(() => api.invoke<any>("ec2", "DescribeVpcs", {}).then((r) => r.Vpcs ?? []).catch(() => []), []);
  const { region } = useApp();
  return (
    <FormPage
      s={S}
      title="Create hosted zone"
      submitText="Create hosted zone"
      crumbs={crumbs(S, { text: "Hosted zones", href: B }, { text: "Create", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^([a-zA-Z0-9-_*]+\.)*[a-zA-Z0-9-]+\.?$/.test(name) ? "Enter a domain name such as example.com." : priv === "private" && !vpc ? "Choose a VPC for a private zone." : null)}
      onSubmit={async () => {
        const r = await r53("CreateHostedZone", { Name: name, CallerReference: `clouddeck-${Date.now()}`, HostedZoneConfig: { Comment: comment, PrivateZone: priv === "private" }, ...(priv === "private" ? { VPC: { VPCRegion: region, VPCId: vpc } } : {}) });
        nav(zHref(r.HostedZone.Id));
      }}
    >
      <Container header={<Header variant="h2">Hosted zone configuration</Header>}>
        <SpaceBetween size="l">
          <FormField label="Domain name" data-testid="field-name"><Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="example.com" /></FormField>
          <FormField label="Description - optional"><Input value={comment} onChange={(e) => setComment(e.detail.value)} /></FormField>
          <FormField label="Type"><RadioGroup value={priv} onChange={(e) => setPriv(e.detail.value)} items={[{ value: "public", label: "Public hosted zone" }, { value: "private", label: "Private hosted zone", description: "Answers queries from chosen VPCs." }]} /></FormField>
          {priv === "private" && <FormField label="VPC"><Select selectedOption={vpc ? { value: vpc, label: vpc } : null} onChange={(e) => setVpc(e.detail.selectedOption.value!)} options={(vpcs ?? []).map((v: any) => ({ value: v.VpcId, label: v.VpcId, description: v.CidrBlock }))} placeholder="Choose a VPC" /></FormField>}
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

interface Rec {
  name: string;
  type: string;
  ttl: string;
  values: string;
}

function RecordModal({ zone, initial, onClose }: { zone: any; initial?: any; onClose: (changed: boolean) => void }) {
  const { run, busy } = useRunner();
  const sub = initial ? unescape(initial.Name).slice(0, -(zone.Name.length)).replace(/\.$/, "") : "";
  const [r, setR] = useState<Rec>({ name: sub, type: initial?.Type ?? "A", ttl: String(initial?.TTL ?? 300), values: (initial?.ResourceRecords ?? []).map((x: any) => x.Value).join("\n") });
  const full = r.name ? `${r.name}.${zone.Name}` : zone.Name;
  const vals = r.values.split("\n").map((v) => v.trim()).filter(Boolean);
  const bad = !vals.length ? "Enter at least one value." : !(Number(r.ttl) >= 0) ? "TTL must be a number of seconds." : r.type === "A" && vals.some((v) => !/^\d{1,3}(\.\d{1,3}){3}$/.test(v)) ? "A records need IPv4 addresses." : r.type === "CNAME" && vals.length > 1 ? "A CNAME has a single value." : null;
  const save = () =>
    run("s", async () => {
      const rrs = { Name: fqdn(full), Type: r.type, TTL: Number(r.ttl), ResourceRecords: vals.map((Value) => ({ Value })) };
      const changes: any[] = [];
      if (initial && (fqdn(unescape(initial.Name)) !== fqdn(full) || initial.Type !== r.type)) changes.push({ Action: "DELETE", ResourceRecordSet: initial });
      changes.push({ Action: "UPSERT", ResourceRecordSet: rrs });
      await r53("ChangeResourceRecordSets", { HostedZoneId: zone.Id, ChangeBatch: { Changes: changes } });
      return initial ? "Saved the record." : "Created the record.";
    }).then((ok) => ok && onClose(true));
  return (
    <Modal visible header={initial ? "Edit record" : "Create record"} onDismiss={() => onClose(false)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => onClose(false)}>Cancel</Button><Button variant="primary" disabled={!!bad} loading={!!busy} onClick={save} data-testid="save-record">Save</Button></SpaceBetween></Box>}>
      <SpaceBetween size="m">
        <FormField label="Record name" description={`Full name: ${full}`} data-testid="record-name"><Input value={r.name} onChange={(e) => setR({ ...r, name: e.detail.value })} placeholder="www" /></FormField>
        <FormField label="Record type"><Select selectedOption={{ value: r.type, label: r.type }} onChange={(e) => setR({ ...r, type: e.detail.selectedOption.value! })} options={TYPES.map((t) => ({ value: t, label: t }))} /></FormField>
        <FormField label="Value" description="One value per line." errorText={vals.length ? bad ?? undefined : undefined} data-testid="record-values"><Textarea value={r.values} onChange={(e) => setR({ ...r, values: e.detail.value })} rows={3} placeholder="192.0.2.10" /></FormField>
        <FormField label="TTL (seconds)"><Input type="number" value={r.ttl} onChange={(e) => setR({ ...r, ttl: e.detail.value })} /></FormField>
      </SpaceBetween>
    </Modal>
  );
}

function ZoneDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { flash } = useApp();
  const { run } = useRunner();
  const [edit, setEdit] = useState<any | null | undefined>(undefined);
  const [sel, setSel] = useState<any[]>([]);
  const [del, setDel] = useState(false);
  const z = useLoader(() => r53("GetHostedZone", { Id: id }), [id]);
  const recs = useLoader(() => api.invoke<any>("route53", "ListResourceRecordSets", { HostedZoneId: id }, { paginate: true, maxItems: 5000 }).then((r) => r.ResourceRecordSets ?? []), [id]);
  const zone: any = z.data?.HostedZone ?? {};
  const isApex = (s: any) => (s.Type === "NS" || s.Type === "SOA") && s.Name === zone.Name;
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Hosted zones", href: B }, { text: zone.Name ?? id, href: zHref(id) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<Button onClick={() => setDel(true)} data-testid="delete-zone">Delete zone</Button>}>{zone.Name ?? id}</Header>
        {z.error ? <ErrorAlert error={z.error} onRetry={z.reload} /> : null}
        <Section title="Hosted zone details">
          <KV columns={3} items={[["Hosted zone ID", zid(id)], ["Type", zone.Config?.PrivateZone ? "Private" : "Public"], ["Record count", zone.ResourceRecordSetCount], ["Description", zone.Config?.Comment], ["Name servers", z.data?.DelegationSet?.NameServers?.join(", ")], ["VPCs", z.data?.VPCs?.map((v: any) => v.VPCId).join(", ")]]} />
        </Section>
        <div data-testid="records">
          <Table
            header={
              <Header
                variant="h2"
                counter={`(${recs.data?.length ?? 0})`}
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh" onClick={recs.reload} />
                    <Button disabled={sel.length !== 1 || isApex(sel[0]) || !sel[0].ResourceRecords} onClick={() => setEdit(sel[0])}>Edit record</Button>
                    <Button disabled={!sel.length || sel.some(isApex)} data-testid="delete-records" onClick={() => run("d", async () => (await r53("ChangeResourceRecordSets", { HostedZoneId: id, ChangeBatch: { Changes: sel.map((s) => ({ Action: "DELETE", ResourceRecordSet: s })) } }), `Deleted ${sel.length} record(s).`)).then(() => (setSel([]), recs.reload()))}>Delete records</Button>
                    <Button variant="primary" onClick={() => setEdit(null)} data-testid="create-record">Create record</Button>
                  </SpaceBetween>
                }
              >
                Records
              </Header>
            }
            selectionType="multi"
            selectedItems={sel}
            onSelectionChange={(e) => setSel(e.detail.selectedItems)}
            trackBy={(s: any) => `${s.Name}|${s.Type}|${s.SetIdentifier ?? ""}`}
            isItemDisabled={isApex}
            loading={recs.loading}
            items={recs.data ?? []}
            columnDefinitions={[
              { id: "n", header: "Record name", cell: (s: any) => unescape(s.Name) },
              { id: "t", header: "Type", cell: (s: any) => s.Type },
              { id: "v", header: "Value/Route traffic to", cell: (s: any) => (s.AliasTarget ? `Alias: ${s.AliasTarget.DNSName}` : (s.ResourceRecords ?? []).map((x: any) => x.Value).join(", ")) },
              { id: "ttl", header: "TTL (seconds)", cell: (s: any) => s.TTL ?? "-" },
              { id: "p", header: "Routing policy", cell: (s: any) => (s.Weight !== undefined ? "Weighted" : s.Region ? "Latency" : s.Failover ? "Failover" : "Simple") },
            ]}
          />
        </div>
      </SpaceBetween>
      {edit !== undefined && z.data && <RecordModal zone={zone} initial={edit ?? undefined} onClose={(c) => (setEdit(undefined), c && (recs.reload(), z.reload()))} />}
      {del && <DeleteModal visible noun="Hosted zone" names={[zone.Name ?? id]} warning="Records other than the zone's NS and SOA are deleted first." onCancel={() => setDel(false)} onConfirm={async () => { await deleteZone(id); flash({ type: "success", content: `Deleted ${zone.Name}.` }); nav(B); }} />}
    </Page>
  );
}

function R53Routes() {
  return (
    <Routes>
      <Route index element={<Zones />} />
      <Route path="create" element={<CreateZone />} />
      <Route path="zones/:id" element={<ZoneDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "route53", Routes: R53Routes });
