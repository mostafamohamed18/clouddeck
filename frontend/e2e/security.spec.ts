import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function call(page: Page, svc: string, op: string, params: object = {}) {
  const j = await (await page.request.post(`/api/invoke/${svc}/${op}`, { headers: H, data: { params } })).json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}
const id = () => `cd-e2e-${Date.now().toString(36)}`;

test("Secrets Manager: store key/value secret, retrieve, edit, delete", async ({ page }) => {
  test.setTimeout(240_000);
  const n = id();
  try {
    await page.goto("/s/secretsmanager/create");
    await page.getByRole("textbox", { name: "Secret key" }).first().fill("username");
    await page.locator('input[type="password"]').first().fill("s3cret-1");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/secretsmanager\/secret\?id=/, { timeout: 30_000 });

    await page.getByTestId("retrieve").click();
    await expect(page.getByTestId("secret-rows")).toContainText("s3cret-1", { timeout: 30_000 });
    await page.getByTestId("edit-value").click();
    await page.getByRole("dialog").locator('input[type="password"]').first().fill("s3cret-2");
    await page.getByTestId("save-value").click();
    await expect(page.getByTestId("secret-rows")).toContainText("s3cret-2", { timeout: 30_000 });
    expect((await call(page, "secretsmanager", "GetSecretValue", { SecretId: n })).SecretString).toBe('{"username":"s3cret-2"}');

    await page.getByTestId("delete-secret").click();
    await page.getByRole("radio", { name: /Delete immediately/ }).check();
    await page.getByTestId("confirm-delete-secret").click();
    await expect(page).toHaveURL(/\/s\/secretsmanager$/, { timeout: 30_000 });
  } finally {
    await call(page, "secretsmanager", "DeleteSecret", { SecretId: n, ForceDeleteWithoutRecovery: true }).catch(() => undefined);
  }
});

test("SSM Parameter Store: create, edit (new version), delete", async ({ page }) => {
  test.setTimeout(240_000);
  const n = `/${id()}/db-url`;
  try {
    await page.goto("/s/ssm/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("field-value").locator("textarea").fill("postgres://one");
    await page.getByTestId("submit").click();
    await expect(page.getByTestId("parameter-value")).toHaveText("postgres://one", { timeout: 30_000 });
    await page.getByTestId("edit-parameter").click();
    await page.getByTestId("field-value").locator("textarea").fill("postgres://two");
    await page.getByTestId("submit").click();
    await expect(page.getByTestId("parameter-value")).toHaveText("postgres://two", { timeout: 30_000 });
    await expect(page.getByTestId("parameter-version")).toHaveText("2");
    await page.getByTestId("delete-parameter").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(n);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/ssm$/, { timeout: 30_000 });
  } finally {
    await call(page, "ssm", "DeleteParameter", { Name: n }).catch(() => undefined);
  }
});

test("KMS: create key with alias, encrypt/decrypt, disable/enable, schedule deletion", async ({ page }) => {
  test.setTimeout(240_000);
  const alias = id();
  let keyId = "";
  try {
    await page.goto("/s/kms/create");
    await page.getByTestId("field-alias").locator("input").fill(alias);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/kms\/keys\//, { timeout: 30_000 });
    keyId = decodeURIComponent(page.url().split("/keys/")[1]);
    await expect(page.getByRole("heading", { name: `alias/${alias}` })).toBeVisible({ timeout: 30_000 });

    await page.getByRole("tab", { name: "Encrypt and decrypt" }).click();
    await page.getByTestId("plaintext").locator("textarea").fill("top secret ✓");
    await page.getByTestId("encrypt").click();
    await expect(page.getByTestId("ciphertext").locator("textarea")).not.toHaveValue("", { timeout: 30_000 });
    await page.getByTestId("decrypt").click();
    await expect(page.getByTestId("decrypted")).toHaveText("top secret ✓", { timeout: 30_000 });

    await page.getByTestId("DisableKey").click();
    await expect(page.getByTestId("key-state")).toContainText("Disabled", { timeout: 30_000 });
    await page.getByTestId("EnableKey").click();
    await expect(page.getByTestId("key-state")).toContainText("Enabled", { timeout: 30_000 });

    await page.getByTestId("schedule-deletion").click();
    await page.getByTestId("confirm-schedule").click();
    await expect(page.getByTestId("key-state")).toContainText(/Pending/i, { timeout: 30_000 });
  } finally {
    if (keyId) {
      await call(page, "kms", "DeleteAlias", { AliasName: `alias/${alias}` }).catch(() => undefined);
      await call(page, "kms", "ScheduleKeyDeletion", { KeyId: keyId, PendingWindowInDays: 7 }).catch(() => undefined);
    }
  }
});

test("CloudWatch Logs: create group, view and filter events, retention, delete", async ({ page }) => {
  test.setTimeout(240_000);
  const g = `/cd-e2e/${id()}`;
  try {
    await page.goto("/s/cloudwatch/logs/create");
    await page.getByTestId("field-name").locator("input").fill(g);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/cloudwatch\/logs\/group\?name=/, { timeout: 30_000 });
    const now = Date.now();
    await call(page, "logs", "CreateLogStream", { logGroupName: g, logStreamName: "s1" });
    await call(page, "logs", "PutLogEvents", { logGroupName: g, logStreamName: "s1", logEvents: [{ timestamp: now - 2000, message: "INFO started" }, { timestamp: now - 1000, message: "ERROR boom" }] });

    await page.getByTestId("edit-retention").click();
    await page.getByTestId("retention-select").click();
    await page.getByRole("option", { name: "7 day(s)", exact: true }).click();
    await page.getByTestId("save-retention").click();
    await expect(page.getByTestId("retention")).toHaveText("7 day(s)", { timeout: 30_000 });

    await page.reload();
    await page.getByTestId("log-stream-link").filter({ hasText: "s1" }).click();
    await expect(page.getByTestId("log-events")).toContainText("ERROR boom", { timeout: 30_000 });
    await expect(page.getByTestId("log-events")).toContainText("INFO started");
    const f = page.getByTestId("event-filter").locator("input");
    await f.fill("ERROR");
    await f.press("Enter");
    await expect(page.getByTestId("log-events")).not.toContainText("INFO started", { timeout: 30_000 });
    await expect(page.getByTestId("log-events")).toContainText("ERROR boom");

    await page.goto(`/s/cloudwatch/logs/group?name=${encodeURIComponent(g)}`);
    await page.getByTestId("delete-log-group").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(g);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/cloudwatch\/logs$/, { timeout: 30_000 });
  } finally {
    await call(page, "logs", "DeleteLogGroup", { logGroupName: g }).catch(() => undefined);
  }
});
