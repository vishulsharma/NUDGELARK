"use client";
import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Bookmark, ArrowLeft, LogOut } from "lucide-react";
import Link from "next/link";
import { opportunities } from "../dashboard/opportunities";
import "./secure.css";
type Snapshot = {
  name: string;
  permission: string;
  scope: string;
  ids: string[];
  history: { action: string; lead_id: string; recorded_at: string }[];
};
export default function SecureWorkspace() {
  const [data, setData] = useState<Snapshot | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(true),
    [query, search] = useState(""),
    [only, filter] = useState(false);
  const request = useCallback(async (payload: Record<string, string>) => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
      });
      if (!res.ok) {
        setData(null);
        if (res.status === 401 && payload.action === "list") return;
        setMessage(
          res.status === 401
            ? "Code invalid or expired. Generate a new code."
            : res.status === 409
              ? "Session changed. Reload to continue."
              : res.status === 403
                ? "Access denied. Check your workspace membership and local address."
                : "Workspace unavailable. Reload to retry.",
        );
        return;
      }
      setData(await res.json());
      if (payload.action === "logout") {
        search("");
        filter(false);
      }
    } catch {
      setData(null);
      setMessage("Unable to reach the local workspace. Reload to retry.");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (active) void request({ action: "list" });
    };
    const timer = setTimeout(refresh, 0);
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) refresh();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("pageshow", restored);
    };
  }, [request]);
  const rows = opportunities.filter(
    (l) =>
      (!only || data?.ids.includes(l.sourceId)) &&
      (l.company + " " + l.title)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main className="secure-page">
      <header>
        <Link href="/dashboard">
          <ArrowLeft size={16} /> Demo dashboard
        </Link>
        <b>
          <ShieldCheck size={17} /> Local workspace
        </b>
      </header>
      {!data ? (
        <section className="access-card">
          <span>NUDGELARK · 2.2</span>
          <h1>Open your workspace</h1>
          <p>
            Explore a private shortlist with fictional leads. Only this
            shortlist and its activity are saved on this computer.
          </p>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const code = String(
                new FormData(e.currentTarget).get("code"),
              ).trim();
              e.currentTarget.reset();
              void request({ action: "login", code });
            }}
          >
            <label>
              Single-use access code
              <input
                disabled={busy}
                required
                name="code"
                type="password"
                autoComplete="off"
                maxLength={64}
              />
            </label>
            <button disabled={busy}>
              {busy ? "Checking access…" : "Sign in"}
            </button>
          </form>
          {message && <p role="alert">{message}</p>}
          <details open>
            <summary>Get a local code</summary>
            <p>
              From the Nudgelark project folder run{" "}
              <code>pnpm.cmd access north</code>. Use the code within five
              minutes. Replace north with west for a separate agency or viewer
              for read-only access to Studio North.
            </p>
          </details>
        </section>
      ) : (
        <>
          <div className="secure-top">
            <div>
              <span>
                {data.name} · {data.permission}
              </span>
              <h1>Lead shortlist</h1>
            </div>
            <button
              disabled={busy}
              onClick={() => request({ action: "logout", scope: data.scope })}
            >
              <LogOut size={16} />
              Sign out
            </button>
          </div>
          <div className="secure-grid">
            <section>
              <div className="secure-tools">
                <input
                  type="search"
                  placeholder="Search leads"
                  aria-label="Search leads"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <button aria-pressed={only} onClick={() => filter(!only)}>
                  Saved ({data.ids.length})
                </button>
              </div>
              {!rows.length && <p>No matching leads</p>}
              {rows.map((l) => {
                const saved = data.ids.includes(l.sourceId);
                return (
                  <article key={l.sourceId}>
                    <div>
                      <strong>{l.company}</strong>
                      <p>{l.title}</p>
                    </div>
                    {data.permission === "editor" ? (
                      <button
                        aria-label={(saved ? "Remove " : "Save ") + l.company}
                        aria-pressed={saved}
                        disabled={busy}
                        onClick={() =>
                          request({
                            action: saved ? "remove" : "save",
                            lead: l.sourceId,
                            scope: data.scope,
                          })
                        }
                      >
                        <Bookmark size={15} />
                        {saved ? "Remove" : "Save"}
                      </button>
                    ) : (
                      saved && <span>Saved</span>
                    )}
                  </article>
                );
              })}
            </section>
            <aside>
              <section>
                <h2>Recent activity</h2>
                {!data.history.length && (
                  <p>Save a lead to start the activity log.</p>
                )}
                {data.history.map((item, i) => (
                  <article key={i}>
                    <div>
                      <strong>
                        {
                          opportunities.find((l) => l.sourceId === item.lead_id)
                            ?.company
                        }
                      </strong>
                      <p>
                        {item.action === "INSERT" ? "Saved" : "Removed"} ·{" "}
                        {new Date(item.recorded_at).toLocaleString()}
                      </p>
                    </div>
                  </article>
                ))}
              </section>
              <p>
                Fictional data only. The demo dashboard is separate. Your
                session lasts 30 minutes.
              </p>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
