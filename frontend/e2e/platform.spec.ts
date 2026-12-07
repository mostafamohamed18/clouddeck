import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function call(page: Page, svc: string, op: string, params: object = {}) {
  const j = await (await page.request.post(`/api/invoke/${svc}/${op}`, { headers: H, data: { params } })).json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}
const id = () => `cd-e2e-${Date.now().toString(36)}`;
async function confirmDelete(page: Page, name: string) {
  await page.getByTestId("delete-confirm-input").locator("input").fill(name);
  await page.getByTestId("confirm-delete").click();
}
async function editorText(page: Page, text: string, nth = 0) {
  await page.locator(".ace_text-input").nth(nth).focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(text);
}

test("CloudFormation: create stack with a parameter, outputs and resources, delete", async ({ page }) => {
  test.setTimeout(300_000);
  const n = id();
  try {
    await page.goto("/s/cloudformation/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("param-Stage").locator("input").fill("e2e");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/cloudformation\/stack\?name=/, { timeout: 30_000 });
    await expect(async () => {
      await page.getByTestId("refresh-stack").click();
      await expect(page.getByTestId("stack-status")).toContainText("CREATE_COMPLETE", { timeout: 3_000 });
    }).toPass({ timeout: 90_000 });
    await page.getByRole("tab", { name: "Outputs" }).click();
    await expect(page.getByTestId("stack-outputs")).toContainText("QueueUrl");
    await page.getByRole("tab", { name: "Resources" }).click();
    await expect(page.getByTestId("stack-resources")).toContainText("AWS::SSM::Parameter");
    expect((await call(page, "ssm", "GetParameter", { Name: `/${n}/stage` })).Parameter.Value).toBe("e2e");
    await page.getByTestId("delete-stack").click();
    await confirmDelete(page, n);
    await expect(page).toHaveURL(/\/s\/cloudformation$/, { timeout: 30_000 });
  } finally {
    await call(page, "cloudformation", "DeleteStack", { StackName: n }).catch(() => undefined);
  }
});

test("ECR: create repository, push commands, delete", async ({ page }) => {
  test.setTimeout(200_000);
  const n = `${id()}/app`;
  try {
    await page.goto("/s/ecr/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("submit").click();
    await expect(page.getByTestId("repo-uri")).toContainText(n, { timeout: 30_000 });
    await page.getByTestId("push-commands").click();
    await expect(page.getByRole("dialog")).toContainText(`docker push`);
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).first().click();
    await page.getByTestId("delete-repo").click();
    await confirmDelete(page, n);
    await expect(page).toHaveURL(/\/s\/ecr$/, { timeout: 30_000 });
  } finally {
    await call(page, "ecr", "DeleteRepository", { repositoryName: n, force: true }).catch(() => undefined);
  }
});

test("ECS: cluster, task definition (JSON), service, delete", async ({ page }) => {
  test.setTimeout(300_000);
  const n = id();
  try {
    await page.goto("/s/ecs/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/ecs/clusters/${n}$`), { timeout: 30_000 });

    await page.goto("/s/ecs/task-definitions/create");
    await editorText(page, JSON.stringify({ family: n, networkMode: "awsvpc", requiresCompatibilities: ["FARGATE"], cpu: "256", memory: "512", containerDefinitions: [{ name: "web", image: "nginx:latest", essential: true }] }));
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/ecs/task-definitions/${n}$`), { timeout: 30_000 });
    await expect(page.getByText(`${n}:1`).first()).toBeVisible({ timeout: 30_000 });

    await page.goto(`/s/ecs/clusters/${n}`);
    await page.getByTestId("create-service").click();
    await page.getByTestId("pick-td").click();
    await page.getByRole("option", { name: `${n}:1` }).click();
    await page.getByTestId("service-name").locator("input").fill("web");
    await page.getByTestId("confirm-service").click();
    await expect(page.getByTestId("services-table")).toContainText("web", { timeout: 30_000 });
  } finally {
    await call(page, "ecs", "DeleteService", { cluster: n, service: "web", force: true }).catch(() => undefined);
    await call(page, "ecs", "DeregisterTaskDefinition", { taskDefinition: `${n}:1` }).catch(() => undefined);
    await call(page, "ecs", "DeleteTaskDefinitions", { taskDefinitions: [`${n}:1`] }).catch(() => undefined);
    await call(page, "ecs", "DeleteCluster", { cluster: n }).catch(() => undefined);
  }
});

test("Step Functions: create with graph, run, colored graph and output, delete", async ({ page }) => {
  test.setTimeout(300_000);
  const n = id();
  try {
    await page.goto("/s/stepfunctions/create");
    await expect(page.getByTestId("state-Shout")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/stepfunctions\/state-machine\?arn=/, { timeout: 30_000 });
    await page.getByTestId("start-execution").click();
    await page.getByTestId("confirm-start").click();
    await expect(page).toHaveURL(/\/s\/stepfunctions\/execution\?arn=/, { timeout: 30_000 });
    await expect(async () => {
      await page.getByTestId("refresh-execution").click();
      await expect(page.getByTestId("execution-status")).toContainText("SUCCEEDED", { timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId("state-Shout")).toHaveAttribute("data-status", "succeeded");
    await expect(page.getByTestId("execution-output")).toContainText("HELLO!");
    await page.getByRole("link", { name: n }).first().click();
    await page.getByTestId("delete-sm").click();
    await confirmDelete(page, n);
    await expect(page).toHaveURL(/\/s\/stepfunctions$/, { timeout: 30_000 });
  } finally {
    const sms = (await call(page, "stepfunctions", "ListStateMachines")).stateMachines.filter((m: { name: string }) => m.name === n);
    for (const m of sms) await call(page, "stepfunctions", "DeleteStateMachine", { stateMachineArn: m.stateMachineArn }).catch(() => undefined);
    for (const r of (await call(page, "iam", "ListRoles")).Roles.filter((r: { RoleName: string }) => r.RoleName.startsWith(`StepFunctions-${n}-role-`))) await call(page, "iam", "DeleteRole", { RoleName: r.RoleName });
  }
});

test("EventBridge: rule with pattern and SQS target delivers events, delete", async ({ page }) => {
  test.setTimeout(240_000);
  const n = id();
  const url = (await call(page, "sqs", "CreateQueue", { QueueName: `${n}-q` })).QueueUrl;
  try {
    await page.goto("/s/events/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await editorText(page, JSON.stringify({ source: [n] }));
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/events\/rule\?/, { timeout: 30_000 });
    await page.getByTestId("add-target").click();
    await page.getByTestId("pick-target").click();
    await page.getByRole("option", { name: `SQS: ${n}-q` }).click();
    await page.getByTestId("confirm-target").click();
    await expect(page.getByTestId("targets-table")).toContainText(`${n}-q`, { timeout: 30_000 });
    await call(page, "events", "PutEvents", { Entries: [{ Source: n, DetailType: "Test", Detail: '{"hello":"bus"}' }] });
    await expect(async () => {
      const r = await call(page, "sqs", "ReceiveMessage", { QueueUrl: url, WaitTimeSeconds: 2 });
      expect(JSON.stringify(r.Messages ?? [])).toContain("bus");
    }).toPass({ timeout: 30_000 });
    await page.getByTestId("delete-rule").click();
    await confirmDelete(page, n);
    await expect(page).toHaveURL(/\/s\/events\?bus=default$/, { timeout: 30_000 });
  } finally {
    await call(page, "events", "RemoveTargets", { Rule: n, Ids: (await call(page, "events", "ListTargetsByRule", { Rule: n }).catch(() => ({ Targets: [] }))).Targets.map((t: { Id: string }) => t.Id) }).catch(() => undefined);
    await call(page, "events", "DeleteRule", { Name: n }).catch(() => undefined);
    await call(page, "sqs", "DeleteQueue", { QueueUrl: url }).catch(() => undefined);
  }
});

test("Kinesis: create stream, put and read a record, delete", async ({ page }) => {
  test.setTimeout(240_000);
  const n = id();
  try {
    await page.goto("/s/kinesis/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/kinesis/streams/${n}$`), { timeout: 30_000 });
    await expect(async () => {
      await page.getByRole("button", { name: "Refresh" }).click();
      await expect(page.getByTestId("stream-status")).toContainText("ACTIVE", { timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    await page.getByTestId("record-data").locator("textarea").fill("hello stream");
    await page.getByTestId("put-record").click();
    await expect(page.getByText(/Put record \d+ into shard/)).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("get-records").click();
    await expect(page.getByTestId("records")).toContainText("hello stream", { timeout: 30_000 });
    await page.getByTestId("delete-stream").click();
    await confirmDelete(page, n);
    await expect(page).toHaveURL(/\/s\/kinesis$/, { timeout: 30_000 });
  } finally {
    await call(page, "kinesis", "DeleteStream", { StreamName: n, EnforceConsumerDeletion: true }).catch(() => undefined);
  }
});
