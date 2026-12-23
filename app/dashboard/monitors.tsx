import {
  useState,
  useRef,
  type FormEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Plus, Radio } from "lucide-react";
import { evaluate, scan, type Report, type Watch } from "./insights";
import { opportunities } from "./opportunities";
export const blank: Watch = {
  name: "",
  query: "",
  kind: "",
  country: "",
  budget: 0,
  fit: 0,
  intent: 0,
  paused: false,
  checked: false,
  previous: [],
  fresh: [],
  group: "",
};
type Props = {
  report: Report;
  group: string;
  paused: boolean;
  list: Watch[];
  update: Dispatch<SetStateAction<Watch[]>>;
  active: number;
  pick: (index: number) => void;
};
export function Monitors({
  report,
  group,
  paused,
  list,
  update,
  active,
  pick,
}: Props) {
  const [editing, setEditing] = useState(-1),
    [draft, setDraft] = useState(blank),
    [message, tell] = useState("");
  const modal = useRef<HTMLDialogElement>(null);
  const selected = list[active];
  function open(index: number) {
    setEditing(index);
    setDraft(list[index] ?? blank);
    modal.current?.showModal();
  }
  function run(index: number) {
    const w = scan(list[index], report, paused, group);
    update(list.map((old, i) => (i === index ? w : old)));
    pick(index);
    tell(
      w.name +
        " · " +
        w.previous.length +
        " matches · " +
        w.fresh.length +
        " new since last scan",
    );
  }
  function save(e: FormEvent) {
    e.preventDefault();
    const watch = {
      ...blank,
      ...draft,
      name: draft.name.trim(),
      query: draft.query.trim(),
      previous: [],
      fresh: [],
      checked: false,
      group,
    };
    update(
      editing < 0
        ? [...list, watch]
        : list.map((w, i) => (i === editing ? watch : w)),
    );
    pick(editing < 0 ? list.length : editing);
    tell("Saved for this session. Run a scan to compare results.");
    modal.current?.close();
  }
  const invalid =
    !draft.name.trim() ||
    list.some(
      (w, i) =>
        i !== editing &&
        w.name.toLowerCase() === draft.name.trim().toLowerCase(),
    );
  return (
    <section className="surface watches">
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <h2>
          <Radio size={18} /> Signal monitors
        </h2>
        <button className="primary" onClick={() => open(-1)}>
          <Plus size={15} />
          New monitor
        </button>
      </div>
      <p>
        Save a search and scan the 32 fictional records on demand. No background
        tracking. Scores use {report.profile}.
      </p>
      <div className="watch-pills">
        <button
          aria-pressed={active === -1}
          onClick={() => {
            pick(-1);
            tell("");
          }}
        >
          All signals
        </button>
        {list.map((w, i) => (
          <button
            key={w.name}
            aria-pressed={active === i}
            onClick={() => {
              pick(i);
              tell("");
            }}
          >
            {w.name} · {evaluate(w, report).length}
            {w.paused ? " · Paused" : ""}
          </button>
        ))}
      </div>
      {selected && (
        <>
          <p>
            {[
              selected.query,
              selected.country,
              selected.kind,
              selected.budget
                ? "From ₹" + selected.budget.toLocaleString("en-IN")
                : "",
              "Fit ≥ " + selected.fit,
              "Intent ≥ " + selected.intent,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="watch-pills">
            <button
              disabled={paused || selected.paused}
              onClick={() => run(active)}
            >
              Run scan
            </button>
            <button
              onClick={() => {
                update(
                  list.map((w, i) =>
                    i === active ? { ...w, paused: !w.paused } : w,
                  ),
                );
                tell("");
              }}
            >
              {selected.paused ? "Resume monitor" : "Pause monitor"}
            </button>
            <button onClick={() => open(active)}>Edit monitor</button>
            <button
              onClick={() => {
                update(list.filter((_, i) => i !== active));
                pick(-1);
                tell("Monitor removed.");
              }}
            >
              Remove monitor
            </button>
          </div>
          {selected.checked && !message && (
            <p>
              Last scan · {selected.previous.length} matches ·{" "}
              {selected.fresh.length} new
            </p>
          )}
          {selected.checked && selected.group !== group && (
            <p>Targeting has changed. Scan again for this profile.</p>
          )}
        </>
      )}
      <div role="status">{message}</div>
      <dialog className="surface" aria-label="Signal monitor" ref={modal}>
        <form className="flow-form" onSubmit={save}>
          <h2>{editing < 0 ? "New" : "Edit"} monitor</h2>
          <label>
            Monitor name
            <input
              autoFocus
              required
              maxLength={40}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Keywords · match any
            <input
              placeholder="Shopify, redesign"
              maxLength={140}
              value={draft.query}
              onChange={(e) => setDraft({ ...draft, query: e.target.value })}
            />
          </label>
          <div className="icp-grid">
            {(["kind", "country"] as const).map((key) => (
              <label key={key}>
                {key === "kind" ? "Signal type" : "Country"}
                <select
                  value={draft[key]}
                  onChange={(e) =>
                    setDraft({ ...draft, [key]: e.target.value })
                  }
                >
                  <option value="">Any</option>
                  {Array.from(
                    new Set(
                      opportunities.map((l) =>
                        key === "kind" ? l.signal : l.location,
                      ),
                    ),
                  ).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            {(["budget", "fit", "intent"] as const).map((key) => (
              <label key={key}>
                Minimum {key}
                {key === "budget" ? " (₹)" : ""}
                <input
                  type="number"
                  min="0"
                  max={key === "budget" ? 999999999 : 100}
                  value={draft[key] || ""}
                  placeholder="0"
                  onChange={(e) =>
                    setDraft({ ...draft, [key]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </div>
          <p>{evaluate(draft, report).length} matching signals</p>
          {invalid && draft.name && (
            <p role="alert">Choose a unique, nonblank name.</p>
          )}
          <div className="flex items-center gap-4">
            <button className="primary" disabled={invalid}>
              Save monitor
            </button>
            <button type="button" onClick={() => modal.current?.close()}>
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
