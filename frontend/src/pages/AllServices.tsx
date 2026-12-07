import { RLink } from "../components/RLink";
import { useCollection } from "@cloudscape-design/collection-hooks";
import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";
import Pagination from "@cloudscape-design/components/pagination";
import PropertyFilter from "@cloudscape-design/components/property-filter";
import Table from "@cloudscape-design/components/table";
import type { ServiceSummary } from "../api";
import { SupportBadge } from "../generic/ApiExplorer";
import { PageLayout } from "../shell/Layout";
import { Star } from "../shell/ServicesMenu";
import { useApp } from "../state";

export default function AllServices() {
  const { services, favorites, toggleFavorite } = useApp();
  const { items, collectionProps, propertyFilterProps, paginationProps, filteredItemsCount } = useCollection(services, {
    propertyFiltering: {
      filteringProperties: [
        { key: "shortName", propertyLabel: "Name", groupValuesLabel: "Names", operators: [":", "="] },
        { key: "name", propertyLabel: "API name", groupValuesLabel: "API names", operators: [":", "="] },
        { key: "category", propertyLabel: "Category", groupValuesLabel: "Categories", operators: ["=", "!="] },
        { key: "status", propertyLabel: "Support", groupValuesLabel: "Support values", operators: ["=", "!="] },
      ],
      empty: <Box textAlign="center">No services</Box>,
      noMatch: <Box textAlign="center">No matches</Box>,
    },
    pagination: { pageSize: 50 },
    sorting: { defaultState: { sortingColumn: { sortingField: "shortName" } } },
  });
  return (
    <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }, { text: "All services", href: "/services" }]} contentType="table">
      <Table<ServiceSummary>
        {...collectionProps}
        variant="full-page"
        stickyHeader
        items={items}
        header={<Header variant="awsui-h1-sticky" counter={`(${services.length})`}>All services</Header>}
        filter={<PropertyFilter {...propertyFilterProps} countText={`${filteredItemsCount} matches`} filteringPlaceholder="Find services" />}
        pagination={<Pagination {...paginationProps} />}
        columnDefinitions={[
          { id: "fav", header: "", width: 50, cell: (s) => <Star on={favorites.includes(s.name)} onClick={() => toggleFavorite(s.name)} label={s.shortName} /> },
          { id: "shortName", header: "Name", sortingField: "shortName", cell: (s) => <RLink to={`/s/${s.name}`}>{s.shortName}</RLink> },
          { id: "fullName", header: "Full name", sortingField: "fullName", cell: (s) => s.fullName },
          { id: "name", header: "API name", sortingField: "name", cell: (s) => <code>{s.name}</code> },
          { id: "category", header: "Category", sortingField: "category", cell: (s) => s.category },
          { id: "status", header: "Support", sortingField: "status", cell: (s) => <SupportBadge status={s.status} /> },
        ]}
      />
    </PageLayout>
  );
}
