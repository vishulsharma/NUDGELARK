import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function GET(request: NextRequest) {
  const origin = process.env.NUDGELARK_SITE_URL;
  if (!origin || !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
    return NextResponse.json({ error: "Product auth is not configured" }, { status: 503 });
  const url = new URL(request.url);
  const response = NextResponse.redirect(new URL("/product", origin));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  const code = url.searchParams.get("code");
  const invalidLocation = new URL("/product?notice=link-invalid", origin).toString();
  // NextRequest rewrites loopback IPs to localhost. Compare the original
  // HTTP authority to the configured site and never redirect to a request host.
  const site = new URL(origin);
  const host = request.headers.get("host")?.toLowerCase();
  if (host !== site.host || url.protocol !== site.protocol ||
      url.searchParams.getAll("code").length !== 1 || !code || code.length > 2048) {
    response.headers.set("Location", invalidLocation);
    return response;
  }
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items) => {
          for (const item of items) response.cookies.set(item.name, item.value, item.options);
        },
      },
    },
  );
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) response.headers.set("Location", invalidLocation);
  return response;
}
