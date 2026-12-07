import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Textarea from "@cloudscape-design/components/textarea";
import { useApp } from "../../state";
import { FormPage, ListPage, crumbs, fmtDate } from "../kit";
import { B, S, ec2, keyPairs, nameSpec, saveText } from "./common";

const nameOk = (n: string) => /^[\x20-\x7E]{1,255}$/.test(n);

export function KeyPairList() {
  return (
    <ListPage
      s={S}
      title="Key pairs"
      testId="keypairs"
      load={keyPairs}
      trackBy="KeyPairId"
      createText="Create key pair"
      createHref={`${B}/key-pairs/create`}
      crumbs={crumbs(S, { text: "Key pairs", href: `${B}/key-pairs` })}
      columns={[
        { id: "name", header: "Name", sortingField: "KeyName", cell: (k) => k.KeyName },
        { id: "type", header: "Type", cell: (k) => k.KeyType ?? "-" },
        { id: "created", header: "Created", cell: (k) => fmtDate(k.CreateTime) },
        { id: "fp", header: "Fingerprint", cell: (k) => k.KeyFingerprint },
        { id: "id", header: "ID", cell: (k) => k.KeyPairId },
      ]}
      remove={{ noun: "Key pair", name: (k) => k.KeyName, run: (k) => ec2("DeleteKeyPair", { KeyPairId: k.KeyPairId }) }}
    />
  );
}

export function CreateKeyPair() {
  const nav = useNavigate();
  const { flash } = useApp();
  const [mode, setMode] = useState("create");
  const [name, setName] = useState("");
  const [type, setType] = useState("ed25519");
  const [format, setFormat] = useState("pem");
  const [pub, setPub] = useState("");
  return (
    <FormPage
      s={S}
      title={mode === "create" ? "Create key pair" : "Import key pair"}
      submitText={mode === "create" ? "Create key pair" : "Import key pair"}
      crumbs={crumbs(S, { text: "Key pairs", href: `${B}/key-pairs` }, { text: "Create", href: `${B}/key-pairs/create` })}
      onCancel={() => nav(`${B}/key-pairs`)}
      validate={() => (!nameOk(name) ? "Name must be 1-255 printable ASCII characters." : mode === "import" && !pub.trim() ? "Paste the public key." : null)}
      onSubmit={async () => {
        if (mode === "create") {
          const r = await ec2("CreateKeyPair", { KeyName: name, KeyType: type, KeyFormat: format, TagSpecifications: nameSpec("key-pair", name) });
          if (r.KeyMaterial) saveText(`${name}.${format}`, r.KeyMaterial);
          flash({ type: "success", content: `Created key pair "${name}". The private key file was downloaded; it can't be downloaded again.` });
        } else {
          await ec2("ImportKeyPair", { KeyName: name, PublicKeyMaterial: pub.trim() });
          flash({ type: "success", content: `Imported key pair "${name}".` });
        }
        nav(`${B}/key-pairs`);
      }}
    >
      <Container header={<Header variant="h2">Key pair</Header>}>
        <SpaceBetween size="m">
          <RadioGroup
            value={mode}
            onChange={(e) => setMode(e.detail.value)}
            items={[
              { value: "create", label: "Create a new key pair", description: "The private key is downloaded once, now." },
              { value: "import", label: "Import a public key", description: "Use a key pair you already have (OpenSSH format)." },
            ]}
          />
          <FormField label="Name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="my-key" />
          </FormField>
          {mode === "create" ? (
            <>
              <FormField label="Key pair type">
                <RadioGroup value={type} onChange={(e) => setType(e.detail.value)} items={[{ value: "ed25519", label: "ED25519" }, { value: "rsa", label: "RSA" }]} />
              </FormField>
              <FormField label="Private key file format">
                <RadioGroup value={format} onChange={(e) => setFormat(e.detail.value)} items={[{ value: "pem", label: ".pem", description: "For OpenSSH" }, { value: "ppk", label: ".ppk", description: "For PuTTY" }]} />
              </FormField>
            </>
          ) : (
            <FormField label="Public key" data-testid="field-public-key">
              <Textarea value={pub} onChange={(e) => setPub(e.detail.value)} rows={4} placeholder="ssh-ed25519 AAAA… user@host" />
            </FormField>
          )}
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}
