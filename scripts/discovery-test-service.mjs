// Test-only loopback Auth and REST fixture shared by discovery and AI/CRM. Reads and writes use real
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
for (const name of ["north", "south", "mock"]) {
  const user = {
    id: randomUUID(), email: name + "@fixture.example.test", aud: "authenticated",
    role: "authenticated", app_metadata: {}, user_metadata: {},
    created_at: new Date().toISOString(),
  };
  await db.query("insert into auth.users values ($1)", [user.id]);
  const { rows: [{ workspace_id }] } = await asUser(user, tx => tx.query("select public.create_agency_workspace($1) as workspace_id", [
    name[0].toUpperCase() + name.slice(1) + " Test Agency",
  ]));
  const evidence = { version: 1, dimensions: { industries: [], regions: [], services: [{ value: "Design", count: 3 }], size_bands: [] } };
  await asUser(user, async tx => {
    await tx.query("update public.agency_profiles set services='Design' where workspace_id=$1", [workspace_id]);
    await tx.query("insert into public.agency_icps(workspace_id, name, services, sample_size, source_evidence) values($1,'Design customer profile','Design',3,$2)", [workspace_id, JSON.stringify(evidence)]);
  });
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
  const eq = key => url.searchParams.get(key)?.startsWith("eq.") ? url.searchParams.get(key).slice(3) : null;
  const gt = key => url.searchParams.get(key)?.startsWith("gt.") ? url.searchParams.get(key).slice(3) : null;
  const lte = key => url.searchParams.get(key)?.startsWith("lte.") ? url.searchParams.get(key).slice(4) : null;
  const list = key => url.searchParams.get(key)?.startsWith("in.(") ? url.searchParams.get(key).slice(4, -1).split(",") : null;
  const workspace = eq("workspace_id");
  const singleton = req.headers.accept?.includes("vnd.pgrst.object");
  const read = async (sql, args) => {
    const { rows } = await asUser(user, tx => tx.query(sql, args));
    return reply(200, singleton ? rows[0] ?? null : rows);
  };
  if (req.method === "POST" && url.pathname.startsWith("/rest/v1/rpc/")) {
    const body = await readJson(req);
    const calls = {
      save_offline_discovery_brief: ["select public.save_offline_discovery_brief($1,$2) as result", [body.target_service, body.target_freshness]],
      set_offline_discovery_enabled: ["select public.set_offline_discovery_enabled($1) as result", [body.target_enabled]],
      run_due_offline_discovery: ["select public.run_due_offline_discovery() as result", []],
      set_imported_lead_review: ["select public.set_imported_lead_review($1,$2) as result", [body.lead_id, body.status]],
      create_deal_from_lead: ["select public.create_deal_from_lead($1) as result", [body.lead_id]],
      create_lead_draft: ["select public.create_lead_draft($1,$2,$3) as result", [body.lead_id, body.channel, body.style]],
      review_lead_draft: ["select public.review_lead_draft($1,$2) as result", [body.draft_version_id, body.decision]],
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
  if (req.method === "POST" && table === "agency_signals") {
    const record = await readJson(req);
    const columns = ["workspace_id","lead_id","signal_kind","headline","evidence_reference","source_kind","source_record_id","permission_reference","permission_expires_at","observed_at","expires_at"];
    await asUser(user, tx => tx.query(
      `insert into public.agency_signals(${columns.join(",")}) values (${columns.map((_, i) => "$" + (i+1)).join(",")})`,
      columns.map(key => record[key])));
    return reply(201, null);
  }
  if (req.method === "PATCH" && ["agency_deals", "agency_leads"].includes(table)) {
    const body = await readJson(req);
    const isDeal = table === "agency_deals";
    const sql = isDeal
      ? "update public.agency_deals set stage=$1 where workspace_id=$2 and id=$3 returning id"
      : "update public.agency_leads set verification_status=$1 where workspace_id=$2 and id=$3 returning id";
    return read(sql, [isDeal ? body.stage : body.verification_status, workspace, eq("id")]);
  }
  if (req.method === "HEAD" && table === "agency_opportunities")
    return reply(200, null, { "content-range": "*/0" });
  if (req.method !== "GET") return reply(404, { message: "Unsupported fixture method" });
  const queries = {
    agency_memberships: ["select workspace_id, role from public.agency_memberships where user_id=$1 and active", [url.searchParams.get("user_id")?.slice(3)]],
    agency_workspaces: ["select name from public.agency_workspaces where id=$1", [url.searchParams.get("id")?.slice(3)]],
    agency_profiles: ["select workspace_id, services, target_customers, minimum_budget_inr from public.agency_profiles where workspace_id=$1", [workspace]],
    agency_icps: ["select * from public.agency_icps where workspace_id=$1", [workspace]],
    agency_leads: [
      `select * from public.agency_leads where workspace_id=$1
        and ($2::timestamptz is null or permission_expires_at>$2)
        and ($3::uuid is null or id=$3) and ($4::uuid[] is null or id=any($4))
        and ($5::text is null or source_kind=$5) and ($6::text is null or provider_record_id=$6)
        order by created_at desc limit 25`,
      [workspace, gt("permission_expires_at"), eq("id"), list("id"), eq("source_kind"), eq("provider_record_id")],
    ],
    agency_lead_reviews: ["select * from public.agency_lead_reviews where workspace_id=$1 and lead_id=any($2::uuid[])", [workspace, list("lead_id")]],
    agency_deals: [`select * from public.agency_deals where workspace_id=$1
      and ($2::uuid[] is null or lead_id=any($2)) and ($3::uuid[] is null or opportunity_id=any($3))
      order by created_at desc limit 100`, [workspace, list("lead_id"), list("opportunity_id")]],
    agency_current_drafts: ["select * from public.agency_current_drafts where workspace_id=$1 and lead_id=any($2::uuid[])", [workspace,list("lead_id")]],
    agency_draft_versions: ["select id from public.agency_draft_versions where workspace_id=$1 and id=$2", [workspace,eq("id")]],
    agency_opportunities: ["select * from public.agency_opportunities where workspace_id=$1 and ($2::uuid[] is null or id=any($2)) order by captured_at desc limit 50", [workspace,list("id")]],
    agency_audit_events: ["select * from public.agency_audit_events where workspace_id=$1 order by occurred_at desc,id desc limit 20", [workspace]],
    agency_discovery_briefs: ["select * from public.agency_discovery_briefs where workspace_id=$1", [workspace]],
    agency_discovery_shortlist: [
      "select * from public.agency_discovery_shortlist where workspace_id=$1 and brief_revision=$2 and expires_at>$3 order by observed_at desc limit 25",
      [workspace, url.searchParams.get("brief_revision")?.slice(3), url.searchParams.get("expires_at")?.slice(3)],
    ],
    agency_signals: [
      `select s.* from public.agency_signals s
       join public.agency_leads l on (l.workspace_id, l.id)=(s.workspace_id, s.lead_id)
       where s.workspace_id=$1 and s.expires_at>$2 and s.permission_expires_at>$3
       and ($4::timestamptz is null or l.permission_expires_at>$4)
       and ($5::uuid[] is null or s.lead_id=any($5)) and ($6::uuid is null or s.lead_id=$6)
       and ($7::boolean is null or s.mock=$7)
       and ($8::timestamptz is null or s.observed_at<=$8)
       order by s.observed_at desc limit 25`,
      [workspace, gt("expires_at"), gt("permission_expires_at"), gt("agency_leads.permission_expires_at"),
        list("lead_id"), eq("lead_id"), eq("mock"), lte("observed_at")],
    ],
  };
  if (Object.hasOwn(queries, table)) {
    const [sql, parameters] = queries[table];
    const { rows } = await asUser(user, tx => tx.query(sql, parameters));
    const columns = url.searchParams.get("select")?.split(",");
    const result = columns && columns.every(column => /^[a-z_]+$/.test(column))
      ? rows.map(row => Object.fromEntries(columns.filter(column => Object.hasOwn(row, column)).map(column => [column, row[column]])))
      : rows;
    return reply(200, singleton ? result[0] ?? null : result);
  }
  const emptyTables = ["agency_sources"];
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
    console.error("Fixture request failed", req.method, url.pathname, error.code ?? "", error.message);
    return reply(error.code === "23505" ? 409 : 400, {
      code: error.code ?? "fixture_error", message: "Fixture request failed",
    });
  }
}).listen(3148, "127.0.0.1");
