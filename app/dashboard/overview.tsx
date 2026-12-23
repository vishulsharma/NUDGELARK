import { campaignMetrics } from "./insights";
import { useState } from "react";
import {
  ArrowRight,
  ChevronsRight,
  Radar,
  Flame,
  Target,
  ChartNoAxesCombined,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
} from "lucide-react";
import { conversations } from "./model";
import { opportunities } from "./opportunities";
import type { Report, Rating } from "./insights";

type Go = (i: number, record?: number) => void;
export function Snapshot({ report: r, go }: { report: Report; go: Go }) {
  const cards = [
    ["Opportunities", r.rows.length, Radar, "All fictional briefs", 1],
    ["High intent", r.high, Flame, "Intent of 75 or more", 2],
    ["Strong matches", r.strong, Target, r.profile, 1],
    [
      "Lead relevance",
      r.rate,
      ChartNoAxesCombined,
      r.accepted + " of " + r.votes.length + " reviewed",
      10,
    ],
  ] as const;
  return (
    <div className="snapshot">
      {cards.map(([title, n, Icon, subtitle, link]) => (
        <button key={title} className="surface" onClick={() => go(link)}>
          <span>
            <Icon size={17} />
            {title}
          </span>
          <b>{n}</b>
          <small>{subtitle}</small>
        </button>
      ))}
    </div>
  );
}
export function RatingForm({
  vote,
  record,
}: {
  vote?: Rating;
  record: (accepted: boolean, reason: string) => void;
}) {
  const [rejecting, choose] = useState(false);
  return (
    <section className="rating">
      <b>Would you pursue this lead?</b>
      <div className="watch-pills">
        <button
          aria-pressed={vote?.accepted === true}
          onClick={() => {
            record(true, "");
            choose(false);
          }}
        >
          <ThumbsUp size={14} />
          Relevant
        </button>
        <button
          aria-pressed={vote?.accepted === false}
          onClick={() => choose(!rejecting)}
        >
          <ThumbsDown size={14} />
          Not relevant
        </button>
      </div>
      {rejecting && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            record(false, String(new FormData(e.currentTarget).get("why")));
            choose(false);
          }}
        >
          <label>
            Reason for rejection
            <select name="why" required defaultValue={vote?.reason || ""}>
              <option value="" disabled>
                Choose a reason
              </option>
              {[
                "Wrong service",
                "Budget too low",
                "Timing conflict",
                "Wrong audience",
                "Weak buying signal",
                "Missing information",
                "Other",
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <button className="outline-action mt-2">Save feedback</button>
        </form>
      )}
      <small role="status">
        {vote
          ? (vote.accepted ? "Rated relevant" : "Rejected · " + vote.reason) +
            " · Change your rating anytime."
          : "Feedback is separate from approving a pitch."}
      </small>
    </section>
  );
}
export function Validation({ report: r, go }: { report: Report; go: Go }) {
  const next = r.unrated[0];
  return (
    <div className="analysis-grid">
      <section className="surface">
        <h2>Founder review · {r.profile}</h2>
        <p>
          Relevance is the share of reviewed leads marked relevant. Each lead
          counts once per target profile. The pilot target is 70%.
        </p>
        <div className="review-bar">
          <span style={{ width: (100 * r.accepted) / r.rows.length + "%" }} />
          <span style={{ width: (100 * r.rejected) / r.rows.length + "%" }} />
        </div>
        <div className="flex flex-wrap gap-4">
          <b>{r.accepted} relevant</b>
          <b>{r.rejected} rejected</b>
          <span>{r.unrated.length} unrated</span>
        </div>
        {next ? (
          <button className="primary mt-4" onClick={() => go(1, next.i)}>
            Review next lead <ArrowRight size={15} />
          </button>
        ) : (
          <p>All opportunities reviewed.</p>
        )}
      </section>
      <section className="surface">
        <h2>Rejection reasons</h2>
        {!r.reasons.size && (
          <p>
            Mark a lead as “Not relevant” and select a reason to see the
            breakdown.
          </p>
        )}
        {Array.from(r.reasons)
          .sort((a, b) => b[1] - a[1])
          .map(([reason, n]) => (
            <div className="split-line" key={reason}>
              {reason}
              <b>{n}</b>
            </div>
          ))}
        {r.votes.length > 0 && (
          <details>
            <summary>Review ratings ({r.votes.length})</summary>
            {r.votes.map((v) => (
              <button
                className="split-line"
                key={v.lead}
                onClick={() => go(1, v.lead)}
              >
                {opportunities[v.lead].company}
                <small>{v.reason || "Relevant"}</small>
              </button>
            ))}
          </details>
        )}
      </section>
    </div>
  );
}
export function Overview({ go, report: r }: { go: Go; report: Report }) {
  const history = campaignMetrics();
  const [metric, choose] = useState<"score" | "intent" | "readiness">("score");
  return (
    <div className="overview">
      <div className="analysis-grid">
        <section className="surface">
          <div className="flex justify-between gap-2 flex-wrap items-center">
            <h2>Score distribution</h2>
            <small>{r.rows.length} opportunities</small>
          </div>
          <div className="watch-pills">
            {(["score", "intent", "readiness"] as const).map((key, i) => (
              <button
                key={key}
                aria-pressed={metric === key}
                onClick={() => choose(key)}
              >
                {["Business fit", "Buying intent", "Readiness"][i]}
              </button>
            ))}
          </div>
          {[75, 50, 25, 0].map((low) => {
            const high = low === 75 ? 100 : low + 24;
            const n = r.rows.filter(
              (row) => row[metric] >= low && row[metric] <= high,
            ).length;
            return (
              <div className="range-line" key={low}>
                <span>
                  {low}–{high}
                </span>
                <div>
                  <span style={{ width: (100 * n) / r.rows.length + "%" }} />
                </div>
                <b>{n}</b>
              </div>
            );
          })}
          <p>
            Scores reflect available evidence. Fit uses the active profile,
            intent reflects buyer signals, and readiness includes capacity.
          </p>
        </section>
        <section className="surface suggestions">
          <h2>
            <Sparkles size={18} color="#6735ed" /> Recommended leads
          </h2>
          {r.priority.map(({ i, lead, score, intent, readiness }) => (
            <button key={lead.company} onClick={() => go(1, i)}>
              <span>
                <b>{lead.company}</b>
                <small>
                  Fit {score} · Intent {intent} · Ready {readiness}
                </small>
              </span>
              <ChevronsRight size={16} />
            </button>
          ))}
          {!r.priority.length && (
            <p>
              No open matches. Check the active profile or review other signals.
            </p>
          )}
          <details>
            <summary>How we rank leads</summary>
            <p>
              45% fit, 35% intent and 20% readiness. Blocked, rejected,
              discarded, pending and approved pitches are excluded.
            </p>
          </details>
        </section>
      </div>
      <div className="live-strip history">
        <b>Sample campaign history</b>
        <span>{history.sent} messages sent</span>
        <span>
          {Math.round((100 * history.replies) / history.sent)}% response rate
        </span>
        <span>{history.meetings} meetings booked</span>
        <button onClick={() => go(10)}>View analytics →</button>
      </div>
      <section className="surface recent">
        <div className="flex items-center justify-between gap-3">
          <h2>Recent conversations</h2>
          <button className="open-inbox" onClick={() => go(5)}>
            Open inbox <ArrowRight size={14} />
          </button>
        </div>
        {conversations.map((c, i) => (
          <button
            className="recent-row"
            key={c.company}
            onClick={() => go(5, i)}
          >
            <span className="initial">{c.company[0]}</span>
            <b>{c.company}</b>
            <span>{c.message}</span>
            <small>{c.time}</small>
          </button>
        ))}
      </section>
    </div>
  );
}
