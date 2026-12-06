/**
 * In-memory twin of `createFixtureFetcher` for the standalone browser demo.
 * `files` maps "<sourceId>/<filename>" to file contents (the same layout as
 * fixtures/demo/sources). A `<snapshot>.status` entry simulates an HTTP error.
 */
import type { Fetcher, RawFetch } from "./adapters";

export function createMemoryFixtureFetcher(files: Record<string, string>): Fetcher {
  const names = Object.keys(files);
  return async (url): Promise<RawFetch> => {
    const m = /^fixture:\/\/demo\/([^/]+)\/([^/]+)$/.exec(url);
    if (!m) throw new Error(`Fixture fetcher cannot resolve ${url}`);
    const status = files[`${m[1]}/${m[2]}.status`];
    if (status !== undefined) return { status: Number(status.trim()), body: "", headers: {} };
    const name = names.find((n) => n.startsWith(`${m[1]}/${m[2]}.`));
    if (!name) return { status: 404, body: "", headers: {} };
    return { status: 200, body: files[name]!, headers: { etag: `"${m[2]}"` } };
  };
}
