/**
 * AES-256-GCM encryption for provider tokens at rest. The key comes from
 * TOKEN_ENCRYPTION_KEY (32 bytes, base64) on the server only. Ciphertext
 * format: v1.<iv b64>.<tag b64>.<data b64>. Associated data binds a token to
 * its owner + provider so ciphertexts cannot be swapped between rows.
 */
import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export class TokenCryptoError extends Error {}

export function parseKey(b64: string | null | undefined): Buffer {
  if (!b64) throw new TokenCryptoError("Token encryption key is not configured.");
  const k = Buffer.from(b64, "base64");
  if (k.length !== 32) throw new TokenCryptoError("Token encryption key must be 32 bytes (base64).");
  return k;
}

export function encryptToken(plain: string, key: Buffer, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}

export function decryptToken(blob: string, key: Buffer, aad: string): string {
  const [v, iv, tag, data] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new TokenCryptoError("Unrecognised token ciphertext.");
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch {
    throw new TokenCryptoError("Token could not be decrypted (wrong key or tampered data).");
  }
}
