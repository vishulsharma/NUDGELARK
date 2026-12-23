"use client";

import {
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type FormEvent,
} from "react";
import {
  BadgeCheck,
  BookOpen,
  BriefcaseBusiness,
  Building2,
  ChevronRight,
  Crosshair,
  MessageSquareText,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import { generalICP } from "./model";
import type { Profile, Sample, Fact, ICP } from "./model";
import { assess, opportunities } from "./opportunities";
import "./intelligence.css";

type Setter<T> = Dispatch<SetStateAction<T>>;
type Props = {
  view: string;
  profile: Profile;
  samples: Sample[];
  facts: Fact[];
  setProfile: Setter<Profile>;
  setSamples: Setter<Sample[]>;
  setFacts: Setter<Fact[]>;
};

const panels = [
  {
    title: "Agency",
    icon: Building2,
    fields: ["name", "location", "services", "strengths"],
  },
  { title: "Ideal customers", icon: Crosshair, fields: ["target", "minimum"] },
  {
    title: "Sales preferences",
    icon: MessageSquareText,
    fields: ["availability", "capacity", "tone"],
  },
] as const;

const labels = {
  name: "Agency name",
  location: "Location",
  services: "Services (comma separated)",
  target: "Ideal customers",
  strengths: "Agency strengths",
  capacity: "Weeks until available",
  minimum: "Minimum project budget (₹)",
  availability: "Availability",
  tone: "Pitch tone",
};

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const clean = (s: string) => s.trim().replace(/\s+/g, " ");
const keyFor = (s: string) => clean(s).toLowerCase();

function ProfileForm({
  profile,
  setProfile,
  close,
}: Pick<Props, "profile" | "setProfile"> & {
  close: (message?: string) => void;
}) {
  const [values, setValues] = useState({
    ...profile,
    minimum: String(profile.minimum),
    capacity: String(profile.capacity),
  });
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const first = useRef<HTMLInputElement>(null);
  const availability = useRef<HTMLSelectElement>(null);
  const panel = panels[step];
  const last = step === panels.length - 1;

  function go(next: number) {
    setError("");
    setStep(next);
    requestAnimationFrame(() =>
      (first.current ?? availability.current)?.focus(),
    );
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const services = values.services.split(",").map(clean).filter(Boolean);
    if (panel.fields.some((k) => !values[k].trim()) || !services.length) {
      setError("Fill in every field with a value.");
      return;
    }
    if (!last) {
      go(step + 1);
      return;
    }
    setProfile({
      ...profile,
      capacity: Number(values.capacity),
      strengths: clean(values.strengths),
      name: clean(values.name),
      services: [...new Set(services)].join(", "),
      location: clean(values.location),
      target: clean(values.target),
      minimum: Number(values.minimum),
      availability: clean(values.availability),
      tone: clean(values.tone),
    });
    close("Profile saved for this session.");
  }
  return (
    <form onSubmit={submit} autoComplete="off">
      <div className="intel-row">
        <h2 id="intel-title">Edit profile</h2>
        <button
          type="button"
          className="intel-close"
          aria-label="Cancel"
          onClick={() => close()}
        >
          <X size={18} />
        </button>
      </div>
      <div>
        <strong aria-live="polite">
          {step + 1} of 3 · {panel.title}
        </strong>
        <div className="intel-steps" aria-hidden="true">
          {panels.map((p, i) => (
            <span key={p.title} className={i <= step ? "filled" : ""} />
          ))}
        </div>
        <p>Use fictional details only. Changes apply after the final step.</p>
      </div>
      {panel.fields.map((field, i) => (
        <label key={field}>
          {labels[field]}
          {field === "availability" ? (
            <select
              ref={availability}
              value={values.availability}
              onChange={(e) =>
                setValues({ ...values, availability: e.target.value })
              }
            >
              <option>Unconfirmed</option>
              <option>Available</option>
            </select>
          ) : (
            <input
              required
              ref={!i ? first : undefined}
              value={values[field]}
              type={
                field === "minimum" || field === "capacity" ? "number" : "text"
              }
              min={field === "minimum" || field === "capacity" ? 0 : undefined}
              max={
                field === "minimum"
                  ? 999999999
                  : field === "capacity"
                    ? 520
                    : undefined
              }
              maxLength={field === "name" ? 40 : 120}
              list={field === "tone" ? "intel-tones" : undefined}
              onChange={(e) => {
                setValues({ ...values, [field]: e.target.value });
                setError("");
              }}
            />
          )}
        </label>
      ))}
      {last && (
        <p>
          Use 0 for immediate availability. Choose Unconfirmed when capacity is
          unknown. This leaves the timing check open.
        </p>
      )}
      <datalist id="intel-tones">
        <option>Warm and concise</option>
        <option>Professional</option>
        <option>Conversational</option>
      </datalist>

      {error && (
        <p className="intel-error" role="alert">
          {error}
        </p>
      )}
      <div className="intel-actions">
        <button
          className="intel-quiet"
          type="button"
          onClick={() => (step ? go(step - 1) : close())}
        >
          {step ? "Back" : "Discard changes"}
        </button>
        <button className="primary">
          {last ? "Save profile" : "Next"}
          {!last && <ChevronRight size={16} />}
        </button>
      </div>
    </form>
  );
}

type Entry = Pick<Fact, "title" | "body" | "verified"> &
  Partial<Pick<Fact, "category" | "citation">> &
  Pick<Sample, "service" | "industry" | "keywords" | "outcome">;

function EntryForm({
  project,
  serviceOptions,
  entries,
  index,
  save,
  close,
}: {
  project: boolean;
  serviceOptions: string[];
  entries: Entry[];
  index: number;
  save: (entry: Entry) => void;
  close: () => void;
}) {
  const [entry, setEntry] = useState<Entry>(
    entries[index] ?? {
      title: "",
      body: "",
      service: "",
      category: "General",
      citation: "Studio North · Demo handbook",
      verified: false,
    },
  );
  const [error, setError] = useState("");
  function change(field: Exclude<keyof Entry, "verified">, value: string) {
    setEntry({ ...entry, [field]: value, verified: false });
    setError("");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = clean(entry.title),
      body = entry.body.trim(),
      service = clean(entry.service);
    if (
      !title ||
      !body ||
      (project && !service) ||
      (!project && (!entry.category?.trim() || !entry.citation?.trim()))
    ) {
      setError("Enter text in every field.");
      return;
    }
    if (
      entries.some(
        (other, i) => index !== i && keyFor(other.title) === keyFor(title),
      )
    ) {
      setError(
        project
          ? "This project name is already in use."
          : "This article title is already in use.",
      );
      return;
    }
    save({
      ...entry,
      title,
      body,
      service,
      industry: clean(entry.industry ?? ""),
      outcome: clean(entry.outcome ?? ""),
      keywords: csv(entry.keywords ?? ""),
    });
  }
  return (
    <form onSubmit={submit} autoComplete="off">
      <div className="intel-row">
        <h2 id="intel-title">
          {index < 0 ? "Add" : "Edit"} {project ? "project" : "article"}
        </h2>
        <button
          type="button"
          className="intel-close"
          aria-label="Close editor"
          onClick={close}
        >
          <X size={18} />
        </button>
      </div>
      <p>
        Fictional content only. Editing any field clears verification until you
        review it again.
      </p>
      <label>
        {project ? "Project name" : "Article title"}
        <input
          value={entry.title}
          maxLength={60}
          required
          onChange={(e) => change("title", e.target.value)}
        />
      </label>
      {project && (
        <label>
          Service
          <input
            value={entry.service}
            maxLength={40}
            list="intel-services"
            aria-label="Service"
            required
            onChange={(e) => change("service", e.target.value)}
          />
          <datalist id="intel-services">
            {serviceOptions.map((service) => (
              <option key={service}>{service}</option>
            ))}
          </datalist>
        </label>
      )}
      <label>
        {project ? "Project summary" : "Answer"}
        <textarea
          value={entry.body}
          maxLength={project ? 280 : 600}
          required
          onChange={(e) => change("body", e.target.value)}
          placeholder={
            project
              ? "A mobile storefront for a coffee roaster"
              : "What can the team share with a buyer?"
          }
        />
      </label>
      {project && (
        <>
          <div className="intel-pair">
            <label>
              Industry
              <input
                list="intel-industry"
                value={entry.industry ?? ""}
                maxLength={48}
                onChange={(e) => change("industry", e.target.value)}
              />
            </label>
            <Choices id="intel-industry" values={industries} />
            <label>
              Keywords
              <input
                value={entry.keywords ?? ""}
                placeholder="Mobile, checkout"
                maxLength={120}
                onChange={(e) => change("keywords", e.target.value)}
              />
            </label>
          </div>
          <label>
            Project outcome
            <input
              value={entry.outcome ?? ""}
              placeholder="Describe a result supported by this example"
              maxLength={140}
              onChange={(e) => change("outcome", e.target.value)}
            />
          </label>
          <p>
            These optional details help rank similar work. Verify the summary
            and outcome before marking this example eligible.
          </p>
        </>
      )}
      {!project && (
        <>
          <label>
            Category
            <input
              required
              maxLength={50}
              value={entry.category}
              onChange={(e) => change("category", e.target.value)}
            />
          </label>
          <label>
            Source citation
            <input
              required
              maxLength={120}
              value={entry.citation}
              onChange={(e) => change("citation", e.target.value)}
            />
          </label>
          <p>
            Use fictional source labels only. Draft suggestions use verified
            answers shorter than 220 characters.
          </p>
        </>
      )}
      <label className="intel-check">
        <input
          type="checkbox"
          checked={entry.verified}
          onChange={(e) => setEntry({ ...entry, verified: e.target.checked })}
        />
        Verified for use in demo drafts
      </label>
      {error && (
        <p className="intel-error" role="alert">
          {error}
        </p>
      )}
      <div className="intel-actions">
        <button type="button" className="intel-quiet" onClick={close}>
          Cancel
        </button>
        <button className="primary">
          Save {project ? "project" : "article"}
        </button>
      </div>
    </form>
  );
}

function replaceOrAdd<T>(list: T[], index: number, value: T) {
  return index < 0
    ? [...list, value]
    : list.map((old, i) => (i === index ? value : old));
}

export function Intelligence({
  view,
  profile,
  samples,
  facts,
  setProfile,
  setSamples,
  setFacts,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [category, filter] = useState("");
  const brain = view === "Business Brain";
  const project = view === "Portfolio";
  const entries: Entry[] = project
    ? samples.map((s) => ({
        title: s.name,
        body: s.detail,
        service: s.service,
        verified: s.verified,
        industry: s.industry,
        keywords: s.keywords,
        outcome: s.outcome,
      }))
    : facts.map((f) => ({ ...f, service: "" }));
  const matches = entries
    .map((entry, index) => ({ ...entry, index }))
    .filter(
      (e) =>
        keyFor(
          [
            e.title,
            e.body,
            e.service,
            e.industry,
            e.keywords,
            e.outcome,
            e.category,
            e.citation,
          ].join(" "),
        ).includes(keyFor(query)) &&
        (!category || e.category === category),
    );
  const Icon = project ? BriefcaseBusiness : BookOpen;
  const action = brain
    ? "Edit profile"
    : project
      ? "Add project"
      : "Add article";
  const count = entries.filter((e) => e.verified).length;
  function open(index: number) {
    setNotice("");
    setEditing(index);
    modal.current?.showModal();
    requestAnimationFrame(() => modal.current?.querySelector("input")?.focus());
  }
  function close(message = "") {
    modal.current?.close();
    setNotice(message);
  }
  function save(entry: Entry) {
    if (editing === null) return;
    const { title, service, body, verified } = entry;
    const id = crypto.randomUUID();
    if (project)
      setSamples((prev) =>
        replaceOrAdd(prev, editing, {
          id: prev[editing]?.id ?? id,
          version: (prev[editing]?.version ?? 0) + 1,
          name: title,
          detail: body,
          industry: entry.industry,
          keywords: entry.keywords,
          outcome: entry.outcome,
          service,
          verified,
        }),
      );
    else
      setFacts((prev) =>
        replaceOrAdd(prev, editing, {
          title,
          body,
          verified,
          id: prev[editing]?.id ?? id,
          version: (prev[editing]?.version ?? 0) + 1,
          category: entry.category!.trim(),
          citation: entry.citation!.trim(),
          history: prev[editing]
            ? [
                ...prev[editing].history,
                {
                  title: prev[editing].title,
                  body: prev[editing].body,
                  category: prev[editing].category,
                  citation: prev[editing].citation,
                  verified: prev[editing].verified,
                  version: prev[editing].version,
                },
              ]
            : [],
        }),
      );
    filter("");
    setQuery("");
    close(
      verified
        ? "Saved and marked verified for this demo."
        : "Saved as a draft for review.",
    );
  }
  return (
    <section className="intel">
      <div className="surface intel-ribbon">
        <div>
          <h2>
            {brain
              ? profile.name
              : count + " of " + entries.length + " verified"}
          </h2>
          <p>
            {brain
              ? "Review your agency, ideal customers and sales preferences."
              : "Only verified entries are eligible for demo drafts."}
          </p>
        </div>
        <button className="primary" onClick={() => open(-1)}>
          {brain ? <Pencil size={16} /> : <Plus size={16} />}
          {action}
        </button>
      </div>
      {notice && (
        <div role="status" className="intel-notice">
          {notice}
        </div>
      )}
      {brain ? (
        <>
          <div className="intel-grid">
            {panels.map(({ title, icon: Glyph, fields }) => (
              <section key={title} className="surface intel-tile">
                <Glyph className="intel-ico" size={20} />
                <h2>{title}</h2>
                <dl>
                  {fields.map((field) => (
                    <div key={field}>
                      <dt>
                        {field === "services" ? "Services" : labels[field]}
                      </dt>
                      <dd>
                        {field === "minimum"
                          ? money.format(profile.minimum)
                          : field === "capacity"
                            ? keyFor(profile.availability) === "unconfirmed"
                              ? "Unknown"
                              : profile.capacity === 0
                                ? "Ready now"
                                : profile.capacity === 1
                                  ? "1 week"
                                  : profile.capacity + " weeks"
                            : profile[field]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <Targets
            profile={profile}
            setProfile={setProfile}
            samples={samples}
          />
        </>
      ) : (
        <>
          {!project && (
            <label className="kb-filter">
              Category filter
              <select value={category} onChange={(e) => filter(e.target.value)}>
                <option value="">All categories</option>
                {[...new Set(facts.map((f) => f.category))].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          <div className="intel-search">
            <Search size={18} />
            <input
              type="search"
              aria-label={project ? "Search projects" : "Search articles"}
              placeholder={
                project
                  ? "Search projects and services"
                  : "Search articles and answers"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setNotice("");
              }}
            />
          </div>
          <div className="intel-grid">
            {matches.map((entry) => (
              <section key={entry.index} className="surface intel-tile">
                <div className="intel-row">
                  <Icon className="intel-ico" size={20} />
                  <span
                    className={
                      "intel-chip" + (entry.verified ? " verified" : "")
                    }
                  >
                    {entry.verified ? (
                      <>
                        <BadgeCheck size={15} /> Verified
                      </>
                    ) : (
                      "Draft"
                    )}
                  </span>
                </div>
                <div>
                  <h2>{entry.title}</h2>
                  <p>{entry.body}</p>
                  {!project && (
                    <>
                      <p className="kb-source">
                        {entry.category} · v{facts[entry.index].version} ·{" "}
                        {entry.citation}
                      </p>
                      {facts[entry.index].history.length > 0 && (
                        <details className="kb-history">
                          <summary>
                            Version history ({facts[entry.index].history.length}
                            )
                          </summary>
                          {[...facts[entry.index].history]
                            .reverse()
                            .map((a) => (
                              <div key={a.version}>
                                <strong>
                                  v{a.version} · {a.title}
                                </strong>
                                <p>{a.body}</p>
                                <small>
                                  {a.category} · {a.citation} ·{" "}
                                  {a.verified ? "Verified" : "Draft"}
                                </small>
                              </div>
                            ))}
                        </details>
                      )}
                    </>
                  )}
                  {entry.outcome && (
                    <p>
                      <b>Result</b> · {entry.outcome}
                    </p>
                  )}
                  {(entry.industry || entry.keywords) && (
                    <div className="intel-tags">
                      {[
                        ...new Set(
                          [entry.industry, ...(entry.keywords ?? "").split(",")]
                            .map((v) => v?.trim())
                            .filter(Boolean),
                        ),
                      ].map((term) => (
                        <span key={term}>{term}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="intel-tail intel-row">
                  <span className="intel-subtle">
                    {project ? entry.service : "Team guidance"}
                  </span>
                  <button
                    className="intel-quiet"
                    aria-label={"Edit " + entry.title}
                    onClick={() => open(entry.index)}
                  >
                    <Pencil size={14} /> Edit
                  </button>
                </div>
              </section>
            ))}
          </div>
          {!matches.length && (
            <div className="surface intel-row">
              <b>{project ? "No projects found" : "No articles found"}</b>
              {query && (
                <button
                  className="intel-quiet"
                  onClick={() => {
                    setQuery("");
                    filter("");
                  }}
                >
                  Clear search
                </button>
              )}
            </div>
          )}
        </>
      )}
      <dialog
        ref={modal}
        className="intel-editor"
        aria-labelledby="intel-title"
        onClose={() => setEditing(null)}
      >
        {editing !== null &&
          (brain ? (
            <ProfileForm
              profile={profile}
              setProfile={setProfile}
              close={close}
            />
          ) : (
            <EntryForm
              project={project}
              serviceOptions={profile.services.split(",").map(clean)}
              entries={entries}
              index={editing}
              save={save}
              close={() => close()}
            />
          ))}
      </dialog>
    </section>
  );
}

const csv = (text: string) =>
  [...new Set(text.split(",").map(clean).filter(Boolean))].join(", ");
const industries = Array.from(new Set(opportunities.map((l) => l.industry)));
function Choices({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}
const fields = {
  name: "Profile name",
  industries: "Industries",
  locations: "Countries",
  roles: "Buyer roles",
  services: "Target services",
  exclusions: "Exclusions",
  minSize: "Min employees",
  maxSize: "Max employees",
  minimum: "Minimum budget (₹)",
};
function Targets({
  profile,
  setProfile,
  samples,
}: Pick<Props, "profile" | "setProfile" | "samples">) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, pick] = useState(-1),
    [error, fail] = useState(""),
    [remove, deleting] = useState(false);
  const current = profile.icps[index] ?? { ...generalICP, name: "" };
  function open(i: number, del = false) {
    dialog.current?.querySelector("form")?.reset();
    pick(i);
    fail("");
    deleting(del);
    dialog.current?.showModal();
    requestAnimationFrame(() =>
      dialog.current?.querySelector("input")?.focus(),
    );
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (remove) {
      const icps = profile.icps.filter((_, i) => i !== index);
      if (!icps.length) return;
      setProfile({
        ...profile,
        icps,
        activeICP:
          current.name === profile.activeICP ? icps[0].name : profile.activeICP,
      });
    } else {
      const data = new FormData(e.currentTarget);
      const entry = Object.fromEntries(
        Object.entries(current)
          .filter(([k]) => k in fields)
          .map(([k, v]) => [
            k,
            typeof v === "number"
              ? Number(data.get(k))
              : k === "name"
                ? clean(String(data.get(k)))
                : csv(String(data.get(k))),
          ]),
      ) as ICP;
      entry.id = index < 0 ? crypto.randomUUID() : current.id;
      entry.version = index < 0 ? 1 : current.version + 1;
      if (
        !entry.name ||
        profile.icps.some(
          (p, i) => i !== index && keyFor(p.name) === keyFor(entry.name),
        )
      )
        return fail("Use a unique, nonblank profile name.");
      if (entry.minSize > entry.maxSize)
        return fail("Minimum team size must not exceed maximum.");
      setProfile({
        ...profile,
        icps: replaceOrAdd(profile.icps, index, entry),
        activeICP:
          current.name === profile.activeICP ? entry.name : profile.activeICP,
      });
    }
    dialog.current?.close();
  }
  return (
    <section className="surface targets">
      <div className="intel-row">
        <h2>Ideal customer profiles</h2>
        <button className="primary" onClick={() => open(-1)}>
          <Plus size={15} />
          Add customer profile
        </button>
      </div>
      <p>
        One active profile guides matching at a time. Changes refresh draft
        suggestions and require fresh approval.
      </p>
      {profile.icps.map((p, i) => {
        const selected = p.name === profile.activeICP;
        const count = opportunities.filter(
          (o) =>
            assess(o, { ...profile, activeICP: p.name }, samples).fit ===
            "Strong fit",
        ).length;
        return (
          <div key={p.name} className="target-line">
            <div>
              <b>{p.name}</b>{" "}
              {selected && <span className="intel-chip verified">Active</span>}
              <p>
                {[p.industries, p.locations, p.roles, p.services]
                  .filter(Boolean)
                  .join(" · ") || "All industries and markets"}{" "}
                · {p.minSize}–{p.maxSize} employees ·{" "}
                {money.format(Math.max(profile.minimum, p.minimum))} minimum
              </p>
              {p.exclusions && <p>Exclude · {p.exclusions}</p>}
              <strong>{count} strong matches</strong>
            </div>
            <div className="flex gap-3 flex-wrap">
              {!selected && (
                <button
                  className="outline-action"
                  aria-label={"Use " + p.name}
                  onClick={() => setProfile({ ...profile, activeICP: p.name })}
                >
                  Use profile
                </button>
              )}
              <button aria-label={"Edit " + p.name} onClick={() => open(i)}>
                Edit
              </button>
              {profile.icps.length > 1 && (
                <button
                  aria-label={"Delete " + p.name}
                  onClick={() => open(i, true)}
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        );
      })}
      <dialog
        className="intel-editor"
        ref={dialog}
        aria-label="Customer profile"
      >
        <form
          key={index + String(remove) + profile.icps.length}
          onSubmit={submit}
          autoComplete="off"
        >
          <h2>
            {remove
              ? "Delete " + current.name + "?"
              : index < 0
                ? "Add customer profile"
                : "Edit customer profile"}
          </h2>
          {!remove && (
            <>
              <p>
                Use comma-separated exact matches or leave blank for all.
                Exclusions match phrases. The higher budget minimum applies.
              </p>
              <div className="icp-grid">
                {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => {
                  const numeric = typeof current[k] === "number";
                  return (
                    <label key={k}>
                      {fields[k]}
                      <input
                        required={k === "name" || numeric}
                        type={numeric ? "number" : "text"}
                        name={k}
                        min={k === "minimum" ? 0 : 1}
                        max={k === "minimum" ? 999999999 : 10000}
                        maxLength={k === "name" ? 36 : 140}
                        defaultValue={current[k]}
                        placeholder={
                          {
                            industries: "Retail, Design",
                            locations: "India, UK",
                            roles: "Founder",
                            services: "Shopify",
                            exclusions: "Full-time",
                          }[
                            k as
                              | "roles"
                              | "industries"
                              | "locations"
                              | "services"
                              | "exclusions"
                          ]
                        }
                      />
                    </label>
                  );
                })}
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="intel-actions">
            <button type="button" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="primary">
              {remove ? "Confirm deletion" : "Save customer profile"}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
