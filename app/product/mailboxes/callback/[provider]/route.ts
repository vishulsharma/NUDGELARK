import { NextResponse } from "next/server";
import { mailboxPilotRuntime, mailboxSiteOrigin } from "../../../../../server/mailbox-pilot";
import { completeMailboxOAuth } from "../../../../../server/mailbox-pilot-core";

export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{provider:string}>}) {
  const origin=mailboxSiteOrigin();
  if(!origin)return NextResponse.json({error:"Mailbox pilot unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
  let notice="oauth-failed";
  try{
    const {provider}=await params, url=new URL(request.url);
    if((provider!=="gmail"&&provider!=="outlook")||url.searchParams.has("error")||url.searchParams.getAll("code").length!==1||url.searchParams.getAll("state").length!==1)throw Error();
    const runtime=await mailboxPilotRuntime(provider,true);if(!runtime)throw Error();
    await completeMailboxOAuth(runtime,url.searchParams.get("state")??"",url.searchParams.get("code")??"");
    notice="connected";
  }catch{/* never echo provider errors, tokens, state or authorization codes */}
  return NextResponse.redirect(new URL(`/product/mailboxes?notice=${notice}`,origin),{status:303,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
}
