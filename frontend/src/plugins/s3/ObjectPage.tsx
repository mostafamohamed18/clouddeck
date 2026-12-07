import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import { api, linkUrl } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader, useService } from "../../generic/hooks";
import { PageLayout } from "../../shell/Layout";
import { useApp } from "../../state";
import { prefixParts } from "./Bucket";
import { BASE, S3Nav, bucketHref, copyText, formatBytes, formatDate, objectHref, s3Uri } from "./common";

interface Head {
  ContentLength?: number;
  ContentType?: string;
  ETag?: string;
  LastModified?: string;
  StorageClass?: string;
  ServerSideEncryption?: string;
  VersionId?: string;
  Metadata?: Record<string, string>;
}

export default function ObjectPage() {
  const { bucket = "" } = useParams();
  const [q] = useSearchParams();
  const key = q.get("key") ?? "";
  const { svc } = useService("s3");
  const { flash } = useApp();
  const nav = useNavigate();
  const [del, setDel] = useState(false);
  const head = useLoader(() => api.invoke<Head>("s3", "HeadObject", { Bucket: bucket, Key: key }), [bucket, key]);
  const tags = useLoader(
    () => api.invoke<{ TagSet?: { Key: string; Value: string }[] }>("s3", "GetObjectTagging", { Bucket: bucket, Key: key }).then((r) => r.TagSet ?? []),
    [bucket, key],
  );
  const name = key.split("/").filter(Boolean).at(-1) ?? key;
  const folder = key.includes("/") ? key.slice(0, key.lastIndexOf("/") + 1) : "";
  const h = head.data;
  const kv = (label: string, v: React.ReactNode, testId?: string) => (
    <div>
      <Box variant="awsui-key-label">{label}</Box>
      <div data-testid={testId}>{v ?? "-"}</div>
    </div>
  );
  return (
    <PageLayout
      breadcrumbs={[
        { text: "CloudDeck", href: "/" },
        { text: "S3", href: BASE },
        { text: "Buckets", href: BASE },
        { text: bucket, href: bucketHref(bucket) },
        ...prefixParts(folder).map(([t, p]) => ({ text: t, href: bucketHref(bucket, p) })),
        { text: name, href: objectHref(bucket, key) },
      ]}
      navigation={svc && <S3Nav svc={svc} />}
    >
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="copy" onClick={async () => flash({ type: (await copyText(s3Uri(bucket, key))) ? "success" : "info", content: `S3 URI: ${s3Uri(bucket, key)}` })}>
                Copy S3 URI
              </Button>
              <Button onClick={() => setDel(true)} data-testid="delete-object">
                Delete
              </Button>
              <Button variant="primary" iconName="download" href={linkUrl("/api/plugins/s3/download", { bucket, key })} data-testid="download">
                Download
              </Button>
            </SpaceBetween>
          }
        >
          {name}
        </Header>
        {head.error ? <ErrorAlert error={head.error} onRetry={head.reload} /> : null}
        <Container header={<Header variant="h2">Object overview</Header>}>
          <ColumnLayout columns={3} variant="text-grid">
            {kv("Bucket", bucket)}
            {kv("Key", key, "object-key")}
            {kv("S3 URI", s3Uri(bucket, key))}
            {kv("Size", h ? formatBytes(h.ContentLength) : "…", "object-size")}
            {kv("Type", h?.ContentType)}
            {kv("Last modified", h ? formatDate(h.LastModified) : "…")}
            {kv("Entity tag (ETag)", h?.ETag)}
            {kv("Storage class", h ? (h.StorageClass ?? "STANDARD") : "…")}
            {kv("Server-side encryption", h?.ServerSideEncryption ?? (h ? "None" : "…"))}
            {h?.VersionId ? kv("Version ID", h.VersionId) : null}
          </ColumnLayout>
        </Container>
        <Table
          header={<Header variant="h2" counter={h?.Metadata ? `(${Object.keys(h.Metadata).length})` : undefined}>Metadata</Header>}
          items={Object.entries(h?.Metadata ?? {}).map(([k, v]) => ({ k, v }))}
          loading={head.loading}
          columnDefinitions={[
            { id: "k", header: "Key", cell: (i) => `x-amz-meta-${i.k}` },
            { id: "v", header: "Value", cell: (i) => i.v },
          ]}
          empty={<Box color="text-body-secondary">No user-defined metadata.</Box>}
        />
        {tags.error ? (
          <ErrorAlert error={tags.error} />
        ) : (
          <Table
            header={<Header variant="h2" counter={tags.data ? `(${tags.data.length})` : undefined}>Tags</Header>}
            items={tags.data ?? []}
            loading={tags.loading}
            columnDefinitions={[
              { id: "k", header: "Key", cell: (t) => t.Key },
              { id: "v", header: "Value", cell: (t) => t.Value },
            ]}
            empty={<Box color="text-body-secondary">No tags.</Box>}
          />
        )}
      </SpaceBetween>
      <DeleteModal
        visible={del}
        noun="Object"
        names={[key]}
        onCancel={() => setDel(false)}
        onConfirm={async () => {
          await api.invoke("s3", "DeleteObject", { Bucket: bucket, Key: key });
          flash({ type: "success", content: `Deleted ${s3Uri(bucket, key)}.` });
          nav(bucketHref(bucket, folder));
        }}
      />
    </PageLayout>
  );
}
