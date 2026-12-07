import { Link } from "react-router-dom";
import { RLink } from "../components/RLink";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { api, type Health } from "../api";
import { ErrorAlert } from "../components/Alerts";
import { useLoader } from "../generic/hooks";
import { PageLayout } from "../shell/Layout";
import { useApp } from "../state";

interface Count {
  service: string;
  resource: string;
  label: string;
  count: number | null;
  error: string | null;
}

function ServiceLinks({ names, empty }: { names: string[]; empty: string }) {
  const { serviceMap } = useApp();
  if (!names.length) return <Box color="text-body-secondary">{empty}</Box>;
  return (
    <ColumnLayout columns={2} variant="text-grid">
      {names.map((n) => (
        <RLink key={n} to={`/s/${n}`}>
          {serviceMap[n]?.shortName ?? n}
        </RLink>
      ))}
    </ColumnLayout>
  );
}

export default function Home() {
  const { recent, favorites, endpoint, region, services } = useApp();
  const health = useLoader(() => api.get<Health>("/api/health"), []);
  const counts = useLoader(() => api.get<Count[]>("/api/home/counts"), []);
  const supported = services.filter((s) => s.status === "supported").length;
  const h = health.data;

  return (
    <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}>
      <SpaceBetween size="l">
        <Header variant="h1" description={`Endpoint ${endpoint} · Region ${region}`}>
          Console Home
        </Header>
        <Grid gridDefinition={[{ colspan: { default: 12, m: 4 } }, { colspan: { default: 12, m: 4 } }, { colspan: { default: 12, m: 4 } }]}>
          <Container header={<Header variant="h2">Recently visited</Header>} fitHeight>
            <ServiceLinks names={recent.slice(0, 8)} empty="Services you open appear here." />
          </Container>
          <Container header={<Header variant="h2">Favorites</Header>} fitHeight>
            <ServiceLinks names={favorites} empty="Star services in the Services menu." />
          </Container>
          <Container
            fitHeight
            header={
              <Header variant="h2" actions={<Button iconName="refresh" variant="icon" ariaLabel="Refresh health" onClick={health.reload} />}>
                Backend health
              </Header>
            }
          >
            {health.error ? (
              <ErrorAlert error={health.error} />
            ) : (
              <KeyValuePairs
                columns={1}
                items={[
                  {
                    label: "Status",
                    value: !h ? (
                      <StatusIndicator type="loading">Checking</StatusIndicator>
                    ) : h.healthy ? (
                      <StatusIndicator type="success" data-testid="health-ok">Healthy</StatusIndicator>
                    ) : (
                      <StatusIndicator type="error">{h.reachable ? "Unhealthy" : "Unreachable"}</StatusIndicator>
                    ),
                  },
                  { label: "Backend", value: h ? `${h.type} · ${h.url}` : "-" },
                  { label: "Credentials", value: h?.credentialSource ?? "-" },
                  { label: "Services supported", value: services.length ? `${supported} of ${services.length}` : "-" },
                ]}
              />
            )}
          </Container>
        </Grid>
        <Container
          header={
            <Header
              variant="h2"
              description={`Key resources in ${region}`}
              actions={
                <Button
                  iconName="refresh"
                  ariaLabel="Refresh counts"
                  loading={counts.loading}
                  onClick={() => api.get<Count[]>("/api/home/counts?refresh=true").then((d) => counts.setData(d))}
                />
              }
            >
              Resource counts
            </Header>
          }
        >
          {counts.error ? (
            <ErrorAlert error={counts.error} onRetry={counts.reload} />
          ) : (
            <div className="cd-count-grid" data-testid="resource-counts">
              {(counts.data ?? []).map((c) => (
                <Link key={`${c.service}/${c.resource}`} to={`/s/${c.service}/r/${c.resource}`} className="cd-count">
                  <div className="cd-count-n">{c.count ?? "–"}</div>
                  <div className="cd-count-l">
                    {c.service} · {c.label}
                    {c.error ? ` (${c.error === "NotSupported" ? "not supported" : c.error})` : ""}
                  </div>
                </Link>
              ))}
              {counts.loading && !counts.data && <Box>Loading…</Box>}
            </div>
          )}
        </Container>
      </SpaceBetween>
    </PageLayout>
  );
}
