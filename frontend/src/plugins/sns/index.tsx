import { useState } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@cloudscape-design/components/box";
import Checkbox from "@cloudscape-design/components/checkbox";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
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
import { FormPage, KV, ListPage, Page, Section, crumbs, useRunner, type Service } from "../kit";
import { Tags } from "../kit/TagsTable";
import { allowQueueSend } from "../kit/sqsPolicy";

/* eslint-disable @typescript-eslint/no-explicit-any */
const B = "/s/sns";
const S: Service = { name: "sns", short: "SNS", nav: [{ text: "Topics", href: B }, { text: "Subscriptions", href: `${B}/subscriptions` }] };
const sns = <T = any,>(op: string, params: Record<string, unknown> = {}) => api.invoke<T>("sns", op, params);
const short = (arn: string) => arn.split(":").pop() ?? arn;
const tHref = (arn: string) => `${B}/topic?arn=${encodeURIComponent(arn)}`;
const PROTOCOLS: [string, string, string][] = [
  ["sqs", "Amazon SQS", "arn:aws:sqs:us-east-1:000000000000:my-queue"],
  ["lambda", "Lambda", "arn:aws:lambda:us-east-1:000000000000:function:my-function"],
  ["http", "HTTP", "http://example.com/endpoint"],
  ["https", "HTTPS", "https://example.com/endpoint"],
  ["email", "Email", "user@example.com"],
  ["email-json", "Email-JSON", "user@example.com"],
  ["sms", "SMS", "+15555550100"],
  ["application", "Platform application endpoint", "arn:aws:sns:…:endpoint/…"],
  ["firehose", "Firehose", "arn:aws:firehose:…:deliverystream/…"],
];

async function topics(): Promise<any[]> {
  const ts = (await api.invoke<any>("sns", "ListTopics", {}, { paginate: true, maxItems: 1000 })).Topics ?? [];
  return Promise.all(ts.map(async (t: any) => ({ arn: t.TopicArn, name: short(t.TopicArn), ...((await sns("GetTopicAttributes", { TopicArn: t.TopicArn }).catch(() => ({}))).Attributes ?? {}) })));
}
const subsList = (topic?: string): Promise<any[]> =>
  api.invoke<any>("sns", topic ? "ListSubscriptionsByTopic" : "ListSubscriptions", topic ? { TopicArn: topic } : {}, { paginate: true, maxItems: 1000 }).then((r) => r.Subscriptions ?? []);

function TopicList() {
  return (
    <ListPage
      s={S}
      title="Topics"
      testId="topics"
      load={topics}
      trackBy="arn"
      createText="Create topic"
      createHref={`${B}/create`}
      crumbs={crumbs(S, { text: "Topics", href: B })}
      columns={[
        { id: "n", header: "Name", sortingField: "name", cell: (t) => <RLink to={tHref(t.arn)} data-testid="topic-link">{t.name}</RLink> },
        { id: "t", header: "Type", cell: (t) => (t.FifoTopic === "true" ? "FIFO" : "Standard") },
        { id: "d", header: "Display name", cell: (t) => t.DisplayName || "-" },
        { id: "s", header: "Subscriptions", cell: (t) => t.SubscriptionsConfirmed ?? "-" },
        { id: "a", header: "ARN", cell: (t) => t.arn },
      ]}
      remove={{ noun: "Topic", name: (t) => t.name, warning: "Its subscriptions are deleted too.", run: (t) => sns("DeleteTopic", { TopicArn: t.arn }) }}
    />
  );
}

function CreateTopic() {
  const nav = useNavigate();
  const [type, setType] = useState("standard");
  const [name, setName] = useState("");
  const [display, setDisplay] = useState("");
  const fifo = type === "fifo";
  const full = fifo && name && !name.endsWith(".fifo") ? `${name}.fifo` : name;
  return (
    <FormPage
      s={S}
      title="Create topic"
      submitText="Create topic"
      crumbs={crumbs(S, { text: "Topics", href: B }, { text: "Create topic", href: `${B}/create` })}
      onCancel={() => nav(B)}
      validate={() => (!/^[a-zA-Z0-9_-]{1,256}(\.fifo)?$/.test(full) ? "Topic name: up to 256 letters, digits, - and _." : null)}
      onSubmit={async () => {
        const attrs: Record<string, string> = {};
        if (fifo) attrs.FifoTopic = "true";
        if (display) attrs.DisplayName = display;
        const r = await sns("CreateTopic", { Name: full, Attributes: attrs });
        nav(tHref(r.TopicArn));
      }}
    >
      <Container header={<Header variant="h2">Details</Header>}>
        <SpaceBetween size="l">
          <FormField label="Type">
            <RadioGroup
              value={type}
              onChange={(e) => setType(e.detail.value)}
              items={[
                { value: "standard", label: "Standard", description: "Best-effort ordering, at-least-once delivery." },
                { value: "fifo", label: "FIFO", description: "Strict ordering, exactly-once delivery to SQS FIFO queues." },
              ]}
            />
          </FormField>
          <FormField label="Name" data-testid="field-name">
            <Input value={name} onChange={(e) => setName(e.detail.value)} placeholder="MyTopic" />
          </FormField>
          <FormField label="Display name - optional" description="Used as the sender name for SMS and email.">
            <Input value={display} onChange={(e) => setDisplay(e.detail.value)} />
          </FormField>
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function SubscribeModal({ topic, onClose }: { topic: string; onClose: (changed: boolean) => void }) {
  const { run, busy } = useRunner();
  const [proto, setProto] = useState("sqs");
  const [endpoint, setEndpoint] = useState("");
  const [allow, setAllow] = useState(true);
  const { data: queues } = useLoader(
    () =>
      api
        .invoke<any>("sqs", "ListQueues", {}, { paginate: true })
        .then((r) => Promise.all((r.QueueUrls ?? []).map((u: string) => api.invoke<any>("sqs", "GetQueueAttributes", { QueueUrl: u, AttributeNames: ["QueueArn"] }).then((a) => a.Attributes.QueueArn))))
        .catch(() => []),
    [],
  );
  const p = PROTOCOLS.find((x) => x[0] === proto)!;
  return (
    <Modal
      visible
      header="Create subscription"
      onDismiss={() => onClose(false)}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={() => onClose(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!endpoint}
              loading={!!busy}
              data-testid="confirm-subscribe"
              onClick={() =>
                run("s", async () => {
                  if (proto === "sqs" && allow) await allowQueueSend(endpoint, "sns.amazonaws.com", topic);
                  await sns("Subscribe", { TopicArn: topic, Protocol: proto, Endpoint: endpoint, ReturnSubscriptionArn: true });
                  return proto === "sqs" && allow ? "Created the subscription and allowed the topic to send to the queue." : "Created the subscription.";
                }).then((ok) => ok && onClose(true))
              }
            >
              Create subscription
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Protocol">
          <Select selectedOption={{ value: proto, label: p[1] }} onChange={(e) => (setProto(e.detail.selectedOption.value!), setEndpoint(""))} options={PROTOCOLS.map(([v, l]) => ({ value: v, label: l }))} />
        </FormField>
        {proto === "sqs" && (queues ?? []).length > 0 ? (
          <FormField label="Endpoint (queue)">
            <Select selectedOption={endpoint ? { value: endpoint, label: endpoint.split(":").pop() } : null} onChange={(e) => setEndpoint(e.detail.selectedOption.value!)} options={(queues ?? []).map((a: string) => ({ value: a, label: a.split(":").pop(), description: a }))} placeholder="Choose a queue" data-testid="pick-queue" />
          </FormField>
        ) : (
          <FormField label="Endpoint">
            <Input value={endpoint} onChange={(e) => setEndpoint(e.detail.value.trim())} placeholder={p[2]} />
          </FormField>
        )}
        {proto === "sqs" && (
          <Checkbox checked={allow} onChange={(e) => setAllow(e.detail.checked)} description="Adds a statement to the queue's access policy. Without it the queue rejects the topic's messages." data-testid="allow-send">
            Allow this topic to send messages to the queue
          </Checkbox>
        )}
      </SpaceBetween>
    </Modal>
  );
}

function SubsTable({ topic, title }: { topic?: string; title: string }) {
  const { run } = useRunner();
  const subs = useLoader(() => subsList(topic), [topic]);
  const [add, setAdd] = useState(false);
  return (
    <>
      <div data-testid="subscriptions-table">
      <Table
        header={
          <Header variant={topic ? "h2" : "awsui-h1-sticky"} counter={`(${subs.data?.length ?? 0})`} actions={topic ? <Button onClick={() => setAdd(true)} data-testid="subscribe">Create subscription</Button> : undefined}>
            {title}
          </Header>
        }
        variant={topic ? "container" : "full-page"}
        loading={subs.loading}
        items={subs.data ?? []}
        columnDefinitions={[
          { id: "id", header: "ID", cell: (s: any) => (s.SubscriptionArn?.startsWith("arn:") ? short(s.SubscriptionArn) : s.SubscriptionArn) },
          { id: "e", header: "Endpoint", cell: (s: any) => s.Endpoint },
          { id: "p", header: "Protocol", cell: (s: any) => s.Protocol },
          ...(topic ? [] : [{ id: "t", header: "Topic", cell: (s: any) => <RLink to={tHref(s.TopicArn)}>{short(s.TopicArn)}</RLink> }]),
          {
            id: "x",
            header: "",
            cell: (s: any) =>
              s.SubscriptionArn?.startsWith("arn:") ? (
                <Button variant="inline-link" onClick={() => run("u", async () => (await sns("Unsubscribe", { SubscriptionArn: s.SubscriptionArn }), "Deleted the subscription.")).then(subs.reload)}>
                  Delete
                </Button>
              ) : (
                "Pending confirmation"
              ),
          },
        ]}
        empty={<Box color="text-body-secondary">No subscriptions.</Box>}
      />
      </div>
      {add && topic && <SubscribeModal topic={topic} onClose={(c) => (setAdd(false), c && subs.reload())} />}
    </>
  );
}

function Publish({ topic, fifo }: { topic: string; fifo: boolean }) {
  const { run, busy } = useRunner();
  const [subject, setSubject] = useState("");
  const [msg, setMsg] = useState("");
  const [group, setGroup] = useState("group-1");
  return (
    <Container
      header={
        <Header
          variant="h2"
          actions={
            <Button
              variant="primary"
              disabled={!msg}
              loading={!!busy}
              data-testid="publish-message"
              onClick={() =>
                run("p", async () => {
                  const p: Record<string, unknown> = { TopicArn: topic, Message: msg };
                  if (subject) p.Subject = subject;
                  if (fifo) Object.assign(p, { MessageGroupId: group, MessageDeduplicationId: `${Date.now()}-${Math.random().toString(36).slice(2)}` });
                  const r = await sns("Publish", p);
                  setMsg("");
                  return `Published message ${r.MessageId}.`;
                })
              }
            >
              Publish message
            </Button>
          }
        >
          Publish message
        </Header>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Subject - optional">
          <Input value={subject} onChange={(e) => setSubject(e.detail.value)} />
        </FormField>
        <FormField label="Message body">
          <Textarea value={msg} onChange={(e) => setMsg(e.detail.value)} rows={4} data-testid="publish-body" />
        </FormField>
        {fifo && (
          <FormField label="Message group ID">
            <Input value={group} onChange={(e) => setGroup(e.detail.value)} />
          </FormField>
        )}
      </SpaceBetween>
    </Container>
  );
}

function TopicDetail() {
  const [qs] = useSearchParams();
  const arn = qs.get("arn") ?? "";
  const nav = useNavigate();
  const { flash } = useApp();
  const [del, setDel] = useState(false);
  const t = useLoader(() => sns("GetTopicAttributes", { TopicArn: arn }).then((r) => r.Attributes ?? {}), [arn]);
  const tags = useLoader(() => sns("ListTagsForResource", { ResourceArn: arn }).then((r) => r.Tags ?? []), [arn]);
  const d: any = t.data ?? {};
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Topics", href: B }, { text: short(arn), href: tHref(arn) })}>
      <SpaceBetween size="l">
        <Header variant="h1" actions={<Button onClick={() => setDel(true)} data-testid="delete-topic">Delete</Button>}>
          {short(arn)}
        </Header>
        {t.error ? <ErrorAlert error={t.error} onRetry={t.reload} /> : null}
        <Section title="Details">
          <KV columns={4} items={[["Name", short(arn)], ["ARN", arn], ["Type", d.FifoTopic === "true" ? "FIFO" : "Standard"], ["Display name", d.DisplayName], ["Topic owner", d.Owner], ["Confirmed subscriptions", d.SubscriptionsConfirmed], ["Pending subscriptions", d.SubscriptionsPending]]} />
        </Section>
        <Tabs
          tabs={[
            { id: "subscriptions", label: "Subscriptions", content: <SubsTable topic={arn} title="Subscriptions" /> },
            { id: "publish", label: "Publish message", content: <Publish topic={arn} fifo={d.FifoTopic === "true"} /> },
            { id: "policy", label: "Access policy", content: <Section title="Access policy"><pre className="cd-pre">{d.Policy ? JSON.stringify(JSON.parse(d.Policy), null, 2) : "-"}</pre></Section> },
            { id: "tags", label: "Tags", content: <Tags tags={tags.data} loading={tags.loading} /> },
          ]}
        />
      </SpaceBetween>
      {del && (
        <DeleteModal
          visible
          noun="Topic"
          names={[short(arn)]}
          warning="Its subscriptions are deleted too."
          onCancel={() => setDel(false)}
          onConfirm={async () => {
            await sns("DeleteTopic", { TopicArn: arn });
            flash({ type: "success", content: `Deleted topic ${short(arn)}.` });
            nav(B);
          }}
        />
      )}
    </Page>
  );
}

function Subscriptions() {
  return (
    <Page s={S} crumbs={crumbs(S, { text: "Subscriptions", href: `${B}/subscriptions` })}>
      <SubsTable title="Subscriptions" />
    </Page>
  );
}

function SnsRoutes() {
  return (
    <Routes>
      <Route index element={<TopicList />} />
      <Route path="create" element={<CreateTopic />} />
      <Route path="topic" element={<TopicDetail />} />
      <Route path="subscriptions" element={<Subscriptions />} />
      <Route path="*" element={<GenericServiceRoutes />} />
    </Routes>
  );
}

registerPlugin({ service: "sns", Routes: SnsRoutes });
