/**
 * Throwaway Postgres databases for integration tests: a fresh database with
 * the Supabase shim and every real migration applied. Tests using this are
 * skipped unless CR4TES_TEST_DATABASE_URL points at a disposable server
 * (e.g. postgres://postgres@127.0.0.1:5432/postgres). Never point it at a
 * real project: it creates and drops databases.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

export const ADMIN_URL = process.env.CR4TES_TEST_DATABASE_URL ?? "";

const ROOT = path.resolve(import.meta.dirname, "../..");

export async function createTestDatabase(name: string): Promise<{ url: string; drop: () => Promise<void> }> {
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error("bad db name");
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const u = new URL(ADMIN_URL);
  u.pathname = `/${name}`;
  const url = u.toString();
  const db = postgres(url, { max: 1, onnotice: () => {} });
  await db.unsafe(readFileSync(path.join(ROOT, "tests/sql/supabase-shim.sql"), "utf8"));
  const dir = path.join(ROOT, "supabase/migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) await db.unsafe(readFileSync(path.join(dir, f), "utf8"));
  await db.end();
  return {
    url,
    drop: async () => {
      const a = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
      await a.unsafe(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
}
