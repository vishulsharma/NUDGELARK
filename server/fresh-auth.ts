// Verified Supabase access-token claims only. A token refresh is not a new
// interactive authentication. Missing/legacy string-only AMR fails closed.
export function hasRecentAuthentication(claims:unknown, userId:string, nowSeconds=Math.floor(Date.now()/1000)):boolean {
  if(!claims||typeof claims!=="object")return false;
  const v=claims as Record<string,unknown>;
  if(v.sub!==userId||!Array.isArray(v.amr)||!Number.isFinite(nowSeconds))return false;
  const allowed=new Set(["otp","password","magiclink","totp","webauthn","oauth","sso/saml"]);
  return v.amr.some((raw:unknown)=>{
    if(!raw||typeof raw!=="object")return false;
    const entry=raw as Record<string,unknown>;
    return typeof entry.method==="string"&&allowed.has(entry.method)&&typeof entry.timestamp==="number"&&
      Number.isSafeInteger(entry.timestamp)&&entry.timestamp>=nowSeconds-900&&entry.timestamp<=nowSeconds+60;
  });
}
