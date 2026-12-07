import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Form from "@cloudscape-design/components/form";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { api, type ApiError, type ResourceDef, type ServiceDetail } from "../api";
import { ErrorAlert, NotSupported } from "../components/Alerts";
import { PageLayout } from "../shell/Layout";
import { useApp } from "../state";
import { fromQuery, paramsFor, parentFrom, refLabel, toQuery } from "../util";
import { useService, useShape } from "./hooks";
import { OperationForm } from "./OperationForm";
import { clean, fieldErrorsFromServer, validate, validateConstraints, type Errors } from "./ShapeForm";
import { ServiceNav } from "./ServiceNav";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Scroll the first invalid field (or the error summary) into view. */
export function revealFirstError(errs: Errors) {
  requestAnimationFrame(() => {
    const first = Object.keys(errs)[0];
    const el =
      (first && document.querySelector(`[data-testid="field-${CSS.escape(first)}"]`)) ||
      document.querySelector('[data-testid="submit"]');
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

export default function ResourceForm({ mode }: { mode: "create" | "edit" }) {
  const { service = "", resource = "" } = useParams();
  const { svc, error } = useService(service);
  const r = svc?.resources.find((x) => x.id === resource);
  if (error) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><ErrorAlert error={error} /></PageLayout>;
  if (!svc || !r) return <PageLayout breadcrumbs={[{ text: "CloudDeck", href: "/" }]}><Box>Loading…</Box></PageLayout>;
  return <FormPage svc={svc} r={r} mode={mode} />;
}

function FormPage({ svc, r, mode }: { svc: ServiceDetail; r: ResourceDef; mode: "create" | "edit" }) {
  const loc = useLocation();
  const nav = useNavigate();
  const { flash, meta } = useApp();
  const ref = useMemo(() => fromQuery(loc.search), [loc.search]);
  const parent = parentFrom(ref);
  const op = mode === "create" ? r.createOp : r.updateOp;
  const { shape, error: shapeErr, refresh: refreshShape } = useShape(svc.name, op);
  const idParams = mode === "edit" ? paramsFor(r, op, ref) ?? {} : {};
  const [value, setValue] = useState<Record<string, any>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [submitErr, setSubmitErr] = useState<unknown>(null);

  // Initial values: parent params (create), identifiers + current values (edit).
  useEffect(() => {
    if (!shape?.root) return;
    const members = shape.shapes[shape.root].members ?? {};
    const init: Record<string, any> = {};
    for (const [k, v] of Object.entries(parent)) if (k in members) init[k] = v;
    Object.assign(init, idParams);
    setValue(init);
    if (mode === "edit" && r.getOp) {
      const gp = paramsFor(r, r.getOp, ref);
      if (gp)
        api
          .invoke(svc.name, r.getOp, { ...(r.defaults?.[r.getOp] ?? {}), ...gp })
          .then((g) => {
            const keys = Object.keys(g);
            const body = (keys.length === 1 && typeof g[keys[0]] === "object" ? g[keys[0]] : g) as Record<string, any>;
            const pre: Record<string, any> = {};
            for (const k of Object.keys(members)) {
              const t = shape.shapes[members[k].shape]?.type;
              if (k in body && body[k] !== null && (t !== "structure" || typeof body[k] === "object")) pre[k] = body[k];
            }
            setValue((cur) => ({ ...pre, ...cur }));
          })
          .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  const listHref = `/s/${svc.name}/r/${r.id}?${toQuery(Object.fromEntries(Object.entries(parent).map(([k, v]) => [`parent.${k}`, v])))}`;
  const label = mode === "edit" ? refLabel(ref, r) : "";
  const title = mode === "create" ? `Create ${r.singular.toLowerCase()}` : `Edit ${label}`;

  const submit = async () => {
    if (!shape?.root || !op) return;
    const body = clean(value);
    const errs = { ...validateConstraints(shape, body), ...validate(shape.shapes, shape.root, body) };
    setErrors(errs);
    if (Object.keys(errs).length) {
      revealFirstError(errs);
      return;
    }
    setBusy(true);
    setSubmitErr(null);
    try {
      await api.invoke(svc.name, op, body);
      flash({ type: "success", content: mode === "create" ? `${r.singular} created (${op}).` : `${r.singular} ${label} updated (${op}).` });
      nav(mode === "create" ? listHref : `/s/${svc.name}/r/${r.id}/item${loc.search}`);
    } catch (e) {
      setSubmitErr(e);
      const fe = fieldErrorsFromServer(shape, e);
      setErrors(fe);
      const ae = e as ApiError;
      // keep the error visible wherever the user is on the page
      flash({ type: ae.notSupported ? "info" : "error", header: ae.notSupported ? "Not supported by this emulator" : ae.code, content: ae.message });
      if (ae.partial) refreshShape(); // show the purple "won't work" mark on the field now
      revealFirstError(fe);
    } finally {
      setBusy(false);
    }
  };

  const breadcrumbs = [
    { text: "CloudDeck", href: "/" },
    { text: svc.shortName, href: `/s/${svc.name}` },
    { text: r.label, href: listHref },
    { text: mode === "create" ? "Create" : `Edit ${label}`, href: loc.pathname + loc.search },
  ];

  return (
    <PageLayout breadcrumbs={breadcrumbs} navigation={<ServiceNav svc={svc} />} contentType="form">
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Form
          header={<Header variant="h1" description={shape?.doc}>{title}</Header>}
          errorText={
            submitErr
              ? (submitErr as Error).message
              : Object.keys(errors).length
                ? `Fix the ${Object.keys(errors).length} highlighted field(s).`
                : undefined
          }
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" formAction="none" onClick={() => nav(-1)}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={meta?.readOnly} data-testid="submit">
                {mode === "create" ? `Create ${r.singular.toLowerCase()}` : "Save changes"}
              </Button>
            </SpaceBetween>
          }
        >
          <SpaceBetween size="l">
            {submitErr ? (submitErr as { notSupported?: boolean }).notSupported ? <NotSupported what={op!} error={submitErr} /> : <ErrorAlert error={submitErr} /> : null}
            {shapeErr ? <ErrorAlert error={shapeErr} /> : null}
            <Container header={<Header variant="h2" description={`Request parameters for ${op}`}>{r.singular} settings</Header>}>
              <OperationForm service={svc.name} shape={shape} value={value} onChange={setValue} errors={errors} locked={Object.keys(idParams)} />
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </PageLayout>
  );
}
