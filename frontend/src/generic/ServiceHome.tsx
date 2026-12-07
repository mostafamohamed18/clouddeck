import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { RLink } from "../components/RLink";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import TextFilter from "@cloudscape-design/components/text-filter";
import { useCollection } from "@cloudscape-design/collection-hooks";
import type { ResourceDef } from "../api";
import { ErrorAlert, NotSupported } from "../components/Alerts";
import { PageLayout } from "../shell/Layout";
import { Star } from "../shell/ServicesMenu";
import { useApp } from "../state";
import { useService } from "./hooks";
import { ServiceNav } from "./ServiceNav";
import { SupportBadge } from "./ApiExplorer";

/** Generic service overview: support summary + every derived resource type. */
export default function ServiceHome() {
  const { service = "" } = useParams();
  const { svc, error } = useService(service);
  const { visit, favorites, toggleFavorite } = useApp();
  const nav = useNavigate();
  useEffect(() => visit(service), [service, visit]);
  const { items, collectionProps, filterProps, filteredItemsCount } = useCollection(svc?.resources ?? [], {
    filtering: { fields: ["label", "listOp"] },
    sorting: {},
  });
  if (error) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><ErrorAlert error={error} /></PageLayout>;
  if (!svc) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><Box>Loading…</Box></PageLayout>;
  const counts = { supported: 0, unsupported: 0, other: 0 };
  for (const o of svc.operations) {
    if (o.status === "supported") counts.supported++;
    else if (o.status === "unsupported") counts.unsupported++;
    else counts.other++;
  }
  return (
    <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }, { text: svc.shortName, href: `/s/${service}` }]} navigation={<ServiceNav svc={svc} />}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          description={svc.fullName}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Star on={favorites.includes(svc.name)} onClick={() => toggleFavorite(svc.name)} label={svc.shortName} />
              <Button
                href={`/s/${service}/explorer`}
                onFollow={(e) => {
                  e.preventDefault();
                  nav(`/s/${service}/explorer`);
                }}
              >
                API Explorer
              </Button>
            </SpaceBetween>
          }
        >
          {svc.shortName}
        </Header>
        {svc.status === "unsupported" && <NotSupported what={svc.fullName} />}
        <Container header={<Header variant="h2">Emulator support</Header>}>
          <ColumnLayout columns={4} variant="text-grid">
            <div>
              <Box variant="awsui-key-label">Service</Box>
              <SupportBadge status={svc.status} />
            </div>
            <div>
              <Box variant="awsui-key-label">Operations supported</Box>
              <Box variant="awsui-value-large">{counts.supported}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Not supported (501)</Box>
              <Box variant="awsui-value-large">{counts.unsupported}</Box>
            </div>
            <div>
              <Box variant="awsui-key-label">Not verified</Box>
              <Box variant="awsui-value-large">{counts.other}</Box>
            </div>
          </ColumnLayout>
        </Container>
        <Table<ResourceDef>
          {...collectionProps}
          items={items}
          header={<Header counter={`(${svc.resources.length})`} description="Resource types derived from the service API model">Resource types</Header>}
          filter={<TextFilter {...filterProps} filteringPlaceholder="Find resource types" countText={`${filteredItemsCount} matches`} />}
          columnDefinitions={[
            { id: "label", header: "Resource type", sortingField: "label", cell: (r) => <RLink to={`/s/${service}/r/${r.id}`}>{r.label}</RLink> },
            { id: "list", header: "List operation", cell: (r) => r.listOp },
            { id: "needs", header: "Requires", cell: (r) => r.listRequires.join(", ") || "-" },
            { id: "crud", header: "Create / Delete", cell: (r) => `${r.createOp ?? "-"} / ${r.deleteOp ?? "-"}` },
          ]}
          empty={<Box textAlign="center">No listable resource types. Use the API Explorer.</Box>}
        />
      </SpaceBetween>
    </PageLayout>
  );
}
