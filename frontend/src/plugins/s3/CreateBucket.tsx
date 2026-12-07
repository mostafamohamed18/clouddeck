import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SpaceBetween from "@cloudscape-design/components/space-between";
import TagEditor from "@cloudscape-design/components/tag-editor";
import type { TagEditorProps } from "@cloudscape-design/components/tag-editor";
import { api, ApiError } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { useService } from "../../generic/hooks";
import { PageLayout } from "../../shell/Layout";
import { useApp } from "../../state";
import { BASE, S3Nav, bucketHref, bucketNameError } from "./common";

export const tagEditorI18n: TagEditorProps.I18nStrings = {
  keyPlaceholder: "Enter key",
  valuePlaceholder: "Enter value",
  addButton: "Add tag",
  removeButton: "Remove",
  undoButton: "Undo",
  undoPrompt: "This tag will be removed upon saving changes",
  loading: "Loading tags",
  keyHeader: "Key",
  valueHeader: "Value - optional",
  optional: "optional",
  keySuggestion: "Custom tag key",
  valueSuggestion: "Custom tag value",
  emptyTags: "No tags associated with the resource.",
  tooManyKeysSuggestion: "You have more keys than can be displayed",
  tooManyValuesSuggestion: "You have more values than can be displayed",
  keysSuggestionLoading: "Loading tag keys",
  keysSuggestionError: "Tag keys could not be retrieved",
  valuesSuggestionLoading: "Loading tag values",
  valuesSuggestionError: "Tag values could not be retrieved",
  emptyKeyError: "You must specify a tag key",
  maxKeyCharLengthError: "The maximum number of characters you can use in a tag key is 128.",
  maxValueCharLengthError: "The maximum number of characters you can use in a tag value is 256.",
  duplicateKeyError: "You must specify a unique tag key.",
  invalidKeyError: "Invalid key.",
  invalidValueError: "Invalid value.",
  awsPrefixError: "Cannot start with aws:",
  tagLimit: (available, limit) => (available === limit ? `You can add up to ${limit} tags.` : `You can add up to ${available} more tags.`),
  tagLimitReached: (limit) => `You have reached the limit of ${limit} tags.`,
  tagLimitExceeded: (limit) => `You have exceeded the limit of ${limit} tags.`,
  enteredKeyLabel: (key) => `Use "${key}"`,
  enteredValueLabel: (value) => `Use "${value}"`,
};

export default function CreateBucket() {
  const { svc } = useService("s3");
  const { region, flash } = useApp();
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  const [versioning, setVersioning] = useState("Suspended");
  const [tags, setTags] = useState<TagEditorProps.Tag[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const nameErr = touched ? bucketNameError(name) : null;

  const submit = async () => {
    setTouched(true);
    if (bucketNameError(name)) {
      document.querySelector('[data-testid="field-bucket-name"]')?.scrollIntoView({ block: "center" });
      return;
    }
    setBusy(true);
    setErr(null);
    const done: string[] = [];
    try {
      const params: Record<string, unknown> = { Bucket: name };
      if (region !== "us-east-1") params.CreateBucketConfiguration = { LocationConstraint: region };
      await api.invoke("s3", "CreateBucket", params);
      // Follow-up settings: report each failure but keep the bucket (like the console does).
      const live = tags.filter((t) => !t.markedForRemoval && t.key);
      try {
        if (versioning === "Enabled") await api.invoke("s3", "PutBucketVersioning", { Bucket: name, VersioningConfiguration: { Status: "Enabled" } });
        if (live.length) await api.invoke("s3", "PutBucketTagging", { Bucket: name, Tagging: { TagSet: live.map((t) => ({ Key: t.key, Value: t.value })) } });
      } catch (e) {
        done.push(`Bucket created, but a setting failed: ${(e as ApiError).message}`);
      }
      flash({ type: done.length ? "warning" : "success", content: done[0] ?? `Created bucket "${name}".` });
      nav(bucketHref(name));
    } catch (e) {
      setErr(e);
      flash({ type: "error", header: (e as ApiError).code, content: (e as ApiError).message });
      setBusy(false);
    }
  };

  return (
    <PageLayout
      breadcrumbs={[{ text: "CloudDeck", href: "/" }, { text: "S3", href: BASE }, { text: "Buckets", href: BASE }, { text: "Create bucket", href: `${BASE}/buckets/create` }]}
      navigation={svc && <S3Nav svc={svc} />}
    >
      <form onSubmit={(e) => (e.preventDefault(), submit())}>
        <Form
          header={<Header variant="h1">Create bucket</Header>}
          errorText={err ? (err as Error).message : undefined}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button formAction="none" variant="link" onClick={() => nav(BASE)}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} data-testid="submit">
                Create bucket
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {err instanceof ApiError && err.notSupported ? <ErrorAlert error={err} /> : null}
            <Container header={<Header variant="h2">General configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Region" description="Buckets are created in the region selected in the top bar.">
                  <Input value={region} disabled />
                </FormField>
                <FormField
                  label="Bucket name"
                  constraintText="Bucket names must be 3-63 characters, lowercase letters, numbers, dots and hyphens."
                  errorText={nameErr}
                  data-testid="field-bucket-name"
                >
                  <Input value={name} placeholder="my-bucket" onChange={(e) => setName(e.detail.value)} onBlur={() => setTouched(true)} />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="Keep multiple variants of an object in the same bucket.">Bucket Versioning</Header>}>
              <RadioGroup
                value={versioning}
                onChange={(e) => setVersioning(e.detail.value)}
                items={[
                  { value: "Suspended", label: "Disable" },
                  { value: "Enabled", label: "Enable" },
                ]}
              />
            </Container>
            <Container header={<Header variant="h2" description="Tags help you organize and track resources.">Tags - optional</Header>}>
              <TagEditor tags={tags} onChange={(e) => setTags([...e.detail.tags])} i18nStrings={tagEditorI18n} />
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </PageLayout>
  );
}
