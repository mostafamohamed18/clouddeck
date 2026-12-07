import { useParams, useSearchParams } from "react-router-dom";
import BreadcrumbGroup from "@cloudscape-design/components/breadcrumb-group";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs from "@cloudscape-design/components/tabs";
import { useService } from "../../generic/hooks";
import { PageLayout, useFollow } from "../../shell/Layout";
import { useApp } from "../../state";
import { ObjectsTab } from "./Objects";
import { PermissionsTab, PropertiesTab } from "./Settings";
import { BASE, S3Nav, bucketHref, copyText, s3Uri } from "./common";

/** "a/b/" -> [["a","a/"],["b","a/b/"]] */
export function prefixParts(prefix: string): [string, string][] {
  const parts = prefix.split("/").filter(Boolean);
  return parts.map((p, i) => [p, parts.slice(0, i + 1).join("/") + "/"]);
}

export default function BucketPage() {
  const { bucket = "" } = useParams();
  const [q, setQ] = useSearchParams();
  const prefix = q.get("prefix") ?? "";
  const tab = q.get("tab") ?? "objects";
  const { svc } = useService("s3");
  const { flash } = useApp();
  const follow = useFollow();
  const crumbs = [
    { text: "CloudDeck", href: "/" },
    { text: "S3", href: BASE },
    { text: "Buckets", href: BASE },
    { text: bucket, href: bucketHref(bucket) },
    ...prefixParts(prefix).map(([t, p]) => ({ text: t, href: bucketHref(bucket, p) })),
  ];
  return (
    <PageLayout breadcrumbs={crumbs} navigation={svc && <S3Nav svc={svc} />}>
      <SpaceBetween size="m">
        <Header
          variant="h1"
          description={prefix ? <BreadcrumbGroup items={crumbs.slice(3)} onFollow={follow} ariaLabel="Folder path" /> : undefined}
          actions={
            <Button
              iconName="copy"
              onClick={async () => flash({ type: (await copyText(s3Uri(bucket, prefix))) ? "success" : "info", content: `S3 URI: ${s3Uri(bucket, prefix)}` })}
            >
              Copy S3 URI
            </Button>
          }
        >
          {prefix ? prefixParts(prefix).at(-1)![0] + "/" : bucket}
        </Header>
        <Tabs
          activeTabId={tab}
          onChange={(e) => {
            const n = new URLSearchParams(q);
            n.set("tab", e.detail.activeTabId);
            setQ(n, { replace: true });
          }}
          tabs={[
            { id: "objects", label: "Objects", content: <ObjectsTab bucket={bucket} prefix={prefix} /> },
            { id: "properties", label: "Properties", content: <PropertiesTab bucket={bucket} /> },
            { id: "permissions", label: "Permissions", content: <PermissionsTab bucket={bucket} /> },
          ]}
        />
      </SpaceBetween>
    </PageLayout>
  );
}
