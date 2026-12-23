"use client";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  ListPlus,
  Search,
  X,
} from "lucide-react";
import type { Report } from "./insights";
import type { LeadState } from "./model";
import "./leads-table.css";

export type List = { id: string; name: string; ids: string[] };
type Setter<T> = Dispatch<SetStateAction<T>>;
type Props = {
  report: Report;
  items: LeadState[];
  setItems: Setter<LeadState[]>;
  open: (i: number) => void;
  lists: List[];
  setLists: Setter<List[]>;
};
const keys = [
  "company",
  "amount",
  "score",
  "intent",
  "readiness",
  "ageHours",
] as const;
const labels = ["Company", "Budget", "Fit", "Intent", "Readiness", "Age"];
type Order = (typeof keys)[number];
type Mode = "New list" | "Add to list" | "Rename list" | "Delete list";
const normalize = (s: string) => s.trim().replace(/\s+/g, " ");
const combine = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));
export function LeadTable({
  report,
  items,
  setItems,
  open,
  lists,
  setLists,
}: Props) {
  const [listId, view] = useState("");
  const [query, search] = useState("");
  const [service, filter] = useState("");
  const [state, scope] = useState("");
  const [sort, order] = useState<Order>("ageHours");
  const [ascending, direction] = useState(true);
  const [picked, select] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>("New list");
  const [name, typeName] = useState("");
  const [target, setTarget] = useState("");
  const [message, tell] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const current = lists.find((l) => l.id === listId);
  const destination = lists.find((l) => l.id === target);
  const title = normalize(name);
  const duplicate = lists.some(
    (l) =>
      (mode !== "Rename list" || l.id !== listId) &&
      l.name.toLowerCase() === title.toLowerCase(),
  );
  const seen = new Set<string>();
  const unique = report.rows.filter(({ lead }) => {
    if (!lead.sourceId || seen.has(lead.sourceId)) return false;
    seen.add(lead.sourceId);
    return true;
  });
  const rows = unique
    .filter(({ lead, i, fit }) => {
      if (current && !current.ids.includes(lead.sourceId)) return false;
      if (service && lead.service !== service) return false;
      if (
        state === "Saved"
          ? !items[i].saved
          : state === "Unreviewed"
            ? !!items[i].decision
            : state && fit !== state
      )
        return false;
      return [
        lead.company,
        lead.title,
        lead.location,
        lead.contact,
        lead.industry,
        lead.sourceId,
        items[i].tag,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim());
    })
    .sort((a, b) => {
      if (sort === "company")
        return (
          a.lead.company.localeCompare(b.lead.company) * (ascending ? 1 : -1)
        );
      if (sort === "amount" && (!a.lead.amount || !b.lead.amount))
        return Number(!a.lead.amount) - Number(!b.lead.amount);
      const diff =
        sort === "amount" || sort === "ageHours"
          ? a.lead[sort] - b.lead[sort]
          : a[sort] - b[sort];
      return diff * (ascending ? 1 : -1);
    });
  const visible = rows.map((r) => r.lead.sourceId);
  const selection = visible.filter((id) => picked.includes(id));
  const all = !!visible.length && selection.length === visible.length;
  function reset() {
    tell("");
    select([]);
  }
  function filters() {
    search("");
    scope("");
    filter("");
    reset();
  }
  function save() {
    const selected = new Set(
      rows.filter((r) => selection.includes(r.lead.sourceId)).map((r) => r.i),
    );
    const n = Array.from(selected).filter((i) => !items[i].saved).length;
    setItems((old) =>
      old.map((item, i) => (selected.has(i) ? { ...item, saved: true } : item)),
    );
    tell(n + " newly saved · " + (selected.size - n) + " already saved");
  }
  function ask(action: Mode) {
    setMode(action);
    typeName(action === "Rename list" ? (current?.name ?? "") : "");
    setTarget(current?.id ?? lists[0]?.id ?? "");
    dialog.current?.showModal();
    requestAnimationFrame(() =>
      dialog.current?.querySelector<HTMLElement>("input,select")?.focus(),
    );
  }
  function apply() {
    if (mode === "New list" || mode === "Rename list") {
      if (!title || duplicate) return;
      if (mode === "New list") {
        const id = crypto.randomUUID();
        setLists((old) => [...old, { id, name: title, ids: selection }]);
        view(id);
        filters();
        tell(title + " created with " + selection.length + " leads");
      } else {
        setLists((old) =>
          old.map((l) => (l.id === listId ? { ...l, name: title } : l)),
        );
        tell("List renamed");
      }
    } else if (mode === "Delete list") {
      setLists((old) => old.filter((l) => l.id !== listId));
      view("");
      filters();
      tell("List deleted. Leads retained.");
    } else {
      if (!destination || !selection.length) return;
      const merged = combine(destination.ids, selection);
      const added = merged.length - destination.ids.length;
      setLists((old) =>
        old.map((l) => (l.id === target ? { ...l, ids: merged } : l)),
      );
      tell(
        added +
          " added to " +
          destination.name +
          " · " +
          (selection.length - added) +
          " duplicates skipped",
      );
    }
    dialog.current?.close();
  }
  return (
    <section className="surface lead-matrix" aria-label="Lead table">
      <div className="lt-line">
        <label className="lt-search">
          <Search size={16} />
          <input
            type="search"
            aria-label="Filter lead table"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              reset();
            }}
            placeholder="Search company, contact, country or tag"
          />
        </label>
        <select
          aria-label="Table service"
          value={service}
          onChange={(e) => {
            filter(e.target.value);
            reset();
          }}
        >
          <option value="">All services</option>
          {Array.from(new Set(unique.map((r) => r.lead.service))).map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="Table status"
          value={state}
          onChange={(e) => {
            scope(e.target.value);
            reset();
          }}
        >
          <option value="">Any status</option>
          {["Saved", "Unreviewed", "Strong fit", "Needs info", "Poor fit"].map(
            (v) => (
              <option key={v}>{v}</option>
            ),
          )}
        </select>
        <button className="lt-plain" onClick={filters}>
          Clear filters
        </button>
      </div>
      <div className="lt-line">
        <select
          aria-label="View lead list"
          value={listId}
          onChange={(e) => {
            view(e.target.value);
            filters();
          }}
        >
          <option value="">All leads ({unique.length})</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.ids.length})
            </option>
          ))}
        </select>
        <button className="outline-action" onClick={() => ask("New list")}>
          <ListPlus size={16} />
          New list
        </button>
        {current && (
          <>
            <button className="lt-plain" onClick={() => ask("Rename list")}>
              Rename list
            </button>
            <button className="lt-plain" onClick={() => ask("Delete list")}>
              Delete list
            </button>
          </>
        )}
      </div>
      <div className="lt-line lt-bulk">
        <b>
          {selection.length} of {visible.length} selected
        </b>
        <button disabled={!selection.length} onClick={save}>
          <Bookmark size={14} />
          Save selected
        </button>
        <button
          disabled={!selection.length || !lists.length}
          onClick={() => ask("Add to list")}
        >
          <ListPlus size={16} />
          Add to list
        </button>
        {current && (
          <button
            disabled={!selection.length}
            onClick={() => {
              setLists((old) =>
                old.map((l) =>
                  l.id === listId
                    ? {
                        ...l,
                        ids: l.ids.filter((id) => !selection.includes(id)),
                      }
                    : l,
                ),
              );
              select([]);
              tell("Removed " + selection.length + " from " + current.name);
            }}
          >
            Remove from list
          </button>
        )}
      </div>
      <div role="status">{message}</div>
      <div
        className="lt-scroll"
        role="region"
        aria-label="Scrollable lead results"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">
                <input
                  type="checkbox"
                  aria-label="Select all filtered leads"
                  disabled={!visible.length}
                  checked={all}
                  ref={(el) => {
                    if (el) el.indeterminate = !!selection.length && !all;
                  }}
                  onChange={() => {
                    select(all ? [] : visible);
                    tell("");
                  }}
                />
              </th>
              {keys.map((key, i) => (
                <th
                  key={key}
                  scope="col"
                  aria-sort={
                    key === sort
                      ? ascending
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    onClick={() => {
                      order(key);
                      direction(
                        key === sort
                          ? !ascending
                          : key === "company" || key === "ageHours",
                      );
                    }}
                  >
                    {labels[i]}
                    {sort === key &&
                      (ascending ? (
                        <ArrowUp size={13} />
                      ) : (
                        <ArrowDown size={13} />
                      ))}
                  </button>
                </th>
              ))}
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ lead, i, score, intent, readiness, fit }) => (
              <tr
                key={lead.sourceId}
                className={
                  selection.includes(lead.sourceId) ? "lt-selected" : ""
                }
              >
                <td>
                  <input
                    type="checkbox"
                    aria-label={"Select " + lead.company}
                    checked={selection.includes(lead.sourceId)}
                    onChange={(e) => {
                      select(
                        e.target.checked
                          ? [...selection, lead.sourceId]
                          : selection.filter((id) => id !== lead.sourceId),
                      );
                      tell("");
                    }}
                  />
                </td>
                <td>
                  <button
                    className="lt-plain"
                    aria-label={"Review " + lead.company}
                    onClick={() => open(i)}
                  >
                    {lead.company}
                    {items[i].saved && (
                      <Bookmark size={13} fill="currentColor" />
                    )}
                  </button>
                  <small>
                    {lead.title} · {lead.location}
                  </small>
                </td>
                <td>{lead.budget}</td>
                <td>
                  <strong>{score}</strong>
                </td>
                <td>{intent}</td>
                <td>{readiness}</td>
                <td>{lead.age}</td>
                <td>{items[i].decision || fit}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p>No matching leads. Clear filters or switch lists.</p>
        )}
      </div>
      <p>
        Lists use unique source IDs. Saving a lead bookmarks it across lists.
        Changing filters clears selection.
      </p>
      <dialog ref={dialog} className="surface" aria-label={mode}>
        <form
          className="flow-form"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          <h2>{mode}</h2>
          {mode === "Delete list" ? (
            <p>
              Delete “{current?.name}”? All leads and saved bookmarks will
              remain.
            </p>
          ) : mode === "Add to list" ? (
            <label>
              Destination list
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                List name
                <input
                  required
                  value={name}
                  maxLength={48}
                  onChange={(e) => typeName(e.target.value)}
                />
              </label>
              {mode === "New list" && (
                <p>Include {selection.length} selected leads.</p>
              )}
              {duplicate && <p role="alert">Choose a unique list name.</p>}
            </>
          )}
          <div className="lt-line">
            <button
              className="primary"
              disabled={
                (mode === "New list" || mode === "Rename list") &&
                (!title || duplicate)
              }
            >
              <Check size={15} />
              {mode === "New list"
                ? "Create list"
                : mode === "Rename list"
                  ? "Save name"
                  : mode === "Delete list"
                    ? "Confirm deletion"
                    : "Add selected"}
            </button>
            <button
              type="button"
              className="lt-plain"
              onClick={() => dialog.current?.close()}
            >
              <X size={14} />
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
