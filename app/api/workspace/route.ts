import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";
import { mkdir, readFile, stat, unlink } from "node:fs/promises";
import { openStore, users, workspace } from "../../../server/local";
import { opportunities } from "../../dashboard/opportunities";
export const runtime = "nodejs";
const test = process.env.NUDGELARK_TEST === "1";
const root = join(process.cwd(), ".nudgelark");
const cookie = test ? "nudge-test" : "nudge-local";
const ttl = 1800;
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const state = globalThis as typeof globalThis & {
  nudgeDB?: ReturnType<typeof openStore>;
  nudgeSessions?: Map<string, { user: string; until: number; scope: string }>;
};
const sessions = (state.nudgeSessions ??= new Map());
function reply(status: number, data: unknown = null) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
function session(response: NextResponse, token = "") {
  response.cookies.set(cookie, token, {
    httpOnly: true,
    sameSite: "strict",
    path: "/api/workspace",
    maxAge: token ? ttl : 0,
  });
  return response;
}
async function redeem(code: unknown) {
  if (typeof code !== "string" || !/^[0-9a-f]{64}$/.test(code)) return;
  const file = join(root, test ? "test-codes" : "codes", digest(code));
  try {
    const age = Date.now() - (await stat(file)).mtimeMs;
    const actor = await readFile(file, "utf8");
    await unlink(file);
    if (age >= 0 && age < 300000 && Object.hasOwn(users, actor))
      return users[actor as keyof typeof users];
  } catch {
    return;
  }
}
export async function POST(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  if (
    !/^127\.0\.0\.1:\d{1,5}$/.test(host) ||
    req.headers.get("origin") !== "http://" + host
  )
    return reply(403);
  if (
    req.headers.get("content-type") !== "application/json" ||
    !/^\d{1,4}$/.test(req.headers.get("content-length") ?? "") ||
    Number(req.headers.get("content-length")) > 512
  )
    return reply(400);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== "string") return reply(400);
  const { action, code, lead } = body;
  const keys =
    action === "login"
      ? ["action", "code"]
      : action === "save" || action === "remove"
        ? ["action", "lead", "scope"]
        : action === "logout"
          ? ["action", "scope"]
          : ["action"];
  if (
    !["login", "logout", "list", "save", "remove"].includes(action) ||
    Object.keys(body).some((k) => !keys.includes(k))
  )
    return reply(400);
  const key = digest(req.cookies.get(cookie)?.value ?? "");
  for (const [id, s] of sessions)
    if (s.until <= Date.now()) sessions.delete(id);
  const current = sessions.get(key);
  if (
    current &&
    ["save", "remove", "logout"].includes(action) &&
    current.scope !== body.scope
  )
    return reply(409);
  if (action === "logout") {
    sessions.delete(key);
    return session(reply(200));
  }
  const user =
    action === "login" ? await redeem(code) : sessions.get(key)?.user;
  if (!user) return reply(401);
  const edit = action === "save" || action === "remove";
  if (edit && !opportunities.some((l) => l.sourceId === lead))
    return reply(400);
  try {
    if (!test) await mkdir(root, { recursive: true, mode: 0o700 });
    const db = await (state.nudgeDB ??= openStore(
      test ? undefined : join(root, "pg"),
    ));
    const result = await workspace(
      db,
      user,
      edit ? { action, lead } : undefined,
    );
    if (!result) {
      if (action !== "login" && !edit) sessions.delete(key);
      return reply(403);
    }
    if (action !== "login")
      return reply(200, { ...result, scope: current?.scope });
    sessions.delete(key);
    const token = randomBytes(32).toString("hex");
    const scope = randomBytes(16).toString("hex");
    sessions.set(digest(token), {
      user,
      scope,
      until: Date.now() + ttl * 1000,
    });
    return session(reply(200, { ...result, scope }), token);
  } catch {
    return reply(503);
  }
}
