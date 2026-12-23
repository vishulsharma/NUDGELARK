import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export function productConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
      process.env.NUDGELARK_SITE_URL,
  );
}

export async function productClient() {
  if (!productConfigured()) return null;
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (items) => {
          try {
            for (const item of items)
              jar.set(item.name, item.value, item.options);
          } catch {
            // Server components cannot set cookies. Route handlers and actions can.
          }
        },
      },
    },
  );
}
