import { expect, test } from "@playwright/test";

const shots = process.env.CLOUDDECK_E2E_SHOTS;

test("console home shows health, counts and disclaimer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Console Home" })).toBeVisible();
  await expect(page.getByTestId("health-ok")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("resource-counts").locator(".cd-count").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Not affiliated with or endorsed by Amazon Web Services")).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/home.png`, fullPage: true });
});

test("services menu filters and navigates", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("services-menu").click();
  await page.getByLabel("Filter services").fill("sqs");
  if (shots) await page.screenshot({ path: `${shots}/services-menu.png` });
  await page.locator(".cd-mega-list a", { hasText: "SQS" }).first().click();
  await expect(page).toHaveURL(/\/s\/sqs$/);
  // SQS has hand-built pages: the menu lands on its queue list.
  await expect(page.getByRole("heading", { name: "Queues", exact: true }).first()).toBeVisible();
});

test("global search finds a service", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("/");
  await page.keyboard.type("dynamodb");
  await expect(page.locator(".cd-search-item").first()).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/s\/dynamodb/);
});

test("region switch is reflected in the top bar", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("region-menu").click();
  await page.getByRole("menuitemradio", { name: "eu-west-1" }).click();
  await expect(page.getByTestId("region-menu")).toContainText("eu-west-1");
  await page.getByTestId("region-menu").click();
  await page.getByRole("menuitemradio", { name: "us-east-1" }).click();
  await expect(page.getByTestId("region-menu")).toContainText("us-east-1");
});

test("unsupported operation shows the not-supported banner", async ({ page }) => {
  await page.goto("/s/gamelift/explorer?op=ListFleets");
  await page.getByTestId("run").click();
  await expect(page.getByTestId("not-supported")).toBeVisible({ timeout: 15_000 });
});

test("dark mode toggles", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemcheckbox").click();
  await expect(page.locator("html")).toHaveClass(/cd-dark/);
  if (shots) await page.screenshot({ path: `${shots}/home-dark.png`, fullPage: true });
  await page.getByRole("menuitemcheckbox").click();
  await expect(page.locator("html")).not.toHaveClass(/cd-dark/);
});
