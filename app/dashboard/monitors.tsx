import {
  useState,
  useRef,
  type FormEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Plus, Radio, Clock3, ArrowRight } from "lucide-react";
import { evaluate, type Report, type Watch } from "./insights";
import { opportunities } from "./opportunities";

import "./leads-table.css";
const stream = [
  {
    id: "event-1",
    hour: 1,
    company: "Mango & Co.",
    competitor: "Cartpeak",
    text: "Asked for an alternative to Cartpeak’s mobile storefront templates.",
  },
  {
    id: "event-2",
    hour: 4,
    company: "Orbit Works",
    competitor: "Gridquill",
    text: "Comparing Gridquill with hosted portfolio platforms.",
  },
  {
    id: "event-3",
    hour: 8,
    company: "Fern Arcade",
    competitor: "Cartpeak",
    text: "Looking for a subscription checkout instead of Cartpeak’s current flow.",
  },
  {
    id: "event-4",
    hour: 12,
    company: "Helio Desk",
    competitor: "Gridquill",
    text: "Requested a replacement for a Gridquill conference page.",
  },
  {
    id: "event-5",
    hour: 18,
    company: "Terra Sib",
    competitor: "Cartpeak",
    text: "Exploring migration costs for a multilingual Cartpeak store.",
  },
  {
    id: "event-6",
    hour: 24,
    company: "Mintcap",
    competitor: "Gridquill",
    text: "Needs an alternative to a Gridquill document library.",
  },
]
  .map((item) => ({
    ...item,
    index: opportunities.findIndex((o) => o.company === item.company),
  }))
  .filter((item) => item.index >= 0);

export function monitorMatches(w: Watch, report: Report, clock: number) {
  const matches = evaluate(w, report);
  if (!w.competitor) return matches;
  const eligible = new Set(
    stream
      .filter((e) => e.hour <= clock && e.competitor === w.competitor)
      .map((e) => e.index),
  );
  return matches.filter((i) => eligible.has(i));
}
function check(
  w: Watch,
  report: Report,
  group: string,
  hour: number,
  scheduled: boolean,
): Watch {
  const previous = monitorMatches(w, report, hour);
  const sameProfile = w.group === group;
  const seen = new Set(sameProfile ? w.seenIds : []);
  const fresh = previous.filter((i) => !seen.has(opportunities[i].sourceId));
  const arrivals = stream
    .filter(
      (e) =>
        e.hour <= hour &&
        previous.includes(e.index) &&
        (!w.competitor || e.competitor === w.competitor),
    )
    .map((e) => e.id);
  const updates = arrivals.filter(
    (id) => !sameProfile || !w.arrivals?.includes(id),
  );
  const history = [
    { hour, scheduled, matches: previous.length, added: fresh.length, updates },
    ...(sameProfile ? (w.history ?? []) : []),
  ].slice(0, 12);
  return {
    ...w,
    group,
    previous,
    fresh,
    arrivals,
    history,
    checked: true,
    seenIds: previous.map((i) => opportunities[i].sourceId),
  };
}
const cadence = (w: Watch) => w.every ?? 6;
export const blank: Watch = {
  every: 6,
  competitor: "",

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
  clock: number;
  setClock: (hour: number) => void;
  openLead: (index: number) => void;
  report: Report;
  group: string;
  paused: boolean;
  list: Watch[];
  update: Dispatch<SetStateAction<Watch[]>>;
  active: number;
  pick: (index: number) => void;
};
export function Monitors({
  clock,
  setClock,
  openLead,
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
  function advance(hours: number) {
    if (paused) return;
    const until = clock + hours;
    let scans = 0,
      updates = 0;
    const next = list.map((w) => {
      if (w.paused || !cadence(w)) return w;
      let due = w.due ?? clock + cadence(w);
      let result = w;
      while (due <= until) {
        result = check(result, report, group, due, true);
        scans++;
        updates += result.history?.[0].updates.length ?? 0;
        due += cadence(w);
      }
      return { ...result, due };
    });
    update(next);
    setClock(until);
    tell(scans + " scheduled scans · " + updates + " competitor alerts");
  }
  function run(index: number) {
    if (paused || list[index].paused) return;
    const w = check(list[index], report, group, clock, false);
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
      id: draft.id ?? crypto.randomUUID(),
      due: clock + cadence(draft),
      arrivals: [],
      seenIds: [],
      history: [],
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
    tell("Monitor saved for this session.");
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
        Scan 32 fictional leads plus six competitor updates arriving over the
        first simulated day. Advance the clock to run due scans. No background
        activity. Scores use {report.profile}.
      </p>
      <div className="watch-clock">
        <Clock3 size={16} />
        <b>Demo clock · Hour {clock}</b>
        {[1, 6, 24].map((step) => (
          <button key={step} disabled={paused} onClick={() => advance(step)}>
            Advance {step} {step === 1 ? "hour" : "hours"}
          </button>
        ))}
      </div>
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
            {w.name} · {monitorMatches(w, report, clock).length}
            {w.paused
              ? " · Paused"
              : !cadence(w)
                ? " · Manual"
                : " · Every " + cadence(w) + "h"}
          </button>
        ))}
      </div>
      {selected && (
        <>
          <p>
            {[
              selected.competitor && "Mentions " + selected.competitor,
              selected.query,
              selected.country,
              selected.kind,
              selected.budget
                ? "From ₹" + selected.budget.toLocaleString("en-IN")
                : "",
              "Fit ≥ " + selected.fit,
              "Intent ≥ " + selected.intent,
              !selected.paused &&
                !!cadence(selected) &&
                "Next scan at hour " +
                  (selected.due ?? clock + cadence(selected)),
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
                    i === active
                      ? { ...w, paused: !w.paused, due: clock + cadence(w) }
                      : w,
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
          {selected.checked && selected.group === group && (
            <>
              <div className="watch-log">
                {selected.arrivals?.length ? (
                  <>
                    <strong>Competitor updates</strong>
                    <ol>
                      {stream
                        .filter((e) => selected.arrivals?.includes(e.id))
                        .reverse()
                        .map((e) => (
                          <li key={e.id}>
                            <small>
                              Hour {e.hour} · {e.competitor} · Fictional mention
                            </small>
                            <div>{e.text}</div>
                            <button onClick={() => openLead(e.index)}>
                              Review {e.company}
                              <ArrowRight size={14} />
                            </button>
                          </li>
                        ))}
                    </ol>
                  </>
                ) : (
                  <p>No competitor updates in the latest scan.</p>
                )}
                <details>
                  <summary>
                    Recent scans ({selected.history?.length ?? 0})
                  </summary>
                  <ol>
                    {selected.history?.map((entry, index) => (
                      <li key={index}>
                        Hour {entry.hour} ·{" "}
                        {entry.scheduled ? "Scheduled" : "Manual"} ·{" "}
                        {entry.matches} matches · {entry.added} new leads ·{" "}
                        {entry.updates.length} alerts
                      </li>
                    ))}
                  </ol>
                </details>
              </div>
            </>
          )}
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
            <label>
              Scan frequency
              <select
                value={cadence(draft)}
                onChange={(e) =>
                  setDraft({ ...draft, every: Number(e.target.value) })
                }
              >
                <option value="0">Manual only</option>
                {[1, 6, 24].map((h) => (
                  <option key={h} value={h}>
                    Every {h} {h === 1 ? "hour" : "hours"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Competitor
              <select
                value={draft.competitor ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, competitor: e.target.value })
                }
              >
                <option value="">All leads</option>
                <option>Cartpeak</option>
                <option>Gridquill</option>
              </select>
            </label>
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
          <p>
            {monitorMatches(draft, report, clock).length} matching signals at
            hour {clock}
          </p>
          {draft.competitor && (
            <p>
              Only leads with a matching fictional mention are included.
              Keywords filter the original lead brief.
            </p>
          )}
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
