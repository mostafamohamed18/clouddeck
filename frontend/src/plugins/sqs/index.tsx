import { useState } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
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
import { FormPage, KV, ListPage, Page, Section, crumbs, fmtDate, useRunner, type Service } from "../kit";
import { Tags } from "../kit/TagsTable";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/sqs";
const S: Service = { name: "sqs", short: "SQS", nav: [{ text: "Queues", href: B }] };
const sqs = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("sqs", op, params);
const qName = (url: string) => url.split("/").pop() ?? url;
const qHref = (url: string) => `${B}/queue?url=${encodeURIComponent(url)}`;
const secs = (v: unknown) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "-";
  if (n % 86400 === 0 && n) return `${n / 86400} day(s)`;
  if (n % 3600 === 0 && n) return `${n / 3600} hour(s)`;
  if (n % 60 === 0 && n) return `${n / 60} minute(s)`;
  return `${n} second(s)`;
};

async function queues(): Promise<any[]> {
  const urls: string[] = (await api.invoke<any>("sqs", "ListQueues", {}, { paginate: true, maxItems: 1000 })).QueueUrls ?? [];
  return Promise.all(
    urls.map(async (u) => ({ url: u, name: qName(u), ...((await sqs("GetQueueAttributes", { QueueUrl: u, AttributeNames: ["All"] }).catch(() => ({}))).Attributes ?? {}) })),
  );
}

function QueueList() {
  return (
    <ListPage
      s={S}
      title="Queues"
      testId="queues"
      load={queues}
      trackBy="url"
      createText="Create queue"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Queues", href: B })}
      columns={[
        { id: "n", header: "Name", sortingField: "name", cell: (q) => <RLink to={qHref(q.url)} data-testid="queue-link">{q.name}</RLink> },
        { id: "t", header: "Type", cell: (q) => (q.FifoQueue === "true" ? "FIFO" : "Standard") },
        { id: "c", header: "Created", cell: (q) => fmtDate(Number(q.CreatedTimestamp) * 1000) },
        { id: "a", header: "Messages available", cell: (q) => q.ApproximateNumberOfMessages ?? "-" },
        { id: "f", header: "Messages in flight", cell: (q) => q.ApproximateNumberOfMessagesNotVisible ?? "-" },
        { id: "e", header: "Encryption", cell: (q) => (q.KmsMasterKeyId ? "SSE-KMS" : q.SqsManagedSseEnabled === "true" ? "SSE-SQS" : "Disabled") },
      ]}
      actions={[{ id: "purge", text: "Purge", run: async (s) => (await sqs("PurgeQueue", { QueueUrl: s[0].url }), `Purging ${s[0].name}.`) }]}
      remove={{ noun: "Queue", name: (q) => q.name, warning: "Messages in the queue are deleted with it.", run: (q) => sqs("DeleteQueue", { QueueUrl: q.url }) }}
    />
  );
}

interface Cfg {
  vis: string;
  retention: string;
  delay: string;
  maxSize: string;
  wait: string;
  dlq: string;
  maxReceive: string;
}
const defaults: Cfg = { vis: "30", retention: "345600", delay: "0", maxSize: "262144", wait: "0", dlq: "", maxReceive: "10" };
function cfgError(c: Cfg): string | null {
  const r = (v: string, a: number, b: number) => Number.isInteger(Number(v)) && Number(v) >= a && Number(v) <= b;
  if (!r(c.vis, 0, 43200)) return "Visibility timeout must be 0-43200 seconds.";
  if (!r(c.retention, 60, 1209600)) return "Message retention must be 60-1209600 seconds.";
  if (!r(c.delay, 0, 900)) return "Delivery delay must be 0-900 seconds.";
  if (!r(c.maxSize, 1024, 262144)) return "Maximum message size must be 1024-262144 bytes.";
  if (!r(c.wait, 0, 20)) return "Receive wait time must be 0-20 seconds.";
  if (c.dlq && !r(c.maxReceive, 1, 1000)) return "Maximum receives must be 1-1000.";
  return null;
}
function cfgAttrs(c: Cfg): Record<string, string> {
  const a: Record<string, string> = { VisibilityTimeout: c.vis, MessageRetentionPeriod: c.retention, DelaySeconds: c.delay, MaximumMessageSize: c.maxSize, ReceiveMessageWaitTimeSeconds: c.wait };
  a.RedrivePolicy = c.dlq ? JSON.stringify({ deadLetterTargetArn: c.dlq, maxReceiveCount: Number(c.maxReceive) }) : "";
  return a;
}
function CfgFields({ c, set, dlqs }: { c: Cfg; set: (c: Cfg) => void; dlqs: any[] }) {
  const f = (k: keyof Cfg, label: string, hint: string) => (
    <FormField label={label} constraintText={hint} data-testid={`field-${k}`}>
      <Input type="number" value={c[k]} onChange={(e) => set({ ...c, [k]: e.detail.value })} />
    </FormField>
  );
  return (
    <SpaceBetween size="l">
      <ColumnLayout columns={2}>
        {f("vis", "Visibility timeout (seconds)", "0 seconds to 12 hours.")}
        {f("retention", "Message retention period (seconds)", "1 minute to 14 days. Default 4 days.")}
        {f("delay", "Delivery delay (seconds)", "0 to 15 minutes.")}
        {f("maxSize", "Maximum message size (bytes)", "1 KB to 256 KB.")}
        {f("wait", "Receive message wait time (seconds)", "0 to 20; above 0 enables long polling.")}
      </ColumnLayout>
      <ExpandableSection headerText="Dead-letter queue - optional" variant="footer" defaultExpanded={!!c.dlq}>
        <ColumnLayout columns={2}>
          <FormField label="Queue for messages that fail processing">
            <Select
              selectedOption={c.dlq ? { value: c.dlq, label: c.dlq.split(":").pop() } : { value: "", label: "Disabled" }}
              onChange={(e) => set({ ...c, dlq: e.detail.selectedOption.value! })}
              options={[{ value: "", label: "Disabled" }, ...dlqs.map((q) => ({ value: q.QueueArn, label: q.name }))]}
            />
          </FormField>
          {c.dlq && (
            <FormField label="Maximum receives">
              <Input type="number" value={c.maxReceive} onChange={(e) => set({ ...c, maxReceive: e.detail.value })} />
            </FormField>
          )}
        </ColumnLayout>
      </ExpandableSection>
    </SpaceBetween>
  );
}

function CreateQueue() {
  const nav = useNavigate();
  const [type, setType] = useState("standard");
  const [name, setName] = useState("");
  const [c, setC] = useState<Cfg>(defaults);
  const { data: all } = useLoader(() => queues().catch(() => []), []);
  const fifo = type === "fifo";
  const full = fifo && name && !name.endsWith(".fifo") ? `${name}.fifo` : name;
  return (
    <FormPage
      s={S}
      title="Create queue"
      submitText="Create queue"
      crumbs={crumbs(S, { text: "Queues", href: B }, { text: "Create queue", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^[a-zA-Z0-9_-]{1,80}(\.fifo)?$/.test(full) ? "Queue name: up to 80 letters, digits, - and _ (FIFO names end in .fifo)." : cfgError(c))}
      onSubmit={async () => {
        const attrs = cfgAttrs(c);
        if (!attrs.RedrivePolicy) delete attrs.RedrivePolicy;
        if (fifo) attrs.FifoQueue = "true";
        const r = await sqs("CreateQueue", { QueueName: full, Attributes: attrs });
        nav(qHref(r.QueueUrl));
      }}
    >
      <Container header={<Header variant="h2">Details</Header>}>
        <SpaceBetween size="l">
          <FormField label="Type">
            <RadioGroup
              value={type}
              onChange={(e) => setType(e.detail.value)}
              items={[
                { value: "standard", label: "Standard", description: "At-least-once delivery, best-effort ordering." },
                { value: "fifo", label: "FIFO", description: "First-in-first-out delivery, exactly-once processing." },
              ]}
            />
          </FormField>
          <FormField label="Name" description={fifo ? 'FIFO queue names end in ".fifo"; it is added for you.' : undefined} data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="MyQueue" />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Configuration</Header>}>
        <CfgFields c={c} set={setC} dlqs={(all ?? []).filter((q) => (q.FifoQueue === "true") === fifo)} />
      </Container>
    </FormPage>
  );
}

function SendReceive({ q }: { q: any }) {
  const { run, busy } = useRunner();
  const fifo = q.FifoQueue === "true";
  const [body, setBody] = useState("");
  const [group, setGroup] = useState("group-1");
  const [dedup, setDedup] = useState("");
  const [msgs, setMsgs] = useState<any[]>([]);
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button
                variant="primary"
                disabled={!body}
                loading={busy === "send"}
                data-testid="send-message"
                onClick={() =>
                  run("send", async () => {
                    const p: Record<string, unknown> = { QueueUrl: q.url, MessageBody: body };
                    if (fifo) {
                      p.MessageGroupId = group;
                      if (dedup || q.ContentBasedDeduplication !== "true") p.MessageDeduplicationId = dedup || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
                    }
                    const r = await sqs("SendMessage", p);
                    setBody("");
                    return `Sent message ${r.MessageId}.`;
                  })
                }
              >
                Send message
              </Button>
            }
          >
            Send message
          </Header>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Message body">
            <Textarea value={body} onChange={(e) => setBody(e.detail.value)} rows={4} data-testid="message-body" />
          </FormField>
          {fifo && (
            <ColumnLayout columns={2}>
              <FormField label="Message group ID">
                <Input value={group} onChange={(e) => setGroup(e.detail.value)} />
              </FormField>
              <FormField label="Message deduplication ID - optional">
                <Input value={dedup} onChange={(e) => setDedup(e.detail.value)} />
              </FormField>
            </ColumnLayout>
          )}
        </SpaceBetween>
      </Container>
      <div data-testid="messages-table">
      <Table
        header={
          <Header
            variant="h2"
            counter={`(${msgs.length})`}
            description="Polling makes received messages invisible to other consumers for the visibility timeout. Delete them once handled."
            actions={
              <Button
                loading={busy === "poll"}
                data-testid="poll"
                onClick={() =>
                  run("poll", async () => {
                    const r = await sqs("ReceiveMessage", { QueueUrl: q.url, MaxNumberOfMessages: 10, WaitTimeSeconds: 1, AttributeNames: ["All"], MessageAttributeNames: ["All"] });
                    setMsgs(r.Messages ?? []);
                  })
                }
              >
                Poll for messages
              </Button>
            }
          >
            Receive messages
          </Header>
        }
        items={msgs}
        columnDefinitions={[
          { id: "id", header: "ID", cell: (m) => m.MessageId },
          { id: "b", header: "Body", cell: (m) => <span style={{ whiteSpace: "pre-wrap" }}>{m.Body}</span> },
          { id: "s", header: "Sent", cell: (m) => fmtDate(Number(m.Attributes?.SentTimestamp)) },
          { id: "r", header: "Receive count", cell: (m) => m.Attributes?.ApproximateReceiveCount },
          {
            id: "x",
            header: "",
            cell: (m) => (
              <Button variant="inline-link" onClick={() => run("del", async () => (await sqs("DeleteMessage", { QueueUrl: q.url, ReceiptHandle: m.ReceiptHandle }), setMsgs(msgs.filter((x) => x !== m)), "Deleted the message."))}>
                Delete
              </Button>
            ),
          },
        ]}
        empty={<Box color="text-body-secondary">No messages received. Poll to receive.</Box>}
      />
      </div>
    </SpaceBetween>
  );
}

function QueueDetail() {
  const [qs] = useSearchParams();
  const url = qs.get("url") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const { run, busy } = useRunner();
  const [del, setDel] = useState(false);
  const [edit, setEdit] = useState<Cfg | null>(null);
  const q = useLoader(async () => ({ url, name: qName(url), ...((await sqs("GetQueueAttributes", { QueueUrl: url, AttributeNames: ["All"] })).Attributes ?? {}) }), [url]);
  const tags = useLoader(() => sqs("ListQueueTags", { QueueUrl: url }).then((r) => r.Tags ?? {}), [url]);
  const others = useLoader(() => queues().then((x) => x.filter((o) => o.url !== url)).catch(() => []), [url]);
  const d: any = q.data ?? {};
  const redrive = (() => {
    try {
      return d.RedrivePolicy ? JSON.parse(d.RedrivePolicy) : null;
    } catch {
      return null;
    }
  })();
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Queues", href: B }, { text: qName(url), href: qHref(url) })}>
      <SpaceBetween size="l">
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh" onClick={q.reload} />
              <Button loading={busy === "purge"} onClick={() => run("purge", async () => (await sqs("PurgeQueue", { QueueUrl: url }), "Purging the queue.")).then(q.reload)} data-testid="purge">
                Purge
              </Button>
              <Button onClick={() => setDel(true)} data-testid="delete-queue">
                Delete
              </Button>
            </SpaceBetween>
          }
        >
          {qName(url)}
        </Header>
        {q.error ? <ErrorAlert error={q.error} onRetry={q.reload} /> : null}
        <Section title="Details">
          <KV
            columns={4}
            items={[
              ["Name", qName(url)],
              ["Type", d.FifoQueue === "true" ? "FIFO" : "Standard"],
              ["ARN", d.QueueArn, "queue-arn"],
              ["URL", url],
              ["Encryption", d.KmsMasterKeyId ? `SSE-KMS (${d.KmsMasterKeyId})` : d.SqsManagedSseEnabled === "true" ? "SSE-SQS" : "Disabled"],
              ["Messages available", d.ApproximateNumberOfMessages, "messages-available"],
              ["Messages in flight", d.ApproximateNumberOfMessagesNotVisible],
              ["Messages delayed", d.ApproximateNumberOfMessagesDelayed],
              ["Created", fmtDate(Number(d.CreatedTimestamp) * 1000)],
              ["Last updated", fmtDate(Number(d.LastModifiedTimestamp) * 1000)],
              ["Dead-letter queue", redrive ? `${redrive.deadLetterTargetArn.split(":").pop()} (max receives ${redrive.maxReceiveCount})` : "Disabled"],
            ]}
          />
        </Section>
        <Tabs
          tabs={[
            { id: "messages", label: "Send and receive messages", content: q.data ? <SendReceive q={q.data} /> : null },
            {
              id: "config",
              label: "Configuration",
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      actions={
                        edit ? (
                          <SpaceBetween direction="horizontal" size="xs">
                            <Button variant="link" onClick={() => setEdit(null)}>
                              Cancel
                            </Button>
                            <Button
                              variant="primary"
                              disabled={!!cfgError(edit)}
                              loading={busy === "cfg"}
                              data-testid="save-config"
                              onClick={() =>
                                run("cfg", async () => (await sqs("SetQueueAttributes", { QueueUrl: url, Attributes: cfgAttrs(edit) }), "Saved the queue configuration.")).then((ok) => {
                                  if (ok) {
                                    setEdit(null);
                                    q.reload();
                                  }
                                })
                              }
                            >
                              Save
                            </Button>
                          </SpaceBetween>
                        ) : (
                          <Button
                            data-testid="edit-config"
                            onClick={() =>
                              setEdit({ vis: d.VisibilityTimeout, retention: d.MessageRetentionPeriod, delay: d.DelaySeconds, maxSize: d.MaximumMessageSize, wait: d.ReceiveMessageWaitTimeSeconds, dlq: redrive?.deadLetterTargetArn ?? "", maxReceive: String(redrive?.maxReceiveCount ?? 10) })
                            }
                          >
                            Edit
                          </Button>
                        )
                      }
                    >
                      Configuration
                    </Header>
                  }
                >
                  {edit ? (
                    <SpaceBetween size="m">
                      {cfgError(edit) && <ErrorAlert error={{ code: "Invalid", message: cfgError(edit) }} />}
                      <CfgFields c={edit} set={setEdit} dlqs={(others.data ?? []).filter((o) => (o.FifoQueue === "true") === (d.FifoQueue === "true"))} />
                    </SpaceBetween>
                  ) : (
                    <KV
                      columns={3}
                      items={[
                        ["Visibility timeout", secs(d.VisibilityTimeout), "cfg-visibility"],
                        ["Message retention period", secs(d.MessageRetentionPeriod)],
                        ["Delivery delay", secs(d.DelaySeconds)],
                        ["Maximum message size", d.MaximumMessageSize ? `${Number(d.MaximumMessageSize) / 1024} KB` : "-"],
                        ["Receive message wait time", secs(d.ReceiveMessageWaitTimeSeconds)],
                        ["Content-based deduplication", d.FifoQueue === "true" ? (d.ContentBasedDeduplication === "true" ? "Enabled" : "Disabled") : "-"],
                      ]}
                    />
                  )}
                </Container>
              ),
            },
            {
              id: "policy",
              label: "Access policy",
              content: (
                <Section title="Access policy">
                  <pre className="cd-pre">{d.Policy ? JSON.stringify(JSON.parse(d.Policy), null, 2) : "No access policy. Only the queue owner can use it."}</pre>
                </Section>
              ),
            },
            { id: "tags", label: "Tags", content: <Tags tags={tags.data} loading={tags.loading} /> },
          ]}
        />
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="Queue"
          names={[qName(url)]}
          warning="Messages in the queue are deleted with it."
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await sqs("DeleteQueue", { QueueUrl: url });
            flash({ type: "success", content: `Deleted queue ${qName(url)}.` });
            nav(B);
          }}
        />
      )}
    </Page>
  );
}

function SqsRoutes() {
  return (
    <Routes>
      <Route index element={<QueueList />} />
      <Route path="create" element={<CreateQueue />} />
      <Route path="queue" element={<QueueDetail />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "sqs", Routes: SqsRoutes });
