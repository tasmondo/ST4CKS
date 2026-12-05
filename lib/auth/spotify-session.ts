/**
 * Spotify connection storage. Tokens are AES-GCM encrypted and held in an
 * HttpOnly, Secure, SameSite=Lax cookie in this MVP when no database is
 * configured (the provider_connections table is used in live mode).
 * Tokens never reach client JavaScript.
 */
import "server-only";
import { cookies } from "next/headers";
import { decryptToken, encryptToken, parseKey } from "@/lib/security/token-crypto";
import type { SpotifyTokens } from "@/providers/spotify/client";
import { serverConfig } from "@/lib/config/env";

const COOKIE = "cr4tes_sp";
const PKCE_COOKIE = "cr4tes_sp_pkce";
const AAD = "cr4tes:spotify:v1";

export async function storeSpotifyTokens(t: SpotifyTokens) {
  const key = parseKey(serverConfig.tokenEncryptionKey);
  (await cookies()).set(COOKIE, encryptToken(JSON.stringify(t), key, AAD), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export async function readSpotifyTokens(): Promise<SpotifyTokens | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    return JSON.parse(decryptToken(raw, parseKey(serverConfig.tokenEncryptionKey), AAD)) as SpotifyTokens;
  } catch {
    return null;
  }
}

export async function clearSpotify() {
  const c = await cookies();
  c.delete(COOKIE);
  c.delete(PKCE_COOKIE);
}

export async function storePkce(v: { verifier: string; state: string }) {
  const key = parseKey(serverConfig.tokenEncryptionKey);
  (await cookies()).set(PKCE_COOKIE, encryptToken(JSON.stringify({ ...v, t: Date.now() }), key, `${AAD}:pkce`), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/spotify", maxAge: 600 });
}

export async function takePkce(): Promise<{ verifier: string; state: string } | null> {
  const c = await cookies();
  const raw = c.get(PKCE_COOKIE)?.value;
  c.delete(PKCE_COOKIE);
  if (!raw) return null;
  try {
    const v = JSON.parse(decryptToken(raw, parseKey(serverConfig.tokenEncryptionKey), `${AAD}:pkce`)) as { verifier: string; state: string; t: number };
    return Date.now() - v.t < 600_000 ? v : null;
  } catch {
    return null;
  }
}
