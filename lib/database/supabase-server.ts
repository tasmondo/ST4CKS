/** Cookie-bound Supabase server client (user session; RLS applies). */
import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { serverConfig } from "@/lib/config/env";

export async function createSupabaseServerClient() {
  const url = serverConfig.supabaseUrl;
  const key = serverConfig.supabaseKey;
  if (!url || !key) throw new Error("Supabase is not configured.");
  const store = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) store.set(c.name, c.value, c.options);
        } catch {
          /* called from a Server Component — middleware refreshes sessions */
        }
      },
    },
  });
}
