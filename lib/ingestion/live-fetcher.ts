/**
 * Live HTTP fetcher for source adapters: every request goes through
 * safeFetch (host allowlist, private-address and DNS-rebinding checks,
 * manual redirect re-validation, timeout and size limits).
 */
import type { Fetcher, RawFetch } from "@/providers/sources/adapters";
import { safeFetch, type SafeFetchOptions } from "@/lib/security/ssrf";

export interface LiveFetcherOptions {
  /** Hosts this source may reach (the source's allowed_domains). Empty ⇒ every request is refused. */
  allowlist: string[];
  /** Extra request headers, e.g. Authorization for the official Graph API. Never logged. */
  headers?: Record<string, string>;
  userAgent?: string;
  /** Test seams. */
  resolver?: SafeFetchOptions["resolver"];
  timeoutMs?: number;
}

export function createLiveFetcher(o: LiveFetcherOptions): Fetcher {
  return async (url, init): Promise<RawFetch> => {
    const res = await safeFetch(url, {
      allowlist: o.allowlist,
      headers: { ...(o.userAgent ? { "user-agent": o.userAgent } : {}), ...o.headers, ...init.headers },
      resolver: o.resolver,
      timeoutMs: o.timeoutMs,
      maxBytes: 3_000_000,
    });
    return { status: res.status, body: res.body, headers: res.headers };
  };
}
