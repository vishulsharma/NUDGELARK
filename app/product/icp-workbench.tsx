"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { analyzeCustomerCsv, IcpCsvError, SYNTHETIC_CUSTOMER_CSV } from "../../server/customer-icp-core";
import type { IcpAnalysis, IcpDimension, IcpEvidence } from "../../server/customer-icp-core";
import { saveCustomerIcp } from "./icp-actions";

type SavedIcp = {
  name: string;
  industries: string | null;
  regions: string | null;
  services: string | null;
  size_bands: string | null;
  sample_size: number;
  source_evidence: IcpEvidence;
  source_imported_at: string;
};

const dimensions: { key: IcpDimension; label: string }[] = [
  { key: "industries", label: "Industries" },
  { key: "regions", label: "Regions" },
  { key: "services", label: "Services" },
  { key: "size_bands", label: "Team size bands" },
];

function SaveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={disabled || pending}>{pending ? "Saving…" : "Save customer pattern"}</button>;
}

function EvidenceCounts({ evidence, size }: { evidence: IcpEvidence; size: number }) {
  return <div className="product-icp-evidence">
    <p><strong>{size} customer rows</strong> analyzed. Counts describe this CSV only; they do not measure conversion or market size.</p>
    {dimensions.map(({ key, label }) => <div key={key}>
      <h4>{label}</h4>
      {evidence.dimensions[key]?.length ? <ul>
        {evidence.dimensions[key].slice(0, 8).map((item) =>
          <li key={item.value}>{item.value}: {item.count} of {size} rows</li>)}
      </ul> : <p>No values supplied.</p>}
      {(evidence.dimensions[key]?.length ?? 0) > 8 &&
        <p>{evidence.dimensions[key].length - 8} additional values are not shown here.</p>}
    </div>)}
  </div>;
}

export default function IcpWorkbench({ saved }: { saved?: SavedIcp | null }) {
  const [state, action] = useActionState(saveCustomerIcp, { attempt: 0, message: "" });
  const [analysis, setAnalysis] = useState<IcpAnalysis | null>(null);
  const [mode, setMode] = useState<"sample" | "customer_csv" | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({ name: "", industries: "", regions: "", services: "", size_bands: "" });
  const fileRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const selection = useRef(0);

  useEffect(() => {
    if (state.message || error) errorRef.current?.focus();
  }, [state.attempt, state.message, error]);

  function preview(csv: string, kind: "sample" | "customer_csv") {
    try {
      const result = analyzeCustomerCsv(csv);
      setAnalysis(result);
      setMode(kind);
      setError("");
      setDraft({ name: kind === "sample" ? "Synthetic example" : "Customer pattern", ...result.suggestions });
    } catch (reason) {
      setAnalysis(null);
      setMode(null);
      setError(reason instanceof IcpCsvError ? reason.message : "The CSV could not be read.");
    }
  }

  async function chooseFile(file: File | undefined) {
    const current = ++selection.current;
    setAnalysis(null);
    setMode(null);
    setError("");
    if (!file) return;
    if (file.size > 256 * 1024) {
      setError("The CSV must be 256 KB or smaller.");
      return;
    }
    try {
      const csv = await file.text();
      if (current === selection.current) preview(csv, "customer_csv");
    } catch {
      if (current === selection.current) setError("The CSV could not be read.");
    }
  }

  return <section className="product-card" aria-labelledby="icp-title">
    <h2 id="icp-title">Customer pattern worksheet</h2>
    <p>Explore your ideal customer profile from customer categories. Select an anonymized CSV with <code>industry,region,service</code> and optional <code>size_band</code> columns. Use one row per customer. Remove names, emails and other personal details. Suggestions require a pattern in at least two rows; edit them before saving.</p>
    <p>The CSV is parsed in this browser for preview and by the product server when saved. Raw rows are not kept in the ICP record.</p>
    {saved && <details>
      <summary>Saved customer pattern: {saved.name}</summary>
      <p>Imported from a customer CSV on {new Date(saved.source_imported_at).toLocaleDateString("en-IN")}. Suggestions were edited by your team.</p>
      <dl className="product-profile-readonly">
        {dimensions.map(({ key, label }) => <div key={key}><dt>{label}</dt><dd>{saved[key] || "Not established"}</dd></div>)}
      </dl>
      {saved.source_evidence?.version === 1 &&
        <EvidenceCounts evidence={saved.source_evidence} size={saved.sample_size} />}
    </details>}
    <button type="button" onClick={() => {
      selection.current++;
      if (fileRef.current) fileRef.current.value = "";
      preview(SYNTHETIC_CUSTOMER_CSV, "sample");
    }}>Preview synthetic sample</button>
    <form action={action}>
      <label>Customer CSV<input ref={fileRef} type="file" name="customer_csv" accept=".csv,text/csv" onChange={(event) => void chooseFile(event.currentTarget.files?.[0])} /></label>
      {(error || state.message) && <p className="product-form-error" role="alert" tabIndex={-1} ref={errorRef}>{error || state.message}</p>}
      {analysis && <>
        <p><strong>{mode === "sample" ? "Synthetic sample preview — cannot be saved" : "Your customer CSV preview"}</strong></p>
        <EvidenceCounts evidence={analysis.source_evidence} size={analysis.sample_size} />
        <p>These are frequency suggestions, not proof that the segment is profitable or ready to buy. Blank fields mean the CSV did not show a repeated pattern.</p>
        <label>Pattern name<input name="name" maxLength={100} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required /></label>
        {dimensions.map(({ key, label }) => <label key={key}>{label}
          <textarea name={key} maxLength={500} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
        </label>)}
        <SaveButton disabled={mode !== "customer_csv"} />
      </>}
    </form>
  </section>;
}
