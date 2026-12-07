import { expect, test } from "@playwright/test";

const H = { "x-clouddeck": "1" };

test("S3: create bucket, upload, browse folder, download, delete objects, delete bucket", async ({ page }) => {
  const bucket = `cd-e2e-${Date.now().toString(36)}`;
  // create
  await page.goto("/s/s3");
  await page.getByTestId("create-bucket").click();
  await page.getByTestId("field-bucket-name").locator("input").fill("Bad_Name");
  await page.getByTestId("submit").click();
  await expect(page.getByTestId("field-bucket-name")).toContainText("lowercase");
  await page.getByTestId("field-bucket-name").locator("input").fill(bucket);
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(new RegExp(`/s/s3/buckets/${bucket}$`), { timeout: 15_000 });

  try {
    // upload a file and a file inside a folder
    await page.getByTestId("upload-input").setInputFiles([
      { name: "hello.txt", mimeType: "text/plain", buffer: Buffer.from("hello from e2e") },
    ]);
    await expect(page.getByTestId("object-link").filter({ hasText: "hello.txt" })).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("create-folder").click();
    await page.getByTestId("folder-name").locator("input").fill("docs");
    await page.getByTestId("confirm-folder").click();
    await page.getByTestId("folder-link").filter({ hasText: "docs" }).click();
    await expect(page).toHaveURL(/prefix=docs%2F/);
    await page.getByTestId("upload-input").setInputFiles([{ name: "a.json", mimeType: "application/json", buffer: Buffer.from('{"a":1}') }]);
    await expect(page.getByTestId("object-link").filter({ hasText: "a.json" })).toBeVisible({ timeout: 15_000 });

    // object page + download content check
    await page.getByTestId("object-link").filter({ hasText: "a.json" }).click();
    await expect(page.getByTestId("object-key")).toHaveText("docs/a.json");
    await expect(page.getByTestId("object-size")).toHaveText("7 B");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download").click()]);
    expect(dl.suggestedFilename()).toBe("a.json");
    const chunks: Buffer[] = [];
    for await (const c of (await dl.createReadStream())!) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('{"a":1}');

    // properties: enable versioning, add a tag
    await page.goto(`/s/s3/buckets/${bucket}?tab=properties`);
    await page.getByTestId("versioning-edit").click();
    await page.getByRole("radio", { name: "Enable" }).check();
    await page.getByTestId("versioning-save").click();
    await expect(page.getByTestId("versioning")).toContainText("Enabled", { timeout: 15_000 });

    // permissions: save the suggested (account-scoped) policy, then see it applied
    await page.goto(`/s/s3/buckets/${bucket}?tab=permissions`);
    await expect(page.getByTestId("bpa")).toContainText("On");
    await page.getByTestId("policy-edit").click();
    await page.getByTestId("policy-save").click();
    await expect(page.getByTestId("policy-view")).toContainText(`arn:aws:s3:::${bucket}/*`, { timeout: 15_000 });

    // delete the folder (recursively) and the file from the bucket root
    await page.goto(`/s/s3/buckets/${bucket}`);
    await page.getByTestId("object-table").getByRole("checkbox").first().check(); // select all
    await page.getByTestId("object-actions").click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByTestId("delete-confirm-input").locator("input").fill("permanently delete");
    await page.getByTestId("confirm-delete").click();
    await expect(page.getByTestId("object-table")).toContainText("No objects", { timeout: 15_000 });
  } finally {
    // with versioning on, delete markers/versions remain; clean them so the bucket can go
    const r = await page.request.post("/api/invoke/s3/ListObjectVersions", { headers: H, data: { params: { Bucket: bucket } } });
    const v = (await r.json()).result ?? {};
    const objs = [...(v.Versions ?? []), ...(v.DeleteMarkers ?? [])].map((o: { Key: string; VersionId: string }) => ({ Key: o.Key, VersionId: o.VersionId }));
    if (objs.length) await page.request.post("/api/invoke/s3/DeleteObjects", { headers: H, data: { params: { Bucket: bucket, Delete: { Objects: objs } } } });
  }

  // delete the bucket via the UI
  await page.goto("/s/s3");
  await page.getByTestId("bucket-table").locator("tr", { hasText: bucket }).getByRole("radio").check();
  await page.getByTestId("bucket-actions").click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByTestId("delete-confirm-input").locator("input").fill(bucket);
  await page.getByTestId("confirm-delete").click();
  await expect(page.getByTestId("bucket-link").filter({ hasText: bucket })).toHaveCount(0, { timeout: 15_000 });
});
