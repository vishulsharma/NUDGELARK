"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { importSourceItem } from "./actions";
import { initialImportFormState } from "./import-form-state";

export type SourceChoice = {
  id: string;
  label: string;
  kind: string;
  permission_expires_at: string;
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Importing…" : "Import opportunity"}</button>;
}

export default function ImportForm({ sources }: { sources: SourceChoice[] }) {
  const [state, action] = useActionState(importSourceItem, initialImportFormState);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.attempt > 0 && state.message) errorRef.current?.focus();
  }, [state.attempt, state.message]);

  if (!sources.length) return <p>No enabled sources are available. Ask the agency owner to register and enable one.</p>;

  return (
    <form key={state.attempt} action={action}>
      {state.message && <p ref={errorRef} className="product-form-error" role="alert" tabIndex={-1}>{state.message}</p>}
      <label>Registered source
        <select name="source_id" required defaultValue={state.values.source_id}>
          <option value="" disabled>Choose one</option>
          {sources.map((source) => <option key={source.id} value={source.id}>{source.label} · {source.kind === "agency_inbound" ? "Inbound" : "Agency export"} · through {new Date(source.permission_expires_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} IST</option>)}
        </select>
      </label>
      <label>Item ID in that source<input name="external_item_id" maxLength={500} required defaultValue={state.values.external_item_id} placeholder="Use the source's stable message or row ID" /></label>
      <p>The item ID prevents importing the same source item twice. Use the source’s own stable identifier.</p>
      <label>Company<input name="company" minLength={2} maxLength={120} required defaultValue={state.values.company} /></label>
      <label>Project title<input name="title" minLength={2} maxLength={160} required defaultValue={state.values.title} /></label>
      <label>Service needed<input name="service" minLength={2} maxLength={100} required defaultValue={state.values.service} /></label>
      <label>Project brief<textarea name="brief" minLength={20} maxLength={4000} required defaultValue={state.values.brief} /></label>
      <label>Source reference<input name="source_reference" minLength={3} maxLength={1000} required defaultValue={state.values.source_reference} placeholder="Internal reference or original message ID" /></label>
      <p>Paste only information your agency may use. Nudgelark does not fetch the source or contact anyone.</p>
      <SubmitButton />
    </form>
  );
}
