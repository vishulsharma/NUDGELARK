"use client";

import { useFormStatus } from "react-dom";
import { createDealFromOpportunity } from "./actions";

function HandoffButton({ name }: { name: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}
    aria-label={`${pending ? "Adding" : "Add"} ${name} to CRM`}>
    {pending ? "Adding to CRM…" : "Add qualified lead to CRM"}
  </button>;
}

export default function DealHandoffForm({ opportunityId, name }: {
  opportunityId: string;
  name: string;
}) {
  return <form action={createDealFromOpportunity} className="product-handoff">
    <input type="hidden" name="opportunity_id" value={opportunityId} />
    <p>A reviewer marked this opportunity qualified. Add it to your workspace CRM explicitly; no message is sent.</p>
    <HandoffButton name={name} />
  </form>;
}
