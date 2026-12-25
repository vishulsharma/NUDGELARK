import { test, expect, type Page } from "@playwright/test";
import { assess, opportunities } from "../app/dashboard/opportunities";
import { isStale, pitchEvidence } from "../app/dashboard/dependencies";
import {
  profileSeed,
  factsSeed,
  type RequestItem,
} from "../app/dashboard/model";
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
const names = [
  "Overview",
  "Discover Leads",
  "Buying Signals",
  "AI Agents",
  "Campaigns",
  "Unified Inbox",
  "Contacts",
  "Companies",
  "Deals",
  "Meetings",
  "Analytics",
  "Business Brain",
  "Portfolio",
  "Knowledge Base",
  "Approval Center",
  "Integrations",
  "Settings",
];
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
test("website, sidebar, all 17 modules, global search and usage controls", async ({
  page: p,
}, info) => {
  test.setTimeout(90000);
  await p.goto("/");
  await fit(p);
  await p.getByRole("link", { name: "Explore the demo" }).press("Enter");
  await p.waitForURL("**/dashboard");
  await p.waitForLoadState("networkidle");
  await p.screenshot({ path: info.outputPath("overview.png"), fullPage: true });
  const mobile = p.viewportSize()!.width <= 960;
  if (mobile) await btn(p, "Open menu").press("Enter");
  const sidebar = p.getByRole("navigation", { name: "Dashboard" });
  await expect(sidebar.locator(".destination")).toHaveText(
    names.map((n) => new RegExp("^" + n)),
  );
  await expect(sidebar.locator("[aria-current]")).toHaveCount(1);
  await sidebar
    .getByRole("button", { name: "Intelligence", exact: true })
    .click();
  await expect(sidebar.getByText("Business Brain")).toHaveCount(0);
  await sidebar
    .getByRole("button", { name: "Intelligence", exact: true })
    .click();
  if (mobile) {
    await p.keyboard.press("Escape");
    await expect(btn(p, "Open menu")).toBeFocused();
  } else {
    await btn(p, "Toggle sidebar").click();
    await expect(sidebar).toHaveCount(0);
    await btn(p, "Toggle sidebar").click();
  }
  for (const name of names) await nav(p, name);
  await p.getByLabel("Simulated AI allowance").selectOption("5");
  await nav(p, "AI Agents");
  await p
    .locator("summary")
    .filter({ hasText: "Discovery Agent" })
    .press("Enter");
  for (let i = 0; i < 5; i++) await btn(p, "Run simulation").click();
  await expect(btn(p, "Run simulation")).toBeDisabled();
  await nav(p, "Integrations");
  await p.locator("summary").filter({ hasText: "Gmail" }).press("Enter");
  await expect(p.locator("details[open]")).toHaveCount(1);
  await p.keyboard.press("Control+k");
  const search = p.getByLabel("Find a module or record");
  await search.fill("Mintcap");
  await search.press("Enter");
  await expect(p.locator("#lead-detail")).toContainText("Mintcap");
});
test("signal to pitch, revisions, approval, company, deal, meeting and campaign", async ({
  page: p,
}, info) => {
  test.setTimeout(90000);
  const click = (n: string) => btn(p, n).click();
  await nav(p, "Buying Signals");
  await p.getByLabel("Search signals").fill("Mango");
  await click("Open Mango & Co.");
  await click("Save lead");
  await p.getByLabel("Lead tag").fill("Priority");
  await click("Saved");
  await p.getByLabel("Portfolio example").selectOption("Pine & Loom");
  const pitch = p.getByLabel("Pitch draft");
  await expect(pitch).toHaveValue(/Pine & Loom/);
  await pitch.fill(" ");
  await expect(btn(p, "Submit for review")).toBeDisabled();
  await pitch.fill("<script>throw Error()</script> Treat as text");
  await click("Submit for review");
  await expect(p.locator("blockquote")).toContainText("<script>");
  await expect(btn(p, "Return for edits")).toBeDisabled();
  await p.getByLabel("Feedback for revision").fill("Ask about timing");
  await click("Return for edits");
  await click("Open source");
  await pitch.fill("Can we discuss the timeline?");
  await click("Submit for review");
  await expect(p.locator("article")).toContainText("Revision 2");
  await nav(p, "Settings");
  await click("Pause simulations");
  await nav(p, "Approval Center");
  await expect(btn(p, "Simulate approval")).toBeDisabled();
  await nav(p, "Settings");
  await click("Resume simulations");
  await nav(p, "Approval Center");
  await click("Simulate approval");
  await expect(p.locator("article")).toContainText("Nothing sent");
  await click("Open company");
  await click("Add deal");
  await click("Save deal");
  await nav(p, "Deals");
  await p.getByLabel("Mango & Co. stage").selectOption("2");
  await nav(p, "Meetings");
  await click("Schedule meeting");
  const slot = await p.getByLabel("Meeting time (IST)").inputValue();
  await p.getByLabel("Meeting notes").fill("Review sample");
  await click("Save meeting");
  await expect(p.getByText("Review sample")).toBeVisible();
  await click("Schedule meeting");
  await p.getByLabel("Meeting time (IST)").fill(slot);
  await click("Save meeting");
  await expect(p.getByText(/overlaps another meeting/)).toBeVisible();
  await p.keyboard.press("Escape");
  await click("Cancel meeting");
  await click("Confirm cancellation");
  await nav(p, "Campaigns");
  await p.getByText("Build a campaign").click();
  await p.getByLabel("Simulated start (IST)").fill("2031-05-12T12:00");
  await click("Submit campaign");
  await expect(p.locator("article")).toContainText("After 4 days");
  await click("Simulate approval");
  await nav(p, "Analytics");
  await p
    .getByLabel("Campaign", { exact: true })
    .selectOption({ label: "Shopify redesigns" });
  await nav(p, "Discover Leads");
  await p.getByLabel("Search leads").fill("Priority");
  await p.screenshot({ path: info.outputPath("discover.png"), fullPage: true });
  await click("Reset");
  await click("Reset demo");
  await nav(p, "Deals");
  await expect(p.getByLabel("Mango & Co. stage")).toHaveCount(0);
});
test("business onboarding, unverified data, stale review, scoring and discard", async ({
  page: p,
}) => {
  test.setTimeout(70000);
  const click = (n: string) => btn(p, n).click();
  await nav(p, "Discover Leads");
  await click("Submit for review");
  await nav(p, "Business Brain");
  await click("Edit profile");
  await p.getByLabel("Agency name").fill("Test Atelier");
  await click("Next");
  await click("Next");
  await click("Save profile");
  await nav(p, "Approval Center");
  await expect(btn(p, "Simulate approval")).toBeDisabled();
  await nav(p, "Portfolio");
  await click("Add project");
  await p.getByLabel("Project name").fill("Tulip Works");
  await p
    .getByRole("combobox", { name: "Service", exact: true })
    .fill("Shopify");
  await p.getByLabel("Project summary").fill("Tulip storefront");
  await click("Save project");
  await expect(p.getByText("Tulip Works", { exact: true })).toBeVisible();
  await nav(p, "Knowledge Base");
  await click("Add article");
  await p.getByLabel("Article title").fill("Delivery");
  await p.getByLabel("Answer", { exact: true }).fill("Sample terms");
  await p.getByLabel("Verified for use in demo drafts").check();
  await click("Save article");
  await expect(p.getByText("Delivery", { exact: true })).toBeVisible();
  await nav(p, "Discover Leads");
  const search = p.getByLabel("Search leads");
  await search.fill("Fern Arcade");
  await expect(p.getByLabel("Portfolio example").locator("option")).toHaveCount(
    2,
  );
  await expect(p.getByLabel("Pitch draft")).toHaveValue(/Test Atelier/);
  await search.fill("Stackline");
  await expect(btn(p, "Submit for review")).toHaveCount(0);
  await click("Discard");
  await click("Confirm discard");
  await expect(p.locator("article")).toContainText("Service mismatch");
  await click("Reopen");
  await search.fill("Unknown-xyz");
  await expect(p.getByText("No matching leads")).toBeVisible();
});
test("reply isolation, opt-out, contact search, empty dates and reload", async ({
  page: p,
}) => {
  await nav(p, "Unified Inbox");
  await p.getByRole("button", { name: /Fieldnote/ }).click();
  await p.getByLabel("Reply draft").fill("Local note");
  await p.getByRole("button", { name: /Cove Supply/ }).click();
  await expect(p.getByRole("textbox")).toHaveCount(0);
  await nav(p, "Contacts");
  await p.getByLabel("Search contacts").fill("Cove Supply");
  await expect(btn(p, "Schedule meeting")).toHaveCount(0);
  await nav(p, "Unified Inbox");
  await p.getByRole("button", { name: /Fieldnote/ }).click();
  await expect(p.getByLabel("Reply draft")).toHaveValue("Local note");
  await btn(p, "Submit reply").click();
  await btn(p, "Simulate approval").click();
  await nav(p, "Meetings");
  await btn(p, "Schedule meeting").click();
  await p.getByLabel("Meeting time (IST)").fill("2020-04-02T09:00");
  await btn(p, "Save meeting").click();
  await expect(p.getByText("Choose a future time in IST.")).toBeVisible();
  await p.getByLabel("Meeting time (IST)").fill("");
  await btn(p, "Save meeting").click();
  await expect(p.getByRole("dialog")).toBeVisible();
  await p.reload();
  await p.waitForLoadState("networkidle");
  await nav(p, "Approval Center");
  await expect(p.getByText("No pending requests")).toBeVisible();
  expect(
    await p.evaluate(() => localStorage.length + sessionStorage.length),
  ).toBe(0);
});
test("synthetic opportunities are distinct and scoring fails closed", () => {
  expect(new Set(opportunities.map((o) => o.company)).size).toBe(32);
  const sample = {
    name: "Example",
    detail: "Store",
    verified: false,
    service: "Shopify",
  };
  expect(assess(opportunities[0], profileSeed, [sample]).blocked).toBe(true);
  expect(
    assess(opportunities[0], profileSeed, [{ ...sample, verified: true }])
      .score,
  ).toBe(100);
  expect(
    assess(opportunities[0], { ...profileSeed, minimum: 200000 }, [
      { ...sample, verified: true },
    ]).blocked,
  ).toBe(true);
});
test("customer profiles, targeting, stale drafts and independent scores", async ({
  page: p,
}, info) => {
  test.setTimeout(70000);
  const click = (n: string) => btn(p, n).click();
  await nav(p, "Discover Leads");
  await expect(p.locator(".tri-scores section b")).toHaveText([
    "100/100",
    "100/100",
    "70/100",
  ]);
  await p.getByLabel("Pitch draft").fill("Outdated note");
  await p.getByText("How the scores work").click();
  await expect(p.locator(".factor")).toHaveCount(3);
  await click("Relevant");
  await nav(p, "Business Brain");
  await click("Add customer profile");
  await p.getByLabel("Profile name").fill("Retail test");
  await p.getByLabel("Industries", { exact: true }).fill("Retail");
  await p.getByLabel("Exclusions").fill("Mango");
  await p.getByLabel("Min employees").fill("50");
  await p.getByLabel("Max employees").fill("10");
  await click("Save customer profile");
  await expect(p.getByRole("dialog").getByRole("alert")).toBeVisible();
  await p.getByLabel("Max employees").fill("100");
  await click("Save customer profile");
  await click("Use Retail test");
  await fit(p);
  await p.screenshot({ path: info.outputPath("brain.png"), fullPage: true });
  await nav(p, "Discover Leads");
  await expect(p.locator(".insight")).toContainText("Excluded");
  await expect(btn(p, "Submit for review")).toHaveCount(0);
  await nav(p, "Analytics");
  await expect(p.locator(".snapshot")).toContainText("0 of 0 reviewed");
  await nav(p, "Business Brain");
  await click("Use General");
  await nav(p, "Discover Leads");
  await expect(p.getByLabel("Pitch draft")).not.toHaveValue("Outdated note");
  await expect(btn(p, "Relevant")).toHaveAttribute("aria-pressed", "true");
  await p.screenshot({ path: info.outputPath("lead.png"), fullPage: true });
});
test("monitor previews, deduplication, pause and removal", async ({
  page: p,
}, info) => {
  const click = (n: string) => btn(p, n).click();
  await nav(p, "Buying Signals");
  await click("New monitor");
  await p.getByLabel("Monitor name").fill("Skincare example");
  await p.getByLabel(/Keywords/).fill("Mango & Co.");
  await click("Save monitor");
  await click("Run scan");
  await expect(p.locator(".watches [role=status]")).toContainText("1 new");
  await expect(p.locator(".disc-feed button")).toHaveCount(1);
  await p.screenshot({ path: info.outputPath("monitor.png"), fullPage: true });
  await click("Run scan");
  await expect(p.locator(".watches [role=status]")).toContainText("0 new");
  await click("Pause monitor");
  await expect(btn(p, "Run scan")).toBeDisabled();
  await click("Resume monitor");
  await nav(p, "Settings");
  await click("Pause simulations");
  await nav(p, "Buying Signals");
  await expect(btn(p, "Run scan")).toBeDisabled();
  await click("Remove monitor");
  await expect(p.locator(".disc-feed button")).toHaveCount(32);
});
test("relevance rollup and company history", async ({ page: p }, info) => {
  test.setTimeout(60000);
  const click = (n: string) => btn(p, n).click();
  await nav(p, "Buying Signals");
  await click("Open Mango & Co.");
  await click("Relevant");
  await click("Submit for review");
  await click("Simulate approval");
  await click("Open company");
  const timeline = p.getByRole("region", { name: "Activity timeline" });
  await expect(timeline).toContainText("Rated relevant");
  await expect(timeline).toContainText("Signal");
  await expect(timeline).toContainText("Approved");
  await p.getByLabel("Filter activity").selectOption("Pitch");
  await expect(timeline.locator("li")).toHaveCount(2);
  await p.getByLabel("Activity order").selectOption("old");
  await expect(timeline.locator("li").first()).toContainText("Submitted");
  await nav(p, "Companies");
  await p.getByLabel("Search companies").fill("Fieldnote");
  await expect(timeline).not.toContainText("Rated relevant");
  await nav(p, "Discover Leads");
  await p.getByLabel("Search leads").fill("Stackline");
  await click("Not relevant");
  await p.getByLabel("Reason for rejection").selectOption("Wrong service");
  await click("Save feedback");
  await nav(p, "Analytics");
  await expect(p.locator(".snapshot")).toContainText("50%");
  await expect(
    p.locator("div.split-line").filter({ hasText: "Wrong service" }),
  ).toBeVisible();
  await p.screenshot({
    path: info.outputPath("analytics.png"),
    fullPage: true,
  });
  await nav(p, "Overview");
  await expect(p.locator(".snapshot")).toContainText("1 of 2 reviewed");
  await click("Readiness");
  await expect(p.locator(".range-line b")).toHaveCount(4);
  await nav(p, "Discover Leads");
  await expect(p.locator("#lead-detail")).toContainText("Stackline");
  await click("Relevant");
  await nav(p, "Analytics");
  await expect(p.locator(".snapshot")).toContainText("2 of 2 reviewed");
});
test("ranking, readiness and exclusion boundaries", () => {
  const examples = [
    { name: "Other", detail: "Themes", service: "Shopify", verified: true },
    {
      name: "Aligned",
      detail: "Mobile checkout",
      industry: "Retail",
      service: "Shopify",
      verified: true,
    },
    {
      name: "Unverified",
      detail: "Mobile checkout",
      industry: "Retail",
      service: "Shopify",
      verified: false,
    },
  ];
  const lead = opportunities[0];
  const a = assess(lead, profileSeed, examples);
  expect(a.options.map((o) => o.name)).toEqual(["Aligned", "Other"]);
  expect(
    assess(
      lead,
      { ...profileSeed, availability: "Available", capacity: 4 },
      examples,
    ).conflict,
  ).toBe(true);
  expect(
    assess(
      lead,
      { ...profileSeed, availability: "Available", capacity: 0 },
      examples,
    ).readiness,
  ).toBeGreaterThan(a.readiness);
  for (const l of opportunities) {
    const row = assess(l, profileSeed, examples);
    for (const n of [row.score, row.intent, row.readiness]) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(100);
    }
    if (l.signal !== "Request") expect(row.intent).toBeLessThan(75);
  }
});

test("notifications, scoped evidence changes, archived drafts and funnel", async ({
  page: p,
}, info) => {
  test.setTimeout(90000);
  const click = (n: string) => btn(p, n).click();
  await nav(p, "Buying Signals");
  await click("Open Mango & Co.");
  await p.getByLabel("Pitch draft").fill("Preserved local question");
  await click("Submit for review");
  await expect(p.locator(".evidence-line")).toContainText(
    "Project estimates v1",
  );
  async function revise(title: string) {
    await nav(p, "Knowledge Base");
    await click("Edit " + title);
    await p.getByLabel("Source citation").fill("Fictional handbook revision");
    await p.getByLabel("Verified for use in demo drafts").check();
    await click("Save article");
    await p.getByText("Version history (1)").first().click();
    await expect(p.locator(".kb-history[open]")).toContainText("v1");
  }
  await revise("Discovery calls");
  await click("Open notifications");
  await click("Review pitch · Mango & Co. →");
  await expect(btn(p, "Simulate approval")).toBeEnabled();
  await revise("Project estimates");
  await nav(p, "Approval Center");
  await expect(btn(p, "Simulate approval")).toBeDisabled();
  await p.getByLabel("Feedback for revision").fill("Refresh source");
  await click("Return for edits");
  await click("Open source");
  await p.getByText("Sources changed · View previous draft").click();
  await expect(p.locator(".kb-history")).toContainText(
    "Preserved local question",
  );
  await expect(p.getByLabel("Pitch draft")).not.toHaveValue(
    "Preserved local question",
  );
  await click("Submit for review");
  await click("Simulate approval");
  await click("Open company");
  await click("Add deal");
  await click("Save deal");
  await nav(p, "Analytics");
  const funnel = p.getByRole("region", { name: "Conversion funnel" });
  await expect(funnel.locator("strong")).toHaveText(["32", "1", "1", "1", "0"]);
  await p.screenshot({ path: info.outputPath("funnel.png"), fullPage: true });
});

test("campaign requires its exact approved pitch, current evidence and unsuppressed recipient", () => {
  const lead = opportunities[0];
  const sample = {
    id: "sample",
    version: 1,
    name: "Sample",
    detail: "Redesign",
    service: lead.service,
    verified: true,
  };
  const pitch: RequestItem = {
    kind: "Pitch",
    company: lead.company,
    sourceId: lead.sourceId,
    requestId: "pitch",
    version: 1,
    status: "Approved",
    id: 0,
    sample: sample.name,
    reason: "",
    body: "Test",
    parents: [],
    ...pitchEvidence(lead, profileSeed, sample, factsSeed),
  };
  const campaign: RequestItem = {
    ...pitch,
    kind: "Campaign",
    requestId: "sequence",
    sourceId: "campaign",
    audience: [lead.company],
    parents: [pitch.requestId],
    status: "Pending",
  };
  const invalid = (parent: RequestItem, blocked: string[] = [], version = 1) =>
    isStale(
      campaign,
      [parent],
      profileSeed,
      [{ ...sample, version }],
      factsSeed,
      new Set(blocked),
    );
  expect(invalid(pitch)).toBe(false);
  expect(invalid({ ...pitch, requestId: "replacement" })).toBe(true);
  expect(invalid({ ...pitch, status: "Returned" })).toBe(true);
  expect(invalid(pitch, [lead.sourceId])).toBe(true);
  expect(invalid(pitch, [], 2)).toBe(true);
});
