import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Header from "@cloudscape-design/components/header";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import TextFilter from "@cloudscape-design/components/text-filter";
import { useCollection } from "@cloudscape-design/collection-hooks";
import { api } from "../../api";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader, useService } from "../../generic/hooks";
import { PageLayout } from "../../shell/Layout";
import { useApp } from "../../state";
import { BASE, S3Nav, bucketHref, formatDate } from "./common";

interface Bucket {
  Name: string;
  CreationDate?: string;
  BucketRegion?: string;
}

export default function Buckets() {
  const { svc } = useService("s3");
  const { flash, region } = useApp();
  const nav = useNavigate();
  const { data, error, loading, reload } = useLoader(
    () => api.invoke<{ Buckets?: Bucket[] }>("s3", "ListBuckets", {}, { paginate: true }).then((r) => r.Buckets ?? []),
    [],
  );
  const [modal, setModal] = useState<"delete" | "empty" | null>(null);
  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } = useCollection(data ?? [], {
    filtering: { empty: "No buckets", noMatch: "No buckets match the filter" },
    pagination: { pageSize: 25 },
    sorting: { defaultState: { sortingColumn: { sortingField: "Name" } } },
    selection: { trackBy: "Name" },
  });
  const selected = (collectionProps.selectedItems ?? []) as Bucket[];
  const one = selected.length === 1 ? selected[0].Name : null;

  const empty = async () => {
    const r = await api.post<{ deleted: number; errors: string[] }>("/api/plugins/s3/delete-prefix", { bucket: one, prefix: "", emptyBucket: true });
    if (r.errors.length) throw new Error(`Some objects could not be deleted: ${r.errors.join("; ")}`);
    flash({ type: "success", content: `Emptied bucket "${one}" (${r.deleted} objects deleted).` });
    setModal(null);
  };
  const del = async () => {
    await api.invoke("s3", "DeleteBucket", { Bucket: one });
    flash({ type: "success", content: `Deleted bucket "${one}".` });
    setModal(null);
    reload();
  };

  return (
    <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }, { text: "S3", href: BASE }, { text: "Buckets", href: BASE }]} navigation={svc && <S3Nav svc={svc} />}>
      <SpaceBetween size="m">
        {error ? <ErrorAlert error={error} onRetry={reload} /> : null}
        <Table
          {...collectionProps}
          items={items}
          loading={loading}
          loadingText="Loading buckets"
          selectionType="single"
          variant="full-page"
          stickyHeader
          trackBy="Name"
          data-testid="bucket-table"
          header={
            <Header
              variant="awsui-h1-sticky"
              counter={data ? `(${data.length})` : undefined}
              description={`Buckets are containers for objects. Showing buckets of the connected endpoint (region ${region}).`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button iconName="refresh" ariaLabel="Refresh" onClick={reload} />
                  <ButtonDropdown
                    disabled={!one}
                    items={[
                      { id: "empty", text: "Empty" },
                      { id: "delete", text: "Delete" },
                    ]}
                    onItemClick={(e) => setModal(e.detail.id as "empty" | "delete")}
                    data-testid="bucket-actions"
                  >
                    Actions
                  </ButtonDropdown>
                  <Button variant="primary" onClick={() => nav(`${BASE}/buckets/create`)} data-testid="create-bucket">
                    Create bucket
                  </Button>
                </SpaceBetween>
              }
            >
              Buckets
            </Header>
          }
          filter={<TextFilter {...filterProps} filteringPlaceholder="Find buckets by name" countText={`${filteredItemsCount} matches`} />}
          pagination={<Pagination {...paginationProps} />}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              sortingField: "Name",
              cell: (b) => (
                <RLink to={bucketHref(b.Name)} data-testid="bucket-link">
                  {b.Name}
                </RLink>
              ),
            },
            { id: "region", header: "Region", cell: (b) => b.BucketRegion ?? "-" },
            { id: "created", header: "Creation date", sortingField: "CreationDate", cell: (b) => formatDate(b.CreationDate) },
          ]}
        />
      </SpaceBetween>
      {modal === "empty" && <DeleteModal
        visible
        verb="Empty"
        noun="Bucket"
        names={one ? [one] : []}
        confirmPhrase="permanently delete"
        warning="Emptying the bucket deletes all objects in it. Objects added while this runs may not be deleted."
        onCancel={() => setModal(null)}
        onConfirm={empty}
      />}
      {modal === "delete" && <DeleteModal
        visible
        noun="Bucket"
        names={one ? [one] : []}
        warning="A bucket must be empty before it can be deleted. Use Empty first if it still has objects."
        onCancel={() => setModal(null)}
        onConfirm={del}
      />}
    </PageLayout>
  );
}
