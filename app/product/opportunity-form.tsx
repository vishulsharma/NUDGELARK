"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { saveOpportunity } from "./actions";
import { initialOpportunityFormState } from "./opportunity-state";

function SubmitButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Saving…" : "Save opportunity"}</button>;
}

export default function OpportunityForm() {
  const [state, action] = useActionState(saveOpportunity, initialOpportunityFormState);
  const values = state.values;
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state.attempt > 0 && state.message) errorRef.current?.focus();
  }, [state.attempt, state.message]);

  return (
    <form key={state.attempt} action={action}>
      {state.message && <p ref={errorRef} className="product-form-error" role="alert" tabIndex={-1}>{state.message}</p>}
      <label>Company<input name="company" minLength={2} maxLength={120} defaultValue={values.company} required /></label>
      <label>Project title<input name="title" minLength={2} maxLength={160} defaultValue={values.title} required /></label>
      <label>Service needed<input name="service" minLength={2} maxLength={100} defaultValue={values.service} required /></label>
      <label>Project brief<textarea name="brief" minLength={20} maxLength={4000} defaultValue={values.brief} required /></label>
      <label>Source reference<input name="source_reference" minLength={3} maxLength={1000} placeholder="Link or internal reference" defaultValue={values.source_reference} required /></label>
      <label>Permission to use this source
        <select name="permission_basis" required defaultValue={values.permission_basis}>
          <option value="" disabled>Choose one</option>
          <option value="direct_request">Direct request to our agency</option>
          <option value="permitted_public_source">Public source permitting this use</option>
          <option value="authorized_other">Other authorized source</option>
        </select>
      </label>
      <label className="product-check"><input type="checkbox" name="permission_attested" value="yes" defaultChecked={values.permission_attested} required />I confirm our agency may use this information for internal evaluation.</label>
      <SubmitButton />
    </form>
  );
}
