import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Next resolves this extensionless import during builds; native Node needs .js.
registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context);
  },
});
const { NextRequest } = await import("next/server.js");
const { GET } = await import("../app/product/auth/callback/route.ts");

test("invalid callback codes never reach Auth and return uncached local redirects", { timeout: 3000 }, async () => {
  const original = {
    site: process.env.NUDGELARK_SITE_URL,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
  process.env.NUDGELARK_SITE_URL = "http://127.0.0.1:3000";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "public-test-key";
  try {
    for (const query of ["", "?code=one&code=two", `?code=${"x".repeat(2049)}`]) {
      const request = new NextRequest(`http://127.0.0.1:3000/product/auth/callback${query}`, { headers: { host: "127.0.0.1:3000" } });
      const response = await GET(request);
      assert.equal(response.status, 307);
      assert.equal(response.headers.get("location"),
        "http://127.0.0.1:3000/product?notice=link-invalid");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(response.headers.get("set-cookie"), null);
    }
    const wrongOrigin = await GET(new NextRequest("http://127.0.0.1:3000/product/auth/callback?code=synthetic", { headers: { host: "wrong.example.test" } }));
    assert.equal(wrongOrigin.headers.get("location"), "http://127.0.0.1:3000/product?notice=link-invalid");
    assert.equal(wrongOrigin.headers.get("referrer-policy"), "no-referrer");
    assert.equal(wrongOrigin.headers.get("set-cookie"), null);
  } finally {
    if (original.site === undefined) delete process.env.NUDGELARK_SITE_URL;
    else process.env.NUDGELARK_SITE_URL = original.site;
    if (original.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = original.url;
    if (original.key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = original.key;
  }
});
