"use server";

import { redirect } from "next/navigation";
import { mailboxPilotRuntime } from "../../../server/mailbox-pilot";
import { beginMailboxOAuth, runMailboxSync, runMailboxTestSend } from "../../../server/mailbox-pilot-core";
import { isUuid, TEST_BODY, TEST_SUBJECT, type Provider } from "../../../server/mailbox-provider-core";

function providerValid(p:unknown):p is Provider{return p==="gmail"||p==="outlook";}
const notice=(value:string)=>redirect(`/product/mailboxes?notice=${value}`);

export async function connectMailbox(provider:Provider, form:FormData) {
  let url:string;
  try {
    if(!providerValid(provider))throw Error();
    const runtime=await mailboxPilotRuntime(provider,true);if(!runtime)throw Error();
    url=await beginMailboxOAuth(runtime,form.get("send_scope")==="yes");
  }catch{return notice("unavailable");}
  redirect(url);
}
export async function syncMailbox(provider:Provider,id:string) {
  try{
    if(!providerValid(provider)||!isUuid(id))throw Error();
    const runtime=await mailboxPilotRuntime(provider);if(!runtime)throw Error();
    await runMailboxSync(runtime,id);
  }catch{return notice("sync-failed");}
  notice("synced");
}
export async function disconnectMailbox(provider:Provider,id:string) {
  try{
    if(!providerValid(provider)||!isUuid(id))throw Error();
    const runtime=await mailboxPilotRuntime(provider);if(!runtime)throw Error();
    await runtime.rpc("disconnect",{connection_id:id});
  }catch{return notice("unavailable");}
  notice("disconnected");
}
export async function sendMailboxTest(provider:Provider,id:string,requestId:string,email:string,subject:string,body:string,form:FormData) {
  let outcome:unknown;
  try{
    if(!providerValid(provider)||!isUuid(id)||!isUuid(requestId)||form.get("approved")!=="yes"||subject!==TEST_SUBJECT||body!==TEST_BODY)throw Error();
    const runtime=await mailboxPilotRuntime(provider,true);if(!runtime)throw Error();
    outcome=(await runMailboxTestSend(runtime,id,requestId,{email,subject,body})).state;
  }catch{return notice("send-blocked");}
  notice(outcome==="provider_accepted"?"accepted":outcome==="inbox_observed"?"observed":"uncertain");
}
