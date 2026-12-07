import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function call(page: Page, svc: string, op: string, params: object = {}) {
  const j = await (await page.request.post(`/api/invoke/${svc}/${op}`, { headers: H, data: { params } })).json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}
const id = () => `cd-e2e-${Date.now().toString(36)}`;

test("SQS: create, send, poll, configure, delete", async ({ page }) => {
  test.setTimeout(240_000);
  const q = id();
  let url = "";
  try {
    await page.goto("/s/sqs/create");
    await page.getByTestId("field-name").locator("input").fill(q);
    await page.getByTestId("field-vis").locator("input").fill("99999");
    await page.getByTestId("submit").click();
    await expect(page.getByText("Visibility timeout must be 0-43200 seconds.").first()).toBeVisible();
    await page.getByTestId("field-vis").locator("input").fill("30");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/sqs\/queue\?url=/, { timeout: 30_000 });
    url = new URL(page.url()).searchParams.get("url")!;

    await page.getByTestId("message-body").locator("textarea").fill("hello queue");
    await page.getByTestId("send-message").click();
    await expect(page.getByText(/Sent message/)).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("poll").click();
    await expect(page.getByTestId("messages-table")).toContainText("hello queue", { timeout: 30_000 });

    await page.getByRole("tab", { name: "Configuration" }).click();
    await page.getByTestId("edit-config").click();
    await page.getByTestId("field-vis").locator("input").fill("45");
    await page.getByTestId("save-config").click();
    await expect(page.getByTestId("cfg-visibility")).toHaveText("45 second(s)", { timeout: 30_000 });

    await page.getByTestId("delete-queue").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(q);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/sqs$/, { timeout: 30_000 });
  } finally {
    if (url) await call(page, "sqs", "DeleteQueue", { QueueUrl: url }).catch(() => undefined);
  }
});

test("SNS: create topic, subscribe a queue, publish, delivery reaches the queue", async ({ page }) => {
  test.setTimeout(240_000);
  const n = id();
  const url = (await call(page, "sqs", "CreateQueue", { QueueName: `${n}-q` })).QueueUrl;
  let topic = "";
  try {
    await page.goto("/s/sns/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/sns\/topic\?arn=/, { timeout: 30_000 });
    topic = new URL(page.url()).searchParams.get("arn")!;

    await page.getByTestId("subscribe").click();
    await page.getByTestId("pick-queue").click();
    await page.getByRole("option", { name: new RegExp(`${n}-q`) }).click();
    await page.getByTestId("confirm-subscribe").click();
    await expect(page.getByTestId("subscriptions-table")).toContainText(`${n}-q`, { timeout: 30_000 });

    await page.getByRole("tab", { name: "Publish message" }).click();
    await page.getByTestId("publish-body").locator("textarea").fill("hello topic");
    await page.getByTestId("publish-message").click();
    await expect(page.getByText(/Published message/)).toBeVisible({ timeout: 30_000 });
    await expect(async () => {
      const r = await call(page, "sqs", "ReceiveMessage", { QueueUrl: url, WaitTimeSeconds: 2 });
      expect(JSON.stringify(r.Messages ?? [])).toContain("hello topic");
    }).toPass({ timeout: 30_000 });

    await page.getByTestId("delete-topic").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(n);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/sns$/, { timeout: 30_000 });
  } finally {
    if (topic) await call(page, "sns", "DeleteTopic", { TopicArn: topic }).catch(() => undefined);
    await call(page, "sqs", "DeleteQueue", { QueueUrl: url }).catch(() => undefined);
  }
});
