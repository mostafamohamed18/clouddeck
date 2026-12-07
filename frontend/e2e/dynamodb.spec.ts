import { expect, test, type Page } from "@playwright/test";

const H = { "x-clouddeck": "1" };
async function ddb(page: Page, op: string, params: object = {}) {
  const j = await (await page.request.post(`/api/invoke/dynamodb/${op}`, { headers: H, data: { params } })).json();
  if (j.error) throw new Error(`${op}: ${j.error.code} ${j.error.message}`);
  return j.result;
}
async function setEditor(page: Page, text: string) {
  await page.locator(".ace_text-input").focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(text);
}

test("DynamoDB: create table, put/query/edit/delete items, PartiQL, TTL, delete table", async ({ page }) => {
  test.setTimeout(400_000);
  const t = `cd-e2e-${Date.now().toString(36)}`;
  try {
    await page.goto("/s/dynamodb/tables/create");
    await page.getByTestId("field-name").locator("input").fill(t);
    await page.getByTestId("field-pk").locator("input").fill("pk");
    await page.getByTestId("field-sk").locator("input").fill("sk");
    await page.getByTestId("field-sk").getByRole("button").click();
    await page.getByRole("option", { name: "Number" }).click();
    await page.getByTestId("submit").click();
    await expect(page).toHaveURL(new RegExp(`/s/dynamodb/tables/${t}$`), { timeout: 15_000 });
    await expect.poll(async () => (await ddb(page, "DescribeTable", { TableName: t })).Table.TableStatus, { timeout: 60_000 }).toBe("ACTIVE");
    const desc = (await ddb(page, "DescribeTable", { TableName: t })).Table;
    expect(desc.KeySchema).toEqual([{ AttributeName: "pk", KeyType: "HASH" }, { AttributeName: "sk", KeyType: "RANGE" }]);
    expect(desc.AttributeDefinitions).toContainEqual({ AttributeName: "sk", AttributeType: "N" });

    // create two items via the UI (plain JSON)
    await page.getByRole("tab", { name: "Explore items" }).click();
    await page.getByTestId("run-scan").click();
    for (const item of ['{"pk":"user#1","sk":1,"name":"Ada","tags":["a","b"]}', '{"pk":"user#1","sk":2,"name":"Grace","active":true}']) {
      await page.getByTestId("create-item").click();
      await setEditor(page, item);
      await page.getByTestId("save-item").click();
      await expect(page.getByTestId("save-item")).toHaveCount(0, { timeout: 15_000 });
    }
    await expect(page.getByTestId("items-table")).toContainText("Grace", { timeout: 15_000 });
    const got = (await ddb(page, "GetItem", { TableName: t, Key: { pk: { S: "user#1" }, sk: { N: "1" } } })).Item;
    expect(got).toEqual({ pk: { S: "user#1" }, sk: { N: "1" }, name: { S: "Ada" }, tags: { L: [{ S: "a" }, { S: "b" }] } });

    // query with a sort key condition
    await page.getByRole("button", { name: "Query", exact: true }).click();
    await page.getByTestId("query-pk").locator("input").fill("user#1");
    await page.getByLabel("Value").fill("2");
    await page.getByTestId("run-scan").click();
    await expect(page.getByTestId("items-table")).toContainText("Grace", { timeout: 15_000 });
    await expect(page.getByTestId("items-table")).not.toContainText("Ada");

    // edit Grace -> Grace Hopper
    await page.getByTestId("items-table").getByRole("checkbox").nth(1).check();
    await page.getByTestId("edit-item").click();
    await setEditor(page, '{"pk":"user#1","sk":2,"name":"Grace Hopper","active":true}');
    await page.getByTestId("save-item").click();
    await expect(page.getByTestId("items-table")).toContainText("Grace Hopper", { timeout: 15_000 });

    // PartiQL
    await page.goto("/s/dynamodb/partiql");
    await page.getByTestId("partiql").locator("textarea").fill(`SELECT * FROM "${t}" WHERE pk = 'user#1'`);
    await page.getByTestId("run-partiql").click();
    await expect(page.getByTestId("partiql-results")).toContainText("Ada", { timeout: 15_000 });

    // TTL on
    await page.goto(`/s/dynamodb/tables/${t}`);
    await page.getByRole("tab", { name: "Additional settings" }).click();
    await page.getByTestId("toggle-ttl").click();
    await expect(page.getByTestId("ttl-status")).toContainText(/ENABL/, { timeout: 15_000 });

    // delete one item via UI
    await page.getByRole("tab", { name: "Explore items" }).click();
    await page.getByTestId("run-scan").click();
    await page.getByTestId("items-table").getByRole("checkbox").nth(1).check();
    await page.getByTestId("delete-items").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill("delete");
    await page.getByTestId("confirm-delete").click();
    await expect.poll(async () => (await ddb(page, "Scan", { TableName: t })).Count, { timeout: 15_000 }).toBe(1);

    // delete table via UI
    await page.getByTestId("delete-table").click();
    await page.getByTestId("delete-confirm-input").locator("input").fill(t);
    await page.getByTestId("confirm-delete").click();
    await expect(page).toHaveURL(/\/s\/dynamodb\/tables$/, { timeout: 15_000 });
  } finally {
    await ddb(page, "DeleteTable", { TableName: t }).catch(() => undefined);
  }
  await expect.poll(async () => (await ddb(page, "ListTables")).TableNames, { timeout: 30_000 }).not.toContain(t);
});
