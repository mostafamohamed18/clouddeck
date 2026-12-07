import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function ec2(page: Page, op: string, params: object = {}) {
  const r = await page.request.post(`/api/invoke/ec2/${op}`, { headers: H, data: { params } });
  const j = await r.json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}
const idFromUrl = (page: Page) => page.url().split("/").pop()!.split("?")[0];

test("EC2/VPC: VPC, subnet, gateway + route, security group rules, key pair, launch/stop/start/terminate", async ({ page }) => {
  test.setTimeout(240_000);
  const tag = `cd-e2e-${Date.now().toString(36)}`;
  const made: { vpc?: string; subnet?: string; igw?: string; sg?: string; key?: string; inst?: string; rtb?: string } = {};
  try {
    // VPC
    await page.goto("/s/ec2/vpcs/create");
    await page.getByTestId("field-name").locator("input").fill(tag);
    await page.getByTestId("field-cidr").locator("input").fill("10.77.0.0/16");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/ec2\/vpcs\/vpc-/, { timeout: 15_000 });
    made.vpc = idFromUrl(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(tag);

    // Subnet (the form preselects the first non-default VPC; pick ours explicitly via API check after)
    await page.goto("/s/ec2/subnets/create");
    await page.getByText("VPC ID").locator("..").locator("..").getByRole("button").first().click();
    await page.getByRole("option", { name: new RegExp(made.vpc) }).click();
    await page.getByTestId("field-cidr").locator("input").fill("10.77.1.0/24");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/ec2\/subnets$/, { timeout: 15_000 });
    const sn = (await ec2(page, "DescribeSubnets", { Filters: [{ Name: "vpc-id", Values: [made.vpc] }] })).Subnets;
    expect(sn.map((s: { CidrBlock: string }) => s.CidrBlock)).toEqual(["10.77.1.0/24"]);
    made.subnet = sn[0].SubnetId;

    // Internet gateway: create, attach to our VPC
    await page.goto("/s/ec2/internet-gateways");
    const before = new Set(((await ec2(page, "DescribeInternetGateways")).InternetGateways as { InternetGatewayId: string }[]).map((g) => g.InternetGatewayId));
    await page.getByTestId("create-igw").click();
    await expect(page.locator('[class*="flashbar"]').filter({ hasText: "Created igw-" }).first()).toBeVisible({ timeout: 15_000 });
    made.igw = ((await ec2(page, "DescribeInternetGateways")).InternetGateways as { InternetGatewayId: string }[]).map((g) => g.InternetGatewayId).find((g) => !before.has(g));
    await page.getByTestId("igws").locator("tr", { hasText: made.igw! }).getByRole("radio").check();
    await page.getByTestId("igws-actions").click();
    await page.getByRole("menuitem", { name: "Attach to VPC" }).click();
    await page.getByTestId("pick-vpc").click();
    await page.getByRole("option", { name: new RegExp(made.vpc) }).click();
    await page.getByTestId("pick-confirm").click();
    await expect(page.getByTestId("igws").locator("tr", { hasText: made.igw! })).toContainText(made.vpc, { timeout: 15_000 });

    // Main route table of the VPC: add 0.0.0.0/0 -> igw
    made.rtb = (await ec2(page, "DescribeRouteTables", { Filters: [{ Name: "vpc-id", Values: [made.vpc] }] })).RouteTables[0].RouteTableId;
    await page.goto(`/s/ec2/route-tables/${made.rtb}`);
    await page.getByTestId("route-target").click();
    await page.getByRole("option", { name: new RegExp(made.igw!) }).click();
    await page.getByTestId("add-route").click();
    await expect(page.getByTestId("routes-table")).toContainText("0.0.0.0/0", { timeout: 15_000 });

    // Security group with an SSH rule (in the default VPC is fine; use ours via the select)
    await page.goto("/s/ec2/security-groups/create");
    await page.getByTestId("field-name").locator("input").fill(tag);
    await page.getByTestId("field-description").locator("input").fill("CloudDeck e2e");
    await page.getByText("VPC", { exact: true }).locator("..").locator("..").getByRole("button").first().click();
    await page.getByRole("option", { name: new RegExp(made.vpc) }).click();
    await page.getByTestId("add-inbound-rule").click();
    await page.getByTestId("rule-inbound-0-source").locator("input").fill("not-a-cidr");
    await page.getByTestId("submit").click();
    await expect(page.getByText('"not-a-cidr" is not a CIDR block').first()).toBeVisible();
    await page.getByTestId("rule-inbound-0-source").locator("input").fill("10.0.0.0/8");
    await page.getByRole("button", { name: "Custom TCP" }).first().click();
    await page.getByRole("option", { name: "SSH" }).click();
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/ec2\/security-groups\/sg-/, { timeout: 45_000 });
    made.sg = idFromUrl(page);
    await expect(page.getByTestId("inbound-rules")).toContainText("10.0.0.0/8", { timeout: 15_000 });
    await expect(page.getByTestId("inbound-rules")).toContainText("22");
    // edit: add HTTPS from anywhere
    await page.getByTestId("edit-inbound").click();
    await page.getByTestId("add-inbound-rule").click();
    await page.getByTestId("rule-inbound-1-source").locator("input").fill("0.0.0.0/0");
    await page.getByRole("button", { name: "Custom TCP" }).first().click();
    await page.getByRole("option", { name: "HTTPS" }).click();
    await page.getByTestId("save-inbound").click();
    await expect(page.getByTestId("inbound-rules")).toContainText("443", { timeout: 15_000 });

    // Key pair (private key is downloaded once)
    await page.goto("/s/ec2/key-pairs/create");
    await page.getByTestId("field-name").locator("input").fill(tag);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("submit").click()]);
    expect(dl.suggestedFilename()).toBe(`${tag}.pem`);
    made.key = tag;
    await expect(page.getByTestId("keypairs")).toContainText(tag, { timeout: 15_000 });

    // Launch into our subnet with our SG and key
    await page.goto("/s/ec2/instances/launch");
    await page.getByTestId("field-name").locator("input").fill(tag);
    await expect(page.getByTestId("field-image")).not.toContainText("Choose an image", { timeout: 20_000 });
    await page.getByTestId("field-key").getByRole("button").first().click();
    await page.getByRole("option", { name: tag }).click();
    await page.getByTestId("field-vpc").getByRole("button").first().click();
    await page.getByRole("option", { name: new RegExp(made.vpc) }).click();
    await expect(page.getByTestId("field-subnet")).toContainText(made.subnet!);
    await page.getByTestId("field-sgs").getByRole("button").first().click();
    await page.getByRole("option", { name: new RegExp(made.sg!) }).click();
    await page.keyboard.press("Escape");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/\/s\/ec2\/instances\/i-/, { timeout: 30_000 });
    made.inst = idFromUrl(page);
    // tags can show up a moment after launch (as on AWS): refresh until the name appears
    await expect(async () => {
      await page.getByRole("button", { name: "Refresh" }).first().click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText(tag, { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    const inst = (await ec2(page, "DescribeInstances", { InstanceIds: [made.inst] })).Reservations[0].Instances[0];
    expect(inst.SubnetId).toBe(made.subnet);
    expect(inst.KeyName).toBe(tag);
    expect(inst.SecurityGroups.map((g: { GroupId: string }) => g.GroupId)).toContain(made.sg);

    // stop -> start via the state menu (poll the emulator until each state settles)
    const waitState = async (want: string) => {
      await expect
        .poll(async () => (await ec2(page, "DescribeInstances", { InstanceIds: [made.inst] })).Reservations[0].Instances[0].State.Name, { timeout: 60_000 })
        .toBe(want);
      await page.getByRole("button", { name: "Refresh" }).first().click();
    };
    await waitState("running");
    await page.getByTestId("instance-state").click();
    await page.getByRole("menuitem", { name: "Stop instance" }).click();
    await waitState("stopped");
    await page.getByTestId("instance-state").click();
    await page.getByRole("menuitem", { name: "Start instance" }).click();
    await waitState("running");

    // terminate via the UI
    await page.getByTestId("instance-state").click();
    await page.getByRole("menuitem", { name: "Terminate (delete) instance" }).click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(made.inst);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/ec2\/instances$/);
    await waitState("terminated").catch(() => undefined);
  } finally {
    // clean up exactly what this test created, in dependency order
    const tryIt = async (op: string, p: object) => ec2(page, op, p).catch((e) => console.log("cleanup:", String(e)));
    if (made.inst) {
      await tryIt("TerminateInstances", { InstanceIds: [made.inst] });
      await expect.poll(async () => (await ec2(page, "DescribeInstances", { InstanceIds: [made.inst] })).Reservations[0]?.Instances[0]?.State.Name, { timeout: 60_000 }).toBe("terminated").catch(() => undefined);
    }
    if (made.key) await tryIt("DeleteKeyPair", { KeyName: made.key });
    if (made.sg) await tryIt("DeleteSecurityGroup", { GroupId: made.sg });
    if (made.rtb && made.igw) await tryIt("DeleteRoute", { RouteTableId: made.rtb, DestinationCidrBlock: "0.0.0.0/0" });
    if (made.igw && made.vpc) await tryIt("DetachInternetGateway", { InternetGatewayId: made.igw, VpcId: made.vpc });
    if (made.igw) await tryIt("DeleteInternetGateway", { InternetGatewayId: made.igw });
    if (made.subnet) await tryIt("DeleteSubnet", { SubnetId: made.subnet });
    if (made.vpc) await tryIt("DeleteVpc", { VpcId: made.vpc });
  }
  // everything is gone
  if (made.vpc) expect((await ec2(page, "DescribeVpcs")).Vpcs.map((v: { VpcId: string }) => v.VpcId)).not.toContain(made.vpc);
});
