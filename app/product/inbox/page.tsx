import { randomUUID } from "node:crypto";
import Link from "next/link";
import { productClient } from "../../../server/product";
import { inboxAIConfigured } from "../../../server/inbox-openai";
import { ingestReply, reviewOptOut, reviewResponse, saveResponse } from "./actions";
import { InboxForm, InboxText } from "./form";
import "../product.css";
import "./inbox.css";

export const dynamic = "force-dynamic";
const intentLabels: Record<string, string> = {
  positive: "Positive intent", negative: "Negative intent", unsubscribe: "Unsubscribe",
  suspected_unsubscribe: "Possible unsubscribe", out_of_office: "Out of office", needs_review: "Needs human review",
};

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="product-shell"><header className="product-header"><Link href="/product">Nudgelark</Link><span>Inbox</span></header>
    <div className="product-content inbox-content"><section className="product-intro"><p className="product-kicker">Offline · synthetic fixtures</p>
      <h1>Inbox intelligence</h1><p>Classify replies, resolve opt-outs and review suggested responses. Approval covers content only; this workspace does not send replies.</p>
      <Link href="/product">Back to workspace</Link> · <Link href="/product/mailboxes">Mailbox pilot</Link></section>{children}</div></main>;
}

export default async function InboxPage() {
  const client = await productClient();
  const { data: auth } = client ? await client.auth.getUser() : { data: { user: null } };
  if (!client || !auth.user) return <Shell><section className="product-card"><p>Sign in to a configured product workspace to open the inbox.</p></section></Shell>;
  const { data: membership, error } = await client.from("agency_memberships").select("workspace_id,role")
    .eq("user_id", auth.user.id).eq("active", true);
  if (error || membership?.length !== 1 || !["owner", "editor"].includes(membership[0].role))
    return <Shell><section className="product-card"><p>An active workspace owner or editor is required.</p></section></Shell>;
  const { workspace_id: workspace, role } = membership[0];
  const owner = role === "owner";
  const modelEnabled = owner && inboxAIConfigured(workspace);
  const [leads, messages] = await Promise.all([
    client.from("agency_leads").select("id,company,contact_email").eq("workspace_id", workspace).eq("mock", true).not("contact_email", "is", null).gt("permission_expires_at", new Date().toISOString()).order("company").limit(25),
    client.from("agency_inbox_messages").select("id,body,intent,rule_code,created_at").eq("workspace_id", workspace).order("created_at", { ascending: false }).limit(25),
  ]);
  if (leads.error || messages.error) return <Shell><section className="product-card"><p>Inbox data unavailable. Verify that the offline inbox migration is applied.</p></section></Shell>;
  const ids = (messages.data ?? []).map(m => m.id);
  const [receipts, drafts, optouts] = ids.length ? await Promise.all([
    client.from("agency_mail_replies").select("id,sender_email,received_at,opt_out").eq("workspace_id", workspace).in("id", ids),
    client.from("agency_current_inbox_response_drafts").select("id,message_id,version,origin,recipient_email,subject,body,review_decision,review_is_current,review_expires_at").eq("workspace_id", workspace).in("message_id", ids),
    client.from("agency_inbox_opt_out_reviews").select("message_id,decision,reviewed_at").eq("workspace_id", workspace).in("message_id", ids).order("reviewed_at", { ascending: false }).limit(100),
  ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (receipts.error || drafts.error || optouts.error) return <Shell><section className="product-card"><p>Inbox review information unavailable. Reload before proceeding.</p></section></Shell>;
  return <Shell>
    <section className="product-card"><h2>Record a synthetic reply</h2><p>Use fictional text only. Receipt ID, received time and text must match exactly on replay.</p>
      {leads.data?.length ? <InboxForm action={ingestReply}>
        <label>Synthetic lead<select name="lead_id" required>{leads.data.map(l => <option key={l.id} value={l.id}>{l.company} — {l.contact_email}</option>)}</select></label>
        <label>Receipt ID<InboxText name="event_id" initial={`fixture-${randomUUID()}`} maxLength={200} /></label>
        <label>Received at (ISO timestamp)<InboxText name="received_at" initial={new Date().toISOString()} maxLength={35} /></label>
        <label>Reply text<InboxText name="body" multiline maxLength={4000} /></label>
        <button type="submit">Record and classify</button><p className="inbox-help">For another event, reload to get a new receipt ID and received time.</p>
      </InboxForm> : <p>Import an active synthetic lead with a fixture address first.</p>}
    </section>
    <section className="product-card"><h2>Recent replies</h2><p>Latest 25 recorded synthetic messages. English rule-based classifications are starting points for review, not verified consent.</p>
      {!messages.data?.length && <p>No synthetic replies recorded.</p>}
      <div className="product-leads">{messages.data?.map(m => {
        const receipt = receipts.data?.find(r => r.id === m.id);
        const draft = drafts.data?.find(d => d.message_id === m.id);
        const optout = optouts.data?.find(o => o.message_id === m.id);
        if (!receipt) return null;
        const suggested = ["positive", "negative"].includes(m.intent);
        const editable = suggested || (owner && ["needs_review", "suspected_unsubscribe"].includes(m.intent));
        const status = draft?.review_decision === "approved" ? (draft.review_is_current ? "Content approved" : "Approval stale") : draft?.review_decision === "rejected" ? "Rejected" : "Awaiting owner review";
        return <article key={m.id}>
          <div className="product-lead-head"><h3>{receipt.sender_email}</h3><span>{intentLabels[m.intent] ?? "Needs review"}</span></div>
          <p className="inbox-help">Received {new Date(receipt.received_at).toISOString()} · {m.rule_code}</p>
          <p className="inbox-body">{m.body}</p>
          {receipt.opt_out && <p className="product-notice">Unsubscribe recorded. Contact suppressed; no response draft allowed.</p>}
          {m.intent === "suspected_unsubscribe" && <div className="inbox-review"><h4>Possible opt-out</h4><p>{optout ? `Latest recorded decision: ${optout.decision === "confirm_unsubscribe" ? "Confirmed unsubscribe" : "Not an unsubscribe"}. Current owner authority is checked when saving or reviewing drafts.` : "Owner review required before drafting."}</p>
            {owner && <InboxForm action={reviewOptOut.bind(null, m.id, randomUUID())}>
              <div className="inbox-buttons"><button name="decision" value="confirm_unsubscribe">Confirm unsubscribe</button><button className="inbox-secondary" name="decision" value="not_unsubscribe">Not an unsubscribe</button></div>
            </InboxForm>}</div>}
          {draft && <div className="inbox-review"><h4>Response v{draft.version} · {status}</h4><p className="inbox-help">{draft.origin === "offline_template" ? "Offline template suggestion" : "Human edit"} · To: {draft.recipient_email}</p>
            <p><strong>{draft.subject}</strong></p><p className="inbox-body">{draft.body}</p>
            {draft.review_is_current && draft.review_expires_at && <p>Content review expires {new Date(draft.review_expires_at).toISOString()}.</p>}
            {owner && !draft.review_decision && <InboxForm key={`review-${draft.id}`} action={reviewResponse.bind(null, draft.id, draft.recipient_email, draft.subject, draft.body)}>
              <div className="inbox-buttons"><button name="decision" value="approved">Approve exact content</button><button className="inbox-secondary" name="decision" value="rejected">Reject version</button></div>
            </InboxForm>}</div>}
          {suggested && <InboxForm key={`suggest-${draft?.id ?? m.id}`} action={saveResponse.bind(null, m.id, draft?.id ?? null, randomUUID(), "template")}>
            <div className="inbox-buttons"><button name="variant" value="default">Suggest offline response</button><button className="inbox-secondary" name="variant" value="alternative">Alternative suggestion</button></div>
          </InboxForm>}
          {suggested && modelEnabled && <InboxForm key={`model-${draft?.id ?? m.id}`} action={saveResponse.bind(null,m.id,draft?.id ?? null,randomUUID(),"model")}>
            <label className="product-check"><input type="checkbox" name="approved" value="yes" required/>Use approved model budget to select a vetted recipe (no reply text shared; recent sign-in required).</label>
            <button>Request model-selected suggestion</button>
          </InboxForm>}
          {editable && <details><summary>{draft ? "Revise response" : "Write a response"}</summary>
            <InboxForm key={`edit-${draft?.id ?? m.id}`} action={saveResponse.bind(null, m.id, draft?.id ?? null, randomUUID(), "edit")}>
              <label>Subject<InboxText name="subject" initial={draft?.subject ?? "Re: Your message"} maxLength={200} /></label>
              <label>Response<InboxText name="body" initial={draft?.body ?? ""} multiline maxLength={4000} /></label>
              <button type="submit">Save new version for review</button>
            </InboxForm></details>}
          {m.intent === "out_of_office" && <p>No suggested response for automatic replies.</p>}
        </article>;
      })}</div>
    </section>
  </Shell>;
}
