import { recordSignal } from "./signal-actions";

export default function SignalForm({ leads }: { leads: { id: string; company: string; domain: string }[] }) {
  if (!leads.length) return <p>Import a lead before recording a signal.</p>;
  return (
    <form action={recordSignal}>
      <label>Lead<select name="lead_id" required>
        {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.company} ({lead.domain})</option>)}
      </select></label>
      <label>Signal type<select name="signal_kind" required>
        <option value="hiring">Hiring</option><option value="news">Company news</option><option value="website">Website update</option>
      </select></label>
      <label>Observed fact<input name="headline" required minLength={5} maxLength={300} /></label>
      <label>Observed at (UTC)<input type="datetime-local" name="observed_at" required /></label>
      <label>Evidence reference<input name="evidence_reference" required minLength={3} maxLength={1000} /></label>
      <label>Source item ID<input name="source_record_id" required minLength={3} maxLength={120} /></label>
      <label>Permission reference<input name="permission_reference" required minLength={3} maxLength={500} /></label>
      <label>Evidence and permission expiry (IST)<input name="expiry" type="date" required /></label>
      <button type="submit">Record signal</button>
    </form>
  );
}
