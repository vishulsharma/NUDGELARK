"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { InboxState } from "./actions";

type Action = (previous: InboxState, form: FormData) => Promise<InboxState>;
export function InboxForm({ action, children }: { action: Action; children: ReactNode }) {
  const [state, submit, pending] = useActionState(action, { message: "", ok: false });
  return <form action={submit}>
    <fieldset disabled={pending} className="inbox-fields">{children}</fieldset>
    {pending && <p role="status">Saving…</p>}
    {state.message && <p role={state.ok ? "status" : "alert"} className={state.ok ? "product-notice" : "product-form-error"}>{state.message}</p>}
  </form>;
}

// Keep unsaved text through a validation error. A new version remounts the
// editor, so a stale edit never silently changes its expected version.
export function InboxText({ name, initial = "", multiline = false, maxLength, required = true }: {
  name: string; initial?: string; multiline?: boolean; maxLength: number; required?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return multiline ? <textarea name={name} value={value} onChange={e => setValue(e.target.value)} maxLength={maxLength} required={required} rows={5} />
    : <input name={name} value={value} onChange={e => setValue(e.target.value)} maxLength={maxLength} required={required} />;
}
