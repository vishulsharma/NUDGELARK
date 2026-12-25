import { expect, test, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:3148";
const csv = [
  "company,domain,service,contact_email",
  "CRM Fixture,crm-fixture.example.test,Design,contact@crm-fixture.example.test",
].join("\n");

async function signIn(page: Page, account: "north" | "south" | "mock" | "discovery" | "newcomer") {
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
  await page.getByLabel("Search recent leads").fill("missing-fixture");
  await expect(lead).toHaveCount(0);
  await page.getByRole("button", { name: "Clear lead filters" }).press("Enter");
  await page.getByLabel("Order leads").selectOption("score");
  await expect(lead.getByText("Qualification · Possible fit · 70/100")).toBeVisible();
  await expect(lead.getByRole("button", { name: "Add qualified lead to CRM" })).toHaveCount(0);
  await expect(lead.getByRole("button", { name: "Generate proposal" })).toHaveCount(0);

  const signalForm = page.locator("form").filter({ has: page.getByLabel("Observed fact") });
  await signalForm.locator("select[name=lead_id]").selectOption({ label: "CRM Fixture (crm-fixture.example.test)" });
  await signalForm.getByLabel("Signal type").selectOption("hiring");
  await signalForm.getByLabel("Observed fact").fill("Synthetic hiring listing");
  await signalForm.getByLabel("Observed at (UTC)").fill(new Date(Date.now() - 300000).toISOString().slice(0, 16));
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
  const approved = page.locator("#lead-outcomes dl div").filter({ hasText: "Content approved" }).locator("dd");
  await expect(approved).toHaveText("1");
  await lead.getByLabel("Template style").selectOption("concise");
  await lead.getByRole("button", { name: "Generate proposal" }).press("Enter");
  await expect(firstDraft).toHaveCount(0);
  const secondDraft = lead.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Email draft · Version 2 · Proposal" }) });
  await secondDraft.locator("summary").press("Enter");
  await expect(approved).toHaveText("0");
  await expect(secondDraft.getByText("Awaiting owner review.")).toBeVisible();
  await expect(secondDraft.getByText(/Content review does not authorize delivery/)).toBeVisible();
  await page.getByLabel("Target customers").fill("Updated fixture segment");
  await page.getByRole("button", { name: "Save profile" }).press("Enter");
  await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
  await page.reload();
  await secondDraft.locator("summary").press("Enter");
  await expect(secondDraft.getByText("Business context changed or unavailable.")).toBeVisible();
  await expect(secondDraft.getByRole("button", { name: "Save content decision" })).toHaveCount(0);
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

  await page.getByRole("link", { name: "Offline inbox" }).press("Enter");
  await page.getByLabel("Reply text").fill("Tell me more.");
  await page.getByRole("button", { name: "Record and classify" }).press("Enter");
  await expect(page.getByText("Positive intent", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Suggest offline response" }).press("Enter");
  await page.getByRole("button", { name: "Approve exact content" }).press("Enter");
  await expect(page.getByText("Response v1 · Content approved")).toBeVisible();
  await page.reload();
  await page.getByLabel("Reply text").fill("Unsubscribe");
  await page.getByRole("button", { name: "Record and classify" }).press("Enter");
  await expect(page.getByText(/Unsubscribe recorded/)).toBeVisible();
  await expect(page.getByText("Response v1 · Approval stale")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Unsubscribe recorded/)).toBeVisible();
  expect(unexpected).toEqual([]);
});

test("a scheduled discovery fixture reaches qualification and draft review with its original signal", async ({ page, browser, baseURL }) => {
  const unexpected: string[] = [];
  await guard(page, baseURL, unexpected);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, "discovery");

  const shortlist = page.getByRole("region", { name: "Offline discovery shortlist" });
  await shortlist.getByLabel("Discovery service").selectOption("Website redesign");
  await shortlist.getByLabel("Signal age").selectOption("1");
  await shortlist.getByRole("button", { name: "Save discovery brief" }).press("Enter");
  const handoff = shortlist.getByRole("button", { name: "Send Orchid Studio to lead review" });
  await expect(handoff).toBeVisible({ timeout: 15000 });
  await expect(shortlist.getByText("Willow Systems", { exact: true })).toHaveCount(0);
  await expect(page.locator("article").filter({ hasText: "Orchid Studio (orchid-studio.example.test)" })).toHaveCount(0);
  await handoff.press("Enter");

  const link = shortlist.getByRole("link", { name: "Open imported lead" });
  await expect(link).toBeVisible();
  const anchor = await link.getAttribute("href");
  expect(anchor).toMatch(/^#discovery-lead-/);
  const lead = page.locator(`article${anchor}`);
  await expect(lead).toHaveCount(1);
  await expect(lead.getByText("Mock verification: unknown", { exact: false })).toBeVisible();
  const qualification = lead.locator("summary").filter({ hasText: "Synthetic qualification · Possible fit · 75/100" });
  await qualification.press("Enter");
  const signalEvidence = lead.getByText("Active signal category:", { exact: true }).locator("..");
  await expect(signalEvidence).toContainText("hiring");
  await expect(signalEvidence).toContainText("Source: Offline fixture discovery-v1-orchid-hiring");
  await expect(page.getByText("Synthetic · hiring: Synthetic job listing for a web design lead")).toBeVisible();
  await expect(lead.getByText("Email verification", { exact: true })).toBeVisible();
  await expect(lead.getByRole("button", { name: "Generate proposal" })).toHaveCount(0);

  await lead.getByLabel("Orchid Studio review status").selectOption("qualified");
  await lead.getByRole("button", { name: "Save lead review" }).press("Enter");
  await expect(lead.getByText(/CRM handoff is disabled/)).toBeVisible();
  await expect(lead.getByRole("button", { name: "Add qualified lead to CRM" })).toHaveCount(0);
  await lead.getByRole("button", { name: "Generate proposal" }).press("Enter");
  const proposal = lead.locator("details").filter({
    has: page.locator("summary").filter({ hasText: "Email draft · Version 1 · Synthetic proposal" }),
  });
  await proposal.locator("summary").press("Enter");
  await expect(proposal.getByText(/exact address or handle unknown/)).toBeVisible();
  await expect(proposal.getByText(/Synthetic fixture — never send/)).toBeVisible();
  await proposal.getByLabel("Content decision for Orchid Studio · Email v1").selectOption("approved");
  await proposal.getByLabel(/I reviewed this exact immutable version/).check();
  await proposal.getByRole("button", { name: "Save content decision" }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Draft content decision saved" })).toBeVisible();
  await page.reload();
  await expect(lead.getByLabel("Orchid Studio review status")).toHaveValue("qualified");
  await proposal.locator("summary").press("Enter");
  await expect(proposal.getByText(/Approved for content only/)).toBeVisible();
  await expect(page.locator("#crm-pipeline").getByText("No deals yet.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Offline inbox" }).click();
  await expect(page.getByText("Import an active synthetic lead with a fixture address first.")).toBeVisible();

  const other = await browser.newContext({ baseURL });
  try {
    const south = await other.newPage();
    await guard(south, baseURL, unexpected);
    await signIn(south, "south");
    await expect(south.getByText("Orchid Studio", { exact: false })).toHaveCount(0);
    await expect(south.getByText("Synthetic job listing for a web design lead", { exact: false })).toHaveCount(0);
  } finally {
    await other.close();
  }
  expect(unexpected).toEqual([]);
});

test("new fixture account creates one workspace, confirms open services and returns after logout", async ({ page, baseURL }) => {
  const unexpected: string[] = [];
  await guard(page, baseURL, unexpected);
  await page.setViewportSize({ width: 1440, height: 960 });
  await signIn(page, "newcomer");
  await page.getByLabel("Agency name").fill("Newcomer Fixture");
  await page.getByRole("button", { name: "Create workspace" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Newcomer Fixture" })).toBeVisible();
  await page.getByLabel("Services", { exact: true }).fill("Website, SEO");
  await page.getByLabel("Target customers").fill("Fictional design studios");
  await page.getByLabel("Minimum project budget", { exact: false }).fill("5000");
  await page.getByRole("button", { name: "Save profile" }).press("Enter");
  await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
  const pattern = page.getByRole("region", { name: "Customer pattern worksheet" });
  await pattern.getByLabel("Customer CSV").setInputFiles({
    name: "synthetic-customers.csv", mimeType: "text/csv",
    buffer: Buffer.from("industry,region,service\nDesign,West,SEO\nDesign,East,SEO\nDesign,West,SEO"),
  });
  await pattern.getByLabel("Pattern name").fill("Studio fixture");
  await pattern.getByRole("button", { name: "Save customer pattern" }).press("Enter");
  await expect(pattern.getByText("Saved customer pattern: Studio fixture")).toBeVisible();

  const intake = page.locator("form").filter({ has: page.getByLabel("Project title") });
  await intake.getByLabel("Company", { exact: true }).fill("Synthetic Studio");
  await intake.getByLabel("Project title").fill("Creative project");
  await intake.getByLabel("Service needed").fill("Website, SEO, Reels");
  await intake.getByLabel("Project brief").fill("Synthetic request for website, SEO and reels.");
  await intake.getByLabel("Source reference").fill("Synthetic request 1");
  await intake.getByLabel("Permission to use this source").selectOption("direct_request");
  await intake.getByRole("checkbox").check();
  await intake.getByRole("button", { name: "Save opportunity" }).press("Enter");
  const opportunity = page.locator("#opportunities article").filter({ hasText: "Synthetic Studio" });
  await expect(opportunity.getByText(/Review match evidence/)).toHaveCount(0);
  await opportunity.getByText("Buyer needs · Unknown").press("Enter");
  const review = opportunity.getByRole("form", { name: "Review buyer needs" });
  for (const [index, service] of ["Website","SEO","Reels"].entries()) {
    if (index) await review.getByRole("button", { name: "Add another service" }).press("Enter");
    await review.getByLabel("Service name").nth(index).fill(service);
    await review.locator("select").nth(index).selectOption(["filled","open","unknown"][index]);
  }
  await review.getByLabel("Latest evidence reference").fill("Synthetic request 2 · SEO only");
  await review.getByLabel("Last checked").fill(new Date(Date.now()-60000).toISOString().slice(0,16));
  await review.getByLabel("Valid until").fill(new Date(Date.now()+86400000).toISOString().slice(0,16));
  await review.getByRole("checkbox").check();
  await review.getByRole("button", { name: "Save buyer needs" }).press("Enter");
  await expect(opportunity.getByText(/Review match evidence/)).toHaveCount(1);
  await opportunity.getByText(/Review match evidence/).press("Enter");
  await expect(opportunity.getByText(/Requested service .*SEO/)).toBeVisible();
  await opportunity.getByLabel(/Review status for/).selectOption("qualified");
  await opportunity.getByRole("button", { name: /Update review status/ }).press("Enter");
  await opportunity.getByRole("button", { name: /Add Synthetic Studio.*to CRM/ }).press("Enter");
  await expect(page.locator("#crm-pipeline")).toContainText("Synthetic Studio");
  await page.getByRole("button", { name: "Sign out" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.goto("/product/inbox");
  await expect(page.getByText(/Sign in to a configured product workspace/)).toBeVisible();
  await signIn(page, "newcomer");
  await expect(page.getByLabel("Target customers")).toHaveValue("Fictional design studios");
  await expect(pattern.getByText("Saved customer pattern: Studio fixture")).toBeVisible();
  await expect(opportunity.getByText("Buyer needs · 1 open")).toBeVisible();
  await expect(page.locator("#crm-pipeline")).toContainText("Synthetic Studio");
  expect(unexpected).toEqual([]);
});
