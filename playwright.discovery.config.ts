import { defineConfig } from "@playwright/test";

const site = "http://127.0.0.1:3149";
const fixture = "http://127.0.0.1:3148";

export default defineConfig({
  testDir: "./tests",
  testMatch: "product-discovery.spec.ts",
  outputDir: "test-results/discovery",
  timeout: 90000,
  workers: 1,
  use: { baseURL: site, channel: "msedge", serviceWorkers: "block" },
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
