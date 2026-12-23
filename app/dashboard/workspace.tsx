"use client";
import { useCallback, useRef, useState } from "react";
import { Radar } from "lucide-react";
import { projects } from "../data";
import { Review } from "./review";
import { Sections } from "./sections";
import {
  report,
  groupKey,
  evaluate,
  type Watch,
  type Rating,
} from "./insights";
import { Monitors, blank } from "./monitors";
import { Overview, RatingForm, Snapshot, Validation } from "./overview";
import { Sales } from "./sales";
import { Intelligence } from "./intelligence";
import { Navigation, tabs } from "./navigation";
import { Approvals, CampaignBuilder, Controls } from "./approvals";
import { opportunities, assess } from "./opportunities";
import {
  customerSeed,
  profileSeed,
  factsSeed,
  conversations,
  type TimelineEvent,
  type Sample,
  type Meeting,
  type LeadState,
  type RequestItem,
} from "./model";
import "./workspace.css";
import "./flow.css";
import "./insights.css";

export default function Workspace() {
  const [epoch, reset] = useState(0);
  return (
    <Session
      key={epoch}
      reset={() => {
        reset(epoch + 1);
        window.scrollTo(0, 0);
      }}
    />
  );
}
function Session({ reset }: { reset: () => void }) {
  const [tab, setTab] = useState(0),
    [index, select] = useState(0),
    [inbox, setInbox] = useState(0);
  const [compact, toggle] = useState(false),
    [company, pick] = useState("");
  const [items, setItems] = useState<LeadState[]>(() =>
    opportunities.map(() => ({
      saved: false,
      decision: "",
      draft: "",
      sample: "",
      reason: "",
    })),
  );
  const [customers, setCustomers] = useState(customerSeed),
    [meetings, setMeetings] = useState<Meeting[]>([]);
  const [profile, setProfile] = useState(profileSeed),
    [facts, setFacts] = useState(factsSeed);
  const [samples, setSamples] = useState<Sample[]>(() =>
    projects.map((p, i) => ({
      ...p,
      service: i === 2 ? "Webflow" : "Shopify",
      verified: true,
      industry: i === 2 ? "Design" : "Retail",
      keywords: [
        "mobile, checkout",
        "collection, redesign",
        "portfolio, marketing",
      ][i],
      outcome: [
        "Simplified checkout on phones.",
        "Reworked collection navigation.",
        "Organized a searchable studio portfolio.",
      ][i],
    })),
  );
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [ratings, rate] = useState<Rating[]>([]);
  const [monitors, setMonitors] = useState<Watch[]>([
    {
      ...blank,
      name: "Store redesigns",
      query: "Shopify",
      kind: "Request",
      budget: 50000,
    },
  ]);
  const [watch, pickWatch] = useState(-1);
  const group = groupKey(profile);
  const summary = report(profile, samples, items, customers, ratings);
  const activeWatch = monitors[watch];
  const event = useCallback(
    (company: string, kind: TimelineEvent["kind"], text: string) => {
      const at = Date.now();
      setEvents((old) => [{ company, kind, text, at }, ...old]);
    },
    [],
  );
  function feedback(i: number) {
    return (
      <RatingForm
        key={i}
        vote={summary.votes.find((v) => v.lead === i)}
        record={(accepted, reason) => {
          select(i);
          rate((old) => [
            { lead: i, group, accepted, reason },
            ...old.filter((v) => v.lead !== i || v.group !== group),
          ]);
          event(
            opportunities[i].company,
            "Feedback",
            accepted ? "Rated relevant" : "Not relevant · " + reason,
          );
        }}
      />
    );
  }
  const [revision, bump] = useState(0),
    [requests, queue] = useState<RequestItem[]>([]);
  const [paused, pause] = useState(false),
    [limit, setLimit] = useState(100),
    [runs, setRuns] = useState<string[]>([]);
  const [activity, record] = useState<string[]>([]),
    [seen, mark] = useState<number[]>([]);
  const [visit, advance] = useState(0);
  const confirmation = useRef<HTMLDialogElement>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const [view, , description] = tabs[tab];
  const log = (message: string) => record((old) => [message, ...old]);
  function go(next: number, target?: number | string) {
    if (next < 0 || !tabs[next]) return;
    if (next === 1 && typeof target === "number") {
      select(target);
      const lead = opportunities[target];
      if (tab === 2)
        event(
          lead.company,
          "Signal",
          lead.signal + " reviewed · " + lead.sourceId,
        );
    }
    if (next === 5) {
      const i = typeof target === "number" ? target : inbox;
      setInbox(i);
      mark((old) => (old.includes(i) ? old : [...old, i]));
    }
    if (next >= 6 && next <= 9) pick(typeof target === "string" ? target : "");
    advance((v) => v + 1);
    setTab(next);
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      heading.current?.focus({ preventScroll: true }),
    );
  }
  function changeSource() {
    bump((v) => v + 1);
    setItems((old) =>
      old.map((x) =>
        x.decision === "Approved"
          ? {
              ...x,
              draft: "",
              sample: "",
              decision: "Returned",
              reason: "Business information changed. Check and resubmit.",
            }
          : x.decision === "Pending"
            ? x
            : { ...x, draft: "", sample: "" },
      ),
    );
    log(view + " updated");
  }
  const pending = requests.filter((r) => r.status === "Pending").length;
  const counts: Record<number, number> = {
    1: items.filter((i) => !i.decision || i.decision === "Returned").length,
    2: opportunities.length,
    5: conversations.length - seen.length,
    14: pending,
  };
  const results = [
    ...tabs.map(([label], i) => ({
      label,
      detail: "Module",
      action: () => go(i),
    })),
    ...customers.map((c) => ({
      label: c.company,
      detail: c.name + " · Companies",
      action: () => go(7, c.company),
    })),
    ...conversations.map((c, i) => ({
      label: c.name,
      detail: c.company + " · Inbox",
      action: () => go(5, i),
    })),
    ...samples.map((s) => ({
      label: s.name,
      detail: "Portfolio · " + s.service,
      action: () => go(12),
    })),
    ...facts.map((f) => ({
      label: f.title,
      detail: "Knowledge Base",
      action: () => go(13),
    })),
    ...opportunities.map((l, i) => ({
      label: l.company,
      detail: l.title + " · " + l.signal,
      action: () => go(1, i),
    })),
  ];
  function blockedCompany(name: string) {
    return customers.some((c) => c.company === name && c.optOut);
  }
  function stale(r: RequestItem) {
    if (blockedCompany(r.company)) return true;
    if (r.kind === "Reply")
      return !conversations[r.id]?.draft || r.revision !== revision;
    if (r.revision !== revision) return true;
    if (r.kind === "Campaign")
      return !requests.some(
        (x) =>
          x.company === r.company &&
          x.kind === "Pitch" &&
          x.status === "Approved" &&
          x.revision === revision,
      );
    const match = assess(opportunities[r.id], profile, samples);
    return match.blocked || !match.options.some((s) => s.name === r.sample);
  }
  function submit(
    kind: RequestItem["kind"],
    id: number,
    company: string,
    body: string,
    sample = "",
  ) {
    const prior = requests.filter((r) => r.kind === kind && r.id === id);
    const request: RequestItem = {
      kind,
      id,
      company,
      body,
      sample,
      status: "Pending",
      version: prior.length + 1,
      reason: "",
      revision,
    };
    if (
      !body.trim() ||
      stale(request) ||
      prior.some(
        (r) =>
          r.status === "Pending" ||
          (r.status === "Approved" && r.revision === revision),
      )
    )
      return;
    if (kind === "Pitch") select(id);
    queue((old) => [request, ...old]);
    if (kind === "Pitch")
      setItems((old) =>
        old.map((x, i) =>
          i === id
            ? { ...x, decision: "Pending", draft: body, sample, reason: "" }
            : x,
        ),
      );
    event(company, kind, "Submitted for review · revision " + request.version);
    log(kind + " submitted · revision " + request.version);
    go(14);
  }
  function decide(r: RequestItem, reason = "") {
    if (
      r.status !== "Pending" ||
      !requests.includes(r) ||
      (!reason && (paused || stale(r)))
    )
      return;
    const status = reason ? "Returned" : "Approved";
    queue((old) =>
      old.map((item) => (item === r ? { ...item, status, reason } : item)),
    );
    if (r.kind === "Pitch") {
      setItems((old) =>
        old.map((x, i) =>
          i === r.id
            ? {
                ...x,
                ...(stale(r) ? { draft: "", sample: "" } : {}),
                decision: status,
                reason,
              }
            : x,
        ),
      );
      const lead = opportunities[r.id];
      if (!reason)
        setCustomers((old) =>
          old.some((c) => c.company === lead.company)
            ? old
            : [
                ...old,
                {
                  company: lead.company,
                  name: lead.contact || "Project contact",
                  industry: lead.industry,
                  project: lead.title,
                  amount: lead.amount,
                  stage: -1,
                  optOut: false,
                },
              ],
        );
    }
    event(r.company, r.kind, status + " (simulation) · revision " + r.version);
    log(r.kind + " · " + status + " (simulation) · revision " + r.version);
  }
  const blocked = paused
    ? "Simulations paused in Settings."
    : runs.length >= limit
      ? "Demo allowance reached. Check Settings."
      : "";
  const pipeline = summary.pipeline;
  const current = (
    <div className="live-strip">
      <b>This session</b>
      <button onClick={() => go(1)}>
        {items.filter((x) => x.saved).length} saved
      </button>
      <button onClick={() => go(14)}>{pending} pending</button>
      <button onClick={() => go(7)}>{customers.length} companies</button>
      <button onClick={() => go(8)}>
        ₹{pipeline.toLocaleString("en-IN")} open
      </button>
      <button onClick={() => go(9)}>{meetings.length} meetings</button>
    </div>
  );
  const collapse = () => toggle(!compact);
  return (
    <div className={"workspace" + (compact ? " compact" : "")}>
      <div className="content">
        <Navigation
          tab={tab}
          go={go}
          name={profile.name}
          counts={counts}
          spent={runs.length}
          limit={limit}
          compact={compact}
          toggle={collapse}
          confirm={() => confirmation.current?.showModal()}
          results={results}
        />
        <main className="work-main">
          <div className="view-title">
            <h1 ref={heading} tabIndex={-1}>
              {view}
            </h1>
            <p>{description}</p>
            {tab === 0 && (
              <button className="primary" onClick={() => go(1)}>
                <Radar size={17} /> Discover leads
              </button>
            )}
          </div>
          {paused && (
            <p className="pause-info">
              Agent simulations and approvals are paused in Settings.
            </p>
          )}
          {(tab === 0 || tab === 10) && (
            <>
              {current}
              <Snapshot report={summary} go={go} />
            </>
          )}
          {tab === 0 && <Overview report={summary} go={go} />}
          {tab === 2 && (
            <Monitors
              report={summary}
              group={group}
              list={monitors}
              update={setMonitors}
              active={watch}
              pick={pickWatch}
              paused={paused}
            />
          )}
          {(tab === 1 || tab === 2) && (
            <Review
              key={visit + "-" + watch}
              feedback={feedback}
              signalFilter={
                activeWatch ? evaluate(activeWatch, summary) : undefined
              }
              view={view}
              profile={profile}
              samples={samples}
              facts={facts}
              items={items}
              setItems={setItems}
              index={index}
              select={select}
              openLead={(i) => go(1, i)}
              submit={(i, body, sample) =>
                submit("Pitch", i, opportunities[i].company, body, sample)
              }
              openQueue={() => go(14)}
            />
          )}
          {tab === 4 && (
            <CampaignBuilder
              customers={customers}
              requests={requests.filter(
                (r) => r.revision === revision || r.status === "Pending",
              )}
              submit={(c, b) =>
                submit(
                  "Campaign",
                  opportunities.findIndex((o) => o.company === c),
                  c,
                  b,
                )
              }
              open={() => go(14)}
            />
          )}
          {tab === 10 && (
            <>
              <Validation report={summary} go={go} />
              <div className="flow-tabs">
                {["Pending", "Approved", "Discarded", "Returned"].map((s) => (
                  <span key={s}>
                    {s} pitches · {items.filter((i) => i.decision === s).length}
                  </span>
                ))}
              </div>
            </>
          )}
          <Sections
            view={view}
            index={inbox}
            onInboxChange={(i) => go(5, i)}
            requests={requests}
            submitReply={(b) =>
              submit("Reply", inbox, conversations[inbox].company, b)
            }
            run={(name) => {
              if (!blocked) {
                setRuns((old) => [...old, name]);
                log(name + " · simulation");
              }
            }}
            runs={runs}
            blocked={blocked}
            open={() => go(14)}
          />
          {tab >= 6 && tab <= 9 && (
            <Sales
              key={view}
              view={view}
              customers={customers}
              setCustomers={setCustomers}
              events={events}
              onEvent={event}
              meetings={meetings}
              setMeetings={setMeetings}
              company={company}
              go={(v, c) =>
                go(
                  tabs.findIndex((t) => t[0] === v),
                  c,
                )
              }
            />
          )}
          {tab >= 11 && tab <= 13 && (
            <Intelligence
              key={view}
              view={view}
              profile={profile}
              facts={facts}
              samples={samples}
              setProfile={(v) => {
                setProfile(v);
                changeSource();
              }}
              setSamples={(v) => {
                setSamples(v);
                changeSource();
              }}
              setFacts={(v) => {
                setFacts(v);
                changeSource();
              }}
            />
          )}
          {tab === 14 && (
            <Approvals
              requests={requests}
              decide={decide}
              paused={paused}
              stale={stale}
              visit={(r) =>
                r.kind === "Pitch"
                  ? r.status === "Approved"
                    ? go(7, r.company)
                    : go(1, r.id)
                  : r.kind === "Reply"
                    ? go(5, r.id)
                    : go(4)
              }
            />
          )}
          {tab === 16 && (
            <Controls
              paused={paused}
              toggle={() => {
                pause(!paused);
                log(paused ? "Simulations resumed" : "Simulations paused");
              }}
              limit={limit}
              setLimit={setLimit}
              spent={runs.length}
              activity={activity}
              compact={compact}
              collapse={collapse}
            />
          )}
          <footer className="demo-note">
            Fictional workspace · No connected accounts or delivery · Refresh
            clears changes
          </footer>
        </main>
      </div>
      <dialog
        className="reset-box"
        ref={confirmation}
        aria-label="Reset workspace"
      >
        <h2>Reset workspace?</h2>
        <p>
          All local edits, decisions, meetings and activity will be cleared.
        </p>
        <div className="flex justify-end gap-4 mt-6">
          <button onClick={() => confirmation.current?.close()}>Cancel</button>
          <button className="primary" onClick={reset}>
            Reset demo
          </button>
        </div>
      </dialog>
    </div>
  );
}
