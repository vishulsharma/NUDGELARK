import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
async function issue(actor: string) {
  const dir = join(process.cwd(), ".nudgelark", "test-codes");
  await mkdir(dir, { recursive: true });
  const code = randomBytes(32).toString("hex");
  await writeFile(
    join(dir, createHash("sha256").update(code).digest("hex")),
    actor,
    { flag: "wx" },
  );
  return code;
}
test("single-use local access, tenant separation, read-only role and logout", async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin === baseURL &&
      (route.request().method() === "GET" || url.pathname === "/api/workspace")
    )
      return route.continue();
    errors.push(url.origin);
    return route.abort();
  });
  const api = (data: object, origin = baseURL!) =>
    page.request.post("/api/workspace", { headers: { Origin: origin }, data });
  expect((await api({ action: "list" })).status()).toBe(401);
  expect(
    (await api({ action: "list" }, "https://example.invalid")).status(),
  ).toBe(403);
  await page.goto("/workspace");
  const signIn = async (actor: string) => {
    const code = await issue(actor);
    await page.getByLabel("Single-use access code").fill(code);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { name: "Lead shortlist" }),
    ).toBeVisible({ timeout: 20000 });
    return code;
  };
  const code = await signIn("north");
  expect((await api({ action: "login", code })).status()).toBe(401);
  const token = (await page.context().cookies()).find(
    (c) => c.name === "nudge-test",
  )!;
  expect(token.httpOnly).toBe(true);
  expect(token.sameSite).toBe("Strict");
  const { scope } = await (await api({ action: "list" })).json();
  expect(
    (
      await api({
        action: "save",
        lead: "SIG-001",
        scope,
        workspaceId: "other",
      })
    ).status(),
  ).toBe(400);
  expect((await api({ action: "save", lead: "SIG-999", scope })).status()).toBe(
    400,
  );
  const company =
    info.project.name === "desktop" ? "Mango & Co." : "Orbit Works";
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Save " + company).click();
  await expect(button("Remove " + company)).toBeEnabled();
  await page.reload();
  await expect(button("Remove " + company)).toBeVisible();
  await expect(page.locator("body")).toHaveJSProperty(
    "scrollWidth",
    page.viewportSize()!.width,
  );
  await page.screenshot({ path: info.outputPath("workspace.png") });
  await button("Sign out").click();
  await expect(button("Sign in")).toBeEnabled();
  expect((await api({ action: "list" })).status()).toBe(401);
  await signIn("west");
  await expect(button("Save " + company)).toBeVisible();
  expect(
    (await api({ action: "remove", lead: "SIG-001", scope })).status(),
  ).toBe(409);
  await button("Sign out").click();
  await signIn("viewer");
  const viewer = await (await api({ action: "list" })).json();
  expect(viewer.permission).toBe("viewer");
  expect(
    (
      await api({ action: "save", scope: viewer.scope, lead: "SIG-003" })
    ).status(),
  ).toBe(403);
  await expect(button("Remove " + company)).toHaveCount(0);
  expect(errors).toEqual([]);
});
