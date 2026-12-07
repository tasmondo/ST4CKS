import { SimSignIn } from "./SimSignIn";

/** /auth in demo mode when accounts aren't configured. */
export function SimAccountView() {
  return (
    <div className="mx-auto max-w-md py-10">
      <h1 className="text-2xl font-semibold">Account</h1>
      <p className="mt-1 text-sm text-ink-muted">
        This account lives in your browser. Signing in imports your device collection and syncs later changes to a copy kept in this browser. Nothing leaves this device.
      </p>
      <div className="mt-5">
        <SimSignIn />
      </div>
    </div>
  );
}
