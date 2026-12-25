"use client";

import { useActionState, useState } from "react";
import { recordServiceReview } from "./service-action";

export function ServiceForm({ id, revision, names }: { id: string; revision: number; names: string[] }) {
  const [message, action, pending] = useActionState(recordServiceReview, "");
  const [rows, setRows] = useState((names.length ? names : [""]).map((name) => ({ name, status: "unknown" })));
  const [evidence, setEvidence] = useState("");
  const [checked, setChecked] = useState("");
  const [expires, setExpires] = useState("");
  return (
    <form action={action} aria-label="Review buyer needs" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      <input name="id" type="hidden" value={id} />
      <input name="revision" type="hidden" value={revision} />
      <p>Record the buyer’s latest request. Confirm every service again. Leave uncertain work as unknown.</p>
      {rows.map(({ name, status }, i) => (
        <fieldset key={i} style={{ minWidth: 0, display: "grid", gap: ".65rem" }}>
          <legend>Service {i + 1}</legend>
          <label>Service name
            <input name="service" required minLength={2} maxLength={100} value={name}
              onChange={(e) => setRows(rows.map((row, n) => i === n ? { ...row, name: e.target.value } : row))} />
          </label>
          <label>Buyer need
            <select name="state" value={status}
              onChange={(e) => setRows(rows.map((row, n) => i === n ? { ...row, status: e.target.value } : row))}>
              <option value="unknown">Unknown</option><option value="open">Open</option>
              <option value="filled">Filled</option><option value="expired">Expired</option>
            </select>
          </label>
          {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((_, n) => i !== n))}>
            Remove service {i + 1}
          </button>}
        </fieldset>
      ))}
      {rows.length < 20 && <button type="button" onClick={() => setRows([...rows, { name: "", status: "unknown" }])}>Add another service</button>}
      <label>Latest evidence reference
        <input name="evidence" required minLength={3} maxLength={500} value={evidence}
          placeholder="Buyer update or source URL" onChange={(e) => setEvidence(e.target.value)} />
      </label>
      <label>Last checked (UTC)
        <input name="checked" type="datetime-local" required value={checked} onChange={(e) => setChecked(e.target.value)} style={{ minWidth: 0 }} />
      </label>
      <label>Valid until (UTC, within 30 days of check)
        <input name="expires" type="datetime-local" required value={expires} onChange={(e) => setExpires(e.target.value)} style={{ minWidth: 0 }} />
      </label>
      <label className="product-check"><input type="checkbox" name="attested" value="yes" required />
        I checked this source and may use it for internal evaluation.
      </label>
      {message && <p className="product-form-error" role="alert">{message}</p>}
      <button disabled={pending} type="submit">{pending ? "Saving…" : "Save buyer needs"}</button>
    </form>
  );
}
