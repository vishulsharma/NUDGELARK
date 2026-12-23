import { test, expect, type Page } from "@playwright/test";

const violations = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page, baseURL }) => {
  const errors: string[] = [];
  violations.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("websocket", (ws) => errors.push(ws.url()));
  await page.context().route("**/*", (route) => {
    const request = route.request();
    if (request.method() === "GET" && new URL(request.url()).origin === baseURL)
      return route.continue();
    errors.push(request.url());
    return route.abort();
  });
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
});
test.afterEach(async ({ page }) => {
  expect(violations.get(page)).toEqual([]);
});

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function nav(page: Page, name: string) {
  if (page.viewportSize()!.width <= 960)
    await button(page, "Open menu").click();
  await page
    .getByRole("navigation", { name: "Dashboard" })
    .getByRole("button", { name, exact: true })
    .press("Enter");
  await expect(page.locator(".view-title h1")).toHaveText(name);
}

test("company renames keep multiple contacts, deals and history linked", async ({
  page,
}) => {
  test.setTimeout(60000);
  const click = (name: string) => button(page, name).click();
  const fill = (name: string, value: string) =>
    page.getByRole("dialog").getByLabel(name).fill(value);
  await nav(page, "Companies");
  await click("Add company");
  await fill("Company name", "  cOvE   Supply  ");
  await fill("Industry", "Design");
  await click("Save company");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "already exists",
  );
  await fill("Company name", "Violet Pine");
  await click("Save company");
  for (const name of ["Ria Jain", "Dev Rao"]) {
    await click("Add contact");
    await fill("Contact name", name);
    await fill("Role", "Designer");
    await click("Save contact");
  }
  for (const project of ["Pine search", "Pine checkout"]) {
    await click("Add deal");
    await fill("Deal name", project);
    await fill("Estimated value", "10000");
    await click("Save deal");
  }
  await click("Edit company");
  await fill("Company name", "Violet Pine Studio");
  await click("Save company");
  const detail = page.locator(".sales-detail");
  for (const text of ["Ria Jain", "Dev Rao", "Pine search", "Pine checkout"])
    await expect(detail).toContainText(text);
  await page.getByLabel("Filter activity").selectOption("Contact");
  await expect(page.locator(".sales-timeline li")).toHaveCount(2);
  await click("Open contact");
  await page.getByLabel("Search contacts").fill("Dev Rao");
  await click("Edit contact");
  await fill("Contact name", "Dev Mehta");
  await click("Save contact");
  await click("Open company");
  await expect(detail).toContainText("Dev Mehta");
  await expect(detail).not.toContainText("Dev Rao");
  await click("Open deals");
  await page
    .getByLabel("Violet Pine Studio Pine search stage")
    .selectOption("2");
  await expect(
    page.getByLabel("Violet Pine Studio Pine checkout stage"),
  ).toHaveValue("0");
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    page.viewportSize()!.width,
  );
});

test("weighted forecast follows edits, stage moves, cancelled loss and confirmed loss", async ({
  page,
}) => {
  const card = page.getByRole("article", { name: "Webflow portfolio" });
  const stage = card.getByLabel("Fieldnote stage");
  const forecast = page
    .locator(".sales-kpis span")
    .filter({ hasText: "Weighted forecast" })
    .locator("b");
  const money = (n: number) => "₹" + n.toLocaleString("en-IN");
  await nav(page, "Deals");
  const opening = Number((await forecast.innerText()).replace(/\D/g, ""));
  const originalProbability = Number(
    (await card.getByText(/% win probability/).innerText()).split("%")[0],
  );
  const remaining = opening - (240000 * originalProbability) / 100;
  await button(page, "Edit deal Webflow portfolio").click();
  await page.getByLabel("Estimated value").fill("120000");
  await page.getByLabel("Win probability").fill("40");
  await page.getByLabel("Expected close").fill("2031-01-19");
  await button(page, "Save deal").click();
  await expect(forecast).toHaveText(money(remaining + 48000));
  await expect(card).toContainText("2031");
  if (page.viewportSize()!.width > 960) {
    await card.dragTo(page.getByRole("region", { name: "Negotiation stage" }), {
      sourcePosition: { x: 8, y: 8 },
      targetPosition: { x: 10, y: 10 },
    });
  } else {
    await stage.selectOption("2");
  }
  await expect(stage).toHaveValue("2");
  await expect(forecast).toHaveText(money(remaining + 90000));
  await stage.selectOption("4");
  await button(page, "Go back").click();
  await expect(stage).toHaveValue("2");
  await stage.selectOption("4");
  await page.getByLabel("Lost reason").selectOption("Timing");
  await button(page, "Confirm loss").click();
  await expect(card).toContainText("Lost · Timing");
  await expect(forecast).toHaveText(money(remaining));
  await stage.press("Home");
  await expect(stage).toHaveValue("0");
  await expect(card).not.toContainText("Lost · Timing");
  await expect(forecast).toHaveText(money(remaining + 24000));
});
