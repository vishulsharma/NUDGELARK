import { useState, type Dispatch, type SetStateAction } from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";
import type { Profile, Sample, Fact, LeadState } from "./model";
import { assess, opportunities, type Opportunity } from "./opportunities";
import "./discovery.css";
import { reference, pitchEvidence } from "./dependencies";

type Props = {
  feedback: (i: number) => React.ReactNode;
  signalFilter?: number[];
  view: string;
  profile: Profile;
  samples: Sample[];
  facts: Fact[];
  items: LeadState[];
  setItems: Dispatch<SetStateAction<LeadState[]>>;
  index: number;
  select: (i: number) => void;
  openLead: (i: number) => void;
  submit: (i: number, draft: string, sample: string) => void;
  openQueue: () => void;
};
const signals = ["Request", "Hiring", "Funding", "Launch"];
const reasons = [
  "Service mismatch",
  "Budget too low",
  "Timing conflict",
  "Not enough information",
  "Other",
];
const matches = (lead: Opportunity, query: string, tag = "") =>
  [
    lead.company,
    lead.title,
    lead.service,
    lead.industry,
    lead.contact,
    lead.location,
    lead.role,
    lead.brief,
    lead.source,
    tag,
  ]
    .join(" ")
    .toLowerCase()
    .includes(query.trim().toLowerCase());

export function Review(props: Props) {
  return props.view === "Buying Signals" ? (
    <Signals {...props} />
  ) : (
    <Discovery {...props} />
  );
}

function Signals({ signalFilter, items, openLead, profile, samples }: Props) {
  const [query, search] = useState("");
  const [kind, filter] = useState("");
  const filtered = opportunities
    .map((lead, i) => ({ lead, i }))
    .filter(
      ({ lead, i }) =>
        (!signalFilter || signalFilter.includes(i)) &&
        matches(lead, query) &&
        (!kind || kind === lead.signal),
    );
  return (
    <div className="disc">
      <div className="disc-sources">
        {signals.map((s) => (
          <button
            key={s}
            aria-pressed={s === kind}
            onClick={() => filter(kind === s ? "" : s)}
          >
            <Zap size={17} />
            {s}
            <b>
              {
                opportunities.filter(
                  (l, i) =>
                    (!signalFilter || signalFilter.includes(i)) &&
                    l.signal === s,
                ).length
              }
            </b>
          </button>
        ))}
      </div>
      <div className="disc-tools">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Search signals"
            placeholder="Search signals"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <span>
          {filtered.length} {filtered.length === 1 ? "signal" : "signals"}
        </span>
        <button
          onClick={() => {
            search("");
            filter("");
          }}
        >
          Show all
        </button>
      </div>
      <div className="surface disc-feed">
        <p>
          Sample activity · Requests express direct demand. Hiring, funding and
          launches are clues to investigate.
        </p>
        {filtered.length === 0 && (
          <p>No matches. Try a different company or signal.</p>
        )}
        {filtered.map(({ lead, i }) => (
          <button
            key={lead.company}
            aria-label={"Open " + lead.company}
            onClick={() => openLead(i)}
          >
            <span>
              <b>{lead.company}</b>
              <small>
                {lead.signal} · {lead.age}
              </small>
            </span>
            <span>
              {lead.brief}
              <small>
                {lead.source} ·{" "}
                {items[i].decision || assess(lead, profile, samples).fit}
              </small>
            </span>
            <ArrowRight size={17} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Discovery(props: Props) {
  const { items, index, select, profile, samples } = props;
  const [query, search] = useState("");
  const [fit, filter] = useState("");
  const [service, choose] = useState("");
  const [saved, onlySaved] = useState(false);
  const [sort, order] = useState("Recent");
  const results = opportunities
    .map((lead, i) => ({ lead, i, analysis: assess(lead, profile, samples) }))
    .filter(
      ({ lead, i, analysis }) =>
        matches(lead, query, items[i].tag) &&
        (!saved || items[i].saved) &&
        (!fit || fit === analysis.fit) &&
        (!service || service === lead.service),
    );
  if (sort === "Fit score")
    results.sort((a, b) => b.analysis.score - a.analysis.score);
  if (sort === "Buying intent")
    results.sort((a, b) => b.analysis.intent - a.analysis.intent);
  if (sort === "Readiness")
    results.sort((a, b) => b.analysis.readiness - a.analysis.readiness);
  if (sort === "Budget") results.sort((a, b) => b.lead.amount - a.lead.amount);
  const current = results.find((r) => r.i === index) ?? results[0];
  function clear() {
    search("");
    filter("");
    choose("");
    onlySaved(false);
    order("Recent");
  }
  return (
    <div className="disc">
      <div className="disc-tools">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Search leads"
            placeholder="Company, service or tag"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by fit"
          value={fit}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All fits</option>
          <option>Strong fit</option>
          <option>Needs info</option>
          <option>Poor fit</option>
        </select>
        <select
          aria-label="Filter by service"
          value={service}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">All services</option>
          {Array.from(new Set(opportunities.map((l) => l.service))).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Sort leads"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option>Recent</option>
          <option>Fit score</option>
          <option>Buying intent</option>
          <option>Readiness</option>
          <option>Budget</option>
        </select>
        <button aria-pressed={saved} onClick={() => onlySaved(!saved)}>
          <Bookmark size={15} />
          Saved
        </button>
        <button onClick={clear}>Clear filters</button>
      </div>
      {current ? (
        <div className="board grid">
          <aside>
            <div className="flex justify-between items-center p-4">
              <b>
                {results.length} {results.length === 1 ? "lead" : "leads"}
              </b>
              <span>{items.filter((i) => i.saved).length} saved</span>
            </div>
            <div className="disc-list">
              {results.map(({ lead, i, analysis }) => (
                <button
                  key={lead.company}
                  className="row"
                  aria-pressed={i === current.i}
                  onClick={() => {
                    select(i);
                    if (window.matchMedia("(max-width:720px)").matches)
                      requestAnimationFrame(() =>
                        document.getElementById("lead-detail")?.focus(),
                      );
                  }}
                >
                  <span className="flex justify-between items-center gap-1">
                    <b>{lead.company}</b>
                    <span
                      className={
                        "tag " +
                        (analysis.blocked
                          ? "gray"
                          : analysis.fit === "Strong fit"
                            ? "green"
                            : "amber")
                      }
                    >
                      {analysis.score}/100
                    </span>
                  </span>
                  <span className="block mt-1">{lead.title}</span>
                  <small className="flex gap-2 mt-1 items-center">
                    {items[i].saved && (
                      <Bookmark size={12} fill="currentColor" />
                    )}
                    {items[i].decision || analysis.fit} · {lead.age}
                  </small>
                </button>
              ))}
            </div>
          </aside>
          <Detail {...props} key={current.i} index={current.i} />
        </div>
      ) : (
        <div className="surface">
          <h2>No matching leads</h2>
          <p>Clear filters to see all opportunities.</p>
        </div>
      )}
    </div>
  );
}

function Detail({
  select,
  feedback,
  index: i,
  items,
  setItems,
  samples,
  profile,
  facts,
  submit,
  openQueue,
}: Props) {
  const [discard, confirm] = useState(false);
  const [reason, changeReason] = useState(reasons[0]);
  const lead = opportunities[i],
    item = items[i];
  const {
    fit,
    score,
    blocked,
    options,
    factors,
    intent,
    readiness,
    unknowns,
    conflict,
    audienceNote,
    reason: guidance,
  } = assess(lead, profile, samples);
  const locked = !!item.decision && item.decision !== "Returned";
  const current = options.find((s) => s.name === item.sample) ?? options[0];
  const custom = item.sample !== "" && item.sample === current?.name;
  const fact = reference(lead, facts);
  const basis = pitchEvidence(lead, profile, current, facts).basis;
  const outdated = !!item.basis && item.basis !== basis;
  const intro = /formal|professional/i.test(profile.tone)
    ? "Hello"
    : /conversational/i.test(profile.tone)
      ? "Hey"
      : "Hi";
  function template(sample: Sample) {
    return [
      intro + " " + lead.company + " team,",
      "I’m reaching out about " +
        "your project, “" +
        lead.title +
        "”" +
        ". Our work includes " +
        sample.detail.replace(/[.]+$/, "") +
        ".",
      sample.outcome?.trim() ? "Project result · " + sample.outcome.trim() : "",
      fact?.body.trim(),
      conflict
        ? "Could we revisit the launch date before confirming scope?"
        : lead.question ||
          "Which requirements matter most for the first release?",
      "Best,\n" + profile.name,
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  const draft =
    (custom && !outdated) || locked
      ? item.draft
      : current && !blocked
        ? template(current)
        : "";
  function update(change: Partial<LeadState>) {
    select(i);
    setItems((old) =>
      old.map((value, n) =>
        n === i
          ? {
              ...value,
              ...("draft" in change
                ? {
                    basis: change.sample
                      ? pitchEvidence(
                          lead,
                          profile,
                          options.find((s) => s.name === change.sample),
                          facts,
                        ).basis
                      : "",
                  }
                : {}),
              ...change,
            }
          : value,
      ),
    );
  }
  return (
    <article id="lead-detail" tabIndex={-1}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <strong>{lead.company}</strong>
        <button
          className="disc-save"
          aria-pressed={item.saved}
          onClick={() => update({ saved: !item.saved })}
        >
          <Bookmark size={15} fill={item.saved ? "currentColor" : "none"} />
          {item.saved ? "Unsave lead" : "Save lead"}
        </button>
      </div>
      <h3>{lead.title}</h3>
      <div className="meta flex flex-wrap gap-x-3">
        <span>{lead.budget}</span>
        <span>{lead.timing}</span>
        <span>
          {lead.signal} · {lead.age}
        </span>
      </div>
      <p className="research">
        {lead.industry} · {lead.location} · {lead.size} employees
        <br />
        {lead.contact
          ? lead.contact + " · " + lead.role
          : "Buyer not identified"}{" "}
        · {lead.sourceId}
      </p>
      <label className="disc-tag">
        Lead tag
        <input
          type="text"
          maxLength={24}
          value={item.tag ?? ""}
          onChange={(e) => update({ tag: e.target.value })}
          placeholder="Add a tag"
        />
      </label>
      <h4>
        Fictional {lead.source.toLowerCase()} · #
        {String(i + 1).padStart(2, "0")}
      </h4>
      <blockquote>“{lead.brief}”</blockquote>
      <div className="insight">
        <b className="flex items-center gap-2">
          <Sparkles size={17} />
          {fit} · {profile.activeICP}
        </b>
        <p>
          {guidance}{" "}
          {profile.availability.toLowerCase() === "unconfirmed"
            ? "Team availability is unconfirmed."
            : "Availability · " + profile.availability}
        </p>
        <div className="tri-scores">
          {factors.map((g, n) => (
            <section key={g.label}>
              <b>
                {[score, intent, readiness][n]}
                <small>/100</small>
              </b>
              <span>{g.label}</span>
              <progress max="100" value={[score, intent, readiness][n]} />
            </section>
          ))}
        </div>
        <p>{audienceNote}</p>
        {unknowns.length > 0 && (
          <p>
            <strong>Check next</strong> · {unknowns.join(", ")}
          </p>
        )}
        <details>
          <summary>How the scores work</summary>
          <p>
            Based on fictional records. Scores describe the evidence available
            and do not predict a sale.
          </p>
          {factors.map((g) => (
            <div className="factor" key={g.label}>
              <strong>{g.label}</strong>
              {g.parts.map(([title, value, max]) => (
                <div className="flex justify-between gap-3" key={title}>
                  <span>{title}</span>
                  <b>
                    {value}/{max}
                  </b>
                </div>
              ))}
            </div>
          ))}
        </details>
      </div>
      {feedback(i)}
      {outdated && !locked && item.draft && (
        <details className="kb-history">
          <summary>Sources changed · View previous draft</summary>
          <p className="whitespace-pre-wrap">{item.draft}</p>
          <small>
            Review the new suggestion before reusing text. Editing it replaces
            this earlier copy.
          </small>
        </details>
      )}
      {!blocked && current && !locked && (
        <>
          <label htmlFor="sample">Portfolio example</label>
          <select
            id="sample"
            value={current.name}
            onChange={(e) => {
              const chosen = options.find((s) => s.name === e.target.value);
              if (chosen)
                update({ sample: chosen.name, draft: template(chosen) });
            }}
          >
            {options.map((s) => (
              <option key={s.name}>{s.name}</option>
            ))}
          </select>
          <small>
            Ranked {options.indexOf(current) + 1} of {options.length} ·{" "}
            {current.evidence.join(" · ")}. Switching samples replaces the
            draft. Check all facts before review.
          </small>
          <label htmlFor="pitch">
            {fit === "Strong fit" ? "Pitch draft" : "Clarification draft"}
          </label>
          <textarea
            id="pitch"
            spellCheck={false}
            maxLength={1200}
            value={draft}
            onChange={(e) =>
              update({ sample: current.name, draft: e.target.value })
            }
          />
          <div className="flex items-center gap-3 justify-between">
            <small>
              {draft.length}/1200
              {fact
                ? " · " +
                  fact.title +
                  " v" +
                  fact.version +
                  " · " +
                  fact.citation
                : ""}
            </small>
            <button
              className="disc-link"
              disabled={!custom}
              onClick={() => update({ draft: "", sample: "" })}
            >
              Restore template
            </button>
          </div>
          {!draft.trim() && <p>Enter a draft to submit it for review.</p>}
          {draft.length > 1200 && (
            <p>Shorten this draft to 1,200 characters.</p>
          )}
        </>
      )}
      {item.decision && (
        <p className="mt-4" role="status">
          <strong>{item.decision}</strong>
          {item.reason && " · " + item.reason} · Nothing sent
        </p>
      )}
      {locked && item.decision !== "Discarded" && (
        <>
          <h4>Submitted draft · {item.sample}</h4>
          <p className="whitespace-pre-wrap">{item.draft}</p>
        </>
      )}
      {discard ? (
        <div>
          <label htmlFor="reason">Discard reason</label>
          <select
            id="reason"
            value={reason}
            onChange={(e) => changeReason(e.target.value)}
          >
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <div className="actions flex flex-wrap gap-2">
            <button
              className="btn dark"
              onClick={() => {
                update({ decision: "Discarded", reason });
                confirm(false);
              }}
            >
              Confirm discard
            </button>
            <button className="btn" onClick={() => confirm(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="actions flex flex-wrap gap-2">
          {locked ? (
            item.decision === "Discarded" ? (
              <button
                className="btn"
                onClick={() => update({ decision: "", reason: "" })}
              >
                Reopen
              </button>
            ) : (
              <button className="btn dark" onClick={openQueue}>
                Open Approval Center
                <ChevronRight size={16} />
              </button>
            )
          ) : (
            <>
              {!blocked && current && (
                <button
                  className="btn dark"
                  disabled={!draft.trim() || draft.length > 1200}
                  onClick={() => submit(i, draft, current.name)}
                >
                  <Check size={17} />
                  Submit for review
                </button>
              )}
              <button className="btn" onClick={() => confirm(true)}>
                Discard
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
