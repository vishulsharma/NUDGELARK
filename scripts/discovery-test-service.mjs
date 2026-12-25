// Test-only loopback Auth and REST fixture. Lead reads and writes use real
// embedded PostgreSQL with the same migrations and authenticated role.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
await db.exec(`
  create role authenticated nologin;
  create role anon nologin;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
`);
const migrations = new URL("../supabase/migrations/", import.meta.url);
for (const file of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
  await db.exec(await readFile(new URL(file, migrations), "utf8"));
}

function asUser(user, run) {
  return db.transaction(async tx => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user.id]);
    return run(tx);
  });
}

const identities = new Map();
for (const name of ["north", "south"]) {
  const user = {
    id: randomUUID(), email: name + "@fixture.example.test", aud: "authenticated",
    role: "authenticated", app_metadata: {}, user_metadata: {},
    created_at: new Date().toISOString(),
  };
  await db.query("insert into auth.users values ($1)", [user.id]);
  await asUser(user, tx => tx.query("select public.create_agency_workspace($1)", [
    name === "north" ? "North Test Agency" : "South Test Agency",
  ]));
  identities.set(user.email, user);
}

const codes = new Map();
const sessions = new Map();
const leadColumns = [
  "workspace_id", "company", "domain", "service", "brief", "contact_email",
  "source_kind", "source_reference", "license_ref", "permission_expires_at", "provider_record_id",
];
async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 300_000) throw new Error("Fixture payload too large");
  }
  return JSON.parse(body);
}

async function rest(user, req, url, reply) {
  const table = url.pathname.split("/").at(-1);
  const workspace = url.searchParams.get("workspace_id")?.slice(3);
  if (req.method === "POST" && url.pathname.startsWith("/rest/v1/rpc/")) {
    const body = await readJson(req);
    const calls = {
      save_offline_discovery_brief: ["select public.save_offline_discovery_brief($1,$2) as result", [body.target_service, body.target_freshness]],
      set_offline_discovery_enabled: ["select public.set_offline_discovery_enabled($1) as result", [body.target_enabled]],
      run_due_offline_discovery: ["select public.run_due_offline_discovery() as result", []],
      accept_offline_discovery: ["select public.accept_offline_discovery($1) as result", [body.candidate_id]],
    };
    if (!Object.hasOwn(calls, table)) return reply(404, { message: "Unsupported fixture RPC" });
    const [sql, parameters] = calls[table];
    const { rows } = await asUser(user, tx => tx.query(sql, parameters));
    return reply(200, rows[0].result);
  }
  if (req.method === "POST" && table === "agency_leads") {
    const input = await readJson(req);
    const records = Array.isArray(input) ? input : [input];
    // SQL structure is fixed by the fixture. Values come from the app and are
    // bound as parameters. RLS and triggers validate the actual writes.
    const saved = await asUser(user, async tx => {
      const rows = [];
      for (const record of records) {
        const { rows: inserted } = await tx.query(
          `insert into public.agency_leads(${leadColumns.join(",")})
           values (${leadColumns.map((_, i) => "$" + (i + 1)).join(",")})
           returning id, contact_email`,
          leadColumns.map(key => record[key] ?? null),
        );
        rows.push(inserted[0]);
      }
      return rows;
    });
    return reply(201, req.headers.accept?.includes("vnd.pgrst.object") ? saved[0] : saved);
  }
  if (req.method === "HEAD" && table === "agency_opportunities")
    return reply(200, null, { "content-range": "*/0" });
  if (req.method !== "GET") return reply(404, { message: "Unsupported fixture method" });
  const queries = {
    agency_memberships: ["select workspace_id, role from public.agency_memberships where user_id=$1 and active", [url.searchParams.get("user_id")?.slice(3)]],
    agency_workspaces: ["select name from public.agency_workspaces where id=$1", [url.searchParams.get("id")?.slice(3)]],
    agency_profiles: ["select services, target_customers, minimum_budget_inr from public.agency_profiles where workspace_id=$1", [workspace]],
    agency_leads: [
      "select id, company, domain, service, mock, verification_status from public.agency_leads where workspace_id=$1 and permission_expires_at>$2 order by created_at desc limit 25",
      [workspace, url.searchParams.get("permission_expires_at")?.slice(3)],
    ],
    agency_discovery_briefs: ["select * from public.agency_discovery_briefs where workspace_id=$1", [workspace]],
    agency_discovery_shortlist: [
      "select * from public.agency_discovery_shortlist where workspace_id=$1 and brief_revision=$2 and expires_at>$3 order by observed_at desc limit 25",
      [workspace, url.searchParams.get("brief_revision")?.slice(3), url.searchParams.get("expires_at")?.slice(3)],
    ],
    agency_signals: [
      `select s.id, s.headline, s.signal_kind, s.evidence_reference, s.observed_at, s.mock
       from public.agency_signals s join public.agency_leads l on (l.workspace_id, l.id)=(s.workspace_id, s.lead_id)
       where s.workspace_id=$1 and s.expires_at>$2 and s.permission_expires_at>$3 and l.permission_expires_at>$4
       order by s.observed_at desc limit 25`,
      [workspace, url.searchParams.get("expires_at")?.slice(3), url.searchParams.get("permission_expires_at")?.slice(3),
        url.searchParams.get("agency_leads.permission_expires_at")?.slice(3)],
    ],
  };
  if (Object.hasOwn(queries, table)) {
    const [sql, parameters] = queries[table];
    const { rows } = await asUser(user, tx => tx.query(sql, parameters));
    return reply(200, req.headers.accept?.includes("vnd.pgrst.object") ? rows[0] : rows);
  }
  const emptyTables = ["agency_icps", "agency_sources", "agency_opportunities", "agency_deals", "agency_audit_events"];
  return emptyTables.includes(table) ? reply(200, []) : reply(404, { message: "Unsupported fixture table" });
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:3148");
  const reply = (status, payload, headers = {}) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(req.method === "HEAD" ? undefined : JSON.stringify(payload ?? null));
  };
  try {
    if (url.pathname === "/health") return reply(200, { ready: true });
    if (url.pathname === "/auth/v1/otp" && req.method === "POST") {
      const { email, code_challenge } = await readJson(req);
      if (!identities.has(email) || !code_challenge) return reply(400, { message: "Unknown fixture identity" });
      const code = randomUUID();
      codes.set(code, { user: identities.get(email), challenge: code_challenge });
      return reply(200, {});
    }
    if (url.pathname === "/fixture/code") {
      const email = url.searchParams.get("email");
      const code = [...codes].findLast(([, item]) => item.user.email === email)?.[0];
      return reply(code ? 200 : 404, { code });
    }
    if (url.pathname === "/auth/v1/token" && req.method === "POST" && url.searchParams.get("grant_type") === "pkce") {
      const { auth_code, code_verifier } = await readJson(req);
      const item = codes.get(auth_code);
      const { createHash } = await import("node:crypto");
      const challenge = typeof code_verifier === "string"
        ? createHash("sha256").update(code_verifier).digest("base64url")
        : null;
      if (!item || challenge !== item.challenge) return reply(400, { message: "Invalid fixture code" });
      codes.delete(auth_code);
      const token = randomUUID();
      sessions.set(token, item.user);
      return reply(200, {
        access_token: token, refresh_token: randomUUID(), token_type: "bearer",
        expires_in: 3600, user: item.user,
      });
    }
    const user = sessions.get(req.headers.authorization?.replace(/^Bearer /, ""));
    if (!user) return reply(401, { message: "Fixture session required" });
    if (url.pathname === "/auth/v1/user") return reply(200, user);
    if (url.pathname.startsWith("/rest/v1/")) return await rest(user, req, url, reply);
    return reply(404, { message: "Unknown fixture route" });
  } catch (error) {
    return reply(error.code === "23505" ? 409 : 400, {
      code: error.code ?? "fixture_error", message: "Fixture request failed",
    });
  }
}).listen(3148, "127.0.0.1");
