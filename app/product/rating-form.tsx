"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { rateOpportunity } from "./actions";

const reasons = [
  ["service_mismatch", "Service mismatch"],
  ["budget_mismatch", "Budget mismatch"],
  ["customer_mismatch", "Customer mismatch"],
  ["timing_mismatch", "Timing mismatch"],
  ["insufficient_information", "Insufficient information"],
  ["other", "Other"],
] as const;

function RatingButton({ name }: { name: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}
    aria-label={`${pending ? "Saving" : "Save"} relevance rating for ${name}`}>
    {pending ? "Saving…" : "Save rating"}
  </button>;
}

export default function RatingForm({ id, name, initialRating, initialReason }: {
  id: string;
  name: string;
  initialRating: string | null;
  initialReason: string | null;
}) {
  const [rating, setRating] = useState(initialRating ?? "");
  const [reason, setReason] = useState(initialReason ?? "");
  return (
    <form action={rateOpportunity} className="product-rating">
      <input type="hidden" name="id" value={id} />
      <label>Relevance
        <select name="relevance" aria-label={`Relevance for ${name}`} value={rating} required
          onChange={(event) => {
            setRating(event.target.value);
            if (event.target.value !== "not_relevant") setReason("");
          }}>
          <option value="" disabled>Choose one</option>
          <option value="relevant">Relevant</option>
          <option value="not_relevant">Not relevant</option>
        </select>
      </label>
      {rating === "not_relevant" && (
        <label>Reason
          <select name="rejection_reason" aria-label={`Rejection reason for ${name}`}
            value={reason} required onChange={(event) => setReason(event.target.value)}>
            <option value="" disabled>Choose one</option>
            {reasons.map(([code, label]) => <option value={code} key={code}>{label}</option>)}
          </select>
        </label>
      )}
      <RatingButton name={name} />
    </form>
  );
}
