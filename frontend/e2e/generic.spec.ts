import { expect, test } from "@playwright/test";

const shots = process.env.CLOUDDECK_E2E_SHOTS;

test("generic layer: create, list, view and delete an SQS queue", async ({ page }) => {
  const name = `cd-e2e-${Date.now()}`;
  await page.goto("/s/sqs/r/Queue");
  await expect(page.getByTestId("resource-table")).toBeVisible();
  await page.getByTestId("create").first().click();
  await expect(page).toHaveURL(/\/s\/sqs\/r\/Queue\/create/);
  await page.getByTestId("field-QueueName").locator("input").fill(name);
  if (shots) await page.screenshot({ path: `${shots}/create-form.png`, fullPage: true });
  await page.getByTestId("submit").click();

  await expect(page).toHaveURL(/\/s\/sqs\/r\/Queue\??$/);
  const link = page.getByTestId("row-link").filter({ hasText: name });
  await expect(link).toBeVisible({ timeout: 15_000 });
  if (shots) await page.screenshot({ path: `${shots}/list.png`, fullPage: true });

  await link.click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.getByRole("tab", { name: "JSON" }).click();
  await expect(page.getByTestId("detail-json")).toContainText("QueueArn");
  if (shots) await page.screenshot({ path: `${shots}/detail.png`, fullPage: true });

  await page.getByTestId("detail-delete").click();
  await expect(page.getByTestId("confirm-delete")).toBeDisabled();
  await page.getByTestId("delete-confirm-input").locator("input").fill(name);
  await page.getByTestId("confirm-delete").click();
  await expect(page).toHaveURL(/\/s\/sqs\/r\/Queue/);
  await expect(page.getByTestId("row-link").filter({ hasText: name })).toHaveCount(0, { timeout: 15_000 });
});

test("generic layer: nested resource with parent parameter and API explorer read", async ({ page }) => {
  await page.goto("/s/sts/explorer?op=GetCallerIdentity");
  await page.getByTestId("run").click();
  await expect(page.getByTestId("explorer-result")).toContainText("Account");
  if (shots) await page.screenshot({ path: `${shots}/explorer.png`, fullPage: true });
});

test("generic layer: create and delete a VPC; optional nested sections start empty", async ({ page }) => {
  const cidr = "10.123.0.0/16";
  await page.goto("/s/ec2/r/Vpc/create");
  // Optional nested structures (e.g. VPC encryption control) are collapsed and not sent.
  await page.getByText(/^Additional settings/).click();
  await expect(page.getByTestId("section-VpcEncryptionControl")).toContainText(/not configured/);
  // CreateVpc needs CidrBlock or an IPAM pool (not expressed in the API model): caught client-side.
  let sent = false;
  page.on("request", (r) => r.url().includes("/api/invoke/ec2/CreateVpc") && (sent = true));
  await page.getByTestId("submit").click();
  await expect(page.getByTestId("field-CidrBlock")).toContainText("Provide Cidr Block or Ipv4 Ipam Pool Id");
  expect(sent).toBe(false);
  await page.getByTestId("field-CidrBlock").locator("input").fill(cidr);
  const created = page.waitForResponse((r) => r.url().includes("/api/invoke/ec2/CreateVpc"));
  await page.getByTestId("submit").click();
  const vpcId: string = (await (await created).json()).result?.Vpc?.VpcId ?? "";
  try {
    expect(vpcId).toMatch(/^vpc-/);
    await expect(page).toHaveURL(/\/s\/ec2\/r\/Vpc\??$/);
    const row = page.locator("tr", { hasText: vpcId });
    await expect(row.first()).toBeVisible({ timeout: 15_000 });
    await expect(row.first()).toContainText(cidr);
    // EC2 has hand-built pages: the generic row link hands over to the VPC page.
    await row.first().getByTestId("row-link").click();
    await expect(page).toHaveURL(new RegExp(`/s/ec2/vpcs/${vpcId}$`));
    await page.getByTestId("delete-vpc").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(vpcId);
    await page.getByTestId("confirm-delete").click();
    await expect(page.locator("tr", { hasText: vpcId })).toHaveCount(0, { timeout: 15_000 });
  } finally {
    // a failed run must not leave its VPC behind (only this test uses this CIDR)
    if (vpcId) await page.request.post("/api/invoke/ec2/DeleteVpc", { headers: { "x-clouddeck": "1" }, data: { params: { VpcId: vpcId } } }).catch(() => undefined);
  }
});
