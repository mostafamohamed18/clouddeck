// Bucket Properties and Permissions tabs: each section reads one setting and edits it in place.
import { useEffect, useState, type ReactNode } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SpaceBetween from "@cloudscape-design/components/space-between";
import TagEditor, { type TagEditorProps } from "@cloudscape-design/components/tag-editor";
import { api, ApiError } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { CodeEditor } from "../../components/CodeEditor";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { tagEditorI18n } from "./CreateBucket";
import { s3Uri } from "./common";

/** Error codes S3 uses for "this setting is not configured". */
const NOT_SET = new Set([
  "NoSuchTagSet",
  "NoSuchTagSetError",
  "NoSuchBucketPolicy",
  "ServerSideEncryptionConfigurationNotFoundError",
  "NoSuchPublicAccessBlockConfiguration",
]);

const BPA = [
  ["BlockPublicAcls", "Block public access granted through new access control lists (ACLs)"],
  ["IgnorePublicAcls", "Block public access granted through any access control lists (ACLs)"],
  ["BlockPublicPolicy", "Block public access granted through new public bucket policies"],
  ["RestrictPublicBuckets", "Block public and cross-account access through any public bucket policies"],
] as const;
type Bpa = Record<(typeof BPA)[number][0], boolean>;

async function readOrNull<T>(op: string, bucket: string): Promise<T | null> {
  try {
    return await api.invoke<T>("s3", op, { Bucket: bucket });
  } catch (e) {
    if (e instanceof ApiError && NOT_SET.has(e.code)) return null;
    throw e;
  }
}

function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Box variant="awsui-key-label">{label}</Box>
      <div>{children}</div>
    </div>
  );
}

/** A container with Edit/Save/Cancel; `editor` is shown while editing. */
function Section({
  title,
  description,
  testId,
  error,
  view,
  editor,
  onSave,
  onEdit,
}: {
  title: string;
  description?: string;
  testId: string;
  error: unknown;
  view: ReactNode;
  editor: ReactNode;
  onSave: () => Promise<void>;
  onEdit: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState<unknown>(null);
  const unsupported = error instanceof ApiError && error.notSupported;
  return (
    <Container
      data-testid={testId}
      header={
        <Header
          variant="h2"
          description={description}
          actions={
            editing ? (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => (setEditing(false), setSaveErr(null))} disabled={busy}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  loading={busy}
                  data-testid={`${testId}-save`}
                  onClick={async () => {
                    setBusy(true);
                    setSaveErr(null);
                    try {
                      await onSave();
                      setEditing(false);
                    } catch (e) {
                      setSaveErr(e);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Save changes
                </Button>
              </SpaceBetween>
            ) : (
              <Button disabled={unsupported} onClick={() => (onEdit(), setEditing(true))} data-testid={`${testId}-edit`}>
                Edit
              </Button>
            )
          }
        >
          {title}
        </Header>
      }
    >
      <SpaceBetween size="m">
        {error ? <ErrorAlert error={error} /> : null}
        {saveErr ? <ErrorAlert error={saveErr} /> : null}
        {editing ? editor : error ? null : view}
      </SpaceBetween>
    </Container>
  );
}

export function PropertiesTab({ bucket }: { bucket: string }) {
  const { flash } = useApp();
  const loc = useLoader(() => readOrNull<{ LocationConstraint?: string | null }>("GetBucketLocation", bucket), [bucket]);
  const ver = useLoader(() => readOrNull<{ Status?: string; MFADelete?: string }>("GetBucketVersioning", bucket), [bucket]);
  const enc = useLoader(
    () => readOrNull<{ ServerSideEncryptionConfiguration?: { Rules?: { ApplyServerSideEncryptionByDefault?: { SSEAlgorithm?: string; KMSMasterKeyID?: string } }[] } }>("GetBucketEncryption", bucket),
    [bucket],
  );
  const tags = useLoader(() => readOrNull<{ TagSet?: { Key: string; Value: string }[] }>("GetBucketTagging", bucket), [bucket]);

  const [verDraft, setVerDraft] = useState("Suspended");
  const encRule = enc.data?.ServerSideEncryptionConfiguration?.Rules?.[0]?.ApplyServerSideEncryptionByDefault;
  const [encDraft, setEncDraft] = useState({ alg: "AES256", key: "" });
  const [tagDraft, setTagDraft] = useState<TagEditorProps.Tag[]>([]);
  useEffect(() => setTagDraft((tags.data?.TagSet ?? []).map((t) => ({ key: t.Key, value: t.Value, existing: true }))), [tags.data]);

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Bucket overview</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <KV label="Name">{bucket}</KV>
          <KV label="Region">{loc.loading ? "…" : loc.error ? "-" : loc.data?.LocationConstraint || "us-east-1"}</KV>
          <KV label="S3 URI">{s3Uri(bucket)}</KV>
        </ColumnLayout>
      </Container>

      <Section
        title="Bucket Versioning"
        description="Keep multiple variants of an object in the same bucket."
        testId="versioning"
        error={ver.error}
        onEdit={() => setVerDraft(ver.data?.Status === "Enabled" ? "Enabled" : "Suspended")}
        view={<KV label="Bucket Versioning">{ver.loading ? "…" : ver.data?.Status ?? "Disabled"}</KV>}
        editor={
          <RadioGroup
            value={verDraft}
            onChange={(e) => setVerDraft(e.detail.value)}
            items={[
              { value: "Suspended", label: ver.data?.Status ? "Suspend" : "Disable", description: "Existing object versions are kept." },
              { value: "Enabled", label: "Enable" },
            ]}
          />
        }
        onSave={async () => {
          await api.invoke("s3", "PutBucketVersioning", { Bucket: bucket, VersioningConfiguration: { Status: verDraft } });
          flash({ type: "success", content: "Saved bucket versioning." });
          ver.reload();
        }}
      />

      <Section
        title="Default encryption"
        description="Server-side encryption applied to new objects stored in this bucket."
        testId="encryption"
        error={enc.error}
        onEdit={() => setEncDraft({ alg: encRule?.SSEAlgorithm ?? "AES256", key: encRule?.KMSMasterKeyID ?? "" })}
        view={
          <ColumnLayout columns={2} variant="text-grid">
            <KV label="Encryption type">{enc.loading ? "…" : encRule?.SSEAlgorithm ?? "Not configured"}</KV>
            {encRule?.KMSMasterKeyID ? <KV label="KMS key">{encRule.KMSMasterKeyID}</KV> : null}
          </ColumnLayout>
        }
        editor={
          <SpaceBetween size="m">
            <RadioGroup
              value={encDraft.alg}
              onChange={(e) => setEncDraft({ ...encDraft, alg: e.detail.value })}
              items={[
                { value: "AES256", label: "Server-side encryption with S3 managed keys (SSE-S3)" },
                { value: "aws:kms", label: "Server-side encryption with KMS keys (SSE-KMS)" },
              ]}
            />
            {encDraft.alg === "aws:kms" && (
              <FormField label="KMS key ID or ARN" description="Leave empty for the default key.">
                <Input value={encDraft.key} onChange={(e) => setEncDraft({ ...encDraft, key: e.detail.value })} />
              </FormField>
            )}
          </SpaceBetween>
        }
        onSave={async () => {
          const def: Record<string, string> = { SSEAlgorithm: encDraft.alg };
          if (encDraft.alg === "aws:kms" && encDraft.key) def.KMSMasterKeyID = encDraft.key;
          await api.invoke("s3", "PutBucketEncryption", {
            Bucket: bucket,
            ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: def }] },
          });
          flash({ type: "success", content: "Saved default encryption." });
          enc.reload();
        }}
      />

      <Section
        title="Tags"
        description="Track storage cost or other criteria by tagging your bucket."
        testId="tags"
        error={tags.error}
        onEdit={() => setTagDraft((tags.data?.TagSet ?? []).map((t) => ({ key: t.Key, value: t.Value, existing: true })))}
        view={
          (tags.data?.TagSet ?? []).length ? (
            <ColumnLayout columns={3} variant="text-grid">
              {(tags.data?.TagSet ?? []).map((t) => (
                <KV key={t.Key} label={t.Key}>
                  {t.Value || "-"}
                </KV>
              ))}
            </ColumnLayout>
          ) : (
            <Box color="text-body-secondary">{tags.loading ? "Loading…" : "No tags associated with this bucket."}</Box>
          )
        }
        editor={<TagEditor tags={tagDraft} onChange={(e) => setTagDraft([...e.detail.tags])} i18nStrings={tagEditorI18n} />}
        onSave={async () => {
          const live = tagDraft.filter((t) => !t.markedForRemoval && t.key);
          if (live.length) await api.invoke("s3", "PutBucketTagging", { Bucket: bucket, Tagging: { TagSet: live.map((t) => ({ Key: t.key, Value: t.value })) } });
          else await api.invoke("s3", "DeleteBucketTagging", { Bucket: bucket });
          flash({ type: "success", content: "Saved tags." });
          tags.reload();
        }}
      />
    </SpaceBetween>
  );
}

export function PermissionsTab({ bucket }: { bucket: string }) {
  const { flash } = useApp();
  const pol = useLoader(() => readOrNull<{ Policy?: string }>("GetBucketPolicy", bucket), [bucket]);
  const bpa = useLoader(() => readOrNull<{ PublicAccessBlockConfiguration?: Bpa }>("GetPublicAccessBlock", bucket), [bucket]);
  const who = useLoader(() => api.invoke<{ Account?: string }>("sts", "GetCallerIdentity").catch(() => ({ Account: undefined })), []);
  const bpaCfg = bpa.data?.PublicAccessBlockConfiguration;
  const [bpaDraft, setBpaDraft] = useState<Bpa>({ BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true });
  const [draft, setDraft] = useState("");
  const [jsonErr, setJsonErr] = useState<string | null>(null);
  const pretty = (p?: string) => {
    try {
      return p ? JSON.stringify(JSON.parse(p), null, 2) : "";
    } catch {
      return p ?? "";
    }
  };
  // Account-scoped: a public ("*") principal is rejected while Block Public Access is on.
  const principal = who.data?.Account ? { AWS: `arn:aws:iam::${who.data.Account}:root` } : "*";
  const example = JSON.stringify(
    { Version: "2012-10-17", Statement: [{ Sid: "ReadObjects", Effect: "Allow", Principal: principal, Action: "s3:GetObject", Resource: `arn:aws:s3:::${bucket}/*` }] },
    null,
    2,
  );
  return (
    <SpaceBetween size="l">
      <Section
        title="Block public access (bucket settings)"
        description="Public access is granted through ACLs and bucket policies. Blocking it is the safe default."
        testId="bpa"
        error={bpa.error}
        onEdit={() => bpaCfg && setBpaDraft({ ...bpaCfg })}
        view={
          <ColumnLayout columns={2} variant="text-grid">
            {BPA.map(([k, label]) => (
              <KV key={k} label={label}>
                {bpa.loading ? "…" : bpaCfg ? (bpaCfg[k] ? "On" : "Off") : "Off (not configured)"}
              </KV>
            ))}
          </ColumnLayout>
        }
        editor={
          <SpaceBetween size="xs">
            {BPA.map(([k, label]) => (
              <Checkbox key={k} checked={bpaDraft[k]} onChange={(e) => setBpaDraft({ ...bpaDraft, [k]: e.detail.checked })}>
                {label}
              </Checkbox>
            ))}
          </SpaceBetween>
        }
        onSave={async () => {
          if (Object.values(bpaDraft).some(Boolean))
            await api.invoke("s3", "PutPublicAccessBlock", { Bucket: bucket, PublicAccessBlockConfiguration: bpaDraft });
          else await api.invoke("s3", "DeletePublicAccessBlock", { Bucket: bucket });
          flash({ type: "success", content: "Saved Block Public Access settings." });
          bpa.reload();
        }}
      />
      <Section
        title="Bucket policy"
        description="Written in JSON; grants access to the bucket and the objects in it."
        testId="policy"
        error={pol.error}
        onEdit={() => (setDraft(pretty(pol.data?.Policy) || example), setJsonErr(null))}
        view={
          pol.data?.Policy ? (
            <pre className="cd-pre" data-testid="policy-view">{pretty(pol.data.Policy)}</pre>
          ) : (
            <Box color="text-body-secondary">{pol.loading ? "Loading…" : "No policy to display."}</Box>
          )
        }
        editor={
          <SpaceBetween size="s">
            {jsonErr && <Alert type="error">{jsonErr}</Alert>}
            <CodeEditor value={draft} onChange={setDraft} ariaLabel="Bucket policy" />
            {pol.data?.Policy ? (
              <Button
                onClick={async () => {
                  await api.invoke("s3", "DeleteBucketPolicy", { Bucket: bucket });
                  flash({ type: "success", content: "Deleted the bucket policy." });
                  pol.reload();
                }}
              >
                Delete policy
              </Button>
            ) : null}
          </SpaceBetween>
        }
        onSave={async () => {
          try {
            JSON.parse(draft);
          } catch (e) {
            setJsonErr(`Policy is not valid JSON: ${(e as Error).message}`);
            throw new ApiError({ code: "InvalidJson", message: "Policy is not valid JSON", http: 400 });
          }
          try {
            await api.invoke("s3", "PutBucketPolicy", { Bucket: bucket, Policy: draft });
          } catch (e) {
            if (e instanceof ApiError && e.code === "AccessDenied" && bpaCfg?.BlockPublicPolicy)
              throw new ApiError({
                code: "AccessDenied",
                message: `${e.message} — Block Public Access is on for this bucket, so policies that grant public access are rejected. Turn off "Block public access granted through new public bucket policies" above, or scope the Principal to an account.`,
                http: 403,
              });
            throw e;
          }
          flash({ type: "success", content: "Saved the bucket policy." });
          pol.reload();
        }}
      />
    </SpaceBetween>
  );
}
