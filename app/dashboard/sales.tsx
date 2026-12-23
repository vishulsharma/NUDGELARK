"use client";

import {
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type FormEvent,
} from "react";
import {
  ArrowUpRight,
  Building2,
  CalendarPlus,
  ChevronRight,
  Clock3,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  conversations,
  customerSeed,
  type Customer,
  type Meeting,
  type TimelineEvent,
} from "./model";
import "./sales.css";

type Props = {
  view: string;
  customers: Customer[];
  setCustomers: Dispatch<SetStateAction<Customer[]>>;
  meetings: Meeting[];
  setMeetings: Dispatch<SetStateAction<Meeting[]>>;
  company: string;
  go: (view: string, company: string) => void;
  events: TimelineEvent[];
  onEvent: (company: string, kind: TimelineEvent["kind"], text: string) => void;
};
type Editor = {
  company: string;
  mode: "deal" | "meeting" | "cancel";
  original?: Meeting;
  suggested: string;
};

const stages = ["Discovery", "Proposal", "Negotiation", "Won", "Lost"];
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const total = (rows: Customer[]) =>
  rupees.format(rows.reduce((sum, row) => sum + row.amount, 0));
const minute = 60_000;
const ist = (epoch: number) =>
  new Date(epoch + 330 * minute).toISOString().slice(0, 16);
const timeOf = (date: string) => Date.parse(date + "+05:30");
const displayDate = (date: string) =>
  new Date(timeOf(date)).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
function nextSlot(meetings: Meeting[]) {
  const tomorrow = ist(Date.now() + 24 * 60 * minute).slice(0, 10);
  let start = timeOf(tomorrow + "T10:00");
  while (meetings.some((m) => Math.abs(timeOf(m.date) - start) < 30 * minute))
    start += 30 * minute;
  return ist(start);
}

export function Sales(props: Props) {
  const { view, company, customers, go, meetings, setMeetings, setCustomers } =
    props;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const controls = useRef(new Map<string, HTMLSelectElement>());
  const editable = customers.filter((c) => !c.optOut);
  const options =
    editor?.mode === "deal" ? editable.filter((c) => c.stage === -1) : editable;
  const active = customers.find((c) => c.company === company);
  const ordered = meetings.slice().sort((a, b) => a.date.localeCompare(b.date));
  const selected = active && !active.optOut ? active : editable[0];
  function open(mode: Editor["mode"], account?: Customer, original?: Meeting) {
    if (account?.optOut || !account) return;
    setError("");
    setEditor({
      mode,
      company: account.company,
      original,
      suggested: original?.date ?? nextSlot(meetings),
    });
    dialog.current?.showModal();
  }
  function change(customer: Customer, stage: number, amount = customer.amount) {
    if (customer.optOut || !stages[stage] || customer.stage === stage) return;
    setCustomers((rows) =>
      rows.map((row) =>
        row.company === customer.company ? { ...row, stage, amount } : row,
      ),
    );
    props.onEvent(
      customer.company,
      "Deal",
      customer.stage < 0
        ? "Deal created · " + stages[stage] + " · " + rupees.format(amount)
        : "Deal moved from " + stages[customer.stage] + " to " + stages[stage],
    );
    if (view === "Deals")
      requestAnimationFrame(() =>
        controls.current.get(customer.company)?.focus(),
      );
    setNotice(customer.company + " moved to " + stages[stage] + ".");
  }
  function submit(event: FormEvent<HTMLFormElement>, now: number) {
    event.preventDefault();
    if (!editor) return;
    const fields = new FormData(event.currentTarget);
    const target = options.find((c) => c.company === fields.get("company"));
    const original = editor.original;
    if (
      !target ||
      (original &&
        (target.company !== original.company || !meetings.includes(original)))
    )
      return setError(
        "This record is unavailable. Close the form and try again.",
      );
    if (editor.mode === "deal") {
      const value = Number(fields.get("amount"));
      if (!Number.isSafeInteger(value) || value < 1 || value > 999999999)
        return setError("Enter a positive deal amount up to ₹99,99,99,999.");
      change(target, 0, value);
    } else if (editor.mode === "cancel") {
      if (!original) return;
      setMeetings((rows) => rows.filter((m) => m !== original));
      props.onEvent(
        target.company,
        "Meeting",
        "Meeting cancelled · " + displayDate(original.date),
      );
      setNotice("Meeting removed from the demo. Nobody was contacted.");
    } else {
      const date = String(fields.get("date"));
      const start = timeOf(date);
      if (!Number.isFinite(start) || start <= now)
        return setError("Choose a future time in IST.");
      if (
        meetings.some(
          (m) =>
            m !== original && Math.abs(timeOf(m.date) - start) < 30 * minute,
        )
      )
        return setError(
          "That 30-minute slot overlaps another meeting. Choose another time.",
        );
      const record = {
        company: target.company,
        date,
        notes: String(fields.get("notes") ?? "")
          .trim()
          .slice(0, 500),
      };
      setMeetings((rows) =>
        original
          ? rows.map((m) => (m === original ? record : m))
          : [...rows, record],
      );
      props.onEvent(
        target.company,
        "Meeting",
        (original ? "Meeting updated · " : "Meeting scheduled · ") +
          displayDate(date),
      );
      setNotice("Meeting saved in the demo. No invitation sent.");
    }
    dialog.current?.close();
  }
  const deals = customers.filter((c) => c.stage >= 0);
  const pipeline = deals.filter((c) => c.stage < 3);
  const available = editable.filter((c) => c.stage === -1);
  return (
    <div className="sales-demo">
      {view === "Contacts" || view === "Companies" ? (
        <Directory key={view} {...props} meetings={ordered} open={open} />
      ) : view === "Deals" ? (
        <>
          <div className="sales-head">
            <span>
              <b>{total(pipeline)}</b> · {pipeline.length} open deals
            </span>
            {available.length > 0 && (
              <button
                className="primary"
                onClick={() =>
                  open(
                    "deal",
                    available.find((c) => c.company === company) ??
                      available[0],
                  )
                }
              >
                <Plus size={16} /> Add deal
              </button>
            )}
          </div>
          <div className="sales-board">
            {stages.map((stage, i) => {
              const rows = deals.filter((c) => c.stage === i);
              return (
                <section key={stage}>
                  <div className="sales-head">
                    <h2>
                      {stage} <small>{rows.length}</small>
                    </h2>
                    <strong>{total(rows)}</strong>
                  </div>
                  {!rows.length && <p>No deals in this stage.</p>}
                  {rows.map((c) => (
                    <article
                      key={c.company}
                      className={c === active ? "sales-selected" : ""}
                    >
                      <button
                        className="sales-link"
                        onClick={() => go("Companies", c.company)}
                      >
                        {c.company}
                        <ArrowUpRight size={15} />
                      </button>
                      <p>{c.project}</p>
                      <b className="sales-value">{rupees.format(c.amount)}</b>
                      <select
                        ref={(node) => {
                          if (node) controls.current.set(c.company, node);
                          else controls.current.delete(c.company);
                        }}
                        aria-label={c.company + " stage"}
                        value={c.stage}
                        disabled={c.optOut}
                        onChange={(event) =>
                          change(c, Number(event.target.value))
                        }
                      >
                        {stages.map((name, j) => (
                          <option key={name} value={j}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </article>
                  ))}
                </section>
              );
            })}
          </div>
        </>
      ) : view === "Meetings" ? (
        <>
          <div className="sales-head">
            <span>{meetings.length} scheduled · India Standard Time</span>
            <button
              className="primary"
              disabled={!selected}
              onClick={() => open("meeting", selected)}
            >
              <CalendarPlus size={16} /> Schedule meeting
            </button>
          </div>
          <div className="surface">
            {!ordered.length && (
              <div className="sales-empty">
                <CalendarPlus size={32} />
                <h2>Your calendar is open</h2>
                <p>
                  Try a 30-minute conversation with a fictional buyer. No
                  invites or calendar requests will be sent.
                </p>
              </div>
            )}
            {ordered.map((m) => {
              const row = customers.find((c) => c.company === m.company);
              return (
                <article className="sales-meeting" key={m.date}>
                  <div>
                    <button
                      className="sales-link"
                      onClick={() => go("Companies", m.company)}
                    >
                      {m.company}
                      <ArrowUpRight size={15} />
                    </button>
                    <p>{row?.name}</p>
                  </div>
                  <div>
                    <b className="flex items-center gap-2">
                      <Clock3 size={15} />
                      {displayDate(m.date)}
                    </b>
                    <p className="whitespace-pre-wrap">
                      {m.notes || "No notes yet."}
                    </p>
                  </div>
                  {row && !row.optOut && (
                    <div className="sales-actions">
                      <button onClick={() => open("meeting", row, m)}>
                        Edit meeting
                      </button>
                      <button onClick={() => open("cancel", row, m)}>
                        Cancel meeting
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      ) : null}
      <p className="sales-feedback" role="status">
        {notice}
      </p>
      <dialog
        ref={dialog}
        aria-labelledby="sales-title"
        onClose={() => setEditor(null)}
      >
        {editor && (
          <form
            onSubmit={(e) => submit(e, performance.timeOrigin + e.timeStamp)}
            autoComplete="off"
          >
            <div className="sales-head">
              <h2 id="sales-title">
                {editor.mode === "deal"
                  ? "Add deal"
                  : editor.mode === "cancel"
                    ? "Cancel meeting?"
                    : editor.original
                      ? "Edit meeting"
                      : "Schedule meeting"}
              </h2>
              <button
                type="button"
                aria-label="Close form"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            {editor.original ? (
              <>
                <input type="hidden" name="company" value={editor.company} />
                <b>
                  {editor.company} · {displayDate(editor.original.date)}
                </b>
              </>
            ) : (
              <label>
                Company
                <select
                  name="company"
                  value={editor.company}
                  onChange={(event) => {
                    setEditor({ ...editor, company: event.target.value });
                    setError("");
                  }}
                  required
                >
                  {options.map((c) => (
                    <option key={c.company} value={c.company}>
                      {c.company} · {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {editor.mode === "deal" ? (
              <label>
                Estimated value (₹)
                <input
                  key={editor.company}
                  type="number"
                  name="amount"
                  min={1}
                  max={999999999}
                  step={1}
                  required
                  defaultValue={
                    customers.find((c) => c.company === editor.company)
                      ?.amount || ""
                  }
                />
              </label>
            ) : editor.mode === "meeting" ? (
              <>
                <label>
                  Meeting time (IST)
                  <input
                    name="date"
                    type="datetime-local"
                    required
                    defaultValue={editor.suggested}
                  />
                </label>
                <label>
                  Meeting notes
                  <textarea
                    name="notes"
                    placeholder="What should we discuss?"
                    spellCheck={false}
                    rows={3}
                    maxLength={500}
                    defaultValue={editor.original?.notes}
                  />
                </label>
              </>
            ) : null}
            <p className="flex items-center gap-2">
              <ShieldCheck size={17} />
              Demo only. Nothing is sent.
            </p>
            {error && <p role="alert">{error}</p>}
            <div className="sales-actions">
              <button type="button" onClick={() => dialog.current?.close()}>
                Go back
              </button>
              <button className="primary" type="submit">
                {editor.mode === "deal"
                  ? "Save deal"
                  : editor.mode === "cancel"
                    ? "Confirm cancellation"
                    : "Save meeting"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}

function Directory({
  view,
  customers,
  company,
  events,
  go,
  meetings,
  open,
}: Props & { open: (mode: Editor["mode"], account: Customer) => void }) {
  const [query, setQuery] = useState("");
  const companies = view === "Companies";
  const matches = customers.filter((c) =>
    [c.company, c.name, c.project, c.industry]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const selected = matches.find((c) => c.company === company) ?? matches[0];
  const slots = meetings.filter((m) => m.company === selected?.company);
  return (
    <>
      <div className="sales-head">
        <span role="status">
          {matches.length} of {customers.length} {view.toLowerCase()}
        </span>
        <label className="sales-search">
          <Search size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={"Search " + view.toLowerCase()}
            placeholder={"Search " + view.toLowerCase()}
          />
        </label>
      </div>
      {!selected ? (
        <p className="surface">
          No matches. Try another company, contact or project.
        </p>
      ) : (
        <div className="sales-directory">
          <div className="sales-list surface">
            {matches.map((c) => (
              <button
                key={c.company}
                aria-pressed={selected === c}
                onClick={() => go(view, c.company)}
              >
                <span className="initial">
                  {companies ? <Building2 size={17} /> : c.name.charAt(0)}
                </span>
                <span>
                  <b>{companies ? c.company : c.name}</b>
                  <small>{companies ? c.industry : c.company}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <section className="surface sales-detail">
            <span className="sales-tag">
              {selected.optOut
                ? "Opted out"
                : selected.stage === -1
                  ? "Prospect"
                  : stages[selected.stage]}
            </span>
            <h2>{companies ? selected.company : selected.name}</h2>
            <p>
              {companies
                ? "Contact · " + selected.name
                : "Company · " + selected.company}
            </p>
            <dl>
              <dt>Industry</dt>
              <dd>{selected.industry}</dd>
              <dt>Project</dt>
              <dd>{selected.project}</dd>
              <dt>Deal</dt>
              <dd>
                {selected.stage === -1
                  ? "No deal"
                  : rupees.format(selected.amount) +
                    " · " +
                    stages[selected.stage]}
              </dd>
              <dt>Meetings</dt>
              <dd>
                {slots.length
                  ? slots.map((m) => (
                      <div key={m.date}>{displayDate(m.date)}</div>
                    ))
                  : "None scheduled"}
              </dd>
            </dl>
            {selected.optOut && (
              <p className="sales-blocked">
                This contact opted out. New deals and meetings are blocked.
              </p>
            )}
            <div className="sales-actions">
              <button
                onClick={() =>
                  go(companies ? "Contacts" : "Companies", selected.company)
                }
              >
                {companies ? "Open contact" : "Open company"}
              </button>
              {selected.stage !== -1 ? (
                <button onClick={() => go("Deals", selected.company)}>
                  Open deal
                </button>
              ) : (
                !selected.optOut && (
                  <button onClick={() => open("deal", selected)}>
                    Add deal
                  </button>
                )
              )}
              {!!slots.length && (
                <button onClick={() => go("Meetings", selected.company)}>
                  View meetings
                </button>
              )}
              {!selected.optOut && (
                <button
                  className="primary"
                  onClick={() => open("meeting", selected)}
                >
                  <CalendarPlus size={16} />
                  Schedule meeting
                </button>
              )}
            </div>
            <Timeline
              key={selected.company}
              company={selected.company}
              events={events}
            />
          </section>
        </div>
      )}
    </>
  );
}

const eventTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "medium",
});
type TimelineRow = Pick<TimelineEvent, "kind" | "text"> & { when: string };

// Baseline records must stay fixed when a session changes a deal's stage.
function baseline(company: string): TimelineRow[] {
  const rows: TimelineRow[] = [];
  const seed = customerSeed.find((c) => c.company === company);
  const thread = conversations.find((c) => c.company === company);
  if (thread) {
    rows.push({
      kind: "Reply",
      text: seed?.optOut
        ? "Opt-out recorded · Further contact blocked"
        : "Reply received · Follow-ups paused",
      when: "Sample inbox · " + thread.time,
    });
  }
  if (seed && seed.stage >= 0) {
    rows.push({
      kind: "Deal",
      text:
        seed.project +
        " · " +
        stages[seed.stage] +
        " · " +
        rupees.format(seed.amount),
      when: "Opening pipeline · Sample record",
    });
  }
  return rows;
}

function Timeline({ company, events }: Pick<Props, "company" | "events">) {
  const [kind, filter] = useState("");
  const [oldest, reverse] = useState(false);
  const entries: TimelineRow[] = events
    .filter((event) => event.company === company)
    .sort((a, b) => b.at - a.at)
    .map((event) => ({
      kind: event.kind,
      text: event.text,
      when: eventTime.format(event.at) + " IST · This session",
    }));
  entries.push(...baseline(company));
  const matching = entries.filter((entry) => !kind || kind === entry.kind);
  if (oldest) matching.reverse();
  return (
    <section className="sales-timeline" aria-label="Activity timeline">
      <div className="sales-head">
        <h3>Activity timeline</h3>
        <small aria-live="polite">
          {matching.length} of {entries.length} events
        </small>
      </div>
      <div className="sales-filters">
        <select
          aria-label="Filter activity"
          value={kind}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All activity</option>
          {[
            "Signal",
            "Feedback",
            "Pitch",
            "Campaign",
            "Reply",
            "Deal",
            "Meeting",
          ].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="Activity order"
          value={oldest ? "old" : "new"}
          onChange={(e) => reverse(e.target.value === "old")}
        >
          <option value="new">Newest first</option>
          <option value="old">Oldest first</option>
        </select>
      </div>
      {!matching.length && <p>No matching activity for this company.</p>}
      <ol>
        {matching.map((entry, i) => (
          <li key={i}>
            <b>{entry.kind}</b>
            <div>{entry.text}</div>
            <small>{entry.when}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
