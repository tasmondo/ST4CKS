/**
 * Admin access. Live mode: requires a Supabase session whose app user has
 * role = 'admin' (enforced again by RLS on every admin table). Demo mode:
 * admin screens are read-only views over demonstration data — no
 * privileged action touches real systems.
 */
import "server-only";
import { getMode, serverConfig } from "@/lib/config/env";

export type AdminAccess = { kind: "demo" } | { kind: "admin"; userId: string } | { kind: "denied"; reason: string };

export async function getAdminAccess(): Promise<AdminAccess> {
  if (getMode() === "demo") return { kind: "demo" };
  if (!serverConfig.supabaseUrl || !serverConfig.supabaseKey) return { kind: "denied", reason: "Accounts are not configured on this deployment." };
  try {
    const { createSupabaseServerClient } = await import("@/lib/database/supabase-server");
    const sb = await createSupabaseServerClient();
    const { data: auth } = await sb.auth.getUser();
    if (!auth.user) return { kind: "denied", reason: "Sign in with an admin account." };
    const { data } = await sb.from("users").select("id, role").eq("auth_user_id", auth.user.id).maybeSingle();
    if (data?.role !== "admin") return { kind: "denied", reason: "Your account does not have admin access." };
    return { kind: "admin", userId: data.id as string };
  } catch {
    return { kind: "denied", reason: "Admin access could not be verified." };
  }
}
