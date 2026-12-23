"use client";
import {
  useState,
  useRef,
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
  GripVertical,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  conversations,
  customerSeed,
  forecast,
  type Account,
  type Contact,
  type Deal,
  type Meeting,
  type TimelineEvent,
} from "./model";
import { opportunities } from "./opportunities";
import "./sales.css";

type Setter<T> = Dispatch<SetStateAction<T[]>>;
type Props = {
  view: string;
  accounts: Account[];
  setAccounts: Setter<Account>;
  contacts: Contact[];
  setContacts: Setter<Contact>;
  deals: Deal[];
  setDeals: Setter<Deal>;
  meetings: Meeting[];
  setMeetings: Setter<Meeting>;
  events: TimelineEvent[];
  accountId: string;
  go: (view: string, accountId: string) => void;
  onEvent: (
    accountId: string,
    kind: TimelineEvent["kind"],
    text: string,
  ) => void;
};
type Mode = "company" | "contact" | "deal" | "meeting" | "cancel" | "lost";
type Editor = { mode: Mode; accountId: string; id?: string; suggested: string };
const stages = ["Discovery", "Proposal", "Negotiation", "Won", "Lost"];
const odds = [20, 50, 75, 100, 0];
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const total = (deals: Deal[]) =>
  rupees.format(deals.reduce((sum, d) => sum + d.amount, 0));
const normalize = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
const clean = (fd: FormData, key: string) =>
  String(fd.get(key) ?? "")
    .trim()
    .replace(/\s+/g, " ");
const dateLabel = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const minute = 60000;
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
  const {
    accounts,
    setAccounts,
    contacts,
    setContacts,
    deals,
    setDeals,
    meetings,
    setMeetings,
    events,
    view,
    accountId,
    go,
    onEvent,
  } = props;
  const [editor, setEditor] = useState<Editor | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [query, search] = useState(""),
    [picked, pick] = useState("");
  const [drag, dragging] = useState(""),
    [over, hover] = useState(-1);
  const dialog = useRef<HTMLDialogElement>(null);
  const controls = useRef(new Map<string, HTMLSelectElement>());
  const companyFor = (id?: string) => accounts.find((a) => a.id === id);
  const eligible = accounts.filter((a) => !a.optOut);
  const preferred = eligible.find((a) => a.id === accountId) ?? eligible[0];
  const current = companyFor(editor?.accountId);
  const person = contacts.find((c) => c.id === editor?.id);
  const deal = deals.find((d) => d.id === editor?.id);
  const meeting = meetings.find((m) => m.id === editor?.id);
  const mode = editor?.mode;
  const list = meetings.slice().sort((a, b) => a.date.localeCompare(b.date));
  const pipeline = deals.filter((d) => d.stage < 3);
  const companies = view === "Companies";
  const directory = companies
    ? accounts.map((a) => ({
        id: a.id,
        account: a,
        contact: undefined as Contact | undefined,
      }))
    : contacts.flatMap((c) => {
        const account = companyFor(c.accountId);
        return account ? [{ id: c.id, account, contact: c }] : [];
      });
  const filtered = directory.filter(({ account: a, contact: c }) =>
    normalize(
      [
        a.company,
        a.industry,
        c?.name,
        c?.role,
        companies
          ? contacts
              .filter((c) => c.accountId === a.id)
              .map((c) => c.name)
              .join(" ")
          : "",
        deals
          .filter((d) => d.accountId === a.id)
          .map((d) => d.project)
          .join(" "),
      ].join(" "),
    ).includes(normalize(query)),
  );
  const selected =
    filtered.find((row) => row.id === picked) ??
    filtered.find((row) => row.account.id === accountId) ??
    filtered[0];
  const a = selected?.account,
    c = selected?.contact;
  const people = contacts.filter((p) => p.accountId === a?.id),
    related = deals.filter((d) => d.accountId === a?.id),
    slots = list.filter((m) => m.accountId === a?.id);
  const blocked = !!(a?.optOut || c?.optOut);
  const duplicateName = (name: string, x: string) =>
    normalize(name) === normalize(x);
  function open(mode: Mode, account?: Account, id?: string) {
    if (mode !== "company" && (!account || account.optOut)) return;
    setError("");
    setNotice("");
    setEditor({
      mode,
      accountId: account?.id ?? "",
      id,
      suggested: nextSlot(meetings),
    });
    dialog.current?.showModal();
    requestAnimationFrame(() =>
      dialog.current
        ?.querySelector<HTMLInputElement>('input:not([type="hidden"])')
        ?.focus(),
    );
  }
  function move(d: Deal, stage: number, reason = "") {
    const account = companyFor(d.accountId);
    if (!account || account.optOut || !stages[stage] || stage === d.stage)
      return;
    if (stage === 4 && !reason) {
      open("lost", account, d.id);
      return;
    }
    setDeals((old) =>
      old.map((x) =>
        x.id === d.id
          ? { ...x, stage, probability: odds[stage], lostReason: reason }
          : x,
      ),
    );
    onEvent(
      account.id,
      "Deal",
      "Deal moved from " +
        stages[d.stage] +
        " to " +
        stages[stage] +
        (reason ? " · " + reason : ""),
    );
    setNotice(d.project + " moved to " + stages[stage] + ".");
    requestAnimationFrame(() => controls.current.get(d.id)?.focus());
  }
  function submit(e: FormEvent<HTMLFormElement>, now: number) {
    e.preventDefault();
    if (!editor) return;
    const data = new FormData(e.currentTarget);
    const id = editor.id ?? crypto.randomUUID();
    if (mode === "company") {
      const name = clean(data, "company"),
        industry = clean(data, "industry");
      if (!name || !industry)
        return setError("Enter a company name and industry.");
      if (editor.id && (!current || current.id !== id || current.optOut))
        return setError("Company unavailable.");
      if (
        accounts.some((x) => x.id !== id && duplicateName(name, x.company)) ||
        opportunities.some(
          (o) => o.sourceId !== id && duplicateName(name, o.company),
        ) ||
        customerSeed.some(
          (seed) => seed.company !== id && duplicateName(seed.company, name),
        )
      )
        return setError(
          "Company already exists in the workspace or lead directory.",
        );
      const account: Account = {
        ...current,
        id,
        company: name,
        industry,
        optOut: false,
      };
      setAccounts((old) =>
        current
          ? old.map((x) => (x.id === id ? account : x))
          : [...old, account],
      );
      onEvent(id, "Company", current ? "Company updated" : "Company created");
      search("");
      pick(id);
      setNotice("Company saved.");
    } else {
      if (!current || current.optOut)
        return setError("This account is unavailable.");
      const key = current.id;
      if (mode === "contact") {
        const name = clean(data, "name"),
          role = clean(data, "role");
        if (!name || !role) return setError("Enter a contact name and role.");
        if (editor.id && (!person || person.optOut || person.accountId !== key))
          return setError("Contact unavailable.");
        if (
          contacts.some(
            (p) =>
              p.accountId === key && p.id !== id && duplicateName(name, p.name),
          )
        )
          return setError("That contact already exists at this company.");
        const entry: Contact = {
          id,
          accountId: key,
          name,
          role,
          optOut: false,
        };
        setContacts((old) =>
          person ? old.map((x) => (x.id === id ? entry : x)) : [...old, entry],
        );
        onEvent(key, "Contact", person ? "Contact updated" : "Contact created");
        search("");
        pick(companies ? key : id);
        setNotice("Contact saved.");
      } else if (mode === "deal") {
        const amount = Number(data.get("amount")),
          project = clean(data, "project"),
          closeDate = clean(data, "closeDate");
        const probability =
          deal && deal.stage >= 3
            ? odds[deal.stage]
            : Number(data.get("probability"));
        if (
          !project ||
          !Number.isSafeInteger(amount) ||
          amount < 1 ||
          amount > 999999999 ||
          !Number.isInteger(probability) ||
          probability < 0 ||
          probability > 100
        )
          return setError(
            "Check the deal name, positive amount and probability.",
          );
        if (editor.id && (!deal || deal.accountId !== key))
          return setError("Deal unavailable.");
        if (
          deals.some(
            (d) =>
              d.accountId === key &&
              d.id !== id &&
              duplicateName(d.project, project),
          )
        )
          return setError("Choose another deal name for this company.");
        const entry: Deal = {
          id,
          accountId: key,
          project,
          amount,
          probability,
          stage: deal?.stage ?? 0,
          closeDate,
          lostReason: deal?.lostReason ?? "",
        };
        setDeals((old) =>
          deal ? old.map((x) => (x.id === id ? entry : x)) : [...old, entry],
        );
        onEvent(
          key,
          "Deal",
          (deal ? "Deal updated" : "Deal created") +
            " · " +
            stages[entry.stage] +
            " · " +
            rupees.format(amount),
        );
        setNotice("Deal saved.");
      } else if (mode === "lost") {
        if (!deal || deal.accountId !== key || !clean(data, "loss"))
          return setError("Select a reason.");
        move(deal, 4, clean(data, "loss"));
      } else {
        if (editor.id && (!meeting || meeting.accountId !== key))
          return setError("Meeting unavailable.");
        if (mode === "cancel") {
          if (!meeting) return;
          setMeetings((old) => old.filter((x) => x.id !== id));
          onEvent(
            key,
            "Meeting",
            "Meeting cancelled · " + displayDate(meeting.date),
          );
          setNotice("Meeting removed from the demo. Nobody was contacted.");
        } else {
          const date = clean(data, "date"),
            start = timeOf(date);
          if (!Number.isFinite(start) || start <= now)
            return setError("Choose a future time in IST.");
          if (
            meetings.some(
              (m) =>
                m.id !== id && Math.abs(timeOf(m.date) - start) < 30 * minute,
            )
          )
            return setError(
              "That 30-minute slot overlaps another meeting. Choose another time.",
            );
          const entry: Meeting = {
            id,
            accountId: key,
            date,
            notes: String(data.get("notes") ?? "")
              .trim()
              .slice(0, 500),
          };
          setMeetings((old) =>
            meeting
              ? old.map((x) => (x.id === id ? entry : x))
              : [...old, entry],
          );
          onEvent(
            key,
            "Meeting",
            (meeting ? "Meeting updated · " : "Meeting scheduled · ") +
              displayDate(date),
          );
          setNotice("Meeting saved in the demo. No invitation sent.");
        }
      }
    }
    dialog.current?.close();
  }
  const addTitle =
    mode === "cancel"
      ? "Cancel meeting?"
      : mode === "lost"
        ? "Mark deal lost"
        : mode === "meeting" && !meeting
          ? "Schedule meeting"
          : (editor?.id ? "Edit " : "Add ") + mode;
  const suggested = current && !deals.some((d) => d.accountId === current.id);
  return (
    <div className="sales-demo">
      {(companies || view === "Contacts") && (
        <>
          <div className="sales-head">
            <span role="status">
              {filtered.length} of {directory.length} {view.toLowerCase()}
            </span>
            <label className="sales-search">
              <Search size={16} />
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                aria-label={"Search " + view.toLowerCase()}
                placeholder={"Search " + view.toLowerCase()}
              />
            </label>
            {companies ? (
              <button className="primary" onClick={() => open("company")}>
                <Plus size={16} />
                Add company
              </button>
            ) : (
              !blocked && (
                <button
                  className="primary"
                  onClick={() => open("contact", a ?? preferred)}
                >
                  <Plus size={16} />
                  Add contact
                </button>
              )
            )}
          </div>
          {!a ? (
            <p className="surface">
              No matches. Try another company, contact or project.
            </p>
          ) : (
            <div className="sales-directory">
              <div className="sales-list surface">
                {filtered.map((row) => (
                  <button
                    key={row.id}
                    aria-pressed={row.id === selected.id}
                    onClick={() => {
                      pick(row.id);
                      setNotice("");
                    }}
                  >
                    <span className="initial">
                      {companies ? (
                        <Building2 size={17} />
                      ) : (
                        row.contact?.name.charAt(0)
                      )}
                    </span>
                    <span>
                      <b>{row.contact?.name ?? row.account.company}</b>
                      <small>
                        {companies ? row.account.industry : row.account.company}
                      </small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
              <section className="surface sales-detail">
                <div className="sales-head">
                  <span className="sales-tag">
                    {blocked ? "Opted out" : related.length + " deals"}
                  </span>
                  {!blocked && (
                    <button
                      className="sales-link"
                      onClick={() =>
                        c ? open("contact", a, c.id) : open("company", a, a.id)
                      }
                    >
                      {companies ? "Edit company" : "Edit contact"}
                    </button>
                  )}
                </div>
                <h2>{c?.name ?? a.company}</h2>
                <p>{c ? c.role + " · " + a.company : a.industry}</p>
                <dl>
                  {companies && (
                    <>
                      <dt>Contacts</dt>
                      <dd>
                        {people.length
                          ? people.map((p) => (
                              <div key={p.id}>
                                {p.name} · {p.role}
                              </div>
                            ))
                          : "No contacts yet"}
                      </dd>
                    </>
                  )}
                  <dt>Deals</dt>
                  <dd>
                    {related.length
                      ? related.map((d) => (
                          <div key={d.id}>
                            {d.project} · {rupees.format(d.amount)} ·{" "}
                            {stages[d.stage]}
                          </div>
                        ))
                      : "No deals yet"}
                  </dd>
                  <dt>Meetings</dt>
                  <dd>
                    {slots.length
                      ? slots.map((m) => (
                          <div key={m.id}>{displayDate(m.date)}</div>
                        ))
                      : "None scheduled"}
                  </dd>
                </dl>
                {blocked && (
                  <p className="sales-blocked">
                    This contact opted out. New deals and meetings are blocked.
                  </p>
                )}
                <div className="sales-actions">
                  {(!companies || people.length > 0) && (
                    <button
                      onClick={() =>
                        go(companies ? "Contacts" : "Companies", a.id)
                      }
                    >
                      {companies ? "Open contact" : "Open company"}
                    </button>
                  )}
                  {companies && !blocked && (
                    <button onClick={() => open("contact", a)}>
                      Add contact
                    </button>
                  )}
                  {related.length > 0 && (
                    <button onClick={() => go("Deals", a.id)}>
                      {related.length === 1 ? "Open deal" : "Open deals"}
                    </button>
                  )}
                  {!blocked && (
                    <button onClick={() => open("deal", a)}>Add deal</button>
                  )}
                  {slots.length > 0 && (
                    <button onClick={() => go("Meetings", a.id)}>
                      View meetings
                    </button>
                  )}
                  {!blocked && (
                    <button
                      className="primary"
                      onClick={() => open("meeting", a)}
                    >
                      <CalendarPlus size={16} />
                      Schedule meeting
                    </button>
                  )}
                </div>
                <Timeline key={a.id} accountId={a.id} events={events} />
              </section>
            </div>
          )}
        </>
      )}
      {view === "Deals" && (
        <>
          <div className="surface sales-head sales-kpis">
            <span>
              Open pipeline<b>{total(pipeline)}</b>
            </span>
            <span>
              Weighted forecast<b>{rupees.format(forecast(pipeline))}</b>
            </span>
            <span>
              Won<b>{total(deals.filter((d) => d.stage === 3))}</b>
            </span>
            <button
              className="primary"
              disabled={!preferred}
              onClick={() => open("deal", preferred)}
            >
              <Plus size={16} />
              Add deal
            </button>
          </div>
          <p>
            Forecast sums open deal values weighted by win probability. Drag a
            card or select a stage. Moving a deal applies the stage’s default
            probability.
          </p>
          <div className="sales-board">
            {stages.map((stage, i) => {
              const rows = deals.filter((d) => d.stage === i);
              return (
                <section
                  key={stage}
                  aria-label={stage + " stage"}
                  className={over === i ? "sales-over" : ""}
                  onDragOver={(e) => {
                    if (drag) {
                      e.preventDefault();
                      hover(i);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const d = deals.find((x) => x.id === drag);
                    if (d) move(d, i);
                    hover(-1);
                    dragging("");
                  }}
                >
                  <div className="sales-head">
                    <h2>
                      {stage} <small>{rows.length}</small>
                    </h2>
                    <strong>{total(rows)}</strong>
                  </div>
                  {!rows.length && <p>No deals in this stage.</p>}
                  {rows.map((d) => {
                    const account = companyFor(d.accountId);
                    if (!account) return null;
                    const single =
                      deals.filter((x) => x.accountId === account.id).length ===
                      1;
                    return (
                      <article
                        key={d.id}
                        className={
                          account.id === accountId ? "sales-selected" : ""
                        }
                        aria-label={d.project}
                        draggable={!account.optOut}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData(
                            "application/x-nudgelark-deal",
                            d.id,
                          );
                          dragging(d.id);
                        }}
                        onDragEnd={() => {
                          hover(-1);
                          dragging("");
                        }}
                      >
                        <div className="sales-head">
                          <button
                            className="sales-link"
                            onClick={() => go("Companies", account.id)}
                          >
                            {account.company}
                            <ArrowUpRight size={14} />
                          </button>
                          <GripVertical size={16} aria-hidden />
                        </div>
                        <p>{d.project}</p>
                        <b className="sales-value">{rupees.format(d.amount)}</b>
                        <div className="sales-head">
                          <small>{d.probability}% win probability</small>
                          {!account.optOut && (
                            <button
                              className="sales-link"
                              aria-label={"Edit deal " + d.project}
                              onClick={() => open("deal", account, d.id)}
                            >
                              Edit
                            </button>
                          )}
                        </div>
                        {d.lostReason && <p>Lost · {d.lostReason}</p>}
                        {d.closeDate && <p>Close · {dateLabel(d.closeDate)}</p>}
                        <select
                          ref={(node) => {
                            if (node) controls.current.set(d.id, node);
                            else controls.current.delete(d.id);
                          }}
                          aria-label={
                            (single
                              ? account.company
                              : account.company + " " + d.project) + " stage"
                          }
                          value={d.stage}
                          disabled={account.optOut}
                          onChange={(e) => move(d, Number(e.target.value))}
                        >
                          {stages.map((s, j) => (
                            <option key={s} value={j}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </article>
                    );
                  })}
                </section>
              );
            })}
          </div>
        </>
      )}
      {view === "Meetings" && (
        <>
          <div className="sales-head">
            <span>{meetings.length} scheduled · India Standard Time</span>
            <button
              className="primary"
              disabled={!preferred}
              onClick={() => open("meeting", preferred)}
            >
              <CalendarPlus size={16} />
              Schedule meeting
            </button>
          </div>
          <div className="surface">
            {!list.length && (
              <div className="sales-empty">
                <CalendarPlus size={32} />
                <h2>Your calendar is open</h2>
                <p>
                  Try a 30-minute conversation with a fictional buyer. No
                  invites or calendar requests will be sent.
                </p>
              </div>
            )}
            {list.map((m) => {
              const account = companyFor(m.accountId);
              return (
                account && (
                  <article className="sales-meeting" key={m.id}>
                    <button
                      className="sales-link"
                      onClick={() => go("Companies", account.id)}
                    >
                      {account.company}
                      <ArrowUpRight size={15} />
                    </button>
                    <div>
                      <b className="flex items-center gap-2">
                        <Clock3 size={15} />
                        {displayDate(m.date)}
                      </b>
                      <p className="whitespace-pre-wrap">
                        {m.notes || "No notes yet."}
                      </p>
                    </div>
                    {!account.optOut && (
                      <div className="sales-actions">
                        <button onClick={() => open("meeting", account, m.id)}>
                          Edit meeting
                        </button>
                        <button onClick={() => open("cancel", account, m.id)}>
                          Cancel meeting
                        </button>
                      </div>
                    )}
                  </article>
                )
              );
            })}
          </div>
        </>
      )}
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
              <h2 id="sales-title">{addTitle}</h2>
              <button
                type="button"
                aria-label="Close form"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            {mode === "company" ? (
              <>
                <label>
                  Company name
                  <input
                    name="company"
                    maxLength={70}
                    required
                    defaultValue={current?.company}
                  />
                </label>
                <label>
                  Industry
                  <input
                    name="industry"
                    maxLength={60}
                    required
                    defaultValue={current?.industry}
                  />
                </label>
              </>
            ) : editor.id ? (
              <b>{current?.company}</b>
            ) : (
              <label>
                Company
                <select
                  name="companyId"
                  value={editor.accountId}
                  required
                  onChange={(e) => {
                    setEditor({ ...editor, accountId: e.target.value });
                    setError("");
                  }}
                >
                  {eligible.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.company}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode === "contact" && (
              <>
                <label>
                  Contact name
                  <input
                    name="name"
                    required
                    maxLength={64}
                    defaultValue={person?.name}
                  />
                </label>
                <label>
                  Role
                  <input
                    name="role"
                    maxLength={60}
                    required
                    defaultValue={person?.role}
                  />
                </label>
              </>
            )}
            {mode === "deal" && (
              <div className="sales-deal-fields" key={editor.accountId}>
                <label>
                  Deal name
                  <input
                    name="project"
                    maxLength={96}
                    required
                    defaultValue={
                      deal?.project ?? (suggested ? current?.project : "")
                    }
                  />
                </label>
                <label>
                  Estimated value (₹)
                  <input
                    type="number"
                    name="amount"
                    min="1"
                    max="999999999"
                    required
                    defaultValue={
                      deal?.amount ?? (suggested ? current?.amount || "" : "")
                    }
                  />
                </label>
                <label>
                  Win probability (%)
                  <input
                    type="number"
                    name="probability"
                    min="0"
                    max="100"
                    disabled={!!deal && deal.stage >= 3}
                    required
                    defaultValue={deal?.probability ?? odds[0]}
                  />
                </label>
                <label>
                  Expected close
                  <input
                    type="date"
                    max="9999-12-31"
                    name="closeDate"
                    defaultValue={deal?.closeDate}
                  />
                </label>
              </div>
            )}
            {mode === "lost" && (
              <label>
                Lost reason
                <select name="loss" required defaultValue="">
                  <option value="" disabled>
                    Choose a reason
                  </option>
                  {[
                    "Budget",
                    "Timing",
                    "Competitor",
                    "No decision",
                    "Other",
                  ].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
            )}
            {mode === "meeting" && (
              <>
                <label>
                  Meeting time (IST)
                  <input
                    name="date"
                    type="datetime-local"
                    max="9999-12-31T23:59"
                    required
                    defaultValue={meeting?.date ?? editor.suggested}
                  />
                </label>
                <label>
                  Meeting notes
                  <textarea
                    name="notes"
                    spellCheck={false}
                    rows={3}
                    maxLength={500}
                    defaultValue={meeting?.notes}
                  />
                </label>
              </>
            )}
            {mode === "cancel" && meeting && <p>{displayDate(meeting.date)}</p>}
            <p className="flex items-center gap-2">
              <ShieldCheck size={17} />
              Fictional records only. Nothing is sent.
            </p>
            {error && <p role="alert">{error}</p>}
            <div className="sales-actions">
              <button type="button" onClick={() => dialog.current?.close()}>
                Go back
              </button>
              <button className="primary" type="submit">
                {mode === "cancel"
                  ? "Confirm cancellation"
                  : mode === "lost"
                    ? "Confirm loss"
                    : "Save " + mode}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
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

function Timeline({ accountId, events }: Pick<Props, "accountId" | "events">) {
  const [kind, filter] = useState("");
  const [oldest, reverse] = useState(false);
  const entries: TimelineRow[] = events
    .filter((event) => event.accountId === accountId)
    .sort((a, b) => b.at - a.at)
    .map((event) => ({
      kind: event.kind,
      text: event.text,
      when: eventTime.format(event.at) + " IST · This session",
    }));
  entries.push(...baseline(accountId));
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
            "Company",
            "Contact",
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
