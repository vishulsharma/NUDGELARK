"use client";
import { useCallback, useRef, useState } from "react";
import { Radar } from "lucide-react";
import { projects } from "../data";
import { Review } from "./review";
import { Sections } from "./sections";
import { report, groupKey, type Watch, type Rating } from "./insights";
import { Monitors, blank, monitorMatches } from "./monitors";
import { Overview, RatingForm, Snapshot, Validation } from "./overview";
import { Sales } from "./sales";
import { Intelligence } from "./intelligence";
import { Navigation, tabs } from "./navigation";
import { Approvals, Controls } from "./approvals";
import { opportunities } from "./opportunities";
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
import { Agents, CampaignBuilder } from "./automation";
import { LeadTable, type List } from "./leads-table";
import { blockedIds, isStale, pitchEvidence } from "./dependencies";
import { type Account, type Contact, type Deal } from "./model";
import { Funnel } from "./funnel";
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
  const [rawItems, setItems] = useState<LeadState[]>(() =>
    opportunities.map((l) => ({
      sourceId: l.sourceId,
      saved: false,
      decision: "",
      draft: "",
      sample: "",
      reason: "",
    })),
  );
  const [table, setTable] = useState(false),
    [lists, setLists] = useState<List[]>([]),
    [clock, setClock] = useState(0);
  const [accounts, setAccounts] = useState<Account[]>(() =>
      customerSeed.map((c) => ({
        id: c.company,
        company: c.company,
        industry: c.industry,
        optOut: c.optOut,
      })),
    ),
    [contacts, setContacts] = useState<Contact[]>(() =>
      customerSeed.map((c) => ({
        id: "contact-" + c.company,
        accountId: c.company,
        name: c.name,
        role: "Project contact",
        optOut: c.optOut,
      })),
    ),
    [deals, setDeals] = useState<Deal[]>(() =>
      customerSeed
        .filter((c) => c.stage >= 0)
        .map((c) => ({
          id: "deal-" + c.company,
          accountId: c.company,
          project: c.project,
          amount: c.amount,
          stage: c.stage,
          probability: [20, 50, 75][c.stage],
          closeDate: "",
          lostReason: "",
        })),
    ),
    [meetings, setMeetings] = useState<Meeting[]>([]);
  const [profile, setProfile] = useState(profileSeed),
    [facts, setFacts] = useState(factsSeed);
  const [samples, setSamples] = useState<Sample[]>(() =>
    projects.map((p, i) => ({
      ...p,
      id: "sample-" + i,
      version: 1,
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
  const [requests, queue] = useState<RequestItem[]>([]);
  const suppressed = blockedIds(accounts, contacts);
  for (const lead of opportunities)
    if (
      accounts.some(
        (a) =>
          a.id !== lead.sourceId &&
          a.company.trim().toLowerCase() === lead.company.toLowerCase(),
      )
    )
      suppressed.add(lead.sourceId);
  function stale(r: RequestItem) {
    return isStale(r, requests, profile, samples, facts, suppressed);
  }
  const items = rawItems.map((x, i) => {
    const pitch = requests.find((r) => r.kind === "Pitch" && r.id === i);
    return x.decision === "Approved" && pitch && stale(pitch)
      ? {
          ...x,
          decision: "Returned",
          reason:
            "Source changed or account restricted. Review before resubmitting.",
        }
      : x;
  });
  const summary = report(profile, samples, items, deals, ratings);
  const activeWatch = monitors[watch];
  const event = useCallback(
    (company: string, kind: TimelineEvent["kind"], text: string) => {
      const at = Date.now();
      setEvents((old) => [{ accountId: company, kind, text, at }, ...old]);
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
            {
              lead: i,
              leadId: opportunities[i].sourceId,
              profileVersion:
                profile.icps.find((p) => p.id === group)?.version ?? 1,
              group,
              accepted,
              reason,
            },
            ...old.filter((v) => v.lead !== i || v.group !== group),
          ]);
          event(
            opportunities[i].sourceId,
            "Feedback",
            accepted ? "Rated relevant" : "Not relevant · " + reason,
          );
        }}
      />
    );
  }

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
  const [focusId, setFocusId] = useState("");
  function go(next: number, target?: number | string) {
    if (next < 0 || !tabs[next]) return;
    if (next === 1) setTable(false);
    if (next === 1 && typeof target === "number") {
      select(target);
      const lead = opportunities[target];
      if (tab === 2)
        event(
          lead.sourceId,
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
    if (next !== 14) setFocusId("");
    advance((v) => v + 1);
    setTab(next);
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      heading.current?.focus({ preventScroll: true }),
    );
  }
  function changeSource() {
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
    ...accounts.map((c) => ({
      label: c.company,
      detail: "Companies",
      action: () => go(7, c.id),
    })),
    ...contacts.map((c) => ({
      label: c.name,
      detail:
        accounts.find((a) => a.id === c.accountId)?.company + " · Contacts",
      action: () => go(6, c.accountId),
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

  const eligible = requests.filter((r) => r.status !== "Approved" || !stale(r));
  function timeline(r: RequestItem, text: string) {
    if (r.kind === "Campaign")
      for (const key of r.parents) {
        const pitch = requests.find((p) => p.requestId === key);
        if (pitch) event(pitch.sourceId, r.kind, text);
      }
    else event(r.sourceId, r.kind, text);
  }
  function submit(
    kind: RequestItem["kind"],
    id: number,
    company: string,
    body: string,
    sample = "",
    audience?: string[],
  ) {
    const sourceId =
      kind === "Pitch"
        ? opportunities[id].sourceId
        : kind === "Reply"
          ? conversations[id].company
          : "sequence-" + JSON.stringify([...(audience ?? [])].sort());
    const prior = requests.filter(
      (r) => r.kind === kind && r.sourceId === sourceId,
    );
    const pitches = (audience ?? []).flatMap((name) =>
      eligible
        .filter(
          (r) =>
            r.kind === "Pitch" && r.company === name && r.status === "Approved",
        )
        .slice(0, 1),
    );
    if (
      kind === "Campaign" &&
      eligible.some(
        (r) =>
          r.kind === "Campaign" &&
          r.status !== "Returned" &&
          r.audience?.some((n) => audience?.includes(n)),
      )
    )
      return;
    const evidence =
      kind === "Pitch"
        ? pitchEvidence(
            opportunities[id],
            profile,
            samples.find((s) => s.name === sample),
            facts,
          )
        : {
            basis: sourceId,
            references:
              kind === "Reply"
                ? [company]
                : Array.from(new Set(pitches.flatMap((p) => p.references))),
          };
    const request: RequestItem = {
      ...evidence,
      requestId: crypto.randomUUID(),
      sourceId,
      parents: pitches.map((p) => p.requestId),
      audience,
      kind,
      id,
      company,
      body,
      sample,
      status: "Pending",
      version: prior.length + 1,
      reason: "",
    };
    if (
      !body.trim() ||
      stale(request) ||
      prior.some(
        (r) => r.status === "Pending" || (r.status === "Approved" && !stale(r)),
      )
    )
      return;
    if (kind === "Pitch") select(id);
    queue((old) => [request, ...old]);
    if (kind === "Pitch")
      setItems((old) =>
        old.map((x, i) =>
          i === id
            ? {
                ...x,
                basis: request.basis,
                decision: "Pending",
                draft: body,
                sample,
                reason: "",
              }
            : x,
        ),
      );
    timeline(request, "Submitted for review · revision " + request.version);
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

                decision: status,
                reason,
              }
            : x,
        ),
      );
      const lead = opportunities[r.id];
      if (!reason && !accounts.some((a) => a.id === lead.sourceId)) {
        setAccounts((old) => [
          ...old,
          {
            id: lead.sourceId,
            company: lead.company,
            industry: lead.industry,
            project: lead.title,
            amount: lead.amount,
            optOut: false,
          },
        ]);
        const contact = {
          id: crypto.randomUUID(),
          accountId: lead.sourceId,
          name: lead.contact || "Project contact",
          role: "Project contact",
          optOut: false,
        };
        setContacts((old) => [...old, contact]);
      }
    }
    timeline(r, status + " (simulation) · revision " + r.version);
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
      <button onClick={() => go(7)}>{accounts.length} companies</button>
      <button onClick={() => go(8)}>
        ₹{pipeline.toLocaleString("en-IN")} open
      </button>
      <button onClick={() => go(9)}>{meetings.length} meetings</button>
    </div>
  );
  const center = useRef<HTMLDialogElement>(null);
  const tasks = [
    ...requests
      .filter((r) => r.status === "Pending")
      .map((r) => ({
        label:
          (stale(r) ? "Return outdated " : "Review ") +
          r.kind.toLowerCase() +
          " · " +
          r.company,
        action: () => {
          setFocusId(r.requestId);
          go(14);
        },
      })),
    ...items.flatMap((x, i) =>
      x.decision === "Returned"
        ? [
            {
              label: "Revise pitch · " + opportunities[i].company,
              action: () => go(1, i),
            },
          ]
        : [],
    ),
    ...monitors.flatMap((w, i) =>
      w.fresh.length
        ? [
            {
              label: "Check signals · " + w.name + " (" + w.fresh.length + ")",
              action: () => {
                pickWatch(i);
                go(2);
              },
            },
          ]
        : [],
    ),
    ...conversations.flatMap((c, i) =>
      seen.includes(i)
        ? []
        : [{ label: "Read reply · " + c.company, action: () => go(5, i) }],
    ),
    ...summary.unrated.slice(0, 1).map((row) => ({
      label: "Rate lead · " + row.lead.company,
      action: () => go(1, row.i),
    })),
  ];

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
          notify={() => center.current?.showModal()}
          hasTasks={!!tasks.length}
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
              clock={clock}
              setClock={setClock}
              openLead={(i) => go(1, i)}
              report={summary}
              group={group}
              list={monitors}
              update={setMonitors}
              active={watch}
              pick={pickWatch}
              paused={paused}
            />
          )}
          {tab === 1 && (
            <div className="flow-tabs">
              {["Review view", "Table view"].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={table === !!i}
                  onClick={() => setTable(!!i)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {tab === 1 && table && (
            <LeadTable
              report={summary}
              items={items}
              setItems={setItems}
              open={(i) => go(1, i)}
              lists={lists}
              setLists={setLists}
            />
          )}
          {((tab === 1 && !table) || tab === 2) && (
            <Review
              key={visit + "-" + watch}
              feedback={feedback}
              signalFilter={
                activeWatch
                  ? monitorMatches(activeWatch, summary, clock)
                  : undefined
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
          <CampaignBuilder
            visible={tab === 4}
            blockedCompanies={opportunities
              .filter((l) => suppressed.has(l.sourceId))
              .map((l) => l.company)}
            requests={eligible}
            submit={(names, body) =>
              submit("Campaign", -1, names.join(", "), body, "", names)
            }
            open={() => go(14)}
          />
          <Agents
            visible={tab === 3}
            run={(name) => {
              if (!blocked) {
                setRuns((old) => [...old, name]);
                log(name + " · simulation");
              }
            }}
            runs={runs}
            blocked={blocked}
          />
          {tab === 10 && <Funnel requests={eligible} deals={deals} />}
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
            open={() => go(14)}
          />
          {tab >= 6 && tab <= 9 && (
            <Sales
              key={view}
              view={view}
              accounts={accounts}
              setAccounts={setAccounts}
              contacts={contacts}
              setContacts={setContacts}
              deals={deals}
              setDeals={setDeals}
              events={events}
              onEvent={event}
              meetings={meetings}
              setMeetings={setMeetings}
              accountId={company}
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
                setProfile((old) => {
                  const next = typeof v === "function" ? v(old) : v;
                  const changed =
                    old.activeICP !== next.activeICP ||
                    old.name !== next.name ||
                    old.services !== next.services ||
                    old.minimum !== next.minimum ||
                    old.tone !== next.tone ||
                    old.capacity !== next.capacity ||
                    old.availability !== next.availability;
                  return changed
                    ? { ...next, contextVersion: (old.contextVersion ?? 0) + 1 }
                    : next;
                });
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
              key={visit}
              focusId={focusId}
              requests={requests}
              decide={decide}
              paused={paused}
              stale={stale}
              visit={(r) =>
                r.kind === "Pitch"
                  ? r.status === "Approved"
                    ? go(7, r.sourceId)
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
        ref={center}
        className="reset-box task-center"
        aria-label="Notifications"
      >
        <div className="flex justify-between items-center">
          <h2>Tasks ({tasks.length})</h2>
          <button onClick={() => center.current?.close()}>Close</button>
        </div>
        {tasks.length === 0 && <p>All caught up</p>}
        {tasks.map((task, i) => (
          <button
            key={i}
            onClick={() => {
              center.current?.close();
              task.action();
            }}
          >
            {task.label} →
          </button>
        ))}
      </dialog>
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
