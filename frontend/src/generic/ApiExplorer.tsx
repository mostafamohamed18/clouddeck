import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import Alert from "@cloudscape-design/components/alert";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { api, type OperationInfo } from "../api";
import { ErrorAlert, NotSupported } from "../components/Alerts";
import { JsonView } from "../components/JsonView";
import { PageLayout } from "../shell/Layout";
import { useApp } from "../state";
import { useService, useShape } from "./hooks";
import { OperationForm } from "./OperationForm";
import { clean, fieldErrorsFromServer, validate, validateConstraints, type Errors } from "./ShapeForm";
import { revealFirstError } from "./ResourceForm";
import { ServiceNav } from "./ServiceNav";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function SupportBadge({ status }: { status: OperationInfo["status"] }) {
  if (status === "supported") return <StatusIndicator type="success">Supported</StatusIndicator>;
  if (status === "unsupported") return <StatusIndicator type="stopped">Not supported</StatusIndicator>;
  return <StatusIndicator type="pending">Not verified</StatusIndicator>;
}

export default function ApiExplorer() {
  const { service = "" } = useParams();
  const [search, setSearch] = useSearchParams();
  const { svc, error } = useService(service);
  const { meta, visit } = useApp();
  const opName = search.get("op") ?? "";
  const op = svc?.operations.find((o) => o.name === opName) ?? null;
  const { shape, refresh: refreshShape } = useShape(service, op?.name);
  const [value, setValue] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [paginate, setPaginate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; data: unknown; ms: number } | null>(null);
  useEffect(() => visit(service), [service, visit]);
  useEffect(() => {
    setValue({});
    setErrors({});
    setResult(null);
  }, [opName]);

  const options: SelectProps.OptionGroup[] = useMemo(() => {
    if (!svc) return [];
    const mk = (o: OperationInfo): SelectProps.Option => ({
      value: o.name,
      label: o.name,
      tags: [o.status === "supported" ? "supported" : o.status === "unsupported" ? "not supported" : "unverified"],
      disabled: false,
    });
    return [
      { label: "Read operations", options: svc.operations.filter((o) => o.read).map(mk) },
      { label: "Write operations", options: svc.operations.filter((o) => !o.read).map(mk) },
    ];
  }, [svc]);

  const run = async () => {
    if (!op || !shape) return;
    const body = clean(value);
    if (shape.root) {
      const errs = { ...validateConstraints(shape, body), ...validate(shape.shapes, shape.root, body) };
      setErrors(errs);
      if (Object.keys(errs).length) {
        revealFirstError(errs);
        return;
      }
    }
    setBusy(true);
    const t0 = performance.now();
    try {
      const data = await api.invoke(service, op.name, body, { paginate: op.paginated && paginate, maxItems: 1000 });
      setResult({ ok: true, data, ms: Math.round(performance.now() - t0) });
    } catch (e) {
      setResult({ ok: false, data: e, ms: Math.round(performance.now() - t0) });
      setErrors(fieldErrorsFromServer(shape, e));
      if ((e as { partial?: boolean }).partial) refreshShape();
    } finally {
      setBusy(false);
      // the response is below the form: bring it into view
      requestAnimationFrame(() =>
        document.querySelector('[data-testid="explorer-response"]')?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    }
  };

  if (error) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><ErrorAlert error={error} /></PageLayout>;
  if (!svc) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><Box>Loading…</Box></PageLayout>;
  const readOnlyBlocked = meta?.readOnly && op && !op.read;

  return (
    <PageLayout
      breadcrumbs={[
        { text: "CloudDeck", href: "/" },
        { text: svc.shortName, href: `/s/${service}` },
        { text: "API Explorer", href: `/s/${service}/explorer` },
      ]}
      navigation={<ServiceNav svc={svc} />}
    >
      <SpaceBetween size="l">
        <Header variant="h1" description={`Call any of the ${svc.operations.length} ${svc.shortName} operations against the connected endpoint.`}>
          API Explorer
        </Header>
        <Container>
          <ColumnLayout columns={2}>
            <FormField label="Operation">
              <Select
                data-testid="op-select"
                selectedOption={op ? { value: op.name, label: op.name } : null}
                options={options}
                filteringType="auto"
                placeholder="Choose an operation"
                virtualScroll
                onChange={(e) => {
                  const n = new URLSearchParams(search);
                  n.set("op", e.detail.selectedOption.value!);
                  setSearch(n, { replace: true });
                }}
              />
            </FormField>
            {op && (
              <SpaceBetween size="xs">
                <Box variant="awsui-key-label">Support</Box>
                <SpaceBetween direction="horizontal" size="xs">
                  <SupportBadge status={op.status} />
                  <Badge color={op.read ? "green" : "red"}>{op.read ? "read" : "write"}</Badge>
                  {op.paginated && <Badge>paginated</Badge>}
                </SpaceBetween>
              </SpaceBetween>
            )}
          </ColumnLayout>
        </Container>
        {op && (
          <Container
            header={
              <Header
                variant="h2"
                description={op.doc}
                actions={
                  <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                    {op.paginated && (
                      <Checkbox checked={paginate} onChange={(e) => setPaginate(e.detail.checked)}>
                        Fetch all pages
                      </Checkbox>
                    )}
                    <Button variant="primary" onClick={run} loading={busy} disabled={!!readOnlyBlocked} data-testid="run">
                      Run
                    </Button>
                  </SpaceBetween>
                }
              >
                {op.name}
              </Header>
            }
          >
            <SpaceBetween size="m">
              {readOnlyBlocked && <Alert type="warning">Write operations are disabled in read-only mode.</Alert>}
              {!op.read && !readOnlyBlocked && <Alert type="warning">This is a write operation; it changes resources in the emulator.</Alert>}
              <OperationForm service={service} shape={shape} value={value} onChange={setValue} errors={errors} />
            </SpaceBetween>
          </Container>
        )}
        {result && (
          <Container data-testid="explorer-response" header={<Header variant="h2" description={`${result.ms} ms`}>Response</Header>}>
            {result.ok ? (
              <JsonView value={result.data} testId="explorer-result" />
            ) : (result.data as { notSupported?: boolean }).notSupported ? (
              <NotSupported what={op?.name} error={result.data} />
            ) : (
              <ErrorAlert error={result.data} />
            )}
          </Container>
        )}
      </SpaceBetween>
    </PageLayout>
  );
}
