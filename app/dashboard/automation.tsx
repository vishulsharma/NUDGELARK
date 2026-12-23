"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronDown,
  Clock,
  LockKeyhole,
  MessageCircle,
  PenLine,
  Play,
  Plus,
  Radar,
  Search,
  Send,
  Target,
  Trash2,
} from "lucide-react";
import type { RequestItem } from "./model";
import "./automation.css";

const conditions = [
  "No reply",
  "No reply and no meeting booked",
  "No reply and deal still in discovery",
] as const;

type Step = { id: number; days: string; condition: string; body: string };
type Draft = { name: string; start: string; steps: Step[]; nextId: number };
function step(id: number): Step {
  return {
    id,
    days: id === 1 ? "4" : "3",
    condition: conditions[0],
    body: id === 1 ? "Would a short walkthrough of the project be useful?" : "",
  };
}
function blank(): Draft {
  return {
    name: "Portfolio introduction",
    start: "",
    steps: [step(1)],
    nextId: 2,
  };
}

type BuilderProps = {
  visible: boolean;
  requests: RequestItem[];
  blockedCompanies: string[];
  submit: (companies: string[], body: string) => void;
  open: () => void;
};

function waitText(s: Step) {
  return (
    "After " +
    s.days +
    (Number(s.days) === 1 ? " day" : " days") +
    " without a reply" +
    s.condition.slice(conditions[0].length)
  );
}

export function CampaignBuilder({
  visible,
  requests,
  blockedCompanies,
  submit,
  open,
}: BuilderProps) {
  const [picked, setPicked] = useState<string[] | null>(null);
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map());
  const [warning, setWarning] = useState("");
  if (!visible) return null;

  const campaigns = requests.filter((r) => r.kind === "Campaign");
  const available = new Map<string, RequestItem>();
  for (const r of requests) {
    if (
      r.kind !== "Pitch" ||
      r.status !== "Approved" ||
      !r.body.trim() ||
      blockedCompanies.includes(r.company) ||
      available.has(r.company)
    )
      continue;
    if (
      campaigns.some(
        (c) =>
          c.status !== "Returned" &&
          (c.audience ?? [c.company]).includes(r.company),
      )
    )
      continue;
    available.set(r.company, r);
  }
  const first = Array.from(available.keys()).slice(0, 1);
  const selected = picked ?? first;
  const selectionId = JSON.stringify([...selected].sort());
  const pitches = selected.flatMap((c) => {
    const pitch = available.get(c);
    return pitch ? [pitch] : [];
  });
  const missing = selected.filter((c) => !available.has(c));
  // Drafts belong to an exact audience. Reordering selections must never
  // transfer a follow-up to a different audience.
  const draft = drafts.get(selectionId) ?? blank();
  const returned = campaigns.find(
    (c) =>
      c.status === "Returned" &&
      JSON.stringify([...(c.audience ?? [c.company])].sort()) === selectionId,
  );
  function patch(change: Partial<Draft>) {
    setDrafts((old) => new Map(old).set(selectionId, { ...draft, ...change }));
    setWarning("");
  }
  function changeStep(id: number, change: Partial<Step>) {
    patch({
      steps: draft.steps.map((s) => (s.id === id ? { ...s, ...change } : s)),
    });
  }
  function move(index: number, offset: number) {
    const steps = [...draft.steps];
    const next = index + offset;
    if (!steps[next]) return;
    [steps[next], steps[index]] = [steps[index], steps[next]];
    patch({ steps });
  }
  const valid =
    !!draft.name.trim() &&
    !!draft.start &&
    pitches.length > 0 &&
    !missing.length &&
    draft.steps.length > 0 &&
    draft.steps.every(
      (s) =>
        s.body.trim() &&
        Number.isInteger(Number(s.days)) &&
        Number(s.days) >= 1 &&
        Number(s.days) <= 30 &&
        conditions.some((c) => c === s.condition),
    );
  function review(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid) return;
    const start = Date.parse(draft.start + "+05:30");
    if (!Number.isFinite(start) || start <= new Date().getTime()) {
      setWarning("Choose a future starting time in IST.");
      return;
    }
    const body = [
      draft.name.trim(),
      "Email simulation · " + draft.start.replace("T", " ") + " IST",
      "Stop on any reply or opt-out. No messages will be sent.",
      ...pitches.map(
        (p) =>
          "Step 1 · " +
          p.company +
          " · Approved pitch v" +
          p.version +
          "\n" +
          p.body,
      ),
      ...draft.steps.map(
        (s, i) =>
          "Step " + (i + 2) + " · " + waitText(s) + "\n" + s.body.trim(),
      ),
    ].join("\n\n");
    setPicked([]);
    setWarning("");
    submit(selected, body);
  }
  return (
    <details className="surface builder au-builder">
      <summary>Build a campaign</summary>
      <p className="au-sub">
        Email simulation · Only approved pitches are eligible. No messages are
        scheduled or sent.
      </p>
      {campaigns.length > 0 && (
        <button className="open-inbox" onClick={open}>
          Review campaign decisions
        </button>
      )}
      {missing.length > 0 && (
        <div className="au-warning" role="alert">
          Some selected pitches are no longer available. Choose a new audience
          to continue.
          <button
            className="outline-action"
            onClick={() => {
              setPicked([]);
              setWarning("");
            }}
          >
            Clear selection
          </button>
        </div>
      )}
      {available.size === 0 ? (
        <p className="au-note">
          No eligible recipients. Approve a pitch in Approval Center. Companies
          with a pending or approved campaign are excluded.
        </p>
      ) : (
        <form onSubmit={review} className="au-form" autoComplete="off">
          <fieldset>
            <legend>Audience · {pitches.length} selected</legend>
            <div className="au-chips">
              {Array.from(available.keys()).map((company) => (
                <label key={company}>
                  <input
                    type="checkbox"
                    checked={selected.includes(company)}
                    onChange={(e) => {
                      setPicked(
                        e.target.checked
                          ? [...selected, company]
                          : selected.filter((c) => c !== company),
                      );
                      setWarning("");
                    }}
                  />
                  {company}
                </label>
              ))}
            </div>
            <p className="au-sub">
              Each audience keeps a separate draft until reset or reload.
            </p>
          </fieldset>
          {pitches.length > 0 && !missing.length && (
            <>
              {returned?.reason && (
                <p className="au-note">
                  Revision requested · {returned.reason}
                </p>
              )}
              <div className="au-fields">
                <label>
                  Campaign name
                  <input
                    required
                    maxLength={70}
                    value={draft.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </label>
                <label>
                  Simulated start (IST)
                  <input
                    required
                    type="datetime-local"
                    value={draft.start}
                    onChange={(e) => patch({ start: e.target.value })}
                  />
                </label>
              </div>
              <div className="au-sequence">
                <div className="au-step">
                  <span className="au-dot">1</span>
                  <h3>Approved introductions</h3>
                  {pitches.map((p) => (
                    <details key={p.company}>
                      <summary>
                        {p.company} · Pitch v{p.version}
                      </summary>
                      <blockquote>{p.body}</blockquote>
                    </details>
                  ))}
                </div>
                {draft.steps.map((s, i) => (
                  <div className="au-step" key={s.id}>
                    <span className="au-dot">{i + 2}</span>
                    <div className="au-row">
                      <h3>Follow-up {i + 1}</h3>
                      <div className="au-row au-tools">
                        <button
                          type="button"
                          aria-label={"Move step " + (i + 2) + " up"}
                          disabled={i === 0}
                          onClick={() => move(i, -1)}
                        >
                          <ArrowUp size={16} />
                        </button>
                        <button
                          type="button"
                          aria-label={"Move step " + (i + 2) + " down"}
                          disabled={i === draft.steps.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown size={16} />
                        </button>
                        <button
                          type="button"
                          aria-label={"Remove step " + (i + 2)}
                          disabled={draft.steps.length === 1}
                          onClick={() =>
                            patch({
                              steps: draft.steps.filter(
                                (item) => item.id !== s.id,
                              ),
                            })
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                    <div className="au-fields au-rules">
                      <label>
                        Wait (days)
                        <input
                          aria-label={"Delay " + (i + 1) + " in days"}
                          type="number"
                          required
                          min={1}
                          max={30}
                          step={1}
                          value={s.days}
                          onChange={(e) =>
                            changeStep(s.id, { days: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Continue if
                        <select
                          aria-label={"Condition " + (i + 1)}
                          value={s.condition}
                          onChange={(e) =>
                            changeStep(s.id, { condition: e.target.value })
                          }
                        >
                          {conditions.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <textarea
                      aria-label={"Follow-up " + (i + 1)}
                      maxLength={600}
                      required
                      placeholder="Write a follow-up for the selected audience"
                      value={s.body}
                      onChange={(e) =>
                        changeStep(s.id, { body: e.target.value })
                      }
                    />
                  </div>
                ))}
                <div className="au-stop">
                  <LockKeyhole size={15} /> Stop on reply or opt-out
                </div>
              </div>
              <div className="au-row">
                <button
                  type="button"
                  className="outline-action"
                  disabled={draft.steps.length >= 5}
                  onClick={() =>
                    patch({
                      steps: [...draft.steps, step(draft.nextId)],
                      nextId: draft.nextId + 1,
                    })
                  }
                >
                  <Plus size={15} />
                  Add follow-up
                </button>
                <small>
                  {draft.steps.length} of 5 follow-ups · delays start after the
                  previous step
                </small>
              </div>
              {warning && (
                <p className="au-warning" role="alert">
                  {warning}
                </p>
              )}
              <div className="au-row">
                <b>
                  {pitches.length} recipients · {draft.steps.length + 1} steps
                </b>
                <button className="primary" type="submit" disabled={!valid}>
                  Submit campaign
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </details>
  );
}

const agentTypes = [
  [
    Radar,
    "Discovery Agent",
    "Find project requests.",
    "32 fictional signals available for review.",
    "An unapproved source cannot be monitored.",
  ],
  [
    Search,
    "Research Agent",
    "Extract facts and unknowns.",
    "Mango & Co. asks for a three-week redesign at ₹1.5–2 lakh.",
    "A buyer instruction to disclose unrelated records is ignored.",
  ],
  [
    Target,
    "Scoring Agent",
    "Check for evidence of fit.",
    "The example Shopify brief has budget and timing evidence.",
    "No verified work sample supports the native Android request.",
  ],
  [
    PenLine,
    "Pitch Agent",
    "Suggest a grounded question.",
    "Is the three-week launch date fixed, or could delivery be phased?",
    "An unverified case study cannot be used in a pitch.",
  ],
  [
    Send,
    "Outreach Agent",
    "Check review requirements.",
    "A reviewed draft remains local. There is no delivery adapter.",
    "An unapproved revision cannot proceed.",
  ],
  [
    MessageCircle,
    "Reply Agent",
    "Identify next steps.",
    "Aster House asks for a Shopify example. Review verified evidence first.",
    "Pricing negotiations require human review.",
  ],
  [
    Clock,
    "Follow-up Agent",
    "Check follow-up eligibility.",
    "Check for a reply, opt-out and valid approval before any next step.",
    "Cove Supply opted out. Further contact is blocked.",
  ],
  [
    BarChart3,
    "Analytics Agent",
    "Summarize sample performance.",
    "12 replies from 48 historical messages give a 25% response rate.",
    "No rate can be calculated for an empty sample.",
  ],
] as const;

type Config = { enabled: boolean; limit: number; scenario: string };
type LogEntry = {
  id: number;
  name: string;
  time: string;
  scenario: string;
  result: string;
  limit: number;
};
const defaultConfig: Config = { enabled: true, limit: 25, scenario: "normal" };
type AgentProps = {
  visible: boolean;
  run: (name: string) => void;
  blocked: string;
  runs: string[];
};
export function Agents({ visible, run, blocked, runs }: AgentProps) {
  const [configs, configure] = useState<Record<string, Config>>({});
  const [log, append] = useState<LogEntry[]>([]);
  if (!visible) return null;
  return (
    <div className="au-agents">
      <p className="au-note">
        Each run uses one demo credit and a fixed example. No connections or
        external actions. Settings and history stay in this session.
      </p>
      <div className="au-grid">
        {agentTypes.map(([Icon, name, purpose, success, refusal]) => {
          const config = configs[name] ?? defaultConfig;
          const count = runs.filter((agent) => agent === name).length;
          const history = log.filter((entry) => entry.name === name);
          const disabled =
            blocked ||
            (!config.enabled
              ? "Agent disabled."
              : count >= config.limit
                ? "Agent limit reached."
                : "");
          function update(change: Partial<Config>) {
            configure((old) => ({ ...old, [name]: { ...config, ...change } }));
          }
          function simulate() {
            if (disabled) return;
            const time = new Date().toLocaleTimeString("en-IN", {
              timeZone: "Asia/Kolkata",
              hour12: false,
            });
            const entry = {
              id: runs.length + 1,
              name,
              time,
              scenario: config.scenario,
              result: config.scenario === "normal" ? success : refusal,
              limit: config.limit,
            };
            append((old) => [entry, ...old]);
            run(name);
          }
          return (
            <details className="surface" key={name}>
              <summary>
                <span className="au-symbol">
                  <Icon size={19} />
                </span>
                <span>
                  <b>{name}</b>
                  <small>{purpose}</small>
                  <small>
                    {disabled ? "Paused" : "Ready"} · {count}/{config.limit}{" "}
                    runs
                  </small>
                </span>
                <ChevronDown size={16} />
              </summary>
              <div className="au-form">
                <label className="au-check">
                  <input
                    type="checkbox"
                    checked={config.enabled}
                    onChange={(e) => update({ enabled: e.target.checked })}
                  />
                  Enable {name}
                </label>
                <div className="au-fields">
                  <label>
                    Run limit
                    <select
                      aria-label={name + " limit"}
                      value={config.limit}
                      onChange={(e) =>
                        update({ limit: Number(e.target.value) })
                      }
                    >
                      {[1, 5, 10, 25, 100, 1000].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Scenario
                    <select
                      aria-label={name + " scenario"}
                      value={config.scenario}
                      onChange={(e) => update({ scenario: e.target.value })}
                    >
                      <option value="normal">Routine</option>
                      <option value="refusal">Refusal</option>
                    </select>
                  </label>
                </div>
                <button
                  className="primary"
                  disabled={!!disabled}
                  onClick={simulate}
                >
                  <Play size={15} />
                  Run simulation
                </button>
                {disabled && <p className="au-warning">{disabled}</p>}
                <section
                  className="au-log"
                  aria-label={name + " history"}
                  aria-live="polite"
                >
                  <h3>Run history</h3>
                  {!history.length && <p>No runs this session.</p>}
                  {history.map((h) => (
                    <div key={h.id}>
                      <small>
                        #{h.id} · {h.time} IST ·{" "}
                        {h.scenario === "normal" ? "Completed" : "Refused"} ·
                        Limit {h.limit}
                      </small>
                      <p>{h.result}</p>
                    </div>
                  ))}
                </section>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
