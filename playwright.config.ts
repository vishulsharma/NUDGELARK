import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testIgnore: ["product-ai-crm.spec.ts", "product-discovery.spec.ts"],
  workers: 2,
  use: {
    baseURL: "http://127.0.0.1:3147",
    channel: "msedge",
    actionTimeout: 6500,
    serviceWorkers: "block",
  },
  webServer: {
    env: { NUDGELARK_TEST: "1" },
    command: "pnpm start -p 3147",
    url: "http://127.0.0.1:3147",
    timeout: 90000,
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 960 } } },
    {
      name: "mobile",
      use: { viewport: { width: 375, height: 812 }, hasTouch: true },
    },
  ],
});
