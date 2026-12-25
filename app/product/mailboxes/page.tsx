import { randomUUID } from "node:crypto";
import Link from "next/link";
import { mailboxPilotRuntime } from "../../../server/mailbox-pilot";
import { isUuid, TEST_BODY, TEST_SUBJECT, type Provider } from "../../../server/mailbox-provider-core";
import { connectMailbox, disconnectMailbox, sendMailboxTest, syncMailbox } from "./actions";
import "../product.css";

export const dynamic="force-dynamic";
const notices:Record<string,string>={connected:"Test mailbox authorized. Synchronize the inbox baseline before testing delivery where required.",
  "oauth-failed":"Authorization failed or expired. Only the configured owner-controlled mailbox can be connected.",unavailable:"Mailbox pilot configuration or owner authorization is unavailable. For authorization and sending, sign in again first.",
  synced:"One inbox page synchronized. Replay is deduplicated.","sync-failed":"Sync stopped without advancing a failed page. If the cursor or token expired, reconnect after reviewing outstanding tests.",
  disconnected:"Local connection disabled. Remove the app's consent in the provider account to revoke the grant.",accepted:"Provider accepted the test; this is not delivery confirmation. Synchronize to check the inbox.",observed:"The test was observed in the test inbox.",
  uncertain:"Test outcome unknown or already recorded. Do not resend. Synchronize to look for positive inbox evidence.","send-blocked":"Test was blocked or status unavailable. Check the saved test ledger before trying anything else."};
async function ProviderCard({provider}:{provider:Provider}) {
  const name=provider==="gmail"?"Gmail":"Outlook";
  const r=await mailboxPilotRuntime(provider);
  let status:Record<string,unknown>|null=null;
  if(r)try{status=await r.rpc("status",{});}catch{/* inaccessible, no secrets in UI */}
  if(!r||!status)return <section className="product-card"><h2>{name}</h2><p>Not configured or not authorized. An operator must enable the test-mailbox pilot first.</p></section>;
  const id=status.connection_id, connected=status.status==="connected", email=typeof status.email==="string"?status.email:"";
  const ready=status.baseline_ready===true, sendEnabled=r.sendAllowed&&status.send_enabled===true;
  const currentStatus=typeof status.status==="string"?status.status.replaceAll("_"," "):"unavailable";
  const sends=Array.isArray(status.sends)?status.sends:[];
  return <section className="product-card"><h2>{name}</h2><p>{email} · {currentStatus}</p>
    {!connected&&<form action={connectMailbox.bind(null,provider)}><p>Authorize only this dedicated mailbox. Sync reads metadata, not message bodies.</p>
      {sendEnabled&&<label className="product-check"><input type="checkbox" name="send_scope" value="yes"/>Also authorize one controlled test self-send per 24 hours.</label>}
      <button>Authorize {name}</button></form>}
    {connected&&isUuid(id)&&<><form action={syncMailbox.bind(null,provider,id)}><p>{ready?"Baseline ready. Sync the next page or new changes.":"Initial metadata sync incomplete. Continue pages until the baseline is ready."}</p><button>Sync one page</button></form>
      {typeof status.last_sync_at==="string"&&<p>Last page saved: {new Date(status.last_sync_at).toISOString()}</p>}
      {ready&&sendEnabled&&status.send_scope===true&&<form action={sendMailboxTest.bind(null,provider,id,randomUUID(),email,TEST_SUBJECT,TEST_BODY)}>
        <h3>Controlled delivery test</h3><p>From and to: <strong>{email}</strong></p><p>Subject: {TEST_SUBJECT}</p><p>{TEST_BODY}</p>
        <label className="product-check"><input type="checkbox" name="approved" value="yes" required/>I own this dedicated test mailbox and approve this exact self-addressed message.</label><button>Approve and send test</button>
      </form>}</>}
    {isUuid(id)&&status.status!=="disconnected"&&<form action={disconnectMailbox.bind(null,provider,id)}><button>Disconnect locally</button><p>Provider consent can be revoked in the provider's account settings.</p></form>}
    {sends.length>0&&<><h3>Recent test requests</h3><ul className="product-activity">{sends.map(s=><li key={s.id}>{String(s.state).replaceAll("_"," ")} <small>{new Date(s.approved_at).toISOString()} · {s.id}</small></li>)}</ul></>}
  </section>;
}
export default async function MailboxPage({searchParams}:{searchParams:Promise<{notice?:string}>}) {
  const {notice}=await searchParams;
  return <main className="product-shell"><header className="product-header"><Link href="/product">Nudgelark</Link><span>Mailbox pilot</span></header><div className="product-content">
    <section className="product-intro"><h1>Mailbox connections</h1><p>Owner-controlled test accounts only. No campaign or live lead dispatch. Authorizing or sending requires signing in to Nudgelark within the last 15 minutes. Test acceptance and inbox observation are recorded separately.</p><Link href="/product/inbox">Back to inbox intelligence</Link></section>
    {notice&&notices[notice]&&<p role="status" className="product-notice">{notices[notice]}</p>}
    <ProviderCard provider="gmail"/><ProviderCard provider="outlook"/>
  </div></main>;
}
