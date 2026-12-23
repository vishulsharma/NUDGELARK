import { useState } from "react";
import { ShieldCheck, ArrowRight, Check, PauseCircle } from "lucide-react";
import type { RequestItem } from "./model";

export function Approvals({
  focusId,
  requests,
  decide,
  visit,
  paused,
  stale,
}: {
  focusId: string;
  requests: RequestItem[];
  decide: (r: RequestItem, reason?: string) => void;
  visit: (r: RequestItem) => void;
  paused: boolean;
  stale: (r: RequestItem) => boolean;
}) {
  const [history, toggle] = useState(
    () => requests.length > 0 && !requests.some((r) => r.status === "Pending"),
  );
  const [reason, edit] = useState("");
  const [selected, pick] = useState<RequestItem | undefined>(() =>
    requests.find((r) => r.requestId === focusId),
  );
  const pending = requests.filter((r) => r.status === "Pending");
  const list = history
    ? requests.filter((r) => r.status !== "Pending")
    : pending;
  const current = selected && list.includes(selected) ? selected : list[0];
  return (
    <>
      <div className="flow-tabs">
        <button
          aria-pressed={!history}
          onClick={() => {
            toggle(false);
            edit("");
          }}
        >
          Pending ({pending.length})
        </button>
        <button
          aria-pressed={history}
          onClick={() => {
            toggle(true);
            edit("");
          }}
        >
          History ({requests.length - pending.length})
        </button>
      </div>
      {!current ? (
        <div className="surface empty-review">
          <ShieldCheck size={38} />
          <h2>{history ? "No decisions yet" : "No pending requests"}</h2>
          <p>
            Submit a pitch from Discover Leads, a reply from Unified Inbox or a
            sequence from Campaigns.
          </p>
        </div>
      ) : (
        <div className="flow-split">
          <section className="surface review-list">
            {list.map((r, i) => (
              <button
                key={i}
                aria-pressed={r === current}
                onClick={() => {
                  pick(r);
                  edit("");
                }}
              >
                <b>{r.company}</b>
                <small>
                  {r.kind} · Revision {r.version} · {r.status}
                </small>
              </button>
            ))}
          </section>
          <article className="surface flow-form">
            <h2>
              {current.kind} · {current.company}
            </h2>
            <p>
              Revision {current.version} · {current.status} · Simulation ·
              Nothing sent
            </p>
            {current.sample && <p>Portfolio · {current.sample}</p>}
            {history && current.status === "Approved" && stale(current) && (
              <p>Archived decision · Business information has since changed.</p>
            )}
            <div className="evidence-line">
              {current.references.map((source, i) => (
                <span key={i}>{source}</span>
              ))}
            </div>
            <blockquote>{current.body}</blockquote>
            {current.reason && <p>Revision requested · {current.reason}</p>}
            {!history && (
              <>
                {paused && <strong>Approvals paused in Settings.</strong>}
                {stale(current) && (
                  <strong>
                    Source information changed. Return this draft for review.
                  </strong>
                )}
                <button
                  className="primary"
                  disabled={paused || stale(current)}
                  onClick={() => {
                    decide(current);
                    pick(undefined);
                    if (pending.length === 1) toggle(true);
                    edit("");
                  }}
                >
                  <Check size={16} /> Simulate approval
                </button>
                <label>
                  Feedback for revision
                  <input
                    maxLength={160}
                    value={reason}
                    onChange={(e) => edit(e.target.value)}
                    placeholder="What should change?"
                  />
                </label>
                <button
                  className="outline-action"
                  disabled={!reason.trim()}
                  onClick={() => {
                    decide(current, reason.trim());
                    pick(undefined);
                    if (pending.length === 1) toggle(true);
                    edit("");
                  }}
                >
                  Return for edits
                </button>
              </>
            )}
            <button className="open-inbox" onClick={() => visit(current)}>
              Open{" "}
              {current.kind === "Pitch" && current.status === "Approved"
                ? "company"
                : "source"}{" "}
              <ArrowRight size={15} />
            </button>
          </article>
        </div>
      )}
    </>
  );
}

export function Controls({
  paused,
  toggle,
  limit,
  setLimit,
  spent,
  activity,
  compact,
  collapse,
}: {
  paused: boolean;
  toggle: () => void;
  limit: number;
  setLimit: (n: number) => void;
  spent: number;
  activity: string[];
  compact: boolean;
  collapse: () => void;
}) {
  return (
    <div className="flow-split">
      <section className="surface flow-form">
        <h2>Workspace controls</h2>
        <p>
          Demo reviewer · No live permissions. Reset or reload clears this
          session.
        </p>
        <label>
          <input type="checkbox" checked={compact} onChange={collapse} /> Hide
          sidebar on desktop
        </label>
        <label>
          Simulated AI allowance
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            {[5, 25, 100, 1000].map((n) => (
              <option key={n} value={n}>
                {n} demo credits
              </option>
            ))}
          </select>
        </label>
        <p>{spent} used · One credit per agent simulation. No billing.</p>
        <button className="outline-action" onClick={toggle}>
          <PauseCircle size={16} />
          {paused ? "Resume simulations" : "Pause simulations"}
        </button>
        <p>
          Pausing blocks agent runs and approvals. Drafting stays available.
        </p>
      </section>
      <section className="surface flow-form">
        <h2>Session activity</h2>
        <p>Recent simulation events · No message bodies</p>
        {activity.length ? (
          activity.slice(0, 30).map((s, i) => (
            <div key={i} className="event-row">
              #{activity.length - i} · {s}
            </div>
          ))
        ) : (
          <p>No activity yet.</p>
        )}
      </section>
    </div>
  );
}
