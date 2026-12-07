import { defineConfig } from "@playwright/test";

// Runs against an already-running CloudDeck (CLOUDDECK_E2E_URL), which must be connected
// to an emulator. CI starts both; locally point it at your dev server.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.CLOUDDECK_E2E_URL ?? "http://127.0.0.1:3000",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 900 },
  },
});
