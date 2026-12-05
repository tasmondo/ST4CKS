/**
 * Server-side request forgery protection for ingestion requests (spec §92).
 * Only http(s) URLs on explicitly approved domains are fetched, and hosts
 * that resolve to loopback / private / link-local / metadata ranges are
 * rejected both before and after DNS resolution.
 */
export class DisallowedDestinationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DisallowedDestinationError";
  }
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

const V4_BLOCKS: Array<[string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

export function isPrivateAddress(ip: string): boolean {
  const v4 = ipv4ToInt(ip.replace(/^::ffff:/i, ""));
  if (v4 !== null) {
    return V4_BLOCKS.some(([base, bits]) => {
      const b = ipv4ToInt(base)!;
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return ((v4 & mask) >>> 0) === ((b & mask) >>> 0);
    });
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v6 === "::1" || v6 === "::") return true;
  if (/^(fc|fd)/.test(v6)) return true; // unique local
  if (/^fe[89ab]/.test(v6)) return true; // link-local
  if (/^ff/.test(v6)) return true; // multicast
  return false;
}

export function hostMatchesAllowlist(host: string, allowlist: string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return allowlist.some((d) => {
    const a = d.toLowerCase().replace(/^\*\./, "");
    return h === a || h.endsWith(`.${a}`);
  });
}

/** Synchronous URL policy check (no DNS). */
export function assertAllowedUrl(raw: string, allowlist: string[]): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new DisallowedDestinationError("Invalid URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new DisallowedDestinationError(`Protocol ${url.protocol} not allowed`);
  if (url.username || url.password) throw new DisallowedDestinationError("Credentials in URL not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local"))
    throw new DisallowedDestinationError("Internal hostnames are not allowed");
  if (ipv4ToInt(host) !== null || host.includes(":")) {
    if (isPrivateAddress(host)) throw new DisallowedDestinationError("Private network destination");
    throw new DisallowedDestinationError("Literal IP destinations are not allowed for ingestion");
  }
  if (!hostMatchesAllowlist(host, allowlist)) throw new DisallowedDestinationError(`Host ${host} is not an approved ingestion domain`);
  if (url.port && !["80", "443"].includes(url.port)) throw new DisallowedDestinationError("Non-standard ports are not allowed");
  return url;
}

export interface SafeFetchOptions {
  allowlist: string[];
  maxBytes?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
  allowedContentTypes?: RegExp;
  resolver?: (host: string) => Promise<string[]>;
}

export interface SafeFetchResult {
  status: number;
  body: string;
  headers: Record<string, string>;
}

/** Fetch with allowlist + DNS rebinding check + size/type limits + manual redirects. */
export async function safeFetch(raw: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  const maxBytes = opts.maxBytes ?? 2_000_000;
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const url = assertAllowedUrl(current, opts.allowlist);
    const resolve =
      opts.resolver ??
      (async (h: string) => {
        const dns = await import("node:dns/promises");
        return (await dns.lookup(h, { all: true })).map((a) => a.address);
      });
    const addrs = await resolve(url.hostname);
    if (!addrs.length || addrs.some(isPrivateAddress)) throw new DisallowedDestinationError("Host resolves to a private address");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 10_000);
    try {
      const res = await fetch(url, { redirect: "manual", headers: { "user-agent": "CR4TES-ingestion/0.1 (+permitted-sources-only)", ...opts.headers }, signal: ctrl.signal });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location")!, url).toString();
        continue;
      }
      const ct = res.headers.get("content-type") ?? "";
      if (opts.allowedContentTypes && res.status === 200 && !opts.allowedContentTypes.test(ct)) throw new DisallowedDestinationError(`Content type ${ct} not allowed`);
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > maxBytes) throw new DisallowedDestinationError("Response too large");
      const buf = await res.arrayBuffer();
      if (buf.byteLength > maxBytes) throw new DisallowedDestinationError("Response too large");
      const headers: Record<string, string> = {};
      res.headers.forEach((v, k) => (headers[k] = v));
      return { status: res.status, body: new TextDecoder().decode(buf), headers };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new DisallowedDestinationError("Too many redirects");
}
