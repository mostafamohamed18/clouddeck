import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function call(page: Page, svc: string, op: string, params: object = {}) {
  const j = await (await page.request.post(`/api/invoke/${svc}/${op}`, { headers: H, data: { params } })).json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}

test("Lambda: create (new role), view/edit/deploy code, test invoke, configure, version, delete", async ({ page }) => {
  test.setTimeout(400_000);
  const fn = `cd-e2e-${Date.now().toString(36)}`;
  try {
    await page.goto("/s/lambda/functions/create");
    await page.getByTestId("field-name").locator("input").fill(fn);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/lambda/functions/${fn}$`), { timeout: 30_000 });

    // code is loaded from the deployment package
    await expect(page.getByLabel(/Code of lambda_function.py/)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".ace_content")).toContainText("Hello from CloudDeck");

    // edit + deploy
    await page.locator(".ace_text-input").focus();
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText('import os\n\ndef lambda_handler(event, context):\n    print("hi from the test")\n    return {"greeting": "hello " + event.get("name", "?"), "stage": os.environ.get("STAGE", "none")}\n');
    await page.getByTestId("deploy").click();
    await expect(page.getByTestId("deploy")).toBeDisabled({ timeout: 60_000 });

    // environment variable
    await page.getByRole("tab", { name: "Configuration" }).click();
    await page.getByTestId("edit-env").click();
    await page.getByRole("textbox", { name: "Key" }).first().fill("STAGE");
    await page.getByRole("textbox", { name: "Value" }).first().fill("e2e");
    await page.getByTestId("save-env").click();
    await expect(page.getByTestId("edit-env")).toBeVisible({ timeout: 60_000 });
    // memory + timeout, with validation
    await page.getByTestId("edit-general").click();
    await page.getByTestId("field-memory").locator("input").fill("64");
    await expect(page.getByText("Memory must be 128-10240 MB.")).toBeVisible();
    await page.getByTestId("field-memory").locator("input").fill("256");
    await page.getByTestId("field-timeout").locator("input").fill("10");
    await page.getByTestId("save-general").click();
    await expect(page.getByTestId("memory")).toHaveText("256 MB", { timeout: 60_000 });
    await expect(page.getByTestId("timeout")).toHaveText("10 sec");

    // test invoke runs the deployed code with the env var
    await page.getByRole("tab", { name: "Test" }).click();
    await page.locator(".ace_text-input").focus();
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText('{"name": "CloudDeck"}');
    await page.getByTestId("invoke").click();
    await expect(page.getByTestId("invoke-payload")).toContainText('"greeting": "hello CloudDeck"', { timeout: 60_000 });
    await expect(page.getByTestId("invoke-payload")).toContainText('"stage": "e2e"');
    await expect(page.getByTestId("invoke-logs")).toContainText("hi from the test");

    // publish a version
    await page.getByRole("tab", { name: "Versions and aliases" }).click();
    await page.getByTestId("publish-version").click();
    await expect(page.getByRole("cell", { name: "1", exact: true })).toBeVisible({ timeout: 30_000 });

    // delete via UI
    await page.getByTestId("delete-function").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(fn);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/lambda$/, { timeout: 15_000 });
  } finally {
    await call(page, "lambda", "DeleteFunction", { FunctionName: fn }).catch(() => undefined);
    // invoking the function made its log group
    await call(page, "logs", "DeleteLogGroup", { logGroupName: `/aws/lambda/${fn}` }).catch(() => undefined);
    // the execution role the form created: "<fn>-role-xxxxxx"
    const roles = (await call(page, "iam", "ListRoles")).Roles.filter((r: { RoleName: string }) => r.RoleName.startsWith(`${fn}-role-`));
    for (const r of roles) {
      for (const p of (await call(page, "iam", "ListAttachedRolePolicies", { RoleName: r.RoleName })).AttachedPolicies) await call(page, "iam", "DetachRolePolicy", { RoleName: r.RoleName, PolicyArn: p.PolicyArn });
      await call(page, "iam", "DeleteRole", { RoleName: r.RoleName });
    }
  }
  expect((await call(page, "lambda", "ListFunctions")).Functions.map((f: { FunctionName: string }) => f.FunctionName)).not.toContain(fn);
});
