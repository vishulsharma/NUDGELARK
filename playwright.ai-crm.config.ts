import { defineConfig } from "@playwright/test";

const site = "http://127.0.0.1:3149";
const fixture = "http://127.0.0.1:3148";
const executablePath = process.env.NUDGELARK_BROWSER_PATH;

export default defineConfig({
  testDir: "./tests",
  testMatch: "product-ai-crm.spec.ts",
  outputDir: "test-results/ai-crm",
  timeout: 90000,
  workers: 1,
  use: {
    baseURL: site, serviceWorkers: "block", actionTimeout: 10000, navigationTimeout: 15000,
    ...(executablePath ? { browserName: "chromium", launchOptions: { executablePath, args: ["--disable-gpu"] } } : { channel: "msedge" }),
  },
  webServer: [
    { command: "node scripts/discovery-test-service.mjs", url: fixture + "/health", timeout: 90000 },
    {
      command: "pnpm start -p 3149",
      url: site,
      timeout: 90000,
      env: {
        NUDGELARK_SITE_URL: site,
        NEXT_PUBLIC_SUPABASE_URL: fixture,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-fixture-key",
      },
    },
  ],
});
