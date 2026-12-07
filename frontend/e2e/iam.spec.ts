import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function iam(page: Page, op: string, params: object = {}) {
  const j = await (await page.request.post(`/api/invoke/iam/${op}`, { headers: H, data: { params } })).json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}
async function del(page: Page, testId: string, name: string) {
  await page.getByTestId("delete").click();
  await page.getByTestId("delete-confirm-input").locator("input").fill(name);
  await page.getByTestId("confirm-delete").click();
  await expect(page.getByTestId(testId)).toBeVisible({ timeout: 15_000 });
}

test("IAM: policy, role, group, user with access key; edit policy; delete all", async ({ page }) => {
  test.setTimeout(300_000);
  const t = `cd-e2e-${Date.now().toString(36)}`;
  let policyArn = "";
  try {
    // customer managed policy
    await page.goto("/s/iam/policies/create");
    await page.getByTestId("field-name").locator("input").fill(t);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(/policies\/view\?arn=/, { timeout: 15_000 });
    policyArn = decodeURIComponent(page.url().split("arn=")[1]);
    await expect(page.getByTestId("policy-doc")).toContainText("s3:GetObject");

    // role for Lambda with the policy
    await page.goto("/s/iam/roles/create");
    await page.getByTestId("field-name").locator("input").fill(t);
    await page.getByRole("button", { name: /Choose policies/ }).click();
    await page.getByRole("option", { name: new RegExp(`^${t}`) }).click();
    await page.keyboard.press("Escape");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/iam/roles/${t}$`), { timeout: 15_000 });
    await expect(page.getByTestId("role-arn")).toContainText(`role/${t}`);
    await expect(page.getByText(t, { exact: true }).first()).toBeVisible();
    const trust = (await iam(page, "GetRole", { RoleName: t })).Role.AssumeRolePolicyDocument;
    expect(JSON.stringify(trust)).toContain("lambda.amazonaws.com");

    // group, then user in it with an access key
    await page.goto("/s/iam/groups/create");
    await page.getByTestId("field-name").locator("input").fill(t);
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/iam/groups/${t}$`), { timeout: 15_000 });

    await page.goto("/s/iam/users/create");
    await page.getByTestId("field-name").locator("input").fill(t);
    await page.getByRole("button", { name: /Choose groups/ }).click();
    await page.getByRole("option", { name: t }).click();
    await page.keyboard.press("Escape");
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/iam/users/${t}$`), { timeout: 15_000 });
    await page.getByRole("tab", { name: "Groups" }).click();
    await expect(page.getByRole("tabpanel").getByRole("link", { name: t })).toBeVisible();
    await page.getByRole("tab", { name: "Security credentials" }).click();
    await page.getByTestId("create-access-key").click();
    await expect(page.getByTestId("new-key-secret")).not.toBeEmpty({ timeout: 15_000 });
    const keyId = await page.getByTestId("new-key-id").innerText();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(keyId)).toBeVisible();

    // attach the policy to the user, check it shows as attached entity on the policy page
    await page.getByRole("tab", { name: "Permissions" }).click();
    await page.getByTestId("attach-policies").click();
    await page.getByTestId("policy-picker").getByRole("button").first().click();
    await page.getByRole("option", { name: new RegExp(`^${t}`) }).click();
    await page.keyboard.press("Escape");
    await page.getByTestId("attach-confirm").click();
    await expect(page.getByRole("tabpanel").getByRole("link", { name: t, exact: true })).toBeVisible({ timeout: 15_000 });

    // edit the policy -> new default version
    await page.goto(`/s/iam/policies/view?arn=${encodeURIComponent(policyArn)}`);
    await page.getByRole("tab", { name: "Entities attached" }).click();
    await expect(page.getByRole("tabpanel").getByRole("link", { name: t })).toHaveCount(2); // user + role
    await page.getByRole("tab", { name: "Permissions" }).click();
    await page.getByTestId("edit-policy").click();
    await page.locator(".ace_text-input").focus();
    await page.keyboard.press("Control+A");
    await page.keyboard.insertText('{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"sqs:ListQueues","Resource":"*"}]}');
    await page.getByTestId("save-policy").click();
    await expect(page.getByTestId("policy-doc")).toContainText("sqs:ListQueues", { timeout: 15_000 });
    expect((await iam(page, "GetPolicy", { PolicyArn: policyArn })).Policy.DefaultVersionId).toBe("v2");

    // delete through the UI (cascades)
    await page.goto(`/s/iam/users/${t}`);
    await del(page, "users", t);
    await page.goto(`/s/iam/groups/${t}`);
    await del(page, "groups", t);
    await page.goto(`/s/iam/roles/${t}`);
    await del(page, "roles", t);
    await page.goto(`/s/iam/policies/view?arn=${encodeURIComponent(policyArn)}`);
    await del(page, "policies", t);
    const left = await iam(page, "ListPolicies", { Scope: "Local" });
    expect(left.Policies.map((p: { PolicyName: string }) => p.PolicyName)).not.toContain(t);
  } finally {
    // best-effort cleanup of anything left by a failure
    const q = (op: string, p: object) => iam(page, op, p).catch(() => undefined);
    const keys = await q("ListAccessKeys", { UserName: t });
    for (const k of keys?.AccessKeyMetadata ?? []) await q("DeleteAccessKey", { UserName: t, AccessKeyId: k.AccessKeyId });
    if (policyArn) for (const [op, k] of [["DetachUserPolicy", "UserName"], ["DetachRolePolicy", "RoleName"], ["DetachGroupPolicy", "GroupName"]]) await q(op, { [k]: t, PolicyArn: policyArn });
    await q("RemoveUserFromGroup", { UserName: t, GroupName: t });
    await q("DeleteUser", { UserName: t });
    await q("DeleteGroup", { GroupName: t });
    await q("DeleteRole", { RoleName: t });
    if (policyArn) {
      const vs = await q("ListPolicyVersions", { PolicyArn: policyArn });
      for (const v of vs?.Versions ?? []) if (!v.IsDefaultVersion) await q("DeletePolicyVersion", { PolicyArn: policyArn, VersionId: v.VersionId });
      await q("DeletePolicy", { PolicyArn: policyArn });
    }
  }
});
