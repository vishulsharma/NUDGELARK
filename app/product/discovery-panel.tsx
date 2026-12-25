import type { productClient } from "../../server/product";
import { acceptDiscoveryLead, saveDiscoveryBrief, setDiscoveryEnabled } from "./discovery-actions";
import { DiscoveryClock } from "./discovery-clock";

type Client = NonNullable<Awaited<ReturnType<typeof productClient>>>;
type Props = { client: Client; workspaceId: string; canEdit: boolean; asOf: string };
const formatTime = (date: string) =>
  new Date(date).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export async function DiscoveryPanel({ client, workspaceId, canEdit, asOf }: Props) {
  const { data: brief, error: briefError } = await client.from("agency_discovery_briefs")
    .select("revision, service, freshness_days, enabled, next_scan_at, last_scan_at")
    .eq("workspace_id", workspaceId).maybeSingle();
  const { data: suggestions, error: shortlistError } = brief && !briefError
    ? await client.from("agency_discovery_shortlist")
      .select("id, company, domain, service, signal_kind, headline, evidence_reference, observed_at, expires_at, handed_off_lead_id")
      .eq("workspace_id", workspaceId).eq("brief_revision", brief.revision)
      .gt("expires_at", asOf).order("observed_at", { ascending: false }).limit(25)
    : { data: null, error: null };
  return (
    <section id="offline-discovery" className="product-card" aria-labelledby="offline-discovery-title">
      <h2 id="offline-discovery-title">Offline discovery shortlist</h2>
      <p>Find matches from fictional company signals. Due scans run while an editor has this workspace open.</p>
      {briefError || shortlistError ? <p role="alert">Discovery data could not load. Reload the workspace to retry.</p> : (
        <>
          {canEdit && (
            <form action={saveDiscoveryBrief} className="product-review">
              <label>Discovery service
                <select name="discovery_service" defaultValue={brief?.service ?? "Website redesign"}>
                  <option>Website redesign</option><option>Search optimization</option>
                </select>
              </label>
              <label>Signal age
                <select name="discovery_freshness" defaultValue={brief?.freshness_days ?? 7}>
                  <option value={1}>Last day</option><option value={7}>Last 7 days</option><option value={14}>Last 14 days</option>
                </select>
              </label>
              <button type="submit">Save discovery brief</button>
            </form>
          )}
          {brief ? (
            <>
              <p>Brief {brief.revision} · {brief.service} · Last {brief.freshness_days} days</p>
              <p>{brief.enabled
                ? brief.last_scan_at ? "Last scan " + formatTime(brief.last_scan_at) + " IST" : "First scan is due"
                : "Discovery scans paused"}</p>
              {canEdit && (
                <form action={setDiscoveryEnabled}>
                  <input type="hidden" name="discovery_enabled" value={brief.enabled ? "no" : "yes"} />
                  <button type="submit">{brief.enabled ? "Pause discovery" : "Resume discovery"}</button>
                </form>
              )}
              {canEdit && brief.enabled && <DiscoveryClock revision={brief.revision} nextScanAt={brief.next_scan_at} />}
              {suggestions?.length ? (
                <ul className="product-leads">
                  {suggestions.map(suggestion => (
                    <li key={suggestion.id}>
                      <strong>{suggestion.company}</strong> · {suggestion.domain}
                      <p>{suggestion.service} · {suggestion.signal_kind} · Synthetic</p>
                      <p>{suggestion.headline}</p>
                      <p>Evidence {suggestion.evidence_reference} · Observed {formatTime(suggestion.observed_at)} IST</p>
                      <p>Expires {formatTime(suggestion.expires_at)} IST · Work email unknown</p>
                      {suggestion.handed_off_lead_id ? (
                        <a href={"#discovery-lead-" + suggestion.handed_off_lead_id}>Open imported lead</a>
                      ) : canEdit && (
                        <form action={acceptDiscoveryLead}>
                          <input type="hidden" name="candidate_id" value={suggestion.id} />
                          <button type="submit" aria-label={"Send " + suggestion.company + " to lead review"}>Send to lead review</button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              ) : <p>No current signals match this brief.</p>}
            </>
          ) : <p>Save a discovery brief to start scanning.</p>}
        </>
      )}
    </section>
  );
}
