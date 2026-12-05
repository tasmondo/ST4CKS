"use client";
/** Demo account sign-in (simulated): nothing is sent; the "account" lives in this browser. */
import Link from "next/link";
import { useState } from "react";
import { useSimulation } from "@/stores/simulation";
import { useCollection } from "@/stores/collection";
import { SimulatedBadge } from "./SimulatedBadge";

export function SimSignIn() {
  const account = useSimulation((s) => s.account);
  const sync = useSimulation((s) => s.sync);
  const signIn = useSimulation((s) => s.signIn);
  const signOut = useSimulation((s) => s.signOut);
  const data = useCollection((s) => s.data);
  const hydrate = useCollection((s) => s.hydrate);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  if (account)
    return (
      <div className="flex flex-col gap-3" data-testid="sim-account">
        <p className="text-sm">
          Signed in to the demo account as <strong className="text-sleeve">{account.displayName}</strong>
          {account.email && <span className="text-ink-muted"> ({account.email})</span>}.
        </p>
        <p className="text-sm text-ink-muted" data-testid="sim-sync">
          {sync.importedOnSignIn} device records imported on sign-in · {sync.applied} changes synced since (simulated)
        </p>
        {sync.recent.length > 0 && (
          <ul className="space-y-0.5 font-mono text-[11px] text-alloy">
            {sync.recent.slice(0, 5).map((o) => (
              <li key={o.opKey}>
                {o.at.slice(11, 19)} {o.kind}
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Link className="btn btn-sm" href="/collection">
            Open collection
          </Link>
          <button type="button" className="btn btn-sm btn-ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
        <p className="text-xs text-alloy">Signing out keeps your collection on this device.</p>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!sent) {
          setSent(true);
          return;
        }
        await hydrate();
        signIn(name, email, Object.keys(data.releases).length);
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        Display name
        <input className="h-11 rounded-lg border border-[#3a3e41] bg-[#18191a] px-3" value={name} onChange={(e) => setName(e.target.value)} placeholder="Demo listener" autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Email (not sent anywhere)
        <input className="h-11 rounded-lg border border-[#3a3e41] bg-[#18191a] px-3" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="off" />
      </label>
      {sent ? (
        <>
          <p role="status" className="text-sm text-amber">
            In live mode we&rsquo;d email you a one-time sign-in link. In this demo no email is sent: use the simulated link below.
          </p>
          <button className="btn" type="submit" data-testid="sim-signin-link">
            Open the simulated sign-in link
          </button>
        </>
      ) : (
        <button className="btn" type="submit" data-testid="sim-signin">
          Send sign-in link
        </button>
      )}
      <p className="flex items-center gap-2 text-xs text-alloy">
        <SimulatedBadge /> Demo accounts live only in this browser.
      </p>
    </form>
  );
}
