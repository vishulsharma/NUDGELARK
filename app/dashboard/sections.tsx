"use client";

import { campaigns, campaignMetrics } from "./insights";
import { useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  ChevronDown,
  Clock,
  Globe,
  LockKeyhole,
  Mail,
  MessageCircle,
  PenLine,
  Radar,
  Search,
  Send,
  ShieldCheck,
  Target,
  Users,
} from "lucide-react";
import { conversations, type RequestItem } from "./model";
import "./sections.css";
const agents = [
  [
    Radar,
    "Discovery Agent",
    "Find project requests.",
    "The sample set contains 32 buying signals, including a Shopify redesign.",
  ],
  [
    Search,
    "Research Agent",
    "Extract details from briefs.",
    "Mango & Co. shared a three-week target and a budget of ₹1.5–2 lakh.",
  ],
  [
    Target,
    "Scoring Agent",
    "Check for relevant experience.",
    "The Shopify brief matches Studio North’s work for Onda Coffee. Availability is unknown.",
  ],
  [
    PenLine,
    "Pitch Agent",
    "Prepare a tailored introduction.",
    "Is the three-week launch date fixed, or is there room to phase the rollout?",
  ],
  [
    Send,
    "Outreach Agent",
    "Check delivery permissions.",
    "Delivery is blocked. The demo has no sender, credentials or delivery permissions.",
  ],
  [
    MessageCircle,
    "Reply Agent",
    "Identify the next step.",
    "Aster House wants a Shopify example. Review Onda Coffee before replying.",
  ],
  [
    Clock,
    "Follow-up Agent",
    "Check for replies and opt-outs.",
    "Cove Supply opted out. All future contact is blocked in this example.",
  ],
  [
    BarChart3,
    "Analytics Agent",
    "Summarize campaign results.",
    "12 replies from 48 sample messages give a 25% response rate.",
  ],
] as const;

const integrations = [
  [
    Mail,
    "Outlook",
    "Mail and calendars",
    "Require scoped mailbox access and separate consent for calendar actions.",
  ],
  [
    Mail,
    "Gmail",
    "Email and replies",
    "Review which mailbox and threads the workspace may read. Sending requires separate authorization.",
  ],
  [
    CalendarDays,
    "Calendar",
    "Meeting availability",
    "Start with free and busy times only. Creating a meeting requires a separate decision.",
  ],
  [
    Users,
    "LinkedIn",
    "Lead research",
    "Confirm permitted access before importing profiles. Keep outreach under human review.",
  ],
  [
    Globe,
    "Company websites",
    "Public project briefs",
    "Check use rights, allowed pages and retention limits before collecting a brief.",
  ],
  [
    MessageCircle,
    "WhatsApp Business",
    "Customer conversations",
    "Verify the business account, recipient opt-in and opt-out handling before messaging.",
  ],
  [
    ArrowUpRight,
    "X",
    "Buying signals",
    "Check source permissions before monitoring posts. Do not automate unsolicited messages.",
  ],
] as const;

function Catalog({
  agentsView,
  run,
  blocked,
  runs,
}: {
  agentsView: boolean;
  run: (name: string) => void;
  blocked: string;
  runs: string[];
}) {
  const cards = agentsView ? agents : integrations;
  return (
    <>
      <p>
        {agentsView
          ? "Explore preset examples of each agent’s work. No model runs in this demo."
          : "Review access requirements. Connections are disabled in this demo."}
      </p>
      <div className="ns-grid">
        {cards.map(([Icon, title, description, example]) => (
          <details key={title} className="ns-panel">
            <summary>
              <span className="ns-icon">
                <Icon size={20} />
              </span>
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <ChevronDown size={17} />
            </summary>
            <div className="ns-detail">
              {agentsView ? (
                <>
                  <p>
                    Read-only example · {runs.filter((t) => t === title).length}{" "}
                    simulated runs
                  </p>
                  <button
                    className="outline-action"
                    disabled={!!blocked}
                    onClick={() => run(title)}
                  >
                    Run simulation
                  </button>
                  {blocked && <p>{blocked}</p>}
                  {runs.includes(title) && <p role="status">{example}</p>}
                </>
              ) : (
                <>
                  <b>Before connecting</b>
                  <p>{example}</p>
                </>
              )}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}

function Results({ analytics }: { analytics: boolean }) {
  const [filter, setFilter] = useState("");
  const records = campaigns.filter((c) => !filter || c.label === filter);
  const counts = campaignMetrics(records);
  const bars = [
    ["Messages sent", counts.sent],
    ["Responses", counts.replies],
    ["Meetings booked", counts.meetings],
  ] as const;
  return (
    <>
      <div className="ns-row">
        <p>Sample campaign history · No messages sent by this demo</p>
        <select
          aria-label="Campaign"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">All campaigns</option>
          {campaigns.map((c) => (
            <option key={c.label}>{c.label}</option>
          ))}
        </select>
      </div>
      {analytics ? (
        <div className="ns-panel">
          <div className="ns-row">
            <h2>Response rate</h2>
            <span className="ns-number">
              {Math.round((counts.replies / counts.sent) * 100)}%
            </span>
          </div>
          {bars.map(([label, value]) => (
            <div key={label} className="ns-stat">
              <div className="ns-row">
                <span>{label}</span>
                <b>{value}</b>
              </div>
              <div className="ns-track">
                <div style={{ width: (100 * value) / counts.sent + "%" }} />
              </div>
            </div>
          ))}
          <p className="ns-detail">
            Of {counts.sent} messages, {counts.replies} received replies and{" "}
            {counts.meetings} led to meetings.
          </p>
        </div>
      ) : (
        records.map((c) => (
          <div key={c.label} className="ns-panel">
            <div className="ns-row">
              <h2>{c.label}</h2>
              <span className="ns-badge">Completed</span>
            </div>
            <p>{c.description}</p>
            <div className="ns-row ns-detail">
              <span>
                Sent <b>{c.sent}</b>
              </span>
              <span>
                Replies <b>{c.replies}</b>
              </span>
              <span>
                Meetings <b>{c.meetings}</b>
              </span>
              <span>
                Response rate <b>{Math.round((c.replies / c.sent) * 100)}%</b>
              </span>
            </div>
          </div>
        ))
      )}
    </>
  );
}

type Props = {
  view: string;
  index: number;
  onInboxChange: (i: number) => void;
  requests: RequestItem[];
  submitReply: (body: string) => void;
  run: (name: string) => void;
  blocked: string;
  runs: string[];
  open: () => void;
};
export function Sections({
  view,
  index,
  onInboxChange,
  requests,
  submitReply,
  run,
  blocked,
  runs,
  open,
}: Props) {
  const [drafts, setDrafts] = useState(() =>
    conversations.map((c) => c.draft ?? ""),
  );
  const current = conversations[index];
  const request = requests.find((r) => r.kind === "Reply" && r.id === index);
  const locked = !!request && request.status !== "Returned";
  if (view === "AI Agents" || view === "Integrations") {
    return (
      <div className="ns">
        <Catalog
          run={run}
          runs={runs}
          blocked={blocked}
          agentsView={view === "AI Agents"}
        />
      </div>
    );
  }
  if (view === "Analytics" || view === "Campaigns") {
    return (
      <div className="ns">
        <Results key={view} analytics={view === "Analytics"} />
      </div>
    );
  }
  if (view === "Unified Inbox")
    return (
      <div className="ns">
        <p>Fictional conversations · Follow-ups paused on reply</p>
        <div className="ns-inbox">
          <div className="ns-list">
            {conversations.map((c, i) => (
              <button
                type="button"
                key={c.company}
                aria-pressed={index === i}
                onClick={() => onInboxChange(i)}
              >
                <span className="ns-row">
                  <strong>{c.company}</strong>
                  <small>{c.time}</small>
                </span>
                <small>{c.message}</small>
              </button>
            ))}
          </div>
          <div className="ns-panel">
            <h2>{current.name}</h2>
            <p>{current.company}</p>
            <blockquote>{current.message}</blockquote>
            {current.draft === null ? (
              <p className="ns-lock">
                <LockKeyhole size={17} /> Opted out · Replies and follow-ups
                blocked
              </p>
            ) : (
              <>
                <label htmlFor="ns-reply">
                  <b>Reply draft</b>
                </label>
                <textarea
                  readOnly={locked}
                  id="ns-reply"
                  spellCheck={false}
                  maxLength={1200}
                  value={drafts[index]}
                  onChange={(e) =>
                    setDrafts(
                      drafts.map((d, i) => (i === index ? e.target.value : d)),
                    )
                  }
                />
                {request?.reason && <p>Feedback · {request.reason}</p>}
                {locked ? (
                  <button className="outline-action" onClick={open}>
                    {request.status} · Open Approval Center
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={!drafts[index].trim()}
                    onClick={() => submitReply(drafts[index])}
                  >
                    Submit reply
                  </button>
                )}
                <small className="ns-lock">
                  <ShieldCheck size={16} /> Demo only · Edits stay in this tab.
                  Nothing is sent.
                </small>
              </>
            )}
          </div>
        </div>
      </div>
    );
  return null;
}
