import { useState } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import { api } from "../../api";
import { GenericServiceRoutes } from "../../App";
import { ErrorAlert } from "../../components/Alerts";
import { RLink } from "../../components/RLink";
import { DeleteModal } from "../../generic/DeleteModal";
import { useLoader } from "../../generic/hooks";
import { useApp } from "../../state";
import { registerPlugin } from "../index";
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, type Service } from "../kit";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/ssm";
const S: Service = { name: "ssm", short: "Systems Manager", nav: [{ section: "Application Tools", links: [{ text: "Parameter Store", href: B }] }] };
const ssm = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("ssm", op, params);
const pHref = (n: string) => `${B}/parameter?name=${encodeURIComponent(n)}`;

function ParameterList() {
  return (
    <ListPage
      s={S}
      title="My parameters"
      testId="parameters"
      load={() => api.invoke<any>("ssm", "DescribeParameters", {}, { paginate: true, maxItems: 2000 }).then((r) => r.Parameters ?? [])}
      trackBy="Name"
      multi
      createText="Create parameter"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Parameter Store", href: B })}
      columns={[
        { id: "n", header: "Name", sortingField: "Name", cell: (p) => <RLink to={pHref(p.Name)} data-testid="parameter-link">{p.Name}</RLink> },
        { id: "t", header: "Tier", cell: (p) => p.Tier ?? "Standard" },
        { id: "ty", header: "Type", cell: (p) => p.Type },
        { id: "v", header: "Version", cell: (p) => p.Version },
        { id: "m", header: "Last modified", sortingField: "LastModifiedDate", cell: (p) => fmtDate(p.LastModifiedDate) },
      ]}
      remove={{ noun: "Parameter", name: (p) => p.Name, run: (p) => ssm("DeleteParameter", { Name: p.Name }) }}
    />
  );
}

function ParamForm({ existing }: { existing?: any }) {
  const nav = useNavigate();
  const [name, setName] = useState(existing?.Name ?? "");
  const [desc, setDesc] = useState(existing?.Description ?? "");
  const [tier, setTier] = useState(existing?.Tier ?? "Standard");
  const [type, setType] = useState(existing?.Type ?? "String");
  const [value, setValue] = useState(existing?.Value ?? "");
  const [kms, setKms] = useState(existing?.KeyId ?? "");
  const max = tier === "Advanced" ? 8192 : 4096;
  return (
    <FormPage
      s={S}
      title={existing ? `Edit parameter ${existing.Name}` : "Create parameter"}
      submitText={existing ? "Save changes" : "Create parameter"}
      crumbs={crumbs(S, { text: "Parameter Store", href: B }, { text: existing ? "Edit" : "Create parameter", href: location.pathname })}
      onCancel={() => nav(existing ? pHref(existing.Name) : B)}
      validate={() =>
        !/^\/?[a-zA-Z0-9_.\-/]{1,2048}$/.test(name) ? "Name: letters, digits and _ . - /; hierarchies start with /." : !value ? "Value is required." : value.length > max ? `Value is longer than ${max} characters (${tier} tier).` : null
      }
      onSubmit={async () => {
        const p: Record<string, unknown> = { Name: name, Value: value, Type: type, Tier: tier, Overwrite: !!existing };
        if (desc) p.Description = desc;
        if (type === "SecureString" && kms) p.KeyId = kms;
        await ssm("PutParameter", p);
        nav(pHref(name));
      }}
    >
      <Container header={<Header variant="h2">Parameter details</Header>}>
        <SpaceBetween size="l">
          <FormField label="Name" description="Use / to build a hierarchy, e.g. /prod/app/db-url." data-testid="field-name">
            <Input value={name} disabled={!!existing} onChange={(e) => setName(e.detail.value)} />
          </FormField>
          <FormField label="Description - optional">
            <Input value={desc} onChange={(e) => setDesc(e.detail.value)} />
          </FormField>
          <FormField label="Tier">
            <RadioGroup value={tier} onChange={(e) => setTier(e.detail.value)} items={[{ value: "Standard", label: "Standard", description: "Up to 4 KB." }, { value: "Advanced", label: "Advanced", description: "Up to 8 KB." }]} />
          </FormField>
          <FormField label="Type">
            <RadioGroup
              value={type}
              onChange={(e) => setType(e.detail.value)}
              items={[
                { value: "String", label: "String", description: "Any text." },
                { value: "StringList", label: "StringList", description: "Comma-separated values." },
                { value: "SecureString", label: "SecureString", description: "Encrypted with a KMS key." },
              ]}
            />
          </FormField>
          {type === "SecureString" && (
            <FormField label="KMS key - optional" description="Empty uses the default key.">
              <Input value={kms} onChange={(e) => setKms(e.detail.value)} placeholder="alias/my-key" />
            </FormField>
          )}
          <FormField label="Value" constraintText={`${value.length}/${max} characters`} data-testid="field-value">
            <Textarea value={value} onChange={(e) => setValue(e.detail.value)} rows={4} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function EditParameter() {
  const [qs] = useSearchParams();
  const name = qs.get("name") ?? "";
  const p = useLoader(async () => {
    const meta = (await ssm("DescribeParameters", { ParameterFilters: [{ Key: "Name", Values: [name] }] })).Parameters?.[0] ?? {};
    const v = (await ssm("GetParameter", { Name: name, WithDecryption: true })).Parameter;
    return { ...meta, ...v };
  }, [name]);
  if (p.error) return <Page s={S} crumbs={crumbs(S)}><ErrorAlert error={p.error} /></Page>;
  return p.data ? <ParamForm existing={p.data} /> : null;
}

function ParameterDetail() {
  const [qs] = useSearchParams();
  const name = qs.get("name") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const [show, setShow] = useState(false);
  const [del, setDel] = useState(false);
  const p = useLoader(() => ssm("GetParameter", { Name: name, WithDecryption: true }).then((r) => r.Parameter), [name]);
  const meta = useLoader(() => ssm("DescribeParameters", { ParameterFilters: [{ Key: "Name", Values: [name] }] }).then((r) => r.Parameters?.[0] ?? {}), [name]);
  const hist = useLoader(() => api.invoke<any>("ssm", "GetParameterHistory", { Name: name, WithDecryption: true }, { paginate: true }).then((r) => (r.Parameters ?? []).slice().reverse()), [name]);
  const secure = p.data?.Type === "SecureString";
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Parameter Store", href: B }, { text: name, href: pHref(name) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={() => setDel(true)} data-testid="delete-parameter">
                Delete
              </Button>
              <Button variant="primary" onClick={() => nav(`${B}/edit?name=${encodeURIComponent(name)}`)} data-testid="edit-parameter">
                Edit
              </Button>
            </SpaceBetween>
          }
        >
          {name}
        </Header>
        {p.error ? <ErrorAlert error={p.error} onRetry={p.reload} /> : null}
        <Tabs
          tabs={[
            {
              id: "overview",
              label: "Overview",
              content: (
                <Section title="Parameter details" actions={secure ? <Button onClick={() => setShow(!show)}>{show ? "Hide" : "Show decrypted value"}</Button> : undefined}>
                  <KV
                    columns={3}
                    items={[
                      ["Name", name],
                      ["Description", meta.data?.Description],
                      ["Tier", meta.data?.Tier ?? "Standard"],
                      ["Type", p.data?.Type],
                      ["Data type", p.data?.DataType],
                      ["Version", p.data?.Version, "parameter-version"],
                      ["Last modified", fmtDate(p.data?.LastModifiedDate)],
                      ["ARN", p.data?.ARN],
                      ["Value", secure && !show ? "••••••••" : <span style={{ whiteSpace: "pre-wrap" }}>{p.data?.Value}</span>, "parameter-value"],
                    ]}
                  />
                </Section>
              ),
            },
            {
              id: "history",
              label: "History",
              content: (
                <Table
                  header={<Header variant="h2" counter={`(${hist.data?.length ?? 0})`}>History</Header>}
                  loading={hist.loading}
                  items={hist.data ?? []}
                  columnDefinitions={[
                    { id: "v", header: "Version", cell: (h: any) => h.Version },
                    { id: "m", header: "Last modified", cell: (h: any) => fmtDate(h.LastModifiedDate) },
                    { id: "val", header: "Value", cell: (h: any) => (h.Type === "SecureString" && !show ? "••••••••" : h.Value) },
                    { id: "u", header: "Modified by", cell: (h: any) => h.LastModifiedUser ?? "-" },
                  ]}
                  empty={<Box color="text-body-secondary">No history.</Box>}
                />
              ),
            },
          ]}
        />
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="Parameter"
          names={[name]}
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await ssm("DeleteParameter", { Name: name });
            flash({ type: "success", content: `Deleted parameter ${name}.` });
            nav(B);
          }}
        />
      )}
    </Page>
  );
}

function SsmRoutes() {
  return (
    <Routes>
      <Route index element={<ParameterList />} />
      <Route path="create" element={<ParamForm />} />
      <Route path="edit" element={<EditParameter />} />
      <Route path="parameter" element={<ParameterDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "ssm", Routes: SsmRoutes });
