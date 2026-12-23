import { type Deal, type RequestItem, forecast } from "./model";
import { opportunities } from "./opportunities";
export function Funnel({
  requests,
  deals,
}: {
  requests: RequestItem[];
  deals: Deal[];
}) {
  const pitches = requests.filter((r) => r.kind === "Pitch");
  const submitted = new Set(pitches.map((p) => p.sourceId));
  const approved = new Set(
    pitches.filter((p) => p.status === "Approved").map((p) => p.sourceId),
  );
  const linked = deals.filter((d) => approved.has(d.accountId));
  const counts = [
    opportunities.length,
    submitted.size,
    approved.size,
    new Set(linked.map((d) => d.accountId)).size,
    new Set(linked.filter((d) => d.stage === 3).map((d) => d.accountId)).size,
  ];
  return (
    <section className="surface funnel" aria-label="Conversion funnel">
      <h2>Conversion funnel</h2>
      <p>
        Unique leads in this session · Percentages compare consecutive stages.
        Archived approvals and unrelated CRM records are excluded.
      </p>
      {[
        "Discovered",
        "Pitch submitted",
        "Currently approved",
        "Deal created",
        "Won",
      ].map((name, i) => (
        <div key={name}>
          <span>{name}</span>
          <progress value={counts[i]} max={counts[0]} aria-label={name} />
          <strong>{counts[i]}</strong>
          <span>
            {i && counts[i - 1]
              ? Math.round((counts[i] * 100) / counts[i - 1]) + "%"
              : "—"}
          </span>
        </div>
      ))}
      <p>
        Weighted forecast for linked open deals · ₹
        {forecast(linked).toLocaleString("en-IN")}
      </p>
    </section>
  );
}
