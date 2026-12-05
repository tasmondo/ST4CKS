"use client";
import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

/** The publishable key is designed to be public; RLS protects all data. */
export function SignInForm({ url, publishableKey }: { url: string; publishableKey: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  return (
    <form
      className="mt-6 flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        const sb = createBrowserClient(url, publishableKey);
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/collection` } });
        setState(error ? "error" : "sent");
      }}
    >
      <label className="text-sm" htmlFor="email">
        Email address
      </label>
      <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-lg border border-[#3a3e41] bg-[#18191a] px-3" />
      <button className="btn btn-amber" disabled={state === "sending"}>
        {state === "sending" ? "Sending…" : "Email me a sign-in link"}
      </button>
      <p role="status" className="text-sm text-ink-muted">
        {state === "sent" ? "Check your inbox for the sign-in link." : state === "error" ? "The sign-in link could not be sent. Please try again." : ""}
      </p>
    </form>
  );
}
