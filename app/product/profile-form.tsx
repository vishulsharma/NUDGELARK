"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { saveProfile } from "./actions";
import type { ProfileFormState } from "./profile-form-state";

function SaveButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>;
}

export default function ProfileForm({ services, targetCustomers, minimumBudget }: {
  services: string;
  targetCustomers: string;
  minimumBudget: number;
}) {
  const initialState: ProfileFormState = {
    attempt: 0,
    message: "",
    values: {
      services,
      target_customers: targetCustomers,
      minimum_budget_inr: String(minimumBudget),
    },
  };
  const [state, action] = useActionState(saveProfile, initialState);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state.attempt > 0 && state.message) errorRef.current?.focus();
  }, [state.attempt, state.message]);

  return (
    <form key={state.attempt} action={action}>
      {state.message && <p ref={errorRef} className="product-form-error" role="alert" tabIndex={-1}>{state.message}</p>}
      <label>Services<textarea name="services" maxLength={500} defaultValue={state.values.services} placeholder="For example: Shopify storefronts, Webflow sites" /></label>
      <label>Target customers<textarea name="target_customers" maxLength={1000} defaultValue={state.values.target_customers} placeholder="Describe the businesses you serve" /></label>
      <label>Minimum project budget (₹)<input name="minimum_budget_inr" type="number" min="0" max="1000000000" step="1" defaultValue={state.values.minimum_budget_inr} required /></label>
      <SaveButton />
    </form>
  );
}
