import { useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Spinner from "@cloudscape-design/components/spinner";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { InputShape } from "../api";
import { CodeEditor } from "../components/CodeEditor";
import { GapList } from "../components/FeatureGap";
import { useApp } from "../state";
import { humanize } from "../util";
import { fillExample } from "./autofill";
import { useService } from "./hooks";
import { clean, ShapeForm, type Errors } from "./ShapeForm";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function OperationForm({
  service,
  shape,
  value,
  onChange,
  errors,
  locked,
  hidden,
}: {
  service: string;
  shape: InputShape | null;
  value: Record<string, any>;
  onChange: (v: Record<string, any>) => void;
  errors?: Errors;
  locked?: string[];
  hidden?: string[];
}) {
  const [mode, setMode] = useState<"form" | "json">("form");
  const [json, setJson] = useState("");
  const [jsonErr, setJsonErr] = useState<string | null>(null);
  const [filling, setFilling] = useState(false);
  const [fillNote, setFillNote] = useState<{ filled: string[]; unresolved: string[] } | null>(null);
  const { endpoint } = useApp();
  const { svc } = useService(service);
  if (!shape) return <Spinner />;
  const gaps = shape.featureGaps ?? [];
  if (!shape.root) return <Box color="text-body-secondary">This operation takes no parameters.</Box>;
  const fill = async () => {
    if (!svc) return;
    setFilling(true);
    try {
      // never fill options known not to work here
      const skip = new Set(gaps.flatMap((g) => g.members));
      const r = await fillExample(shape, svc, endpoint, value, skip);
      onChange(r.value);
      setFillNote({ filled: r.filled, unresolved: r.unresolved });
      if (mode === "json") setJson(JSON.stringify(clean(r.value), null, 2));
    } finally {
      setFilling(false);
    }
  };
  return (
    <SpaceBetween size="m">
      <GapList gaps={gaps.filter((g) => g.members.length === 0)} />
      <SpaceBetween direction="horizontal" size="s" alignItems="center">
      <SegmentedControl
        selectedId={mode}
        label="Input mode"
        options={[
          { id: "form", text: "Form" },
          { id: "json", text: "JSON" },
        ]}
        onChange={(e) => {
          const m = e.detail.selectedId as "form" | "json";
          if (m === "json") {
            setJson(JSON.stringify(clean(value), null, 2));
            setJsonErr(null);
          }
          setMode(m);
        }}
      />
      <Button formAction="none" iconName="gen-ai" onClick={fill} loading={filling} disabled={!svc} data-testid="autofill">
        Fill example values
      </Button>
      </SpaceBetween>
      {fillNote && (
        <Alert type={fillNote.unresolved.length ? "warning" : "success"} dismissible onDismiss={() => setFillNote(null)} data-testid="autofill-note">
          {fillNote.filled.length
            ? `Filled ${fillNote.filled.map(humanize).join(", ")}. Review the values before submitting.`
            : "Nothing to fill: the required fields already have values."}
          {fillNote.unresolved.length
            ? ` Couldn't fill ${fillNote.unresolved.map(humanize).join(", ")}: they must reference an existing resource and none was found.`
            : ""}
        </Alert>
      )}
      {mode === "form" ? (
        <ShapeForm
          shapes={shape.shapes}
          root={shape.root}
          value={value}
          onChange={onChange}
          errors={errors}
          locked={locked}
          hidden={hidden}
          oneOf={shape.constraints?.oneOf}
          gaps={gaps}
        />
      ) : (
        <SpaceBetween size="xs">
          <CodeEditor
            value={json}
            ariaLabel="Request JSON"
            onChange={(t) => {
              setJson(t);
              try {
                const v = t.trim() ? JSON.parse(t) : {};
                if (typeof v !== "object" || Array.isArray(v) || v === null) throw new Error("must be a JSON object");
                onChange(v);
                setJsonErr(null);
              } catch (x) {
                setJsonErr(String((x as Error).message));
              }
            }}
          />
          {jsonErr && <Box color="text-status-error">Invalid JSON: {jsonErr}</Box>}
        </SpaceBetween>
      )}
    </SpaceBetween>
  );
}
