import { productClient } from "../../server/product";
import "./outcomes.css";

const labels = {
  imported: "Imported",
  qualified: "Qualified",
  archived: "Archived",
  approved: "Content approved",
  crm: "In CRM",
  won: "Won",
};
const metrics = Object.keys(labels) as (keyof typeof labels)[];
const signalLabels = { hiring: "Hiring", news: "News", website: "Website" };

type Snapshot = Record<keyof typeof labels, number> & {
  signals: {
    kind: keyof typeof signalLabels;
    leads: number;
    qualified: number;
    won: number;
  }[];
};

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<Snapshot>;
  return (
    metrics.every((key) => count(row[key])) &&
    Array.isArray(row.signals) &&
    row.signals.every(
      (s) =>
        s &&
        Object.hasOwn(signalLabels, s.kind) &&
        count(s.leads) &&
        count(s.qualified) &&
        count(s.won),
    )
  );
}

async function loadOutcomes() {
  try {
    const client = await productClient();
    if (!client) return null;
    const { data, error } = await client.rpc("product_outcomes");
    return !error && isSnapshot(data) ? data : null;
  } catch {
    // Never replace unavailable data with empty or fabricated totals.
    return null;
  }
}

export async function Outcomes() {
  const report = await loadOutcomes();
  return (
    <section
      id="lead-outcomes"
      className="product-card lead-outcomes"
      aria-labelledby="outcomes-heading"
    >
      <h2 id="outcomes-heading">Lead outcomes</h2>
      {!report ? (
        <p>
          Counts are unavailable. Check workspace access and database setup.
        </p>
      ) : (
        <>
          <p>
            Current CSV leads with active source permission. Each lead counts
            once per metric. Mock leads are excluded.
          </p>
          <dl>
            {metrics.map((key) => (
              <div key={key}>
                <dt>{labels[key]}</dt>
                <dd>{report[key].toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>
          <details>
            <summary>Compare buyer signals</summary>
            {report.signals.length ? (
              <>
                <p>
                  Only current, permitted observations count. A lead may appear
                  under several signals.
                </p>
                <ul>
                  {report.signals.map((s) => (
                    <li key={s.kind}>
                      <strong>{signalLabels[s.kind]}</strong>
                      <span>
                        {s.leads} imported · {s.qualified} qualified · {s.won}{" "}
                        won
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>No current buyer signals for this group.</p>
            )}
            <p>
              Content approved counts leads with a current owner decision on at
              least one draft. It grants no sending rights. Won reflects the
              current CRM stage.
            </p>
          </details>
          <p className="outcomes-unavailable">
            Sends, deliveries, replies, meetings and payments are unavailable.
          </p>
        </>
      )}
    </section>
  );
}
