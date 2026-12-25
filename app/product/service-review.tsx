import { productClient } from "../../server/product";
import { ServiceForm } from "./service-form";

type Observation = { name: string; status: "open" | "filled" | "expired" | "unknown" };
type ReviewRow = {
  opportunity_id: string;
  revision: number;
  permitted: boolean;
  evidence: string | null;
  checked_at: string | null;
  expires_at: string | null;
  services: Observation[];
};
type ServiceSnapshot = ReviewRow & { openServices: string[] };

export async function readServiceReviews(opportunityIds: string[]) {
  const reviews = new Map<string, ServiceSnapshot>();
  if (!opportunityIds.length) return reviews;
  const client = await productClient();
  if (!client || !(await client.auth.getUser()).data.user) return reviews;
  const { data, error } = await client.rpc("opportunity_service_reviews", { ids: opportunityIds });
  if (error || !Array.isArray(data)) return reviews;
  for (const row of data as ReviewRow[]) {
    if (!Array.isArray(row.services)) continue;
    const active = row.permitted === true && row.expires_at && Date.parse(row.expires_at) > Date.now();
    reviews.set(row.opportunity_id, {
      ...row,
      openServices: active ? row.services.filter((item) => item.status === "open").map((item) => item.name) : [],
    });
  }
  return reviews;
}

export async function ServiceReview({ opportunityId, canEdit, review }: {
  opportunityId: string; canEdit: boolean; review?: ServiceSnapshot;
}) {
  if (!review || review.opportunity_id !== opportunityId)
    return <p role="alert">Service review unavailable. Matching and CRM handoff are paused.</p>;
  return (
    <details className="product-match">
      <summary>Buyer needs · {review.permitted ? review.revision ? `${review.openServices.length} open` : "Unknown" : "Permission inactive"}</summary>
      {!review.permitted ? <p>Check the registered source and permission expiry before reviewing services.</p> : <>
        {review.revision > 0 ? <>
          <ul>{review.services.map(({ name, status }) => <li key={name}><strong>{name}</strong> · {status}</li>)}</ul>
          <p>Evidence · {review.evidence}</p>
          <p>Checked {new Date(review.checked_at!).toLocaleString("en-GB", { timeZone: "UTC" })} UTC
            <br />Valid until {new Date(review.expires_at!).toLocaleString("en-GB", { timeZone: "UTC" })} UTC</p>
        </> : <p>Confirm which services the buyer still needs. Only open services with current evidence enter matching.</p>}
        {canEdit && <ServiceForm key={review.revision} id={opportunityId} revision={review.revision}
          names={review.services.map((item) => item.name)} />}
      </>}
    </details>
  );
}
