"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { LeadImportError, parseLeadCsv } from "../../server/lead-import-core";
import { importLeadCsv, importSyntheticProvider } from "./lead-actions";
import type { LeadImportState } from "./lead-actions";

const initialState: LeadImportState = {
  attempt: 0, message: "", inserted: 0, duplicates: 0, mock: false,
  verification: { valid: 0, invalid: 0, risky: 0, unknown: 0 },
};

function SubmitButton({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Working…" : children}</button>;
}

function Result({ state }: { state: LeadImportState }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state.attempt) ref.current?.focus(); }, [state.attempt]);
  if (!state.attempt) return null;
  return <div role="status" className="product-notice">
    <p ref={ref} tabIndex={-1}>{state.message}</p>
    {state.mock && state.inserted > 0 && <p>Simulated email checks: {state.verification.valid} valid, {state.verification.risky} risky, {state.verification.invalid} invalid, {state.verification.unknown} unknown. These are fixture labels, not real verification.</p>}
  </div>;
}

export default function LeadImportWorkbench() {
  const [csvState, csvAction] = useActionState(importLeadCsv, initialState);
  const [mockState, mockAction] = useActionState(importSyntheticProvider, initialState);
  const [preview, setPreview] = useState("");
  const currentFile = useRef(0);

  async function inspect(file: File | undefined) {
    const current = ++currentFile.current;
    setPreview("");
    if (!file) return;
    try {
      if (file.size > 256 * 1024) throw new LeadImportError("The CSV must be 256 KB or smaller.");
      const candidates = parseLeadCsv(await file.text());
      if (current === currentFile.current) setPreview(`${candidates.length} rows passed validation. Repeated emails and repeated company-only records will be skipped. Email verification has not run.`);
    } catch (error) {
      if (current === currentFile.current)
        setPreview(error instanceof LeadImportError ? error.message : "The CSV could not be read.");
    }
  }

  return <section className="product-card" aria-labelledby="lead-import-title">
    <h2 id="lead-import-title">Import leads</h2>
    <p>Import a permitted agency CSV. Use <code>company,domain,service</code> columns, with optional <code>brief,contact_email</code>. Source permission is your assertion and is not independently verified. No email is sent.</p>
    <form action={csvAction}>
      <label>Lead CSV<input type="file" name="lead_csv" accept=".csv,text/csv" required onChange={(event) => void inspect(event.currentTarget.files?.[0])} /></label>
      {preview && <p role="status">{preview}</p>}
      <label>Source reference<input name="source_reference" maxLength={500} required placeholder="For example: agency-owned CRM export dated 2026-12-25" /></label>
      <label>Permission valid through (IST)<input name="permission_expires_at" type="date" required /></label>
      <label className="product-check"><input name="permission_attested" type="checkbox" value="yes" required />I confirm our agency may use these records for internal evaluation.</label>
      <SubmitButton>Import CSV leads</SubmitButton>
      <Result state={csvState} />
    </form>
    <div className="product-icp-evidence">
      <h3>Offline provider fixture</h3>
      <p>This is synthetic data with a simulated license and simulated email checks. It is for testing the lead workflow only. It is not a connected lead source or real verification service.</p>
      <form action={mockAction}>
        <label>Fixture search<input name="query" minLength={2} maxLength={80} defaultValue="Sample" required /></label>
        <SubmitButton>Add matching synthetic leads</SubmitButton>
        <Result state={mockState} />
      </form>
    </div>
  </section>;
}
