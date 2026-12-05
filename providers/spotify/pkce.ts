/** OAuth 2.0 Authorization Code with PKCE helpers (RFC 7636). Isomorphic (WebCrypto). */
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export function randomString(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64url(a);
}

/** 43–128 char verifier from the unreserved set. */
export function createCodeVerifier(): string {
  return randomString(64).slice(0, 96);
}

export async function codeChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(digest);
}

/** Minimum scopes: only what playlist export needs. Playback scopes are requested only when that flag is on. */
export function spotifyScopes(opts: { playback: boolean }): string[] {
  const s = ["playlist-modify-private", "playlist-modify-public", "user-read-private"];
  if (opts.playback) s.push("streaming", "user-read-email", "user-modify-playback-state", "user-read-playback-state");
  return s;
}

export function buildAuthorizeUrl(p: { clientId: string; redirectUri: string; state: string; challenge: string; scopes: string[] }): string {
  const u = new URL("https://accounts.spotify.com/authorize");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", p.clientId);
  u.searchParams.set("redirect_uri", p.redirectUri);
  u.searchParams.set("state", p.state);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("code_challenge", p.challenge);
  u.searchParams.set("scope", p.scopes.join(" "));
  return u.toString();
}
