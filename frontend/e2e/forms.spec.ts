import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };

async function invoke(page: Page, service: string, op: string, params: object) {
  const r = await page.request.post(`/api/invoke/${service}/${op}`, { headers: H, data: { params } });
  return r.json();
}

test("fill example values: SQS queue is created from the filled form", async ({ page }) => {
  await page.goto("/s/sqs/r/Queue/create");
  await page.getByTestId("autofill").click();
  await expect(page.getByTestId("autofill-note")).toContainText("Filled Queue Name");
  const name = await page.getByTestId("field-QueueName").locator("input").inputValue();
  expect(name).toMatch(/^clouddeck-queue-/);
  await page.getByTestId("submit").click();
  await expect(page.getByTestId("row-link").filter({ hasText: name })).toBeVisible({ timeout: 15_000 });
  const url = (await invoke(page, "sqs", "GetQueueUrl", { QueueName: name })).result.QueueUrl;
  await invoke(page, "sqs", "DeleteQueue", { QueueUrl: url });
});

test("fill example values: subnet goes into an existing VPC without overlapping its subnets", async ({ page }) => {
  await page.goto("/s/ec2/r/Subnet/create");
  await page.getByTestId("autofill").click();
  await expect(page.getByTestId("autofill-note")).toContainText("Vpc Id");
  const vpcId = await page.getByTestId("field-VpcId").locator("input").inputValue();
  const cidr = await page.getByTestId("field-CidrBlock").locator("input").inputValue();
  expect(vpcId).toMatch(/^vpc-/);
  expect(cidr).toMatch(/^\d+\.\d+\.\d+\.\d+\/2\d$/);
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/\/s\/ec2\/r\/Subnet\??$/, { timeout: 15_000 });
  const subs = (await invoke(page, "ec2", "DescribeSubnets", { Filters: [{ Name: "cidr-block", Values: [cidr] }] })).result.Subnets;
  expect(subs.length).toBe(1);
  expect(subs[0].VpcId).toBe(vpcId);
  await invoke(page, "ec2", "DeleteSubnet", { SubnetId: subs[0].SubnetId });
});

test("unsupported option: purple mark after the emulator's 501, error visible, nothing created", async ({ page }) => {
  const before = (await invoke(page, "ec2", "DescribeVpcs", {})).result.Vpcs.length;
  await page.goto("/s/ec2/r/Vpc/create");
  await page.getByTestId("field-CidrBlock").locator("input").fill("10.124.0.0/16");
  await page.getByText(/^Additional settings/).click();
  const section = page.getByTestId("section-VpcEncryptionControl");
  await section.getByText("Vpc Encryption Control", { exact: true }).first().click();
  await page.getByTestId("field-VpcEncryptionControl.Mode").getByRole("button").first().click();
  await page.getByRole("option", { name: "monitor" }).click();
  await page.getByTestId("submit").click();
  // error is shown in the sticky notification bar, visible without scrolling
  const flash = page.locator('[data-testid="not-supported"], .awsui-flashbar, [class*="flashbar"]').filter({ hasText: "encryption control" }).first();
  await expect(flash).toBeInViewport({ timeout: 15_000 });
  // and the option itself is now marked
  await expect(section.getByTestId("feature-gap")).toContainText("encryption control");
  await expect(section).toContainText("Won't work on this emulator");
  expect((await invoke(page, "ec2", "DescribeVpcs", {})).result.Vpcs.length).toBe(before);
  // the mark is remembered for the next visit
  await page.goto("/s/ec2/r/Vpc/create");
  await page.getByText(/^Additional settings/).click();
  await expect(page.getByTestId("section-VpcEncryptionControl")).toContainText("Won't work on this emulator");
});

test("API explorer brings a failing response into view", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/s/sqs/explorer?op=GetQueueUrl");
  await page.getByTestId("field-QueueName").locator("input").fill("clouddeck-does-not-exist");
  await page.getByTestId("run").click();
  await expect(page.getByTestId("explorer-response")).toBeInViewport({ timeout: 15_000 });
});
