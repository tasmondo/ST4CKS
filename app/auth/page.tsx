import Link from "next/link";
import { serverConfig, getMode, getSimulation } from "@/lib/config/env";
import { EmptyState } from "@/components/ui/EmptyState";
import { SignInForm } from "@/components/ui/SignInForm";
import { SimSignIn } from "@/components/simulation/SimSignIn";
import { SimulatedBadge } from "@/components/simulation/SimulatedBadge";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default function AuthPage() {
  const configured = !!(serverConfig.supabaseUrl && serverConfig.supabaseKey);
  if (!configured && getSimulation().account)
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold">Demo account</h1>
          <SimulatedBadge />
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          Accounts aren&rsquo;t configured on this deployment, so this demo simulates one in your browser. Signing in imports your device collection and syncs later changes to a simulated cloud copy. Nothing leaves this device.
        </p>
        <div className="mt-5">
          <SimSignIn />
        </div>
      </div>
    );
  if (!configured)
    return (
      <EmptyState
        title="Accounts aren’t configured"
        body={`CR4TES accounts need a Supabase project (see README → Live mode). ${getMode() === "demo" ? "In demo mode your collection is saved on this device instead — nothing is lost." : ""}`}
      >
        <Link className="btn" href="/collection">
          Open collection
        </Link>
      </EmptyState>
    );
  return (
    <div className="mx-auto max-w-md py-10">
      <h1 className="text-2xl font-semibold">Sign in to CR4TES</h1>
      <p className="mt-1 text-sm text-ink-muted">We&rsquo;ll email you a one-time sign-in link. Your device collection can be imported after signing in.</p>
      <SignInForm url={serverConfig.supabaseUrl!} publishableKey={serverConfig.supabaseKey!} />
    </div>
  );
}
