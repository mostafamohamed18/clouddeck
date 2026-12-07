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
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { Cell } from "../../components/Status";
import { useLoader } from "../../generic/hooks";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner, type Service } from "../kit";
import { Tags } from "../kit/TagsTable";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/kms";
const S: Service = { name: "kms", short: "KMS", nav: [{ text: "AWS managed keys", href: `${B}/aws` }, { text: "Customer managed keys", href: B }] };
const kms = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("kms", op, params);
const kHref = (id: string) => `${B}/keys/${encodeURIComponent(id)}`;
const utf8b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64utf8 = (b: string) => new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));

async function keys(manager: "CUSTOMER" | "AWS"): Promise<any[]> {
  const [ks, as] = await Promise.all([
    api.invoke<any>("kms", "ListKeys", {}, { paginate: true, maxItems: 1000 }).then((r) => r.Keys ?? []),
    api.invoke<any>("kms", "ListAliases", {}, { paginate: true, maxItems: 1000 }).then((r) => r.Aliases ?? []),
  ]);
  const meta = await Promise.all(ks.map((k: any) => kms("DescribeKey", { KeyId: k.KeyId }).then((r) => r.KeyMetadata).catch(() => null)));
  return meta
    .filter((m) => m && (m.KeyManager ?? "CUSTOMER") === manager)
    .map((m) => ({ ...m, aliases: as.filter((a: any) => a.TargetKeyId === m.KeyId).map((a: any) => a.AliasName) }));
}

function KeyList({ manager }: { manager: "CUSTOMER" | "AWS" }) {
  const title = manager === "AWS" ? "AWS managed keys" : "Customer managed keys";
  return (
    <ListPage
      key={manager}
      s={S}
      title={title}
      testId="keys"
      load={() => keys(manager)}
      trackBy="KeyId"
      createText={manager === "CUSTOMER" ? "Create key" : undefined}
      createHref={manager === "CUSTOMER" ? `${B}/create` : undefined}
      crumbs={crumbs(S, { text: title, href: manager === "AWS" ? `${B}/aws` : B })}
      columns={[
        { id: "a", header: "Aliases", cell: (k) => k.aliases.join(", ") || "-" },
        { id: "id", header: "Key ID", sortingField: "KeyId", cell: (k) => <RLink to={kHref(k.KeyId)} data-testid="key-link">{k.KeyId}</RLink> },
        { id: "s", header: "Status", cell: (k) => <Cell field="KeyState" value={k.KeyState} /> },
        { id: "t", header: "Key type", cell: (k) => (k.KeySpec === "SYMMETRIC_DEFAULT" ? "Symmetric" : "Asymmetric") },
        { id: "sp", header: "Key spec", cell: (k) => k.KeySpec },
        { id: "u", header: "Key usage", cell: (k) => k.KeyUsage },
        { id: "c", header: "Created", cell: (k) => fmtDate(k.CreationDate) },
      ]}
    />
  );
}

const SPECS: Record<string, string[]> = {
  ENCRYPT_DECRYPT: ["SYMMETRIC_DEFAULT", "RSA_2048", "RSA_3072", "RSA_4096"],
  SIGN_VERIFY: ["RSA_2048", "RSA_3072", "RSA_4096", "ECC_NIST_P256", "ECC_NIST_P384", "ECC_NIST_P521", "ECC_SECG_P256K1"],
  GENERATE_VERIFY_MAC: ["HMAC_224", "HMAC_256", "HMAC_384", "HMAC_512"],
};

function CreateKey() {
  const nav = useNavigate();
  const [usage, setUsage] = useState("ENCRYPT_DECRYPT");
  const [spec, setSpec] = useState("SYMMETRIC_DEFAULT");
  const [alias, setAlias] = useState("");
  const [desc, setDesc] = useState("");
  const aliasName = alias && !alias.startsWith("alias/") ? `alias/${alias}` : alias;
  return (
    <FormPage
      s={S}
      title="Create key"
      submitText="Create key"
      crumbs={crumbs(S, { text: "Customer managed keys", href: B }, { text: "Create key", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (aliasName && (!/^alias\/[a-zA-Z0-9/_-]{1,250}$/.test(aliasName) || aliasName.startsWith("alias/aws/")) ? "Alias: letters, digits, / _ -; can't start with aws/." : null)}
      onSubmit={async () => {
        const p: Record<string, unknown> = { KeyUsage: usage, KeySpec: spec };
        if (desc) p.Description = desc;
        const k = (await kms("CreateKey", p)).KeyMetadata;
        if (aliasName) await kms("CreateAlias", { AliasName: aliasName, TargetKeyId: k.KeyId });
        nav(kHref(k.KeyId));
      }}
    >
      <Container header={<Header variant="h2">Key configuration</Header>}>
        <SpaceBetween size="l">
          <FormField label="Key usage">
            <RadioGroup
              value={usage}
              onChange={(e) => (setUsage(e.detail.value), setSpec(SPECS[e.detail.value][0]))}
              items={[
                { value: "ENCRYPT_DECRYPT", label: "Encrypt and decrypt" },
                { value: "SIGN_VERIFY", label: "Sign and verify" },
                { value: "GENERATE_VERIFY_MAC", label: "Generate and verify MAC" },
              ]}
            />
          </FormField>
          <FormField label="Key spec">
            <Select selectedOption={{ value: spec, label: spec }} onChange={(e) => setSpec(e.detail.selectedOption.value!)} options={SPECS[usage].map((s) => ({ value: s, label: s }))} />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Labels</Header>}>
        <SpaceBetween size="l">
          <FormField label="Alias - optional" data-testid="field-alias">
            <Input value={alias} onChange={(e) => setAlias(e.detail.value)} placeholder="my-key" />
          </FormField>
          <FormField label="Description - optional">
            <Input value={desc} onChange={(e) => setDesc(e.detail.value)} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function TryIt({ k }: { k: any }) {
  const { run, busy } = useRunner();
  const [plain, setPlain] = useState("");
  const [blob, setBlob] = useState("");
  const [out, setOut] = useState<string | null>(null);
  if (k.KeyUsage !== "ENCRYPT_DECRYPT" || k.KeySpec !== "SYMMETRIC_DEFAULT")
    return <Box color="text-body-secondary">Encrypt and decrypt are available for symmetric encryption keys.</Box>;
  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2" actions={<Button disabled={!plain || k.KeyState !== "Enabled"} loading={busy === "e"} data-testid="encrypt" onClick={() => run("e", async () => { const r = await kms("Encrypt", { KeyId: k.KeyId, Plaintext: { $base64: utf8b64(plain) } }); setBlob(typeof r.CiphertextBlob === "string" ? utf8b64(r.CiphertextBlob) : r.CiphertextBlob.$base64); })}>Encrypt</Button>}>Encrypt</Header>}>
        <FormField label="Plaintext (UTF-8, up to 4 KB)">
          <Textarea value={plain} onChange={(e) => setPlain(e.detail.value)} rows={3} data-testid="plaintext" />
        </FormField>
      </Container>
      <Container header={<Header variant="h2" actions={<Button disabled={!blob} loading={busy === "d"} data-testid="decrypt" onClick={() => run("d", async () => { const r = await kms("Decrypt", { CiphertextBlob: { $base64: blob.trim() } }); setOut(typeof r.Plaintext === "string" ? r.Plaintext : b64utf8(r.Plaintext?.$base64 ?? "")); })}>Decrypt</Button>}>Decrypt</Header>}>
        <SpaceBetween size="m">
          <FormField label="Ciphertext (base64)">
            <Textarea value={blob} onChange={(e) => setBlob(e.detail.value)} rows={3} data-testid="ciphertext" />
          </FormField>
          {out !== null && (
            <div>
              <Box variant="awsui-key-label">Decrypted plaintext</Box>
              <pre className="cd-pre" data-testid="decrypted">{out}</pre>
            </div>
          )}
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  );
}

function KeyDetail() {
  const { id = "" } = useParams();
  const { run, busy } = useRunner();
  const k = useLoader(() => kms("DescribeKey", { KeyId: id }).then((r) => r.KeyMetadata), [id]);
  const aliases = useLoader(() => api.invoke<any>("kms", "ListAliases", { KeyId: id }, { paginate: true }).then((r) => r.Aliases ?? []), [id]);
  const policy = useLoader(() => kms("GetKeyPolicy", { KeyId: id, PolicyName: "default" }).then((r) => r.Policy as string), [id]);
  const rot = useLoader(() => kms("GetKeyRotationStatus", { KeyId: id }).then((r) => r.KeyRotationEnabled as boolean).catch(() => null), [id]);
  const tags = useLoader(() => kms("ListResourceTags", { KeyId: id }).then((r) => r.Tags ?? []).catch(() => []), [id]);
  const [del, setDel] = useState(false);
  const [days, setDays] = useState("7");
  const [alias, setAlias] = useState<string | null>(null);
  const m: any = k.data ?? {};
  const customer = m.KeyManager !== "AWS";
  const act = (label: string, op: string, msg: string) => (
    <Button loading={busy === op} onClick={() => run(op, async () => (await kms(op, { KeyId: id }), msg)).then(() => (k.reload(), rot.reload()))} data-testid={op}>
      {label}
    </Button>
  );
  return (
    <Page s={S} crumbs={crumbs(S, { text: customer ? "Customer managed keys" : "AWS managed keys", href: customer ? B : `${B}/aws` }, { text: id, href: kHref(id) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            customer && m.KeyState ? (
              <SpaceBetween direction="horizontal" size="xs">
                {m.KeyState === "Enabled" && act("Disable", "DisableKey", "Disabled the key.")}
                {m.KeyState === "Disabled" && act("Enable", "EnableKey", "Enabled the key.")}
                {m.KeyState === "PendingDeletion" ? act("Cancel key deletion", "CancelKeyDeletion", "Cancelled the deletion; the key is disabled.") : <Button onClick={() => setDel(true)} data-testid="schedule-deletion">Schedule key deletion</Button>}
              </SpaceBetween>
            ) : undefined
          }
        >
          {aliases.data?.[0]?.AliasName ?? id}
        </Header>
        {k.error ? <ErrorAlert error={k.error} onRetry={k.reload} /> : null}
        {m.KeyState === "PendingDeletion" && <ErrorAlert error={{ code: "Pending deletion", message: `This key will be deleted on ${fmtDate(m.DeletionDate)}.` }} />}
        <Section title="General configuration">
          <KV columns={3} items={[["Alias", aliases.data?.map((a: any) => a.AliasName).join(", ") || "-"], ["Status", <Cell field="KeyState" value={m.KeyState} />, "key-state"], ["Created", fmtDate(m.CreationDate)], ["ARN", m.Arn], ["Description", m.Description], ["Regionality", m.MultiRegion ? "Multi-Region" : "Single-Region"]]} />
        </Section>
        <Tabs
          tabs={[
            { id: "config", label: "Cryptographic configuration", content: <Section title="Cryptographic configuration"><KV columns={3} items={[["Key type", m.KeySpec === "SYMMETRIC_DEFAULT" ? "Symmetric" : "Asymmetric"], ["Key spec", m.KeySpec], ["Key usage", m.KeyUsage], ["Origin", m.Origin], ["Encryption algorithms", m.EncryptionAlgorithms?.join(", ")], ["Signing algorithms", m.SigningAlgorithms?.join(", ")]]} /></Section> },
            { id: "policy", label: "Key policy", content: <Section title="Key policy">{policy.error ? <ErrorAlert error={policy.error} /> : <pre className="cd-pre">{policy.data ? JSON.stringify(JSON.parse(policy.data), null, 2) : "Loading…"}</pre>}</Section> },
            {
              id: "rotation",
              label: "Key rotation",
              content: (
                <Section
                  title="Automatic key rotation"
                  actions={customer && rot.data !== null && m.KeySpec === "SYMMETRIC_DEFAULT" ? (rot.data ? act("Disable rotation", "DisableKeyRotation", "Disabled automatic rotation.") : act("Enable rotation", "EnableKeyRotation", "Enabled automatic rotation (yearly).")) : undefined}
                >
                  <KV items={[["Automatic rotation", rot.data === null ? "Not available for this key" : rot.data ? "Enabled" : "Disabled", "rotation-status"]]} />
                </Section>
              ),
            },
            {
              id: "aliases",
              label: "Aliases",
              content: (
                <Table
                  header={<Header variant="h2" counter={`(${aliases.data?.length ?? 0})`} actions={customer ? <Button onClick={() => setAlias("")}>Create alias</Button> : undefined}>Aliases</Header>}
                  items={aliases.data ?? []}
                  columnDefinitions={[
                    { id: "n", header: "Alias name", cell: (a: any) => a.AliasName },
                    { id: "x", header: "", cell: (a: any) => (customer ? <Button variant="inline-link" onClick={() => run("da", async () => (await kms("DeleteAlias", { AliasName: a.AliasName }), `Deleted ${a.AliasName}.`)).then(aliases.reload)}>Delete</Button> : null) },
                  ]}
                  empty={<Box color="text-body-secondary">No aliases.</Box>}
                />
              ),
            },
            { id: "try", label: "Encrypt and decrypt", content: m.KeyId ? <TryIt k={m} /> : null },
            { id: "tags", label: "Tags", content: <Tags tags={tags.data} loading={tags.loading} /> },
          ]}
        />
      </SpaceBetween>
      {alias !== null && (
        <Modal visible header="Create alias" onDismiss={() => setAlias(null)} footer={<Box float="right"><SpaceBetween direction="horizontal" size="xs"><Button variant="link" onClick={() => setAlias(null)}>Cancel</Button><Button variant="primary" disabled={!/^[a-zA-Z0-9/_-]+$/.test(alias) || alias.startsWith("aws/")} onClick={() => run("ca", async () => (await kms("CreateAlias", { AliasName: `alias/${alias}`, TargetKeyId: id }), `Created alias/${alias}.`)).then((ok) => ok && (setAlias(null), aliases.reload()))}>Create alias</Button></SpaceBetween></Box>}>
          <FormField label="Alias name" description="alias/ is added for you.">
            <Input value={alias} onChange={(e) => setAlias(e.detail.value)} />
          </FormField>
        </Modal>
      )}
      {del && (
        <Modal
          visible
          header="Schedule key deletion"
          onDismiss={() => setDel(false)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDel(false)}>Cancel</Button>
                <Button variant="primary" disabled={!(Number(days) >= 7 && Number(days) <= 30)} loading={busy === "del"} data-testid="confirm-schedule" onClick={() => run("del", async () => (await kms("ScheduleKeyDeletion", { KeyId: id, PendingWindowInDays: Number(days) }), `The key will be deleted in ${days} days.`)).then((ok) => ok && (setDel(false), k.reload()))}>
                  Schedule deletion
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box>Data encrypted under this key can't be decrypted after the key is deleted. The key is unusable while deletion is pending, and you can cancel until then.</Box>
            <FormField label="Waiting period (days)" constraintText="7 to 30.">
              <Input type="number" value={days} onChange={(e) => setDays(e.detail.value)} />
            </FormField>
          </SpaceBetween>
        </Modal>
      )}
    </Page>
  );
}

function KmsRoutes() {
  return (
    <Routes>
      <Route index element={<KeyList manager="CUSTOMER" />} />
      <Route path="aws" element={<KeyList manager="AWS" />} />
      <Route path="create" element={<CreateKey />} />
      <Route path="keys/:id" element={<KeyDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "kms", Routes: KmsRoutes });
