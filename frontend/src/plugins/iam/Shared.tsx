import { useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Multiselect, { type MultiselectProps } from "@cloudscape-design/components/multiselect";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import { CodeEditor } from "../../components/CodeEditor";
import { RLink } from "../../components/RLink";
import { useLoader } from "../../generic/hooks";
import { useRunner } from "../kit";
import { B, iam, jsonError, list, policyText } from "./common";

/* eslint-disable @typescript-eslint/no-explicit-any */

export function usePolicyOptions() {
  const { data } = useLoader(() => list("ListPolicies", "Policies", { Scope: "All" }).catch(() => []), []);
  return {
    loading: !data,
    options: (data ?? [])
      .slice()
      .sort((a: any, b: any) => Number(a.Arn.includes(":aws:policy/")) - Number(b.Arn.includes(":aws:policy/")) || a.PolicyName.localeCompare(b.PolicyName))
      .map((p: any) => ({ value: p.Arn, label: p.PolicyName, description: p.Arn.includes(":aws:policy/") ? "Managed by the provider" : "Customer managed", tags: [p.Arn] })),
  };
}

export function PolicyMultiselect({ value, onChange, testId }: { value: readonly MultiselectProps.Option[]; onChange: (v: readonly MultiselectProps.Option[]) => void; testId?: string }) {
  const { options, loading } = usePolicyOptions();
  return (
    <Multiselect
      selectedOptions={value}
      onChange={(e) => onChange(e.detail.selectedOptions)}
      options={options}
      filteringType="auto"
      statusType={loading ? "loading" : "finished"}
      placeholder="Choose policies"
      virtualScroll
      tokenLimit={5}
      data-testid={testId}
    />
  );
}

/** Attached managed policies + inline policies of a user, group or role, with attach/detach/add/remove. */
export function Permissions({ kind, name }: { kind: "User" | "Group" | "Role"; name: string }) {
  const key = `${kind}Name`;
  const { run, busy } = useRunner();
  const attached = useLoader(() => list(`ListAttached${kind}Policies`, "AttachedPolicies", { [key]: name }), [kind, name]);
  const inline = useLoader(() => list(`List${kind}Policies`, "PolicyNames", { [key]: name }), [kind, name]);
  const [attach, setAttach] = useState<readonly MultiselectProps.Option[] | null>(null);
  const [inl, setInl] = useState<{ name: string; doc: string; existing: boolean } | null>(null);
  const reload = () => (attached.reload(), inline.reload());
  const docErr = inl ? jsonError(inl.doc) : null;
  return (
    <SpaceBetween size="l">
      <Table
        header={
          <Header
            variant="h2"
            counter={`(${attached.data?.length ?? 0})`}
            actions={
              <Button onClick={() => setAttach([])} data-testid="attach-policies">
                Attach policies
              </Button>
            }
          >
            Attached policies
          </Header>
        }
        loading={attached.loading}
        items={attached.data ?? []}
        columnDefinitions={[
          { id: "n", header: "Policy name", cell: (p: any) => <RLink to={`${B}/policies/view?arn=${encodeURIComponent(p.PolicyArn)}`}>{p.PolicyName}</RLink> },
          { id: "a", header: "ARN", cell: (p: any) => p.PolicyArn },
          {
            id: "x",
            header: "",
            cell: (p: any) => (
              <Button variant="inline-link" onClick={() => run("d", async () => (await iam(`Detach${kind}Policy`, { [key]: name, PolicyArn: p.PolicyArn }), `Detached ${p.PolicyName}.`)).then(reload)}>
                Detach
              </Button>
            ),
          },
        ]}
        empty={<Box color="text-body-secondary">No attached policies.</Box>}
      />
      <Table
        header={
          <Header variant="h2" counter={`(${inline.data?.length ?? 0})`} actions={<Button onClick={() => setInl({ name: "", doc: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "s3:ListAllMyBuckets", Resource: "*" }] }, null, 2), existing: false })}>Create inline policy</Button>}>
            Inline policies
          </Header>
        }
        loading={inline.loading}
        items={(inline.data ?? []).map((n: string) => ({ n }))}
        columnDefinitions={[
          { id: "n", header: "Policy name", cell: (p) => p.n },
          {
            id: "x",
            header: "",
            cell: (p) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="inline-link" onClick={async () => setInl({ name: p.n, doc: policyText((await iam(`Get${kind}Policy`, { [key]: name, PolicyName: p.n })).PolicyDocument), existing: true })}>
                  Edit
                </Button>
                <Button variant="inline-link" onClick={() => run("r", async () => (await iam(`Delete${kind}Policy`, { [key]: name, PolicyName: p.n }), `Removed ${p.n}.`)).then(reload)}>
                  Remove
                </Button>
              </SpaceBetween>
            ),
          },
        ]}
        empty={<Box color="text-body-secondary">No inline policies.</Box>}
      />
      {attach && (
        <Modal
          visible
          size="large"
          header="Attach policies"
          onDismiss={() => setAttach(null)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setAttach(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={!attach.length}
                  loading={busy === "a"}
                  data-testid="attach-confirm"
                  onClick={() =>
                    run("a", async () => {
                      for (const p of attach) await iam(`Attach${kind}Policy`, { [key]: name, PolicyArn: p.value });
                      return `Attached ${attach.length} polic${attach.length === 1 ? "y" : "ies"}.`;
                    }).then((ok) => ok && (setAttach(null), reload()))
                  }
                >
                  Attach policies
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <PolicyMultiselect value={attach} onChange={setAttach} testId="policy-picker" />
        </Modal>
      )}
      {inl && (
        <Modal
          visible
          size="large"
          header={inl.existing ? `Edit ${inl.name}` : "Create inline policy"}
          onDismiss={() => setInl(null)}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setInl(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={!inl.name || !!docErr}
                  loading={busy === "p"}
                  onClick={() => run("p", async () => (await iam(`Put${kind}Policy`, { [key]: name, PolicyName: inl.name, PolicyDocument: inl.doc }), `Saved ${inl.name}.`)).then((ok) => ok && (setInl(null), reload()))}
                >
                  Save
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <FormField label="Policy name">
              <Input value={inl.name} disabled={inl.existing} onChange={(e) => setInl({ ...inl, name: e.detail.value })} />
            </FormField>
            {docErr && <Alert type="error">{docErr}</Alert>}
            <CodeEditor value={inl.doc} onChange={(d) => setInl({ ...inl, doc: d })} ariaLabel="Policy document" />
          </SpaceBetween>
        </Modal>
      )}
    </SpaceBetween>
  );
}
