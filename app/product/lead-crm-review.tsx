import { createLeadDraft, handoffImportedLead, reviewImportedLead, reviewLeadDraft, updateCrmStage } from "./crm-actions";
import CrmSubmitButton from "./crm-submit-button";

type ImportedLead = { id: string; company: string; mock: boolean; permission_expires_at: string };
type LeadReview = { status: string; reviewed_at: string };
type CrmDeal = { id: string; stage: string; created_at: string };
type DraftEvidence = { id: string; label: string; text: string; source_reference: string; mock: boolean };
export type LeadDraftVersion = {
  id: string;
  lead_id: string;
  channel: string;
  version: number;
  style: string;
  recipient_email: string | null;
  recipient_label: string;
  verification_status: string;
  subject: string | null;
  body: string;
  evidence: DraftEvidence[];
  permission_expires_at: string;
  mock: boolean;
  created_at: string;
  review_decision: string | null;
  reviewed_at: string | null;
  review_expires_at: string | null;
  review_is_current: boolean;
  context_is_current: boolean;
};

const reviewStatuses = [
  ["new", "New"], ["reviewing", "Reviewing"], ["qualified", "Qualified"], ["archived", "Archived"],
] as const;
const stages = [
  ["qualified", "Qualified"], ["proposal", "Proposal"], ["negotiation", "Negotiation"],
  ["won", "Won"], ["lost", "Lost"],
] as const;
const channelLabels: Record<string, string> = { email: "Email", linkedin: "LinkedIn", x: "X" };
const dateLabel = (value: string) => new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
const current = (expires: string | null, asOf: string) => !!expires && Date.parse(expires) > Date.parse(asOf);

export function DealStageForm({ deal, company, canEdit }: {
  deal: CrmDeal;
  company: string;
  canEdit: boolean;
}) {
  return <div className="product-deal-state">
    <p><strong>In workspace CRM:</strong> {stages.find(([key]) => key === deal.stage)?.[1] ?? deal.stage} · Added {dateLabel(deal.created_at)}</p>
    {canEdit && <form action={updateCrmStage} className="product-review" key={`${deal.id}:${deal.stage}`}>
      <input type="hidden" name="deal_id" value={deal.id} />
      <label>CRM stage<select name="stage" aria-label={`${company} CRM stage`} defaultValue={deal.stage}>
        {stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <CrmSubmitButton>Save CRM stage</CrmSubmitButton>
    </form>}
  </div>;
}

function DraftReview({ draft, company, role, qualified, asOf }: {
  draft: LeadDraftVersion;
  company: string;
  role: string;
  qualified: boolean;
  asOf: string;
}) {
  const channel = channelLabels[draft.channel] ?? draft.channel;
  const permissionCurrent = current(draft.permission_expires_at, asOf);
  const reviewed = draft.review_decision !== null;
  const approved = draft.review_decision === "approved";
  const reviewCurrent = approved && draft.context_is_current && draft.review_is_current && current(draft.review_expires_at, asOf) && permissionCurrent && qualified;
  return <details className="product-match">
    <summary>{channel} draft · Version {draft.version} · {draft.mock ? "Synthetic proposal" : "Proposal"}</summary>
    {draft.mock && <p><strong>Synthetic fixture — never send.</strong></p>}
    {draft.channel !== "email" && <p><strong>Manual-send channel only.</strong> No social account or recipient handle is connected.</p>}
    <p><strong>Version ID:</strong> {draft.id}</p>
    <p><strong>Template:</strong> Deterministic fallback, {draft.style} · No external model call</p>
    <p><strong>Recipient:</strong> {draft.recipient_email ?? `${draft.recipient_label} (exact address or handle unknown)`}</p>
    {draft.channel === "email" && <p><strong>Email verification:</strong> {draft.verification_status}</p>}
    <p><strong>Sender:</strong> Not selected. Content review does not authorize delivery.</p>
    {draft.subject && <p><strong>Subject:</strong> {draft.subject}</p>}
    <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{draft.body}</p>
    <h4>Evidence used</h4>
    <ul>{draft.evidence.map((item) => <li key={item.id}>
      <strong>{item.label}:</strong> {item.text}
      <p>Source: {item.source_reference}</p>
    </li>)}</ul>
    {!draft.context_is_current && <p><strong>Business context changed or unavailable.</strong> Generate a new proposal using the current agency profile and customer criteria before review.</p>}
    {reviewed ? <p><strong>Content decision:</strong> {approved ? (reviewCurrent ? "Approved for content only" : "Previous approval is no longer current") : "Rejected"}
      {draft.reviewed_at && ` · Reviewed ${dateLabel(draft.reviewed_at)}`}
      {draft.review_expires_at && ` · Expires ${dateLabel(draft.review_expires_at)}`}
      . New versions need a new review.</p>
      : !draft.context_is_current ? null : !permissionCurrent ? <p>Source permission expired. This draft cannot be approved.</p>
        : !qualified ? <p>Lead is no longer qualified. This draft cannot be approved.</p>
          : <p>Awaiting owner review.</p>}
    {!reviewed && draft.context_is_current && role === "owner" && <>
      <form action={reviewLeadDraft} className="product-handoff">
        <input type="hidden" name="draft_id" value={draft.id} />
        <label>Content decision for {company} · {channel} v{draft.version}
          <select name="decision" defaultValue="rejected">
            <option value="rejected">Reject content</option>
            {permissionCurrent && qualified && <option value="approved">Approve exact content only</option>}
          </select>
        </label>
        <label className="product-check"><input type="checkbox" name="reviewed_exact_content" value="yes" required />
          I reviewed this exact immutable version and its evidence. This is not a send approval.</label>
        <CrmSubmitButton>Save content decision</CrmSubmitButton>
      </form>
    </>}
  </details>;
}

export default function LeadCrmReview({ lead, review, deal, drafts, role, asOf, unavailable }: {
  lead: ImportedLead;
  review: LeadReview | null;
  deal: CrmDeal | null;
  drafts: LeadDraftVersion[];
  role: string;
  asOf: string;
  unavailable?: boolean;
}) {
  const canEdit = role === "owner" || role === "editor";
  const status = review?.status ?? "new";
  const qualified = status === "qualified";
  const permissionCurrent = current(lead.permission_expires_at, asOf);
  if (unavailable) return <p role="alert">Lead review, CRM or drafts could not be loaded. Reload before making changes.</p>;
  return <div className="product-match">
    <p><strong>Lead review:</strong> {reviewStatuses.find(([key]) => key === status)?.[1] ?? status}
      {review?.reviewed_at && ` · ${dateLabel(review.reviewed_at)}`}</p>
    {!permissionCurrent && <p role="alert">Source permission expired. Qualification, new handoff and draft approval are unavailable.</p>}
    {lead.mock && <p><strong>Synthetic lead:</strong> Review and draft practice only; CRM handoff is disabled.</p>}
    {canEdit && <form action={reviewImportedLead} className="product-review" key={`${lead.id}:${status}`}>
      <input type="hidden" name="lead_id" value={lead.id} />
      <label>Review status<select name="status" aria-label={`${lead.company} review status`} defaultValue={status}>
        {reviewStatuses.map(([value, label]) => <option key={value} value={value} disabled={value === "qualified" && !permissionCurrent}>{label}</option>)}
      </select></label>
      <CrmSubmitButton>Save lead review</CrmSubmitButton>
    </form>}
    {deal ? <p className="product-deal-state"><strong>In workspace CRM:</strong> {stages.find(([key]) => key === deal.stage)?.[1] ?? deal.stage} · <a href="#crm-pipeline">Open CRM pipeline</a></p>
      : canEdit && qualified && permissionCurrent && !lead.mock && <form action={handoffImportedLead} className="product-handoff">
        <input type="hidden" name="lead_id" value={lead.id} />
        <p>Add this reviewed lead to the durable CRM. Nothing will be sent.</p>
        <CrmSubmitButton>Add qualified lead to CRM</CrmSubmitButton>
      </form>}
    {canEdit && qualified && permissionCurrent && <form action={createLeadDraft} className="product-handoff">
      <input type="hidden" name="lead_id" value={lead.id} />
      <p>Generate a new immutable proposal using the lead’s company and service evidence. A new version supersedes the previous content approval for that channel.</p>
      <label>Draft channel<select name="channel" defaultValue="email">
        <option value="email">Email</option><option value="linkedin">LinkedIn (manual only)</option><option value="x">X (manual only)</option>
      </select></label>
      <label>Template style<select name="style" defaultValue="standard">
        <option value="standard">Standard</option><option value="concise">Concise</option>
      </select></label>
      <CrmSubmitButton>Generate proposal</CrmSubmitButton>
    </form>}
    {drafts.map((draft) => <DraftReview key={draft.id} draft={draft} company={lead.company}
      role={role} qualified={qualified} asOf={asOf} />)}
  </div>;
}
