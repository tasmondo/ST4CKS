import { SimSignIn } from "./SimSignIn";
import { SimulatedBadge } from "./SimulatedBadge";

/** /auth in demo mode when accounts aren't configured. */
export function SimAccountView() {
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
}
