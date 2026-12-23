import { test, expect, type Page } from "@playwright/test";

const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page, baseURL }) => {
  const issues: string[] = [];
  errors.set(page, issues);
  page.on("pageerror", (err) => issues.push(err.message));
  page.on("websocket", (socket) => issues.push(socket.url()));
  await page.context().route("**/*", (route) => {
    const req = route.request();
    if (req.method() === "GET" && new URL(req.url()).origin === baseURL)
      return route.continue();
    issues.push(req.url());
    return route.abort();
  });
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function nav(p: Page, name: string) {
  if (p.viewportSize()!.width <= 960) await btn(p, "Open menu").click();
  const menu = p.getByRole("navigation", { name: "Dashboard" });
  await menu.getByRole("button", { name, exact: true }).press("Enter");
  await expect(p.locator(".view-title h1")).toHaveText(name);
}

async function approve(p: Page, company: string) {
  await nav(p, "Buying Signals");
  await btn(p, "Open " + company).click();
  await btn(p, "Submit for review").click();
  await btn(p, "Simulate approval").click();
  await expect(p.locator("article")).toContainText("Nothing sent");
}

test("campaign audience isolation, schedule checks, branching and sequence review", async ({
  page: p,
}, info) => {
  test.setTimeout(90000);
  const click = (n: string) => btn(p, n).click();
  async function builder() {
    await nav(p, "Campaigns");
    await p.getByText("Build a campaign", { exact: true }).click();
  }
  await builder();
  await expect(btn(p, "Submit campaign")).toHaveCount(0);
  await approve(p, "Mango & Co.");
  await approve(p, "Fern Arcade");
  await builder();
  const mango = p.getByRole("checkbox", { name: "Mango & Co." });
  const fern = p.getByRole("checkbox", { name: "Fern Arcade" });
  const first = p.getByLabel("Follow-up 1", { exact: true });
  const start = p.getByLabel("Simulated start (IST)");
  await mango.check();
  await fern.uncheck();
  await first.fill("Mango-only reminder");
  await fern.check();
  await expect(first).not.toHaveValue("Mango-only reminder");
  await first.fill("Second action");
  await start.fill("2020-05-12T12:00");
  await click("Submit campaign");
  await expect(
    p.getByText("Choose a future starting time in IST."),
  ).toBeVisible();
  await start.fill("2099-05-12T12:00");
  await click("Add follow-up");
  await expect(btn(p, "Submit campaign")).toBeDisabled();
  await p.getByLabel("Follow-up 2", { exact: true }).fill("First action");
  await p.getByLabel("Delay 2 in days").fill("31");
  await expect(btn(p, "Submit campaign")).toBeDisabled();
  await p.getByLabel("Delay 2 in days").fill("2");
  await p
    .getByLabel("Condition 2")
    .selectOption("No reply and no meeting booked");
  await btn(p, "Move step 3 up").press("Enter");
  await expect(first).toHaveValue("First action");
  await click("Add follow-up");
  await click("Remove step 4");
  await fern.uncheck();
  await expect(first).toHaveValue("Mango-only reminder");
  await fern.check();
  await nav(p, "Overview");
  await builder();
  await expect(first).toHaveValue("First action");
  await expect(p.locator("body")).toHaveJSProperty(
    "scrollWidth",
    p.viewportSize()!.width,
  );
  await p.screenshot({ path: info.outputPath("campaign.png"), fullPage: true });
  await click("Submit campaign");
  const review = p.locator("article");
  await expect(review).toContainText("Mango & Co.");
  await expect(review).toContainText("Fern Arcade");
  await expect(review).toContainText(
    "After 2 days without a reply and no meeting booked",
  );
  await expect(review).toContainText(/First action[\s\S]*Second action/);
  await expect(review).not.toContainText("Mango-only reminder");
  await builder();
  await expect(btn(p, "Submit campaign")).toHaveCount(0);
});

test("agent settings and local execution history respect individual and global limits", async ({
  page: p,
}, info) => {
  test.setTimeout(60000);
  const open = async (name: string) =>
    p.locator("summary").filter({ hasText: name }).press("Enter");
  await nav(p, "AI Agents");
  await open("Discovery Agent");
  const enabled = p.getByLabel("Enable Discovery Agent");
  const run = btn(p, "Run simulation");
  const history = p.getByRole("region", { name: "Discovery Agent history" });
  await enabled.uncheck();
  await expect(run).toBeDisabled();
  await enabled.check();
  await p.getByLabel("Discovery Agent limit").selectOption("1");
  await p.getByLabel("Discovery Agent scenario").selectOption("refusal");
  await run.click();
  await expect(history).toContainText("Refused");
  await expect(history).toContainText(
    "An unapproved source cannot be monitored.",
  );
  await expect(run).toBeDisabled();
  await p.getByLabel("Discovery Agent limit").selectOption("5");
  await p.getByLabel("Discovery Agent scenario").selectOption("normal");
  await run.press("Enter");
  await expect(history).toContainText("Completed");
  await expect(history).toContainText("Refused");
  await expect(p.locator("body")).toHaveJSProperty(
    "scrollWidth",
    p.viewportSize()!.width,
  );
  await p.screenshot({ path: info.outputPath("agents.png"), fullPage: true });
  await open("Discovery Agent");
  await open("Research Agent");
  await expect(
    p.getByRole("region", { name: "Research Agent history" }),
  ).toContainText("No runs this session.");
  await nav(p, "Settings");
  await btn(p, "Pause simulations").click();
  await nav(p, "AI Agents");
  await open("Discovery Agent");
  await expect(run).toBeDisabled();
  await expect(history).toContainText("Refused");
  await expect(p.getByLabel("Discovery Agent limit")).toHaveValue("5");
  await btn(p, "Reset").click();
  await btn(p, "Reset demo").click();
  await nav(p, "AI Agents");
  await open("Discovery Agent");
  await expect(run).toBeEnabled();
  await expect(history).toContainText("No runs this session.");
});
