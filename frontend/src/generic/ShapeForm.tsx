// Forms generated from botocore input shapes: required fields first, nested
// structures, enums as dropdowns, and a JSON fallback for anything deep/recursive.
import { useEffect, useState } from "react";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Textarea from "@cloudscape-design/components/textarea";
import Toggle from "@cloudscape-design/components/toggle";
import type { FeatureGap, InputShape, ShapeDef } from "../api";
import { GapNote } from "../components/FeatureGap";
import { humanize } from "../util";

/* eslint-disable @typescript-eslint/no-explicit-any */
type V = any;
type Shapes = Record<string, ShapeDef>;
export type Errors = Record<string, string>;

const MAX_DEPTH = 4;
const SCALARS = new Set(["string", "integer", "long", "float", "double", "boolean", "timestamp", "blob"]);
const LONG_TEXT = /(policy|document|definition|template|body|script|code|query|expression|payload|content)$/i;

// ------------------------------------------------------------------ helpers
export function isEmpty(v: V): boolean {
  if (v === undefined || v === null || v === "") return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v).length === 0;
  return false;
}

/** Drop empty values so optional fields are omitted from the request. */
export function clean(v: V): V {
  if (Array.isArray(v)) {
    const a = v.map(clean).filter((x) => !isEmpty(x));
    return a;
  }
  if (v && typeof v === "object") {
    const o: Record<string, V> = {};
    for (const [k, x] of Object.entries(v)) {
      const c = clean(x);
      if (!isEmpty(c) || typeof c === "boolean" || typeof c === "number") o[k] = c;
    }
    return o;
  }
  return v;
}

/** Validate required members + simple constraints. Keys are dotted paths. */
export function validate(shapes: Shapes, name: string, v: V, path = "", depth = 0, seen: string[] = []): Errors {
  const s = shapes[name];
  const errs: Errors = {};
  if (!s || depth > 8 || seen.includes(name)) return errs;
  if (s.type === "structure") {
    for (const r of s.required ?? []) {
      if (isEmpty(v?.[r]) && typeof v?.[r] !== "boolean" && typeof v?.[r] !== "number")
        errs[path ? `${path}.${r}` : r] = "Required";
    }
    for (const [m, def] of Object.entries(s.members ?? {})) {
      if (v && v[m] !== undefined) Object.assign(errs, validate(shapes, def.shape, v[m], path ? `${path}.${m}` : m, depth + 1, [...seen, name]));
    }
  } else if (s.type === "list" && Array.isArray(v)) {
    if (s.min && v.length < s.min) errs[path] = `At least ${s.min} item(s)`;
    v.forEach((x, i) => Object.assign(errs, validate(shapes, s.member!, x, `${path}[${i}]`, depth + 1, [...seen, name])));
  } else if (s.type === "string" && typeof v === "string" && v !== "") {
    if (s.min && v.length < s.min) errs[path] = `Minimum length ${s.min}`;
    else if (s.max && v.length > s.max) errs[path] = `Maximum length ${s.max}`;
  } else if ((s.type === "integer" || s.type === "long") && typeof v === "number") {
    if (s.min !== undefined && v < s.min) errs[path] = `Minimum ${s.min}`;
    else if (s.max !== undefined && v > s.max) errs[path] = `Maximum ${s.max}`;
  }
  return errs;
}

/** Rules from the shape's constraints (e.g. CreateVpc needs CidrBlock or Ipv4IpamPoolId). */
export function validateConstraints(shape: InputShape, v: Record<string, V>): Errors {
  const errs: Errors = {};
  for (const group of shape.constraints?.oneOf ?? []) {
    if (group.every((m) => isEmpty(v?.[m]))) {
      const msg = `Provide ${group.map(humanize).join(" or ")}`;
      for (const m of group) errs[m] = msg;
    }
  }
  return errs;
}

/** Highlight top-level fields a server error names, e.g. "Either 'cidrBlock' or ...". */
export function fieldErrorsFromServer(shape: InputShape | null, err: unknown): Errors {
  const msg = (err as { message?: string })?.message ?? "";
  const http = (err as { http?: number })?.http ?? 0;
  if (!shape?.root || !msg || http < 400 || http >= 500) return {};
  const errs: Errors = {};
  for (const m of Object.keys(shape.shapes[shape.root].members ?? {})) {
    // Only distinctive names (camelCase / long) to avoid matching ordinary words like "name".
    if (m.length < 6 && !/[a-z][A-Z]/.test(m)) continue;
    if (new RegExp(`\\b${m}\\b`, "i").test(msg)) errs[m] = msg;
  }
  return errs;
}

function shortDoc(d: string) {
  if (!d) return undefined;
  const first = d.split(/(?<=\.)\s/)[0];
  return first.length > 220 ? first.slice(0, 219) + "…" : first;
}

// ------------------------------------------------------------------ JSON fallback
function JsonField({ value, onChange, invalid }: { value: V; onChange: (v: V) => void; invalid?: boolean }) {
  const [text, setText] = useState(() => (value === undefined ? "" : JSON.stringify(value, null, 2)));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    // keep in sync when the value is replaced from outside (e.g. form reset)
    try {
      if (JSON.stringify(JSON.parse(text || "null")) !== JSON.stringify(value ?? null)) {
        setText(value === undefined ? "" : JSON.stringify(value, null, 2));
      }
    } catch {
      /* user is mid-edit */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <SpaceBetween size="xxs">
      <Textarea
        value={text}
        rows={Math.min(14, Math.max(3, text.split("\n").length))}
        invalid={invalid || !!err}
        placeholder="JSON"
        onChange={(e) => {
          setText(e.detail.value);
          if (!e.detail.value.trim()) {
            setErr(null);
            onChange(undefined);
            return;
          }
          try {
            onChange(JSON.parse(e.detail.value));
            setErr(null);
          } catch (x) {
            setErr(String((x as Error).message));
          }
        }}
      />
      {err && <Box color="text-status-error" fontSize="body-s">Invalid JSON: {err}</Box>}
    </SpaceBetween>
  );
}

// ------------------------------------------------------------------ field input
interface FieldProps {
  shapes: Shapes;
  shape: string;
  name: string;
  value: V;
  onChange: (v: V) => void;
  path: string;
  errors: Errors;
  depth: number;
  seen: string[];
  sensitive?: boolean;
  required?: boolean;
  disabled?: boolean;
  gaps?: FeatureGap[];
}

function FieldInput(p: FieldProps) {
  const s = p.shapes[p.shape];
  if (!s) return <JsonField value={p.value} onChange={p.onChange} />;
  const invalid = !!p.errors[p.path];
  const deep = p.depth > MAX_DEPTH || p.seen.includes(p.shape);

  switch (s.type) {
    case "string":
      if (s.enum) {
        const opts = [...(p.required ? [] : [{ label: "Not set", value: "" }]), ...s.enum.map((e) => ({ label: e, value: e }))];
        return (
          <Select
            disabled={p.disabled}
            invalid={invalid}
            selectedOption={opts.find((o) => o.value === (p.value ?? "")) ?? null}
            options={opts}
            placeholder="Choose a value"
            filteringType={opts.length > 8 ? "auto" : "none"}
            onChange={(e) => p.onChange(e.detail.selectedOption.value || undefined)}
          />
        );
      }
      if (LONG_TEXT.test(p.name) || (s.max ?? 0) > 2048)
        return <Textarea disabled={p.disabled} invalid={invalid} value={p.value ?? ""} rows={6} onChange={(e) => p.onChange(e.detail.value)} />;
      return (
        <Input
          disabled={p.disabled}
          invalid={invalid}
          type={p.sensitive ? "password" : "text"}
          value={p.value ?? ""}
          onChange={(e) => p.onChange(e.detail.value)}
        />
      );
    case "blob":
      return <Textarea disabled={p.disabled} invalid={invalid} value={p.value ?? ""} rows={4} placeholder="Text content" onChange={(e) => p.onChange(e.detail.value)} />;
    case "integer":
    case "long":
    case "float":
    case "double":
      return (
        <Input
          disabled={p.disabled}
          invalid={invalid}
          type="number"
          inputMode={s.type === "integer" || s.type === "long" ? "numeric" : "decimal"}
          value={p.value === undefined || p.value === null ? "" : String(p.value)}
          onChange={(e) => p.onChange(e.detail.value === "" ? undefined : Number(e.detail.value))}
        />
      );
    case "boolean":
      if (p.required) return <Toggle disabled={p.disabled} checked={!!p.value} onChange={(e) => p.onChange(e.detail.checked)}>{p.value ? "true" : "false"}</Toggle>;
      {
        const opts = [
          { label: "Not set", value: "" },
          { label: "true", value: "true" },
          { label: "false", value: "false" },
        ];
        return (
          <Select
            disabled={p.disabled}
            selectedOption={opts.find((o) => o.value === (p.value === undefined ? "" : String(p.value)))!}
            options={opts}
            onChange={(e) => p.onChange(e.detail.selectedOption.value === "" ? undefined : e.detail.selectedOption.value === "true")}
          />
        );
      }
    case "timestamp":
      return <Input disabled={p.disabled} invalid={invalid} value={p.value ?? ""} placeholder="YYYY-MM-DDThh:mm:ssZ" onChange={(e) => p.onChange(e.detail.value)} />;
    case "structure":
      if (deep) return <JsonField value={p.value} onChange={p.onChange} invalid={invalid} />;
      return (
        <Container variant="stacked">
          <StructureFields {...p} value={p.value ?? {}} seen={[...p.seen, p.shape]} depth={p.depth + 1} />
        </Container>
      );
    case "list":
      return <ListField {...p} def={s} invalid={invalid} deep={deep} />;
    case "map":
      return <MapField {...p} def={s} deep={deep} />;
    default:
      return <JsonField value={p.value} onChange={p.onChange} invalid={invalid} />;
  }
}

function ListField(p: FieldProps & { def: ShapeDef; invalid: boolean; deep: boolean }) {
  const memberShape = p.shapes[p.def.member!];
  const items: V[] = Array.isArray(p.value) ? p.value : [];
  if (p.deep || !memberShape || (!SCALARS.has(memberShape.type) && memberShape.type !== "structure"))
    return <JsonField value={p.value} onChange={p.onChange} invalid={p.invalid} />;
  const set = (i: number, v: V) => p.onChange(items.map((x, j) => (j === i ? v : x)));
  const remove = (i: number) => p.onChange(items.filter((_, j) => j !== i));
  if (SCALARS.has(memberShape.type)) {
    return (
      <AttributeEditor
        items={items.map((v) => ({ v }))}
        definition={[
          {
            control: (_it, i) => (
              <FieldInput {...p} shape={p.def.member!} value={items[i]} onChange={(v) => set(i, v)} path={`${p.path}[${i}]`} required />
            ),
          },
        ]}
        addButtonText="Add item"
        removeButtonText="Remove"
        onAddButtonClick={() => p.onChange([...items, undefined])}
        onRemoveButtonClick={(e) => remove(e.detail.itemIndex)}
        empty="No items"
      />
    );
  }
  return (
    <SpaceBetween size="s">
      {items.map((it, i) => (
        <Container
          key={i}
          header={
            <Header variant="h3" actions={<Button formAction="none" onClick={() => remove(i)}>Remove</Button>}>
              {humanize(p.name)} {i + 1}
            </Header>
          }
        >
          <StructureFields
            {...p}
            shape={p.def.member!}
            value={it ?? {}}
            onChange={(v) => set(i, v)}
            path={`${p.path}[${i}]`}
            seen={[...p.seen, p.shape]}
            depth={p.depth + 1}
          />
        </Container>
      ))}
      <Button formAction="none" iconName="add-plus" onClick={() => p.onChange([...items, {}])}>
        Add {humanize(p.name).replace(/s$/, "").toLowerCase()}
      </Button>
    </SpaceBetween>
  );
}

function MapField(p: FieldProps & { def: ShapeDef; deep: boolean }) {
  const valShape = p.shapes[p.def.value!];
  const toRows = (v: V) => Object.entries((v as Record<string, V>) ?? {}).map(([key, value]) => ({ key, value }));
  const [rows, setRows] = useState<{ key: string; value: V }[]>(() => toRows(p.value));
  useEffect(() => {
    // Re-sync if the parent replaces the value (e.g. switching JSON -> form).
    const cur = Object.fromEntries(rows.filter((r) => r.key).map((r) => [r.key, r.value]));
    if (JSON.stringify(cur) !== JSON.stringify(p.value ?? {})) setRows(toRows(p.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.value]);
  if (p.deep || !valShape || !SCALARS.has(valShape.type)) return <JsonField value={p.value} onChange={p.onChange} />;
  const push = (r: { key: string; value: V }[]) => {
    setRows(r);
    const o: Record<string, V> = {};
    for (const x of r) if (x.key) o[x.key] = x.value;
    p.onChange(Object.keys(o).length ? o : undefined);
  };
  const keyShape = p.shapes[p.def.key!];
  return (
    <AttributeEditor
      items={rows}
      definition={[
        {
          label: "Key",
          control: (it, i) =>
            keyShape?.enum ? (
              <Select
                selectedOption={it.key ? { label: it.key, value: it.key } : null}
                options={keyShape.enum.map((e) => ({ label: e, value: e }))}
                filteringType="auto"
                onChange={(e) => push(rows.map((r, j) => (j === i ? { ...r, key: e.detail.selectedOption.value! } : r)))}
              />
            ) : (
              <Input value={it.key} onChange={(e) => push(rows.map((r, j) => (j === i ? { ...r, key: e.detail.value } : r)))} />
            ),
        },
        {
          label: "Value",
          control: (it, i) => (
            <FieldInput
              {...p}
              shape={p.def.value!}
              value={it.value}
              required
              path={`${p.path}.${it.key}`}
              onChange={(v) => push(rows.map((r, j) => (j === i ? { ...r, value: v } : r)))}
            />
          ),
        },
      ]}
      addButtonText="Add entry"
      removeButtonText="Remove"
      onAddButtonClick={() => setRows([...rows, { key: "", value: undefined }])}
      onRemoveButtonClick={(e) => push(rows.filter((_, j) => j !== e.detail.itemIndex))}
      empty="No entries"
    />
  );
}

// ------------------------------------------------------------------ structure
function StructureFields(
  p: FieldProps & { top?: boolean; locked?: string[]; hidden?: string[]; optionalParent?: string; oneOf?: string[][] },
) {
  const s = p.shapes[p.shape];
  const members = Object.entries(s?.members ?? {}).filter(([m]) => !(p.hidden ?? []).includes(m));
  const oneOfLabel: Record<string, string> = {};
  for (const g of p.top ? (p.oneOf ?? []) : []) for (const m of g) oneOfLabel[m] = `One of ${g.map(humanize).join(" or ")} is required`;
  // "one of" members are shown with the required ones.
  const req = new Set([...(s?.required ?? []), ...Object.keys(oneOfLabel)]);
  const trulyRequired = new Set(s?.required ?? []);
  const required = members.filter(([m]) => req.has(m));
  const optional = members.filter(([m]) => !req.has(m));
  const v = (p.value ?? {}) as Record<string, V>;
  const field = ([m, def]: [string, { shape: string; doc: string; sensitive: boolean }]) => {
    const path = p.path ? `${p.path}.${m}` : m;
    const memberType = p.shapes[def.shape]?.type;
    const gap = (p.gaps ?? []).find((g) => g.members.includes(path.replace(/\[\d+\]/g, "[]")));
    // Optional nested structures start collapsed and empty, so their inner "required"
    // fields don't look mandatory and nothing is sent unless the user opts in.
    if (memberType === "structure" && !req.has(m) && !(p.depth > MAX_DEPTH || p.seen.includes(def.shape))) {
      const set = !isEmpty(clean(v[m]));
      return (
        <ExpandableSection
          key={m}
          variant="container"
          defaultExpanded={set}
          headerText={humanize(m)}
          headerInfo={gap ? <span className="cd-gap-badge">Won't work on this emulator</span> : undefined}
          headerDescription={`Optional${set ? " · configured" : " · not configured"}${def.doc ? ` — ${shortDoc(def.doc)}` : ""}`}
          headerActions={set ? <Button formAction="none" onClick={() => p.onChange({ ...v, [m]: undefined })}>Clear</Button> : undefined}
          data-testid={`section-${path}`}
        >
          {gap && <GapNote gap={gap} doc={shortDoc(def.doc)} />}
          <StructureFields
            {...p}
            shape={def.shape}
            name={m}
            path={path}
            value={v[m] ?? {}}
            onChange={(x) => p.onChange({ ...v, [m]: isEmpty(clean(x)) ? undefined : x })}
            seen={[...p.seen, p.shape]}
            depth={p.depth + 1}
            top={false}
            optionalParent={humanize(m)}
          />
        </ExpandableSection>
      );
    }
    return (
      <FormField
        key={m}
        label={humanize(m)}
        info={undefined}
        description={shortDoc(def.doc)}
        constraintText={
          oneOfLabel[m] ??
          (req.has(m) ? (p.optionalParent ? `Required if ${p.optionalParent} is configured` : undefined) : "Optional")
        }
        errorText={p.errors[path]}
        stretch={["structure", "list", "map"].includes(p.shapes[def.shape]?.type)}
        data-testid={`field-${path}`}
      >
        <FieldInput
          {...p}
          shape={def.shape}
          name={m}
          path={path}
          sensitive={def.sensitive}
          required={trulyRequired.has(m)}
          disabled={p.disabled || (p.locked ?? []).includes(m)}
          value={v[m]}
          onChange={(x) => p.onChange({ ...v, [m]: x })}
        />
        {gap && <GapNote gap={gap} doc={shortDoc(def.doc)} />}
      </FormField>
    );
  };
  if (members.length === 0) return <Box color="text-body-secondary">No parameters.</Box>;
  if (!p.top || optional.length === 0 || required.length === 0) {
    return <SpaceBetween size="l">{[...required, ...optional].map(field)}</SpaceBetween>;
  }
  return (
    <SpaceBetween size="l">
      {required.map(field)}
      <ExpandableSection headerText={`Additional settings (${optional.length})`} variant="footer">
        <SpaceBetween size="l">{optional.map(field)}</SpaceBetween>
      </ExpandableSection>
    </SpaceBetween>
  );
}

export function ShapeForm({
  shapes,
  root,
  value,
  onChange,
  errors = {},
  locked,
  hidden,
  oneOf,
  gaps,
}: {
  shapes: Shapes;
  root: string;
  value: Record<string, V>;
  onChange: (v: Record<string, V>) => void;
  errors?: Errors;
  locked?: string[];
  hidden?: string[];
  oneOf?: string[][];
  gaps?: FeatureGap[];
}) {
  return (
    <StructureFields
      shapes={shapes}
      shape={root}
      name=""
      value={value}
      onChange={onChange}
      path=""
      errors={errors}
      depth={0}
      seen={[]}
      top
      locked={locked}
      hidden={hidden}
      oneOf={oneOf}
      gaps={gaps}
    />
  );
}
