"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { registerSource } from "./actions";
import { initialSourceFormState } from "./source-form-state";

function SubmitButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Registering…" : "Register source"}</button>;
}

export default function SourceForm() {
  const [state, action] = useActionState(registerSource, initialSourceFormState);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.attempt > 0 && state.message) errorRef.current?.focus();
  }, [state.attempt, state.message]);

  return (
    <form key={state.attempt} action={action}>
      {state.message && <p ref={errorRef} className="product-form-error" role="alert" tabIndex={-1}>{state.message}</p>}
      <label>Source type
        <select name="kind" required defaultValue={state.values.kind}>
          <option value="" disabled>Choose one</option>
          <option value="agency_inbound">Requests received by our agency</option>
          <option value="agency_export">Export our agency is allowed to use</option>
        </select>
      </label>
      <label>Source name<input name="label" minLength={2} maxLength={120} required defaultValue={state.values.label} placeholder="For example: Website contact form" /></label>
      <label>Evidence of permission<textarea name="permission_evidence" minLength={10} maxLength={1000} required defaultValue={state.values.permission_evidence} placeholder="Describe who granted access and the permitted internal use" /></label>
      <label>Permission valid through this date (IST)<input name="permission_expires_at" type="date" required defaultValue={state.values.permission_expires_at} /></label>
      <label className="product-check"><input type="checkbox" name="permission_attested" value="yes" required defaultChecked={state.values.permission_attested} />I confirm our agency may import this source for internal opportunity evaluation.</label>
      <p>New sources start disabled. Review the details, then enable the source below before importing.</p>
      <SubmitButton />
    </form>
  );
}
