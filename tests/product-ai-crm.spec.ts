import { expect, test, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:3148";
const csv = [
  "company,domain,service,contact_email",
  "CRM Fixture,crm-fixture.example.test,Design,contact@crm-fixture.example.test",
].join("\n");

async function signIn(page: Page, account: "north" | "south" | "mock") {
  const email = account + "@fixture.example.test";
  await page.goto("/product");
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Send sign-in link" }).press("Enter");
  await expect(page.getByText("Check your inbox and spam folder", { exact: false })).toBeVisible();
  const response = await page.request.get(fixture + "/fixture/code", { params: { email } });
  expect(response.ok()).toBe(true);
  const { code } = await response.json();
  await page.goto("/product/auth/callback?code=" + encodeURIComponent(code));
  await expect(page.getByText("Signed in as " + email)).toBeVisible();
}

async function guard(p: Page, baseURL: string | undefined, unexpected: string[]) {
    p.on("pageerror", error => unexpected.push(error.message));
    p.on("websocket", socket => unexpected.push(socket.url()));
    await p.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      unexpected.push(url.origin);
      return route.abort();
    });
}

test("signed-in lead qualification, CRM stages and immutable draft review are tenant-scoped", async ({ page, browser, baseURL }) => {
  const unexpected: string[] = [];
  await guard(page, baseURL, unexpected);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "north");
  const panel = page.getByRole("region", { name: "Import leads" });
  const expiry = new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10);
  await panel.getByLabel("Lead CSV").setInputFiles({ name: "crm-fixture.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(panel.getByText(/1 rows (ready to import|passed validation)/)).toBeVisible();
  await panel.getByLabel("Source reference", { exact: true }).fill("Authorized synthetic test export");
  await panel.getByLabel("Permission valid through (IST)", { exact: true }).fill(expiry);
  await panel.getByLabel("I confirm our agency may use these records for internal evaluation.").check();
  await panel.getByRole("button", { name: "Import CSV leads" }).press("Enter");
  await expect(panel.getByText(/1 leads imported; 0 duplicates skipped/)).toBeVisible();

  const lead = page.locator("article").filter({ hasText: "CRM Fixture (crm-fixture.example.test)" });
  await expect(lead).toHaveCount(1);
  await expect(lead.getByText("Qualification · Possible fit · 70/100")).toBeVisible();
  await expect(lead.getByRole("button", { name: "Add qualified lead to CRM" })).toHaveCount(0);
  await expect(lead.getByRole("button", { name: "Generate proposal" })).toHaveCount(0);

  const signalForm = page.locator("form").filter({ has: page.getByLabel("Observed fact") });
  await signalForm.locator("select[name=lead_id]").selectOption({ label: "CRM Fixture (crm-fixture.example.test)" });
  await signalForm.getByLabel("Signal type").selectOption("hiring");
  await signalForm.getByLabel("Observed fact").fill("Synthetic hiring listing");
  await signalForm.getByLabel("Evidence reference").fill("Authorized fixture listing");
  await signalForm.getByLabel("Source item ID").fill("fixture-hiring-001");
  await signalForm.getByLabel("Permission reference").fill("Test-only permission");
  await signalForm.getByLabel("Evidence and permission expiry (IST)").fill(expiry);
  await signalForm.getByRole("button", { name: "Record signal" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Signal recorded." })).toBeVisible();
  const qualification = lead.locator("summary").filter({ hasText: "Qualification · Possible fit · 75/100" });
  await qualification.press("Enter");
  await expect(lead.getByText("Source: Authorized fixture listing")).toBeVisible();
  await expect(lead.getByText(/not a probability of sale/)).toBeVisible();
  await expect(lead.getByText("Email verification", { exact: true })).toBeVisible();

  await lead.getByLabel("CRM Fixture review status").selectOption("qualified");
  await lead.getByRole("button", { name: "Save lead review" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Lead review saved." })).toBeVisible();
  await lead.getByRole("button", { name: "Add qualified lead to CRM" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Qualified imported lead added to CRM." })).toBeVisible();

  const pipeline = page.locator("#crm-pipeline");
  const deal = pipeline.locator("article").filter({ has: page.getByText("CRM Fixture", { exact: true }) });
  await expect(deal).toHaveCount(1);
  await deal.getByLabel("CRM Fixture CRM stage").selectOption("proposal");
  await deal.getByRole("button", { name: "Save CRM stage" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Deal stage saved." })).toBeVisible();

  await lead.getByRole("button", { name: "Generate proposal" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "A new immutable draft proposal was created." })).toBeVisible();
  const firstDraft = lead.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Email draft · Version 1 · Proposal" }) });
  await firstDraft.locator("summary").press("Enter");
  await expect(firstDraft.getByText("contact@crm-fixture.example.test", { exact: false })).toBeVisible();
  await expect(firstDraft.getByText("Source: Authorized synthetic test export")).toHaveCount(2);
  await firstDraft.getByLabel("Content decision for CRM Fixture · Email v1").selectOption("approved");
  await firstDraft.getByLabel(/I reviewed this exact immutable version/).check();
  await firstDraft.getByRole("button", { name: "Save content decision" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Draft content decision saved" })).toBeVisible();

  await page.reload();
  await expect(deal.getByLabel("CRM Fixture CRM stage")).toHaveValue("proposal");
  await expect(deal).toHaveCount(1);
  await firstDraft.locator("summary").click();
  await expect(firstDraft.getByText(/Approved for content only/)).toBeVisible();
  await lead.getByLabel("Template style").selectOption("concise");
  await lead.getByRole("button", { name: "Generate proposal" }).press("Enter");
  await expect(firstDraft).toHaveCount(0);
  const secondDraft = lead.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Email draft · Version 2 · Proposal" }) });
  await secondDraft.locator("summary").press("Enter");
  await expect(secondDraft.getByText("Awaiting owner review.")).toBeVisible();
  await expect(secondDraft.getByText(/Content review does not authorize delivery/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const other = await browser.newContext({ baseURL });
  try {
    const south = await other.newPage();
    await guard(south, baseURL, unexpected);
    await signIn(south, "south");
    await expect(south.getByRole("heading", { name: "South Test Agency" })).toBeVisible();
    await expect(south.getByText("CRM Fixture", { exact: false })).toHaveCount(0);
    await expect(south.getByText("No leads imported yet.")).toBeVisible();
    await expect(south.getByText("No deals yet.", { exact: false })).toBeVisible();
  } finally {
    await other.close();
  }
  expect(unexpected).toEqual([]);
});

test("synthetic leads can be reviewed and drafted but cannot enter real CRM", async ({ page, baseURL }) => {
  const unexpected: string[] = [];
  await guard(page, baseURL, unexpected);
  await signIn(page, "mock");
  const panel = page.getByRole("region", { name: "Import leads" });
  await panel.getByLabel("Fixture search").fill("Orchid Sample");
  await panel.getByRole("button", { name: "Add matching synthetic leads" }).press("Enter");
  await expect(panel.getByText(/1 synthetic leads added; 0 duplicates skipped/)).toBeVisible();
  const lead = page.locator("article").filter({ hasText: "Orchid Sample (orchid.example.test)" });
  await lead.getByLabel("Orchid Sample review status").selectOption("qualified");
  await lead.getByRole("button", { name: "Save lead review" }).press("Enter");
  await expect(lead.getByText(/CRM handoff is disabled/)).toBeVisible();
  await expect(lead.getByRole("button", { name: "Add qualified lead to CRM" })).toHaveCount(0);
  await lead.getByLabel("Draft channel").selectOption("linkedin");
  await lead.getByRole("button", { name: "Generate proposal" }).press("Enter");
  const draft = lead.locator("details").filter({ has: page.locator("summary").filter({ hasText: "LinkedIn draft · Version 1 · Synthetic proposal" }) });
  await draft.locator("summary").press("Enter");
  await expect(draft.getByText(/Synthetic fixture — never send/)).toBeVisible();
  await expect(draft.getByText(/Manual-send channel only/)).toBeVisible();
  await expect(page.getByText("No deals yet.", { exact: false })).toBeVisible();
  expect(unexpected).toEqual([]);
});
