import { test, expect, type Page } from "@playwright/test";
const violations = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page, baseURL }) => {
  const errors: string[] = [];
  violations.set(page, errors);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.context().route("**/*", (route) => {
    const request = route.request();
    if (request.method() === "GET" && new URL(request.url()).origin === baseURL)
      return route.continue();
    errors.push(request.url());
    return route.abort();
  });
  page.on("websocket", (ws) => errors.push(ws.url()));
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
});
test.afterEach(async ({ page }) => {
  expect(violations.get(page)).toEqual([]);
});
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function fit(p: Page) {
  await expect(p.locator("body")).toHaveJSProperty(
    "scrollWidth",
    p.viewportSize()!.width,
  );
}
async function nav(p: Page, name: string) {
  if (p.viewportSize()!.width <= 960) await btn(p, "Open menu").click();
  const menu = p.getByRole("navigation", { name: "Dashboard" });
  await menu.getByRole("button", { name, exact: true }).press("Enter");
  await expect(p.locator(".view-title h1")).toHaveText(name);
  await fit(p);
}
test("sortable lead table, bulk bookmarks and unique list membership", async ({
  page: p,
}) => {
  await nav(p, "Discover Leads");
  await btn(p, "Table view").click();
  const table = p.locator(".lead-matrix");
  const click = (name: string) =>
    table.getByRole("button", { name, exact: true }).click();
  await fit(p);
  await click("Company");
  await expect(table.locator("th").nth(1)).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await click("Company");
  await expect(table.locator("th").nth(1)).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await table.getByLabel("Select Mango & Co.").check();
  await table.getByLabel("Select Orbit Works").check();
  await click("Save selected");
  await click("Save selected");
  await expect(table.getByRole("status")).toContainText("2 already saved");
  await click("New list");
  await p.getByLabel("List name").fill("Test prospects");
  await click("Create list");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await table.getByLabel("Select all filtered leads").check();
  await click("Add to list");
  await click("Add selected");
  await expect(table.getByRole("status")).toContainText("2 duplicates skipped");
  await table.getByLabel("Filter lead table").fill("Mango");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(btn(p, "Save selected")).toBeDisabled();
  await table.getByLabel("Select all filtered leads").check();
  await click("Remove from list");
  await click("Clear filters");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await click("Delete list");
  await click("Confirm deletion");
  await table.getByLabel("Table status").selectOption("Saved");
  await click("Review Mango & Co.");
  await expect(p.locator("#lead-detail")).toContainText("Mango & Co.");
});
test("competitor monitor runs when due, pauses and skips repeat alerts", async ({
  page: p,
}) => {
  await nav(p, "Buying Signals");
  const click = (name: string) => btn(p, name).click();
  const log = p.locator(".watch-log");
  await click("New monitor");
  await p.getByLabel("Monitor name").fill("Cartpeak alternatives");
  await p.getByLabel("Scan frequency").selectOption("6");
  await p.getByLabel("Competitor").selectOption("Cartpeak");
  await click("Save monitor");
  await click("Advance 1 hour");
  await expect(log).toHaveCount(0);
  await click("Advance 6 hours");
  await expect(log).toContainText("Cartpeak");
  await expect(log).toContainText("Hour 6");
  await expect(log).not.toContainText("Gridquill");
  await fit(p);
  await click("Run scan");
  await expect(log.locator("details li").first()).toContainText("0 alerts");
  await click("Pause monitor");
  await click("Advance 6 hours");
  await expect(log).not.toContainText("Fern Arcade");
  await click("Resume monitor");
  await click("Advance 6 hours");
  await expect(log).toContainText("Fern Arcade");
  await log.getByRole("button", { name: "Review Mango & Co." }).click();
  await expect(p.locator("#lead-detail")).toContainText("Mango & Co.");
});
