import { useState } from "react";
import { ShieldCheck, ArrowRight, Check, PauseCircle } from "lucide-react";
import type { RequestItem, Customer } from "./model";

export function Approvals({
  requests,
  decide,
  visit,
  paused,
  stale,
}: {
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
  const [selected, pick] = useState<RequestItem>();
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

export function CampaignBuilder({
  customers,
  requests,
  submit,
  open,
}: {
  customers: Customer[];
  requests: RequestItem[];
  submit: (c: string, body: string) => void;
  open: () => void;
}) {
  const candidates = customers.filter(
    (c) =>
      !c.optOut &&
      requests.some(
        (r) =>
          r.kind === "Pitch" &&
          r.company === c.company &&
          r.status === "Approved",
      ),
  );
  const [company, pick] = useState("");
  const current =
    candidates.find((c) => c.company === company) ?? candidates[0];
  const pitch = requests.find(
    (r) =>
      r.kind === "Pitch" &&
      r.company === current?.company &&
      r.status === "Approved",
  );
  const [name, setName] = useState("Portfolio introduction");
  const [follow, setFollow] = useState(
    "Would a short walkthrough of the project be useful?",
  );
  const [days, setDays] = useState(4);
  const [start, schedule] = useState("");
  const active = requests.find(
    (r) => r.company === current?.company && r.kind === "Campaign",
  );
  const locked = active && active.status !== "Returned";
  return (
    <details className="surface builder">
      <summary>Build a campaign</summary>
      <div className="flow-form">
        <p>
          One approved lead per example. Replies and opt-outs stop follow-ups.
          No messages are scheduled or sent.
        </p>
        {!pitch ? (
          <p>Approve a pitch first to unlock the campaign builder.</p>
        ) : (
          <>
            <label>
              Audience
              <select
                value={current.company}
                onChange={(e) => pick(e.target.value)}
              >
                {candidates.map((c) => (
                  <option key={c.company}>{c.company}</option>
                ))}
              </select>
            </label>
            {locked ? (
              <button className="outline-action" onClick={open}>
                Campaign · {active.status} · Open Approval Center
              </button>
            ) : (
              <>
                {active?.reason && <p>Feedback · {active.reason}</p>}
                <label>
                  Campaign name
                  <input
                    maxLength={70}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  Simulated start (IST)
                  <input
                    type="datetime-local"
                    value={start}
                    onChange={(e) => schedule(e.target.value)}
                  />
                </label>
                <b>Step 1 · Approved introduction</b>
                <blockquote>{pitch.body}</blockquote>
                <label>
                  Follow-up delay in days
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={days || ""}
                    onChange={(e) => setDays(Number(e.target.value))}
                  />
                </label>
                <label>
                  Step 2 · Follow-up
                  <textarea
                    value={follow}
                    maxLength={600}
                    onChange={(e) => setFollow(e.target.value)}
                  />
                </label>
                <button
                  className="primary"
                  disabled={
                    !name.trim() ||
                    !start ||
                    !follow.trim() ||
                    !Number.isInteger(days) ||
                    days < 1 ||
                    days > 30
                  }
                  onClick={() =>
                    submit(
                      current.company,
                      [
                        name,
                        "Start · " + start.replace("T", " ") + " IST",
                        pitch.body,
                        "After " + days + " days without a reply",
                        follow,
                      ].join("\n\n"),
                    )
                  }
                >
                  Submit campaign
                </button>
              </>
            )}
          </>
        )}
      </div>
    </details>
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
