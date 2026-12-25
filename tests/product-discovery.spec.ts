import { expect, test, type Page } from "@playwright/test";

const fixture = "http://127.0.0.1:3148";
const csv = [
  "company,domain,service,contact_email",
  "Orchid,orchid.example.test,Design,a@orchid.example.test",
  "Orchid,orchid.example.test,Design,b@orchid.example.test",
  "Orchid,orchid.example.test,Design,A@orchid.example.test",
].join("\n");

async function signIn(page: Page, account: "north" | "south") {
  const email = account + "@fixture.example.test";
  await page.goto("/product");
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(page.getByText("Check your inbox and spam folder", { exact: false })).toBeVisible();
  const response = await page.request.get(fixture + "/fixture/code", { params: { email } });
  expect(response.ok()).toBe(true);
  const { code } = await response.json();
  await page.goto("/product/auth/callback?code=" + encodeURIComponent(code));
  await expect(page.getByText("Signed in as " + email)).toBeVisible();
}

test("signed-in lead CSV validates, imports, persists and stays in its workspace", async ({ page, browser, baseURL }) => {
  const unexpected: string[] = [];
  const guard = (p: Page) => p.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    unexpected.push(url.origin);
    return route.abort();
  });
  await guard(page);
  await signIn(page, "north");
  const importPanel = page.getByRole("region", { name: "Import leads" });
  const upload = importPanel.getByLabel("Lead CSV");
  const submit = importPanel.getByRole("button", { name: "Import CSV leads" });
  const loadCsv = () => upload.setInputFiles({ name: "leads.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  async function fillImport(expiry: string) {
    await loadCsv();
    await expect(page.getByText("3 rows passed validation.", { exact: false })).toBeVisible();
    await importPanel.getByLabel("Source reference", { exact: true }).fill("Synthetic browser test export");
    await importPanel.getByLabel("Permission valid through (IST)", { exact: true }).fill(expiry);
    await importPanel.getByLabel("I confirm our agency may use these records for internal evaluation.").check();
    await submit.click();
  }
  await upload.setInputFiles({ name: "invalid.csv", mimeType: "text/csv", buffer: Buffer.from(csv.replace("orchid.example.test", "127.1")) });
  await expect(page.getByText("Invalid company domain.", { exact: true })).toBeVisible();
  await fillImport("2000-01-01");
  await expect(importPanel.getByText("Provide a source reference, future permission date and source permission assertion.", { exact: true })).toBeVisible();
  await expect(page.getByText("No leads imported yet.", { exact: true })).toBeVisible();
  const nextYear = String(new Date().getUTCFullYear() + 1) + "-01-01";
  await fillImport(nextYear);
  await expect(page.getByText("2 leads imported; 1 duplicates skipped.", { exact: false })).toBeVisible();
  const imported = page.getByText("Orchid (orchid.example.test) · Design · Email verification: unknown", { exact: true });
  await expect(imported).toHaveCount(2);
  await page.reload();
  await expect(imported).toHaveCount(2);
  await fillImport(nextYear);
  await expect(page.getByText("0 leads imported; 3 duplicates skipped.", { exact: false })).toBeVisible();

  const other = await browser.newContext({ baseURL });
  try {
    const south = await other.newPage();
    await guard(south);
    await signIn(south, "south");
    await expect(south.getByRole("heading", { name: "South Test Agency" })).toBeVisible();
    await expect(south.getByText("No leads imported yet.", { exact: true })).toBeVisible();
    await expect(south.getByText("Orchid (orchid.example.test)", { exact: false })).toHaveCount(0);
  } finally {
    await other.close();
  }
  expect(unexpected).toEqual([]);
});
