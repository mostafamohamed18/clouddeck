import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function call(page: Page, svc: string, op: string, params: object = {}) {
  const j = await (await page.request.post(`/api/invoke/${svc}/${op}`, { headers: H, data: { params } })).json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}
const id = () => `cd-e2e-${Date.now().toString(36)}`;

test("Route 53: zone, A record, delete zone (records first)", async ({ page }) => {
  test.setTimeout(240_000);
  const zone = `${id()}.example.`;
  let zoneId = "";
  try {
    await page.goto("/s/route53/create");
    await page.getByTestId("field-name").locator("input").fill(zone);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/route53\/zones\//, { timeout: 30_000 });
    zoneId = decodeURIComponent(page.url().split("/zones/")[1]);
    await page.getByTestId("create-record").click();
    await page.getByTestId("record-name").locator("input").fill("www");
    await page.getByTestId("record-values").locator("textarea").fill("not-an-ip");
    await expect(page.getByText("A records need IPv4 addresses.")).toBeVisible();
    await page.getByTestId("record-values").locator("textarea").fill("192.0.2.10");
    await page.getByTestId("save-record").click();
    await expect(page.getByTestId("records")).toContainText(`www.${zone}`, { timeout: 30_000 });
    await expect(page.getByTestId("records")).toContainText("192.0.2.10");
    await page.getByTestId("delete-zone").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(zone);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/route53$/, { timeout: 30_000 });
  } finally {
    if (zoneId) {
      const sets = (await call(page, "route53", "ListResourceRecordSets", { HostedZoneId: zoneId }).catch(() => ({ ResourceRecordSets: [] }))).ResourceRecordSets;
      const extra = sets.filter((s: { Type: string }) => s.Type !== "NS" && s.Type !== "SOA");
      if (extra.length) await call(page, "route53", "ChangeResourceRecordSets", { HostedZoneId: zoneId, ChangeBatch: { Changes: extra.map((s: object) => ({ Action: "DELETE", ResourceRecordSet: s })) } }).catch(() => undefined);
      await call(page, "route53", "DeleteHostedZone", { Id: zoneId }).catch(() => undefined);
    }
  }
});

test("RDS: create database, available with endpoint, delete without snapshot", async ({ page }) => {
  test.setTimeout(300_000);
  const n = id();
  try {
    await page.goto("/s/rds/create");
    await page.getByTestId("field-id").locator("input").fill(n);
    await page.getByTestId("field-pass").locator("input").fill("short");
    await page.getByTestId("submit").click();
    await expect(page.getByText(/Master password: at least 8/).first()).toBeVisible();
    await page.getByTestId("field-pass").locator("input").fill("e2e-password-1");
    await page.getByTestId("field-pass2").locator("input").fill("e2e-password-1");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/rds/databases/${n}$`), { timeout: 30_000 });
    await expect(async () => {
      await page.getByTestId("refresh-db").click();
      await expect(page.getByTestId("db-status")).toContainText(/available/i, { timeout: 3_000 });
    }).toPass({ timeout: 120_000 });
    await page.getByRole("tab", { name: "Connectivity & security" }).click();
    await expect(page.getByTestId("db-endpoint")).not.toHaveText("-");
    await page.getByTestId("delete-db").click();
    await page.getByRole("checkbox", { name: "Create a final snapshot" }).uncheck();
    await page.getByTestId("delete-db-confirm").locator("input").fill("delete me");
    await page.getByTestId("confirm-delete-db").click();
    await expect(page).toHaveURL(/\/s\/rds$/, { timeout: 30_000 });
  } finally {
    await call(page, "rds", "DeleteDBInstance", { DBInstanceIdentifier: n, SkipFinalSnapshot: true }).catch(() => undefined);
  }
});

test("API Gateway: REST API, resource, mock GET method, deploy stage, delete", async ({ page }) => {
  test.setTimeout(240_000);
  const n = id();
  let apiId = "";
  try {
    await page.goto("/s/apigateway/create");
    await page.getByTestId("field-name").locator("input").fill(n);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/apigateway\/apis\//, { timeout: 30_000 });
    apiId = decodeURIComponent(page.url().split("/apis/")[1]);
    await page.getByTestId("create-resource").click();
    await page.getByTestId("resource-name").locator("input").fill("items");
    await page.getByTestId("confirm-resource").click();
    await expect(page.getByTestId("resources-table")).toContainText("/items", { timeout: 30_000 });
    await page.getByRole("row", { name: /\/items/ }).getByRole("radio").check();
    await page.getByTestId("create-method").click();
    await page.getByTestId("confirm-method").click();
    await expect(page.getByTestId("resources-table")).toContainText("MOCK", { timeout: 30_000 });
    await page.getByRole("tab", { name: "Stages" }).click();
    await page.getByTestId("deploy-api").click();
    await page.getByTestId("confirm-deploy").click();
    await expect(page.getByTestId("stages-table")).toContainText("dev", { timeout: 30_000 });
    await page.getByTestId("delete-api").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(n);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/apigateway$/, { timeout: 30_000 });
  } finally {
    if (apiId) await call(page, "apigateway", "DeleteRestApi", { restApiId: apiId }).catch(() => undefined);
  }
});
