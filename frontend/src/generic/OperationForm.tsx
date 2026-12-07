import { useState } from "react";
import Box from "@cloudscape-design/components/box";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Spinner from "@cloudscape-design/components/spinner";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { InputShape } from "../api";
import { CodeEditor } from "../components/CodeEditor";
import { clean, ShapeForm, type Errors } from "./ShapeForm";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function OperationForm({
  shape,
  value,
  onChange,
  errors,
  locked,
  hidden,
}: {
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
  if (!shape) return <Spinner />;
  if (!shape.root) return <Box color="text-body-secondary">This operation takes no parameters.</Box>;
  return (
    <SpaceBetween size="m">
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
