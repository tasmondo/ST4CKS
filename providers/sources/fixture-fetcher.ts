/**
 * Fixture-backed fetcher for demonstration and tests. Resolves
 * `fixture://demo/<sourceId>/<snapshot>` to files under fixtures/demo/sources.
 * A `<snapshot>.status` file simulates an HTTP error status.
 * Server/script-only (uses node:fs).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Fetcher } from "./adapters";

export function createFixtureFetcher(root: string): Fetcher {
  return async (url): Promise<import("./adapters").RawFetch> => {
    const m = /^fixture:\/\/demo\/([^/]+)\/([^/]+)$/.exec(url);
    if (!m) throw new Error(`Fixture fetcher cannot resolve ${url}`);
    const dir = path.join(root, m[1]!);
    const statusFile = path.join(dir, `${m[2]}.status`);
    if (existsSync(statusFile)) return { status: Number(readFileSync(statusFile, "utf8").trim()), body: "", headers: {} };
    if (!existsSync(dir)) return { status: 404, body: "", headers: {} };
    const file = readdirSync(dir).find((f) => f.startsWith(`${m[2]}.`));
    if (!file) return { status: 404, body: "", headers: {} };
    return { status: 200, body: readFileSync(path.join(dir, file), "utf8"), headers: { etag: `"${m[2]}"` } };
  };
}
